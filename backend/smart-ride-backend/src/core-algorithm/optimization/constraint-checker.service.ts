import { Injectable, Logger, Optional } from '@nestjs/common';
import {
  Stop,
  ConstraintCheckResult,
  ConstraintViolation,
} from './optimization.types.js';
import { SystemConfigService } from '../system-config/system-config.service.js';

export interface ConstraintCheckerInput {
  orderedStops: Stop[]; // Chuỗi điểm dừng thực tế toàn tuyến
  arrivalsSec?: number[]; // Thời điểm đến từng điểm dừng (giây từ t0)
  departuresSec?: number[]; // Thời điểm rời từng điểm dừng (giây từ t0)
  vehicleCapacity: number; // Sức chứa xe Q
  isFrozen?: boolean; // Chuyến đã qua mốc Freeze hay chưa (mặc định false)
  pickupBudgetSec?: number; // Ngân sách H_A (giây) cho Pha 1 (chỉ áp dụng khi được cung cấp cụ thể)
  dropoffBudgetSec?: number; // Ngân sách H_B (giây) cho Pha 3 (chỉ áp dụng khi được cung cấp cụ thể)
  rho?: number; // Hệ số detour công bằng (mặc định 1.3)
  sigmaSec?: number; // Đệm thời gian detour công bằng (mặc định 900s = 15 phút)
  targetArrivalSec?: number; // Target Arrival Time T_0 (giây epoch) bảo đảm T_final <= T_0
}

@Injectable()
export class ConstraintCheckerService {
  private readonly logger = new Logger(ConstraintCheckerService.name);

  // Tham số mặc định theo nghiên cứu và đặc tả
  private readonly DEFAULT_RHO = 1.3;
  private readonly DEFAULT_SIGMA_SEC = 15 * 60; // 900s
  private readonly DEFAULT_H_A_SEC = 45 * 60; // 2700s
  private readonly DEFAULT_H_B_SEC = 45 * 60; // 2700s

  constructor(
    @Optional()
    private readonly systemConfigService?: SystemConfigService,
  ) {}

  /**
   * Kiểm tra toàn bộ các ràng buộc cứng C1 - C6
   */
  public async checkConstraints(
    input: ConstraintCheckerInput,
  ): Promise<ConstraintCheckResult> {
    const violations: ConstraintViolation[] = [];

    // Lấy config từ SystemConfigService nếu có
    const rho = input.rho ?? (await this.getConfigNumber('RHO', this.DEFAULT_RHO));
    const sigmaMin = await this.getConfigNumber('SIGMA', this.DEFAULT_SIGMA_SEC / 60);
    const sigmaSec = input.sigmaSec ?? sigmaMin * 60;
    // R2: Loại bỏ hoàn toàn ràng buộc trần 2 tiếng cố định (45-120 phút).
    // Chỉ kiểm tra khi có ngân sách cụ thể được truyền vào (ví dụ kiểm thử chỉ định riêng)
    const pickupBudgetSec = input.pickupBudgetSec;
    const dropoffBudgetSec = input.dropoffBudgetSec;

    const { orderedStops, vehicleCapacity, isFrozen = false } = input;

    // C1: Precedence - Điểm đón phải trước điểm trả cho cùng một booking
    this.checkPrecedence(orderedStops, violations);

    // C2: Capacity - Tải trọng trên xe tại mọi chặng L_ell <= Q và >= 0
    this.checkCapacity(orderedStops, vehicleCapacity, violations);

    // C6: Tuyến cao tốc không quay đầu - Vị trí tuyến tính Pha 2 phải tăng dần
    this.checkHighwayLinearOrder(orderedStops, violations);

    // Nếu có thông tin thời gian arrivalsSec / departuresSec:
    if (input.arrivalsSec && input.departuresSec) {
      // C3: Time Window sau Freeze (Deferred Commitment)
      if (isFrozen) {
        this.checkTimeWindows(
          orderedStops,
          input.arrivalsSec,
          input.departuresSec,
          violations,
        );
      }

      // C4: Fairness / Detour - Thời gian ngồi trên xe R_i <= rho * R_i^dir + sigma
      this.checkDetourFairness(
        orderedStops,
        input.arrivalsSec,
        input.departuresSec,
        rho,
        sigmaSec,
        violations,
      );

      // C5: Phase Budget - Thời lượng Pha đón <= H_A, Pha trả <= H_B (chỉ khi có yêu cầu cụ thể)
      if (pickupBudgetSec !== undefined || dropoffBudgetSec !== undefined) {
        this.checkPhaseBudgets(
          orderedStops,
          input.arrivalsSec,
          input.departuresSec,
          pickupBudgetSec,
          dropoffBudgetSec,
          violations,
        );
      }

      // C7: Target Arrival Guarantee - Bảo đảm giờ đến đích T_final <= T_0
      if (input.targetArrivalSec !== undefined && input.arrivalsSec.length > 0) {
        const finalArrivalSec = input.arrivalsSec[input.arrivalsSec.length - 1];
        this.checkTargetArrival(finalArrivalSec, input.targetArrivalSec, violations);
      }
    }

    return {
      feasible: violations.length === 0,
      violations,
    };
  }

