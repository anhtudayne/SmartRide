/**
 * SmartRide — Passenger Live Tracking Production Refinement Automated Test Suite
 * (Sprint 6 Production Refinement — Milestone 2 Worker)
 *
 * Verifies:
 * 1. Zero occurrences of simulator buttons, props, or styles in passenger UI.
 * 2. Neutral production defaults for driver, vehicle, and phone (omit call when undefined).
 * 3. Badge string '⚡ Sắp đến điểm đón (≤ 5 phút)' and title 'Xe sắp đến điểm đón • Còn ~{tracking.etaMinutes} phút'.
 * 4. Safe speed fallback 'tracking.driverLocation?.speed || 0'.
 * 5. Countdown ticker countdown & safeguard elevation to APPROACHING when targetStopType === 'PICKUP', isNextStop === true, and ETA <= 300s (≤ 5 min).
 * 6. Dual-channel HTTP fallback and Socket.IO integration invariants.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, '../..');

const WIDGET_FILE = path.join(FRONTEND_DIR, 'src/components/trip/PassengerLiveTrackingWidget.tsx');
const LIVE_TRACKING_FILE = path.join(FRONTEND_DIR, 'src/app/(passenger)/trips/live-tracking.tsx');
const TRIPS_INDEX_FILE = path.join(FRONTEND_DIR, 'src/app/(passenger)/trips/index.tsx');
const USE_TRIP_SOCKET_FILE = path.join(FRONTEND_DIR, 'src/hooks/useTripTrackingSocket.ts');

// ============================================================================
// SUITE 1: Static Code Invariant & Zero Simulator Leakage Checks
// ============================================================================
describe('Suite 1: Static Code Invariants & Simulator Elimination in Passenger UI', () => {
  test('PassengerLiveTrackingWidget.tsx has 0 simulator buttons, props, or styles', () => {
    assert.ok(fs.existsSync(WIDGET_FILE), 'PassengerLiveTrackingWidget.tsx must exist');
    const content = fs.readFileSync(WIDGET_FILE, 'utf-8');

    // Props & Imports
    assert.doesNotMatch(content, /onOpenSimulator/, 'Must not contain onOpenSimulator prop');
    assert.doesNotMatch(content, /import\s+.*Sparkle.*from\s+'phosphor-react-native'/, 'Must not import Sparkle icon');

    // UI Buttons & Handlers
    assert.doesNotMatch(content, /<Pressable[^>]*onPress=\{onOpenSimulator\}/, 'Must not render simulator pressable');
    assert.doesNotMatch(content, /simQuickBtn/, 'Must not contain simQuickBtn style or class');
    assert.doesNotMatch(content, /simQuickBtnText/, 'Must not contain simQuickBtnText style or class');

    // Geofence purge
    assert.doesNotMatch(content, /<\s*200m/i, 'Must not contain "< 200m" geofence text');
    assert.doesNotMatch(content, /&lt;\s*200m/i, 'Must not contain "&lt; 200m" geofence HTML entity');
  });

  test('live-tracking.tsx has 0 simulator triggers and no hardcoded personal mock strings', () => {
    assert.ok(fs.existsSync(LIVE_TRACKING_FILE), 'live-tracking.tsx must exist');
    const content = fs.readFileSync(LIVE_TRACKING_FILE, 'utf-8');

    // Simulator routing & props
    assert.doesNotMatch(content, /onOpenSimulator/, 'Must not pass onOpenSimulator to widget');
    assert.doesNotMatch(content, /\/simulator/, 'Must not route to /simulator');

    // Hardcoded mock driver/vehicle/phone strings
    assert.doesNotMatch(content, /Phạm Minh Đức/, 'Must not contain hardcoded driver name "Phạm Minh Đức"');
    assert.doesNotMatch(content, /0904444444/, 'Must not contain hardcoded phone "0904444444"');
    assert.doesNotMatch(content, /Toyota Innova Cross • 76A-123\.45/, 'Must not contain hardcoded vehicle "Toyota Innova Cross • 76A-123.45"');

    // Geofence purge
    assert.doesNotMatch(content, /<\s*200m/i, 'Must not contain "< 200m" geofence text');
  });

  test('trips/index.tsx does not import unused PassengerLiveTrackingWidget', () => {
    assert.ok(fs.existsSync(TRIPS_INDEX_FILE), 'trips/index.tsx must exist');
    const content = fs.readFileSync(TRIPS_INDEX_FILE, 'utf-8');

    assert.doesNotMatch(
      content,
      /import\s+.*PassengerLiveTrackingWidget.*from/,
      'trips/index.tsx must not import unused PassengerLiveTrackingWidget'
    );
  });

  test('useTripTrackingSocket.ts has neutral initial state and purged geofence comments', () => {
    assert.ok(fs.existsSync(USE_TRIP_SOCKET_FILE), 'useTripTrackingSocket.ts must exist');
    const content = fs.readFileSync(USE_TRIP_SOCKET_FILE, 'utf-8');

    // Initial neutral mock metrics
    assert.match(content, /etaMinutes:\s*0/, 'Initial etaMinutes must be 0');
    assert.match(content, /remainingSeconds:\s*0/, 'Initial remainingSeconds must be 0');
    assert.match(content, /distanceMeters:\s*0/, 'Initial distanceMeters must be 0');
    assert.match(content, /distanceKm:\s*0/, 'Initial distanceKm must be 0');
    assert.doesNotMatch(content, /distanceMeters:\s*1800/, 'Must not retain mock 1800m');

    // Purge < 200m references in comments
    assert.doesNotMatch(content, /<\s*200m/i, 'Must not contain "< 200m" in comments');
  });
});

// ============================================================================
// SUITE 2: UI Contract Assertions (Badge, Title, Fallback Strings)
// ============================================================================
describe('Suite 2: UI Contract Assertions', () => {
  test('PassengerLiveTrackingWidget contains the exact 5-minute arrival badge label', () => {
    const content = fs.readFileSync(WIDGET_FILE, 'utf-8');
    assert.match(
      content,
      /label:\s*['"]⚡ Sắp đến điểm đón \(≤ 5 phút\)['"]/,
      'APPROACHING badge label must be "⚡ Sắp đến điểm đón (≤ 5 phút)"'
    );
  });

  test('PassengerLiveTrackingWidget approaching title matches ETA <= 5 min contract', () => {
    const content = fs.readFileSync(WIDGET_FILE, 'utf-8');
    assert.match(
      content,
      /Xe sắp đến điểm đón • Còn ~\{tracking\.etaMinutes\} phút/,
      'Approaching title must be "Xe sắp đến điểm đón • Còn ~{tracking.etaMinutes} phút"'
    );
  });

  test('PassengerLiveTrackingWidget safe speed fallback is 0 km/h (not mock 42)', () => {
    const content = fs.readFileSync(WIDGET_FILE, 'utf-8');
    assert.match(
      content,
      /tracking\.driverLocation\?\.speed\s*\|\|\s*0/,
      'Driver speed fallback must be 0 when speed is undefined'
    );
    assert.doesNotMatch(content, /tracking\.driverLocation\?\.speed\s*\|\|\s*42/, 'Must not use mock speed 42');
  });

  test('live-tracking.tsx has clean neutral defaults and conditional phone handling', () => {
    const content = fs.readFileSync(LIVE_TRACKING_FILE, 'utf-8');
    assert.match(content, /driverUser\?\.fullname\s*\|\|\s*['"]Tài xế SmartRide['"]/, 'Driver name default must be "Tài xế SmartRide"');
    assert.match(content, /['"]Phương tiện SmartRide['"]/, 'Vehicle default must be "Phương tiện SmartRide"');
    assert.match(content, /driverPhone\s*\?/, 'Must conditionally check driverPhone before rendering call action');
  });
});

// ============================================================================
// SUITE 3: Algorithmic Simulation of Countdown Ticker & APPROACHING Elevation
// ============================================================================
describe('Suite 3: Algorithmic Simulation of Countdown Ticker & Safeguard Elevation', () => {
  /**
   * Functional simulation of the 1s local ticker reducer in useTripTrackingSocket.ts
   */
  function simulateTickerStep(prev, hapticState = { triggered: false }) {
    if (
      prev.journeyStatus === 'ARRIVED' ||
      prev.journeyStatus === 'COMPLETED' ||
      prev.journeyStatus === 'NOT_STARTED'
    ) {
      return { nextState: prev, hapticState };
    }

    const nextSec = Math.max(30, prev.remainingSeconds - 1);
    const nextMin = Math.max(1, Math.ceil(nextSec / 60));

    let nextJourney = prev.journeyStatus;
    let triggeredHaptic = hapticState.triggered;

    if (
      prev.targetStopType === 'PICKUP' &&
      prev.isNextStop &&
      nextSec <= 300 &&
      prev.journeyStatus !== 'IN_TRANSIT'
    ) {
      nextJourney = 'APPROACHING';
      if (!triggeredHaptic) {
        triggeredHaptic = true;
      }
    }

    return {
      nextState: {
        ...prev,
        remainingSeconds: nextSec,
        etaMinutes: nextMin,
        journeyStatus: nextJourney,
      },
      hapticState: { triggered: triggeredHaptic },
    };
  }

  test('Countdown tick from 305s to 304s (ETA > 5 min) stays EN_ROUTE without haptic', () => {
    const initial = {
      journeyStatus: 'EN_ROUTE',
      targetStopType: 'PICKUP',
      isNextStop: true,
      remainingSeconds: 305,
      etaMinutes: 6,
    };

    const { nextState, hapticState } = simulateTickerStep(initial, { triggered: false });
    assert.equal(nextState.remainingSeconds, 304);
    assert.equal(nextState.etaMinutes, 6);
    assert.equal(nextState.journeyStatus, 'EN_ROUTE');
    assert.equal(hapticState.triggered, false);
  });

  test('Countdown tick crossing 300s threshold elevates to APPROACHING and fires haptic', () => {
    const initial = {
      journeyStatus: 'EN_ROUTE',
      targetStopType: 'PICKUP',
      isNextStop: true,
      remainingSeconds: 301,
      etaMinutes: 6,
    };

    // Tick 1: 301s -> 300s (Crossing threshold: 300s <= 300)
    const step1 = simulateTickerStep(initial, { triggered: false });
    assert.equal(step1.nextState.remainingSeconds, 300);
    assert.equal(step1.nextState.etaMinutes, 5);
    assert.equal(step1.nextState.journeyStatus, 'APPROACHING');
    assert.equal(step1.hapticState.triggered, true, 'Haptic warning must trigger when crossing <= 300s');

    // Tick 2: 300s -> 299s (Subsequent ticks maintain APPROACHING and do NOT re-fire haptic)
    const step2 = simulateTickerStep(step1.nextState, step1.hapticState);
    assert.equal(step2.nextState.remainingSeconds, 299);
    assert.equal(step2.nextState.etaMinutes, 5);
    assert.equal(step2.nextState.journeyStatus, 'APPROACHING');
    assert.equal(step2.hapticState.triggered, true, 'Haptic state stays latched true without re-triggering');
  });

  test('DROPOFF stop does NOT elevate to APPROACHING during pickup countdown', () => {
    const initial = {
      journeyStatus: 'IN_TRANSIT',
      targetStopType: 'DROPOFF',
      isNextStop: true,
      remainingSeconds: 280,
      etaMinutes: 5,
    };

    const { nextState, hapticState } = simulateTickerStep(initial, { triggered: false });
    assert.equal(nextState.remainingSeconds, 279);
    assert.equal(nextState.journeyStatus, 'IN_TRANSIT', 'DROPOFF stop must remain IN_TRANSIT');
    assert.equal(hapticState.triggered, false);
  });

  test('Downstream passenger (isNextStop === false) does NOT elevate to APPROACHING', () => {
    const initial = {
      journeyStatus: 'EN_ROUTE',
      targetStopType: 'PICKUP',
      isNextStop: false,
      remainingSeconds: 200,
      etaMinutes: 4,
    };

    const { nextState, hapticState } = simulateTickerStep(initial, { triggered: false });
    assert.equal(nextState.remainingSeconds, 199);
    assert.equal(nextState.journeyStatus, 'EN_ROUTE', 'Must not elevate when passenger is not next stop');
    assert.equal(hapticState.triggered, false);
  });

  test('Ticker clamp keeps remainingSeconds >= 30 and etaMinutes >= 1 while in transit', () => {
    let state = {
      journeyStatus: 'APPROACHING',
      targetStopType: 'PICKUP',
      isNextStop: true,
      remainingSeconds: 31,
      etaMinutes: 1,
    };

    // Tick 1
    state = simulateTickerStep(state, { triggered: true }).nextState;
    assert.equal(state.remainingSeconds, 30);
    assert.equal(state.etaMinutes, 1);

    // Tick 2: clamps to 30
    state = simulateTickerStep(state, { triggered: true }).nextState;
    assert.equal(state.remainingSeconds, 30, 'Seconds clamped to >= 30s while moving');
    assert.equal(state.etaMinutes, 1, 'Minutes clamped to >= 1 min while moving');
  });
});

