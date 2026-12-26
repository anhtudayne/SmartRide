import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service.js';
import { GeoService, PlaceDetailResult, PlaceSuggestion } from './geo.service.js';
import { LatLng } from '../routing/interfaces/types.js';

export type EnRouteMeetingPointType =
  | 'GAS_STATION'
  | 'REST_STOP'
  | 'ROUTE_PROJECTION';

export interface EnRouteMeetingPoint {
  lat: number;
  lng: number;
  name: string;
  address: string;
  meetingPointType: EnRouteMeetingPointType;
  walkDistanceMeters: number;
  routeDistanceMeters: number;
  routeFraction: number;
}

export interface ResolveEnRouteMeetingPointInput {
  tripId: number;
  passengerPoint: LatLng;
  closestOnRoute: LatLng;
  routeFraction: number;
  fallbackWalkDistanceMeters?: number;
  role: 'PICKUP' | 'DROPOFF';
}

interface EvaluatedPoiCandidate {
  detail: PlaceDetailResult;
  distToRouteM: number;
  distToPassengerM: number;
  routeFraction: number;
}

/**
 * EnRouteMeetingPointService
 *
 * Tự động chọn điểm hẹn Đón / Trả Dọc Tuyến (EN_ROUTE — hành lang 20km ngoài vùng đón/trả) an toàn và thực tế:
 * - Ưu tiên 1 (GAS_STATION): Tìm Trạm Xăng / Cây Xăng (`cats=10009`, text='xăng' + bổ sung 'xăng dầu')
 *   nằm sát mặt tiền đoạn lộ trình dọc chuyến `en_route_geom = route_line \ (pickup_zone ∪ dropoff_zone)`
 *   (<= 250m, nới lỏng 450m), TUYỆT ĐỐI KHÔNG lọt vào `pickup_zone`/`dropoff_zone`, và gần Hành khách nhất.
 *   Tìm ở bán kính 3km quanh điểm chiếu; nếu cao tốc/quốc lộ vắng trạm xăng thì tự nới lên 6km dọc tuyến.
 * - Ưu tiên 2 (REST_STOP): Nếu đoạn cao tốc kín không có cây xăng ven đường -> tìm Trạm dừng chân / Trạm dừng nghỉ sát tuyến (<= 350m).
 * - Ưu tiên 3 (ROUTE_PROJECTION): Fallback về điểm chiếu `closestOnRoute` (đã nằm ngoài vùng đón/trả) kèm địa chỉ thực từ VietMap Reverse Geocode.
 *
 * Kết hợp Redis Cache (TTL 7 ngày, key v2) + In-memory cache để tái sử dụng tức thì giữa màn Tìm chuyến và lúc Đặt vé.
 */
