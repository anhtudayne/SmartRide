import { Injectable, Logger, Optional } from '@nestjs/common';
import { Stop } from '../optimization/optimization.types.js';
import { SystemConfigService } from '../system-config/system-config.service.js';

export interface StopEtaDetail {
  stopId: string;
  stopIndex: number;
  bookingId?: string;
  arrival: Date;
  departure: Date;
  arrivalEpochSec: number;
  departureEpochSec: number;
  relativeArrivalSec: number;
  relativeDepartureSec: number;
  serviceSec: number;
  legDurationFromPrevSec: number;
}

export interface BookingEtaDetail {
  bookingId: string;
  estimatedPickupTime: Date;
  estimatedDropoffTime: Date;
  pickupWindowStart: Date;
  pickupWindowEnd: Date;
  promisedPickupTime: Date | null;
  inVehicleDurationSec: number;
  inVehicleDurationMin: number;
  etaQuality: 'ESTIMATED' | 'COMMITTED';
}

export interface EtaPropagationInput {
  orderedStops: Stop[];
  departureTime: Date;
  /**
   * Danh sách thời gian di chuyển (giây) của từng chặng liên tiếp:
   * legDurationsSec[k] là thời gian đi từ orderedStops[k] -> orderedStops[k + 1]
   * Độ dài mảng = orderedStops.length - 1
   */
  legDurationsSec?: number[];
  /**
   * Hàm callback tra cứu thời gian di chuyển (giây) giữa 2 điểm dừng liên tiếp
   */
  getLegDurationSec?: (from: Stop, to: Stop, legIndex: number) => number;
  /**
   * Thời gian dừng phục vụ mặc định tại điểm đón/trả (giây), mặc định 120s
   */
  defaultServiceSec?: number;
  /**
   * Trạng thái chuyến đã khoá lộ trình (Freeze T-2h) hay chưa
   */
  isFrozen?: boolean;
  /**
   * Biên độ sớm trước Freeze (phút), mặc định lấy từ EPSILON_MINUS (10 phút)
   */
  epsilonMinusMin?: number;
  /**
   * Biên độ trễ trước Freeze (phút), mặc định lấy từ EPSILON_PLUS (15 phút)
   */
  epsilonPlusMin?: number;
}

export interface EtaCalculationResult {
  arrivals: Date[];
  departures: Date[];
  arrivalsSec: number[];
  departuresSec: number[];
  relativeArrivalsSec: number[];
  relativeDeparturesSec: number[];
  totalDriverDurationSec: number;
  totalTripDurationSec: number;
  stopEtas: StopEtaDetail[];
  bookingEtas: Map<string, BookingEtaDetail>;
}

/**
 * Sprint 4 — Task 4.1: EtaCalculatorService
 *
 * Triển khai thuật toán Lan truyền ETA toàn tuyến (Mục 13.2 & 13.5 nghiên cứu):
 *   T_{v_{k+1}} = max(e_{v_{k+1}}, T_{v_k} + s_{v_k} + tau(v_k, v_{k+1}))
 *   D_{v_k}     = T_{v_k} + s_{v_k}
 *
 * Hỗ trợ 2 giai đoạn chất lượng ETA (Deferred Commitment):
 * - Trước Freeze (isFrozen = false):
 *     etaQuality = 'ESTIMATED'
 *     Khoảng đón dự kiến: [max(t0, ETA - epsilonMinus), ETA + epsilonPlus] (mặc định [-10p, +15p])
 *     promisedPickupTime = null
 * - Sau Freeze (isFrozen = true):
 *     etaQuality = 'COMMITTED'
 *     Time Window cam kết: [ETA - 10p, ETA + 10p]
 *     promisedPickupTime = ETA
 */
@Injectable()
export class EtaCalculatorService {
  private readonly logger = new Logger(EtaCalculatorService.name);