  /**
   * C1: Precedence check (P_i ≺ D_i)
   */
  private checkPrecedence(stops: Stop[], violations: ConstraintViolation[]): void {
    const pickupIndices = new Map<string, number>();
    const dropoffIndices = new Map<string, number>();

    stops.forEach((stop, index) => {
      if (!stop.bookingId) return;

      if (stop.type === 'PICKUP' || (stop.seats > 0 && stop.type !== 'ORIGIN')) {
        pickupIndices.set(stop.bookingId, index);
      } else if (stop.type === 'DROPOFF' || (stop.seats < 0 && stop.type !== 'DESTINATION')) {
        dropoffIndices.set(stop.bookingId, index);
      }
    });

    for (const [bookingId, dropIndex] of dropoffIndices.entries()) {
      const pickIndex = pickupIndices.get(bookingId);
      if (pickIndex !== undefined && pickIndex >= dropIndex) {
        violations.push({
          code: 'C1_PRECEDENCE',
          message: `Booking ${bookingId}: Điểm đón (thứ tự ${pickIndex}) không thể sau hoặc cùng vị trí với điểm trả (thứ tự ${dropIndex})`,
          bookingId,
          details: { pickIndex, dropIndex },
        });
      }
    }
  }

  /**
   * C2: Capacity check (0 <= L_ell <= Q)
   */
  private checkCapacity(
    stops: Stop[],
    vehicleCapacity: number,
    violations: ConstraintViolation[],
  ): void {
    let currentLoad = 0;

    for (let i = 0; i < stops.length; i++) {
      const stop = stops[i];
      currentLoad += stop.seats;

      if (currentLoad > vehicleCapacity) {
        violations.push({
          code: 'C2_CAPACITY',
          message: `Vi phạm sức chứa tại điểm dừng ${stop.id} (${stop.address || stop.type}): Tải trọng ${currentLoad} > sức chứa tối đa ${vehicleCapacity}`,
          bookingId: stop.bookingId,
          actualValue: currentLoad,
          allowedValue: vehicleCapacity,
          details: { stopIndex: i, stopId: stop.id },
        });
        break; // Dừng kiểm tra sớm nếu đã quá tải
      }

      if (currentLoad < 0) {
        violations.push({
          code: 'C2_CAPACITY',
          message: `Tải trọng âm bất thường tại điểm dừng ${stop.id}: ${currentLoad} < 0`,
          bookingId: stop.bookingId,
          actualValue: currentLoad,
          allowedValue: 0,
        });
        break;
      }
    }
  }

