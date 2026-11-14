import { Injectable, Logger } from '@nestjs/common';
import {
  Stop,
  HeldKarpResult,
  DecomposedPhases,
  PhysicalRoutePlan,
  ALPHA_VALUES,
} from './optimization.types.js';
import { HeldKarpService } from './held-karp.service.js';

export interface Optimize3PhasesInput {
  originStop: Stop; // S: Điểm xuất phát của tài xế
  destinationStop: Stop; // B: Điểm đến của tài xế
  exitStop: Stop; // E: Lối ra cao tốc (điểm ảo định hướng Pha 1)
  entryStop: Stop; // K: Lối vào cao tốc (điểm ảo định hướng Pha 3)
  pickupStops: Stop[]; // Các điểm đón vùng xuất phát
  enRouteStops: Stop[]; // Các điểm đón/trả dọc cao tốc EK
  dropoffStops: Stop[]; // Các điểm trả vùng đích
  phase1Matrix: number[][]; // Ma trận [S, ...pickups, E]
  phase3Matrix: number[][]; // Ma trận [K, ...dropoffs, B]
  vehicleCapacity: number; // Q: Sức chứa xe
  alpha?: number; // Hệ số hàm mục tiêu (mặc định 0.5)
  startTimeSec?: number; // Thời gian tài xế bắt đầu xuất phát (giây)
  /**
   * Hàm tra cứu thời gian di chuyển thực tế giữa 2 điểm
   * Dùng để nối chặng thực tế: G -> J -> H hoặc G -> H (không qua E hay K)
   */
  getPhysicalLegDurationSec?: (from: Stop, to: Stop) => number;
}

@Injectable()
export class PhaseDecomposerService {
  private readonly logger = new Logger(PhaseDecomposerService.name);

  constructor(private readonly heldKarpService: HeldKarpService) {}

  /**
   * Phân tách danh sách các điểm dừng thành 3 pha theo Định lý phân rã bài toán 3 pha
   */
  public decomposeStops(stops: Stop[]): DecomposedPhases {
    const phase1Pickups: Stop[] = [];
    const phase2EnRoute: Stop[] = [];
    const phase3Dropoffs: Stop[] = [];

    for (const stop of stops) {
      if (stop.type === 'ORIGIN' || stop.type === 'DESTINATION') {
        continue;
      }

      if (stop.phase === 'PICKUP_ZONE') {
        phase1Pickups.push(stop);
      } else if (stop.phase === 'DROPOFF_ZONE') {
        phase3Dropoffs.push(stop);
      } else if (stop.phase === 'ROUTE' || stop.type === 'EN_ROUTE') {
        phase2EnRoute.push(stop);
      } else {
        // Dự phòng phân loại dựa theo StopType
        if (stop.type === 'PICKUP') {
          phase1Pickups.push(stop);
        } else if (stop.type === 'DROPOFF') {
          phase3Dropoffs.push(stop);
        } else {
          phase2EnRoute.push(stop);
        }
      }
    }

    return {
      phase1Pickups,
      phase2EnRoute: this.sortPhase2EnRouteStops(phase2EnRoute),
      phase3Dropoffs,
    };
  }

  /**
   * Sắp xếp các điểm dừng dọc đường (Pha 2) theo thứ tự tuyến tính trên đoạn cao tốc EK
   * Đảm bảo xe chạy một chiều, không quay đầu trên cao tốc (Ràng buộc C6)
   */
  public sortPhase2EnRouteStops(enRouteStops: Stop[]): Stop[] {
    return [...enRouteStops].sort((a, b) => {
      const posA = a.routePosition ?? 0;
      const posB = b.routePosition ?? 0;
      return posA - posB;
    });
  }