  private readonly DEFAULT_SERVICE_SEC = 120; // 2 phút dừng đón/trả
  private readonly DEFAULT_EPSILON_MINUS_MIN = 10; // -10 phút
  private readonly DEFAULT_EPSILON_PLUS_MIN = 15; // +15 phút
  private readonly FROZEN_WINDOW_BUFFER_MIN = 10; // ±10 phút sau khi Freeze

  constructor(
    @Optional()
    private readonly systemConfigService?: SystemConfigService,
  ) {}

  /**
   * Lan truyền ETA qua chuỗi điểm dừng thực tế đã sắp xếp tối ưu
   */
  async propagateEta(input: EtaPropagationInput): Promise<EtaCalculationResult> {
    const {
      orderedStops,
      departureTime,
      legDurationsSec,
      getLegDurationSec,
      isFrozen = false,
    } = input;

    if (!orderedStops || orderedStops.length === 0) {
      return {
        arrivals: [],
        departures: [],
        arrivalsSec: [],
        departuresSec: [],
        relativeArrivalsSec: [],
        relativeDeparturesSec: [],
        totalDriverDurationSec: 0,
        totalTripDurationSec: 0,
        stopEtas: [],
        bookingEtas: new Map(),
      };
    }

    const epsilonMinusMin =
      input.epsilonMinusMin ??
      (await this.getConfigNumber('EPSILON_MINUS', this.DEFAULT_EPSILON_MINUS_MIN));
    const epsilonPlusMin =
      input.epsilonPlusMin ??
      (await this.getConfigNumber('EPSILON_PLUS', this.DEFAULT_EPSILON_PLUS_MIN));
    const defaultServiceSec = input.defaultServiceSec ?? this.DEFAULT_SERVICE_SEC;

    const t0EpochSec = Math.floor(new Date(departureTime).getTime() / 1000);
    const t0Ms = new Date(departureTime).getTime();

    const arrivals: Date[] = [];
    const departures: Date[] = [];
    const arrivalsSec: number[] = [];
    const departuresSec: number[] = [];
    const relativeArrivalsSec: number[] = [];
    const relativeDeparturesSec: number[] = [];
    const stopEtas: StopEtaDetail[] = [];

    let totalDriverDurationSec = 0;
    let currentEpochSec = t0EpochSec;

    for (let k = 0; k < orderedStops.length; k++) {
      const stop = orderedStops[k];
      let legDurationSec = 0;

      if (k > 0) {
        const prevStop = orderedStops[k - 1];
        if (legDurationsSec && legDurationsSec[k - 1] !== undefined) {
          legDurationSec = Math.max(0, Math.round(legDurationsSec[k - 1]));
        } else if (getLegDurationSec) {
          legDurationSec = Math.max(0, Math.round(getLegDurationSec(prevStop, stop, k - 1)));
        } else {
          legDurationSec = this.estimateLegDurationSec(prevStop, stop);
        }

        totalDriverDurationSec += legDurationSec;
        currentEpochSec += legDurationSec;
      }

      // Áp dụng ràng buộc cận dưới cửa sổ thời gian e_{v_k} nếu có:
      // T_{v_k} = max(e_{v_k}, prevDeparture + tau)
      if (stop.earliestSec !== undefined && stop.earliestSec !== null) {
        // earliestSec có thể là giây tương đối tính từ t0 hoặc epoch giây
        const earliestEpochSec =
          stop.earliestSec > 1_000_000_000
            ? stop.earliestSec
            : t0EpochSec + stop.earliestSec;
        if (currentEpochSec < earliestEpochSec) {
          currentEpochSec = earliestEpochSec;
        }
      }

      const arrivalEpochSec = currentEpochSec;
      const isTerminalStop =
        stop.type === 'ORIGIN' ||
        stop.type === 'DESTINATION' ||
        k === 0 ||
        k === orderedStops.length - 1;

      const serviceSec =
        stop.serviceSec !== undefined
          ? stop.serviceSec
          : isTerminalStop
          ? 0
          : defaultServiceSec;

      const departureEpochSec = arrivalEpochSec + serviceSec;
      currentEpochSec = departureEpochSec;

      const arrivalDate = new Date(arrivalEpochSec * 1000);
      const departureDate = new Date(departureEpochSec * 1000);
      const relArrSec = arrivalEpochSec - t0EpochSec;
      const relDepSec = departureEpochSec - t0EpochSec;

      arrivals.push(arrivalDate);
      departures.push(departureDate);
      arrivalsSec.push(arrivalEpochSec);
      departuresSec.push(departureEpochSec);
      relativeArrivalsSec.push(relArrSec);
      relativeDeparturesSec.push(relDepSec);

      stopEtas.push({
        stopId: stop.id,
        stopIndex: k,
        bookingId: stop.bookingId,
        arrival: arrivalDate,
        departure: departureDate,
        arrivalEpochSec,
        departureEpochSec,
        relativeArrivalSec: relArrSec,
        relativeDepartureSec: relDepSec,
        serviceSec,
        legDurationFromPrevSec: legDurationSec,
      });
    }

    const lastArrivalEpochSec =
      arrivalsSec.length > 0 ? arrivalsSec[arrivalsSec.length - 1] : t0EpochSec;
    const totalTripDurationSec = Math.max(0, lastArrivalEpochSec - t0EpochSec);

    // Tổng hợp ETA cho từng Booking
    const bookingEtas = this.buildBookingEtaMap(
      orderedStops,
      stopEtas,
      t0Ms,
      isFrozen,
      epsilonMinusMin,
      epsilonPlusMin,
    );

    return {
      arrivals,
      departures,
      arrivalsSec,
      departuresSec,
      relativeArrivalsSec,
      relativeDeparturesSec,
      totalDriverDurationSec,
      totalTripDurationSec,
      stopEtas,
      bookingEtas,
    };
  }

