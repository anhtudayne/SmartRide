import { Injectable, Logger, Optional } from '@nestjs/common';
import { MatrixBuilderService } from '../routing/matrix-builder.service.js';
import { PhaseDecomposerService } from '../optimization/phase-decomposer.service.js';
import { ConstraintCheckerService } from '../optimization/constraint-checker.service.js';
import {
  ALPHA_VALUES,
  OptimizationMode,
  Stop,
  StopType,
  StopPhase,
} from '../optimization/optimization.types.js';
import { SystemConfigService } from '../system-config/system-config.service.js';
import { SearchTripDto } from './dto/search-trip.dto.js';
import { MatrixCandidateTrip } from './matrix-filter.service.js';
import { MatchingCandidateInput } from '../optimization/matching-score.service.js';
import { LatLng } from '../routing/interfaces/types.js';

export interface WhatifPassedTrip {
  candidateInput: MatchingCandidateInput;
  matrixTrip: MatrixCandidateTrip;
  etaPickup: Date;
  etaPickupRange: [Date, Date];
  etaDropoff: Date;
  inVehicleMin: number;
}

@Injectable()
export class WhatifFilterService {
  private readonly logger = new Logger(WhatifFilterService.name);

  constructor(
    private readonly matrixBuilder: MatrixBuilderService,
    private readonly phaseDecomposer: PhaseDecomposerService,
    private readonly constraintChecker: ConstraintCheckerService,
    @Optional()
    private readonly systemConfig?: SystemConfigService,
  ) {}

  /**
   * Tầng 4: Thử nghiệm ghép ảo (What-If Insertion)
   * Chạy Seat-weighted Held-Karp + Phân rã 3 pha + Kiểm tra 6 ràng buộc C1 - C6
   * Rút gọn từ ~8 chuyến xuống ~3-5 chuyến khả thi tuyệt đối
   */
  async filter(
    candidates: MatrixCandidateTrip[],
    dto: SearchTripDto,
  ): Promise<WhatifPassedTrip[]> {
    if (candidates.length === 0) return [];

    const results: WhatifPassedTrip[] = [];

    for (const item of candidates) {
      try {
        const passedTrip = await this.evaluateWhatIf(item, dto);
        if (passedTrip) {
          results.push(passedTrip);
        }
      } catch (err: any) {
        this.logger.warn(
          `What-if evaluation failed for trip ${item.trip.id}: ${err.message}`,
        );
      }
    }

    return results;
  }

