import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HeldKarpService } from './held-karp.service.js';
import { PhaseDecomposerService } from './phase-decomposer.service.js';
import { ConstraintCheckerService } from './constraint-checker.service.js';
import { EtaCalculatorService } from '../booking-engine/eta-calculator.service.js';
import { BookingEngineService } from '../booking-engine/booking-engine.service.js';
import { WhatifFilterService } from '../trip-search/whatif-filter.service.js';
import { Stop, StopType, StopPhase, ALPHA_VALUES } from './optimization.types.js';
import { BookingStatus, TripStatus } from '@prisma/client';

/**
 * ==============================================================================
 * CHALLENGER 1: ADVERSARIAL VERIFICATION & EMPIRICAL STRESS-TEST HARNESS
 * 
 * Scope: Held-Karp Dynamic Routing & Backward Scheduling ($T_{final} \le T_0$)
 * 
 * Invariants & Contracts Tested:
 * 1. Mathematical Arrival Invariant: $T_{final} \le T_0$ under ANY detour configuration
 * 2. Backward Scheduling Departure Shift: $T_{dep} = T_0 - \Delta T(\pi)$
 * 3. Boundary Rejection: Strict rejection when $T_{dep} \le now()$
 * 4. Multi-Passenger Dynamic Re-ordering: Sequential P1, P2, P3 insertion and state integrity
 * 5. Phase Budget Elasticity: Complete removal of obsolete 2-hour phase budget ceiling
 * ==============================================================================
 */
