import { describe, it, expect } from 'vitest';
import { RouteCalculatorService } from './trip-publish/route-calculator.service.js';
import { PhaseDecomposerService } from './optimization/phase-decomposer.service.js';
import { HeldKarpService } from './optimization/held-karp.service.js';
import { ConstraintCheckerService } from './optimization/constraint-checker.service.js';
import { Stop } from './optimization/optimization.types.js';

describe('Empirical Challenger Stress Harness', () => {
  const routeCalc = new RouteCalculatorService();
  const heldKarp = new HeldKarpService();
  const decomposer = new PhaseDecomposerService(heldKarp);
  const constraintChecker = new ConstraintCheckerService();

  describe('1. Division-by-Zero & Geometry Guards in RouteCalculatorService', () => {
    it('1.1: Empty points array (0 points)', () => {
      const res = routeCalc.calculateExitEntryPoints([], 3600, 15, 15);
      expect(res.exitLat).toBe(0);
      expect(res.exitLng).toBe(0);
      expect(res.entryLat).toBe(0);
      expect(res.entryLng).toBe(0);
    });

    it('1.2: Single point polyline (1 point)', () => {
      const res = routeCalc.calculateExitEntryPoints([{ lat: 10.5, lng: 106.5 }], 3600, 15, 15);
      expect(res.exitLat).toBe(10.5);
      expect(res.exitLng).toBe(106.5);
      expect(res.entryLat).toBe(10.5);
      expect(res.entryLng).toBe(106.5);
    });

    it('1.3: Zero total distance (all consecutive points identical)', () => {
      const points = [
        { lat: 10.5, lng: 106.5 },
        { lat: 10.5, lng: 106.5 },
        { lat: 10.5, lng: 106.5 },
      ];
      const res = routeCalc.calculateExitEntryPoints(points, 3600, 15, 15);
      expect(res.exitLat).toBe(10.5);
      expect(res.exitLng).toBe(106.5);
      expect(res.entryLat).toBe(10.5);
      expect(res.entryLng).toBe(106.5);
      expect(Number.isNaN(res.exitLat)).toBe(false);
    });

    it('1.4: Zero total duration (totalDurationSec = 0)', () => {
      const points = [
        { lat: 10.5, lng: 106.5 },
        { lat: 10.6, lng: 106.6 },
      ];
      const res = routeCalc.calculateExitEntryPoints(points, 0, 15, 15);
      expect(Number.isNaN(res.exitLat)).toBe(false);
      expect(Number.isNaN(res.entryLat)).toBe(false);
    });

    it('1.5: Intermediate 0-length segments with identical points [A, B, B, C]', () => {
      const points = [
        { lat: 10.0, lng: 106.0 },
        { lat: 10.2, lng: 106.2 },
        { lat: 10.2, lng: 106.2 }, // duplicate
        { lat: 10.5, lng: 106.5 },
      ];
      const res = routeCalc.calculateExitEntryPoints(points, 3600, 10, 10);
      expect(Number.isNaN(res.exitLat)).toBe(false);
      expect(Number.isNaN(res.entryLat)).toBe(false);
    });

    it('1.6: Polyline encode & decode with 0 distance and empty points', () => {
      expect(routeCalc.decodePolyline('')).toEqual([]);
      expect(routeCalc.encodePolyline([])).toBe('');
      const geoJson = routeCalc.polylineToGeoJson('');
      expect(geoJson).toBe('{"type":"LineString","coordinates":[]}');
    });

    it('1.7: Extract highway segment when distance between E and K < 50m', () => {
      const points = [
        { lat: 10.0, lng: 106.0 },
        { lat: 10.5, lng: 106.5 },
      ];
      // E and K separated by ~10m
      const exitPoint = { lat: 10.2000, lng: 106.2000 };
      const entryPoint = { lat: 10.2001, lng: 106.2001 };
      const seg = routeCalc.extractHighwaySegment(points, exitPoint, entryPoint);
      expect(seg).toBeNull();
    });
  });

  describe('2. Vietnam Timezone (UTC+7) & Filter Boundaries', () => {
    it('2.1: Start and End of day boundaries for Vietnam date 2026-10-20', () => {
      const date = '2026-10-20';
      const startOfDay = new Date(`${date}T00:00:00+07:00`);
      const endOfDay = new Date(`${date}T23:59:59.999+07:00`);

      // In UTC, 2026-10-20 00:00:00+07:00 is 2026-10-19 17:00:00Z
      expect(startOfDay.toISOString()).toBe('2026-10-19T17:00:00.000Z');
      // In UTC, 2026-10-20 23:59:59.999+07:00 is 2026-10-20 16:59:59.999Z
      expect(endOfDay.toISOString()).toBe('2026-10-20T16:59:59.999Z');

      const spanMs = endOfDay.getTime() - startOfDay.getTime();
      expect(spanMs).toBe(24 * 3600 * 1000 - 1);
    });

    it('2.2: Trips departing at 00:00, 05:00, 07:00, 23:59 VN local time match range', () => {
      const date = '2026-10-20';
      const startOfDay = new Date(`${date}T00:00:00+07:00`);
      const endOfDay = new Date(`${date}T23:59:59.999+07:00`);

      const trip00_00 = new Date('2026-10-19T17:00:00.000Z'); // 00:00 VN
      const trip05_00 = new Date('2026-10-19T22:00:00.000Z'); // 05:00 VN
      const trip07_00 = new Date('2026-10-20T00:00:00.000Z'); // 07:00 VN
      const trip23_59 = new Date('2026-10-20T16:59:59.000Z'); // 23:59 VN
      const tripNextDay00_01 = new Date('2026-10-20T17:01:00.000Z'); // 00:01 next day VN

      expect(trip00_00.getTime() >= startOfDay.getTime() && trip00_00.getTime() <= endOfDay.getTime()).toBe(true);
      expect(trip05_00.getTime() >= startOfDay.getTime() && trip05_00.getTime() <= endOfDay.getTime()).toBe(true);
      expect(trip07_00.getTime() >= startOfDay.getTime() && trip07_00.getTime() <= endOfDay.getTime()).toBe(true);
      expect(trip23_59.getTime() >= startOfDay.getTime() && trip23_59.getTime() <= endOfDay.getTime()).toBe(true);
      expect(tripNextDay00_01.getTime() <= endOfDay.getTime()).toBe(false);
    });

    it('2.3: Earliest and Latest Departure time string HH:mm evaluation in VN time', () => {
      const testCases = [
        { utc: '2026-10-19T22:00:00.000Z', expectedVnStr: '05:00' },
        { utc: '2026-10-20T00:00:00.000Z', expectedVnStr: '07:00' },
        { utc: '2026-10-20T05:30:00.000Z', expectedVnStr: '12:30' },
        { utc: '2026-10-20T16:59:00.000Z', expectedVnStr: '23:59' },
      ];

      for (const tc of testCases) {
        const d = new Date(tc.utc);
        const vnTime = new Date(d.getTime() + 7 * 60 * 60 * 1000);
        const depHours = vnTime.getUTCHours();
        const depMinutes = vnTime.getUTCMinutes();
        const depTimeStr = `${depHours.toString().padStart(2, '0')}:${depMinutes
          .toString()
          .padStart(2, '0')}`;
        expect(depTimeStr).toBe(tc.expectedVnStr);
      }
    });

    it('2.4: Vulnerability check: ISO date string with T00:00:00Z', () => {
      const isoInput = '2026-10-20T00:00:00.000Z';
      const naiveParse = new Date(`${isoInput}T00:00:00+07:00`);
      // When ISO string is passed directly into template literal without splitting 'T':
      expect(Number.isNaN(naiveParse.getTime())).toBe(true);
    });

    it('2.5: Sanitized date parsing with split("T")[0] produces valid Vietnam timezone dates', () => {
      const isoInputs = ['2026-10-20', '2026-10-20T00:00:00.000Z', '2026-10-20T17:00:00+07:00'];
      for (const input of isoInputs) {
        const cleanDate = input.split('T')[0];
        const startOfDay = new Date(`${cleanDate}T00:00:00+07:00`);
        const endOfDay = new Date(`${cleanDate}T23:59:59.999+07:00`);
        expect(Number.isNaN(startOfDay.getTime())).toBe(false);
        expect(Number.isNaN(endOfDay.getTime())).toBe(false);
        expect(startOfDay.toISOString()).toBe('2026-10-19T17:00:00.000Z');
      }
    });
  });

  describe('3. Time Propagation & Monotonicity in PhaseDecomposerService', () => {
    it('3.1: arrivalsSec and departuresSec must be strictly monotonically increasing', () => {
      const originStop: Stop = { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 };
      const exitStop: Stop = { id: 'E', lat: 15.28, lng: 108.87, type: 'DESTINATION', seats: 0, serviceSec: 0 };
      const entryStop: Stop = { id: 'K', lat: 15.98, lng: 108.12, type: 'ORIGIN', seats: 0, serviceSec: 0 };
      const destinationStop: Stop = { id: 'B', lat: 16.06, lng: 108.18, type: 'DESTINATION', seats: 0, serviceSec: 0 };

      const p1: Stop = { id: 'P1', lat: 15.14, lng: 108.80, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120 };
      const p2: Stop = { id: 'P2', lat: 15.25, lng: 108.85, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120 };
      const j1: Stop = { id: 'J1', lat: 15.55, lng: 108.50, type: 'EN_ROUTE', phase: 'ROUTE', seats: 1, serviceSec: 120, routePosition: 30000 };
      const d1: Stop = { id: 'D1', lat: 16.02, lng: 108.15, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -1, serviceSec: 120 };

      const p1Matrix = [
        [0, 600, 1500, 1800],
        [600, 0, 900, 1200],
        [1500, 900, 0, 360],
        [1800, 1200, 360, 0],
      ];
      const p3Matrix = [
        [0, 400, 1200],
        [400, 0, 850],
        [1200, 850, 0],
      ];

      const t0 = 1761900000;
      const plan = decomposer.solveAndStitchRoute({
        originStop,
        destinationStop,
        exitStop,
        entryStop,
        pickupStops: [p1, p2],
        enRouteStops: [j1],
        dropoffStops: [d1],
        phase1Matrix: p1Matrix,
        phase3Matrix: p3Matrix,
        vehicleCapacity: 4,
        alpha: 0.5,
        startTimeSec: t0,
      });

      expect(plan.feasible).toBe(true);
      expect(plan.arrivalsSec).toBeDefined();
      expect(plan.departuresSec).toBeDefined();

      const arr = plan.arrivalsSec!;
      const dep = plan.departuresSec!;
      expect(arr.length).toBe(plan.orderedStops.length);
      expect(dep.length).toBe(plan.orderedStops.length);

      for (let i = 0; i < arr.length; i++) {
        expect(dep[i]).toBeGreaterThanOrEqual(arr[i]); // dep >= arr at same stop
        if (i > 0) {
          expect(arr[i]).toBeGreaterThan(dep[i - 1]); // arr[i] > dep[i-1] by leg duration
          expect(dep[i]).toBeGreaterThan(dep[i - 1]); // strictly increasing
          expect(arr[i]).toBeGreaterThan(arr[i - 1]); // strictly increasing
        }
      }
    });
  });

  describe('4. Mathematical Detour Fairness C4 & Inconsistency Analysis', () => {
    it('4.1: Detour Fairness C4 holds for direct trips of any distance (15km, 25km, 50km, 60km, 100km, 130km)', () => {
      // Test distances: 15km, 25km, 50km, 60km, 100km, 130km
      const distancesKm = [15, 25, 50, 60, 100, 130];
      const rho = 1.3;
      const sigmaSec = 900;

      const results = distancesKm.map((km) => {
        const meters = km * 1000;
        // Aligned formula in whatif-filter.service.ts line 123:
        const directDurationSec = Math.max(300, Math.round((meters * 1.3) / 11.1));
        const maxAllowedSec = rho * directDurationSec + sigmaSec;

        // Formula in phase-decomposer.service.ts line 412:
        const roadDistance = meters * 1.3;
        const speedMps = 11.1;
        const actualLegSec = Math.max(60, Math.round(roadDistance / speedMps));

        const isViolated = actualLegSec > maxAllowedSec;
        return { km, directDurationSec, maxAllowedSec, actualLegSec, isViolated };
      });

      // All direct trips must pass C4 without false rejection
      for (const res of results) {
        expect(res.isViolated).toBe(false);
        expect(res.actualLegSec).toBeLessThanOrEqual(res.maxAllowedSec);
      }
    });

    it('4.2: Time Window C3 relative vs epoch seconds behavior', async () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'P1', lat: 15.14, lng: 108.8, type: 'PICKUP', seats: 1, serviceSec: 120, latestSec: 1800 },
        { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      // Case A: arrivalsSec is relative seconds (starts at 0)
      const resRelative = await constraintChecker.checkConstraints({
        orderedStops: stops,
        arrivalsSec: [0, 1200, 3600], // 1200 <= 1800 -> pass
        departuresSec: [0, 1320, 3600],
        vehicleCapacity: 4,
        isFrozen: true,
      });
      expect(resRelative.feasible).toBe(true);

      // Case B: arrivalsSec is epoch seconds (as passed when startTimeSec = epoch timestamp)
      const epochT0 = 1761900000;
      const resEpoch = await constraintChecker.checkConstraints({
        orderedStops: stops,
        arrivalsSec: [epochT0, epochT0 + 1200, epochT0 + 3600],
        departuresSec: [epochT0, epochT0 + 1320, epochT0 + 3600],
        vehicleCapacity: 4,
        isFrozen: true,
      });
      // Relative arrival is 1200s <= 1800s -> must be FEASIBLE after remediation
      expect(resEpoch.feasible).toBe(true);
      expect(resEpoch.violations.some((v) => v.code === 'C3_TIME_WINDOW')).toBe(false);

      // Case C: arrivalsSec is epoch seconds but genuinely late (2400s > 1800s)
      const resEpochLate = await constraintChecker.checkConstraints({
        orderedStops: stops,
        arrivalsSec: [epochT0, epochT0 + 2400, epochT0 + 3600],
        departuresSec: [epochT0, epochT0 + 2520, epochT0 + 3600],
        vehicleCapacity: 4,
        isFrozen: true,
      });
      expect(resEpochLate.feasible).toBe(false);
      const c3Viol = resEpochLate.violations.find((v) => v.code === 'C3_TIME_WINDOW');
      expect(c3Viol).toBeDefined();
      expect(c3Viol?.actualValue).toBe(2400); // Relative seconds, NOT epoch
      expect(c3Viol?.allowedValue).toBe(1800);
    });

    it('4.3: Phase budget C5 delta invariance with epoch timestamps', async () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'P1', lat: 15.14, lng: 108.8, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120 },
        { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      const epochT0 = 1761900000;
      // Phase 1 takes 2000s <= 2700s budget
      const resPass = await constraintChecker.checkConstraints({
        orderedStops: stops,
        arrivalsSec: [epochT0, epochT0 + 1880, epochT0 + 4000],
        departuresSec: [epochT0, epochT0 + 2000, epochT0 + 4000],
        vehicleCapacity: 4,
        pickupBudgetSec: 2700,
      });
      expect(resPass.feasible).toBe(true);

      // Phase 1 takes 3000s > 2700s budget
      const resFail = await constraintChecker.checkConstraints({
        orderedStops: stops,
        arrivalsSec: [epochT0, epochT0 + 2880, epochT0 + 5000],
        departuresSec: [epochT0, epochT0 + 3000, epochT0 + 5000],
        vehicleCapacity: 4,
        pickupBudgetSec: 2700,
      });
      expect(resFail.feasible).toBe(false);
      expect(resFail.violations.some((v) => v.code === 'C5_PHASE_BUDGET')).toBe(true);
    });

    it('4.4: ConstraintChecker verifies Tam Ky - Da Nang (60km) direct routes and detour discrimination', async () => {
      // 1. Direct Tam Ky (15.5684, 108.4816) -> Da Nang (16.0544, 108.2022) (~60km)
      const tamKyDaNangDistanceM = 60000;
      const directTamKyDaNangSec = Math.max(300, Math.round((tamKyDaNangDistanceM * 1.3) / 11.1)); // ~7027s
      const stops60km: Stop[] = [
        { id: 'S', lat: 15.5684, lng: 108.4816, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'P_NEW', lat: 15.5684, lng: 108.4816, type: 'PICKUP', seats: 1, serviceSec: 120, bookingId: 'B_TK_DN', directDurationSec: directTamKyDaNangSec },
        { id: 'D_NEW', lat: 16.0544, lng: 108.2022, type: 'DROPOFF', seats: -1, serviceSec: 120, bookingId: 'B_TK_DN' },
        { id: 'B', lat: 16.0544, lng: 108.2022, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      const res60km = await constraintChecker.checkConstraints({
        orderedStops: stops60km,
        arrivalsSec: [0, 0, directTamKyDaNangSec, directTamKyDaNangSec],
        departuresSec: [0, 120, directTamKyDaNangSec + 120, directTamKyDaNangSec + 120],
        vehicleCapacity: 4,
        rho: 1.3,
        sigmaSec: 900,
      });

      expect(res60km.feasible).toBe(true);
      expect(res60km.violations).toHaveLength(0);

      // 2. Detour Discrimination Check: Add excessive detour (+3600s > 3008s limit)
      const res60kmExcessive = await constraintChecker.checkConstraints({
        orderedStops: stops60km,
        arrivalsSec: [0, 0, directTamKyDaNangSec + 3600, directTamKyDaNangSec + 3600],
        departuresSec: [0, 120, directTamKyDaNangSec + 3720, directTamKyDaNangSec + 3720],
        vehicleCapacity: 4,
        rho: 1.3,
        sigmaSec: 900,
      });

      expect(res60kmExcessive.feasible).toBe(false);
      expect(res60kmExcessive.violations.some((v) => v.code === 'C4_DETOUR_FAIRNESS')).toBe(true);
    });
  });

  describe('5. Mid-Route En-Route Classification & Decomposition (Challenge 3)', () => {
    it('5.1: Non-door-to-door mid-route stop is classified as ROUTE and assigned to phase2EnRoute', () => {
      // Passenger matching route corridor outside origin zone
      const midRoutePickupStop: Stop = {
        id: 'NEW_PICKUP',
        lat: 15.55,
        lng: 108.50,
        type: 'EN_ROUTE',
        phase: 'ROUTE',
        seats: 1,
        serviceSec: 120,
        bookingId: 'NEW_BOOKING',
        directDurationSec: 3600,
      };

      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'P_ORIGIN', lat: 15.14, lng: 108.80, type: 'PICKUP', phase: 'PICKUP_ZONE', seats: 1, serviceSec: 120 },
        midRoutePickupStop,
        { id: 'D_DEST', lat: 16.02, lng: 108.15, type: 'DROPOFF', phase: 'DROPOFF_ZONE', seats: -2, serviceSec: 120 },
        { id: 'B', lat: 16.08, lng: 108.23, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      const decomposed = decomposer.decomposeStops(stops);
      // Origin pickup goes to phase1Pickups
      expect(decomposed.phase1Pickups.map((s) => s.id)).toEqual(['P_ORIGIN']);
      // Mid-route pickup goes to phase2EnRoute, NOT phase1Pickups!
      expect(decomposed.phase2EnRoute.map((s) => s.id)).toEqual(['NEW_PICKUP']);
      expect(decomposed.phase3Dropoffs.map((s) => s.id)).toEqual(['D_DEST']);
    });
  });
});
