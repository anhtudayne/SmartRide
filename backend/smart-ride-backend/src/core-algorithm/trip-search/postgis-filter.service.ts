import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Trip } from '@prisma/client';
import { CoordinateDto, SearchTripDto } from './dto/search-trip.dto.js';
import { PostgisService } from '../postgis/postgis.service.js';
import { SystemConfigService } from '../system-config/system-config.service.js';

/** Bán kính hành lang Đón/Trả dọc tuyến mặc định (20 km = 20000m) */
export const EN_ROUTE_CORRIDOR_METERS = 20000;

export interface PostgisCandidateTrip {
  trip: any;
  isDoorToDoorPickup: boolean;
  isDoorToDoorDropoff: boolean;
  isEnRoutePickup: boolean;
  isEnRouteDropoff: boolean;
  pickupFraction: number;
  dropoffFraction: number;
  closestPickupOnRoute?: { lat: number; lng: number };
  pickupWalkDistanceMeters?: number;
  closestDropoffOnRoute?: { lat: number; lng: number };
  dropoffWalkDistanceMeters?: number;
}

@Injectable()
export class PostgisFilterService {
  private readonly logger = new Logger(PostgisFilterService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly postgisService: PostgisService,
    @Optional()
    private readonly systemConfig?: SystemConfigService,
  ) {}

  /**
   * Tầng 2: Lọc không gian PostGIS
   * Lọc hướng tuyến H6, vùng đón/trả (pickup_zone / dropoff_zone), hành lang dọc tuyến 20km trên đoạn
   * lộ trình nằm NGOÀI pickup_zone & dropoff_zone (`en_route_geom = route_line \ (pickup_zone ∪ dropoff_zone)`),
   * và loại trừ cuốc nội đô H9 (cả 2 đầu cùng nằm trong vùng đón hoặc cùng nằm trong vùng trả).
   * QUY TẮC QUAN TRỌNG (ĐÃ THỐNG NHẤT):
   * - Trong pickup_zone / dropoff_zone -> Đón / Trả tận nơi (DOOR_TO_DOOR).
   * - Ngoài vùng nhưng cách đoạn lộ trình dọc chuyến `en_route_geom` <= 20 km (20000m) -> Đón / Trả dọc tuyến (EN_ROUTE).
   * - Điểm hẹn dọc tuyến KHÔNG bao giờ rơi ngược vào trong pickup_zone (sát nhà Tài xế) hay dropoff_zone;
   *   được chốt tại Trạm Xăng gần Hành khách nhất nằm sát mặt tiền `en_route_geom` (hoặc fallback điểm chiếu).
   */
  async filter(
    trips: Trip[],
    dto: SearchTripDto,
  ): Promise<PostgisCandidateTrip[]> {
    if (trips.length === 0) return [];

    const results: PostgisCandidateTrip[] = [];
    const { pickup, dropoff, doorToDoorOnly } = dto;
    const corridorMeters = await this.getEnRouteCorridorMeters();

    for (const trip of trips) {
      try {
        const spatialData = await this.checkTripSpatialMatch(
          trip.id,
          pickup,
          dropoff,
          corridorMeters,
        );

        if (!spatialData) {
          continue; // Không khớp không gian
        }

        // H6: Kiểm tra đúng chiều di chuyển trên tuyến đường
        if (spatialData.pickupFraction >= spatialData.dropoffFraction) {
          continue; // Ngược chiều -> Loại
        }

        // H9: Không cùng một vùng nội đô (cả đón lẫn trả cùng nằm trong pickup_zone HOẶC cùng nằm trong dropoff_zone)
        if (
          (spatialData.isPickupInOriginZone && spatialData.isDropoffInOriginZone) ||
          (spatialData.isPickupInDestZone && spatialData.isDropoffInDestZone)
        ) {
          continue; // Cuốc nội thành ngắn -> Loại
        }

        // Nếu khách chọn "chỉ đón trả tận nơi"
        if (doorToDoorOnly) {
          if (!spatialData.isDoorToDoorPickup || !spatialData.isDoorToDoorDropoff) {
            continue;
          }
        }

        results.push({
          trip,
          isDoorToDoorPickup: spatialData.isDoorToDoorPickup,
          isDoorToDoorDropoff: spatialData.isDoorToDoorDropoff,
          isEnRoutePickup: spatialData.isEnRoutePickup,
          isEnRouteDropoff: spatialData.isEnRouteDropoff,
          pickupFraction: spatialData.pickupFraction,
          dropoffFraction: spatialData.dropoffFraction,
          closestPickupOnRoute: spatialData.closestPickupOnRoute,
          pickupWalkDistanceMeters: spatialData.pickupWalkDistanceMeters,
          closestDropoffOnRoute: spatialData.closestDropoffOnRoute,
          dropoffWalkDistanceMeters: spatialData.dropoffWalkDistanceMeters,
        });
      } catch (err: any) {
        this.logger.warn(
          `Spatial check failed for trip ${trip.id}: ${err.message}`,
        );
      }
    }

    return results;
  }