  private async evaluateWhatIf(
    item: MatrixCandidateTrip,
    dto: SearchTripDto,
  ): Promise<WhatifPassedTrip | null> {
    const { trip } = item;
    const vehicleCapacity = trip.seatsOffered || trip.vehicle?.seatCapacity || 4;

    // 1. Khởi tạo mốc S, B, E, K
    const originStop: Stop = {
      id: `ORIGIN_${trip.id}`,
      lat: trip.originLat,
      lng: trip.originLng,
      type: 'ORIGIN',
      seats: 0,
      serviceSec: 0,
    };

    const destinationStop: Stop = {
      id: `DEST_${trip.id}`,
      lat: trip.destinationLat,
      lng: trip.destinationLng,
      type: 'DESTINATION',
      seats: 0,
      serviceSec: 0,
    };

    const exitStop: Stop = {
      id: `EXIT_${trip.id}`,
      lat: trip.exitPointLat || trip.destinationLat,
      lng: trip.exitPointLng || trip.destinationLng,
      type: 'DESTINATION', // Mốc định hướng cuối Pha 1
      seats: 0,
      serviceSec: 0,
    };

    const entryStop: Stop = {
      id: `ENTRY_${trip.id}`,
      lat: trip.entryPointLat || trip.originLat,
      lng: trip.entryPointLng || trip.originLng,
      type: 'ORIGIN', // Mốc định hướng đầu Pha 3
      seats: 0,
      serviceSec: 0,
    };

    const serviceSecDefault = await this.getServiceSecDefault();
    const { epsilonMinusMin, epsilonPlusMin } = await this.getEpsilonWindow();

    // 2. Chuyển đổi các RouteStop hành khách hiện có sang Stop[] VÀ gắn directDurationSec cho từng booking cũ
    //    để ConstraintChecker kiểm tra C4 (Detour Fairness) cho TẤT CẢ hành khách (cũ + mới), đồng bộ với BookingEngineService
    const activeBookings: any[] = Array.isArray(trip.bookings) ? trip.bookings : [];
    const bookingMap = new Map<number, any>();
    for (const b of activeBookings) {
      bookingMap.set(b.id, b);
    }

    const passengerRouteStops = (trip.routeStops || []).filter(
      (rs: any) =>
        rs.stopType !== 'ORIGIN' &&
        rs.stopType !== 'DESTINATION' &&
        rs.bookingId !== null &&
        rs.bookingId !== undefined &&
        (bookingMap.size === 0 || bookingMap.has(rs.bookingId)),
    );

    const existingStops: Stop[] = passengerRouteStops.map((rs: any) => {
      const b = bookingMap.get(rs.bookingId);
      const isPickup = rs.stopType === 'PICKUP';
      const seatsCount = Math.abs(rs.passengerCount ?? b?.passengerCount ?? 1);
      const isEnRoute = rs.phase === 'ROUTE';

      let existingDirectSec: number | undefined;
      if (isPickup && b && b.pickupLat != null && b.dropoffLat != null) {
        existingDirectSec = this.estimateDirectDurationSec(
          { lat: Number(b.pickupLat), lng: Number(b.pickupLng) },
          { lat: Number(b.dropoffLat), lng: Number(b.dropoffLng) },
          trip.routeDetail,
        );
      }

      return {
        id: `RS_${rs.id}`,
        lat: rs.latitude,
        lng: rs.longitude,
        type: (isEnRoute ? 'EN_ROUTE' : rs.stopType) as StopType,
        phase: (rs.phase || (isPickup ? 'PICKUP_ZONE' : 'DROPOFF_ZONE')) as StopPhase,
        seats: isPickup ? seatsCount : -seatsCount,
        serviceSec: serviceSecDefault,
        bookingId: rs.bookingId ? `B_${rs.bookingId}` : undefined,
        routePosition: isEnRoute ? rs.routePosition ?? undefined : undefined,
        directDurationSec: existingDirectSec,
        address: rs.address || (isPickup ? b?.pickupAddress : b?.dropoffAddress),
      };
    });

    // 3. Tính thời gian đi thẳng của hành khách mới: R_new^dir (dùng cho ràng buộc C4)
    const directDurationSec = this.estimateDirectDurationSec(
      { lat: dto.pickup.lat, lng: dto.pickup.lng },
      { lat: dto.dropoff.lat, lng: dto.dropoff.lng },
      trip.routeDetail,
      item.pickupFraction,
      item.dropoffFraction,
    );

    // 4. Tạo 2 điểm dừng mới cho khách đang tìm kiếm
    // LƯU Ý QUAN TRỌNG:
    // Đối với khách dọc đường (isEnRoutePickup / isEnRouteDropoff), điểm dừng của xe nằm TRỰC TIẾP
    // TRÊN LỘ TRÌNH (closestPickupOnRoute / closestDropoffOnRoute, sau Tầng 4 sẽ được chốt thành Trạm Xăng gần nhất trên tuyến).
    const isEnRoutePickup = item.isEnRoutePickup || !item.isDoorToDoorPickup;
    const isEnRouteDropoff = item.isEnRouteDropoff || !item.isDoorToDoorDropoff;

    const pickupLat =
      isEnRoutePickup && item.closestPickupOnRoute
        ? item.closestPickupOnRoute.lat
        : dto.pickup.lat;
    const pickupLng =
      isEnRoutePickup && item.closestPickupOnRoute
        ? item.closestPickupOnRoute.lng
        : dto.pickup.lng;

    const formatWalkDistLabel = (meters?: number): string => {
      const m = Math.max(0, Math.round(meters || 0));
      return m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${m}m`;
    };

    const newPickupStop: Stop = {
      id: 'NEW_PICKUP',
      lat: pickupLat,
      lng: pickupLng,
      type: isEnRoutePickup ? 'EN_ROUTE' : 'PICKUP',
      phase: isEnRoutePickup ? 'ROUTE' : 'PICKUP_ZONE',
      seats: dto.seats,
      serviceSec: serviceSecDefault,
      bookingId: 'NEW_BOOKING',
      directDurationSec,
      address: isEnRoutePickup
        ? `Điểm đón trên tuyến (Khách tự di chuyển ~${formatWalkDistLabel(item.pickupWalkDistanceMeters)}): ${dto.pickup.address || ''}`
        : dto.pickup.address,
      routePosition:
        isEnRoutePickup && item.pickupFraction !== undefined && item.pickupFraction !== null
          ? item.pickupFraction * 100000
          : undefined,
    };

    const dropoffLat =
      isEnRouteDropoff && item.closestDropoffOnRoute
        ? item.closestDropoffOnRoute.lat
        : dto.dropoff.lat;
    const dropoffLng =
      isEnRouteDropoff && item.closestDropoffOnRoute
        ? item.closestDropoffOnRoute.lng
        : dto.dropoff.lng;

    const newDropoffStop: Stop = {
      id: 'NEW_DROPOFF',
      lat: dropoffLat,
      lng: dropoffLng,
      type: isEnRouteDropoff ? 'EN_ROUTE' : 'DROPOFF',
      phase: isEnRouteDropoff ? 'ROUTE' : 'DROPOFF_ZONE',
      seats: -dto.seats,
      serviceSec: serviceSecDefault,
      bookingId: 'NEW_BOOKING',
      address: isEnRouteDropoff
        ? `Điểm trả trên tuyến (Khách tự di chuyển ~${formatWalkDistLabel(item.dropoffWalkDistanceMeters)}): ${dto.dropoff.address || ''}`
        : dto.dropoff.address,
      routePosition:
        isEnRouteDropoff && item.dropoffFraction !== undefined && item.dropoffFraction !== null
          ? item.dropoffFraction * 100000
          : undefined,
    };

    // 5. Tách 3 pha qua PhaseDecomposerService
    const allStops = [...existingStops, newPickupStop, newDropoffStop];
    const decomposed = this.phaseDecomposer.decomposeStops(allStops);

    // 6. Xây dựng ma trận cho Pha 1: [S, ...pickups, E]
    const p1Points: LatLng[] = [
      { lat: originStop.lat, lng: originStop.lng },
      ...decomposed.phase1Pickups.map((p) => ({ lat: p.lat, lng: p.lng })),
      { lat: exitStop.lat, lng: exitStop.lng },
    ];
    const p1MatrixRes = await this.matrixBuilder.buildSquareMatrix(
      p1Points,
      'car',
      trip.departureTime,
    );

    // 7. Xây dựng ma trận cho Pha 3: [K, ...dropoffs, B]
    const p3Points: LatLng[] = [
      { lat: entryStop.lat, lng: entryStop.lng },
      ...decomposed.phase3Dropoffs.map((d) => ({ lat: d.lat, lng: d.lng })),
      { lat: destinationStop.lat, lng: destinationStop.lng },
    ];
    const p3MatrixRes = await this.matrixBuilder.buildSquareMatrix(
      p3Points,
      'car',
      trip.departureTime,
    );

    // 8. Chạy giải thuật toàn diện & Ghép lộ trình 3 pha
    const departureTimeSec = Math.floor(
      new Date(trip.departureTime).getTime() / 1000,
    );

    const p1StopIndexMap = new Map<string, number>();
    p1StopIndexMap.set(originStop.id, 0);
    decomposed.phase1Pickups.forEach((p, idx) =>
      p1StopIndexMap.set(p.id, idx + 1),
    );
    p1StopIndexMap.set(exitStop.id, decomposed.phase1Pickups.length + 1);

    const p3StopIndexMap = new Map<string, number>();
    p3StopIndexMap.set(entryStop.id, 0);
    decomposed.phase3Dropoffs.forEach((d, idx) =>
      p3StopIndexMap.set(d.id, idx + 1),
    );
    p3StopIndexMap.set(destinationStop.id, decomposed.phase3Dropoffs.length + 1);

    const baselineDurationSec =
      (trip.routeDetail?.totalDurationMin || 120) * 60;

    const getFraction = (s: Stop, defaultFraction: number): number => {
      if (s.routePosition !== undefined && s.routePosition !== null) {
        return Math.max(0, Math.min(1, s.routePosition / 100000));
      }
      if (s.id === 'NEW_PICKUP' && item.pickupFraction !== undefined && item.pickupFraction !== null) {
        return Math.max(0, Math.min(1, item.pickupFraction));
      }
      if (s.id === 'NEW_DROPOFF' && item.dropoffFraction !== undefined && item.dropoffFraction !== null) {
        return Math.max(0, Math.min(1, item.dropoffFraction));
      }
      if (s.id.startsWith('ORIGIN') || s.type === 'ORIGIN' || s.phase === 'PICKUP_ZONE') {
        return 0;
      }
      if (s.id.startsWith('DEST') || s.type === 'DESTINATION' || s.phase === 'DROPOFF_ZONE') {
        return 1;
      }
      return defaultFraction;
    };

    const getPhysicalLegDurationSec = (from: Stop, to: Stop): number => {
      // (a) Chặng trong Pha 1 (từ p1Matrix)
      if (p1StopIndexMap.has(from.id) && p1StopIndexMap.has(to.id)) {
        const u = p1StopIndexMap.get(from.id)!;
        const v = p1StopIndexMap.get(to.id)!;
        const mSec = p1MatrixRes.durationsSec?.[u]?.[v];
        if (mSec !== undefined && mSec >= 0) return mSec;
      }

      // (b) Chặng trong Pha 3 (từ p3Matrix)
      if (p3StopIndexMap.has(from.id) && p3StopIndexMap.has(to.id)) {
        const u = p3StopIndexMap.get(from.id)!;
        const v = p3StopIndexMap.get(to.id)!;
        const mSec = p3MatrixRes.durationsSec?.[u]?.[v];
        if (mSec !== undefined && mSec >= 0) return mSec;
      }

      // (c) Chặng hành lang cao tốc G -> (J) -> H
      const fFrom = getFraction(from, 0);
      const fTo = getFraction(to, 1);
      const deltaF = Math.max(0.01, fTo - fFrom);

      if (baselineDurationSec > 0) {
        return Math.max(300, Math.round(deltaF * baselineDurationSec));
      }

      const distM = this.haversineDistance(
        { lat: from.lat, lng: from.lng },
        { lat: to.lat, lng: to.lng },
      );
      if (distM <= 15000) {
        return Math.max(60, Math.round((distM * 1.3) / 9.72));
      } else {
        return Math.max(300, Math.round((distM * 1.15) / 22.22));
      }
    };

    // Đọc đúng hệ số alpha theo chế độ tối ưu của chuyến (FAST = 0.2, BALANCED = 0.5, PASSENGER_FIRST = 1.0)
    const optMode = (trip.optimizationMode as OptimizationMode) || 'BALANCED';
    const alpha = ALPHA_VALUES[optMode] ?? ALPHA_VALUES.BALANCED;

    const routePlan = this.phaseDecomposer.solveAndStitchRoute({
      originStop,
      destinationStop,
      exitStop,
      entryStop,
      pickupStops: decomposed.phase1Pickups,
      enRouteStops: decomposed.phase2EnRoute,
      dropoffStops: decomposed.phase3Dropoffs,
      phase1Matrix: p1MatrixRes.durationsSec,
      phase3Matrix: p3MatrixRes.durationsSec,
      vehicleCapacity,
      alpha,
      startTimeSec: departureTimeSec,
      getPhysicalLegDurationSec,
    });

    if (!routePlan.feasible || !routePlan.arrivalsSec || !routePlan.departuresSec) {
      return null;
    }

    // 8b. Backward Scheduling từ Target Arrival Time T_0 (R2)
    const targetArrivalDate = trip.targetArrivalTime
      ? new Date(trip.targetArrivalTime)
      : null;

    let effectiveArrivalsSec = routePlan.arrivalsSec;
    let effectiveDeparturesSec = routePlan.departuresSec;
    let backwardDepDate = new Date(trip.departureTime);

    if (targetArrivalDate) {
      const targetArrivalSec = Math.floor(targetArrivalDate.getTime() / 1000);
      const totalRouteDurationSec =
        routePlan.arrivalsSec[routePlan.arrivalsSec.length - 1] - departureTimeSec;
      const backwardDepSec = targetArrivalSec - totalRouteDurationSec;
      backwardDepDate = new Date(backwardDepSec * 1000);

      // Nếu giờ xuất phát tính lùi <= thời điểm hiện tại thì chuyến không còn khả thi
      if (backwardDepDate.getTime() <= Date.now()) {
        return null;
      }

      const shiftSec = backwardDepSec - departureTimeSec;
      effectiveArrivalsSec = routePlan.arrivalsSec.map((sec) => sec + shiftSec);
      effectiveDeparturesSec = routePlan.departuresSec.map((sec) => sec + shiftSec);

      // 9. Nghiệm thu 6 ràng buộc cứng C1 - C6 + C7 Target Arrival Guarantee
      const constraintCheck = await this.constraintChecker.checkConstraints({
        orderedStops: routePlan.orderedStops,
        vehicleCapacity,
        isFrozen: trip.isFrozen,
        arrivalsSec: effectiveArrivalsSec,
        departuresSec: effectiveDeparturesSec,
        targetArrivalSec,
      });

      if (!constraintCheck.feasible) {
        return null; // Vi phạm ràng buộc cứng -> Loại
      }
    } else {
      // 9. Nghiệm thu 6 ràng buộc cứng C1 - C6 (chuyến cũ không có T_0)
      const constraintCheck = await this.constraintChecker.checkConstraints({
        orderedStops: routePlan.orderedStops,
        vehicleCapacity,
        isFrozen: trip.isFrozen,
        arrivalsSec: routePlan.arrivalsSec,
        departuresSec: routePlan.departuresSec,
      });

      if (!constraintCheck.feasible) {
        return null; // Vi phạm ràng buộc cứng -> Loại
      }
    }

    // 10. Tìm vị trí của NEW_PICKUP và NEW_DROPOFF để tính ETA và thời gian trên xe
    const pickIdx = routePlan.orderedStops.findIndex((s) => s.id === 'NEW_PICKUP');
    const dropIdx = routePlan.orderedStops.findIndex((s) => s.id === 'NEW_DROPOFF');

    if (pickIdx === -1 || dropIdx === -1) {
      return null;
    }

    // Lấy ETA chuẩn xác trực tiếp từ kết quả arrivalsSec của lộ trình (đã dịch lùi)
    const baseDepMs = backwardDepDate.getTime();
    const pickupArrivalMs =
      effectiveArrivalsSec && effectiveArrivalsSec[pickIdx] !== undefined
        ? effectiveArrivalsSec[pickIdx] * 1000
        : baseDepMs;
    const dropoffArrivalMs =
      effectiveArrivalsSec && effectiveArrivalsSec[dropIdx] !== undefined
        ? effectiveArrivalsSec[dropIdx] * 1000
        : baseDepMs;

    const etaPickup = new Date(pickupArrivalMs);
    const etaDropoff = new Date(dropoffArrivalMs);

    // Khoảng đón dự kiến trước Freeze: [max(T_dep, ETA - epsilonMinus), ETA + epsilonPlus]
    const etaPickupRange: [Date, Date] = [
      new Date(Math.max(baseDepMs, etaPickup.getTime() - epsilonMinusMin * 60 * 1000)),
      new Date(etaPickup.getTime() + epsilonPlusMin * 60 * 1000),
    ];

    const inVehicleSec = Math.max(
      300,
      Math.round((dropoffArrivalMs - pickupArrivalMs) / 1000),
    );
    const inVehicleMin = Math.round(inVehicleSec / 60);

    // 11. Chuẩn bị đối tượng đầu vào cho MatchingScoreService
    const pricePerSeat = Number(trip.pricePerSeat) || 100000;
    const totalPrice = pricePerSeat * dto.seats;

    // Tính đúng thời gian ĐI VÒNG tăng thêm của tài xế (KHÔNG lấy tổng thời gian cả chuyến!)
    const baselineSec = trip.routeDetail?.totalDurationMin
      ? trip.routeDetail.totalDurationMin * 60
      : 0;
    const actualDriverDetourSec =
      baselineSec > 0
        ? Math.max(0, routePlan.totalDriverDurationSec - baselineSec)
        : Math.max(0, (item.pickupDetourSec || 0) + (item.dropoffDetourSec || 0));

    // Lấy dữ liệu uy tín tài xế thật từ DB (không hardcode 4.8 / 15)
    const driverStats = trip.driver?.statistics;
    const realDriverRating =
      driverStats?.totalReviews > 0
        ? Number(driverStats?.rating ?? 5.0)
        : Number(trip.driver?.rating ?? 5.0);
    const realDriverCompletedTrips = Number(
      driverStats?.totalTrips ?? trip.driver?.totalTripsCompleted ?? 0,
    );

    // Giờ xuất phát mong muốn của hành khách (nếu có truyền earliest/latestDeparture)
    const desiredDepartureTime = this.resolveDesiredDepartureTime(dto, etaPickup);

    const candidateInput: MatchingCandidateInput = {
      tripId: String(trip.id),
      driverDetourSec: actualDriverDetourSec,
      passengerInVehicleSec: inVehicleSec,
      passengerDirectSec: directDurationSec,
      price: totalPrice,
      isDoorToDoorPickup: item.isDoorToDoorPickup,
      isDoorToDoorDropoff: item.isDoorToDoorDropoff,
      isEnRoute: item.isEnRoutePickup || item.isEnRouteDropoff,
      driverRating: realDriverRating,
      driverCompletedTrips: realDriverCompletedTrips,
      estimatedPickupTime: etaPickup,
      desiredDepartureTime,
      estimatedArrivalTime: etaDropoff,
      occupiedSeatsAfter: vehicleCapacity - trip.availableSeats + dto.seats,
      vehicleCapacity,
    };

    return {
      candidateInput,
      matrixTrip: item,
      etaPickup,
      etaPickupRange,
      etaDropoff,
      inVehicleMin,
    };
  }

  private estimateDirectDurationSec(
    from: LatLng,
    to: LatLng,
    tripRouteDetail?: { totalDurationMin?: number; totalDistanceKm?: number } | null,
    pickupFraction?: number,
    dropoffFraction?: number,
  ): number {
    const directDistanceM = this.haversineDistance(from, to);
    if (directDistanceM < 10) return 0;

    if (tripRouteDetail?.totalDurationMin && tripRouteDetail.totalDurationMin > 0) {
      const baselineDurationSec = tripRouteDetail.totalDurationMin * 60;
      if (
        pickupFraction !== undefined &&
        dropoffFraction !== undefined &&
        dropoffFraction > pickupFraction
      ) {
        const deltaF = Math.max(0.01, Math.min(1.0, dropoffFraction - pickupFraction));
        return Math.max(300, Math.round(deltaF * baselineDurationSec));
      }
      const totalDistM = (tripRouteDetail.totalDistanceKm || 0) * 1000;
      if (totalDistM > 0) {
        const ratio = Math.min(1.0, directDistanceM / totalDistM);
        return Math.max(300, Math.round(ratio * baselineDurationSec));
      }
      return Math.max(300, baselineDurationSec);
    }

    if (directDistanceM <= 15000) {
      return Math.max(60, Math.round((directDistanceM * 1.3) / 9.72));
    }
    return Math.max(300, Math.round((directDistanceM * 1.15) / 22.22));
  }

  private resolveDesiredDepartureTime(dto: SearchTripDto, fallbackEtaPickup: Date): Date {
    const cleanDate = dto.date.split('T')[0];
    const parseVnHHMM = (hhmm?: string): Date | null => {
      if (!hhmm) return null;
      const d = new Date(`${cleanDate}T${hhmm.padStart(5, '0')}:00+07:00`);
      return isNaN(d.getTime()) ? null : d;
    };

    const earliest = parseVnHHMM(dto.earliestDeparture);
    const latest = parseVnHHMM(dto.latestDeparture);

    if (earliest && latest) {
      return new Date(Math.round((earliest.getTime() + latest.getTime()) / 2));
    }
    if (earliest) return earliest;
    if (latest) return latest;
    // Nếu khách không chỉ định khung giờ cụ thể -> trung tính (không phạt các điểm đón sau)
    return fallbackEtaPickup;
  }

  private async getServiceSecDefault(): Promise<number> {
    if (!this.systemConfig) return 120;
    try {
      const min = await this.systemConfig.getNumber('S_U_DEFAULT');
      if (min && min >= 1 && min <= 10) {
        return Math.round(min * 60);
      }
    } catch {
      // ignore
    }
    return 120;
  }

  private async getEpsilonWindow(): Promise<{ epsilonMinusMin: number; epsilonPlusMin: number }> {
    if (!this.systemConfig) {
      return { epsilonMinusMin: 10, epsilonPlusMin: 15 };
    }
    try {
      const minus = await this.systemConfig.getNumber('EPSILON_MINUS');
      const plus = await this.systemConfig.getNumber('EPSILON_PLUS');
      return {
        epsilonMinusMin: minus && minus > 0 && minus <= 60 ? minus : 10,
        epsilonPlusMin: plus && plus > 0 && plus <= 60 ? plus : 15,
      };
    } catch {
      return { epsilonMinusMin: 10, epsilonPlusMin: 15 };
    }
  }

  private haversineDistance(p1: LatLng, p2: LatLng): number {
    const R = 6371e3;
    const phi1 = (p1.lat * Math.PI) / 180;
    const phi2 = (p2.lat * Math.PI) / 180;
    const deltaPhi = ((p2.lat - p1.lat) * Math.PI) / 180;
    const deltaLambda = ((p2.lng - p1.lng) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }
}