@Injectable()
export class EnRouteMeetingPointService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EnRouteMeetingPointService.name);
  private readonly redis: Redis | null = null;
  private readonly memCache = new Map<string, { data: EnRouteMeetingPoint; exp: number }>();

  private readonly GAS_STATION_CATEGORY = '10009';
  private readonly GAS_STATION_SEARCH_RADIUS_M = 3000;
  private readonly GAS_STATION_EXPANDED_RADIUS_M = 6000;
  private readonly REST_STOP_SEARCH_RADIUS_M = 6000;
  private readonly STRICT_ON_ROUTE_MAX_M = 250;
  private readonly RELAXED_ON_ROUTE_MAX_M = 450;
  private readonly REST_STOP_ON_ROUTE_MAX_M = 350;
  private readonly REDIS_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 ngày

  constructor(
    private readonly prisma: PrismaService,
    private readonly geoService: GeoService,
    @Optional()
    private readonly configService?: ConfigService,
  ) {
    if (
      this.configService &&
      process.env.NODE_ENV !== 'test' &&
      process.env.VITEST !== 'true'
    ) {
      try {
        this.redis = new Redis({
          host: this.configService.get<string>('REDIS_HOST', 'localhost'),
          port: this.configService.get<number>('REDIS_PORT', 6379),
          password: this.configService.get<string>('REDIS_PASSWORD') || undefined,
          lazyConnect: true,
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
        });
        this.redis.on('error', (err) => {
          this.logger.debug(`Redis error in EnRouteMeetingPointService: ${err.message}`);
        });
      } catch {
        // ignore
      }
    }
  }

  onModuleInit() {
    if (this.redis) {
      this.redis.connect().catch(() => {
        // fallback to memory cache
      });
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        // ignore
      }
    }
  }

  /**
   * Phân giải điểm hẹn dọc tuyến tối ưu (Trạm Xăng gần nhất trên tuyến -> Trạm dừng -> Điểm chiếu có địa chỉ thực)
   */
  async resolveMeetingPoint(
    input: ResolveEnRouteMeetingPointInput,
  ): Promise<EnRouteMeetingPoint> {
    const {
      tripId,
      passengerPoint,
      closestOnRoute,
      routeFraction,
      fallbackWalkDistanceMeters,
      role,
    } = input;

    const cacheKey = this.buildCacheKey(tripId, role, closestOnRoute, passengerPoint);
    const cached = await this.getFromCache(cacheKey);
    if (cached) {
      return cached;
    }

    // ── Ưu tiên 1a: Tìm Trạm Xăng gần nhất sát mặt tiền đoạn dọc tuyến ngoài vùng (bán kính 3km quanh điểm chiếu) ──
    try {
      const gasStation = await this.findBestOnRoutePoi({
        tripId,
        passengerPoint,
        searchCenter: closestOnRoute,
        primaryQuery: {
          text: 'xăng',
          cats: this.GAS_STATION_CATEGORY,
          radiusM: this.GAS_STATION_SEARCH_RADIUS_M,
        },
        secondaryQuery: {
          text: 'xăng dầu',
          radiusM: this.GAS_STATION_SEARCH_RADIUS_M,
        },
        strictRouteMaxM: this.STRICT_ON_ROUTE_MAX_M,
        relaxedRouteMaxM: this.RELAXED_ON_ROUTE_MAX_M,
        meetingPointType: 'GAS_STATION',
      });

      if (gasStation) {
        await this.saveToCache(cacheKey, gasStation);
        return gasStation;
      }

      // ── Ưu tiên 1b: Đoạn cao tốc/quốc lộ thưa cây xăng -> tự nới bán kính tìm dọc tuyến lên 6km ──
      const expandedGasStation = await this.findBestOnRoutePoi({
        tripId,
        passengerPoint,
        searchCenter: closestOnRoute,
        primaryQuery: {
          text: 'xăng',
          cats: this.GAS_STATION_CATEGORY,
          radiusM: this.GAS_STATION_EXPANDED_RADIUS_M,
        },
        secondaryQuery: {
          text: 'xăng dầu',
          radiusM: this.GAS_STATION_EXPANDED_RADIUS_M,
        },
        strictRouteMaxM: this.STRICT_ON_ROUTE_MAX_M,
        relaxedRouteMaxM: this.RELAXED_ON_ROUTE_MAX_M,
        meetingPointType: 'GAS_STATION',
      });

      if (expandedGasStation) {
        await this.saveToCache(cacheKey, expandedGasStation);
        return expandedGasStation;
      }
    } catch (err: any) {
      this.logger.debug(
        `Gas station resolution skipped for trip #${tripId}: ${err.message}`,
      );
    }

    // ── Ưu tiên 2: Fallback tìm Trạm dừng chân / Trạm dừng nghỉ sát tuyến (cao tốc kín) ──
    try {
      const restStop = await this.findBestOnRoutePoi({
        tripId,
        passengerPoint,
        searchCenter: closestOnRoute,
        primaryQuery: {
          text: 'trạm dừng',
          radiusM: this.REST_STOP_SEARCH_RADIUS_M,
        },
        strictRouteMaxM: this.REST_STOP_ON_ROUTE_MAX_M,
        relaxedRouteMaxM: this.REST_STOP_ON_ROUTE_MAX_M,
        meetingPointType: 'REST_STOP',
      });

      if (restStop) {
        await this.saveToCache(cacheKey, restStop);
        return restStop;
      }
    } catch (err: any) {
      this.logger.debug(
        `Rest stop fallback skipped for trip #${tripId}: ${err.message}`,
      );
    }

    // ── Ưu tiên 3: Fallback an toàn về điểm chiếu closestOnRoute + Reverse Geocode địa chỉ thật ──
    const fallbackPoint = await this.buildRouteProjectionFallback(input);
    await this.saveToCache(cacheKey, fallbackPoint);
    return fallbackPoint;
  }

  /**
   * Phân giải an toàn cặp điểm hẹn Đón/Trả dọc tuyến cho cả 4 tổ hợp:
   * - D2D + D2D -> { undefined, undefined }
   * - EN_ROUTE + D2D -> chốt Trạm xăng đón (kiểm tra frac < dropoffFrac)
   * - D2D + EN_ROUTE -> chốt Trạm xăng trả (kiểm tra pickupFrac < frac)
   * - EN_ROUTE + EN_ROUTE -> chốt song song cả 2 Trạm xăng; nếu 2 đầu bị snap trùng
   *   cùng 1 trạm hoặc đảo chiều, tự động giữ 1 đầu hoặc fallback ROUTE_PROJECTION có địa chỉ thực
   *   sao cho luôn bảo đảm pickupFraction < dropoffFraction (H6).
   */
  async resolveMeetingPointPair(params: {
    pickupInput?: ResolveEnRouteMeetingPointInput;
    dropoffInput?: ResolveEnRouteMeetingPointInput;
    fallbackPickupFraction: number;
    fallbackDropoffFraction: number;
  }): Promise<{
    pickup?: EnRouteMeetingPoint;
    dropoff?: EnRouteMeetingPoint;
  }> {
    const {
      pickupInput,
      dropoffInput,
      fallbackPickupFraction,
      fallbackDropoffFraction,
    } = params;

    if (!pickupInput && !dropoffInput) {
      return {};
    }

    const [resolvedPickup, resolvedDropoff] = await Promise.all([
      pickupInput
        ? this.resolveMeetingPoint(pickupInput).catch(() => undefined)
        : Promise.resolve(undefined),
      dropoffInput
        ? this.resolveMeetingPoint(dropoffInput).catch(() => undefined)
        : Promise.resolve(undefined),
    ]);

    const pFrac = resolvedPickup?.routeFraction ?? fallbackPickupFraction;
    const dFrac = resolvedDropoff?.routeFraction ?? fallbackDropoffFraction;

    if (pFrac < dFrac) {
      return {
        pickup: resolvedPickup,
        dropoff: resolvedDropoff,
      };
    }

    // Xử lý va chạm khi snap (vd. đón & trả dọc tuyến quá gần nhau nên cùng snap vào 1 cây xăng):
    // Ưu tiên giữ 1 trạm xăng hợp lệ nếu đầu kia fallback về điểm chiếu vẫn giữ p < d
    if (
      pickupInput &&
      resolvedPickup &&
      dropoffInput &&
      resolvedPickup.routeFraction < fallbackDropoffFraction
    ) {
      return {
        pickup: resolvedPickup,
        dropoff: await this.buildRouteProjectionFallback(dropoffInput),
      };
    }

    if (
      dropoffInput &&
      resolvedDropoff &&
      pickupInput &&
      fallbackPickupFraction < resolvedDropoff.routeFraction
    ) {
      return {
        pickup: await this.buildRouteProjectionFallback(pickupInput),
        dropoff: resolvedDropoff,
      };
    }

    // Fallback an toàn cuối cùng: dùng ROUTE_PROJECTION kèm địa chỉ reverse geocode (luôn giữ đúng H6)
    const [fallbackPickup, fallbackDropoff] = await Promise.all([
      pickupInput
        ? this.buildRouteProjectionFallback(pickupInput)
        : Promise.resolve(undefined),
      dropoffInput
        ? this.buildRouteProjectionFallback(dropoffInput)
        : Promise.resolve(undefined),
    ]);

    return {
      pickup: fallbackPickup,
      dropoff: fallbackDropoff,
    };
  }

  private async buildRouteProjectionFallback(
    input: ResolveEnRouteMeetingPointInput,
  ): Promise<EnRouteMeetingPoint> {
    const {
      passengerPoint,
      closestOnRoute,
      routeFraction,
      fallbackWalkDistanceMeters,
      role,
    } = input;

    const walkDist =
      fallbackWalkDistanceMeters !== undefined
        ? Math.round(fallbackWalkDistanceMeters)
        : Math.round(this.haversineMeters(passengerPoint, closestOnRoute));

    let projectionAddress = `${closestOnRoute.lat.toFixed(5)}, ${closestOnRoute.lng.toFixed(5)}`;
    try {
      const rev = await this.geoService.reverseGeocode(
        closestOnRoute.lat,
        closestOnRoute.lng,
      );
      if (rev?.address) {
        projectionAddress = rev.address;
      }
    } catch {
      // keep coordinate string fallback
    }

    return {
      lat: closestOnRoute.lat,
      lng: closestOnRoute.lng,
      name:
        role === 'PICKUP'
          ? 'Điểm đón trên tuyến chính'
          : 'Điểm trả trên tuyến chính',
      address: projectionAddress,
      meetingPointType: 'ROUTE_PROJECTION',
      walkDistanceMeters: walkDist,
      routeDistanceMeters: 0,
      routeFraction,
    };
  }

  /**
   * Định dạng chuỗi địa chỉ rõ ràng cho DB `bookings` / `route_stops` và màn hình Tài xế
   */
  formatMeetingPointAddress(
    mp: EnRouteMeetingPoint,
    role: 'PICKUP' | 'DROPOFF',
  ): string {
    const distLabel =
      mp.walkDistanceMeters >= 1000
        ? `${(mp.walkDistanceMeters / 1000).toFixed(1)}km`
        : `${mp.walkDistanceMeters}m`;
    const actionLabel = role === 'PICKUP' ? 'Đón dọc tuyến' : 'Trả dọc tuyến';

    if (mp.meetingPointType === 'GAS_STATION' || mp.meetingPointType === 'REST_STOP') {
      const hasNameInAddr =
        mp.address &&
        mp.name &&
        mp.address.toLowerCase().includes(mp.name.toLowerCase());
      const locationText = hasNameInAddr
        ? mp.address
        : mp.address
        ? `${mp.name} — ${mp.address}`
        : mp.name;
      return `${locationText} (${actionLabel} • khách tự di chuyển ~${distLabel})`;
    }

    return `${mp.name} (Khách tự di chuyển ~${distLabel}): ${mp.address}`;
  }

  // ──────────── Private Helpers ────────────

  private async findBestOnRoutePoi(params: {
    tripId: number;
    passengerPoint: LatLng;
    searchCenter: LatLng;
    primaryQuery: { text: string; cats?: string; radiusM: number };
    secondaryQuery?: { text: string; cats?: string; radiusM: number };
    strictRouteMaxM: number;
    relaxedRouteMaxM: number;
    meetingPointType: 'GAS_STATION' | 'REST_STOP';
  }): Promise<EnRouteMeetingPoint | null> {
    const {
      tripId,
      passengerPoint,
      searchCenter,
      primaryQuery,
      secondaryQuery,
      strictRouteMaxM,
      relaxedRouteMaxM,
      meetingPointType,
    } = params;

    const primaryList = await this.geoService.searchPoiNearby({
      text: primaryQuery.text,
      lat: searchCenter.lat,
      lng: searchCenter.lng,
      radiusM: primaryQuery.radiusM,
      cats: primaryQuery.cats,
      layers: 'POI',
      limit: 8,
    });

    const combinedMap = new Map<string, PlaceSuggestion>();
    for (const s of primaryList) {
      if (s.refid) combinedMap.set(s.refid, s);
    }

    if (combinedMap.size < 3 && secondaryQuery) {
      const secondaryList = await this.geoService.searchPoiNearby({
        text: secondaryQuery.text,
        lat: searchCenter.lat,
        lng: searchCenter.lng,
        radiusM: secondaryQuery.radiusM,
        cats: secondaryQuery.cats,
        layers: 'POI',
        limit: 8,
      });
      for (const s of secondaryList) {
        if (s.refid && !combinedMap.has(s.refid)) {
          combinedMap.set(s.refid, s);
        }
      }
    }

    const suggestions = Array.from(combinedMap.values())
      .sort((a, b) => (a.distance ?? 999) - (b.distance ?? 999))
      .slice(0, 8);

    if (suggestions.length === 0) {
      return null;
    }

    // Gọi VietMap Place Detail v4 song song (đã có cache 24h theo refid) để lấy tọa độ chính xác
    const settled = await Promise.allSettled(
      suggestions.map((s) => this.geoService.placeDetail(s.refid)),
    );

    const details: PlaceDetailResult[] = [];
    for (const res of settled) {
      if (
        res.status === 'fulfilled' &&
        res.value &&
        Number.isFinite(res.value.lat) &&
        Number.isFinite(res.value.lng) &&
        res.value.lat !== 0 &&
        res.value.lng !== 0
      ) {
        details.push(res.value);
      }
    }

    if (details.length === 0) {
      return null;
    }

    const evaluated = await this.evaluateCandidatesAgainstRoute(
      tripId,
      passengerPoint,
      details,
    );

    if (evaluated.length === 0) {
      return null;
    }

    // Lọc ưu tiên trạm nằm ngay mặt tiền trục tuyến (<= 250m), nếu không có mới nới tới 450m
    let onRoute = evaluated.filter((c) => c.distToRouteM <= strictRouteMaxM);
    if (onRoute.length === 0 && relaxedRouteMaxM > strictRouteMaxM) {
      onRoute = evaluated.filter((c) => c.distToRouteM <= relaxedRouteMaxM);
    }

    if (onRoute.length === 0) {
      return null;
    }

    // Xếp hạng tổng hợp: ưu tiên gần khách nhưng phạt nặng độ lệch khỏi trục tuyến (hệ số 2.5x)
    onRoute.sort(
      (a, b) =>
        a.distToPassengerM +
        2.5 * a.distToRouteM -
        (b.distToPassengerM + 2.5 * b.distToRouteM),
    );

    const best = onRoute[0];
    return {
      lat: best.detail.lat,
      lng: best.detail.lng,
      name: best.detail.name || best.detail.address,
      address: best.detail.address || best.detail.name,
      meetingPointType,
      walkDistanceMeters: Math.round(best.distToPassengerM),
      routeDistanceMeters: Math.round(best.distToRouteM),
      routeFraction: best.routeFraction,
    };
  }

  /**
   * Chạy 1 câu SQL PostGIS duy nhất kiểm tra tất cả ứng viên POI so với đoạn dọc tuyến ngoài vùng đón/trả
   * (`en_route_geom = route_line \ (pickup_zone ∪ dropoff_zone)`), đồng thời loại bỏ tuyệt đối các trạm nằm
   * bên trong `pickup_zone` hoặc `dropoff_zone`.
   */
  private async evaluateCandidatesAgainstRoute(
    tripId: number,
    passengerPoint: LatLng,
    candidates: PlaceDetailResult[],
  ): Promise<EvaluatedPoiCandidate[]> {
    const payload = JSON.stringify(
      candidates.map((c, idx) => ({ idx, lat: c.lat, lng: c.lng })),
    );

    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        idx: number;
        dist_to_route_m: number | null;
        dist_to_passenger_m: number | null;
        route_fraction: number | null;
        in_terminal_zone?: boolean | null;
      }>
    >(
      `
      WITH trip_geom AS (
        SELECT
          t.trip_id,
          t.route_line,
          t.pickup_zone,
          t.dropoff_zone,
          CASE
            WHEN t.route_line IS NULL THEN NULL
            ELSE (
              SELECT CASE WHEN g IS NOT NULL AND NOT ST_IsEmpty(g) THEN g ELSE NULL END
              FROM (
                SELECT ST_CollectionExtract(
                  ST_Difference(
                    ST_Difference(
                      t.route_line::geometry,
                      COALESCE(ST_MakeValid(t.pickup_zone::geometry), ST_GeomFromText('POLYGON EMPTY', 4326))
                    ),
                    COALESCE(ST_MakeValid(t.dropoff_zone::geometry), ST_GeomFromText('POLYGON EMPTY', 4326))
                  ),
                  2
                ) AS g
              ) sub
            )
          END AS en_route_geom
        FROM trips t
        WHERE t.trip_id = $4 AND t.route_line IS NOT NULL
      ),
      pts AS (
        SELECT
          (elem->>'idx')::int AS idx,
          (elem->>'lat')::float8 AS lat,
          (elem->>'lng')::float8 AS lng,
          ST_SetSRID(ST_MakePoint((elem->>'lng')::float8, (elem->>'lat')::float8), 4326) AS pt_geom
        FROM jsonb_array_elements($1::jsonb) AS elem
      )
      SELECT
        pts.idx,
        ST_Distance(COALESCE(tg.en_route_geom, tg.route_line::geometry)::geography, pts.pt_geom::geography) AS dist_to_route_m,
        ST_Distance(
          ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography,
          pts.pt_geom::geography
        ) AS dist_to_passenger_m,
        ST_LineLocatePoint(tg.route_line::geometry, pts.pt_geom) AS route_fraction,
        (
          (tg.pickup_zone IS NOT NULL AND ST_Contains(tg.pickup_zone::geometry, pts.pt_geom))
          OR (tg.dropoff_zone IS NOT NULL AND ST_Contains(tg.dropoff_zone::geometry, pts.pt_geom))
        ) AS in_terminal_zone
      FROM pts
      CROSS JOIN trip_geom tg;
      `,
      payload,
      passengerPoint.lng,
      passengerPoint.lat,
      tripId,
    );

    if (!Array.isArray(rows) || rows.length === 0) {
      return [];
    }

    const result: EvaluatedPoiCandidate[] = [];
    for (const r of rows) {
      // Tuyệt đối loại bỏ trạm xăng/điểm hẹn nằm bên trong vùng đón (sát nhà Tài xế) hoặc vùng trả
      if (r.in_terminal_zone) {
        continue;
      }
      const detail = candidates[Number(r.idx)];
      if (
        detail &&
        r.dist_to_route_m !== null &&
        r.dist_to_passenger_m !== null &&
        r.route_fraction !== null
      ) {
        result.push({
          detail,
          distToRouteM: Number(r.dist_to_route_m),
          distToPassengerM: Number(r.dist_to_passenger_m),
          routeFraction: Number(r.route_fraction),
        });
      }
    }
    return result;
  }

  private buildCacheKey(
    tripId: number,
    role: 'PICKUP' | 'DROPOFF',
    closestOnRoute: LatLng,
    passengerPoint: LatLng,
  ): string {
    return `enroute:mp:v2:${tripId}:${role}:${closestOnRoute.lat.toFixed(4)}_${closestOnRoute.lng.toFixed(4)}:${passengerPoint.lat.toFixed(3)}_${passengerPoint.lng.toFixed(3)}`;
  }

  private async getFromCache(key: string): Promise<EnRouteMeetingPoint | null> {
    const inMem = this.memCache.get(key);
    if (inMem && inMem.exp > Date.now()) {
      return inMem.data;
    }

    if (this.redis && this.redis.status === 'ready') {
      try {
        const raw = await this.redis.get(key);
        if (raw) {
          const parsed = JSON.parse(raw) as EnRouteMeetingPoint;
          this.memCache.set(key, {
            data: parsed,
            exp: Date.now() + 60 * 60 * 1000,
          });
          return parsed;
        }
      } catch {
        // ignore cache read error
      }
    }
    return null;
  }

  private async saveToCache(key: string, data: EnRouteMeetingPoint): Promise<void> {
    this.memCache.set(key, {
      data,
      exp: Date.now() + 60 * 60 * 1000,
    });
    if (this.redis && this.redis.status === 'ready') {
      try {
        await this.redis.set(key, JSON.stringify(data), 'EX', this.REDIS_TTL_SECONDS);
      } catch {
        // ignore
      }
    }
  }

  private haversineMeters(a: LatLng, b: LatLng): number {
    const R = 6371000;
    const dLat = ((b.lat - a.lat) * Math.PI) / 180;
    const dLng = ((b.lng - a.lng) * Math.PI) / 180;
    const h =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((a.lat * Math.PI) / 180) *
        Math.cos((b.lat * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
}