  private async getEnRouteCorridorMeters(): Promise<number> {
    if (!this.systemConfig) {
      return EN_ROUTE_CORRIDOR_METERS;
    }
    try {
      const configured = await this.systemConfig.getNumber(
        'EN_ROUTE_CORRIDOR_METERS',
        EN_ROUTE_CORRIDOR_METERS,
      );
      if (Number.isFinite(configured) && configured >= 1000 && configured <= 100000) {
        return Math.round(configured);
      }
    } catch {
      // fallback default
    }
    return EN_ROUTE_CORRIDOR_METERS;
  }

  /**
   * Kiểm tra không gian chi tiết cho một chuyến qua PostGIS:
   * - DOOR_TO_DOOR: ST_Contains(pickup_zone / dropoff_zone)
   * - EN_ROUTE: Chỉ tính trên đoạn lộ trình dọc chuyến nằm NGOÀI pickup_zone & dropoff_zone
   *   (`en_route_geom = route_line \ (pickup_zone ∪ dropoff_zone)`) trong bán kính $6 mét (mặc định 20000m / 20km).
   */
  private async checkTripSpatialMatch(
    tripId: number,
    pickup: CoordinateDto,
    dropoff: CoordinateDto,
    corridorMeters: number = EN_ROUTE_CORRIDOR_METERS,
  ): Promise<{
    isDoorToDoorPickup: boolean;
    isDoorToDoorDropoff: boolean;
    isEnRoutePickup: boolean;
    isEnRouteDropoff: boolean;
    isPickupInOriginZone: boolean;
    isDropoffInOriginZone: boolean;
    isPickupInDestZone: boolean;
    isDropoffInDestZone: boolean;
    pickupFraction: number;
    dropoffFraction: number;
    closestPickupOnRoute?: { lat: number; lng: number };
    pickupWalkDistanceMeters?: number;
    closestDropoffOnRoute?: { lat: number; lng: number };
    dropoffWalkDistanceMeters?: number;
  } | null> {
    const rawResult = await this.prisma.$queryRawUnsafe<
      Array<{
        p_zone: boolean;
        p_route: boolean;
        d_zone: boolean;
        d_route: boolean;
        d_in_p_zone: boolean;
        p_in_d_zone: boolean;
        pos_p: number | null;
        pos_d: number | null;
        p_closest_lat: number | null;
        p_closest_lng: number | null;
        p_walk_m: number | null;
        d_closest_lat: number | null;
        d_closest_lng: number | null;
        d_walk_m: number | null;
      }>
    >(
      `
      WITH base AS (
        SELECT
          trips.trip_id,
          trips.route_line,
          trips.pickup_zone,
          trips.dropoff_zone,
          ST_SetSRID(ST_MakePoint($1, $2), 4326) AS p_geom,
          ST_SetSRID(ST_MakePoint($3, $4), 4326) AS d_geom,
          CASE
            WHEN trips.route_line IS NULL THEN NULL
            ELSE (
              SELECT CASE WHEN g IS NOT NULL AND NOT ST_IsEmpty(g) THEN g ELSE NULL END
              FROM (
                SELECT ST_CollectionExtract(
                  ST_Difference(
                    ST_Difference(
                      trips.route_line::geometry,
                      COALESCE(ST_MakeValid(trips.pickup_zone::geometry), ST_GeomFromText('POLYGON EMPTY', 4326))
                    ),
                    COALESCE(ST_MakeValid(trips.dropoff_zone::geometry), ST_GeomFromText('POLYGON EMPTY', 4326))
                  ),
                  2
                ) AS g
              ) sub
            )
          END AS en_route_geom
        FROM trips
        LEFT JOIN route_details ON route_details.trip_id = trips.trip_id
        WHERE trips.trip_id = $5
      ),
      projected AS (
        SELECT
          base.*,
          -- Đón: trong vùng pickup_zone (DOOR_TO_DOOR)
          (pickup_zone IS NOT NULL AND ST_Contains(pickup_zone::geometry, p_geom)) AS p_zone,
          -- Đón dọc tuyến: chỉ tính trên đoạn lộ trình NGOÀI pickup_zone & dropoff_zone <= $6 mét (mặc định 20000m)
          (en_route_geom IS NOT NULL AND ST_DWithin(en_route_geom::geography, p_geom::geography, $6::double precision)) AS p_route,

          -- Trả: trong vùng dropoff_zone (DOOR_TO_DOOR)
          (dropoff_zone IS NOT NULL AND ST_Contains(dropoff_zone::geometry, d_geom)) AS d_zone,
          -- Trả dọc tuyến: chỉ tính trên đoạn lộ trình NGOÀI pickup_zone & dropoff_zone <= $6 mét (mặc định 20000m)
          (en_route_geom IS NOT NULL AND ST_DWithin(en_route_geom::geography, d_geom::geography, $6::double precision)) AS d_route,

          -- Kiểm tra H9: Điểm trả nằm trong pickup_zone hoặc điểm đón nằm trong dropoff_zone
          (pickup_zone IS NOT NULL AND ST_Contains(pickup_zone::geometry, d_geom)) AS d_in_p_zone,
          (dropoff_zone IS NOT NULL AND ST_Contains(dropoff_zone::geometry, p_geom)) AS p_in_d_zone,

          -- Điểm chiếu gần Hành khách nhất trên đoạn dọc tuyến ngoài vùng đón/trả
          CASE WHEN en_route_geom IS NOT NULL THEN ST_ClosestPoint(en_route_geom, p_geom) ELSE NULL END AS p_closest,
          CASE WHEN en_route_geom IS NOT NULL THEN ST_ClosestPoint(en_route_geom, d_geom) ELSE NULL END AS d_closest
        FROM base
      )
      SELECT
        p_zone,
        p_route,
        d_zone,
        d_route,
        d_in_p_zone,
        p_in_d_zone,

        -- H6: Chiếu tỉ lệ trên route_line (dùng điểm chiếu trên en_route_geom nếu là EN_ROUTE để ETA & thứ tự chính xác)
        CASE
          WHEN route_line IS NULL THEN NULL
          ELSE ST_LineLocatePoint(route_line::geometry, CASE WHEN p_zone THEN p_geom ELSE COALESCE(p_closest, p_geom) END)
        END AS pos_p,
        CASE
          WHEN route_line IS NULL THEN NULL
          ELSE ST_LineLocatePoint(route_line::geometry, CASE WHEN d_zone THEN d_geom ELSE COALESCE(d_closest, d_geom) END)
        END AS pos_d,

        -- Toạ độ điểm chiếu gần nhất trên đoạn dọc tuyến ngoài vùng & khoảng cách khách tự di chuyển
        ST_Y(p_closest) AS p_closest_lat,
        ST_X(p_closest) AS p_closest_lng,
        CASE WHEN en_route_geom IS NOT NULL THEN ST_Distance(en_route_geom::geography, p_geom::geography) ELSE NULL END AS p_walk_m,

        ST_Y(d_closest) AS d_closest_lat,
        ST_X(d_closest) AS d_closest_lng,
        CASE WHEN en_route_geom IS NOT NULL THEN ST_Distance(en_route_geom::geography, d_geom::geography) ELSE NULL END AS d_walk_m
      FROM projected;
      `,
      pickup.lng,
      pickup.lat,
      dropoff.lng,
      dropoff.lat,
      tripId,
      corridorMeters,
    );

    if (!rawResult || rawResult.length === 0) {
      return null;
    }

    const row = rawResult[0];

    const hasPickupMatch = row.p_zone || row.p_route;
    const hasDropoffMatch = row.d_zone || row.d_route;

    if (!hasPickupMatch || !hasDropoffMatch) {
      return null;
    }

    if (row.pos_p === null || row.pos_d === null) {
      return null;
    }

    return {
      isDoorToDoorPickup: !!row.p_zone,
      isDoorToDoorDropoff: !!row.d_zone,
      isEnRoutePickup: !row.p_zone && !!row.p_route,
      isEnRouteDropoff: !row.d_zone && !!row.d_route,
      isPickupInOriginZone: !!row.p_zone,
      isDropoffInOriginZone: !!row.d_in_p_zone,
      isPickupInDestZone: !!row.p_in_d_zone,
      isDropoffInDestZone: !!row.d_zone,
      pickupFraction: row.pos_p,
      dropoffFraction: row.pos_d,
      closestPickupOnRoute:
        row.p_closest_lat !== null && row.p_closest_lng !== null
          ? { lat: row.p_closest_lat, lng: row.p_closest_lng }
          : undefined,
      pickupWalkDistanceMeters: row.p_walk_m !== null ? Math.round(row.p_walk_m) : undefined,
      closestDropoffOnRoute:
        row.d_closest_lat !== null && row.d_closest_lng !== null
          ? { lat: row.d_closest_lat, lng: row.d_closest_lng }
          : undefined,
      dropoffWalkDistanceMeters: row.d_walk_m !== null ? Math.round(row.d_walk_m) : undefined,
    };
  }
}