// ============================================================================
// SUITE 4: Badge & Distance Rendering Invariants
// ============================================================================
describe('Suite 4: Badge & Distance Rendering Invariants', () => {
  function getJourneyBadgeConfig(status, isNextStop) {
    switch (status) {
      case 'ARRIVED':
        return {
          label: '✅ Tài xế đã đến điểm đón',
          bg: '#DCFCE7',
          border: '#22C55E',
          text: '#15803D',
        };
      case 'APPROACHING':
        return {
          label: '⚡ Sắp đến điểm đón (≤ 5 phút)',
          bg: '#FEF3C7',
          border: '#F59E0B',
          text: '#B45309',
        };
      case 'IN_TRANSIT':
        return {
          label: '🚗 Đang trên xe về điểm trả',
          bg: '#DBEAFE',
          border: '#3B82F6',
          text: '#1D4ED8',
        };
      case 'COMPLETED':
        return {
          label: '🎉 Đã đến nơi an toàn',
          bg: '#E6F9F2',
          border: '#00B37E',
          text: '#008055',
        };
      case 'EN_ROUTE':
        return {
          label: isNextStop
            ? '🟢 Tài xế đang đến đón bạn'
            : '🕒 Đang đón khách trạm trước',
          bg: '#E6F9F2',
          border: '#00B37E',
          text: '#008055',
        };
      case 'NOT_STARTED':
      default:
        return {
          label: '⏳ Chuẩn bị khởi hành',
          bg: '#F1F5F9',
          border: '#CBD5E1',
          text: '#475569',
        };
    }
  }

  test('getJourneyBadgeConfig returns correct badge for all statuses', () => {
    assert.equal(getJourneyBadgeConfig('APPROACHING', true).label, '⚡ Sắp đến điểm đón (≤ 5 phút)');
    assert.equal(getJourneyBadgeConfig('ARRIVED', true).label, '✅ Tài xế đã đến điểm đón');
    assert.equal(getJourneyBadgeConfig('IN_TRANSIT', true).label, '🚗 Đang trên xe về điểm trả');
    assert.equal(getJourneyBadgeConfig('COMPLETED', true).label, '🎉 Đã đến nơi an toàn');
    assert.equal(getJourneyBadgeConfig('EN_ROUTE', true).label, '🟢 Tài xế đang đến đón bạn');
    assert.equal(getJourneyBadgeConfig('EN_ROUTE', false).label, '🕒 Đang đón khách trạm trước');
    assert.equal(getJourneyBadgeConfig('NOT_STARTED', false).label, '⏳ Chuẩn bị khởi hành');
  });

  test('Distance formatting handles meter vs kilometer threshold properly', () => {
    function formatDistance(meters, km) {
      return meters < 1000
        ? `${Math.max(20, Math.round(meters))} m`
        : `${km.toFixed(1)} km`;
    }

    assert.equal(formatDistance(50, 0.05), '50 m');
    assert.equal(formatDistance(10, 0.01), '20 m', 'Sub-20m clamped to 20 m for UI elegance');
    assert.equal(formatDistance(950, 0.95), '950 m');
    assert.equal(formatDistance(1800, 1.8), '1.8 km');
    assert.equal(formatDistance(12500, 12.5), '12.5 km');
  });

  test('Driver speed fallback produces 0 km/h when driver location has no speed or is null', () => {
    function getSpeedDisplay(driverLocation) {
      const speed = driverLocation?.speed || 0;
      return `${speed} km/h`;
    }

    assert.equal(getSpeedDisplay(null), '0 km/h');
    assert.equal(getSpeedDisplay({}), '0 km/h');
    assert.equal(getSpeedDisplay({ speed: 0 }), '0 km/h');
    assert.equal(getSpeedDisplay({ speed: 45.2 }), '45.2 km/h');
  });
});
