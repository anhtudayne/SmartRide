import { Injectable, Logger } from '@nestjs/common';
import { MatrixBuilderService } from '../routing/matrix-builder.service.js';
import { PhaseDecomposerService } from '../optimization/phase-decomposer.service.js';
import { ConstraintCheckerService } from '../optimization/constraint-checker.service.js';
import { Stop, StopType, StopPhase } from '../optimization/optimization.types.js';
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

    // 2. Chuyển đổi các RouteStop hành khách hiện có của chuyến sang dạng Stop (loại bỏ mốc gốc ORIGIN/DESTINATION)
    const existingStops: Stop[] = (trip.routeStops || [])
      .filter(
        (rs: any) =>
          rs.stopType !== 'ORIGIN' &&
          rs.stopType !== 'DESTINATION' &&
          rs.bookingId !== null &&
          rs.bookingId !== undefined,
      )
      .map((rs: any) => ({
        id: `RS_${rs.id}`,
        lat: rs.latitude,
        lng: rs.longitude,
        type: rs.stopType as StopType,
        phase: rs.phase as StopPhase,
        seats:
          rs.stopType === 'DROPOFF'
            ? -Math.abs(rs.passengerCount ?? 1)
            : Math.abs(rs.passengerCount ?? 1),
        serviceSec: 120, // 2 phút dừng đón/trả
        bookingId: rs.bookingId ? `B_${rs.bookingId}` : undefined,
        routePosition: rs.routePosition || undefined,
        address: rs.address,
      }));

    // 3. Tính thời gian đi thẳng của hành khách mới: R_new^dir (dùng cho ràng buộc C4)
    const directDistanceM = this.haversineDistance(
      { lat: dto.pickup.lat, lng: dto.pickup.lng },
      { lat: dto.dropoff.lat, lng: dto.dropoff.lng },
    );
    let directDurationSec: number;
    if (trip.routeDetail?.totalDurationMin && trip.routeDetail.totalDurationMin > 0) {
      const baselineDurationSec = trip.routeDetail.totalDurationMin * 60;
      if (
        item.pickupFraction !== undefined &&
        item.dropoffFraction !== undefined &&
        item.dropoffFraction > item.pickupFraction
      ) {
        const deltaF = Math.max(0.01, Math.min(1.0, item.dropoffFraction - item.pickupFraction));
        directDurationSec = Math.max(300, Math.round(deltaF * baselineDurationSec));
      } else {
        const totalDistM = (trip.routeDetail.totalDistanceKm || 0) * 1000;
        if (totalDistM > 0) {
          const ratio = Math.min(1.0, directDistanceM / totalDistM);
          directDurationSec = Math.max(300, Math.round(ratio * baselineDurationSec));
        } else {
          directDurationSec = Math.max(300, baselineDurationSec);
        }
      }
    } else {
      // Piecewise fallback: nội đô (<= 15km @ 35 km/h, 9.72 m/s, detour 1.3) vs cao tốc (> 15km @ 80 km/h, 22.22 m/s, detour 1.15)
      if (directDistanceM <= 15000) {
        directDurationSec = Math.max(60, Math.round((directDistanceM * 1.3) / 9.72));
      } else {
        directDurationSec = Math.max(300, Math.round((directDistanceM * 1.15) / 22.22));
      }
    }

    // 4. Tạo 2 điểm dừng mới cho khách đang tìm kiếm
    // LƯU Ý QUAN TRỌNG:
    // Đối với khách dọc đường (isEnRoutePickup / isEnRouteDropoff), điểm dừng của xe nằm TRỰC TIẾP
    // TRÊN LỘ TRÌNH (closestPickupOnRoute / closestDropoffOnRoute). Xe KHÔNG rẽ nhánh vào vị trí của khách.
    // Khách là người chủ động di chuyển ra điểm đón này trên tuyến!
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

    const newPickupStop: Stop = {
      id: 'NEW_PICKUP',
      lat: pickupLat,
      lng: pickupLng,
      type: isEnRoutePickup ? 'EN_ROUTE' : 'PICKUP',
      phase: isEnRoutePickup ? 'ROUTE' : 'PICKUP_ZONE',
      seats: dto.seats,
      serviceSec: 120,
      bookingId: 'NEW_BOOKING',
      directDurationSec,
      address: isEnRoutePickup
        ? `Điểm đón trên tuyến (Khách tự di chuyển ~${item.pickupWalkDistanceMeters || 0}m): ${dto.pickup.address || ''}`
        : dto.pickup.address,
      routePosition:
        item.pickupFraction !== undefined && item.pickupFraction !== null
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
      serviceSec: 120,
      bookingId: 'NEW_BOOKING',
      address: isEnRouteDropoff
        ? `Điểm trả trên tuyến (Khách tự di chuyển ~${item.dropoffWalkDistanceMeters || 0}m): ${dto.dropoff.address || ''}`
        : dto.dropoff.address,
      routePosition:
        item.dropoffFraction !== undefined && item.dropoffFraction !== null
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
      alpha: 0.5,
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

    // Khoảng đón dự kiến trước Freeze: [ETA - 10 phút, ETA + 15 phút]
    const etaPickupRange: [Date, Date] = [
      new Date(etaPickup.getTime() - 10 * 60 * 1000),
      new Date(etaPickup.getTime() + 15 * 60 * 1000),
    ];

    const inVehicleSec = Math.max(
      300,
      Math.round((dropoffArrivalMs - pickupArrivalMs) / 1000),
    );
    const inVehicleMin = Math.round(inVehicleSec / 60);

    // 11. Chuẩn bị đối tượng đầu vào cho MatchingScoreService
    const pricePerSeat = Number(trip.pricePerSeat) || 100000;
    const totalPrice = pricePerSeat * dto.seats;

    const candidateInput: MatchingCandidateInput = {
      tripId: String(trip.id),
      driverDetourSec: routePlan.totalDriverDurationSec,
      passengerInVehicleSec: inVehicleSec,
      passengerDirectSec: directDurationSec,
      price: totalPrice,
      isDoorToDoorPickup: item.isDoorToDoorPickup,
      isDoorToDoorDropoff: item.isDoorToDoorDropoff,
      isEnRoute: item.isEnRoutePickup || item.isEnRouteDropoff,
      driverRating: 4.8, // Fallback rating nếu chưa có review
      driverCompletedTrips: 15,
      estimatedPickupTime: etaPickup,
      desiredDepartureTime: backwardDepDate,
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