  /**
   * C6: Tuyến cao tốc không quay đầu - Vị trí tuyến tính Pha 2 phải tăng dần
   */
  private checkHighwayLinearOrder(
    stops: Stop[],
    violations: ConstraintViolation[],
  ): void {
    // Chỉ kiểm tra thứ tự tuyến tính cho các điểm dừng dọc tuyến Pha 2 (ROUTE / EN_ROUTE).
    // Tuyệt đối không gộp mốc ORIGIN (0) / DESTINATION (1) để tránh lệch đơn vị với hệ tọa độ [0..100000].
    const enRouteStops = stops.filter(
      (s) =>
        s.type !== 'ORIGIN' &&
        s.type !== 'DESTINATION' &&
        (s.phase === 'ROUTE' || s.type === 'EN_ROUTE'),
    );

    for (let i = 1; i < enRouteStops.length; i++) {
      const prev = enRouteStops[i - 1];
      const curr = enRouteStops[i];

      if (
        prev.routePosition !== undefined &&
        curr.routePosition !== undefined &&
        prev.routePosition > curr.routePosition
      ) {
        violations.push({
          code: 'C6_LINEAR_ORDER',
          message: `Vi phạm thứ tự tuyến tính trên cao tốc giữa ${prev.id} (${prev.routePosition}m) và ${curr.id} (${curr.routePosition}m) - xe không được quay đầu trên cao tốc`,
          bookingId: curr.bookingId,
          details: {
            prevPosition: prev.routePosition,
            currPosition: curr.routePosition,
          },
        });
      }
    }
  }

  /**
   * C3: Time Window sau Freeze (Deferred Commitment)
   */
  private checkTimeWindows(
    stops: Stop[],
    arrivalsSec: number[],
    departuresSec?: number[],
    violations: ConstraintViolation[] = [],
  ): void {
    const baseTime = (departuresSec && departuresSec[0]) || arrivalsSec[0] || 0;
    stops.forEach((stop, idx) => {
      const arrival = arrivalsSec[idx];
      const relativeArrival = arrival - baseTime;
      if (stop.latestSec !== undefined && relativeArrival > stop.latestSec) {
        violations.push({
          code: 'C3_TIME_WINDOW',
          message: `Điểm dừng ${idx} (${stop.address || stop.id}) đến trễ ${relativeArrival - stop.latestSec}s so với cam kết (${relativeArrival}s > ${stop.latestSec}s)`,
          bookingId: stop.bookingId,
          actualValue: relativeArrival,
          allowedValue: stop.latestSec,
        });
      }
    });
  }

  /**
   * C4: Fairness / Detour (R_i <= rho * R_i^dir + sigma)
   */
  private checkDetourFairness(
    stops: Stop[],
    arrivalsSec: number[],
    departuresSec: number[],
    rho: number,
    sigmaSec: number,
    violations: ConstraintViolation[],
  ): void {
    // Map bookingId -> { depPickup: number, arrDropoff: number, directSec: number }
    const bookingTimes = new Map<
      string,
      { depPickup?: number; arrDropoff?: number; directSec?: number }
    >();

    stops.forEach((stop, idx) => {
      if (!stop.bookingId) return;

      if (!bookingTimes.has(stop.bookingId)) {
        bookingTimes.set(stop.bookingId, {});
      }
      const data = bookingTimes.get(stop.bookingId)!;

      if (stop.type === 'PICKUP' || (stop.seats > 0 && stop.type !== 'ORIGIN')) {
        data.depPickup = departuresSec[idx];
        if (stop.directDurationSec) {
          data.directSec = stop.directDurationSec;
        }
      } else if (stop.type === 'DROPOFF' || (stop.seats < 0 && stop.type !== 'DESTINATION')) {
        data.arrDropoff = arrivalsSec[idx];
      }
    });

    for (const [bookingId, data] of bookingTimes.entries()) {
      if (data.depPickup !== undefined && data.arrDropoff !== undefined) {
        const inVehicleSec = data.arrDropoff - data.depPickup;

        // Nếu có thông tin đi thẳng trực tiếp directSec, kiểm tra ràng buộc công bằng C4
        if (data.directSec !== undefined && data.directSec > 0) {
          const maxAllowedSec = rho * data.directSec + sigmaSec;
          if (inVehicleSec > maxAllowedSec) {
            violations.push({
              code: 'C4_DETOUR_FAIRNESS',
              message: `Booking ${bookingId} vi phạm ràng buộc công bằng: thời gian trên xe ${Math.round(
                inVehicleSec / 60,
              )} phút vượt mức tối đa cho phép ${Math.round(maxAllowedSec / 60)} phút (đi thẳng ${Math.round(
                data.directSec / 60,
              )} phút)`,
              bookingId,
              actualValue: inVehicleSec,
              allowedValue: maxAllowedSec,
              details: {
                inVehicleMin: Math.round(inVehicleSec / 60),
                maxAllowedMin: Math.round(maxAllowedSec / 60),
                directMin: Math.round(data.directSec / 60),
              },
            });
          }
        }
      }
    }
  }

