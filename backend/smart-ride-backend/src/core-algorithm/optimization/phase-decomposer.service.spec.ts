import { describe, it, expect, beforeEach } from 'vitest';
import { HeldKarpService } from './held-karp.service.js';
import { PhaseDecomposerService } from './phase-decomposer.service.js';
import { Stop } from './optimization.types.js';

describe('PhaseDecomposerService (3-Phase Decomposition & Physical Route Stitching)', () => {
  let heldKarpService: HeldKarpService;
  let decomposerService: PhaseDecomposerService;

  beforeEach(() => {
    heldKarpService = new HeldKarpService();
    decomposerService = new PhaseDecomposerService(heldKarpService);
  });

  describe('decomposeStops', () => {
    it('should correctly classify stops into Phase 1, Phase 2, and Phase 3', () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'P1', lat: 15.14, lng: 108.80, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120 },
        { id: 'P2', lat: 15.16, lng: 108.82, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 2, serviceSec: 120 },
        { id: 'J1', lat: 15.55, lng: 108.50, type: 'EN_ROUTE', phase: 'ROUTE', seats: 1, serviceSec: 120, routePosition: 35000 },
        { id: 'D1', lat: 16.05, lng: 108.20, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120 },
        { id: 'D2', lat: 16.07, lng: 108.22, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -2, serviceSec: 120 },
        { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      const decomposed = decomposerService.decomposeStops(stops);

      expect(decomposed.phase1Pickups.map((s) => s.id)).toEqual(['P1', 'P2']);
      expect(decomposed.phase2EnRoute.map((s) => s.id)).toEqual(['J1']);
      expect(decomposed.phase3Dropoffs.map((s) => s.id)).toEqual(['D1', 'D2']);
    });
  });

  describe('sortPhase2EnRouteStops (Linear Highway Ordering)', () => {
    it('should sort en-route stops by routePosition ascending along EK', () => {
      const enRouteStops: Stop[] = [
        { id: 'J3', lat: 15.70, lng: 108.35, type: 'EN_ROUTE', phase: 'ROUTE', seats: 1, serviceSec: 120, routePosition: 65000 },
        { id: 'J1', lat: 15.45, lng: 108.60, type: 'EN_ROUTE', phase: 'ROUTE', seats: 1, serviceSec: 120, routePosition: 20000 },
        { id: 'J2', lat: 15.55, lng: 108.50, type: 'EN_ROUTE', phase: 'ROUTE', seats: -1, serviceSec: 120, routePosition: 40000 },
      ];

      const sorted = decomposerService.sortPhase2EnRouteStops(enRouteStops);
      expect(sorted.map((s) => s.id)).toEqual(['J1', 'J2', 'J3']);
    });
  });

  describe('solveAndStitchRoute (Quy tắc ảnh 3.4: Bỏ qua E và K, nối G -> (J) -> H)', () => {
    // S: Bến xe Quảng Ngãi, E: Điểm ảo lối ra cao tốc Bắc Quảng Ngãi
    const originStop: Stop = { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 };
    const exitStop: Stop = { id: 'E', lat: 15.28, lng: 108.87, type: 'DESTINATION', seats: 0, serviceSec: 0 };

    // K: Điểm ảo lối vào cao tốc Túy Loan, B: Bến xe Trung tâm Đà Nẵng
    const entryStop: Stop = { id: 'K', lat: 15.98, lng: 108.12, type: 'ORIGIN', seats: 0, serviceSec: 0 };
    const destinationStop: Stop = { id: 'B', lat: 16.06, lng: 108.18, type: 'DESTINATION', seats: 0, serviceSec: 0 };

    // Pickups Pha 1
    const p1: Stop = { id: 'P1', lat: 15.14, lng: 108.80, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120 };
    const p2: Stop = { id: 'P2', lat: 15.25, lng: 108.85, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 2, serviceSec: 120 };

    // Dropoffs Pha 3
    const d1: Stop = { id: 'D1', lat: 16.02, lng: 108.15, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120 };
    const d2: Stop = { id: 'D2', lat: 16.05, lng: 108.17, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -2, serviceSec: 120 };

    // Ma trận thời gian Pha 1: [S, P1, P2, E]
    const p1Matrix = [
      [0, 600, 1500, 1800],
      [600, 0, 900, 1200],
      [1500, 900, 0, 360],
      [1800, 1200, 360, 0],
    ];

    // Ma trận thời gian Pha 3: [K, D1, D2, B]
    const p3Matrix = [
      [0, 400, 800, 1200],
      [400, 0, 450, 850],
      [800, 450, 0, 400],
      [1200, 850, 400, 0],
    ];

    it('CASE 1 (Có khách dọc đường J): Xe chạy Pha 1 -> G -> J -> H -> Pha 3 (KHÔNG chạy qua E hay K)', () => {
      const enRouteJ: Stop = {
        id: 'J_TamKy',
        lat: 15.57,
        lng: 108.48,
        type: 'EN_ROUTE',
        phase: 'ROUTE',
        seats: 1,
        serviceSec: 120,
        routePosition: 45000,
      };

      const plan = decomposerService.solveAndStitchRoute({
        originStop,
        destinationStop,
        exitStop,
        entryStop,
        pickupStops: [p1, p2],
        enRouteStops: [enRouteJ],
        dropoffStops: [d1, d2],
        phase1Matrix: p1Matrix,
        phase3Matrix: p3Matrix,
        vehicleCapacity: 5,
        alpha: 0.5,
      });

      expect(plan.feasible).toBe(true);

      // 1. Kiểm tra xác định tự nhiên người đón cuối cùng G và người trả đầu tiên H
      expect(plan.lastPickupG).toBeDefined();
      expect(plan.lastPickupG?.id).toBe('P2'); // P2 nằm sát E nhất nên là điểm đón cuối G
      expect(plan.firstDropoffH).toBeDefined();
      expect(plan.firstDropoffH?.id).toBe('D1'); // D1 nằm sát K nhất nên là điểm trả đầu H

      // 2. Kiểm tra chuỗi điểm dừng thực tế: [S, P1, P2, J_TamKy, D1, D2, B]
      const stopIds = plan.orderedStops.map((s) => s.id);
      expect(stopIds).toEqual(['S', 'P1', 'P2', 'J_TamKy', 'D1', 'D2', 'B']);

      // 3. ĐIỀU KIỆN TIÊN QUYẾT TỪ HÌNH ẢNH 3.4:
      // Xe TUYỆT ĐỐI KHÔNG chứa điểm ảo E và K trong lộ trình lăn bánh thực tế
      expect(stopIds).not.toContain('E');
      expect(stopIds).not.toContain('K');
    });

    it('CASE 2 (Không có khách dọc đường): Xe chạy Pha 1 -> G -> H -> Pha 3 (KHÔNG qua E hay K)', () => {
      const plan = decomposerService.solveAndStitchRoute({
        originStop,
        destinationStop,
        exitStop,
        entryStop,
        pickupStops: [p1, p2],
        enRouteStops: [], // Không có khách dọc đường
        dropoffStops: [d1, d2],
        phase1Matrix: p1Matrix,
        phase3Matrix: p3Matrix,
        vehicleCapacity: 5,
        alpha: 0.5,
      });

      expect(plan.feasible).toBe(true);
      const stopIds = plan.orderedStops.map((s) => s.id);

      // Chuỗi điểm dừng lăn bánh thực tế: [S, P1, P2, D1, D2, B]
      expect(stopIds).toEqual(['S', 'P1', 'P2', 'D1', 'D2', 'B']);
      expect(stopIds).not.toContain('E');
      expect(stopIds).not.toContain('K');
    });

    it('should fail and return violation when intermediate en-route stop exceeds vehicle capacity', () => {
      // Xe 4 chỗ: Sau Pha 1 đã đón P1 (1) + P2 (2) = 3 chỗ
      // Điểm dọc đường đòi 2 chỗ nữa -> 3 + 2 = 5 > 4 (Quá tải!)
      const oversizeEnRoute: Stop = {
        id: 'J_Heavy',
        lat: 15.57,
        lng: 108.48,
        type: 'EN_ROUTE',
        phase: 'ROUTE',
        seats: 2, // Đòi 2 ghế trong khi xe chỉ còn trống 1 ghế
        serviceSec: 120,
        routePosition: 45000,
      };

      const plan = decomposerService.solveAndStitchRoute({
        originStop,
        destinationStop,
        exitStop,
        entryStop,
        pickupStops: [p1, p2],
        enRouteStops: [oversizeEnRoute],
        dropoffStops: [d1, d2],
        phase1Matrix: p1Matrix,
        phase3Matrix: p3Matrix,
        vehicleCapacity: 4, // Sức chứa 4 ghế
        alpha: 0.5,
      });

      expect(plan.feasible).toBe(false);
      expect(plan.violations.length).toBeGreaterThan(0);
      expect(plan.violations[0].code).toBe('C2_CAPACITY');
    });

    it('should query phase1Matrix and phase3Matrix for intra-phase legs when getPhysicalLegDurationSec is not provided', () => {
      const plan = decomposerService.solveAndStitchRoute({
        originStop,
        destinationStop,
        exitStop,
        entryStop,
        pickupStops: [p1, p2],
        enRouteStops: [],
        dropoffStops: [d1, d2],
        phase1Matrix: p1Matrix,
        phase3Matrix: p3Matrix,
        vehicleCapacity: 5,
        alpha: 0.5,
        startTimeSec: 1000,
      });

      expect(plan.feasible).toBe(true);
      expect(plan.arrivalsSec).toBeDefined();

      // Physical stops: [S, P1, P2, D1, D2, B]
      // Leg 0: S -> P1 is intra-phase 1: should use p1Matrix[0][1] = 600s
      // S departure = 1000s -> P1 arrival = 1000 + 600 = 1600s
      expect(plan.arrivalsSec![1]).toBe(1600);

      // Leg 1: P1 -> P2 is intra-phase 1: should use p1Matrix[1][2] = 900s
      // P1 service = 120s -> P1 departure = 1720s -> P2 arrival = 1720 + 900 = 2620s
      expect(plan.arrivalsSec![2]).toBe(2620);

      // Leg 4: D1 -> D2 is intra-phase 3: should use p3Matrix[1][2] = 450s
      // D1 departure = arrivalsSec[3] + 120s -> D2 arrival = departuresSec[3] + 450s
      const d1Depart = plan.departuresSec![3];
      const d2Arrive = plan.arrivalsSec![4];
      expect(d2Arrive - d1Depart).toBe(450);

      // Leg 5: D2 -> B is intra-phase 3: should use p3Matrix[2][3] = 400s
      const d2Depart = plan.departuresSec![4];
      const bArrive = plan.arrivalsSec![5];
      expect(bArrive - d2Depart).toBe(400);
    });
  });

  describe('estimateLegDurationSec (Piecewise Urban vs Highway Speed Model)', () => {
    it('should calculate expressway trip duration (~125km) between 1.5h and 2.0h (strictly < 150 min, NOT > 14000s / 4h)', () => {
      // Bến xe Quảng Ngãi (15.12, 108.79) -> Bến xe Đà Nẵng (16.06, 108.22) ~ 125 km
      const from = { lat: 15.12, lng: 108.79 };
      const to = { lat: 16.06, lng: 108.22 };

      const durationSec = decomposerService.estimateLegDurationSec(from, to);

      // 125 km @ 80 km/h (22.22 m/s) with 1.15 detour factor = ~6469s (~108 min ~ 1h48m)
      expect(durationSec).toBeGreaterThanOrEqual(5400); // >= 1.5h (90 min)
      expect(durationSec).toBeLessThanOrEqual(7200); // <= 2.0h (120 min)
      expect(durationSec).toBeLessThan(150 * 60); // strictly < 150 minutes (9000s)
      expect(durationSec).not.toBeGreaterThan(14000); // NOT the buggy 4-hour (14640s) calculation
    });

    it('should calculate urban leg duration (<= 15km) at ~35 km/h with 1.3 detour factor', () => {
      // Short city leg ~ 5km
      const from = { lat: 15.12, lng: 108.79 };
      const to = { lat: 15.16, lng: 108.81 };

      const durationSec = decomposerService.estimateLegDurationSec(from, to);

      expect(durationSec).toBeGreaterThanOrEqual(60);
      expect(durationSec).toBeLessThan(900); // strictly < 15 minutes
    });
  });
});
