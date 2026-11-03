import { describe, it, expect, beforeEach } from 'vitest';
import { ConstraintCheckerService } from './constraint-checker.service.js';
import { Stop } from './optimization.types.js';

describe('ConstraintCheckerService (C1 - C6 Hard Constraints Verification)', () => {
  let checker: ConstraintCheckerService;

  beforeEach(() => {
    checker = new ConstraintCheckerService();
  });

  describe('C1: Precedence (P_i ≺ D_i)', () => {
    it('should pass when pickup occurs before dropoff for the same booking', async () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'P_B1', lat: 15.14, lng: 108.8, type: 'PICKUP', seats: 1, serviceSec: 120, bookingId: 'b1' },
        { id: 'D_B1', lat: 16.02, lng: 108.15, type: 'DROPOFF', seats: -1, serviceSec: 120, bookingId: 'b1' },
        { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      const res = await checker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4,
      });

      expect(res.feasible).toBe(true);
      expect(res.violations).toHaveLength(0);
    });

    it('should fail when dropoff appears before pickup for the same booking', async () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'D_B1', lat: 16.02, lng: 108.15, type: 'DROPOFF', seats: -1, serviceSec: 120, bookingId: 'b1' }, // Trả trước
        { id: 'P_B1', lat: 15.14, lng: 108.8, type: 'PICKUP', seats: 1, serviceSec: 120, bookingId: 'b1' }, // Đón sau
        { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      const res = await checker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4,
      });

      expect(res.feasible).toBe(false);
      expect(res.violations.some((v) => v.code === 'C1_PRECEDENCE')).toBe(true);
    });
  });

  describe('C2: Capacity (0 <= L_ell <= Q)', () => {
    it('should pass when load never exceeds vehicle capacity', async () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'P1', lat: 15.14, lng: 108.8, type: 'PICKUP', seats: 2, serviceSec: 120 },
        { id: 'P2', lat: 15.16, lng: 108.82, type: 'PICKUP', seats: 2, serviceSec: 120 },
        { id: 'D1', lat: 16.02, lng: 108.15, type: 'DROPOFF', seats: -2, serviceSec: 120 },
        { id: 'D2', lat: 16.05, lng: 108.17, type: 'DROPOFF', seats: -2, serviceSec: 120 },
        { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      const res = await checker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4, // Max tải = 4 (vừa đủ)
      });

      expect(res.feasible).toBe(true);
    });

    it('should fail and report C2_CAPACITY when vehicle capacity is exceeded', async () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'P1', lat: 15.14, lng: 108.8, type: 'PICKUP', seats: 3, serviceSec: 120 },
        { id: 'P2', lat: 15.16, lng: 108.82, type: 'PICKUP', seats: 2, serviceSec: 120 }, // 3 + 2 = 5 > 4!
        { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      const res = await checker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4,
      });

      expect(res.feasible).toBe(false);
      const capViolation = res.violations.find((v) => v.code === 'C2_CAPACITY');
      expect(capViolation).toBeDefined();
      expect(capViolation?.actualValue).toBe(5);
    });
  });

  describe('C3: Time Window after Freeze (Deferred Commitment)', () => {
    const stops: Stop[] = [
      { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
      { id: 'P1', lat: 15.14, lng: 108.8, type: 'PICKUP', seats: 1, serviceSec: 120, latestSec: 1800 }, // Cam kết muộn nhất 30p (1800s)
      { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
    ];

    it('should ignore time window violations before freeze (Deferred Commitment)', async () => {
      const arrivalsSec = [0, 2400, 3600]; // Đến lúc 2400s > 1800s
      const departuresSec = [0, 2520, 3600];

      const res = await checker.checkConstraints({
        orderedStops: stops,
        arrivalsSec,
        departuresSec,
        vehicleCapacity: 4,
        isFrozen: false, // Chưa Freeze -> không khoá time window
      });

      expect(res.feasible).toBe(true);
      expect(res.violations).toHaveLength(0);
    });

    it('should report C3_TIME_WINDOW when arrival is late after freeze', async () => {
      const arrivalsSec = [0, 2400, 3600]; // Đến lúc 2400s > 1800s
      const departuresSec = [0, 2520, 3600];

      const res = await checker.checkConstraints({
        orderedStops: stops,
        arrivalsSec,
        departuresSec,
        vehicleCapacity: 4,
        isFrozen: true, // Đã Freeze -> bắt buộc tuân thủ time window cam kết
      });

      expect(res.feasible).toBe(false);
      expect(res.violations.some((v) => v.code === 'C3_TIME_WINDOW')).toBe(true);
    });
  });

  describe('C4: Fairness / Detour (R_i <= rho * R_i^dir + sigma)', () => {
    it('should fail when passenger in-vehicle time exceeds fair detour limit', async () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        {
          id: 'P1',
          lat: 15.14,
          lng: 108.8,
          type: 'PICKUP',
          seats: 1,
          serviceSec: 120,
          bookingId: 'b1',
          directDurationSec: 3600, // Đi thẳng mất 60 phút = 3600s
        },
        {
          id: 'D1',
          lat: 16.02,
          lng: 108.15,
          type: 'DROPOFF',
          seats: -1,
          serviceSec: 120,
          bookingId: 'b1',
        },
        { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      // Giả sử xe đi lòng vòng quá lâu: R_i = 10000 - 1000 = 9000s = 150 phút!
      // Mức tối đa cho phép: rho * 3600 + sigma = 1.3 * 3600 + 900 = 5580s = 93 phút
      const arrivalsSec = [0, 880, 10000, 10800];
      const departuresSec = [0, 1000, 10120, 10800];

      const res = await checker.checkConstraints({
        orderedStops: stops,
        arrivalsSec,
        departuresSec,
        vehicleCapacity: 4,
        rho: 1.3,
        sigmaSec: 900,
      });

      expect(res.feasible).toBe(false);
      const detourViolation = res.violations.find((v) => v.code === 'C4_DETOUR_FAIRNESS');
      expect(detourViolation).toBeDefined();
      expect(detourViolation?.bookingId).toBe('b1');
    });
  });

  describe('C5: Phase Budget (T_1 <= H_A, T_3 <= H_B)', () => {
    it('should fail when pickup phase duration exceeds H_A budget', async () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'P1', lat: 15.14, lng: 108.8, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120 },
        { id: 'P2', lat: 15.16, lng: 108.82, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120 },
        { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      // Pha 1 kéo dài từ dep[0] (0) đến dep[2] (4000s > 2700s = 45 phút)
      const arrivalsSec = [0, 1800, 3880, 6000];
      const departuresSec = [0, 1920, 4000, 6000];

      const res = await checker.checkConstraints({
        orderedStops: stops,
        arrivalsSec,
        departuresSec,
        vehicleCapacity: 4,
        pickupBudgetSec: 2700, // 45 phút
      });

      expect(res.feasible).toBe(false);
      const budgetViolation = res.violations.find((v) => v.code === 'C5_PHASE_BUDGET');
      expect(budgetViolation).toBeDefined();
    });
  });

  describe('C6: Highway Linear Ordering (No U-turns on Highway EK)', () => {
    it('should fail when en-route stops on highway EK are visited out of linear order', async () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'J2', lat: 15.6, lng: 108.4, type: 'EN_ROUTE', phase: 'ROUTE', seats: 1, serviceSec: 120, routePosition: 50000 },
        { id: 'J1', lat: 15.4, lng: 108.6, type: 'EN_ROUTE', phase: 'ROUTE', seats: 1, serviceSec: 120, routePosition: 20000 }, // Vị trí nhỏ hơn nằm sau -> quay đầu!
        { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      const res = await checker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4,
      });

      expect(res.feasible).toBe(false);
      expect(res.violations.some((v) => v.code === 'C6_LINEAR_ORDER')).toBe(true);
    });
  });
});
