/**
 * Empirical Challenger M1 — Realtime ETA <= 5 min Arrival Trigger & Monotonic Latch Stress Test
 *
 * Scenarios:
 * 1. Boundary condition: vehicle with ETA = 5 min (300s) -> must trigger APPROACHING and DRIVER_ARRIVING notification.
 * 2. Boundary condition: vehicle with ETA = 5 min 10s (310s, > 200m) -> evaluation and pipeline behavior analysis.
 * 3. Monotonic latch: Once latched, vehicle gets stuck in traffic (ETA rises to 6.5 min) -> must REMAIN latched as APPROACHING.
 * 4. Monotonic latch idempotency: Ensure DRIVER_ARRIVING notification is NEVER emitted twice for the same stop.
 * 5. Zero speed crawl: When vehicle stops at a traffic light (speed = 0 km/h), ensure ETA does not become NaN/Infinity and clamps safely.
 * 6. Severe traffic delay & negative countdown clamping.
 * 7. Downstream passenger cumulative ETA & stop order sequence.
 */

import { RealtimeEtaService } from '../src/tracking/realtime-eta.service.js';
import {
  BookingStatus,
  NotificationType,
  StopStatus,
  StopType,
  TripStatus,
} from '@prisma/client';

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
  console.log(' EMPIRICAL CHALLENGER M1: REALTIME ETA <= 5 MIN & MONOTONIC LATCH HARNESS');
  console.log('════════════════════════════════════════════════════════════════════════════════\n');

  // Mocks for stateful pipeline tests
  let dbRouteStops: any[] = [];
  let notificationsSent: any[] = [];

  const mockPrisma: any = {
    trip: {
      findUnique: async () => ({
        id: 10,
        status: TripStatus.IN_PROGRESS,
        originLat: 10.75,
        originLng: 106.66,
        routeStops: dbRouteStops,
        bookings: [
          {
            id: 101,
            passengerId: 501,
            status: BookingStatus.CONFIRMED,
          },
          {
            id: 102,
            passengerId: 502,
            status: BookingStatus.CONFIRMED,
          },
        ],
      }),
    },
    routeStop: {
      update: async ({ where, data }: any) => {
        const stop = dbRouteStops.find((s) => s.id === where.id);
        if (stop) Object.assign(stop, data);
        return stop;
      },
    },
  };

  const mockNotifications: any = {
    create: async (
      passengerId: number,
      type: string,
      title: string,
      body: string,
      tripId: number,
    ) => {
      notificationsSent.push({ passengerId, type, title, body, tripId });
      return { id: notificationsSent.length, passengerId, type, title, body, tripId };
    },
  };

  let mockRouteDistanceM = 2200;
  let mockRouteDurationSec = 300;

  const mockRoutingProvider: any = {
    route: async () => ({
      distanceM: mockRouteDistanceM,
      durationSec: mockRouteDurationSec,
      polyline: 'mock_poly_string',
    }),
  };

  function resetState() {
    notificationsSent = [];
    dbRouteStops = [
      {
        id: 1,
        tripId: 10,
        bookingId: 101,
        stopOrder: 1,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 10.78, // ~2.2km north
        longitude: 106.66,
        booking: {
          id: 101,
          passengerId: 501,
          status: BookingStatus.CONFIRMED,
        },
      },
      {
        id: 2,
        tripId: 10,
        bookingId: 102,
        stopOrder: 2,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 10.81,
        longitude: 106.66,
        booking: {
          id: 102,
          passengerId: 502,
          status: BookingStatus.CONFIRMED,
        },
      },
    ];
  }

  const etaService = new RealtimeEtaService(
    mockPrisma,
    mockNotifications,
    mockRoutingProvider,
  );

  // =========================================================================
  // CATEGORY 1: BOUNDARY CONDITIONS (ETA = 5.0m / 300s vs 5.1m / 310s vs 6.0m / 360s)
  // =========================================================================
  console.log('--- 1. BOUNDARY CONDITIONS (ETA = 5m / 300s vs 5.1m / 310s vs 6m / 360s) ---');

  // Test 1.1: Exact boundary 5 min (300s, distance 2200m > 200m)
  const boundary300 = etaService.evaluateApproachingTrigger({
    etaMin: 5,
    durationSec: 300,
    distanceM: 2200,
    previouslyLatched: false,
    alreadyNotified: false,
  });
  assertTest(
    'Boundary Conditions',
    'ETA = 5.0 min (300s, 2200m) triggers APPROACHING',
    boundary300.isApproaching === true &&
      boundary300.latched === true &&
      boundary300.shouldTriggerNotification === true,
    `isApproaching=${boundary300.isApproaching}, latched=${boundary300.latched}, notify=${boundary300.shouldTriggerNotification}`,
  );

  // Test 1.2: Boundary 6.0 min (360s, distance 2200m > 200m) -> Must NOT trigger
  const boundary360 = etaService.evaluateApproachingTrigger({
    etaMin: 6,
    durationSec: 360,
    distanceM: 2200,
    previouslyLatched: false,
    alreadyNotified: false,
  });
  assertTest(
    'Boundary Conditions',
    'ETA = 6.0 min (360s, 2200m) does NOT trigger APPROACHING',
    boundary360.isApproaching === false &&
      boundary360.latched === false &&
      boundary360.shouldTriggerNotification === false,
    `isApproaching=${boundary360.isApproaching}, latched=${boundary360.latched}, notify=${boundary360.shouldTriggerNotification}`,
  );

  // Test 1.3: Boundary 5 min 10s (310s, 2200m) with direct float etaMin = 5.17
  const boundary310Float = etaService.evaluateApproachingTrigger({
    etaMin: 5.1667,
    durationSec: 310,
    distanceM: 2200,
    previouslyLatched: false,
    alreadyNotified: false,
  });
  assertTest(
    'Boundary Conditions',
    'ETA = 5.1667 min (310s, float) does NOT trigger APPROACHING when etaMin > 5',
    boundary310Float.isApproaching === false &&
      boundary310Float.latched === false &&
      boundary310Float.shouldTriggerNotification === false,
    `isApproaching=${boundary310Float.isApproaching}, latched=${boundary310Float.latched}`,
  );

  // Test 1.4: Empirical check on computeSafeEta integer rounding for 310s:
  // Math.round(310 / 60) = 5 vs Math.ceil(310 / 60) = 6
  const safeEta310 = etaService.computeSafeEta({
    distanceM: 2200,
    speedKmh: 40,
    lastDurationSec: 310,
    elapsedSec: 0,
  });
  console.log(`   [Info] computeSafeEta(310s): durationSec=${safeEta310.durationSec}, etaMin=${safeEta310.etaMin}`);
  const triggerWithSafeEta310 = etaService.evaluateApproachingTrigger({
    etaMin: safeEta310.etaMin,
    durationSec: safeEta310.durationSec,
    distanceM: 2200,
    previouslyLatched: false,
    alreadyNotified: false,
  });
  // Note: Because safeEta310.etaMin is Math.round(310/60) = 5, etaMin <= 5 evaluates to true!
  assertTest(
    'Boundary Conditions',
    'Empirical Observation: 310s produces etaMin=5 via Math.round rounding window [270s..329s]',
    safeEta310.etaMin === 5 && safeEta310.durationSec === 310,
    `safeEta.etaMin=${safeEta310.etaMin}, triggerWithSafeEta310.isApproaching=${triggerWithSafeEta310.isApproaching}`,
  );

  // Test 1.5: Far distance boundary (5 min 31s = 331s, distance 2500m)
  const safeEta331 = etaService.computeSafeEta({
    distanceM: 2500,
    speedKmh: 40,
    lastDurationSec: 331,
    elapsedSec: 0,
  });
  const trigger331 = etaService.evaluateApproachingTrigger({
    etaMin: safeEta331.etaMin,
    durationSec: safeEta331.durationSec,
    distanceM: 2500,
    previouslyLatched: false,
    alreadyNotified: false,
  });
  assertTest(
    'Boundary Conditions',
    'ETA = 5 min 31s (331s, safeEta.etaMin=6) strictly does NOT trigger APPROACHING',
    trigger331.isApproaching === false && safeEta331.etaMin === 6,
    `safeEta331.etaMin=${safeEta331.etaMin}, durationSec=${safeEta331.durationSec}, isApproaching=${trigger331.isApproaching}`,
  );

  // =========================================================================
  // CATEGORY 2: MONOTONIC LATCH HYSTERESIS ON TRAFFIC JITTER
  // =========================================================================
  console.log('\n--- 2. MONOTONIC LATCH HYSTERESIS ON TRAFFIC JITTER ---');

  // Step 2.1: Initial approach: Vehicle gets to ETA = 4 min (240s, 1800m)
  const latchStep1 = etaService.evaluateApproachingTrigger({
    etaMin: 4,
    durationSec: 240,
    distanceM: 1800,
    previouslyLatched: false,
    alreadyNotified: false,
  });
  assertTest(
    'Monotonic Latch',
    'Initial approach (ETA 4 min) latches isApproaching=true and triggers notification',
    latchStep1.isApproaching === true &&
      latchStep1.latched === true &&
      latchStep1.shouldTriggerNotification === true,
    `isApproaching=${latchStep1.isApproaching}, latched=${latchStep1.latched}, notify=${latchStep1.shouldTriggerNotification}`,
  );

  // Step 2.2: Traffic jitter: Vehicle gets caught at red light / jam, ETA rises to 6.5 min (390s, 1750m)
  const latchStep2 = etaService.evaluateApproachingTrigger({
    etaMin: 7, // Math.round(390/60) = 7
    durationSec: 390,
    distanceM: 1750,
    previouslyLatched: latchStep1.latched,
    alreadyNotified: true,
  });
  assertTest(
    'Monotonic Latch',
    'Traffic jitter (ETA rises to 6.5-7 min) KEEPS latched=true and isApproaching=true (Monotonic)',
    latchStep2.isApproaching === true &&
      latchStep2.latched === true &&
      latchStep2.shouldTriggerNotification === false,
    `isApproaching=${latchStep2.isApproaching}, latched=${latchStep2.latched}, notify=${latchStep2.shouldTriggerNotification}`,
  );

  // Step 2.3: Severe traffic delay: ETA rises to 10 min (600s, 1700m)
  const latchStep3 = etaService.evaluateApproachingTrigger({
    etaMin: 10,
    durationSec: 600,
    distanceM: 1700,
    previouslyLatched: latchStep2.latched,
    alreadyNotified: true,
  });
  assertTest(
    'Monotonic Latch',
    'Severe traffic jam (ETA rises to 10 min) still preserves latched=true without flicker',
    latchStep3.isApproaching === true &&
      latchStep3.latched === true &&
      latchStep3.shouldTriggerNotification === false,
    `isApproaching=${latchStep3.isApproaching}, latched=${latchStep3.latched}`,
  );

  // Step 2.4: Pipeline verification with processDriverLocationUpdate
  resetState();
  etaService.clearTripState(10);

  // Update 1: Vehicle triggers approaching with ETA = 280s (~4.7 min)
  mockRouteDistanceM = 2100;
  mockRouteDurationSec = 280;
  const pipeRes1 = await etaService.processDriverLocationUpdate({
    tripId: 10,
    lat: 10.76,
    lng: 106.66,
    speed: 35,
    nowMs: 10_000,
  });

  const p1_update1 = pipeRes1.passengerUpdates.find((p) => p.passengerId === 501)!;
  assertTest(
    'Monotonic Pipeline',
    'Pipeline Update 1: Triggers APPROACHING stop status and DRIVER_ARRIVING notification',
    pipeRes1.autoTransitionedApproaching === true &&
      p1_update1.journeyStatus === 'APPROACHING' &&
      notificationsSent.length === 1 &&
      notificationsSent[0].type === NotificationType.DRIVER_ARRIVING,
    `autoTransitioned=${pipeRes1.autoTransitionedApproaching}, journeyStatus=${p1_update1.journeyStatus}, notifs=${notificationsSent.length}`,
  );

  // Update 2 (40s later): Traffic jam, ETA increases to 400s (~6.7 min, etaMin=7)
  mockRouteDistanceM = 2080;
  mockRouteDurationSec = 400;
  const pipeRes2 = await etaService.processDriverLocationUpdate({
    tripId: 10,
    lat: 10.7602,
    lng: 106.66,
    speed: 5,
    nowMs: 50_000, // 40s later >= 30s cooldown for TIER_1_FAR
  });

  const p1_update2 = pipeRes2.passengerUpdates.find((p) => p.passengerId === 501)!;
  assertTest(
    'Monotonic Pipeline',
    'Pipeline Update 2: Traffic jitter preserves journeyStatus=APPROACHING and does NOT send second notification',
    p1_update2.journeyStatus === 'APPROACHING' &&
      notificationsSent.length === 1 &&
      p1_update2.etaMin === 7,
    `journeyStatus=${p1_update2.journeyStatus}, etaMin=${p1_update2.etaMin}, totalNotifs=${notificationsSent.length}`,
  );

  // =========================================================================
  // CATEGORY 3: NOTIFICATION DEDUPLICATION & IDEMPOTENCY
  // =========================================================================
  console.log('\n--- 3. NOTIFICATION DEDUPLICATION & IDEMPOTENCY ---');

  // Send 10 consecutive GPS pings while latched
  const prevCount = notificationsSent.length;
  for (let i = 1; i <= 10; i++) {
    mockRouteDurationSec = 250 + (i % 3) * 30; // fluctuates 250s, 280s, 310s
    await etaService.processDriverLocationUpdate({
      tripId: 10,
      lat: 10.76 + i * 0.0005,
      lng: 106.66,
      speed: 30,
      nowMs: 20_000 + i * 6_000,
    });
  }

  assertTest(
    'Notification Deduplication',
    '10 rapid fluctuating GPS pings while latched emit EXACTLY 0 additional notifications',
    notificationsSent.length === prevCount,
    `Initial count: ${prevCount}, After 10 pings: ${notificationsSent.length}`,
  );

  // Verify second stop also receives exactly 1 notification when active
  // Advance stop 1 to COMPLETED
  dbRouteStops[0].status = StopStatus.COMPLETED;
  etaService.notifyStopAdvanced(10, 2);

  mockRouteDistanceM = 1500;
  mockRouteDurationSec = 240; // 4 min -> triggers for Stop 2
  // Driver at 10.80 (~1.1km from Stop 2 at 10.81, so straight-line dist < route dist 1500m)
  const pipeResStop2 = await etaService.processDriverLocationUpdate({
    tripId: 10,
    lat: 10.80,
    lng: 106.66,
    speed: 30,
    nowMs: 200_000,
  });

  console.log('   [Debug Stop 2]:', {
    activeStopId: pipeResStop2.activeStopId,
    autoTransitioned: pipeResStop2.autoTransitionedApproaching,
    approachingPayload: pipeResStop2.approachingStopPayload,
    notifsCount: notificationsSent.length,
    notificationsSent,
  });

  const stop2Notifs = notificationsSent.filter((n) => n.passengerId === 502);
  assertTest(
    'Notification Deduplication',
    'Advancing to Stop 2 allows Passenger 2 to receive DRIVER_ARRIVING notification exactly once',
    stop2Notifs.length === 1 &&
      pipeResStop2.autoTransitionedApproaching === true,
    `Stop 2 notifications: ${stop2Notifs.length}, passengerId=${stop2Notifs[0]?.passengerId}`,
  );

  // Repeat ping for Stop 2: zero duplicate
  await etaService.processDriverLocationUpdate({
    tripId: 10,
    lat: 10.801,
    lng: 106.66,
    speed: 25,
    nowMs: 206_000,
  });
  const stop2NotifsAfter = notificationsSent.filter((n) => n.passengerId === 502);
  assertTest(
    'Notification Deduplication',
    'Stop 2 subsequent ping strictly does not re-notify (deduplication verified)',
    stop2NotifsAfter.length === 1,
    `Stop 2 notifications after repeat: ${stop2NotifsAfter.length}`,
  );

  // =========================================================================
  // CATEGORY 4: ZERO-SPEED & CRAWL CONDITIONS
  // =========================================================================
  console.log('\n--- 4. ZERO-SPEED & CRAWL CONDITIONS ---');

  const adversarialSpeeds = [0, 0.001, -5, -99, NaN, Infinity, -Infinity, undefined as any];

  for (const sp of adversarialSpeeds) {
    const resFar = etaService.computeSafeEta({
      distanceM: 3000,
      speedKmh: sp,
      lastDurationSec: 0,
      elapsedSec: 0,
    });

    const isFiniteSec = Number.isFinite(resFar.durationSec);
    const isPositive = resFar.durationSec > 0;
    const isEtaMinValid = Number.isInteger(resFar.etaMin) && resFar.etaMin >= 1;
    const isEffectiveSpeedSafe =
      resFar.effectiveSpeedMs >= RealtimeEtaService.MIN_EFFECTIVE_SPEED_MS - 0.001;

    assertTest(
      'Zero-Speed & Crawl',
      `Adversarial speed (${sp} km/h) at 3000m clamps safely (no NaN/Infinity)`,
      isFiniteSec && isPositive && isEtaMinValid && isEffectiveSpeedSafe,
      `speed=${sp} -> effSpeed=${resFar.effectiveSpeedMs.toFixed(2)} m/s, dur=${resFar.durationSec}s, etaMin=${resFar.etaMin}`,
    );
  }

  // Zero-speed within GEOFENCE tier (<= 200m)
  const resGeofenceZero = etaService.computeSafeEta({
    distanceM: 100,
    speedKmh: 0,
    lastDurationSec: 0,
    elapsedSec: 0,
  });
  assertTest(
    'Zero-Speed & Crawl',
    'Zero speed at 100m (GEOFENCE tier) produces positive finite duration and etaMin >= 1',
    resGeofenceZero.tier === 'GEOFENCE' &&
      Number.isFinite(resGeofenceZero.durationSec) &&
      resGeofenceZero.durationSec > 0 &&
      resGeofenceZero.etaMin >= 1,
    `tier=${resGeofenceZero.tier}, durationSec=${resGeofenceZero.durationSec}s, etaMin=${resGeofenceZero.etaMin}`,
  );

  // Zero-speed at exact 0m (already at stop)
  const resZeroDist = etaService.computeSafeEta({
    distanceM: 0,
    speedKmh: 0,
    lastDurationSec: 0,
    elapsedSec: 0,
  });
  assertTest(
    'Zero-Speed & Crawl',
    'Zero distance and zero speed produces durationSec=0 and etaMin=1',
    resZeroDist.durationSec === 0 && resZeroDist.etaMin === 1,
    `durationSec=${resZeroDist.durationSec}, etaMin=${resZeroDist.etaMin}`,
  );

  // =========================================================================
  // CATEGORY 5: SEVERE TRAFFIC DELAY & NEGATIVE COUNTDOWN CLAMPING
  // =========================================================================
  console.log('\n--- 5. SEVERE TRAFFIC DELAY & NEGATIVE COUNTDOWN CLAMPING ---');

  // Case: Vehicle was given lastDurationSec = 60s, but has been stuck for 180s (elapsedSec = 180s)
  // linearRemaining = 60 - 180 = -120s
  const severeDelayFar = etaService.computeSafeEta({
    distanceM: 1500,
    speedKmh: 10,
    lastDurationSec: 60,
    elapsedSec: 180,
  });
  assertTest(
    'Traffic Delay Clamping',
    'Severe traffic delay (elapsed > lastDuration) clamps durationSec to fallback [30..120]s',
    severeDelayFar.durationSec >= 30 &&
      severeDelayFar.durationSec <= 120 &&
      severeDelayFar.etaMin >= 1,
    `elapsed=180s, lastDuration=60s -> clamped durationSec=${severeDelayFar.durationSec}s, etaMin=${severeDelayFar.etaMin}`,
  );

  // =========================================================================
  // CATEGORY 6: GEOFENCE ENTER & HYSTERESIS EXIT
  // =========================================================================
  console.log('\n--- 6. GEOFENCE ENTER & HYSTERESIS EXIT ---');

  // Enter <= 200m
  const geoEnter = etaService.evaluateGeofenceWithHysteresis({
    distanceM: 200,
    previouslyLatched: false,
    alreadyNotified: false,
  });
  assertTest(
    'Geofence Boundary',
    'Distance exactly 200m triggers Geofence latched=true',
    geoEnter.isApproaching === true && geoEnter.latched === true,
    `isApproaching=${geoEnter.isApproaching}, latched=${geoEnter.latched}`,
  );

  // Hysteresis window (200m < d <= 250m) while previously latched
  const geoHysteresis = etaService.evaluateGeofenceWithHysteresis({
    distanceM: 240,
    previouslyLatched: true,
    alreadyNotified: true,
  });
  assertTest(
    'Geofence Boundary',
    'Distance 240m (within 200-250m hysteresis) stays latched',
    geoHysteresis.isApproaching === true && geoHysteresis.latched === true,
    `isApproaching=${geoHysteresis.isApproaching}, latched=${geoHysteresis.latched}`,
  );

  // Exit > 250m
  const geoExit = etaService.evaluateGeofenceWithHysteresis({
    distanceM: 251,
    previouslyLatched: true,
    alreadyNotified: true,
  });
  assertTest(
    'Geofence Boundary',
    'Distance 251m (> 250m) unlatches Geofence',
    geoExit.isApproaching === false && geoExit.latched === false,
    `isApproaching=${geoExit.isApproaching}, latched=${geoExit.latched}`,
  );

  // =========================================================================
  // CATEGORY 7: PROGRESS PERCENT SAFETY & DOWNSTREAM CUMULATIVE ETA
  // =========================================================================
  console.log('\n--- 7. PROGRESS PERCENT & DOWNSTREAM CUMULATIVE ETA ---');

  // Progress % never NaN or out of bounds
  assertTest(
    'Progress Calculation',
    'Progress percent handles invalid inputs (dTotal <= 0) by returning 5%',
    etaService.computeSafeProgressPercent(100, 0) === 5 &&
      etaService.computeSafeProgressPercent(100, -50) === 5 &&
      etaService.computeSafeProgressPercent(NaN, 100) === 5,
    'All degenerate cases return safe 5% floor',
  );

  assertTest(
    'Progress Calculation',
    'Progress percent clamps between 5% and 95% while en-route and 100% when ARRIVED',
    etaService.computeSafeProgressPercent(10, 1000) === 95 &&
      etaService.computeSafeProgressPercent(990, 1000) === 5 &&
      etaService.computeSafeProgressPercent(0, 1000, StopStatus.ARRIVED) === 100,
    'Clamping [5%, 95%] and 100% arrival verified',
  );

  // Cumulative downstream ETA
  const cumulativeEtas = etaService.computeCumulativeDownstreamEtas({
    nextStopEtaSec: 300,
    nextStopDistanceM: 2200,
    pendingStops: [
      {
        id: 1,
        stopOrder: 1,
        stopType: StopType.PICKUP,
        bookingId: 101,
        passengerId: 501,
        latitude: 10.78,
        longitude: 106.66,
        status: StopStatus.PENDING,
      },
      {
        id: 2,
        stopOrder: 2,
        stopType: StopType.PICKUP,
        bookingId: 102,
        passengerId: 502,
        latitude: 10.82,
        longitude: 106.66,
        status: StopStatus.PENDING,
      },
    ],
  });

  const stop1Eta = cumulativeEtas.get(1)!;
  const stop2Eta = cumulativeEtas.get(2)!;
  assertTest(
    'Downstream Cumulative ETA',
    'Downstream Stop 2 cumulative ETA includes intermediate dwell buffer (120s)',
    stop2Eta.etaSec > stop1Eta.etaSec + 120 && stop2Eta.stopOrder === 2,
    `Stop 1 etaSec=${stop1Eta.etaSec}s (${stop1Eta.etaMin}m), Stop 2 etaSec=${stop2Eta.etaSec}s (${stop2Eta.etaMin}m)`,
  );

  // =========================================================================
  // SUMMARY
  // =========================================================================
  console.log('\n════════════════════════════════════════════════════════════════════════════════');
  console.log(' EMPIRICAL CHALLENGER M1 VERIFICATION SUMMARY');
  console.log('════════════════════════════════════════════════════════════════════════════════');

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  console.log(` Total Assertions Evaluated : ${total}`);
  console.log(` Passed Checks              : ${passed}`);
  console.log(` Failed Checks              : ${failed}`);
  console.log(` Overall Verification Rate  : ${((passed / total) * 100).toFixed(1)}%`);

  if (failed > 0) {
    console.log('\n❌ FAILED CHECKS:');
    for (const f of results.filter((r) => !r.passed)) {
      console.log(` - [${f.category}] ${f.name}: ${f.details}`);
    }
  } else {
    console.log('\n🎉 ALL EMPIRICAL CHALLENGES PASSED CONVINCINGLY!');
  }
}

runEmpiricalHarness().catch((err) => {
  console.error('Fatal error during empirical test run:', err);
  process.exit(1);
});