  /**
   * Tính toán khoảng đón dự kiến [pickupWindowStart, pickupWindowEnd] cho một thời điểm ETA
   */
  calculatePickupWindow(
    estimatedPickupTime: Date,
    departureTime: Date,
    isFrozen = false,
    epsilonMinusMin = this.DEFAULT_EPSILON_MINUS_MIN,
    epsilonPlusMin = this.DEFAULT_EPSILON_PLUS_MIN,
  ): { pickupWindowStart: Date; pickupWindowEnd: Date; promisedPickupTime: Date | null } {
    const etaMs = estimatedPickupTime.getTime();
    const depMs = departureTime.getTime();

    if (isFrozen) {
      const bufferMs = this.FROZEN_WINDOW_BUFFER_MIN * 60 * 1000;
      return {
        pickupWindowStart: new Date(Math.max(depMs, etaMs - bufferMs)),
        pickupWindowEnd: new Date(etaMs + bufferMs),
        promisedPickupTime: new Date(etaMs),
      };
    }

    const startMs = Math.max(depMs, etaMs - epsilonMinusMin * 60 * 1000);
    const endMs = etaMs + epsilonPlusMin * 60 * 1000;

    return {
      pickupWindowStart: new Date(startMs),
      pickupWindowEnd: new Date(endMs),
      promisedPickupTime: null,
    };
  }