  /**
   * C5: Phase Budget (T_1 <= H_A, T_3 <= H_B)
   * R2: Loại bỏ hoàn toàn ràng buộc trần 2 tiếng cố định; chỉ kiểm tra khi có ngân sách cụ thể.
   * Nếu pickupBudgetSec hoặc dropoffBudgetSec là undefined, các pha đón/trả co giãn linh hoạt theo địa lý.
   */
  public checkPhaseBudgets(
    stops: Stop[],
    arrivalsSec: number[],
    departuresSec: number[],
    pickupBudgetSec: number | undefined,
    dropoffBudgetSec: number | undefined,
    violations: ConstraintViolation[],
  ): void {
    if (pickupBudgetSec === undefined && dropoffBudgetSec === undefined) {
      return;
    }

    // Tìm các điểm dừng thuộc Pha 1 và Pha 3
    const phase1Indices: number[] = [];
    const phase3Indices: number[] = [];

    stops.forEach((stop, idx) => {
      if (stop.phase === 'PICKUP_ZONE') {
        phase1Indices.push(idx);
      } else if (stop.phase === 'DROPOFF_ZONE') {
        phase3Indices.push(idx);
      }
    });

    // Pha 1: từ lúc tài xế xuất phát (index 0) đến lúc đón xong người cuối G
    if (pickupBudgetSec !== undefined && phase1Indices.length > 0) {
      const startDep = departuresSec[0] || 0;
      const lastPickupIdx = phase1Indices[phase1Indices.length - 1];
      const lastPickupDep = departuresSec[lastPickupIdx];
      const phase1Duration = lastPickupDep - startDep;

      if (phase1Duration > pickupBudgetSec) {
        violations.push({
          code: 'C5_PHASE_BUDGET',
          message: `Thời lượng Pha đón ${Math.round(
            phase1Duration / 60,
          )} phút vượt ngân sách H_A tối đa ${Math.round(pickupBudgetSec / 60)} phút`,
          actualValue: phase1Duration,
          allowedValue: pickupBudgetSec,
          details: { phase: 'PICKUP_ZONE' },
        });
      }
    }

    // Pha 3: từ lúc trả người đầu H đến lúc kết thúc hành trình tại B (last index)
    if (dropoffBudgetSec !== undefined && phase3Indices.length > 0) {
      const firstDropoffIdx = phase3Indices[0];
      const firstDropoffArr = arrivalsSec[firstDropoffIdx];
      const endArr = arrivalsSec[arrivalsSec.length - 1];
      const phase3Duration = endArr - firstDropoffArr;

      if (phase3Duration > dropoffBudgetSec) {
        violations.push({
          code: 'C5_PHASE_BUDGET',
          message: `Thời lượng Pha trả ${Math.round(
            phase3Duration / 60,
          )} phút vượt ngân sách H_B tối đa ${Math.round(dropoffBudgetSec / 60)} phút`,
          actualValue: phase3Duration,
          allowedValue: dropoffBudgetSec,
          details: { phase: 'DROPOFF_ZONE' },
        });
      }
    }
  }

  /**
   * C7: Target Arrival Guarantee (T_final <= T_0)
   * Giờ đến đích cuối cùng không được vượt quá Target Arrival Time của tài xế.
   * Dung sai tối đa 60 giây do làm tròn giây.
   */
  public checkTargetArrival(
    finalArrivalSec: number,
    targetArrivalSec: number,
    violations: ConstraintViolation[],
  ): void {
    if (finalArrivalSec > targetArrivalSec + 60) {
      violations.push({
        code: 'C7_TARGET_ARRIVAL',
        message: `Giờ đến đích cuối cùng (${new Date(finalArrivalSec * 1000).toLocaleTimeString('vi-VN')}) vượt quá Target Arrival Time (${new Date(targetArrivalSec * 1000).toLocaleTimeString('vi-VN')})`,
        actualValue: finalArrivalSec,
        allowedValue: targetArrivalSec,
      });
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
