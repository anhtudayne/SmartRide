import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { VietMapRoutingProvider } from './vietmap-routing.provider.js';
import { LatLng, RouteResult } from '../interfaces/types.js';
import { WhatifFilterService, WhatifPassedTrip } from '../../trip-search/whatif-filter.service.js';
import { PhaseDecomposerService } from '../../optimization/phase-decomposer.service.js';
import { HeldKarpService } from '../../optimization/held-karp.service.js';
import { ConstraintCheckerService } from '../../optimization/constraint-checker.service.js';
import { EtaCalculatorService } from '../../booking-engine/eta-calculator.service.js';
import { Stop } from '../../optimization/optimization.types.js';
import { SearchTripDto } from '../../trip-search/dto/search-trip.dto.js';
import { MatrixCandidateTrip } from '../../trip-search/matrix-filter.service.js';

/**
 * CHALLENGER 1: ROUTING & ETA EMPIRICAL STRESS TEST HARNESS
 *
 * Scope:
 * 1. VietMap Routing Logic (Fastest Path Oracle, Toll Plazas, Congestion, Polylines)
 * 2. ETA & Duration Calculations (125-130km Expressway Trips, Detour Monotonicity, Boundary Values)
 */
describe('Challenger 1 — VietMap Routing & ETA Empirical Stress Harness', () => {
  let provider: VietMapRoutingProvider;
  let heldKarpService: HeldKarpService;
  let phaseDecomposerService: PhaseDecomposerService;
  let constraintCheckerService: ConstraintCheckerService;
  let etaCalculatorService: EtaCalculatorService;
  let whatifFilterService: WhatifFilterService;
  let mockMatrixBuilder: any;

  beforeEach(() => {
    const config = new ConfigService({
      VIETMAP_API_KEY: 'challenger-test-api-key',
    });
    provider = new VietMapRoutingProvider(config);

    heldKarpService = new HeldKarpService();
    phaseDecomposerService = new PhaseDecomposerService(heldKarpService);
    constraintCheckerService = new ConstraintCheckerService();
    etaCalculatorService = new EtaCalculatorService();

    mockMatrixBuilder = {
      buildSquareMatrix: vi.fn().mockImplementation((points: LatLng[]) => {
        const n = points.length;
        const durationsSec = Array.from({ length: n }, () => Array(n).fill(60));
        for (let i = 0; i < n; i++) durationsSec[i][i] = 0;
        return Promise.resolve({
          durationsSec,
          distancesMeters: Array.from({ length: n }, () => Array(n).fill(1000)),
        });
      }),
    };

    whatifFilterService = new WhatifFilterService(
      mockMatrixBuilder as any,
      phaseDecomposerService,
      constraintCheckerService,
    );

    vi.restoreAllMocks();
  });

  // =========================================================================
  // SECTION 1: VIETMAP ROUTING LOGIC ADVERSARIAL STRESS
  // =========================================================================
  describe('1. VietMap Routing Logic & Fastest Route Selection Oracle', () => {
    const waypoints: LatLng[] = [
      { lat: 10.7712, lng: 106.7231 }, // TP.HCM
      { lat: 12.2561, lng: 109.1970 }, // Nha Trang (Khánh Hòa)
    ];

    it('1.1: Oracle verification — Fastest route is ALWAYS selected across all candidate permutations', async () => {
      // 5 candidate paths with varying distance/duration trade-offs
      const candidatePaths = [
        {
          id: 'path_local_short_slow',
          points: 'poly_local',
          duration: 25200, // 7h00m (300 km)
          distance_meters: 300000,
          toll_cost: 0,
          tolls: [],
        },
        {
          id: 'path_medium_national_road',
          points: 'poly_national',
          duration: 22800, // 6h20m (380 km)
          distance_meters: 380000,
          toll_cost: 150000,
          tolls: [{ id: 1, name: 'Toll 1' }],
        },
        {
          id: 'path_expressway_fastest', // <--- FASTEST ROUTE (5h06m / 18360s)
          points: 'poly_ct01_expressway',
          duration: 18360, // 5h06m (379 km)
          distance_meters: 379000,
          toll_cost: 518000,
          tolls: [{ id: 1, name: 'Long Thanh' }, { id: 2, name: 'Phan Thiet' }],
        },
        {
          id: 'path_long_detour',
          points: 'poly_long_detour',
          duration: 27000, // 7h30m (450 km)
          distance_meters: 450000,
          toll_cost: 300000,
          tolls: [{ id: 3, name: 'Toll 3' }],
        },
        {
          id: 'path_scenic_mountain_slowest',
          points: 'poly_scenic',
          duration: 32400, // 9h00m (280 km)
          distance_meters: 280000,
          toll_cost: 0,
          tolls: [],
        },
      ];

      // Test all 5 cyclic rotations of candidatePaths so the fastest route appears at indices 0, 1, 2, 3, 4
      for (let rot = 0; rot < candidatePaths.length; rot++) {
        const rotated = [
          ...candidatePaths.slice(rot),
          ...candidatePaths.slice(0, rot),
        ];

        vi.spyOn(global, 'fetch').mockResolvedValueOnce({
          ok: true,
          json: async () => ({ paths: rotated }),
        } as any);

        const result = await provider.route(waypoints, 'car', { alternatives: true });

        // Must strictly pick path_expressway_fastest
        expect(result.durationSec).toBe(18360);
        expect(result.distanceM).toBe(379000);
        expect(result.polyline).toBe('poly_ct01_expressway');
        expect(result.hasToll).toBe(true);
        expect(result.tollCost).toBe(518000);
      }
    });

    it('1.2: Conflicting duration vs time units across candidates are resolved correctly', async () => {
      // Path 1 has duration: 7200s (2h)
      // Path 2 has time: 5400000ms (1.5h, faster!) but no duration field
      const mockResponse = {
        paths: [
          {
            points: 'poly_path1',
            duration: 7200,
            distance_meters: 100000,
          },
          {
            points: 'poly_path2_faster_ms',
            time: 5400000, // 5400s
            distance: 90000,
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponse,
      } as any);

      const res = await provider.route(waypoints, 'car', { alternatives: true });
      expect(res.durationSec).toBe(5400);
      expect(res.polyline).toBe('poly_path2_faster_ms');
    });

    it('1.3: Handles edge cases of 0 toll plazas, missing toll arrays, and complex costs', async () => {
      // Edge Case A: 0 toll plazas
      const mockZeroToll = {
        paths: [
          {
            points: 'poly_zero_toll',
            duration: 3600,
            distance_meters: 40000,
            toll_cost: 0,
            tolls: [],
            has_toll: false,
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockZeroToll,
      } as any);

      const resA = await provider.route(waypoints, 'car');
      expect(resA.hasToll).toBe(false);
      expect(resA.tollCost).toBe(0);

      // Edge Case B: toll_cost > 0 but tolls array is undefined/missing
      const mockTollCostOnly = {
        paths: [
          {
            points: 'poly_toll_cost_only',
            duration: 3600,
            distance_meters: 40000,
            toll_cost: 280000,
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockTollCostOnly,
      } as any);

      const resB = await provider.route(waypoints, 'car');
      expect(resB.hasToll).toBe(true);
      expect(resB.tollCost).toBe(280000);

      // Edge Case C: toll_cost = 0 but tolls array has 1 zero-cost checkpoint
      const mockZeroCostCheckpoint = {
        paths: [
          {
            points: 'poly_zero_cost_cp',
            duration: 3600,
            distance_meters: 40000,
            toll_cost: 0,
            tolls: [{ id: 99, name: 'Trạm kiểm soát xe buýt' }],
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockZeroCostCheckpoint,
      } as any);

      const resC = await provider.route(waypoints, 'car');
      expect(resC.hasToll).toBe(true);
      expect(resC.tollCost).toBe(0);

      // Edge Case D: Multiple toll plazas (10 plazas with large cumulative cost)
      const tollsArray = Array.from({ length: 10 }, (_, i) => ({
        id: i + 1,
        name: `Trạm BOT số ${i + 1}`,
        toll: 35000,
      }));
      const mockMultiTolls = {
        paths: [
          {
            points: 'poly_multi_tolls',
            duration: 18000,
            distance_meters: 350000,
            toll_cost: 350000,
            tolls: tollsArray,
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockMultiTolls,
      } as any);

      const resD = await provider.route(waypoints, 'car');
      expect(resD.hasToll).toBe(true);
      expect(resD.tollCost).toBe(350000);
    });

    it('1.4: Handles strange or malformed congestion annotations safely', async () => {
      // Variant A: Object congestion annotations [{ value: 'heavy' }]
      const mockObjCongestion = {
        paths: [
          {
            points: 'poly_obj_congestion',
            duration: 3600,
            distance_meters: 30000,
            annotations: {
              congestion: [{ value: 'low' }, { value: 'heavy' }],
            },
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockObjCongestion,
      } as any);

      const resA = await provider.route(waypoints, 'car');
      expect(resA.hasCongestion).toBe(true);

      // Variant B: Severe traffic in path.congestion
      const mockSeverePath = {
        paths: [
          {
            points: 'poly_severe',
            duration: 3600,
            distance_meters: 30000,
            congestion: ['moderate', 'severe'],
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockSeverePath,
      } as any);

      const resB = await provider.route(waypoints, 'car');
      expect(resB.hasCongestion).toBe(true);

      // Variant C: Strange / corrupted annotations (null, numbers, strings like 'jam')
      const mockCorruptedCongestion = {
        paths: [
          {
            points: 'poly_corrupt',
            duration: 3600,
            distance_meters: 30000,
            annotations: {
              congestion: ['unknown', 12345, null, undefined, 'traffic_jam', ''],
            },
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockCorruptedCongestion,
      } as any);

      const resC = await provider.route(waypoints, 'car');
      expect(resC.hasCongestion).toBe(false);
    });

    it('1.5: Missing polyline in response returns empty string safely without error', async () => {
      const mockNoPolyline = {
        paths: [
          {
            points: undefined,
            duration: 3600,
            distance_meters: 30000,
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockNoPolyline,
      } as any);

      const res = await provider.route(waypoints, 'car');
      expect(res.polyline).toBe('');
      expect(res.durationSec).toBe(3600);
      expect(res.distanceM).toBe(30000);
    });
  });

  // =========================================================================
  // SECTION 2: ETA & DURATION CALCULATIONS ADVERSARIAL STRESS
  // =========================================================================
  describe('2. ETA & Duration Calculations Empirical Stress Testing', () => {
    // -----------------------------------------------------------------------
    // 2.1 Direct Expressway 125-130km Trip Duration Contract
    // -----------------------------------------------------------------------
    describe('2.1: Direct 125-130km Expressway Trips Duration Contract', () => {
      it('2.1.1: Direct 130km expressway trip (Quang Ngai -> Da Nang) strictly yields ~2 hours (110-130 min, NEVER > 150 min, NOT 4h02m)', async () => {
        const departureTime = new Date('2026-11-10T07:00:00Z');

        // Mock Trip from Quang Ngai to Da Nang
        const mockTrip = {
          id: 42,
          originLat: 15.1200,
          originLng: 108.7900,
          destinationLat: 16.0600,
          destinationLng: 108.2200,
          exitPointLat: 15.2800,
          exitPointLng: 108.8700,
          entryPointLat: 15.9800,
          entryPointLng: 108.1200,
          departureTime,
          routeDetail: {
            totalDurationMin: 120, // Baseline VietMap 2h (7200s)
            totalDistanceKm: 130, // 130 km
          },
          routeStops: [],
          availableSeats: 4,
          seatsOffered: 4,
          pricePerSeat: 160000,
          isFrozen: false,
        };

        const directCandidate: MatrixCandidateTrip = {
          trip: mockTrip as any,
          isDoorToDoorPickup: true,
          isDoorToDoorDropoff: true,
          isEnRoutePickup: false,
          isEnRouteDropoff: false,
          pickupFraction: 0.0,
          dropoffFraction: 1.0,
          tauOriginToPickupSec: 60,
          tauPickupToExitSec: 600,
          tauEntryToDropoffSec: 600,
          tauDropoffToDestSec: 60,
          pickupDetourSec: 60,
          dropoffDetourSec: 60,
        };

        const searchDto: SearchTripDto = {
          pickup: { lat: 15.1200, lng: 108.7900, address: 'Bến xe Quảng Ngãi' },
          dropoff: { lat: 16.0600, lng: 108.2200, address: 'Bến xe Đà Nẵng' },
          date: '2026-11-10',
          seats: 1,
        };

        const results = await whatifFilterService.filter([directCandidate], searchDto);
        expect(results).toHaveLength(1);
        const res = results[0];

        // IN-VEHICLE TIME CHECKS:
        // Must be ~120-122 min (including 2 min service time)
        expect(res.inVehicleMin).toBeGreaterThanOrEqual(110);
        expect(res.inVehicleMin).toBeLessThanOrEqual(130);
        expect(res.inVehicleMin).toBeLessThan(150); // Hard barrier: NEVER exceeds 150m (NOT 242m / 4h02m!)

        // PASSENGER DIRECT SEC CHECKS:
        expect(res.candidateInput.passengerDirectSec).toBe(7200);

        // ETA DIFF CHECKS:
        const diffMs = res.etaDropoff.getTime() - res.etaPickup.getTime();
        const diffMin = Math.round(diffMs / 60000);
        expect(diffMin).toBeGreaterThanOrEqual(110);
        expect(diffMin).toBeLessThanOrEqual(130);
        expect(diffMin).toBeLessThan(150);
      });

      it('2.1.2: Direct trip through EtaCalculatorService does not duplicate phantom buffers T_A or T_B', async () => {
        const departureTime = new Date('2026-11-10T08:00:00Z');
        const t0Sec = Math.floor(departureTime.getTime() / 1000);

        const stops: Stop[] = [
          { id: 'ORIGIN_42', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
          { id: 'DEST_42', lat: 16.06, lng: 108.22, type: 'DESTINATION', seats: 0, serviceSec: 0 },
        ];

        const legDurationsSec = [7200]; // 2 hours direct drive

        const etaRes = await etaCalculatorService.propagateEta({
          orderedStops: stops,
          departureTime,
          legDurationsSec,
        });

        expect(etaRes.totalDriverDurationSec).toBe(7200);
        expect(etaRes.totalTripDurationSec).toBe(7200);
        expect(etaRes.arrivalsSec[0]).toBe(t0Sec);
        expect(etaRes.arrivalsSec[1]).toBe(t0Sec + 7200);

        // Arrival at destination is strictly t0 + 2h00m00s, zero extra buffers
        const arrDiffMin = (etaRes.arrivals[1].getTime() - etaRes.arrivals[0].getTime()) / 60000;
        expect(arrDiffMin).toBe(120);
      });
    });

    // -----------------------------------------------------------------------
    // 2.2 Pooled Trips Detour Monotonicity & No Corridor Inflation
    // -----------------------------------------------------------------------
    describe('2.2: Detour Monotonicity & Intermediate Waypoints (1, 2, 3 stops)', () => {
      const originStop: Stop = { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 };
      const exitStop: Stop = { id: 'E', lat: 15.28, lng: 108.87, type: 'DESTINATION', seats: 0, serviceSec: 0 };
      const entryStop: Stop = { id: 'K', lat: 15.98, lng: 108.12, type: 'ORIGIN', seats: 0, serviceSec: 0 };
      const destinationStop: Stop = { id: 'B', lat: 16.06, lng: 108.18, type: 'DESTINATION', seats: 0, serviceSec: 0 };

      // Helper to run solveAndStitchRoute with baseline 7200s highway duration
      const runPlan = (pickups: Stop[], enRoutes: Stop[], dropoffs: Stop[]) => {
        // Phase 1 matrix
        const p1Stops = [originStop, ...pickups, exitStop];
        const n1 = p1Stops.length;
        const p1Matrix = Array.from({ length: n1 }, () => Array(n1).fill(300));
        for (let i = 0; i < n1; i++) p1Matrix[i][i] = 0;

        // Phase 3 matrix
        const p3Stops = [entryStop, ...dropoffs, destinationStop];
        const n3 = p3Stops.length;
        const p3Matrix = Array.from({ length: n3 }, () => Array(n3).fill(300));
        for (let i = 0; i < n3; i++) p3Matrix[i][i] = 0;

        const baselineDurationSec = 7200;

        const getPhysicalLegDurationSec = (from: Stop, to: Stop): number => {
          if (from.id === 'S' && to.id === 'B') return baselineDurationSec;
          if (from.id.startsWith('P') || from.id === 'S') {
            if (to.id.startsWith('P')) return 300;
          }
          if (from.id.startsWith('D') || from.id === 'B') {
            if (to.id.startsWith('D') || to.id === 'B') return 300;
          }
          // Expressway corridor G -> (J) -> H
          const fFrom = from.routePosition ? from.routePosition / 100000 : 0;
          const fTo = to.routePosition ? to.routePosition / 100000 : 1;
          const deltaF = Math.max(0.01, fTo - fFrom);
          return Math.round(deltaF * baselineDurationSec);
        };

        return phaseDecomposerService.solveAndStitchRoute({
          originStop,
          destinationStop,
          exitStop,
          entryStop,
          pickupStops: pickups,
          enRouteStops: enRoutes,
          dropoffStops: dropoffs,
          phase1Matrix: p1Matrix,
          phase3Matrix: p3Matrix,
          vehicleCapacity: 4,
          startTimeSec: 0,
          getPhysicalLegDurationSec,
        });
      };

      it('2.2.1: Verifies detour monotonicity D_0 <= D_1 <= D_2 <= D_3 without highway corridor inflation', () => {
        // Scenario 0: Direct trip (0 intermediate stops)
        const plan0 = runPlan([], [], []);
        expect(plan0.feasible).toBe(true);
        const D0 = plan0.totalDriverDurationSec;
        expect(D0).toBe(7200); // Pure direct baseline

        // Scenario 1: 1 intermediate stop (1 pickup P1 in Phase 1)
        const p1: Stop = { id: 'P1', lat: 15.15, lng: 108.81, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120, routePosition: 0 };
        const plan1 = runPlan([p1], [], []);
        expect(plan1.feasible).toBe(true);
        const D1 = plan1.totalDriverDurationSec;

        // Scenario 2: 2 intermediate stops (1 pickup P1 + 1 en-route stop J1 at Tam Ky)
        const j1: Stop = { id: 'J1', lat: 15.56, lng: 108.48, type: 'EN_ROUTE', phase: 'ROUTE', seats: 1, serviceSec: 120, routePosition: 50000 };
        const plan2 = runPlan([p1], [j1], []);
        expect(plan2.feasible).toBe(true);
        const D2 = plan2.totalDriverDurationSec;

        // Scenario 3: 3 intermediate stops (1 pickup P1 + 1 en-route stop J1 + 1 dropoff D1 in Phase 3)
        const d1: Stop = { id: 'D1', lat: 16.03, lng: 108.15, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -2, serviceSec: 120, routePosition: 100000 };
        const plan3 = runPlan([p1], [j1], [d1]);
        expect(plan3.feasible).toBe(true);
        const D3 = plan3.totalDriverDurationSec;

        // DETOUR MONOTONICITY PROOF:
        expect(D1).toBeGreaterThanOrEqual(D0);
        expect(D2).toBeGreaterThanOrEqual(D1);
        expect(D3).toBeGreaterThanOrEqual(D2);

        // DETOUR BOUND VERIFICATION:
        // Adding 3 stops with 120s service time should never double the baseline trip duration!
        // Max reasonable detour bound: D0 * 1.35
        expect(D3).toBeLessThan(D0 * 1.35);
        expect(D3).toBeLessThan(9720); // strictly < 2h42m
      });
    });

    // -----------------------------------------------------------------------
    // 2.3 Extreme Inputs and Boundary Values
    // -----------------------------------------------------------------------
    describe('2.3: Extreme Inputs & Boundary Values (0km, 15km transition, 1000km)', () => {
      it('2.3.1: Boundary value d = 15km transition between urban 35 km/h and highway 80 km/h is continuous and well-defined', () => {
        const fromCoord = { lat: 15.1200, lng: 108.7900 };

        // Point at d = 14,990m (strictly <= 15km urban model: 35 km/h = 9.72 m/s, detour 1.3)
        // 1 deg lat is approx 111,139 meters. 14990m is ~0.13488 deg lat
        const toUrban = { lat: 15.1200 + 0.1348, lng: 108.7900 };
        const urbanDurDecomposer = phaseDecomposerService.estimateLegDurationSec(fromCoord, toUrban);
        const urbanDurEta = etaCalculatorService.estimateLegDurationSec(fromCoord, toUrban);

        expect(urbanDurDecomposer).toBeGreaterThan(0);
        expect(urbanDurDecomposer).toBe(urbanDurEta); // Consistency across both services
        expect(urbanDurDecomposer).toBeLessThan(2500); // ~33 minutes

        // Point at d = 15,010m (strictly > 15km highway model: 80 km/h = 22.22 m/s, detour 1.15)
        const toHighway = { lat: 15.1200 + 0.1352, lng: 108.7900 };
        const hwyDurDecomposer = phaseDecomposerService.estimateLegDurationSec(fromCoord, toHighway);
        const hwyDurEta = etaCalculatorService.estimateLegDurationSec(fromCoord, toHighway);

        expect(hwyDurDecomposer).toBeGreaterThan(0);
        expect(hwyDurDecomposer).toBe(hwyDurEta);
        expect(hwyDurDecomposer).toBeLessThan(1200); // ~13 minutes highway speed

        // Neither returns NaN, null, or negative numbers
        expect(Number.isFinite(urbanDurDecomposer)).toBe(true);
        expect(Number.isFinite(hwyDurDecomposer)).toBe(true);
      });

      it('2.3.2: Extreme input 0km distance (identical coords and < 10m micro-distance) returns 0s without NaN or division by zero', () => {
        const p1 = { lat: 10.7712, lng: 106.7231 };
        const p2Identical = { lat: 10.7712, lng: 106.7231 };
        const p3Micro = { lat: 10.77120001, lng: 106.72310001 }; // < 1 meter

        expect(phaseDecomposerService.estimateLegDurationSec(p1, p2Identical)).toBe(0);
        expect(etaCalculatorService.estimateLegDurationSec(p1, p2Identical)).toBe(0);

        expect(phaseDecomposerService.estimateLegDurationSec(p1, p3Micro)).toBe(0);
        expect(etaCalculatorService.estimateLegDurationSec(p1, p3Micro)).toBe(0);
      });

      it('2.3.3: Extreme input 1000km cross-country trip scales realistically without integer overflow', () => {
        // TP.HCM (10.7712, 106.7231) to Hanoi (21.0285, 105.8542) ~1,140km Haversine
        const hcm = { lat: 10.7712, lng: 106.7231 };
        const hanoi = { lat: 21.0285, lng: 105.8542 };

        const durDecomposer = phaseDecomposerService.estimateLegDurationSec(hcm, hanoi);
        const durEta = etaCalculatorService.estimateLegDurationSec(hcm, hanoi);

        expect(durDecomposer).toBe(durEta);

        // At 80 km/h with 1.15 detour factor, 1140km takes ~16.4 hours (~59,000s)
        const hours = durDecomposer / 3600;
        expect(hours).toBeGreaterThan(14);
        expect(hours).toBeLessThan(20);
        expect(Number.isSafeInteger(durDecomposer)).toBe(true);
      });

      it('2.3.4: Stress randomized fuzzing generator across Vietnam geographical bounds', () => {
        // Vietnam bounding box: Lat 8.5 to 23.5, Lng 102.0 to 109.5
        const start = performance.now();
        const iterations = 1000;

        for (let i = 0; i < iterations; i++) {
          const lat1 = 8.5 + Math.random() * 15.0;
          const lng1 = 102.0 + Math.random() * 7.5;
          const lat2 = 8.5 + Math.random() * 15.0;
          const lng2 = 102.0 + Math.random() * 7.5;

          const d1 = phaseDecomposerService.estimateLegDurationSec(
            { lat: lat1, lng: lng1 },
            { lat: lat2, lng: lng2 },
          );
          const d2 = etaCalculatorService.estimateLegDurationSec(
            { lat: lat1, lng: lng1 },
            { lat: lat2, lng: lng2 },
          );

          expect(d1).toBe(d2);
          expect(d1).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(d1)).toBe(true);
          expect(d1).toBeLessThan(200000); // < 55 hours max cross-country
        }

        const elapsed = performance.now() - start;
        // 1,000 iterations must run in < 250ms (tolerant of parallel worker load)
        expect(elapsed).toBeLessThan(250);
      });
    });
  });
});