  /**
   * Tối ưu hóa Pha 1 (Pha đón):
   * Chạy Seat-weighted Held-Karp từ S -> các điểm đón -> mốc định hướng E.
   * Điểm ngay trước E chính là người đón cuối cùng G.
   */
  public optimizePhase1(params: {
    originStop: Stop;
    exitStop: Stop;
    pickups: Stop[];
    matrix: number[][];
    vehicleCapacity: number;
    alpha?: number;
    startTimeSec?: number;
  }): HeldKarpResult {
    const {
      originStop,
      exitStop,
      pickups,
      matrix,
      vehicleCapacity,
      alpha = ALPHA_VALUES.BALANCED,
      startTimeSec = 0,
    } = params;

    const stops: Stop[] = [originStop, ...pickups, exitStop];
    const n = stops.length;

    const hkResult = this.heldKarpService.seatWeightedHeldKarp({
      matrix,
      startNode: 0,
      endNode: n - 1,
      stops,
      vehicleCapacity,
      alpha,
      initialLoad: 0,
      startTimeSec,
    });

    if (!hkResult.feasible) {
      return hkResult;
    }

    // Điểm G là điểm dừng ngay trước điểm cuối (E) trong chuỗi tối ưu
    const lastPickup =
      hkResult.order.length >= 3
        ? stops[hkResult.order[hkResult.order.length - 2]]
        : originStop;

    return {
      ...hkResult,
      lastPickupStop: lastPickup,
    };
  }

  /**
   * Tối ưu hóa Pha 3 (Pha trả):
   * Chạy Seat-weighted Held-Karp từ mốc định hướng K -> các điểm trả -> B.
   * Điểm ngay sau K chính là người trả đầu tiên H.
   */
  public optimizePhase3(params: {
    entryStop: Stop;
    destinationStop: Stop;
    dropoffs: Stop[];
    matrix: number[][];
    vehicleCapacity: number;
    alpha?: number;
    initialLoad: number; // Số khách còn trên xe khi bắt đầu Pha 3
    startTimeSec: number; // Thời điểm bắt đầu vào Pha 3
  }): HeldKarpResult {
    const {
      entryStop,
      destinationStop,
      dropoffs,
      matrix,
      vehicleCapacity,
      alpha = ALPHA_VALUES.BALANCED,
      initialLoad,
      startTimeSec,
    } = params;

    const stops: Stop[] = [entryStop, ...dropoffs, destinationStop];
    const n = stops.length;

    const hkResult = this.heldKarpService.seatWeightedHeldKarp({
      matrix,
      startNode: 0,
      endNode: n - 1,
      stops,
      vehicleCapacity,
      alpha,
      initialLoad,
      startTimeSec,
    });

    if (!hkResult.feasible) {
      return hkResult;
    }

    // Điểm H là điểm dừng ngay sau mốc K (index 0) trong chuỗi tối ưu
    const firstDropoff =
      hkResult.order.length >= 3
        ? stops[hkResult.order[1]]
        : destinationStop;

    return {
      ...hkResult,
      firstDropoffStop: firstDropoff,
    };
  }

