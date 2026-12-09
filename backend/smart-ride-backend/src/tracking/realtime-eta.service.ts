import { Injectable, Inject, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ROUTE_PROVIDER } from '../core-algorithm/routing/routing.constants.js';
import type { RoutingProvider } from '../core-algorithm/routing/interfaces/routing-provider.interface.js';
import {
  BookingStatus,
  NotificationType,
  StopStatus,
  StopType,
} from '@prisma/client';

export type ThrottlingTier = 'TIER_1_FAR' | 'TIER_2_MID' | 'GEOFENCE';

export interface LegTrackingState {
  tripId: number;
  stopId: number;
  stopOrder: number;
  generationId: number;
  initialDistanceM: number;
  lastApiCallAtMs: number;
  lastApiLat: number;
  lastApiLng: number;
  lastRouteDurationSec: number;
  lastRouteDistanceM: number;
  lastEncodedPolyline?: string;
  approachingLatched: boolean;
  notifiedApproaching: boolean;
}

export interface PersonalizedEtaUpdatePayload {
  tripId: number;
  nextStopId: number;
  targetStopId: number;
  stopOrder: number;
  stopType: string;
  distanceM: number;
  durationSec: number;
  etaMin: number;
  progressPercent: number;
  targetBookingId: number;
  passengerId: number;
  isNextStop: boolean;
  journeyStatus: 'EN_ROUTE' | 'APPROACHING' | 'ARRIVED' | 'IN_TRANSIT';
  statusMessage: string;
  timestamp: string;
}

export interface ProcessLocationEtaResult {
  tripId: number;
  activeStopId: number | null;
  tier: ThrottlingTier | null;
  calledExternalApi: boolean;
  discardedStale: boolean;
  autoTransitionedApproaching: boolean;
  approachingStopPayload?: {
    tripId: number;
    stopId: number;
    bookingId: number | null;
    stopType: string;
    status: StopStatus;
    timestamp: string;
  };
  passengerUpdates: PersonalizedEtaUpdatePayload[];
}

@Injectable()
export class RealtimeEtaService {
  private readonly logger = new Logger(RealtimeEtaService.name);

  /** Ngưỡng vận tốc tối thiểu 15 km/h (~4.1667 m/s) chống chia cho 0 khi dừng đèn đỏ */
  public static readonly MIN_EFFECTIVE_SPEED_KMH = 15;
  public static readonly MIN_EFFECTIVE_SPEED_MS =
    (RealtimeEtaService.MIN_EFFECTIVE_SPEED_KMH * 1000) / 3600;

  /** Ngưỡng giãn cách tối thiểu giữa 2 lần gọi Route API ngoài (5 giây) */
  public static readonly MIN_API_COOLDOWN_SEC = 5;

  /** Bán kính Geofence dự phòng kích hoạt và ngưỡng Throttling (200m) */
  public static readonly GEOFENCE_ENTER_M = 200;
  public static readonly GEOFENCE_HYSTERESIS_EXIT_M = 250;

  /** Ngưỡng ETA kích hoạt cảnh báo đến gần điểm đón (5 phút hoặc 300 giây) */
  public static readonly APPROACHING_ETA_MIN_THRESHOLD = 5;
  public static readonly APPROACHING_DURATION_SEC_THRESHOLD = 300;

  /** Thời gian dừng phục vụ mặc định tại mỗi trạm trung gian (120 giây = 2 phút) */
  public static readonly DEFAULT_DWELL_SEC = 120;

  /** Lưu trạng thái theo dõi chặng hiện tại theo tripId */
  private readonly legStates = new Map<number, LegTrackingState>();

  /** Lưu tập các stopId đã gửi thông báo DRIVER_ARRIVING để chống gửi trùng */
  private readonly notifiedApproachingStops = new Set<string>();

