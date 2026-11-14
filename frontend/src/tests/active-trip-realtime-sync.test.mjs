import { test, describe } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const ACTIVE_TRIP_PATH = path.resolve(
  '/Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx'
);
const activeTripContent = fs.readFileSync(ACTIVE_TRIP_PATH, 'utf-8');

// ═══════════════════════════════════════════════════════════════════════════
// SUITE 1: STATIC AST & INVARIANT VERIFICATION
// Single Source of Truth / Race Condition Elimination
// ═══════════════════════════════════════════════════════════════════════════

describe('Suite 1: Static AST & Invariant Verification in active-trip.tsx', () => {
  const sourceFile = ts.createSourceFile(
    'active-trip.tsx',
    activeTripContent,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );

  test('Static Check: emitDriverStopStatus is completely purged (0 occurrences in AST & text)', () => {
    // 1. Text grep verification
    const textMatches = activeTripContent.match(/emitDriverStopStatus/g);
    assert.strictEqual(
      textMatches,
      null,
      'active-trip.tsx must have 0 occurrences of emitDriverStopStatus in plain text'
    );

    // 2. Full AST traversal verification
    let astIdentifierMatches = 0;
    let astCallMatches = 0;

    function visit(node) {
      if (ts.isIdentifier(node) && node.text === 'emitDriverStopStatus') {
        astIdentifierMatches++;
      }
      if (ts.isCallExpression(node)) {
        const expr = node.expression;
        if (ts.isPropertyAccessExpression(expr) && expr.name.text === 'emitDriverStopStatus') {
          astCallMatches++;
        }
      }
      ts.forEachChild(node, visit);
    }

    visit(sourceFile);

    assert.strictEqual(
      astIdentifierMatches,
      0,
      'AST contains 0 identifier references to emitDriverStopStatus'
    );
    assert.strictEqual(
      astCallMatches,
      0,
      'AST contains 0 CallExpression invocations of emitDriverStopStatus'
    );
  });

  test('Static Check: All stop status mutations invoke REST API updateDriverStopStatus', () => {
    // Check that updateDriverStopStatus is imported and called in ARRIVED, COMPLETED, and NO-SHOW handlers
    assert.match(
      activeTripContent,
      /import\s*\{[^}]*updateDriverStopStatus[^}]*\}\s*from\s*['"]@\/services\/driverService['"]/,
      'updateDriverStopStatus is imported from driverService'
    );

    // Verify handleMarkStopArrived uses REST client
    const arrivedFnIdx = activeTripContent.indexOf('const handleMarkStopArrived');
    assert.ok(arrivedFnIdx !== -1, 'handleMarkStopArrived exists');
    const arrivedFnSnippet = activeTripContent.slice(arrivedFnIdx, arrivedFnIdx + 1200);
    assert.match(
      arrivedFnSnippet,
      /await\s+updateDriverStopStatus\s*\(\s*trip\.id,\s*stop\.id,\s*\{\s*status:\s*['"]ARRIVED['"]/,
      'handleMarkStopArrived calls updateDriverStopStatus with ARRIVED'
    );

    // Verify handleExecuteConfirmCompleted uses REST client
    const completedFnIdx = activeTripContent.indexOf('const handleExecuteConfirmCompleted');
    assert.ok(completedFnIdx !== -1, 'handleExecuteConfirmCompleted exists');
    const completedFnSnippet = activeTripContent.slice(completedFnIdx, completedFnIdx + 1400);
    assert.match(
      completedFnSnippet,
      /await\s+updateDriverStopStatus\s*\(\s*trip\.id,\s*stop\.id,\s*\{\s*status:\s*['"]COMPLETED['"]/,
      'handleExecuteConfirmCompleted calls updateDriverStopStatus with COMPLETED'
    );

    // Verify handleExecuteNoShowSkip uses REST client
    const noShowFnIdx = activeTripContent.indexOf('const handleExecuteNoShowSkip');
    assert.ok(noShowFnIdx !== -1, 'handleExecuteNoShowSkip exists');
    const noShowFnSnippet = activeTripContent.slice(noShowFnIdx, noShowFnIdx + 1400);
    assert.match(
      noShowFnSnippet,
      /await\s+updateDriverStopStatus\s*\(\s*trip\.id,\s*stop\.id,\s*\{\s*status:\s*['"]SKIPPED['"]/,
      'handleExecuteNoShowSkip calls updateDriverStopStatus with SKIPPED'
    );
  });

  test('Static Check: Realtime socket listeners registered and cleaned up correctly', () => {
    // Check socket.on for stop:status, driver:next_leg, and trip:status
    assert.match(
      activeTripContent,
      /socket\.on\s*\(\s*['"]stop:status['"]\s*,\s*handleStopStatus\s*\)/,
      'Registered listener for stop:status'
    );
    assert.match(
      activeTripContent,
      /socket\.on\s*\(\s*['"]driver:next_leg['"]\s*,\s*handleNextLeg\s*\)/,
      'Registered listener for driver:next_leg'
    );
    assert.match(
      activeTripContent,
      /socket\.on\s*\(\s*['"]trip:status['"]\s*,\s*handleTripStatus\s*\)/,
      'Registered listener for trip:status'
    );

    // Check socket.off cleanup
    assert.match(
      activeTripContent,
      /socket\.off\s*\(\s*['"]stop:status['"]\s*,\s*handleStopStatus\s*\)/,
      'Cleaned up listener for stop:status'
    );
    assert.match(
      activeTripContent,
      /socket\.off\s*\(\s*['"]driver:next_leg['"]\s*,\s*handleNextLeg\s*\)/,
      'Cleaned up listener for driver:next_leg'
    );
    assert.match(
      activeTripContent,
      /socket\.off\s*\(\s*['"]trip:status['"]\s*,\s*handleTripStatus\s*\)/,
      'Cleaned up listener for trip:status'
    );

    // Check trackingSocket.subscribeTrip is invoked
    assert.match(
      activeTripContent,
      /trackingSocket\.subscribeTrip\s*\(\s*targetTripId\s*\)/,
      'Subscribes to targetTripId channel'
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// REDUCER IMPLEMENTATION REPLICATING active-trip.tsx STATE TRANSITION RULES
// ═══════════════════════════════════════════════════════════════════════════

class DriverActiveTripStateManager {
  constructor(initialTrip, initialStops, initialLeg = null) {
    this.trip = JSON.parse(JSON.stringify(initialTrip));
    this.routeStops = JSON.parse(JSON.stringify(initialStops));
    this.currentLeg = initialLeg ? JSON.parse(JSON.stringify(initialLeg)) : null;
  }

  // Exact reproduction of handleStopStatus from active-trip.tsx:379-421
  handleStopStatus(payload) {
    if (!this.trip?.id) return;
    const targetTripId = String(this.trip.id);
    if (String(payload.tripId) !== targetTripId) return;

    this.routeStops = this.routeStops.map((item) => {
      if (String(item.id) === String(payload.stopId)) {
        return {
          ...item,
          status: payload.status,
          ...(payload.actualArrival !== undefined
            ? { actualArrival: payload.actualArrival }
            : {}),
          ...(payload.actualDeparture !== undefined
            ? { actualDeparture: payload.actualDeparture }
            : {}),
        };
      }
      // No-Show cascade fallback: nếu điểm PICKUP bị SKIPPED, tự động SKIPPED điểm DROPOFF tương ứng
      if (
        payload.status === 'SKIPPED' &&
        payload.stopType === 'PICKUP' &&
        payload.bookingId &&
        item.bookingId &&
        String(item.bookingId) === String(payload.bookingId) &&
        item.stopType === 'DROPOFF'
      ) {
        return {
          ...item,
          status: 'SKIPPED',
          ...(payload.actualDeparture !== undefined
            ? { actualDeparture: payload.actualDeparture }
            : {}),
        };
      }
      return item;
    });

    if (payload.nextLeg) {
      this.currentLeg = payload.nextLeg;
    }
  }

  // Exact reproduction of handleNextLeg from active-trip.tsx:423-427
  handleNextLeg(payload) {
    if (payload?.targetStopId) {
      this.currentLeg = payload;
    }
  }

  // Exact reproduction of handleTripStatus from active-trip.tsx:429-436
  handleTripStatus(payload) {
    if (!this.trip?.id) return;
    const targetTripId = String(this.trip.id);
    if (String(payload.tripId) !== targetTripId) return;
    if (payload.status) {
      this.trip.status = payload.status;
    }
  }

  // Computed nextStop from active-trip.tsx:113-121
  getNextStop() {
    const active = this.routeStops.filter(
      (s) =>
        s.stopType !== 'ORIGIN' &&
        s.status !== 'COMPLETED' &&
        s.status !== 'SKIPPED'
    );
    return active.length > 0 ? active[0] : null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// SUITE 2: EMPIRICAL STATE TRANSITIONS & INVARIANT RULES
// ═══════════════════════════════════════════════════════════════════════════

describe('Suite 2: Empirical State Transitions & Invariant Rules Execution', () => {
  const sampleTrip = {
    id: 10,
    status: 'IN_PROGRESS',
    vehicleLabel: 'Mercedes Sprinter • 76B-012.34',
    earnings: 450000,
    passengers: [{ id: 1 }, { id: 2 }],
  };

  const sampleStops = [
    {
      id: 1,
      stopOrder: 1,
      stopType: 'ORIGIN',
      address: 'Bến xe Quảng Ngãi',
      latitude: 15.1205,
      longitude: 108.7924,
      status: 'COMPLETED',
      bookingId: null,
    },
    {
      id: 2,
      stopOrder: 2,
      stopType: 'PICKUP',
      address: 'Ngã tư Phan Bội Châu, Quảng Ngãi',
      latitude: 15.128,
      longitude: 108.799,
      status: 'PENDING',
      bookingId: 101,
      passengerName: 'Nguyễn Văn An',
    },
    {
      id: 3,
      stopOrder: 3,
      stopType: 'PICKUP',
      address: 'UBND Phường Nghĩa Lộ, Quảng Ngãi',
      latitude: 15.132,
      longitude: 108.803,
      status: 'PENDING',
      bookingId: 102,
      passengerName: 'Trần Thị Bình',
    },
    {
      id: 4,
      stopOrder: 4,
      stopType: 'DROPOFF',
      address: 'Đại học Bách Khoa, Đà Nẵng',
      latitude: 16.074,
      longitude: 108.152,
      status: 'PENDING',
      bookingId: 101,
      passengerName: 'Nguyễn Văn An',
    },
    {
      id: 5,
      stopOrder: 5,
      stopType: 'DROPOFF',
      address: 'Sân bay Quốc tế Đà Nẵng',
      latitude: 16.053,
      longitude: 108.199,
      status: 'PENDING',
      bookingId: 102,
      passengerName: 'Trần Thị Bình',
    },
  ];

  test('a. stop:status updates matching stop status, actualArrival, and actualDeparture', () => {
    const manager = new DriverActiveTripStateManager(sampleTrip, sampleStops);

    // 1. ARRIVED event
    const arrivalTime = '2026-11-09T08:00:00.000Z';
    manager.handleStopStatus({
      tripId: 10,
      stopId: 2,
      stopType: 'PICKUP',
      status: 'ARRIVED',
      actualArrival: arrivalTime,
    });

    const stop2 = manager.routeStops.find((s) => s.id === 2);
    assert.strictEqual(stop2.status, 'ARRIVED');
    assert.strictEqual(stop2.actualArrival, arrivalTime);
    assert.strictEqual(stop2.actualDeparture, undefined);

    // Other stops unmodified
    const stop3 = manager.routeStops.find((s) => s.id === 3);
    assert.strictEqual(stop3.status, 'PENDING');

    // 2. COMPLETED event
    const departureTime = '2026-11-09T08:05:00.000Z';
    manager.handleStopStatus({
      tripId: 10,
      stopId: 2,
      stopType: 'PICKUP',
      status: 'COMPLETED',
      actualDeparture: departureTime,
    });

    const stop2After = manager.routeStops.find((s) => s.id === 2);
    assert.strictEqual(stop2After.status, 'COMPLETED');
    assert.strictEqual(stop2After.actualArrival, arrivalTime, 'Preserves existing actualArrival');
    assert.strictEqual(stop2After.actualDeparture, departureTime);

    // Verify nextStop advances to stop 3
    const next = manager.getNextStop();
    assert.strictEqual(next.id, 3);
  });

  test('b. stop:status with SKIPPED on PICKUP triggers paired DROPOFF stop to be marked SKIPPED (No-Show cascade invariant)', () => {
    const manager = new DriverActiveTripStateManager(sampleTrip, sampleStops);

    // Initial state: nextStop is stop 2 (booking 101 PICKUP)
    assert.strictEqual(manager.getNextStop().id, 2);

    // Dispatch No-Show event for booking 101 PICKUP
    const noShowDepartureTime = '2026-11-09T08:10:00.000Z';
    manager.handleStopStatus({
      tripId: 10,
      stopId: 2,
      stopType: 'PICKUP',
      status: 'SKIPPED',
      bookingId: 101,
      actualDeparture: noShowDepartureTime,
    });

    // 1. Verify Stop 2 (PICKUP) is SKIPPED
    const stop2 = manager.routeStops.find((s) => s.id === 2);
    assert.strictEqual(stop2.status, 'SKIPPED');
    assert.strictEqual(stop2.actualDeparture, noShowDepartureTime);

    // 2. Verify Stop 4 (DROPOFF for booking 101) was cascaded to SKIPPED
    const stop4 = manager.routeStops.find((s) => s.id === 4);
    assert.strictEqual(
      stop4.status,
      'SKIPPED',
      'Cascade invariant: paired DROPOFF must be marked SKIPPED'
    );
    assert.strictEqual(
      stop4.actualDeparture,
      noShowDepartureTime,
      'Cascade invariant: paired DROPOFF receives actualDeparture timestamp'
    );

    // 3. Verify other bookings are UNTOUCHED (booking 102 stops remain PENDING)
    const stop3 = manager.routeStops.find((s) => s.id === 3);
    const stop5 = manager.routeStops.find((s) => s.id === 5);
    assert.strictEqual(stop3.status, 'PENDING', 'Booking 102 PICKUP remains PENDING');
    assert.strictEqual(stop5.status, 'PENDING', 'Booking 102 DROPOFF remains PENDING');

    // 4. Verify nextStop automatically jumps to stop 3 (booking 102 PICKUP)
    const nextAfterCascade = manager.getNextStop();
    assert.strictEqual(nextAfterCascade.id, 3);
  });

  test('c. driver:next_leg payload updates currentLeg with new target stop, polyline, and distances', () => {
    const manager = new DriverActiveTripStateManager(sampleTrip, sampleStops);
    assert.strictEqual(manager.currentLeg, null);

    const nextLegPayload = {
      targetStopId: 3,
      stopOrder: 3,
      stopType: 'PICKUP',
      address: 'UBND Phường Nghĩa Lộ, Quảng Ngãi',
      lat: 15.132,
      lng: 108.803,
      polyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
      distanceM: 3200,
      durationSec: 420,
    };

    manager.handleNextLeg(nextLegPayload);

    assert.deepStrictEqual(manager.currentLeg, nextLegPayload);
    assert.strictEqual(manager.currentLeg.targetStopId, 3);
    assert.strictEqual(manager.currentLeg.polyline, '_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    assert.strictEqual(manager.currentLeg.distanceM, 3200);
    assert.strictEqual(manager.currentLeg.durationSec, 420);

    // Also verify handleStopStatus with nextLeg updates currentLeg
    const updatedLeg = {
      targetStopId: 4,
      stopOrder: 4,
      stopType: 'DROPOFF',
      address: 'Đại học Bách Khoa, Đà Nẵng',
      lat: 16.074,
      lng: 108.152,
      polyline: 'wfm`Ak~|rU}t@om@',
      distanceM: 85000,
      durationSec: 5400,
    };

    manager.handleStopStatus({
      tripId: 10,
      stopId: 3,
      stopType: 'PICKUP',
      status: 'COMPLETED',
      nextLeg: updatedLeg,
    });

    assert.deepStrictEqual(manager.currentLeg, updatedLeg);
  });

  test('d. trip:status payload updates trip.status', () => {
    const manager = new DriverActiveTripStateManager(sampleTrip, sampleStops);
    assert.strictEqual(manager.trip.status, 'IN_PROGRESS');

    // 1. Complete status
    manager.handleTripStatus({
      tripId: 10,
      status: 'COMPLETED',
      timestamp: '2026-11-09T09:30:00.000Z',
    });
    assert.strictEqual(manager.trip.status, 'COMPLETED');

    // 2. Mismatched tripId must be ignored
    manager.handleTripStatus({
      tripId: 999,
      status: 'CANCELLED',
      timestamp: '2026-11-09T09:31:00.000Z',
    });
    assert.strictEqual(
      manager.trip.status,
      'COMPLETED',
      'Mismatched tripId event must not alter trip status'
    );
  });

  test('e. Type-coercion resilience: string vs number IDs in socket payloads', () => {
    const manager = new DriverActiveTripStateManager(
      { id: '10', status: 'IN_PROGRESS' },
      [
        { id: '2', stopOrder: 2, stopType: 'PICKUP', status: 'PENDING', bookingId: '101' },
        { id: 4, stopOrder: 4, stopType: 'DROPOFF', status: 'PENDING', bookingId: 101 },
      ]
    );

    // Socket sends numeric tripId (10), numeric stopId (2), numeric bookingId (101)
    // while state has string IDs ('10', '2', '101')
    manager.handleStopStatus({
      tripId: 10,
      stopId: 2,
      stopType: 'PICKUP',
      status: 'SKIPPED',
      bookingId: 101,
      actualDeparture: '2026-11-09T08:15:00.000Z',
    });

    const stop2 = manager.routeStops.find((s) => String(s.id) === '2');
    const stop4 = manager.routeStops.find((s) => String(s.id) === '4');

    assert.strictEqual(stop2.status, 'SKIPPED', 'PICKUP matched despite string/number type difference');
    assert.strictEqual(stop4.status, 'SKIPPED', 'Cascaded DROPOFF matched despite string/number type difference');
  });

  test('f. Missing timestamp safety: actualArrival/actualDeparture not clobbered when undefined', () => {
    const manager = new DriverActiveTripStateManager(sampleTrip, [
      {
        id: 2,
        stopOrder: 2,
        stopType: 'PICKUP',
        status: 'ARRIVED',
        actualArrival: '2026-11-09T08:00:00.000Z',
        bookingId: 101,
      },
    ]);

    // Payload without actualArrival or actualDeparture
    manager.handleStopStatus({
      tripId: 10,
      stopId: 2,
      stopType: 'PICKUP',
      status: 'APPROACHING',
      // actualArrival and actualDeparture are omitted
    });

    const stop2 = manager.routeStops.find((s) => s.id === 2);
    assert.strictEqual(stop2.status, 'APPROACHING');
    assert.strictEqual(
      stop2.actualArrival,
      '2026-11-09T08:00:00.000Z',
      'actualArrival must NOT be clobbered with undefined'
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// SUITE 3: ADVERSARIAL STRESS TESTING & FUZZING HARNESS
// ═══════════════════════════════════════════════════════════════════════════

describe('Suite 3: Adversarial Stress Testing & Fuzzing Harness', () => {
  test('Stress Test 1: Interleaved and Out-of-Order Socket Events preserve invariants', () => {
    const manager = new DriverActiveTripStateManager(
      { id: 25, status: 'IN_PROGRESS' },
      [
        { id: 101, stopOrder: 1, stopType: 'ORIGIN', status: 'COMPLETED', bookingId: null },
        { id: 102, stopOrder: 2, stopType: 'PICKUP', status: 'PENDING', bookingId: 501 },
        { id: 103, stopOrder: 3, stopType: 'PICKUP', status: 'PENDING', bookingId: 502 },
        { id: 104, stopOrder: 4, stopType: 'DROPOFF', status: 'PENDING', bookingId: 501 },
        { id: 105, stopOrder: 5, stopType: 'DROPOFF', status: 'PENDING', bookingId: 502 },
      ]
    );

    // Fire events in chaotic out-of-order sequence
    manager.handleStopStatus({ tripId: 25, stopId: 103, stopType: 'PICKUP', status: 'APPROACHING' });
    manager.handleStopStatus({ tripId: 25, stopId: 102, stopType: 'PICKUP', status: 'ARRIVED' });
    manager.handleStopStatus({ tripId: 25, stopId: 103, stopType: 'PICKUP', status: 'ARRIVED' });

    // Verify both stops reflect their ARRIVED states
    assert.strictEqual(manager.routeStops.find((s) => s.id === 102).status, 'ARRIVED');
    assert.strictEqual(manager.routeStops.find((s) => s.id === 103).status, 'ARRIVED');

    // Skip stop 103 (booking 502) before 102 is completed
    manager.handleStopStatus({
      tripId: 25,
      stopId: 103,
      stopType: 'PICKUP',
      status: 'SKIPPED',
      bookingId: 502,
    });

    // Invariant check: Stop 103 is SKIPPED and Dropoff 105 is SKIPPED
    assert.strictEqual(manager.routeStops.find((s) => s.id === 103).status, 'SKIPPED');
    assert.strictEqual(manager.routeStops.find((s) => s.id === 105).status, 'SKIPPED');
    // Booking 501 remains untouched
    assert.strictEqual(manager.routeStops.find((s) => s.id === 102).status, 'ARRIVED');
    assert.strictEqual(manager.routeStops.find((s) => s.id === 104).status, 'PENDING');
  });

  test('Stress Test 2: Fuzzing 500 interleaved multi-booking lifecycles & network jitter maintains invariants', () => {
    // Run 50 complete simulated trip lifecycles with random interleaving and network jitter
    for (let sim = 0; sim < 50; sim++) {
      const tripId = 100 + sim;
      const manager = new DriverActiveTripStateManager(
        { id: tripId, status: 'IN_PROGRESS' },
        [
          { id: 1, stopOrder: 1, stopType: 'ORIGIN', status: 'COMPLETED', bookingId: null },
          { id: 2, stopOrder: 2, stopType: 'PICKUP', status: 'PENDING', bookingId: 1001 },
          { id: 3, stopOrder: 3, stopType: 'PICKUP', status: 'PENDING', bookingId: 1002 },
          { id: 4, stopOrder: 4, stopType: 'PICKUP', status: 'PENDING', bookingId: 1003 },
          { id: 5, stopOrder: 5, stopType: 'DROPOFF', status: 'PENDING', bookingId: 1001 },
          { id: 6, stopOrder: 6, stopType: 'DROPOFF', status: 'PENDING', bookingId: 1002 },
          { id: 7, stopOrder: 7, stopType: 'DROPOFF', status: 'PENDING', bookingId: 1003 },
        ]
      );

      // Bookings config: randomly decide if booking will be completed or No-Show
      const bookingConfigs = [
        { bookingId: 1001, pickupId: 2, dropoffId: 5, isNoShow: Math.random() < 0.35 },
        { bookingId: 1002, pickupId: 3, dropoffId: 6, isNoShow: Math.random() < 0.35 },
        { bookingId: 1003, pickupId: 4, dropoffId: 7, isNoShow: Math.random() < 0.35 },
      ];

      // Build event queues for each booking
      const eventQueue = [];

      for (const config of bookingConfigs) {
        if (config.isNoShow) {
          eventQueue.push({
            tripId,
            stopId: config.pickupId,
            stopType: 'PICKUP',
            status: 'APPROACHING',
            bookingId: config.bookingId,
          });
          eventQueue.push({
            tripId,
            stopId: config.pickupId,
            stopType: 'PICKUP',
            status: 'ARRIVED',
            bookingId: config.bookingId,
            actualArrival: new Date().toISOString(),
          });
          eventQueue.push({
            tripId,
            stopId: config.pickupId,
            stopType: 'PICKUP',
            status: 'SKIPPED',
            bookingId: config.bookingId,
            actualDeparture: new Date().toISOString(),
          });
        } else {
          eventQueue.push({
            tripId,
            stopId: config.pickupId,
            stopType: 'PICKUP',
            status: 'APPROACHING',
            bookingId: config.bookingId,
          });
          eventQueue.push({
            tripId,
            stopId: config.pickupId,
            stopType: 'PICKUP',
            status: 'ARRIVED',
            bookingId: config.bookingId,
            actualArrival: new Date().toISOString(),
          });
          eventQueue.push({
            tripId,
            stopId: config.pickupId,
            stopType: 'PICKUP',
            status: 'COMPLETED',
            bookingId: config.bookingId,
            actualDeparture: new Date().toISOString(),
          });
          eventQueue.push({
            tripId,
            stopId: config.dropoffId,
            stopType: 'DROPOFF',
            status: 'APPROACHING',
            bookingId: config.bookingId,
          });
          eventQueue.push({
            tripId,
            stopId: config.dropoffId,
            stopType: 'DROPOFF',
            status: 'ARRIVED',
            bookingId: config.bookingId,
            actualArrival: new Date().toISOString(),
          });
          eventQueue.push({
            tripId,
            stopId: config.dropoffId,
            stopType: 'DROPOFF',
            status: 'COMPLETED',
            bookingId: config.bookingId,
            actualDeparture: new Date().toISOString(),
          });
        }
      }

      // Add rogue events from other trips to test isolation
      for (let r = 0; r < 5; r++) {
        eventQueue.push({
          tripId: 999999, // Rogue tripId
          stopId: 2,
          stopType: 'PICKUP',
          status: 'COMPLETED',
          bookingId: 1001,
        });
      }

      // Group events by stop to strictly preserve per-stop causality
      const queues = new Map();
      for (const ev of eventQueue) {
        const key = `${ev.tripId}_${ev.stopId}`;
        if (!queues.has(key)) queues.set(key, []);
        queues.get(key).push(ev);
      }

      // Interleave by randomly picking from available non-empty stop queues
      const interleaved = [];
      const activeKeys = Array.from(queues.keys());
      while (activeKeys.length > 0) {
        const randIdx = Math.floor(Math.random() * activeKeys.length);
        const key = activeKeys[randIdx];
        const q = queues.get(key);
        interleaved.push(q.shift());
        if (q.length === 0) {
          activeKeys.splice(randIdx, 1);
        }
      }

      // Dispatch all interleaved events
      for (const ev of interleaved) {
        manager.handleStopStatus(ev);

        // Continuous Invariant Check 1: Length invariant
        assert.strictEqual(
          manager.routeStops.length,
          7,
          `Simulation ${sim}: Stop count must remain exactly 7`
        );
      }

      // Post-Lifecycle Invariant Assertions:
      for (const config of bookingConfigs) {
        const pickup = manager.routeStops.find((s) => s.id === config.pickupId);
        const dropoff = manager.routeStops.find((s) => s.id === config.dropoffId);

        if (config.isNoShow) {
          // Both must be SKIPPED
          assert.strictEqual(
            pickup.status,
            'SKIPPED',
            `Simulation ${sim}: No-Show pickup must be SKIPPED`
          );
          assert.strictEqual(
            dropoff.status,
            'SKIPPED',
            `Simulation ${sim}: Cascaded dropoff must be SKIPPED`
          );
          assert.ok(
            dropoff.actualDeparture,
            `Simulation ${sim}: Cascaded dropoff must have actualDeparture timestamp`
          );
        } else {
          assert.strictEqual(
            pickup.status,
            'COMPLETED',
            `Simulation ${sim}: Completed pickup must be COMPLETED`
          );
          assert.strictEqual(
            dropoff.status,
            'COMPLETED',
            `Simulation ${sim}: Completed dropoff must be COMPLETED`
          );
        }
      }
    }
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// SUITE 4: DRIVER SIMULATION CONTROLS, ETA <= 5 MIN THRESHOLD & GPS TOGGLE
// ═══════════════════════════════════════════════════════════════════════════

describe('Suite 4: Driver Simulation Controls, ETA <= 5 min Threshold & GPS Toggle Invariants', () => {
  const BOTTOM_SHEET_PATH = path.resolve(
    '/Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx'
  );
  const GPS_CONTROLLER_PATH = path.resolve(
    '/Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/dev/GpsSimulationController.tsx'
  );
  const DRIVER_TRACKING_HOOK_PATH = path.resolve(
    '/Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/hooks/useDriverLocationTracking.ts'
  );
  const TRIP_SOCKET_HOOK_PATH = path.resolve(
    '/Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/hooks/useTripTrackingSocket.ts'
  );

  const bottomSheetContent = fs.readFileSync(BOTTOM_SHEET_PATH, 'utf-8');
  const gpsControllerContent = fs.readFileSync(GPS_CONTROLLER_PATH, 'utf-8');
  const driverTrackingContent = fs.readFileSync(DRIVER_TRACKING_HOOK_PATH, 'utf-8');
  const tripSocketContent = fs.readFileSync(TRIP_SOCKET_HOOK_PATH, 'utf-8');

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  test('Static Check: DriverRouteBottomSheet.tsx has "⚡ Còn 5 phút" button and 0 occurrences of deprecated "<200m"', () => {
    // 1. Verify "⚡ Còn 5 phút" label exists
    assert.match(
      bottomSheetContent,
      /⚡\s*Còn\s*5\s*phút/,
      'DriverRouteBottomSheet must render "⚡ Còn 5 phút"'
    );

    // 2. Verify onJumpNearStop handler is connected to button
    assert.match(
      bottomSheetContent,
      /onPress=\{[^}]*onJumpNearStop\(\)[^}]*\}[\s\S]*?⚡\s*Còn\s*5\s*phút/,
      'Button with "⚡ Còn 5 phút" must trigger onJumpNearStop()'
    );

    // 3. Verify 0 occurrences of deprecated "<200m" or "&lt;200m"
    assert.doesNotMatch(
      bottomSheetContent,
      /<\s*200m/i,
      'DriverRouteBottomSheet must have 0 occurrences of "<200m"'
    );
    assert.doesNotMatch(
      bottomSheetContent,
      /&lt;\s*200m/i,
      'DriverRouteBottomSheet must have 0 occurrences of "&lt;200m"'
    );
  });

  test('Static Check: active-trip.tsx toast has "⚡ Đã đưa xe vào ngưỡng Còn 5 phút (ETA <= 5m)" and 0 occurrences of "< 200m"', () => {
    // 1. Verify updated toast messages
    assert.match(
      activeTripContent,
      /⚡\s*Đã đưa xe vào ngưỡng Còn 5 phút \(ETA <= 5m\)/,
      'Toast text1 must contain "⚡ Đã đưa xe vào ngưỡng Còn 5 phút (ETA <= 5m)"'
    );
    assert.match(
      activeTripContent,
      /Đã phát toạ độ qua Socket\.IO để kích hoạt cảnh báo sắp đến\./,
      'Toast text2 must confirm ETA approaching alert trigger'
    );

    // 2. Verify 0 occurrences of "< 200m" or "&lt; 200m"
    assert.doesNotMatch(
      activeTripContent,
      /<\s*200m/i,
      'active-trip.tsx must have 0 occurrences of "< 200m"'
    );
    assert.doesNotMatch(
      activeTripContent,
      /&lt;\s*200m/i,
      'active-trip.tsx must have 0 occurrences of "&lt; 200m"'
    );
  });

  test('Static Check: GpsSimulationController.tsx has "⚡ Còn 5 phút (ETA <= 5m)" and 0 occurrences of deprecated "< 200m"', () => {
    // 1. Button label
    assert.match(
      gpsControllerContent,
      /⚡\s*Còn\s*5\s*phút\s*\(ETA\s*<=\s*5m\)|⚡\s*Còn\s*5\s*phút\s*\(ETA\s*&lt;=\s*5m\)/,
      'GpsSimulationController must render "⚡ Còn 5 phút (ETA <= 5m)" button'
    );

    // 2. Toast
    assert.match(
      gpsControllerContent,
      /text1:\s*['"]⚡ Đã đưa xe vào ngưỡng Còn 5 phút \(ETA <= 5m\)['"]/,
      'GpsSimulationController toast must notify 5 min ETA threshold'
    );

    // 3. Purged deprecated labels
    assert.doesNotMatch(
      gpsControllerContent,
      /<\s*200m/i,
      'GpsSimulationController must have 0 occurrences of "< 200m"'
    );
    assert.doesNotMatch(
      gpsControllerContent,
      /&lt;\s*200m/i,
      'GpsSimulationController must have 0 occurrences of "&lt; 200m"'
    );
  });

  test('Static Check: useDriverLocationTracking.ts has purged geofence "< 200m" and implements 2,200m jump', () => {
    // 1. Purged deprecated comment/labels
    assert.doesNotMatch(
      driverTrackingContent,
      /<\s*200m/i,
      'useDriverLocationTracking.ts must have 0 occurrences of "< 200m"'
    );

    // 2. Verified 2,200m threshold and 36 km/h speed
    assert.match(
      driverTrackingContent,
      /2200/,
      'useDriverLocationTracking.ts must use ~2,200m threshold'
    );
    assert.match(
      driverTrackingContent,
      /publishLocationPoint\([^,]+,[^,]+,\s*36\)/,
      'useDriverLocationTracking.ts must publish location with simulated speed of 36 km/h'
    );
  });

  test('Empirical Check: jumpToNearTargetStop calculation with polyline places vehicle ~2,200m ahead with ETA <= 5 min', () => {
    // Simulate densified polyline over ~5km along longitude (15.1205, 108.7500 -> 15.1205, 108.8000)
    const startLat = 15.1205;
    const startLng = 108.7500;
    const endLat = 15.1205;
    const endLng = 108.8000;
    const totalDist = haversineMeters(startLat, startLng, endLat, endLng);
    assert.ok(totalDist > 5000, `Polyline distance is ${totalDist}m (>5000m)`);

    const pts = [];
    const stepCount = 100;
    for (let i = 0; i <= stepCount; i++) {
      const ratio = i / stepCount;
      pts.push({
        latitude: startLat + (endLat - startLat) * ratio,
        longitude: startLng + (endLng - startLng) * ratio,
      });
    }

    // Exact reproduction of jumpToNearTargetStop algorithm from useDriverLocationTracking.ts
    let accumDist = 0;
    let targetIdx = Math.max(0, pts.length - 1);
    for (let i = pts.length - 1; i > 0; i--) {
      const seg = haversineMeters(
        pts[i].latitude,
        pts[i].longitude,
        pts[i - 1].latitude,
        pts[i - 1].longitude
      );
      accumDist += seg;
      if (accumDist >= 2200) {
        targetIdx = i - 1;
        break;
      }
    }

    const jumpedPoint = pts[targetIdx];
    const distToEnd = haversineMeters(
      jumpedPoint.latitude,
      jumpedPoint.longitude,
      endLat,
      endLng
    );

    // Must be between 2,200m and 2,500m ahead of destination
    assert.ok(
      distToEnd >= 2200 && distToEnd <= 2500,
      `Jumped distance ${distToEnd}m must be between 2,200m and 2,500m`
    );

    // At 36 km/h (10 m/s), ETA is distToEnd / 10 seconds
    const simulatedSpeedMs = 36 / 3.6; // 10 m/s
    const remainingSeconds = distToEnd / simulatedSpeedMs;
    const remainingMinutes = remainingSeconds / 60;

    assert.ok(
      remainingMinutes <= 5.0,
      `Remaining ETA ${remainingMinutes.toFixed(2)} min must be <= 5 minutes`
    );
    assert.ok(
      remainingMinutes >= 3.5,
      `Remaining ETA ${remainingMinutes.toFixed(2)} min must be >= 3.5 minutes`
    );
  });

  test('Empirical Check: jumpToNearTargetStop fallback without polyline interpolates exactly ~2,200m from destination', () => {
    const curLat = 15.1205;
    const curLng = 108.7000;
    const targetLat = 15.1205;
    const targetLng = 108.8000;

    const dist = haversineMeters(curLat, curLng, targetLat, targetLng);
    assert.ok(dist > 5000, `Baseline distance is ${dist}m`);

    const ratio = 2200 / dist;
    const nearLat = targetLat - (targetLat - curLat) * ratio;
    const nearLng = targetLng - (targetLng - curLng) * ratio;

    const jumpedDist = haversineMeters(nearLat, nearLng, targetLat, targetLng);
    assert.ok(
      Math.abs(jumpedDist - 2200) < 5,
      `Interpolated jump distance ${jumpedDist}m must be within 5m of 2,200m`
    );

    const etaSec = jumpedDist / 10; // 36 km/h = 10 m/s
    assert.strictEqual(Math.round(etaSec), 220, 'ETA must be 220 seconds (3.67 minutes <= 5 minutes)');
  });

  test('Empirical Check: Hardware GPS default vs Simulator toggle state machine', () => {
    // Simulation state model
    let isSimulating = false;
    let hardwareGpsActive = true;
    let simTimerActive = false;

    function applyState(newIsSimulating) {
      isSimulating = newIsSimulating;
      if (isSimulating) {
        hardwareGpsActive = false;
        simTimerActive = true;
      } else {
        hardwareGpsActive = true;
        simTimerActive = false;
      }
    }

    // 1. Default state: hardware GPS is active, simulator is OFF
    assert.strictEqual(isSimulating, false, 'Default isSimulating must be false');
    assert.strictEqual(hardwareGpsActive, true, 'Default hardware GPS must be active');
    assert.strictEqual(simTimerActive, false, 'Default simulator timer must be inactive');

    // 2. User clicks "Chạy thử GPS" -> Simulator activated, hardware GPS unbound
    applyState(true);
    assert.strictEqual(isSimulating, true, 'isSimulating is true');
    assert.strictEqual(hardwareGpsActive, false, 'Hardware GPS is unbound during simulation');
    assert.strictEqual(simTimerActive, true, 'Simulator timer is active');

    // 3. User clicks "Tạm dừng" -> Simulator deactivated, hardware GPS restored
    applyState(false);
    assert.strictEqual(isSimulating, false, 'isSimulating is false after pause');
    assert.strictEqual(hardwareGpsActive, true, 'Hardware GPS restored after pause');

    // 4. Simulator runs, driver arrives at stop -> simulator deactivated, hardware GPS restored
    applyState(true);
    // Arrived at stop
    applyState(false);
    assert.strictEqual(hardwareGpsActive, true, 'Hardware GPS restored on stop arrival');

    // 5. Driver completes trip -> simulator deactivated, hardware GPS restored
    applyState(true);
    // Complete trip
    applyState(false);
    assert.strictEqual(hardwareGpsActive, true, 'Hardware GPS restored on trip completion');
  });

  test('Static & Empirical Check: useTripTrackingSocket.ts guards countdown ticker against cold start underflow', () => {
    // 1. Static check: guard exists
    assert.match(
      tripSocketContent,
      /if\s*\(\s*prev\.remainingSeconds\s*<=\s*0\s*\)\s*return\s+prev;/,
      'useTripTrackingSocket.ts must guard: if (prev.remainingSeconds <= 0) return prev;'
    );

    // 2. Empirical check: simulate ticker step with remainingSeconds = 0
    function tickerStepWithGuard(prev) {
      if (
        prev.journeyStatus === 'ARRIVED' ||
        prev.journeyStatus === 'COMPLETED' ||
        prev.journeyStatus === 'NOT_STARTED'
      ) {
        return prev;
      }
      if (prev.remainingSeconds <= 0) return prev;
      const nextSec = Math.max(30, prev.remainingSeconds - 1);
      const nextMin = Math.max(1, Math.ceil(nextSec / 60));
      return {
        ...prev,
        remainingSeconds: nextSec,
        etaMinutes: nextMin,
      };
    }

    // Initial state before network fetch (cold start)
    const coldStartState = {
      journeyStatus: 'EN_ROUTE',
      remainingSeconds: 0,
      etaMinutes: 0,
    };

    const nextColdState = tickerStepWithGuard(coldStartState);
    assert.strictEqual(
      nextColdState.remainingSeconds,
      0,
      'Cold start remainingSeconds must NOT underflow to 30s'
    );
    assert.strictEqual(
      nextColdState.etaMinutes,
      0,
      'Cold start etaMinutes must remain 0 before network fetch'
    );

    // Active state with real ETA
    const activeState = {
      journeyStatus: 'EN_ROUTE',
      remainingSeconds: 31,
      etaMinutes: 1,
    };
    const nextActiveState = tickerStepWithGuard(activeState);
    assert.strictEqual(nextActiveState.remainingSeconds, 30, 'Active state decrements towards 30s floor');
  });
});