  /**
   * Giải toàn diện 3 pha và GHÉP LỘ TRÌNH THỰC TẾ (Mục 3.4 thiết kế)
   * QUY TẮC CỐT LÕI:
   * - E và K CHỈ DÙNG ĐỂ ĐỊNH HƯỚNG trong ma trận toán học.
   * - Xe KHÔNG chạy qua E hay K.
   * - Nếu CÓ khách dọc đường J trên đoạn EK:
   *     Pha 1 stops -> G ---Route API---> J ---Route API---> H -> Pha 3 stops
   * - Nếu KHÔNG CÓ khách dọc đường:
   *     Pha 1 stops -> G ---Route API---> H -> Pha 3 stops
   */
  public solveAndStitchRoute(input: Optimize3PhasesInput): PhysicalRoutePlan {
    const {
      originStop,
      destinationStop,
      exitStop,
      entryStop,
      pickupStops,
      enRouteStops,
      dropoffStops,
      phase1Matrix,
      phase3Matrix,
      vehicleCapacity,
      alpha = ALPHA_VALUES.BALANCED,
      startTimeSec = 0,
      getPhysicalLegDurationSec,
    } = input;

    // 1. Tối ưu Pha 1: Tìm G
    const p1Result = this.optimizePhase1({
      originStop,
      exitStop,
      pickups: pickupStops,
      matrix: phase1Matrix,
      vehicleCapacity,
      alpha,
      startTimeSec: 0, // Held-Karp internally optimizes relative to t0 = 0
    });

    if (!p1Result.feasible) {
      return {
        feasible: false,
        phase2Stops: [],
        orderedStops: [],
        totalDriverDurationSec: 0,
        totalObjective: Infinity,
        violations: [
          {
            code: 'C2_CAPACITY',
            message: `Pha 1 không khả thi: ${p1Result.failureReason}`,
          },
        ],
      };
    }

    const lastPickupG = p1Result.lastPickupStop || originStop;

    // 2. Sắp xếp Pha 2: Khách dọc đường theo vị trí tuyến tính trên cao tốc
    const sortedEnRoute = this.sortPhase2EnRouteStops(enRouteStops);

    // Tính tải trọng sau khi kết thúc Pha 1 (tại điểm G)
    let currentLoad = 0;
    // Điểm trong Phase 1 (bỏ E)
    const phase1PhysicalStops: Stop[] = [];
    for (const stop of p1Result.stops) {
      if (stop.id === exitStop.id) continue; // LOẠI BỎ ĐIỂM ẢO E
      phase1PhysicalStops.push(stop);
      currentLoad += stop.seats;
    }

    // Kiểm tra sức chứa qua các điểm Pha 2
    for (const jStop of sortedEnRoute) {
      currentLoad += jStop.seats;
      if (currentLoad > vehicleCapacity || currentLoad < 0) {
        return {
          feasible: false,
          phase1Result: p1Result,
          phase2Stops: sortedEnRoute,
          lastPickupG,
          orderedStops: [],
          totalDriverDurationSec: 0,
          totalObjective: Infinity,
          violations: [
            {
              code: 'C2_CAPACITY',
              message: `Vi phạm sức chứa xe tại điểm đón/trả dọc đường ${jStop.id}: tải trọng = ${currentLoad} > ${vehicleCapacity}`,
            },
          ],
        };
      }
    }

    // 3. Tối ưu Pha 3: Tìm H
    const p3Result = this.optimizePhase3({
      entryStop,
      destinationStop,
      dropoffs: dropoffStops,
      matrix: phase3Matrix,
      vehicleCapacity,
      alpha,
      initialLoad: currentLoad,
      startTimeSec: 0, // Sẽ được tính lại chuẩn xác khi ghép toàn tuyến
    });

    if (!p3Result.feasible) {
      return {
        feasible: false,
        phase1Result: p1Result,
        phase2Stops: sortedEnRoute,
        phase3Result: p3Result,
        lastPickupG,
        orderedStops: [],
        totalDriverDurationSec: 0,
        totalObjective: Infinity,
        violations: [
          {
            code: 'C2_CAPACITY',
            message: `Pha 3 không khả thi: ${p3Result.failureReason}`,
          },
        ],
      };
    }

    const firstDropoffH = p3Result.firstDropoffStop || destinationStop;

    // Điểm trong Phase 3 (bỏ K)
    const phase3PhysicalStops: Stop[] = [];
    for (const stop of p3Result.stops) {
      if (stop.id === entryStop.id) continue; // LOẠI BỎ ĐIỂM ẢO K
      phase3PhysicalStops.push(stop);
    }

    // 4. Ghép toàn bộ chuỗi điểm dừng thực tế:
    // Pha 1 stops (đến G) -> (Pha 2 stops J nếu có) -> Pha 3 stops (bắt đầu từ H)
    const orderedPhysicalStops: Stop[] = [
      ...phase1PhysicalStops,
      ...sortedEnRoute,
      ...phase3PhysicalStops,
    ];

    // 5. Lan truyền thời gian và tính chi phí thực tế toàn tuyến
    // Mặc định nếu không có getPhysicalLegDurationSec, ta tra cứu từ phase1Matrix, phase3Matrix hoặc estimateLegDurationSec
    const p1IndexMap = new Map<string, number>();
    p1IndexMap.set(originStop.id, 0);
    pickupStops.forEach((s, idx) => p1IndexMap.set(s.id, idx + 1));
    p1IndexMap.set(exitStop.id, pickupStops.length + 1);

    const p3IndexMap = new Map<string, number>();
    p3IndexMap.set(entryStop.id, 0);
    dropoffStops.forEach((s, idx) => p3IndexMap.set(s.id, idx + 1));
    p3IndexMap.set(destinationStop.id, dropoffStops.length + 1);

    let currentTime = startTimeSec;
    let totalDriverDurationSec = 0;
    let totalSeatSeconds = 0;
    let occupancy = 0;
    const arrivalsSec: number[] = [];
    const departuresSec: number[] = [];

    for (let i = 0; i < orderedPhysicalStops.length; i++) {
      const currStop = orderedPhysicalStops[i];

      if (i > 0) {
        const prevStop = orderedPhysicalStops[i - 1];
        let legDuration = 0;

        if (getPhysicalLegDurationSec) {
          legDuration = getPhysicalLegDurationSec(prevStop, currStop);
        } else if (
          p1IndexMap.has(prevStop.id) &&
          p1IndexMap.has(currStop.id)
        ) {
          const u = p1IndexMap.get(prevStop.id)!;
          const v = p1IndexMap.get(currStop.id)!;
          const matrixSec = phase1Matrix?.[u]?.[v];
          legDuration =
            matrixSec !== undefined && matrixSec >= 0
              ? matrixSec
              : this.estimateLegDurationSec(prevStop, currStop);
        } else if (
          p3IndexMap.has(prevStop.id) &&
          p3IndexMap.has(currStop.id)
        ) {
          const u = p3IndexMap.get(prevStop.id)!;
          const v = p3IndexMap.get(currStop.id)!;
          const matrixSec = phase3Matrix?.[u]?.[v];
          legDuration =
            matrixSec !== undefined && matrixSec >= 0
              ? matrixSec
              : this.estimateLegDurationSec(prevStop, currStop);
        } else {
          legDuration = this.estimateLegDurationSec(prevStop, currStop);
        }

        totalDriverDurationSec += legDuration;
        totalSeatSeconds += occupancy * legDuration;
        currentTime += legDuration;
      }

      arrivalsSec.push(currentTime);
      const departureTime = currentTime + (currStop.serviceSec || 0);
      departuresSec.push(departureTime);

      // Thời gian phục vụ tại điểm
      currentTime = departureTime;
      occupancy += currStop.seats;
    }

    const totalObjective = totalDriverDurationSec + alpha * totalSeatSeconds;

    return {
      feasible: true,
      phase1Result: p1Result,
      phase2Stops: sortedEnRoute,
      phase3Result: p3Result,
      lastPickupG,
      firstDropoffH,
      orderedStops: orderedPhysicalStops,
      totalDriverDurationSec,
      totalObjective,
      violations: [],
      arrivalsSec,
      departuresSec,
    };
  }

  /**
   * Ước lượng thời gian di chuyển (giây) giữa 2 toạ độ dựa trên khoảng cách Haversine
   * Mô hình phân đoạn (piecewise):
   * - Nội đô (<= 15 km): 35 km/h (9.72 m/s), hệ số detour 1.3
   * - Cao tốc / liên tỉnh (> 15 km): 80 km/h (22.22 m/s), hệ số detour 1.15
   */
  public estimateLegDurationSec(
    from: { lat: number; lng: number },
    to: { lat: number; lng: number },
  ): number {
    const lat1 = (from.lat * Math.PI) / 180;
    const lon1 = (from.lng * Math.PI) / 180;
    const lat2 = (to.lat * Math.PI) / 180;
    const lon2 = (to.lng * Math.PI) / 180;

    const R = 6371000; // Bán kính trái đất (mét)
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
}
