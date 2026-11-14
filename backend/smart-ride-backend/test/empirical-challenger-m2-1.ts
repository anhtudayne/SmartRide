/**
 * Empirical Challenger M2 (1) — Empirical Stress Test & Verification Harness
 *
 * Scope:
 * 1. Zero-speed condition (v = 0 km/h floor 15 km/h).
 * 2. High speed and multiple stops along the CT04 corridor.
 * 3. Dropped-off vs in-transit passengers.
 * 4. Severe traffic delay countdown non-negative clamping.
 */

import { RealtimeEtaService } from '../src/tracking/realtime-eta.service.js';
import { BookingStatus, StopStatus, StopType, TripStatus } from '@prisma/client';

interface AssertionResult {
  category: string;
  name: string;
  passed: boolean;
  details: string;
}

const results: AssertionResult[] = [];

function assertTest(
  category: string,
  name: string,
  condition: boolean,
  details: string,
) {
  results.push({ category, name, passed: condition, details });
  const icon = condition ? '✅ PASS' : '❌ FAIL';
  console.log(`${icon} [${category}] ${name}: ${details}`);
}

async function runEmpiricalHarness() {
  console.log('════════════════════════════════════════════════════════════════════════════════');
  console.log(' EMPIRICAL CHALLENGER 1: REALTIME-ETA & STOP-ORDER STRESS HARNESS (M2)');
  console.log('════════════════════════════════════════════════════════════════════════════════\n');

  // Dummy mock services
  const mockPrisma: any = {
    trip: { findUnique: async () => null },
    routeStop: { update: async () => ({}) },
  };
  const mockNotifications: any = { create: async () => ({}) };
  const mockRoutingProvider: any = {
    route: async () => ({
      distanceM: 3000,
      durationSec: 180,
      polyline: 'mock_poly',
    }),
  };

  const etaService = new RealtimeEtaService(
    mockPrisma,
    mockNotifications,
    mockRoutingProvider,
  );

  // =========================================================================
  // 1. ZERO-SPEED CONDITION (v = 0 km/h floor 15 km/h)
  // =========================================================================
  console.log('--- 1. ZERO-SPEED CONDITION & NUMERICAL STABILITY ---');

  const speedsToTest = [0, -10, NaN, undefined as any];
  for (const sp of speedsToTest) {
    const res = etaService.computeSafeEta({
      distanceM: 150,
      speedKmh: sp,
      lastDurationSec: 0,
      elapsedSec: 0,
    });

    const isFiniteSec = Number.isFinite(res.durationSec);
    const isNonNegative = res.durationSec >= 0;
    const isSpeedFloored = Math.abs(res.effectiveSpeedMs - (15 / 3.6)) < 0.01;

    assertTest(
      'Zero-Speed Floor',
      `Speed ${sp} km/h clamps to 15 km/h floor`,
      isFiniteSec && isNonNegative && isSpeedFloored && res.etaMin >= 1,
      `speedKmh=${sp} -> effSpeedMs=${res.effectiveSpeedMs.toFixed(3)} m/s, durationSec=${res.durationSec}s, etaMin=${res.etaMin}`,
    );
  }

  // =========================================================================
  // 2. HIGH SPEED & MULTIPLE STOPS ALONG CT04 CORRIDOR
  // =========================================================================
  console.log('\n--- 2. HIGH SPEED & MULTIPLE STOPS ALONG CT04 CORRIDOR ---');

  // Da Nang - Quang Ngai Expressway Corridor (CT04)
  const ct04Stops = [
    {
      id: 101,
      tripId: 88,
      bookingId: 301,
      stopOrder: 1,
      stopType: StopType.PICKUP,
      status: StopStatus.PENDING,
      latitude: 15.892,
      longitude: 108.231, // Km 15 Phong Thu
      booking: { id: 301, passengerId: 901, status: BookingStatus.CONFIRMED },
    },
    {
      id: 102,
      tripId: 88,
      bookingId: 302,
      stopOrder: 2,
      stopType: StopType.PICKUP,
      status: StopStatus.PENDING,
      latitude: 15.683,
      longitude: 108.412, // Km 42 Ha Lam
      booking: { id: 302, passengerId: 902, status: BookingStatus.CONFIRMED },
    },
    {
      id: 103,
      tripId: 88,
      bookingId: 301,
      stopOrder: 3,
      stopType: StopType.DROPOFF,
      status: StopStatus.PENDING,
      latitude: 15.541,
      longitude: 108.520, // Km 68 Tam Ky
      booking: { id: 301, passengerId: 901, status: BookingStatus.CONFIRMED },
    },
    {
      id: 104,
      tripId: 88,
      bookingId: 302,
      stopOrder: 4,
      stopType: StopType.DROPOFF,
      status: StopStatus.PENDING,
      latitude: 15.390,
      longitude: 108.680, // Km 95 Chu Lai
      booking: { id: 302, passengerId: 902, status: BookingStatus.CONFIRMED },
    },
  ];

  mockPrisma.trip.findUnique = async () => ({
    id: 88,
    status: TripStatus.IN_PROGRESS,
    routeStops: ct04Stops,
    bookings: [ct04Stops[0].booking, ct04Stops[1].booking],
  });

  const highSpeedRes = await etaService.processDriverLocationUpdate({
    tripId: 88,
    lat: 15.950,
    lng: 108.180,
    speed: 120, // 120 km/h expressway cruising speed
    nowMs: 1_000_000,
  });

  const updateP1 = highSpeedRes.passengerUpdates.find((p) => p.passengerId === 901);
  const updateP2 = highSpeedRes.passengerUpdates.find((p) => p.passengerId === 902);

  assertTest(
    'CT04 High Speed',
    'Passenger 1 stopOrder is 1 (PICKUP at Km 15)',
    updateP1 !== undefined && updateP1.stopOrder === 1 && updateP1.targetStopId === 101,
    `Passenger 901: stopOrder=${updateP1?.stopOrder}, targetStopId=${updateP1?.targetStopId}, isNextStop=${updateP1?.isNextStop}`,
  );

  assertTest(
    'CT04 High Speed',
    'Passenger 2 stopOrder is 2 (PICKUP at Km 42)',
    updateP2 !== undefined && updateP2.stopOrder === 2 && updateP2.targetStopId === 102,
    `Passenger 902: stopOrder=${updateP2?.stopOrder}, targetStopId=${updateP2?.targetStopId}, isNextStop=${updateP2?.isNextStop}`,
  );

  assertTest(
    'CT04 High Speed',
    'Downstream cumulative distance and duration are strictly increasing',
    Boolean(updateP1 && updateP2 && updateP2.distanceM > updateP1.distanceM && updateP2.durationSec > updateP1.durationSec),
    `P1 dist=${updateP1?.distanceM}m (eta=${updateP1?.etaMin}m), P2 dist=${updateP2?.distanceM}m (eta=${updateP2?.etaMin}m)`,
  );

  // =========================================================================
  // 3. DROPPED-OFF VS IN-TRANSIT PASSENGERS
  // =========================================================================
  console.log('\n--- 3. DROPPED-OFF VS IN-TRANSIT PASSENGERS ---');

  // Scenario:
  // Passenger 901 has already been dropped off (status COMPLETED, dropoff stop COMPLETED).
  // Passenger 902 is currently on board (status IN_TRANSIT, dropoff stop PENDING).
  // Passenger 903 is waiting to be picked up (status CONFIRMED, pickup stop PENDING).

  const mixedStops = [
    {
      id: 201,
      tripId: 89,
      bookingId: 401,
      stopOrder: 1,
      stopType: StopType.PICKUP,
      status: StopStatus.COMPLETED,
      latitude: 10.75,
      longitude: 106.65,
      booking: { id: 401, passengerId: 901, status: BookingStatus.COMPLETED },
    },
    {
      id: 202,
      tripId: 89,
      bookingId: 401,
      stopOrder: 2,
      stopType: StopType.DROPOFF,
      status: StopStatus.COMPLETED,
      latitude: 10.77,
      longitude: 106.66,
      booking: { id: 401, passengerId: 901, status: BookingStatus.COMPLETED },
    },
    {
      id: 203,
      tripId: 89,
      bookingId: 402,
      stopOrder: 3,
      stopType: StopType.PICKUP,
      status: StopStatus.COMPLETED,
      latitude: 10.79,
      longitude: 106.67,
      booking: { id: 402, passengerId: 902, status: BookingStatus.IN_TRANSIT },
    },
    {
      id: 204,
      tripId: 89,
      bookingId: 403,
      stopOrder: 4,
      stopType: StopType.PICKUP,
      status: StopStatus.PENDING,
      latitude: 10.81,
      longitude: 106.68,
      booking: { id: 403, passengerId: 903, status: BookingStatus.CONFIRMED },
    },
    {
      id: 205,
      tripId: 89,
      bookingId: 402,
      stopOrder: 5,
      stopType: StopType.DROPOFF,
      status: StopStatus.PENDING,
      latitude: 10.85,
      longitude: 106.70,
      booking: { id: 402, passengerId: 902, status: BookingStatus.IN_TRANSIT },
    },
  ];

  mockPrisma.trip.findUnique = async () => ({
    id: 89,
    status: TripStatus.IN_PROGRESS,
    routeStops: mixedStops,
    bookings: [mixedStops[2].booking, mixedStops[3].booking], // 901 excluded as COMPLETED
  });

  const mixedRes = await etaService.processDriverLocationUpdate({
    tripId: 89,
    lat: 10.80,
    lng: 106.67,
    speed: 35,
    nowMs: 2_000_000,
  });

  const updateDroppedOff = mixedRes.passengerUpdates.find((p) => p.passengerId === 901);
  const updateInTransit = mixedRes.passengerUpdates.find((p) => p.passengerId === 902);
  const updateConfirmed = mixedRes.passengerUpdates.find((p) => p.passengerId === 903);

  assertTest(
    'Passenger Lifecycle Isolation',
    'Dropped-off passenger (901) is completely excluded from updates',
    updateDroppedOff === undefined,
    `updateDroppedOff=${updateDroppedOff === undefined ? 'UNDEFINED (CORRECT)' : 'FOUND (LEAK)'}`,
  );

  assertTest(
    'Passenger Lifecycle Isolation',
    'In-transit passenger (902) targets DROPOFF (stopOrder 5, IN_TRANSIT)',
    Boolean(
      updateInTransit &&
        updateInTransit.stopOrder === 5 &&
        updateInTransit.stopType === StopType.DROPOFF &&
        updateInTransit.journeyStatus === 'IN_TRANSIT',
    ),
    `Passenger 902: stopOrder=${updateInTransit?.stopOrder}, stopType=${updateInTransit?.stopType}, journeyStatus=${updateInTransit?.journeyStatus}`,
  );

  assertTest(
    'Passenger Lifecycle Isolation',
    'Confirmed passenger (903) targets PICKUP (stopOrder 4, EN_ROUTE)',
    Boolean(
      updateConfirmed &&
        updateConfirmed.stopOrder === 4 &&
        updateConfirmed.stopType === StopType.PICKUP &&
        updateConfirmed.journeyStatus === 'EN_ROUTE',
    ),
    `Passenger 903: stopOrder=${updateConfirmed?.stopOrder}, stopType=${updateConfirmed?.stopType}, journeyStatus=${updateConfirmed?.journeyStatus}`,
  );

  // =========================================================================
  // 4. SEVERE TRAFFIC DELAY COUNTDOWN NON-NEGATIVE CLAMPING
  // =========================================================================
  console.log('\n--- 4. SEVERE TRAFFIC DELAY COUNTDOWN NON-NEGATIVE CLAMPING ---');

  const delayScenarios = [
    { name: '15-min traffic jam (elapsed=900s, lastDur=60s)', elapsed: 900, lastDur: 60, dist: 1500 },
    { name: '1-hour extreme stall (elapsed=3600s, lastDur=120s)', elapsed: 3600, lastDur: 120, dist: 800 },
    { name: 'Stalled in Geofence (elapsed=1200s, dist=100m)', elapsed: 1200, lastDur: 30, dist: 100 },
    { name: 'Corrupted negative telemetry (dist=-100m, elapsed=-20s)', elapsed: -20, lastDur: -10, dist: -100 },
  ];

  for (const scen of delayScenarios) {
    const res = etaService.computeSafeEta({
      distanceM: scen.dist,
      speedKmh: 0,
      lastDurationSec: scen.lastDur,
      elapsedSec: scen.elapsed,
    });

    const isNonNegative = res.durationSec >= 0;
    const isFiniteNum = Number.isFinite(res.durationSec);
    const etaMinValid = res.etaMin >= 1;

    assertTest(
      'Traffic Jam Clamping',
      scen.name,
      isNonNegative && isFiniteNum && etaMinValid,
      `dist=${scen.dist}m, elapsed=${scen.elapsed}s -> durationSec=${res.durationSec}s, etaMin=${res.etaMin}m, tier=${res.tier}`,
    );
  }

  // Safe Progress Percent during severe delay
  const p1 = etaService.computeSafeProgressPercent(500, 0); // zero total dist
  const p2 = etaService.computeSafeProgressPercent(3000, 2000); // detour
  const p3 = etaService.computeSafeProgressPercent(0, 2000, StopStatus.COMPLETED); // completed

  assertTest(
    'Safe Progress Percent',
    'Clamps progress percent safely [5%, 95%] and 100% on COMPLETED',
    p1 === 5 && p2 === 5 && p3 === 100,
    `zeroTotal=${p1}%, detour=${p2}%, completed=${p3}%`,
  );

  console.log('\n════════════════════════════════════════════════════════════════════════════════');
  const allPassed = results.every((r) => r.passed);
  console.log(` SUMMARY: ${results.filter((r) => r.passed).length}/${results.length} Assertions PASSED`);
  console.log(` FINAL EMPIRICAL VERDICT: ${allPassed ? 'ALL TESTS PASSED (APPROVE)' : 'TESTS FAILED (REQUEST_CHANGES)'}`);
  console.log('════════════════════════════════════════════════════════════════════════════════\n');

  if (!allPassed) {
    process.exit(1);
  }
}

runEmpiricalHarness().catch((err) => {
  console.error('Empirical harness crashed:', err);
  process.exit(1);
});
