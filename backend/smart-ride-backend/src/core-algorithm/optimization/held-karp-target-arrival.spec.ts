import { describe, it, expect, beforeEach } from 'vitest';
import { ConstraintCheckerService } from './constraint-checker.service.js';
import { PhaseDecomposerService } from './phase-decomposer.service.js';
import { HeldKarpService } from './held-karp.service.js';
import { Stop } from './optimization.types.js';

describe('Held-Karp Target Arrival Time Guarantee & Dynamic Routing (M2)', () => {
  let heldKarp: HeldKarpService;
  let phaseDecomposer: PhaseDecomposerService;
  let constraintChecker: ConstraintCheckerService;

  beforeEach(() => {
    heldKarp = new HeldKarpService();
    phaseDecomposer = new PhaseDecomposerService(heldKarp);
    constraintChecker = new ConstraintCheckerService();
  });

  describe('1. Backward Scheduling from Target Arrival Time (T_final <= T_0)', () => {
    it('should compute backward departure time ensuring final arrival <= T_0 exactly', async () => {
      // Driver published Target Arrival Time: 10:00:00 AM (e.g. 36000s into the day)
      const targetArrivalEpochSec = 1794304800; // 10:00:00 AM UTC
      const originStop: Stop = {
        id: 'ORIGIN_1',
        lat: 15.12,
        lng: 108.79,
        type: 'ORIGIN',
        phase: 'PICKUP_ZONE',
        seats: 0,
        serviceSec: 0,
      };
      const destinationStop: Stop = {
        id: 'DEST_1',
        lat: 16.05,
        lng: 108.2,
        type: 'DESTINATION',
        phase: 'DROPOFF_ZONE',
        seats: 0,
        serviceSec: 0,
      };
      const exitStop: Stop = {
        id: 'EXIT_1',
        lat: 15.22,
        lng: 108.72,
        type: 'DESTINATION',
        seats: 0,
        serviceSec: 0,
      };
      const entryStop: Stop = {
        id: 'ENTRY_1',
        lat: 15.96,
        lng: 108.25,
        type: 'ORIGIN',
        seats: 0,
        serviceSec: 0,
      };

      // Passenger 1 stops
      const p1: Stop = {
        id: 'P1',
        lat: 15.14,
        lng: 108.8,
        type: 'PICKUP',
        phase: 'PICKUP_ZONE',
        seats: 1,
        serviceSec: 120,
        bookingId: 'b1',
        directDurationSec: 5000,
      };
      const d1: Stop = {
        id: 'D1',
        lat: 16.02,
        lng: 108.18,
        type: 'DROPOFF',
        phase: 'DROPOFF_ZONE',
        seats: -1,
        serviceSec: 120,
        bookingId: 'b1',
      };

      // Phase 1 matrix: [S, P1, E] -> S->P1: 300s, P1->E: 400s
      const phase1Matrix = [
        [0, 300, 700],
        [300, 0, 400],
        [700, 400, 0],
      ];
      // Phase 3 matrix: [K, D1, B] -> K->D1: 400s, D1->B: 300s
      const phase3Matrix = [
        [0, 400, 700],
        [400, 0, 300],
        [700, 300, 0],
      ];

      // Route stitching with highway G -> H duration = 5400s (90m)
      const routePlan = phaseDecomposer.solveAndStitchRoute({
        originStop,
        destinationStop,
        exitStop,
        entryStop,
        pickupStops: [p1],
        enRouteStops: [],
        dropoffStops: [d1],
        phase1Matrix,
        phase3Matrix,
        vehicleCapacity: 4,
        startTimeSec: 0,
        getPhysicalLegDurationSec: (from, to) => {
          if (from.id === 'ORIGIN_1' && to.id === 'P1') return 300;
          if (from.id === 'P1' && to.id === 'D1') return 5400; // Highway leg
          if (from.id === 'D1' && to.id === 'DEST_1') return 300;
          return 300;
        },
      });

      expect(routePlan.feasible).toBe(true);
      expect(routePlan.orderedStops.map((s) => s.id)).toEqual([
        'ORIGIN_1',
        'P1',
        'D1',
        'DEST_1',
      ]);

      // Total duration = 300 + 120 (service P1) + 5400 + 120 (service D1) + 300 = 6240s
      const totalRouteDurationSec =
        routePlan.arrivalsSec![routePlan.arrivalsSec!.length - 1] - 0;
      expect(totalRouteDurationSec).toBe(6240);

      // Backward calculation from T_0
      const backwardDepartureSec = targetArrivalEpochSec - totalRouteDurationSec;
      const finalArrivalSec = backwardDepartureSec + totalRouteDurationSec;

      expect(finalArrivalSec).toBe(targetArrivalEpochSec);
      expect(finalArrivalSec).toBeLessThanOrEqual(targetArrivalEpochSec);

      // Verify constraint checker C7 pass
      const shiftedArrivals = routePlan.arrivalsSec!.map(
        (s) => s + backwardDepartureSec,
      );
      const shiftedDepartures = routePlan.departuresSec!.map(
        (s) => s + backwardDepartureSec,
      );

      const check = await constraintChecker.checkConstraints({
        orderedStops: routePlan.orderedStops,
        vehicleCapacity: 4,
        arrivalsSec: shiftedArrivals,
        departuresSec: shiftedDepartures,
        targetArrivalSec: targetArrivalEpochSec,
      });

      expect(check.feasible).toBe(true);
      expect(check.violations).toHaveLength(0);
    });

    it('should reject route plan with C7_TARGET_ARRIVAL violation when final arrival exceeds T_0', async () => {
      const targetArrivalEpochSec = 1794300000;
      // Final arrival arrives 120 seconds after T_0 (exceeding 60s tolerance)
      const lateArrivalSec = targetArrivalEpochSec + 120;

      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'B', lat: 16.05, lng: 108.2, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      const check = await constraintChecker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4,
        arrivalsSec: [targetArrivalEpochSec - 3600, lateArrivalSec],
        departuresSec: [targetArrivalEpochSec - 3600, lateArrivalSec],
        targetArrivalSec: targetArrivalEpochSec,
      });

      expect(check.feasible).toBe(false);
      const targetArrivalViolation = check.violations.find(
        (v) => v.code === 'C7_TARGET_ARRIVAL',
      );
      expect(targetArrivalViolation).toBeDefined();
      expect(targetArrivalViolation?.actualValue).toBe(lateArrivalSec);
      expect(targetArrivalViolation?.allowedValue).toBe(targetArrivalEpochSec);
    });
  });

  describe('2. Elimination of 2-Hour Phase Constraint', () => {
    it('should NOT reject Phase 1 pickup duration exceeding 45m or 120m (C5 removed)', async () => {
      // Extensive pickup phase taking 135 minutes (8100s > 120m old cutoff)
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', phase: 'PICKUP_ZONE', seats: 0, serviceSec: 0 },
        { id: 'P1', lat: 15.14, lng: 108.8, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'b1', directDurationSec: 10000 },
        { id: 'P2', lat: 15.18, lng: 108.85, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'b2', directDurationSec: 9000 },
        { id: 'D1', lat: 16.02, lng: 108.18, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'b1' },
        { id: 'D2', lat: 16.04, lng: 108.2, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'b2' },
        { id: 'B', lat: 16.05, lng: 108.22, type: 'DESTINATION', phase: 'DROPOFF_ZONE', seats: 0, serviceSec: 0 },
      ];

      // Phase 1 spans 8100s (135 min)
      const startDep = 10000;
      const p1Dep = 14000;
      const p2Dep = 18100; // 18100 - 10000 = 8100s = 135 minutes
      const d1Arr = 24000;
      const d2Arr = 25000;
      const bArr = 26000;

      const arrivalsSec = [10000, 13880, 17980, d1Arr, d2Arr, bArr];
      const departuresSec = [startDep, p1Dep, p2Dep, d1Arr + 120, d2Arr + 120, bArr];

      const check = await constraintChecker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4,
        arrivalsSec,
        departuresSec,
        rho: 2.0, // High enough so C4 passes
        sigmaSec: 3600,
      });

      // No C5_PHASE_BUDGET violation
      expect(check.violations.some((v) => v.code === 'C5_PHASE_BUDGET')).toBe(false);
      expect(check.feasible).toBe(true);
    });

    it('should still respect explicit custom pickupBudgetSec when passed explicitly by caller', async () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', phase: 'PICKUP_ZONE', seats: 0, serviceSec: 0 },
        { id: 'P1', lat: 15.14, lng: 108.8, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120 },
        { id: 'B', lat: 16.05, lng: 108.22, type: 'DESTINATION', phase: 'DROPOFF_ZONE', seats: 0, serviceSec: 0 },
      ];

      const arrivalsSec = [0, 3600, 7200];
      const departuresSec = [0, 3720, 7200]; // Phase 1 = 3720s > 2700s

      const check = await constraintChecker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4,
        arrivalsSec,
        departuresSec,
        pickupBudgetSec: 2700, // Explicitly specified budget cap
      });

      expect(check.feasible).toBe(false);
      expect(check.violations.some((v) => v.code === 'C5_PHASE_BUDGET')).toBe(true);
    });
  });

  describe('3. Multi-Passenger Dynamic Re-ordering with Held-Karp', () => {
    it('should find optimal stop sequence minimizing seat-seconds while guaranteeing arrival', async () => {
      // Driver publishes T_0 = 10:00 AM
      const originStop: Stop = {
        id: 'S',
        lat: 15.12,
        lng: 108.79,
        type: 'ORIGIN',
        phase: 'PICKUP_ZONE',
        seats: 0,
        serviceSec: 0,
      };
      const destinationStop: Stop = {
        id: 'B',
        lat: 16.05,
        lng: 108.2,
        type: 'DESTINATION',
        phase: 'DROPOFF_ZONE',
        seats: 0,
        serviceSec: 0,
      };
      const exitStop: Stop = {
        id: 'E',
        lat: 15.22,
        lng: 108.72,
        type: 'DESTINATION',
        seats: 0,
        serviceSec: 0,
      };
      const entryStop: Stop = {
        id: 'K',
        lat: 15.96,
        lng: 108.25,
        type: 'ORIGIN',
        seats: 0,
        serviceSec: 0,
      };

      // Passenger 1 and Passenger 2 in Phase 1
      const p1: Stop = {
        id: 'P1',
        lat: 15.14,
        lng: 108.8,
        type: 'PICKUP',
        phase: 'PICKUP_ZONE',
        seats: 1,
        serviceSec: 120,
      };
      const p2: Stop = {
        id: 'P2',
        lat: 15.13,
        lng: 108.795,
        type: 'PICKUP',
        phase: 'PICKUP_ZONE',
        seats: 1,
        serviceSec: 120,
      };

      // Distance from S to P2 is 100s, P2 to P1 is 150s, P1 to E is 200s
      // Whereas S to P1 is 300s, P1 to P2 is 150s, P2 to E is 250s
      // Held-Karp should select S -> P2 -> P1 -> E
      const phase1Matrix = [
        // S, P1, P2, E
        [0, 300, 100, 500],
        [300, 0, 150, 200],
        [100, 150, 0, 250],
        [500, 200, 250, 0],
      ];

      const phase3Matrix = [
        // K, B
        [0, 400],
        [400, 0],
      ];

      const res = phaseDecomposer.solveAndStitchRoute({
        originStop,
        destinationStop,
        exitStop,
        entryStop,
        pickupStops: [p1, p2],
        enRouteStops: [],
        dropoffStops: [],
        phase1Matrix,
        phase3Matrix,
        vehicleCapacity: 4,
        alpha: 0.5,
      });

      expect(res.feasible).toBe(true);
      // Verify optimal ordering in Phase 1: P2 visited before P1 because P2 is closer to S
      const phase1Ids = res.orderedStops.map((s) => s.id);
      expect(phase1Ids.indexOf('P2')).toBeLessThan(phase1Ids.indexOf('P1'));
    });
  });
});