  /** Lưu mốc khoảng cách ban đầu cho từng hành khách: key = `${tripId}:booking:${bookingId}:stop:${stopId}` */
  private readonly passengerInitialDistances = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    private readonly notificationsService?: NotificationsService,
    @Optional()
    @Inject(ROUTE_PROVIDER)
    private readonly routeProvider?: RoutingProvider,
  ) {}

  // ===========================================================================
  // 1. PURE NUMERICAL & THROTTLING HELPERS (Deterministic & Unit-Testable)
  // ===========================================================================

  /**
   * Tính khoảng cách Haversine (mét) giữa 2 toạ độ GPS
   */
  public haversineMeters(
    lat1: number,
    lng1: number,
    lat2: number,
    lng2: number,
  ): number {
    const R = 6371e3; // Bán kính Trái Đất (m)
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const dPhi = ((lat2 - lat1) * Math.PI) / 180;
    const dLambda = ((lng2 - lng1) * Math.PI) / 180;

    const a =
      Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
      Math.cos(phi1) *
        Math.cos(phi2) *
        Math.sin(dLambda / 2) *
        Math.sin(dLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  /**
   * Phân loại tầng Throttling theo khoảng cách tới trạm kế tiếp
   * - > 2000m: TIER_1_FAR
   * - 200m < d <= 2000m: TIER_2_MID
   * - <= 200m: GEOFENCE
   */
  public classifyTier(distanceM: number): ThrottlingTier {
    if (distanceM <= RealtimeEtaService.GEOFENCE_ENTER_M) {
      return 'GEOFENCE';
    }
    if (distanceM <= 2000) {
      return 'TIER_2_MID';
    }
    return 'TIER_1_FAR';
  }

  /**
   * Quyết định có cần gọi Route API ngoài hay không dựa trên:
   * - Minimum Cooldown 5s (bảo vệ quota kể cả khi tua Simulator 5x)
   * - Ngưỡng thời gian & độ lệch quãng đường của từng Tier
   */
  public shouldCallExternalRouteApi(params: {
    distanceToTargetM: number;
    elapsedSecSinceLastCall: number;
    movedDeltaMFromLastCall: number;
    hasInitialRoute: boolean;
  }): boolean {
    const {
      distanceToTargetM,
      elapsedSecSinceLastCall,
      movedDeltaMFromLastCall,
      hasInitialRoute,
    } = params;

    // Trong vùng Geofence <= 200m hoặc chặng 0m (< 50m): tuyệt đối không gọi API ngoài
    if (distanceToTargetM <= RealtimeEtaService.GEOFENCE_ENTER_M) {
      return false;
    }

    // Lần đầu tiên của chặng: cho phép gọi ngay
    if (!hasInitialRoute) {
      return true;
    }

    // Chốt chặn Minimum Cooldown 5 giây bắt buộc
    if (elapsedSecSinceLastCall < RealtimeEtaService.MIN_API_COOLDOWN_SEC) {
      return false;
    }

    const tier = this.classifyTier(distanceToTargetM);
    if (tier === 'TIER_1_FAR') {
      // > 2km: tối đa 1 lần / 30s HOẶC di chuyển lệch >= 500m
      return elapsedSecSinceLastCall >= 30 || movedDeltaMFromLastCall >= 500;
    }

    // TIER_2_MID (200m - 2km): tối đa 1 lần / 15s HOẶC di chuyển lệch >= 150m
    return elapsedSecSinceLastCall >= 15 || movedDeltaMFromLastCall >= 150;
  }

  /**
   * Tính toán thời gian còn lại (giây & phút) an toàn số học:
   * - Vận tốc hiệu dụng tối thiểu v_eff >= 15 km/h (4.1667 m/s) chống chia cho 0 (Infinity/NaN)
   * - Kẹp cận dưới không âm: remainingSec >= 0, etaMin >= 1
   */
  public computeSafeEta(params: {
    distanceM: number;
    speedKmh?: number;
    lastDurationSec: number;
    elapsedSec: number;
  }): {
    tier: ThrottlingTier;
    durationSec: number;
    etaMin: number;
    effectiveSpeedMs: number;
  } {
    const { distanceM, speedKmh = 0, lastDurationSec, elapsedSec } = params;
    const safeDistM = Math.max(0, Number.isFinite(distanceM) ? distanceM : 0);
    const rawSpeedMs =
      Number.isFinite(speedKmh) && speedKmh > 0 ? (speedKmh * 1000) / 3600 : 0;
    const effectiveSpeedMs = Math.max(
      rawSpeedMs,
      RealtimeEtaService.MIN_EFFECTIVE_SPEED_MS,
    );

    const tier = this.classifyTier(safeDistM);

    if (tier === 'GEOFENCE') {
      const durationSec = Math.max(0, Math.round(safeDistM / effectiveSpeedMs));
      const etaMin = Math.max(1, Math.round(durationSec / 60));
      return {
        tier,
        durationSec,
        etaMin,
        effectiveSpeedMs,
      };
    }

    // Ngoài vùng Geofence: nội suy đếm ngược có kẹp cận dưới >= 0 và fallback theo tốc độ hiệu dụng nếu kẹt xe lâu
    const fallbackDurationByDist = Math.round(safeDistM / effectiveSpeedMs);
    const linearRemaining = Math.round(
      (Number.isFinite(lastDurationSec) && lastDurationSec > 0
        ? lastDurationSec
        : fallbackDurationByDist) - Math.max(0, elapsedSec),
    );

    // Nếu kẹt xe vượt quá lastDurationSec nhưng xe vẫn còn cách xa, dùng ngưỡng an toàn
    const durationSec =
      linearRemaining > 0
        ? linearRemaining
        : Math.max(30, Math.min(fallbackDurationByDist, 120));
    const etaMin = Math.max(1, Math.round(durationSec / 60));

    return {
      tier,
      durationSec,
      etaMin,
      effectiveSpeedMs,
    };
  }

  /**
   * Tính % tiến trình quãng đường an toàn số học:
   * - Khi đã ARRIVED / COMPLETED -> 100%
   * - Khi D_total <= 0 hoặc không hợp lệ -> 5% (không bao giờ trả NaN)
   * - Khi đang di chuyển -> kẹp trong đoạn [5%, 95%]
   */
  public computeSafeProgressPercent(
    dRem: number,
    dTotal: number,
    stopStatus?: StopStatus | string,
  ): number {
    if (stopStatus === StopStatus.ARRIVED || stopStatus === StopStatus.COMPLETED) {
      return 100;
    }
    if (!Number.isFinite(dTotal) || dTotal <= 0 || !Number.isFinite(dRem)) {
      return 5;
    }
    const rawPercent = Math.round((1 - Math.max(0, dRem) / dTotal) * 100);
    if (!Number.isFinite(rawPercent)) {
      return 5;
    }
    return Math.max(5, Math.min(95, rawPercent));
  }

  /**
   * Đánh giá trạng thái Geofence với Monotonic Latch (<= 200m) & Hysteresis (> 250m)
   * Ngăn chặn hiện tượng Geofence Thrashing khi GPS dao động quanh mốc 200m.
   */
  public evaluateGeofenceWithHysteresis(params: {
    distanceM: number;
    previouslyLatched: boolean;
    alreadyNotified: boolean;
  }): {
    isApproaching: boolean;
    latched: boolean;
    shouldTriggerNotification: boolean;
  } {
    const { distanceM, previouslyLatched, alreadyNotified } = params;

    if (distanceM <= RealtimeEtaService.GEOFENCE_ENTER_M) {
      return {
        isApproaching: true,
        latched: true,
        shouldTriggerNotification: !alreadyNotified,
      };
    }

    if (
      previouslyLatched &&
      distanceM <= RealtimeEtaService.GEOFENCE_HYSTERESIS_EXIT_M
    ) {
      // Giữ nguyên trạng thái APPROACHING trong vùng trễ 200m - 250m
      return {
        isApproaching: true,
        latched: true,
        shouldTriggerNotification: false,
      };
    }

    // Ngoài 250m
    return {
      isApproaching: false,
      latched: false,
      shouldTriggerNotification: false,
    };
  }

  /**
   * Đánh giá điều kiện kích hoạt APPROACHING (ETA <= 5 phút hoặc d <= 200m) kèm Monotonic Latch.
   * Chống hiện tượng giao diện flickers do kẹt xe hoặc dao động số học GPS.
   */
  public evaluateApproachingTrigger(params: {
    etaMin: number;
    durationSec?: number;
    distanceM?: number;
    previouslyLatched: boolean;
    alreadyNotified: boolean;
  }): {
    isApproaching: boolean;
    latched: boolean;
    shouldTriggerNotification: boolean;
  } {
    const {
      etaMin,
      durationSec = etaMin * 60,
      distanceM = 999999,
      previouslyLatched,
      alreadyNotified,
    } = params;

    const isTriggered =
      etaMin <= RealtimeEtaService.APPROACHING_ETA_MIN_THRESHOLD ||
      durationSec <= RealtimeEtaService.APPROACHING_DURATION_SEC_THRESHOLD ||
      distanceM <= RealtimeEtaService.GEOFENCE_ENTER_M;

    // 1. Khi thoả mãn ngưỡng kích hoạt: chốt Monotonic Latch = true
    if (isTriggered) {
      return {
        isApproaching: true,
        latched: true,
        shouldTriggerNotification: !alreadyNotified,
      };
    }

    // 2. Monotonic Latch: Một khi đã chốt approaching thì giữ nguyên trạng thái
    // Traffic jitter (ví dụ dừng đèn đỏ làm ETA dời từ 4.5 lên 5.2 phút) không làm unlatch
    if (previouslyLatched) {
      return {
        isApproaching: true,
        latched: true,
        shouldTriggerNotification: false,
      };
    }

    // 3. Ngoài ngưỡng và chưa từng latch
    return {
      isApproaching: false,
      latched: false,
      shouldTriggerNotification: false,
    };
  }

  /**
   * Tính toán Dynamic Cumulative ETA cho toàn bộ các điểm dừng phía sau (k >= next)
   * mà KHÔNG cần gọi thêm bất kỳ API định tuyến bên ngoài nào.
   */
  public computeCumulativeDownstreamEtas(params: {
    nextStopEtaSec: number;
    nextStopDistanceM: number;
    pendingStops: Array<{
      id: number;
      stopOrder: number;
      stopType: StopType | string;
      bookingId: number | null;
      passengerId?: number | null;
      latitude: number;
      longitude: number;
      plannedArrival?: Date | string | null;
      plannedDeparture?: Date | string | null;
      status: StopStatus | string;
    }>;
    dwellSec?: number;
  }): Map<
    number,
    {
      stopId: number;
      bookingId: number | null;
      passengerId: number | null;
      stopOrder: number;
      stopType: string;
      etaSec: number;
      etaMin: number;
      distanceM: number;
      isNextStop: boolean;
    }
  > {
    const {
      nextStopEtaSec,
      nextStopDistanceM,
      pendingStops,
      dwellSec = RealtimeEtaService.DEFAULT_DWELL_SEC,
    } = params;

    const results = new Map<
      number,
      {
        stopId: number;
        bookingId: number | null;
        passengerId: number | null;
        stopOrder: number;
        stopType: string;
        etaSec: number;
        etaMin: number;
        distanceM: number;
        isNextStop: boolean;
      }
    >();

    if (pendingStops.length === 0) {
      return results;
    }

    const sorted = pendingStops
      .slice()
      .sort((a, b) => a.stopOrder - b.stopOrder);

    let cumulativeSec = Math.max(0, Math.round(nextStopEtaSec));
    let cumulativeDistM = Math.max(0, Math.round(nextStopDistanceM));

    for (let i = 0; i < sorted.length; i++) {
      const stop = sorted[i];
      if (i === 0) {
        results.set(stop.id, {
          stopId: stop.id,
          bookingId: stop.bookingId ?? null,
          passengerId: stop.passengerId ?? null,
          stopOrder: stop.stopOrder,
          stopType: String(stop.stopType),
          etaSec: cumulativeSec,
          etaMin: Math.max(1, Math.round(cumulativeSec / 60)),
          distanceM: cumulativeDistM,
          isNextStop: true,
        });
      } else {
        const prevStop = sorted[i - 1];
        const legDistM = Math.round(
          this.haversineMeters(
            prevStop.latitude,
            prevStop.longitude,
            stop.latitude,
            stop.longitude,
          ) * 1.25, // hệ số đường thực tế ~1.25x đường chim bay
        );

        let plannedLegSec = 0;
        if (stop.plannedArrival && prevStop.plannedArrival) {
          const tCurr = new Date(stop.plannedArrival).getTime();
          const tPrev = new Date(
            prevStop.plannedDeparture || prevStop.plannedArrival,
          ).getTime();
          if (Number.isFinite(tCurr) && Number.isFinite(tPrev) && tCurr > tPrev) {
            plannedLegSec = Math.round((tCurr - tPrev) / 1000);
          }
        }
        if (plannedLegSec <= 0) {
          // Ước lượng theo vận tốc trung bình 36 km/h (10 m/s) nếu không có plannedArrival
          plannedLegSec = Math.max(60, Math.round(legDistM / 10));
        }

        // Nếu 2 điểm dừng trùng vị trí (<= 50m), không cộng thời gian di chuyển dư thừa
        const isClusteredSameSpot = legDistM <= 50;
        const addedSec = isClusteredSameSpot ? 30 : plannedLegSec + dwellSec;

        cumulativeSec += addedSec;
        cumulativeDistM += isClusteredSameSpot ? 0 : legDistM;

        results.set(stop.id, {
          stopId: stop.id,
          bookingId: stop.bookingId ?? null,
          passengerId: stop.passengerId ?? null,
          stopOrder: stop.stopOrder,
          stopType: String(stop.stopType),
          etaSec: cumulativeSec,
          etaMin: Math.max(1, Math.round(cumulativeSec / 60)),
          distanceM: cumulativeDistM,
          isNextStop: false,
        });
      }
    }

    return results;
  }

  // ===========================================================================
  // 2. STATEFUL REALTIME TRACKING PIPELINE (DB + RouteProvider + Notifications)
  // ===========================================================================

  /**
   * Thông báo cho RealtimeEtaService biết điểm dừng hiện tại đã thay đổi
   * để huỷ bỏ các kết quả Route API in-flight cũ (chống Race Condition).
   */
  public notifyStopAdvanced(tripId: number, newActiveStopId: number | null) {
    const existing = this.legStates.get(tripId);
    if (existing && existing.stopId !== newActiveStopId) {
      this.legStates.delete(tripId);
    }
  }

  /**
   * Tính tổng quãng đường bộ ước lượng (mét) dọc theo chuỗi trạm đã chốt từ điểm mốc khởi đầu
   * tới `targetStopId` (dùng làm mẫu số cố định `dTotal` cho thanh tiến trình 0% -> 100%,
   * chống lỗi tụt/đứng cứng ở 5% khi server restart hoặc Simulator nhảy thẳng tới ngưỡng 5 phút).
   * - Giai đoạn 1 (PICKUP): tổng quãng đường dọc `ORIGIN -> ... -> myPickupStop`
   * - Giai đoạn 2 (DROPOFF): tổng quãng đường dọc `myPickupStop -> ... -> myDropoffStop`
   */
  public computePlannedChainDistanceM(params: {
    allStops: Array<{
      id: number;
      stopOrder: number;
      stopType: StopType | string;
      bookingId?: number | null;
      latitude: number;
      longitude: number;
    }>;
    targetStopId: number;
    targetStopType: StopType | string;
    bookingId?: number | null;
    originLat?: number | null;
    originLng?: number | null;
  }): number {
    const {
      allStops,
      targetStopId,
      targetStopType,
      bookingId,
      originLat,
      originLng,
    } = params;

    const sorted = (allStops || [])
      .slice()
      .sort((a, b) => a.stopOrder - b.stopOrder);
    const targetIdx = sorted.findIndex((s) => s.id === targetStopId);
    if (targetIdx < 0) return 0;

    let startIdx = 0;
    if (targetStopType === StopType.DROPOFF && bookingId) {
      const pickupIdx = sorted.findIndex(
        (s) => s.bookingId === bookingId && s.stopType === StopType.PICKUP,
      );
      if (pickupIdx >= 0 && pickupIdx < targetIdx) {
        startIdx = pickupIdx;
      }
    }

    let totalRoadM = 0;

    // Nếu Giai đoạn 1 và không có trạm ORIGIN ở đầu mảng, dùng toạ độ originLat/originLng của Trip
    if (
      startIdx === 0 &&
      targetStopType === StopType.PICKUP &&
      sorted[0]?.stopType !== StopType.ORIGIN &&
      Number.isFinite(originLat) &&
      Number.isFinite(originLng)
    ) {
      totalRoadM += Math.round(
        this.haversineMeters(
          Number(originLat),
          Number(originLng),
          sorted[0].latitude,
          sorted[0].longitude,
        ) * 1.25,
      );
    }

    for (let i = startIdx; i < targetIdx; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (!a || !b) continue;
      totalRoadM += Math.round(
        this.haversineMeters(a.latitude, a.longitude, b.latitude, b.longitude) *
          1.25,
      );
    }

    // Fallback: nếu vẫn = 0 nhưng có originLat/Lng (trường hợp mảng chỉ có 1 trạm)
    if (
      totalRoadM <= 0 &&
      Number.isFinite(originLat) &&
      Number.isFinite(originLng)
    ) {
      const target = sorted[targetIdx];
      totalRoadM = Math.round(
        this.haversineMeters(
          Number(originLat),
          Number(originLng),
          target.latitude,
          target.longitude,
        ) * 1.25,
      );
    }

    return Math.max(0, totalRoadM);
  }

  /**
   * Khởi tạo trước mốc khoảng cách chuẩn cho tất cả hành khách khi `startTrip`
   * để đảm bảo thanh tiến trình đồng bộ 100% ngay từ giây đầu tiên.
   */
  public initTripBaselines(params: {
    tripId: number;
    originLat: number;
    originLng: number;
    routeStops: Array<{
      id: number;
      stopOrder: number;
      stopType: StopType | string;
      bookingId?: number | null;
      latitude: number;
      longitude: number;
    }>;
  }) {
    const { tripId, originLat, originLng, routeStops } = params;
    for (const stop of routeStops || []) {
      if (
        !stop.bookingId ||
        (stop.stopType !== StopType.PICKUP && stop.stopType !== StopType.DROPOFF)
      ) {
        continue;
      }
      const plannedM = this.computePlannedChainDistanceM({
        allStops: routeStops,
        targetStopId: stop.id,
        targetStopType: stop.stopType,
        bookingId: stop.bookingId,
        originLat,
        originLng,
      });
      if (plannedM > 0) {
        this.getOrInitPassengerInitialDistanceM(
          tripId,
          stop.bookingId,
          stop.id,
          plannedM,
          plannedM,
        );
      }
    }
  }

  /**
   * Lấy hoặc khởi tạo mốc khoảng cách ban đầu cho hành khách để tính % tiến trình nhất quán
   * giữa kênh WebSocket (`eta:update`) và kênh HTTP (`tracking-overview`).
   */
  public getOrInitPassengerInitialDistanceM(
    tripId: number,
    bookingId: number,
    stopId: number,
    currentDistanceM: number,
    originToStopFallbackM?: number,
  ): number {
    const distKey = `${tripId}:booking:${bookingId}:stop:${stopId}`;
    const existing = this.passengerInitialDistances.get(distKey);
    const baseline = Math.max(
      currentDistanceM,
      originToStopFallbackM ?? 0,
      100,
    );
    if (!existing || currentDistanceM > existing) {
      const nextInitial = Math.max(existing ?? 0, baseline);
      this.passengerInitialDistances.set(distKey, nextInitial);
      return nextInitial;
    }
    return existing;
  }

  /**
   * Xoá sạch trạng thái bộ nhớ của chuyến khi hoàn tất chuyến đi
   */
  public clearTripState(tripId: number) {
    this.legStates.delete(tripId);
    for (const key of Array.from(this.passengerInitialDistances.keys())) {
      if (key.startsWith(`${tripId}:`)) {
        this.passengerInitialDistances.delete(key);
      }
    }
    for (const key of Array.from(this.notifiedApproachingStops.values())) {
      if (key.startsWith(`${tripId}:`)) {
        this.notifiedApproachingStops.delete(key);
      }
    }
  }

  /**
   * Xử lý ping vị trí GPS mới từ Tài xế:
   * 1. Tìm điểm dừng kế tiếp S_next của chuyến
   * 2. Kiểm tra Geofence 200m (có Monotonic Latch & Hysteresis 250m) -> tự động chuyển APPROACHING + tạo In-App Notification
   * 3. Áp dụng Multi-tier Throttling & Minimum Cooldown 5s gọi RouteProvider (nếu cần)
   * 4. Kiểm tra chống Race Condition nếu điểm dừng đã thay đổi trong lúc chờ API
   * 5. Tính toán ETA & Progress % cá nhân hoá cho tất cả hành khách trên chuyến
   */
  public async processDriverLocationUpdate(params: {
    tripId: number;
    lat: number;
    lng: number;
    speed?: number;
    heading?: number;
    nowMs?: number;
  }): Promise<ProcessLocationEtaResult> {
    const {
      tripId,
      lat,
      lng,
      speed = 0,
      nowMs = Date.now(),
    } = params;

    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        routeStops: {
          orderBy: { stopOrder: 'asc' },
          include: {
            booking: {
              select: {
                id: true,
                passengerId: true,
                status: true,
              },
            },
          },
        },
        bookings: {
          where: {
            status: {
              in: [
                BookingStatus.CONFIRMED,
                BookingStatus.PICKED_UP,
                BookingStatus.IN_TRANSIT,
              ],
            },
          },
        },
      },
    });

    if (!trip || trip.status !== 'IN_PROGRESS') {
      return {
        tripId,
        activeStopId: null,
        tier: null,
        calledExternalApi: false,
        discardedStale: false,
        autoTransitionedApproaching: false,
        passengerUpdates: [],
      };
    }

    // Lọc các điểm dừng chưa hoàn tất (bỏ qua điểm ORIGIN hoặc các điểm đã COMPLETED / SKIPPED)
    const activeRouteStops = (trip.routeStops || []).filter(
      (s) =>
        s.stopType !== StopType.ORIGIN &&
        s.status !== StopStatus.COMPLETED &&
        s.status !== StopStatus.SKIPPED,
    );

    if (activeRouteStops.length === 0) {
      return {
        tripId,
        activeStopId: null,
        tier: null,
        calledExternalApi: false,
        discardedStale: false,
        autoTransitionedApproaching: false,
        passengerUpdates: [],
      };
    }

    const nextStop = activeRouteStops[0];
    const directDistToNextM = Math.round(
      this.haversineMeters(lat, lng, nextStop.latitude, nextStop.longitude),
    );

    // Khởi tạo hoặc lấy trạng thái chặng hiện tại
    let legState = this.legStates.get(tripId);
    if (!legState || legState.stopId !== nextStop.id) {
      const initSpeedMs = Math.max(
        Number.isFinite(speed) && speed > 0 ? (speed * 1000) / 3600 : 0,
        RealtimeEtaService.MIN_EFFECTIVE_SPEED_MS,
      );
      const initRoadDistM =
        directDistToNextM <= RealtimeEtaService.GEOFENCE_ENTER_M
          ? directDistToNextM
          : Math.round(directDistToNextM * 1.25);
      legState = {
        tripId,
        stopId: nextStop.id,
        stopOrder: nextStop.stopOrder,
        generationId: (legState?.generationId ?? 0) + 1,
        initialDistanceM: Math.max(initRoadDistM, 100),
        lastApiCallAtMs: 0,
        lastApiLat: lat,
        lastApiLng: lng,
        lastRouteDurationSec: Math.max(
          30,
          Math.round(initRoadDistM / initSpeedMs),
        ),
        lastRouteDistanceM: initRoadDistM,
        approachingLatched: nextStop.status === StopStatus.APPROACHING,
        notifiedApproaching: this.notifiedApproachingStops.has(
          `${tripId}:${nextStop.id}`,
        ),
      };
      this.legStates.set(tripId, legState);
    }

    const snapshotGenerationId = legState.generationId;
    const snapshotStopId = legState.stopId;

    // ── Kiểm tra điều kiện gọi Route API ngoài (Throttling 3 tầng + Cooldown 5s) ──
    const hasInitialRoute = legState.lastApiCallAtMs > 0;
    const elapsedSecSinceLastCall = hasInitialRoute
      ? Math.max(0, (nowMs - legState.lastApiCallAtMs) / 1000)
      : 999999;
    const movedDeltaMFromLastCall = hasInitialRoute
      ? this.haversineMeters(
          legState.lastApiLat,
          legState.lastApiLng,
          lat,
          lng,
        )
      : 999999;

    const shouldCallApi =
      Boolean(this.routeProvider) &&
      this.shouldCallExternalRouteApi({
        distanceToTargetM: directDistToNextM,
        elapsedSecSinceLastCall,
        movedDeltaMFromLastCall,
        hasInitialRoute,
      });

    let calledExternalApi = false;

    if (shouldCallApi && this.routeProvider) {
      try {
        const routeResult = await this.routeProvider.route(
          [
            { lat, lng },
            { lat: nextStop.latitude, lng: nextStop.longitude },
          ],
          'car',
        );

        // Chống Race Condition: Kiểm tra xem trong lúc chờ Route API trả về,
        // tài xế có bấm hoàn thành trạm để chuyển sang trạm mới hay chưa
        const currentLegState = this.legStates.get(tripId);
        if (
          !currentLegState ||
          currentLegState.stopId !== snapshotStopId ||
          currentLegState.generationId !== snapshotGenerationId
        ) {
          this.logger.debug(
            `[RealtimeEtaService] Discarding stale in-flight ETA for stop ${snapshotStopId} on trip ${tripId}`,
          );
          return {
            tripId,
            activeStopId: currentLegState?.stopId ?? null,
            tier: null,
            calledExternalApi: true,
            discardedStale: true,
            autoTransitionedApproaching: false,
            passengerUpdates: [],
          };
        }

        calledExternalApi = true;
        legState.lastApiCallAtMs = nowMs;
        legState.lastApiLat = lat;
        legState.lastApiLng = lng;
        const rawDist =
          routeResult.distanceM ??
          (routeResult as any).distanceMeters ??
          directDistToNextM;
        const rawDur =
          routeResult.durationSec ??
          (routeResult as any).durationSeconds ??
          60;
        const rawPoly =
          routeResult.polyline ?? (routeResult as any).encodedPolyline;

        legState.lastRouteDistanceM = Math.max(
          directDistToNextM,
          Math.round(rawDist),
        );
        if (rawDist > 0 && rawDist < directDistToNextM) {
          const scale = legState.lastRouteDistanceM / rawDist;
          legState.lastRouteDurationSec =
            rawDur > 0
              ? Math.max(10, Math.round(rawDur * scale))
              : Math.round(
                  legState.lastRouteDistanceM /
                    RealtimeEtaService.MIN_EFFECTIVE_SPEED_MS,
                );
        } else {
          legState.lastRouteDurationSec = Math.max(10, Math.round(rawDur));
        }
        if (rawPoly) {
          legState.lastEncodedPolyline = rawPoly;
        }
        if (legState.lastRouteDistanceM > legState.initialDistanceM) {
          legState.initialDistanceM = legState.lastRouteDistanceM;
        }
      } catch (err: any) {
        this.logger.warn(
          `[RealtimeEtaService] External route call failed, using Haversine fallback: ${err?.message}`,
        );
      }
    }

    // Tính toán ETA an toàn số học cho trạm kế tiếp S_next
    // Thống nhất dùng khoảng cách đường bộ (VietMap Route hoặc Haversine x 1.25 ngoài Geofence)
    // để khớp 100% giữa kênh WebSocket và kênh HTTP tracking-overview, tránh giật % & km.
    const elapsedForInterpolation =
      calledExternalApi || legState.lastApiCallAtMs === 0
        ? 0
        : Math.max(0, (nowMs - legState.lastApiCallAtMs) / 1000);

    const effectiveNextDistM =
      directDistToNextM <= RealtimeEtaService.GEOFENCE_ENTER_M
        ? directDistToNextM
        : legState.lastApiCallAtMs > 0 && legState.lastRouteDistanceM > 0
        ? legState.lastRouteDistanceM
        : Math.round(directDistToNextM * 1.25);

    const safeNextEta = this.computeSafeEta({
      distanceM: effectiveNextDistM,
      speedKmh: speed,
      lastDurationSec: legState.lastRouteDurationSec,
      elapsedSec: elapsedForInterpolation,
    });

    // ── Đánh giá Trigger APPROACHING (ETA <= 5 phút hoặc d <= 200m) với Monotonic Latch ──
    const approachingEval = this.evaluateApproachingTrigger({
      etaMin: safeNextEta.etaMin,
      durationSec: safeNextEta.durationSec,
      distanceM: directDistToNextM,
      previouslyLatched: legState.approachingLatched,
      alreadyNotified: legState.notifiedApproaching,
    });

    legState.approachingLatched = approachingEval.latched;

    let autoTransitionedApproaching = false;
    let approachingStopPayload: ProcessLocationEtaResult['approachingStopPayload'];

    if (
      approachingEval.isApproaching &&
      nextStop.status === StopStatus.PENDING
    ) {
      try {
        await this.prisma.routeStop.update({
          where: { id: nextStop.id },
          data: { status: StopStatus.APPROACHING },
        });
        nextStop.status = StopStatus.APPROACHING;
        autoTransitionedApproaching = true;
        approachingStopPayload = {
          tripId,
          stopId: nextStop.id,
          bookingId: nextStop.bookingId ?? null,
          stopType: nextStop.stopType,
          status: StopStatus.APPROACHING,
          timestamp: new Date(nowMs).toISOString(),
        };
      } catch (err: any) {
        this.logger.warn(
          `[RealtimeEtaService] Could not update stop ${nextStop.id} to APPROACHING: ${err?.message}`,
        );
      }
    }

    // Gửi thông báo In-App DRIVER_ARRIVING đúng 1 lần khi ETA <= 5 min tới điểm đón HOẶC điểm trả
    if (
      approachingEval.shouldTriggerNotification &&
      (nextStop.stopType === StopType.PICKUP ||
        nextStop.stopType === StopType.DROPOFF) &&
      nextStop.booking?.passengerId
    ) {
      legState.notifiedApproaching = true;
      this.notifiedApproachingStops.add(`${tripId}:${nextStop.id}`);
      if (this.notificationsService) {
        try {
          const isDropoffAlert = nextStop.stopType === StopType.DROPOFF;
          await this.notificationsService.create(
            nextStop.booking.passengerId,
            NotificationType.DRIVER_ARRIVING,
            isDropoffAlert ? 'Sắp đến điểm trả!' : 'Tài xế đang đến gần!',
            isDropoffAlert
              ? `Xe sắp đến điểm trả của bạn (còn ~${safeNextEta.etaMin} phút). Quý khách vui lòng chuẩn bị hành lý.`
              : `Xe đang đến gần điểm đón của bạn (còn ~${safeNextEta.etaMin} phút). Quý khách vui lòng chuẩn bị sẵn sàng.`,
            tripId,
          );
        } catch (err: any) {
          this.logger.warn(
            `[RealtimeEtaService] Failed to create DRIVER_ARRIVING notification: ${err?.message}`,
          );
        }
      }
    }

    // Tính toán Dynamic Cumulative ETA cho tất cả các trạm phía sau (thống nhất nguồn khoảng cách đường bộ)
    const cumulativeMap = this.computeCumulativeDownstreamEtas({
      nextStopEtaSec: safeNextEta.durationSec,
      nextStopDistanceM: effectiveNextDistM,
      pendingStops: activeRouteStops.map((s) => ({
        id: s.id,
        stopOrder: s.stopOrder,
        stopType: s.stopType,
        bookingId: s.bookingId,
        passengerId: s.booking?.passengerId ?? null,
        latitude: s.latitude,
        longitude: s.longitude,
        plannedArrival: s.plannedArrival,
        plannedDeparture: s.plannedDeparture,
        status: s.status,
      })),
    });

    // Tạo danh sách gói tin `eta:update` cá nhân hoá cho từng hành khách
    const passengerUpdates: PersonalizedEtaUpdatePayload[] = [];
    const nowIso = new Date(nowMs).toISOString();

    for (const booking of trip.bookings) {
      // Giai đoạn 1 (CONFIRMED): theo dõi điểm PICKUP của khách đó
      // Giai đoạn 2 (PICKED_UP / IN_TRANSIT): theo dõi điểm DROPOFF của khách đó
      const targetStopType =
        booking.status === BookingStatus.PICKED_UP ||
        booking.status === BookingStatus.IN_TRANSIT
          ? StopType.DROPOFF
          : StopType.PICKUP;

      const targetStop = activeRouteStops.find(
        (s) => s.bookingId === booking.id && s.stopType === targetStopType,
      );

      if (!targetStop) continue;

      const stopEtaInfo = cumulativeMap.get(targetStop.id);
      if (!stopEtaInfo) continue;

      // Mốc khoảng cách chuẩn dọc lộ trình đã chốt (ORIGIN -> pickup hoặc pickup -> dropoff)
      // Khắc phục triệt để lỗi thanh tiến trình kẹt ở 5% khi restart server hoặc nhảy Simulator!
      const plannedBaselineM = this.computePlannedChainDistanceM({
        allStops: trip.routeStops || [],
        targetStopId: targetStop.id,
        targetStopType,
        bookingId: booking.id,
        originLat: trip.originLat,
        originLng: trip.originLng,
      });

      const initialDistForPassenger = this.getOrInitPassengerInitialDistanceM(
        tripId,
        booking.id,
        targetStop.id,
        stopEtaInfo.distanceM,
        plannedBaselineM,
      );

      const progressPercent = this.computeSafeProgressPercent(
        stopEtaInfo.distanceM,
        initialDistForPassenger,
        targetStop.status,
      );

      let journeyStatus: PersonalizedEtaUpdatePayload['journeyStatus'] =
        'EN_ROUTE';
      let statusMessage = `Tài xế còn cách bạn ${stopEtaInfo.etaMin} phút (${(
        stopEtaInfo.distanceM / 1000
      ).toFixed(1)} km)`;

      if (targetStop.status === StopStatus.ARRIVED) {
        journeyStatus = 'ARRIVED';
        statusMessage =
          targetStopType === StopType.DROPOFF
            ? 'Bạn đã đến điểm trả an toàn!'
            : 'Tài xế đã đến điểm đón - Xe đang đợi bạn!';
      } else if (
        targetStop.status === StopStatus.APPROACHING ||
        (stopEtaInfo.isNextStop &&
          (stopEtaInfo.etaMin <=
            RealtimeEtaService.APPROACHING_ETA_MIN_THRESHOLD ||
            stopEtaInfo.distanceM <= RealtimeEtaService.GEOFENCE_ENTER_M))
      ) {
        journeyStatus = 'APPROACHING';
        if (targetStopType === StopType.DROPOFF) {
          statusMessage =
            stopEtaInfo.distanceM <= RealtimeEtaService.GEOFENCE_ENTER_M
              ? 'Xe đang đến gần (< 200m) điểm trả — Vui lòng chuẩn bị hành lý!'
              : `Sắp đến điểm trả (còn ~${stopEtaInfo.etaMin} phút) — Vui lòng chuẩn bị hành lý!`;
        } else {
          statusMessage =
            stopEtaInfo.distanceM <= RealtimeEtaService.GEOFENCE_ENTER_M
              ? 'Xe đang đến gần (< 200m) - Vui lòng chuẩn bị ra điểm đón!'
              : `Xe đang đến gần điểm đón (còn ~${stopEtaInfo.etaMin} phút) - Vui lòng chuẩn bị sẵn sàng!`;
        }
      } else if (targetStopType === StopType.DROPOFF) {
        journeyStatus = 'IN_TRANSIT';
        statusMessage = `Đang trên xe về điểm trả • Còn ~${stopEtaInfo.etaMin} phút`;
      } else if (!stopEtaInfo.isNextStop) {
        journeyStatus = 'EN_ROUTE';
        statusMessage = `Tài xế đang hoàn tất các điểm đón trước (dự kiến đón bạn sau ${stopEtaInfo.etaMin} phút)`;
      }

      passengerUpdates.push({
        tripId,
        nextStopId: nextStop.id,
        targetStopId: targetStop.id,
        stopOrder: targetStop.stopOrder,
        stopType: targetStop.stopType,
        distanceM: stopEtaInfo.distanceM,
        durationSec: stopEtaInfo.etaSec,
        etaMin:
          targetStop.status === StopStatus.ARRIVED ? 0 : stopEtaInfo.etaMin,
        progressPercent,
        targetBookingId: booking.id,
        passengerId: booking.passengerId,
        isNextStop: stopEtaInfo.isNextStop,
        journeyStatus,
        statusMessage,
        timestamp: nowIso,
      });
    }

    return {
      tripId,
      activeStopId: nextStop.id,
      tier: safeNextEta.tier,
      calledExternalApi,
      discardedStale: false,
      autoTransitionedApproaching,
      approachingStopPayload,
      passengerUpdates,
    };
  }
}