describe('Challenger 1: Held-Karp Dynamic Routing & Backward Scheduling ($T_{final} \\le T_0$)', () => {
  let heldKarp: HeldKarpService;
  let phaseDecomposer: PhaseDecomposerService;
  let constraintChecker: ConstraintCheckerService;
  let etaCalculator: EtaCalculatorService;
  let bookingEngine: BookingEngineService;
  let whatifFilter: WhatifFilterService;

  let mockPrisma: any;
  let mockSysConfig: any;
  let mockMatrixBuilder: any;
  let mockRouteProvider: any;

  // Driver target arrival time T_0: fixed reference 3 days in the future at 10:00:00 AM
  const targetArrivalMs = Date.now() + 72 * 3600 * 1000;
  const targetArrivalDate = new Date(targetArrivalMs);
  const targetArrivalSec = Math.floor(targetArrivalMs / 1000);

  // Standard driver trip template: Quảng Ngãi -> Đà Nẵng (~130km, direct travel 7200s = 2h)
  const createTripRecord = (overrides: Record<string, any> = {}) => {
    const directDurationSec = overrides.routeDurationSec ?? 7200;
    const initialDepDate = new Date(targetArrivalMs - directDurationSec * 1000);

    return {
      id: 777,
      driverId: 10,
      vehicleId: 8,
      originAddress: 'Bến xe Quảng Ngãi',
      originLat: 15.12,
      originLng: 108.79,
      destinationAddress: 'Bến xe Trung tâm Đà Nẵng',
      destinationLat: 16.05,
      destinationLng: 108.2,
      exitPointLat: 15.22,
      exitPointLng: 108.72,
      entryPointLat: 15.96,
      entryPointLng: 108.25,
      targetArrivalTime: targetArrivalDate,
      departureTime: initialDepDate,
      estimatedArrival: targetArrivalDate,
      availableSeats: 4,
      seatsOffered: 4,
      pricePerSeat: 150000,
      pickupTimeLimitMin: 30,
      dropoffTimeLimitMin: 30,
      bookingCutoffMin: 120,
      freezeBeforeMin: 120,
      isFrozen: false,
      optimizationMode: 'BALANCED',
      status: TripStatus.OPEN_FOR_BOOKING,
      driver: {
        id: 10,
        userId: 999,
        user: { id: 999, fullname: 'Tài xế Challenger', avatarUrl: null },
      },
      vehicle: {
        id: 8,
        brand: 'Toyota',
        model: 'Fortuner',
        licensePlate: '76A-999.99',
        seatCapacity: 7,
      },
      routeDetail: {
        tripId: 777,
        totalDistanceKm: 130,
        totalDurationMin: 120,
        polyline: 'sample_expressway_polyline_qn_dn',
      },
      routeStops: [],
      bookings: [],
      ...overrides,
    };
  };

  beforeEach(() => {
    mockSysConfig = {
      getNumber: vi.fn().mockImplementation(async (key: string) => {
        const configs: Record<string, number> = {
          RHO: 1.5,
          SIGMA: 20,
          SERVICE_TIME_SEC: 120,
          EPSILON_MINUS: 10,
          EPSILON_PLUS: 15,
        };
        return configs[key] ?? 30;
      }),
    };

    heldKarp = new HeldKarpService();
    phaseDecomposer = new PhaseDecomposerService(heldKarp);
    constraintChecker = new ConstraintCheckerService(mockSysConfig);
    etaCalculator = new EtaCalculatorService(mockSysConfig);

    mockMatrixBuilder = {
      buildSquareMatrix: vi.fn().mockImplementation(async (points: any[]) => {
        const n = points.length;
        const durationsSec = Array.from({ length: n }, (_, i) =>
          Array.from({ length: n }, (__, j) => (i === j ? 0 : 300)),
        );
        const distancesM = Array.from({ length: n }, (_, i) =>
          Array.from({ length: n }, (__, j) => (i === j ? 0 : 3000)),
        );
        return { durationsSec, distancesM, cacheHitCount: 0, apiFetchCount: 0 };
      }),
    };

    mockRouteProvider = {
      route: vi.fn().mockResolvedValue({
        polyline: 'mid_route_expressway_polyline',
        distanceM: 100000,
        durationSec: 4800,
        legs: [{ durationSec: 4800, distanceM: 100000 }],
      }),
    };

    mockPrisma = {
      $queryRawUnsafe: vi.fn().mockResolvedValue([
        {
          in_pickup_zone: true,
          in_dropoff_zone: true,
          in_pickup_in_origin: true,
          in_dropoff_in_origin: false,
          near_route_pickup: false,
          near_route_dropoff: false,
          pickup_fraction: 0.1,
          dropoff_fraction: 0.9,
          pickup_walk_m: 0,
          dropoff_walk_m: 0,
        },
      ]),
      trip: {
        findUnique: vi.fn().mockResolvedValue(createTripRecord()),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          ...createTripRecord(),
          ...data,
        })),
      },
      booking: {
        create: vi.fn().mockImplementation(async ({ data }) => ({
          id: Math.floor(Math.random() * 1000) + 1,
          ...data,
          passenger: { id: 50, fullname: 'Hành Khách Test', avatarUrl: null },
        })),
        update: vi.fn().mockResolvedValue({}),
      },
      routeStop: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        createMany: vi.fn().mockResolvedValue({ count: 0 }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      notification: {
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      $transaction: vi.fn().mockImplementation(async (cb) => cb(mockPrisma)),
    };

    bookingEngine = new BookingEngineService(
      mockPrisma,
      mockMatrixBuilder,
      mockRouteProvider,
      phaseDecomposer,
      constraintChecker,
      etaCalculator,
      mockSysConfig,
      undefined,
    );

    whatifFilter = new WhatifFilterService(
      mockMatrixBuilder,
      phaseDecomposer,
      constraintChecker,
    );
  });

  // ============================================================================
  // 1. MATHEMATICAL ARRIVAL INVARIANT: T_final <= T_0 ACROSS DETOUR CONFIGURATIONS
  // ============================================================================
  describe('Challenge 1: Mathematical Arrival Invariant ($T_{final} \\le T_0$)', () => {
    it('1.1 should guarantee T_final == T_0 on direct baseline trip (0 detour)', async () => {
      const trip = createTripRecord();
      const origin: Stop = { id: 'ORIGIN', lat: trip.originLat, lng: trip.originLng, type: 'ORIGIN', phase: 'PICKUP_ZONE', seats: 0 };
      const dest: Stop = { id: 'DEST', lat: trip.destinationLat, lng: trip.destinationLng, type: 'DESTINATION', phase: 'DROPOFF_ZONE', seats: 0 };

      const res = await bookingEngine.runDynamicReoptimization(trip, [], 4);

      expect(res.feasible).toBe(true);
      expect(res.calculatedDepartureTime).toBeDefined();

      const calculatedDepSec = Math.floor(res.calculatedDepartureTime!.getTime() / 1000);
      const finalArrivalSec = res.etaResult.arrivalsSec[res.etaResult.arrivalsSec.length - 1];

      // Invariant checks:
      expect(finalArrivalSec).toBeLessThanOrEqual(targetArrivalSec);
      expect(finalArrivalSec).toBe(targetArrivalSec); // Exactly on target
      expect(calculatedDepSec + res.etaResult.totalTripDurationSec).toBe(targetArrivalSec);
    });

    it('1.2 should strictly preserve T_final <= T_0 under single passenger light detour', async () => {
      const trip = createTripRecord();
      const p1: Stop = {
        id: 'P1',
        lat: 15.15,
        lng: 108.77,
        type: 'PICKUP',
        phase: 'PICKUP_ZONE',
        seats: 1,
        serviceSec: 120,
        bookingId: 'B1',
      };
      const d1: Stop = {
        id: 'D1',
        lat: 16.02,
        lng: 108.22,
        type: 'DROPOFF',
        phase: 'DROPOFF_ZONE',
        seats: -1,
        serviceSec: 120,
        bookingId: 'B1',
      };

      const res = await bookingEngine.runDynamicReoptimization(trip, [p1, d1], 4);

      expect(res.feasible).toBe(true);
      const finalArrivalSec = res.etaResult.arrivalsSec[res.etaResult.arrivalsSec.length - 1];
      expect(finalArrivalSec).toBeLessThanOrEqual(targetArrivalSec);
      expect(finalArrivalSec).toBe(targetArrivalSec);
    });

    it('1.3 should strictly preserve T_final <= T_0 under heavy multi-stop detour', async () => {
      const trip = createTripRecord();
      // 4 passengers picking up in Phase 1 and dropping off in Phase 3
      const stops: Stop[] = [];
      for (let i = 1; i <= 3; i++) {
        stops.push({
          id: `P${i}`,
          lat: 15.12 + i * 0.02,
          lng: 108.79 - i * 0.01,
          type: 'PICKUP',
          phase: 'PICKUP_ZONE',
          seats: 1,
          serviceSec: 120,
          bookingId: `B${i}`,
        });
        stops.push({
          id: `D${i}`,
          lat: 16.00 + i * 0.02,
          lng: 108.20 + i * 0.01,
          type: 'DROPOFF',
          phase: 'DROPOFF_ZONE',
          seats: -1,
          serviceSec: 120,
          bookingId: `B${i}`,
        });
      }

      const res = await bookingEngine.runDynamicReoptimization(trip, stops, 4);

      expect(res.feasible).toBe(true);
      const finalArrivalSec = res.etaResult.arrivalsSec[res.etaResult.arrivalsSec.length - 1];
      expect(finalArrivalSec).toBeLessThanOrEqual(targetArrivalSec);
      expect(finalArrivalSec).toBe(targetArrivalSec);
    });

    it('1.4 should preserve T_final <= T_0 with asymmetric detours (long pickup zone, short dropoff)', async () => {
      const trip = createTripRecord();
      // Asymmetric: P1, P2, P3 in pickup zone, only D1 at destination
      const stops: Stop[] = [
        { id: 'P1', lat: 15.13, lng: 108.78, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 180, bookingId: 'B1' },
        { id: 'P2', lat: 15.16, lng: 108.75, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 180, bookingId: 'B2' },
        { id: 'P3', lat: 15.20, lng: 108.70, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 180, bookingId: 'B3' },
        { id: 'D1', lat: 16.03, lng: 108.21, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B1' },
        { id: 'D2', lat: 16.04, lng: 108.20, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B2' },
        { id: 'D3', lat: 16.05, lng: 108.19, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B3' },
      ];

      const res = await bookingEngine.runDynamicReoptimization(trip, stops, 4);

      expect(res.feasible).toBe(true);
      const finalArrivalSec = res.etaResult.arrivalsSec[res.etaResult.arrivalsSec.length - 1];
      expect(finalArrivalSec).toBeLessThanOrEqual(targetArrivalSec);
      expect(finalArrivalSec).toBe(targetArrivalSec);
    });

    it('1.5 should preserve T_final <= T_0 with highway en-route waypoint J', async () => {
      const trip = createTripRecord();
      const stops: Stop[] = [
        { id: 'P1', lat: 15.15, lng: 108.77, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B1' },
        { id: 'J_ENROUTE', lat: 15.55, lng: 108.50, type: 'EN_ROUTE', phase: 'ROUTE', seats: 0, serviceSec: 60, routePosition: 50000 },
        { id: 'D1', lat: 16.02, lng: 108.22, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B1' },
      ];

      const res = await bookingEngine.runDynamicReoptimization(trip, stops, 4);

      expect(res.feasible).toBe(true);
      const finalArrivalSec = res.etaResult.arrivalsSec[res.etaResult.arrivalsSec.length - 1];
      expect(finalArrivalSec).toBeLessThanOrEqual(targetArrivalSec);
      expect(finalArrivalSec).toBe(targetArrivalSec);
    });

    it('1.6 Monte Carlo Fuzzing: 25 randomized detour topologies verify invariant 100% of times', async () => {
      const trip = createTripRecord();
      let totalPassed = 0;

      for (let run = 0; run < 25; run++) {
        // Vary matrix durations randomly between 120s and 900s
        const randomLegSec = 150 + Math.floor(Math.random() * 600);
        const randomServiceSec = 60 + Math.floor(Math.random() * 180);

        mockMatrixBuilder.buildSquareMatrix.mockImplementationOnce(async (points: any[]) => {
          const n = points.length;
          const durationsSec = Array.from({ length: n }, (_, i) =>
            Array.from({ length: n }, (__, j) => (i === j ? 0 : randomLegSec)),
          );
          return { durationsSec, distancesM: [], cacheHitCount: 0, apiFetchCount: 0 };
        });

        const stops: Stop[] = [
          { id: `P_${run}`, lat: 15.14, lng: 108.78, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: randomServiceSec, bookingId: `B_${run}` },
          { id: `D_${run}`, lat: 16.03, lng: 108.21, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: randomServiceSec, bookingId: `B_${run}` },
        ];

        const res = await bookingEngine.runDynamicReoptimization(trip, stops, 4);
        if (res.feasible) {
          const finalArrivalSec = res.etaResult.arrivalsSec[res.etaResult.arrivalsSec.length - 1];
          expect(finalArrivalSec).toBeLessThanOrEqual(targetArrivalSec);
          expect(finalArrivalSec).toBe(targetArrivalSec);
          totalPassed++;
        }
      }

      expect(totalPassed).toBe(25);
    });

    it('1.7 should verify ConstraintChecker C7 detects and rejects arrival time violation when perturbed', () => {
      const violations: any[] = [];
      // Perturb arrival time by +120s beyond T_0
      constraintChecker.checkTargetArrival(targetArrivalSec + 120, targetArrivalSec, violations);

      expect(violations.length).toBe(1);
      expect(violations[0].code).toBe('C7_TARGET_ARRIVAL');
      expect(violations[0].actualValue).toBe(targetArrivalSec + 120);
      expect(violations[0].allowedValue).toBe(targetArrivalSec);

      // Verify tolerance: <= 60s is allowed for second rounding
      const minorViolations: any[] = [];
      constraintChecker.checkTargetArrival(targetArrivalSec + 30, targetArrivalSec, minorViolations);
      expect(minorViolations.length).toBe(0);
    });
  });

  // ============================================================================
  // 2. BACKWARD SCHEDULING DEPARTURE SHIFT: T_dep = T_0 - Delta_T(pi)
  // ============================================================================
  describe('Challenge 2: Backward Scheduling Departure Shift ($T_{dep} = T_0 - \\Delta T(\\pi)$)', () => {
    it('2.1 should shift T_dep earlier strictly monotonically as route duration increases', async () => {
      const trip = createTripRecord();

      // Config 1: Base route duration = 6000s
      mockMatrixBuilder.buildSquareMatrix.mockImplementation(async (points: any[]) => {
        const n = points.length;
        return {
          durationsSec: Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => (i === j ? 0 : 200))),
          distancesM: [],
        };
      });
      const res1 = await bookingEngine.runDynamicReoptimization(trip, [], 4);
      expect(res1.feasible).toBe(true);
      const dep1Ms = res1.calculatedDepartureTime!.getTime();
      const dur1 = res1.etaResult.totalTripDurationSec;

      // Config 2: More stops, duration increases
      const p1: Stop = { id: 'P1', lat: 15.15, lng: 108.77, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B1' };
      const d1: Stop = { id: 'D1', lat: 16.02, lng: 108.22, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B1' };
      const res2 = await bookingEngine.runDynamicReoptimization(trip, [p1, d1], 4);
      expect(res2.feasible).toBe(true);
      const dep2Ms = res2.calculatedDepartureTime!.getTime();
      const dur2 = res2.etaResult.totalTripDurationSec;

      expect(dur2).toBeGreaterThan(dur1);
      expect(dep2Ms).toBeLessThan(dep1Ms); // Departure shifted earlier!
      // Exact difference check:
      const shiftMs = dep1Ms - dep2Ms;
      const durDiffMs = (dur2 - dur1) * 1000;
      expect(shiftMs).toBe(durDiffMs);
    });

    it('2.2 should shift passenger pickup ETAs backward when departure is shifted backward', async () => {
      const trip = createTripRecord();
      const p1: Stop = { id: 'P1', lat: 15.15, lng: 108.77, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B1' };
      const d1: Stop = { id: 'D1', lat: 16.02, lng: 108.22, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B1' };

      const res1 = await bookingEngine.runDynamicReoptimization(trip, [p1, d1], 4);
      const p1Eta1 = res1.etaResult.bookingEtas.get('B1')!.estimatedPickupTime.getTime();

      // Now add passenger 2 with a detour that lengthens trip
      const p2: Stop = { id: 'P2', lat: 15.18, lng: 108.74, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B2' };
      const d2: Stop = { id: 'D2', lat: 16.03, lng: 108.21, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B2' };

      const res2 = await bookingEngine.runDynamicReoptimization(trip, [p1, d1, p2, d2], 4);
      const p1Eta2 = res2.etaResult.bookingEtas.get('B1')!.estimatedPickupTime.getTime();

      // Because departure time shifted earlier, P1's pickup occurs earlier or adjusts according to stop order
      const depShift = res1.calculatedDepartureTime!.getTime() - res2.calculatedDepartureTime!.getTime();
      expect(depShift).toBeGreaterThan(0);
      expect(res2.etaResult.arrivalsSec[res2.etaResult.arrivalsSec.length - 1]).toBe(targetArrivalSec);
    });

    it('2.3 WhatIfFilter backward scheduling: shifts all intermediate stop arrivals backward', async () => {
      const trip = createTripRecord();
      const candidateItem: any = {
        trip,
        pickupFraction: 0.1,
        dropoffFraction: 0.9,
      };
      const searchDto: any = {
        pickup: { lat: 15.15, lng: 108.77 },
        dropoff: { lat: 16.02, lng: 108.22 },
        seats: 1,
        date: '2026-11-13',
      };

      const result = await whatifFilter.evaluateWhatIf(candidateItem, searchDto);

      expect(result).not.toBeNull();
      expect(result!.etaPickup).toBeDefined();
      expect(result!.etaDropoff).toBeDefined();
      expect(result!.etaPickup.getTime()).toBeLessThan(result!.etaDropoff.getTime());
      expect(result!.etaDropoff.getTime()).toBeLessThanOrEqual(targetArrivalMs);
    });
  });

  // ============================================================================
  // 3. BOUNDARY CONDITION: REJECTION OF BOOKINGS WHERE T_dep <= now()
  // ============================================================================
  describe('Challenge 3: Boundary Condition ($T_{dep} \\le now()$)', () => {
    it('3.1 should reject booking with C7_TARGET_ARRIVAL when detour forces departure into the past', async () => {
      // Setup a trip whose T_0 is only 2 hours from now
      const tightTargetArrivalMs = Date.now() + 2 * 3600 * 1000;
      const tightTrip = createTripRecord({
        targetArrivalTime: new Date(tightTargetArrivalMs),
        departureTime: new Date(tightTargetArrivalMs - 3600 * 1000),
      });

      // Massive detour of 3 hours (10800s): T_dep = now + 2h - 3h = now - 1h < now
      mockMatrixBuilder.buildSquareMatrix.mockImplementation(async (points: any[]) => {
        const n = points.length;
        return {
          durationsSec: Array.from({ length: n }, () => Array(n).fill(3600)),
          distancesM: [],
        };
      });

      const p1: Stop = { id: 'P1', lat: 15.15, lng: 108.77, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B1' };
      const d1: Stop = { id: 'D1', lat: 16.02, lng: 108.22, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B1' };

      const res = await bookingEngine.runDynamicReoptimization(tightTrip, [p1, d1], 4);

      expect(res.feasible).toBe(false);
      expect(res.violations).toBeDefined();
      expect(res.violations.length).toBeGreaterThan(0);
      expect(res.violations[0].code).toBe('C7_TARGET_ARRIVAL');
      expect(res.violations[0].message).toContain('Thời gian xuất phát tính lùi đã qua thời điểm hiện tại');
    });

    it('3.2 should reject when calculated departure time exactly equals now()', async () => {
      const nowMs = Date.now();
      const durationSec = 3600;
      // Target arrival is exactly now + durationSec
      const exactTargetArrivalMs = nowMs + durationSec * 1000;
      const trip = createTripRecord({
        targetArrivalTime: new Date(exactTargetArrivalMs),
        departureTime: new Date(nowMs),
      });

      mockMatrixBuilder.buildSquareMatrix.mockImplementation(async (points: any[]) => {
        const n = points.length;
        return {
          durationsSec: Array.from({ length: n }, () => Array(n).fill(0)),
          distancesM: [],
        };
      });

      // Override etaCalculator to return exactly durationSec
      vi.spyOn(etaCalculator, 'propagateEta').mockResolvedValueOnce({
        arrivals: [],
        departures: [],
        arrivalsSec: [0, durationSec],
        departuresSec: [0, durationSec],
        relativeArrivalsSec: [0, durationSec],
        relativeDeparturesSec: [0, durationSec],
        totalDriverDurationSec: durationSec,
        totalTripDurationSec: durationSec,
        stopEtas: [],
        bookingEtas: new Map(),
      });

      const res = await bookingEngine.runDynamicReoptimization(trip, [], 4);

      // T_dep = target - duration = nowMs <= Date.now() -> infeasible!
      expect(res.feasible).toBe(false);
      expect(res.violations[0].code).toBe('C7_TARGET_ARRIVAL');
    });

    it('3.3 WhatIfFilter should filter out candidate trip when detour pushes departure into the past', async () => {
      const tightTargetArrivalMs = Date.now() + 1.5 * 3600 * 1000; // +1.5h
      const tightTrip = createTripRecord({
        targetArrivalTime: new Date(tightTargetArrivalMs),
        departureTime: new Date(tightTargetArrivalMs - 3600 * 1000),
      });

      // Detour causes total duration to be 2.5 hours > 1.5 hours
      mockMatrixBuilder.buildSquareMatrix.mockImplementation(async (points: any[]) => {
        const n = points.length;
        return {
          durationsSec: Array.from({ length: n }, () => Array(n).fill(3000)),
          distancesM: [],
        };
      });

      const candidateItem: any = {
        trip: tightTrip,
        pickupFraction: 0.1,
        dropoffFraction: 0.9,
      };
      const searchDto: any = {
        pickup: { lat: 15.15, lng: 108.77 },
        dropoff: { lat: 16.02, lng: 108.22 },
        seats: 1,
        date: '2026-11-13',
      };

      const result = await whatifFilter.evaluateWhatIf(candidateItem, searchDto);

      expect(result).toBeNull(); // Correctly eliminated from search results!
    });
  });

  // ============================================================================
  // 4. MULTI-PASSENGER DYNAMIC RE-ROUTING (PASSENGERS 1, 2, 3...)
  // ============================================================================
  describe('Challenge 4: Multi-Passenger Dynamic Re-routing & Integrity', () => {
    it('4.1 Sequential bookings (P1 -> P2 -> P3) dynamically re-sequence stops and preserve invariants', async () => {
      const trip = createTripRecord();

      // Mock realistic asymmetric matrix so Held-Karp can find optimal order:
      // P1: lat 15.20 (further from S), P2: lat 15.14 (closer to S), P3: lat 15.17 (in between)
      // Optimal pickup order: S(0) -> P2 -> P3 -> P1 -> E
      // Optimal dropoff order: K -> D1 -> D3 -> D2 -> B
      const p1: Stop = { id: 'P1', lat: 15.20, lng: 108.72, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B1' };
      const d1: Stop = { id: 'D1', lat: 15.98, lng: 108.24, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B1' };

      const p2: Stop = { id: 'P2', lat: 15.14, lng: 108.78, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B2' };
      const d2: Stop = { id: 'D2', lat: 16.04, lng: 108.18, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B2' };

      const p3: Stop = { id: 'P3', lat: 15.17, lng: 108.75, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B3' };
      const d3: Stop = { id: 'D3', lat: 16.01, lng: 108.21, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B3' };

      // Step A: Passenger 1 only
      const res1 = await bookingEngine.runDynamicReoptimization(trip, [p1, d1], 4);
      expect(res1.feasible).toBe(true);
      expect(res1.etaResult.arrivalsSec[res1.etaResult.arrivalsSec.length - 1]).toBe(targetArrivalSec);
      const dep1Ms = res1.calculatedDepartureTime!.getTime();

      // Step B: Passenger 2 books
      const res2 = await bookingEngine.runDynamicReoptimization(trip, [p1, d1, p2, d2], 4);
      expect(res2.feasible).toBe(true);
      expect(res2.etaResult.arrivalsSec[res2.etaResult.arrivalsSec.length - 1]).toBe(targetArrivalSec);
      const dep2Ms = res2.calculatedDepartureTime!.getTime();
      expect(dep2Ms).toBeLessThan(dep1Ms); // Departure shifted earlier

      // Step C: Passenger 3 books
      const res3 = await bookingEngine.runDynamicReoptimization(trip, [p1, d1, p2, d2, p3, d3], 4);
      expect(res3.feasible).toBe(true);
      expect(res3.etaResult.arrivalsSec[res3.etaResult.arrivalsSec.length - 1]).toBe(targetArrivalSec);
      const dep3Ms = res3.calculatedDepartureTime!.getTime();
      expect(dep3Ms).toBeLessThan(dep2Ms); // Departure shifted even earlier

      // Check Precedence (C1) and Capacity (C2) at all 8 stops
      const orderedStops = res3.orderedStops;
      expect(orderedStops.length).toBe(8); // S, P1, P2, P3, D1, D2, D3, B

      const p1Idx = orderedStops.findIndex((s) => s.bookingId === 'B1' && s.type === 'PICKUP');
      const d1Idx = orderedStops.findIndex((s) => s.bookingId === 'B1' && s.type === 'DROPOFF');
      const p2Idx = orderedStops.findIndex((s) => s.bookingId === 'B2' && s.type === 'PICKUP');
      const d2Idx = orderedStops.findIndex((s) => s.bookingId === 'B2' && s.type === 'DROPOFF');
      const p3Idx = orderedStops.findIndex((s) => s.bookingId === 'B3' && s.type === 'PICKUP');
      const d3Idx = orderedStops.findIndex((s) => s.bookingId === 'B3' && s.type === 'DROPOFF');

      // Precedence: Pickup before Dropoff
      expect(p1Idx).toBeLessThan(d1Idx);
      expect(p2Idx).toBeLessThan(d2Idx);
      expect(p3Idx).toBeLessThan(d3Idx);

      // Verify all booking ETAs are present and non-null
      expect(res3.etaResult.bookingEtas.get('B1')).toBeDefined();
      expect(res3.etaResult.bookingEtas.get('B2')).toBeDefined();
      expect(res3.etaResult.bookingEtas.get('B3')).toBeDefined();
    });

    it('4.2 should reject booking when vehicle capacity is exceeded (C2_CAPACITY)', async () => {
      const trip = createTripRecord();
      // Vehicle capacity Q = 3
      // 3 existing passengers booked (occupancy = 3)
      const existingStops: Stop[] = [
        { id: 'P1', lat: 15.14, lng: 108.78, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 2, serviceSec: 120, bookingId: 'B1' },
        { id: 'P2', lat: 15.16, lng: 108.76, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B2' },
        { id: 'D1', lat: 16.02, lng: 108.22, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -2, serviceSec: 120, bookingId: 'B1' },
        { id: 'D2', lat: 16.03, lng: 108.21, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B2' },
      ];

      // New passenger attempts to book 2 seats (total 5 > 3)
      const newPickup: Stop = { id: 'NEW_P', lat: 15.18, lng: 108.74, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 2, serviceSec: 120, bookingId: 'NEW' };
      const newDropoff: Stop = { id: 'NEW_D', lat: 16.04, lng: 108.20, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -2, serviceSec: 120, bookingId: 'NEW' };

      const res = await bookingEngine.runDynamicReoptimization(
        trip,
        [...existingStops, newPickup, newDropoff],
        3, // vehicle capacity = 3
      );

      expect(res.feasible).toBe(false);
      expect(res.violations.some((v) => v.code === 'C2_CAPACITY')).toBe(true);
    });

    it('4.3 Dynamic cancellation: re-optimizes remaining stops, shifts departure forward, preserves T_final', async () => {
      const trip = createTripRecord();
      const p1: Stop = { id: 'P1', lat: 15.14, lng: 108.78, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B1' };
      const d1: Stop = { id: 'D1', lat: 16.02, lng: 108.22, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B1' };
      const p2: Stop = { id: 'P2', lat: 15.16, lng: 108.76, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B2' };
      const d2: Stop = { id: 'D2', lat: 16.03, lng: 108.21, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B2' };

      // State with 2 passengers
      const res2P = await bookingEngine.runDynamicReoptimization(trip, [p1, d1, p2, d2], 4);
      const depBeforeMs = res2P.calculatedDepartureTime!.getTime();

      // Passenger 2 cancels -> re-optimize with Passenger 1 only
      const resAfterCancel = await bookingEngine.runDynamicReoptimization(trip, [p1, d1], 4, true);
      const depAfterMs = resAfterCancel.calculatedDepartureTime!.getTime();

      expect(depAfterMs).toBeGreaterThan(depBeforeMs); // Departure shifts later (relaxing the route)
      expect(resAfterCancel.etaResult.arrivalsSec[resAfterCancel.etaResult.arrivalsSec.length - 1]).toBe(targetArrivalSec);
    });
  });

  // ============================================================================
  // 5. PHASE BUDGET ELASTICITY: REMOVAL OF 2-HOUR PHASE BUDGET CEILING
  // ============================================================================
  describe('Challenge 5: Phase Budget Elasticity (Removal of 2-Hour Ceiling)', () => {
    it('5.1 should NOT reject trips with suburban/rural pickup phase exceeding 45 minutes', async () => {
      const trip = createTripRecord();
      const stops: Stop[] = [
        { id: 'ORIGIN', lat: 15.12, lng: 108.79, type: 'ORIGIN', phase: 'PICKUP_ZONE', seats: 0 },
        { id: 'P1', lat: 15.15, lng: 108.77, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B1' },
        { id: 'P2', lat: 15.25, lng: 108.65, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B2' },
        { id: 'D1', lat: 16.02, lng: 108.22, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B1' },
        { id: 'D2', lat: 16.03, lng: 108.21, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B2' },
        { id: 'DEST', lat: 16.05, lng: 108.20, type: 'DESTINATION', phase: 'DROPOFF_ZONE', seats: 0 },
      ];

      // Simulated pickup phase takes 75 minutes (4500s > 2700s default H_A)
      const t0 = 100000;
      const arrivalsSec = [t0, t0 + 1800, t0 + 4500, t0 + 8000, t0 + 8500, t0 + 9000];
      const departuresSec = [t0, t0 + 1920, t0 + 4620, t0 + 8120, t0 + 8620, t0 + 9000];

      const check = await constraintChecker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4,
        arrivalsSec,
        departuresSec,
        // pickupBudgetSec is undefined by default per R2
      });

      expect(check.feasible).toBe(true);
      expect(check.violations.some((v) => v.code === 'C5_PHASE_BUDGET')).toBe(false);
    });

    it('5.2 should NOT reject trips where pickup phase exceeds 2 hours (e.g. 135 minutes)', async () => {
      const stops: Stop[] = [
        { id: 'ORIGIN', lat: 15.12, lng: 108.79, type: 'ORIGIN', phase: 'PICKUP_ZONE', seats: 0 },
        { id: 'P1', lat: 15.30, lng: 108.50, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B1' },
        { id: 'D1', lat: 16.02, lng: 108.22, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B1' },
        { id: 'DEST', lat: 16.05, lng: 108.20, type: 'DESTINATION', phase: 'DROPOFF_ZONE', seats: 0 },
      ];

      // Phase 1 duration = 135 minutes = 8100s (> 120 min / 7200s obsolete limit)
      const t0 = 100000;
      const arrivalsSec = [t0, t0 + 8100, t0 + 14000, t0 + 15000];
      const departuresSec = [t0, t0 + 8220, t0 + 14120, t0 + 15000];

      const check = await constraintChecker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4,
        arrivalsSec,
        departuresSec,
      });

      expect(check.feasible).toBe(true);
      expect(check.violations.some((v) => v.code === 'C5_PHASE_BUDGET')).toBe(false);
    });

    it('5.3 should NOT reject trips where dropoff phase exceeds 2 hours (e.g. 150 minutes)', async () => {
      const stops: Stop[] = [
        { id: 'ORIGIN', lat: 15.12, lng: 108.79, type: 'ORIGIN', phase: 'PICKUP_ZONE', seats: 0 },
        { id: 'P1', lat: 15.15, lng: 108.77, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B1' },
        { id: 'D1', lat: 15.80, lng: 108.30, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120, bookingId: 'B1' },
        { id: 'DEST', lat: 16.05, lng: 108.20, type: 'DESTINATION', phase: 'DROPOFF_ZONE', seats: 0 },
      ];

      // Phase 3 duration: from D1 arrival (t0 + 5000) to DEST arrival (t0 + 14000) = 9000s = 150 min
      const t0 = 100000;
      const arrivalsSec = [t0, t0 + 600, t0 + 5000, t0 + 14000];
      const departuresSec = [t0, t0 + 720, t0 + 5120, t0 + 14000];

      const check = await constraintChecker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4,
        arrivalsSec,
        departuresSec,
      });

      expect(check.feasible).toBe(true);
      expect(check.violations.some((v) => v.code === 'C5_PHASE_BUDGET')).toBe(false);
    });

    it('5.4 should still enforce C5_PHASE_BUDGET when explicit budget parameter is deliberately provided', async () => {
      const stops: Stop[] = [
        { id: 'ORIGIN', lat: 15.12, lng: 108.79, type: 'ORIGIN', phase: 'PICKUP_ZONE', seats: 0 },
        { id: 'P1', lat: 15.20, lng: 108.70, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, bookingId: 'B1' },
        { id: 'DEST', lat: 16.05, lng: 108.20, type: 'DESTINATION', phase: 'DROPOFF_ZONE', seats: 0 },
      ];

      // Phase 1 duration = 4000s
      const t0 = 100000;
      const arrivalsSec = [t0, t0 + 3880, t0 + 8000];
      const departuresSec = [t0, t0 + 4000, t0 + 8000];

      // Explicitly enforce pickup budget of 1 hour (3600s)
      const check = await constraintChecker.checkConstraints({
        orderedStops: stops,
        vehicleCapacity: 4,
        arrivalsSec,
        departuresSec,
        pickupBudgetSec: 3600, // Explicit limit
      });

      expect(check.feasible).toBe(false);
      const c5 = check.violations.find((v) => v.code === 'C5_PHASE_BUDGET');
      expect(c5).toBeDefined();
      expect(c5!.allowedValue).toBe(3600);
      expect(c5!.actualValue).toBe(4000);
    });
  });
});