  private buildBookingEtaMap(
    orderedStops: Stop[],
    stopEtas: StopEtaDetail[],
    t0Ms: number,
    isFrozen: boolean,
    epsilonMinusMin: number,
    epsilonPlusMin: number,
  ): Map<string, BookingEtaDetail> {
    const rawMap = new Map<
      string,
      { pickupEta?: StopEtaDetail; dropoffEta?: StopEtaDetail }
    >();

    for (let i = 0; i < orderedStops.length; i++) {
      const stop = orderedStops[i];
      const etaDetail = stopEtas[i];
      if (!stop.bookingId) continue;

      if (!rawMap.has(stop.bookingId)) {
        rawMap.set(stop.bookingId, {});
      }
      const entry = rawMap.get(stop.bookingId)!;

      if (stop.seats > 0 || stop.type === 'PICKUP') {
        entry.pickupEta = etaDetail;
      } else if (stop.seats < 0 || stop.type === 'DROPOFF') {
        entry.dropoffEta = etaDetail;
      }
    }

    const result = new Map<string, BookingEtaDetail>();
    const departureDate = new Date(t0Ms);

    for (const [bookingId, pair] of rawMap.entries()) {
      if (!pair.pickupEta || !pair.dropoffEta) continue;

      const estimatedPickupTime = pair.pickupEta.arrival;
      const estimatedDropoffTime = pair.dropoffEta.arrival;

      const windowInfo = this.calculatePickupWindow(
        estimatedPickupTime,
        departureDate,
        isFrozen,
        epsilonMinusMin,
        epsilonPlusMin,
      );

      const inVehicleDurationSec = Math.max(
        60,
        pair.dropoffEta.arrivalEpochSec - pair.pickupEta.arrivalEpochSec,
      );

      result.set(bookingId, {
        bookingId,
        estimatedPickupTime,
        estimatedDropoffTime,
        pickupWindowStart: windowInfo.pickupWindowStart,
        pickupWindowEnd: windowInfo.pickupWindowEnd,
        promisedPickupTime: windowInfo.promisedPickupTime,
        inVehicleDurationSec,
        inVehicleDurationMin: Math.round(inVehicleDurationSec / 60),
        etaQuality: isFrozen ? 'COMMITTED' : 'ESTIMATED',
      });

      // Hỗ trợ tra cứu cả bằng ID số thuần tuý (ví dụ 'B_15' -> '15')
      if (bookingId.startsWith('B_')) {
        const numericKey = bookingId.slice(2);
        result.set(numericKey, result.get(bookingId)!);
      }
    }

    return result;
  }

  /**
   * Ước lượng thời gian di chuyển (giây) giữa 2 toạ độ dựa trên khoảng cách Haversine
   * Dùng làm fallback khi không có ma trận hoặc kết quả Route API cho chặng cụ thể
   * Mô hình phân đoạn (piecewise):
   * - Nội đô (<= 15 km): 35 km/h (9.72 m/s), hệ số detour 1.3
   * - Cao tốc / liên tỉnh (> 15 km): 80 km/h (22.22 m/s), hệ số detour 1.15
   */
  public estimateLegDurationSec(from: { lat: number; lng: number }, to: { lat: number; lng: number }): number {
    const lat1 = (from.lat * Math.PI) / 180;
    const lon1 = (from.lng * Math.PI) / 180;
    const lat2 = (to.lat * Math.PI) / 180;
    const lon2 = (to.lng * Math.PI) / 180;

    const R = 6371000;
    const dLat = lat2 - lat1;
    const dLon = lon2 - lon1;

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distanceMeters = R * c;

    if (distanceMeters < 10) return 0;

    if (distanceMeters <= 15000) {
      // Vận tốc nội đô: 35 km/h = 9.72 m/s, detour 1.3
      const roadDistance = distanceMeters * 1.3;
      return Math.max(60, Math.round(roadDistance / 9.72));
    } else {
      // Vận tốc cao tốc / liên tỉnh: 80 km/h = 22.22 m/s, detour 1.15
      const roadDistance = distanceMeters * 1.15;
      return Math.max(300, Math.round(roadDistance / 22.22));
    }
  }

  private async getConfigNumber(key: string, defaultValue: number): Promise<number> {
    if (!this.systemConfigService) return defaultValue;
    try {
      const val = await this.systemConfigService.getNumber(key);
      return val ?? defaultValue;
    } catch {
      return defaultValue;
    }
  }
}

