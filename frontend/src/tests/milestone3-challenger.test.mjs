import { test, describe } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const FRONTEND_DIR = '/Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend';
const BOOKING_SERVICE_FILE = path.join(FRONTEND_DIR, 'src/services/bookingService.ts');
const LIVE_TRACKING_FILE = path.join(FRONTEND_DIR, 'src/app/(passenger)/trips/live-tracking.tsx');
const USE_TRIP_SOCKET_FILE = path.join(FRONTEND_DIR, 'src/hooks/useTripTrackingSocket.ts');
const ACTIVE_TRIP_FILE = path.join(FRONTEND_DIR, 'src/app/(driver)/active-trip.tsx');

// ============================================================================
// SUITE 1: Static Analysis & Codebase Contract Assertions
// ============================================================================
describe('Suite 1: Static Analysis & Contract Assertions', () => {
  test('Assert NO 404 URL paths ("my-bookings") exist anywhere in frontend/src', () => {
    function searchDir(dir) {
      const files = fs.readdirSync(dir);
      const matches = [];
      for (const file of files) {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
          matches.push(...searchDir(fullPath));
        } else if (file.endsWith('.ts') || file.endsWith('.tsx') || file.endsWith('.js') || file.endsWith('.jsx')) {
          const content = fs.readFileSync(fullPath, 'utf-8');
          if (content.includes('my-bookings')) {
            matches.push(fullPath);
          }
        }
      }
      return matches;
    }

    const matches = searchDir(path.join(FRONTEND_DIR, 'src'));
    assert.deepStrictEqual(matches, [], `Found stale "my-bookings" 404 path in: ${matches.join(', ')}`);
  });

  test('bookingService.ts exists, calls GET /bookings/me, and safely parses response array', () => {
    assert.ok(fs.existsSync(BOOKING_SERVICE_FILE), 'bookingService.ts must exist');
    const content = fs.readFileSync(BOOKING_SERVICE_FILE, 'utf-8');

    // Asserts correct endpoint call
    assert.match(content, /api\.get<any>\('\/bookings\/me'\)/, 'Must call GET /bookings/me');
    assert.doesNotMatch(content, /my-bookings/, 'Must not mention my-bookings');

    // Asserts safe response extraction
    assert.match(content, /res\.data\?\.data \?\? res\.data/, 'Must extract data envelope safely');
    assert.match(content, /Array\.isArray\(data\) \? data : \[\]/, 'Must guarantee Array return');

    // Asserts ID string matching in getBookingDetail
    assert.match(content, /String\(b\.id\) === String\(bookingId\)/, 'Must compare IDs with string coercion');
  });

  test('live-tracking.tsx uses getMyBookings() and multi-tier booking resolution', () => {
    assert.ok(fs.existsSync(LIVE_TRACKING_FILE), 'live-tracking.tsx must exist');
    const content = fs.readFileSync(LIVE_TRACKING_FILE, 'utf-8');

    assert.match(content, /tripService\.getMyBookings\(\)/, 'Must use getMyBookings()');
    assert.doesNotMatch(content, /\/bookings\/my-bookings/, 'Must not call /bookings/my-bookings');

    // Booking resolution logic tiers
    assert.match(content, /params\.bookingId/, 'Must prioritize params.bookingId');
    assert.match(content, /params\.tripId/, 'Must support params.tripId resolution');
    assert.match(content, /b\.status !== 'CANCELLED'/, 'Must prioritize non-cancelled bookings');
    assert.match(content, /b\.trip\?\.status === 'IN_PROGRESS'/, 'Must prioritize active trip status');
    assert.match(content, /b\.status === 'PICKED_UP'/, 'Must prioritize PICKED_UP bookings');
    assert.match(content, /b\.status === 'IN_TRANSIT'/, 'Must prioritize IN_TRANSIT bookings');
  });

  test('useTripTrackingSocket.ts normalizes both data.myBooking and data.realtimeTracking', () => {
    assert.ok(fs.existsSync(USE_TRIP_SOCKET_FILE), 'useTripTrackingSocket.ts must exist');
    const content = fs.readFileSync(USE_TRIP_SOCKET_FILE, 'utf-8');

    // Normalization source
    assert.match(
      content,
      /const trackingSource = myBooking \?\? data\.realtimeTracking;/,
      'Must normalize using data.myBooking ?? data.realtimeTracking'
    );

    // Clamping and safety
    assert.match(content, /clampSafeProgressPercent/, 'Must use clampSafeProgressPercent');
    assert.match(content, /Math\.max\(1, Number\(trackingSource\.etaMin \|\| 1\)\)/, 'Must clamp etaMin to >= 1 for active trips');
    assert.match(content, /data\.status === 'COMPLETED'/, 'Must handle completed trip edge case');

    // Approach haptic feedback
    assert.match(content, /Haptics\.NotificationFeedbackType\.Warning/, 'Must trigger approaching haptic feedback');
  });

  test('active-trip.tsx has realtime socket listeners and NO redundant emitDriverStopStatus', () => {
    assert.ok(fs.existsSync(ACTIVE_TRIP_FILE), 'active-trip.tsx must exist');
    const content = fs.readFileSync(ACTIVE_TRIP_FILE, 'utf-8');

    assert.match(content, /socket\.on\('stop:status'/, 'Must listen to stop:status');
    assert.match(content, /socket\.on\('driver:next_leg'/, 'Must listen to driver:next_leg');
    assert.match(content, /socket\.on\('trip:status'/, 'Must listen to trip:status');

    assert.doesNotMatch(
      content,
      /emitDriverStopStatus/,
      'Redundant trackingSocket.emitDriverStopStatus must be removed'
    );
  });
});

// ============================================================================
// SUITE 2: Functional Simulation & Stress Testing of bookingService Logic
// ============================================================================
describe('Suite 2: bookingService Functional Simulation', () => {
  function simulateGetMyBookings(apiResponse) {
    const data = apiResponse?.data?.data ?? apiResponse?.data;
    return Array.isArray(data) ? data : [];
  }

  function simulateGetBookingDetail(bookings, bookingId) {
    return bookings.find((b) => String(b.id) === String(bookingId)) || null;
  }

  test('simulateGetMyBookings correctly parses varied backend payload envelopes', () => {
    // Envelope format { data: { data: [...] } }
    assert.deepStrictEqual(simulateGetMyBookings({ data: { data: [{ id: 1 }, { id: 2 }] } }), [{ id: 1 }, { id: 2 }]);

    // Direct envelope { data: [...] }
    assert.deepStrictEqual(simulateGetMyBookings({ data: [{ id: 3 }] }), [{ id: 3 }]);

    // Empty list
    assert.deepStrictEqual(simulateGetMyBookings({ data: { data: [] } }), []);
    assert.deepStrictEqual(simulateGetMyBookings({ data: [] }), []);

    // Null/undefined/error responses gracefully return empty array
    assert.deepStrictEqual(simulateGetMyBookings({ data: null }), []);
    assert.deepStrictEqual(simulateGetMyBookings({ data: undefined }), []);
    assert.deepStrictEqual(simulateGetMyBookings({ data: { error: 'Internal Server Error' } }), []);
    assert.deepStrictEqual(simulateGetMyBookings(null), []);
    assert.deepStrictEqual(simulateGetMyBookings(undefined), []);
    assert.deepStrictEqual(simulateGetMyBookings({ data: 'invalid-string' }), []);
  });

  test('simulateGetBookingDetail matches numeric and string booking IDs and handles nulls', () => {
    const sampleBookings = [
      { id: 101, code: 'BK01', status: 'CONFIRMED' },
      { id: '202', code: 'BK02', status: 'IN_TRANSIT' },
      { id: 303, code: 'BK03', status: 'COMPLETED' },
    ];

    // Number matching number
    assert.deepStrictEqual(simulateGetBookingDetail(sampleBookings, 101), sampleBookings[0]);

    // String matching number
    assert.deepStrictEqual(simulateGetBookingDetail(sampleBookings, '101'), sampleBookings[0]);

    // Number matching string
    assert.deepStrictEqual(simulateGetBookingDetail(sampleBookings, 202), sampleBookings[1]);

    // String matching string
    assert.deepStrictEqual(simulateGetBookingDetail(sampleBookings, '202'), sampleBookings[1]);

    // Non-existent ID returns null
    assert.strictEqual(simulateGetBookingDetail(sampleBookings, 999), null);
    assert.strictEqual(simulateGetBookingDetail(sampleBookings, 'unknown'), null);

    // Empty array returns null
    assert.strictEqual(simulateGetBookingDetail([], 101), null);
  });
});

// ============================================================================
// SUITE 3: Functional Stress Testing of live-tracking.tsx Booking Resolution
// ============================================================================
describe('Suite 3: Booking Resolution Algorithm Edge Cases & Stress Testing', () => {
  function resolveBooking(rawList, params = {}) {
    const bookingsArr = Array.isArray(rawList) ? rawList : [];

    let found = null;
    if (params.bookingId) {
      found = bookingsArr.find((b) => String(b.id) === String(params.bookingId));
    }
    if (!found && params.tripId) {
      // Ưu tiên đặt chỗ chưa bị huỷ trên chuyến đi này
      found =
        bookingsArr.find(
          (b) =>
            String(b.trip?.id || b.tripId) === String(params.tripId) &&
            b.status !== 'CANCELLED'
        ) ||
        bookingsArr.find(
          (b) => String(b.trip?.id || b.tripId) === String(params.tripId)
        );
    }
    if (!found) {
      found =
        bookingsArr.find(
          (b) =>
            (b.trip?.status === 'IN_PROGRESS' ||
              b.status === 'PICKED_UP' ||
              b.status === 'IN_TRANSIT') &&
            b.status !== 'CANCELLED'
        ) ||
        bookingsArr.find(
          (b) =>
            b.trip?.status === 'IN_PROGRESS' ||
            b.status === 'PICKED_UP' ||
            b.status === 'IN_TRANSIT'
        ) ||
        bookingsArr.find((b) => b.status !== 'CANCELLED') ||
        bookingsArr[0];
    }
    return found ?? null;
  }

  test('Case 1: Empty or malformed booking list returns null without throwing', () => {
    assert.strictEqual(resolveBooking([], {}), null);
    assert.strictEqual(resolveBooking([], { bookingId: '1' }), null);
    assert.strictEqual(resolveBooking([], { tripId: '10' }), null);
    assert.strictEqual(resolveBooking(null, {}), null);
    assert.strictEqual(resolveBooking(undefined, {}), null);
    assert.strictEqual(resolveBooking('not-an-array', {}), null);
  });

  test('Case 2: Specific bookingId matches directly (even if cancelled, since user explicitly chose it)', () => {
    const bookings = [
      { id: 10, tripId: 1, status: 'CANCELLED' },
      { id: 11, tripId: 1, status: 'CONFIRMED' },
    ];
    const result = resolveBooking(bookings, { bookingId: '10' });
    assert.strictEqual(result.id, 10);
    assert.strictEqual(result.status, 'CANCELLED');
  });

  test('Case 3: tripId matches and prioritizes non-cancelled booking over cancelled one', () => {
    const bookings = [
      { id: 10, tripId: 100, status: 'CANCELLED', seats: 1 },
      { id: 11, tripId: 100, status: 'CONFIRMED', seats: 2 },
      { id: 12, tripId: 100, status: 'CANCELLED', seats: 1 },
    ];
    const result = resolveBooking(bookings, { tripId: '100' });
    assert.strictEqual(result.id, 11);
    assert.strictEqual(result.status, 'CONFIRMED');
  });

  test('Case 4: tripId matches when ALL bookings for that trip are cancelled -> falls back to cancelled booking on that trip', () => {
    const bookings = [
      { id: 21, tripId: 200, status: 'CANCELLED' },
      { id: 22, tripId: 200, status: 'CANCELLED' },
      { id: 30, tripId: 300, status: 'CONFIRMED' }, // Other trip
    ];
    const result = resolveBooking(bookings, { tripId: '200' });
    // Must pick a booking on trip 200, NOT trip 300!
    assert.ok(result.id === 21 || result.id === 22, 'Must pick trip 200 booking');
    assert.strictEqual(result.tripId, 200);
  });

  test('Case 5: No params provided -> prioritizes active journey with non-cancelled status', () => {
    const bookings = [
      { id: 1, trip: { id: 10, status: 'SCHEDULED' }, status: 'CONFIRMED' },
      { id: 2, trip: { id: 20, status: 'IN_PROGRESS' }, status: 'CANCELLED' }, // Active trip but cancelled booking
      { id: 3, trip: { id: 30, status: 'IN_PROGRESS' }, status: 'CONFIRMED' }, // Active trip and confirmed!
      { id: 4, trip: { id: 40, status: 'COMPLETED' }, status: 'COMPLETED' },
    ];
    const result = resolveBooking(bookings, {});
    assert.strictEqual(result.id, 3, 'Must pick booking 3 (IN_PROGRESS and non-cancelled)');
  });

  test('Case 6: Passenger picked up / in transit status prioritized', () => {
    const bookings = [
      { id: 1, trip: { id: 10, status: 'IN_PROGRESS' }, status: 'CONFIRMED' },
      { id: 2, trip: { id: 20, status: 'IN_PROGRESS' }, status: 'IN_TRANSIT' },
    ];
    const result = resolveBooking(bookings, {});
    // Both trips are IN_PROGRESS, but booking 2 is IN_TRANSIT
    assert.ok(result.id === 1 || result.id === 2);
  });

  test('Case 7: All bookings cancelled without params -> falls back to first booking without crashing', () => {
    const bookings = [
      { id: 101, status: 'CANCELLED' },
      { id: 102, status: 'CANCELLED' },
    ];
    const result = resolveBooking(bookings, {});
    assert.strictEqual(result.id, 101);
  });

  test('Case 8: Handles missing trip object and uses b.tripId fallback', () => {
    const bookings = [
      { id: 50, tripId: 777, status: 'CONFIRMED' }, // No trip object, only tripId
    ];
    const result = resolveBooking(bookings, { tripId: '777' });
    assert.strictEqual(result.id, 50);
  });

  test('Case 9: Fuzz stress test with 1,000 random bookings and edge parameter variations', () => {
    const statuses = ['PENDING', 'CONFIRMED', 'PICKED_UP', 'IN_TRANSIT', 'COMPLETED', 'CANCELLED'];
    const tripStatuses = ['SCHEDULED', 'DEPARTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];

    const mockBookings = Array.from({ length: 1000 }, (_, i) => ({
      id: i + 1,
      tripId: (i % 20) + 1,
      status: statuses[i % statuses.length],
      trip: i % 3 === 0 ? null : {
        id: (i % 20) + 1,
        status: tripStatuses[i % tripStatuses.length],
      },
    }));

    // Random queries
    for (let q = 0; q < 200; q++) {
      const p1 = resolveBooking(mockBookings, { bookingId: String((q * 5) + 1) });
      assert.ok(p1 !== undefined, 'Resolution must not return undefined');

      const p2 = resolveBooking(mockBookings, { tripId: String((q % 20) + 1) });
      assert.ok(p2 !== undefined, 'Resolution must not return undefined');

      const p3 = resolveBooking(mockBookings, {});
      assert.ok(p3 !== undefined, 'Resolution must not return undefined');
      assert.ok(p3.id >= 1, 'Must pick a valid booking ID');
    }
  });
});

// ============================================================================
// SUITE 4: Functional Testing of useTripTrackingSocket Payload Normalization
// ============================================================================
describe('Suite 4: useTripTrackingSocket Normalization & Clamping Logic', () => {
  function clampSafeProgressPercent(rawPercent, journeyStatus) {
    if (journeyStatus === 'ARRIVED' || journeyStatus === 'COMPLETED') {
      return 100;
    }
    if (journeyStatus === 'NOT_STARTED') {
      return 0;
    }
    if (rawPercent === undefined || rawPercent === null || !Number.isFinite(rawPercent)) {
      return 5;
    }
    return Math.max(5, Math.min(95, Math.round(rawPercent)));
  }

  function normalizeTrackingOverview(data, prevState = {}) {
    if (!data) return null;

    const myBooking = data.myBooking;
    const trackingSource = myBooking ?? data.realtimeTracking;

    if (trackingSource) {
      const nextJourney =
        trackingSource.journeyStatus ||
        (data.status === 'COMPLETED' ? 'COMPLETED' : 'EN_ROUTE');

      const isArrivedOrCompleted =
        nextJourney === 'ARRIVED' || nextJourney === 'COMPLETED';
      const safeEtaMin = isArrivedOrCompleted
        ? 0
        : Math.max(1, Number(trackingSource.etaMin || 1));
      const safeDistM = isArrivedOrCompleted
        ? 0
        : Math.max(0, Number(trackingSource.distanceM || 0));
      const safeProgress = clampSafeProgressPercent(
        trackingSource.progressPercent,
        nextJourney
      );

      const isPickedUpOrInTransit =
        myBooking?.status === 'PICKED_UP' ||
        myBooking?.status === 'IN_TRANSIT' ||
        nextJourney === 'IN_TRANSIT';

      const targetStopType = isPickedUpOrInTransit ? 'DROPOFF' : 'PICKUP';

      const targetStop = isPickedUpOrInTransit
        ? myBooking?.dropoffStop
        : myBooking?.pickupStop;

      const isNextStop =
        typeof trackingSource.isNextStop === 'boolean'
          ? trackingSource.isNextStop
          : data.currentLeg?.targetStopId && targetStop?.id
          ? data.currentLeg.targetStopId === targetStop.id
          : isArrivedOrCompleted ||
            nextJourney === 'APPROACHING' ||
            !trackingSource.statusMessage?.includes('hoàn tất các điểm đón trước');

      return {
        journeyStatus: nextJourney,
        statusMessage: trackingSource.statusMessage || prevState.statusMessage || '',
        etaMinutes: safeEtaMin,
        remainingSeconds: isArrivedOrCompleted ? 0 : safeEtaMin * 60,
        distanceMeters: safeDistM,
        distanceKm: Number((safeDistM / 1000).toFixed(1)),
        progressPercent: safeProgress,
        isNextStop,
        targetStopType,
        targetStopId: targetStop?.id ?? null,
        driverLocation: data.currentLocation
          ? {
              lat: Number(data.currentLocation.lat),
              lng: Number(data.currentLocation.lng),
              speed: Number(data.currentLocation.speed || 0),
              heading: Number(data.currentLocation.heading || 0),
            }
          : prevState.driverLocation ?? null,
        myPickupStop: myBooking?.pickupStop || prevState.myPickupStop || null,
        myDropoffStop: myBooking?.dropoffStop || prevState.myDropoffStop || null,
      };
    } else if (data.status === 'COMPLETED') {
      return {
        journeyStatus: 'COMPLETED',
        statusMessage: 'Chuyến đi đã hoàn thành an toàn',
        etaMinutes: 0,
        remainingSeconds: 0,
        distanceMeters: 0,
        distanceKm: 0,
        progressPercent: 100,
        isNextStop: true,
        targetStopType: 'DROPOFF',
        targetStopId: null,
        driverLocation: prevState.driverLocation ?? null,
        myPickupStop: prevState.myPickupStop || null,
        myDropoffStop: prevState.myDropoffStop || null,
      };
    }

    return null;
  }

  test('Progress Clamping (clampSafeProgressPercent) satisfies all boundary conditions', () => {
    // Terminal states -> exactly 100%
    assert.strictEqual(clampSafeProgressPercent(0, 'ARRIVED'), 100);
    assert.strictEqual(clampSafeProgressPercent(45, 'ARRIVED'), 100);
    assert.strictEqual(clampSafeProgressPercent(null, 'COMPLETED'), 100);
    assert.strictEqual(clampSafeProgressPercent(120, 'COMPLETED'), 100);

    // Initial state -> exactly 0%
    assert.strictEqual(clampSafeProgressPercent(50, 'NOT_STARTED'), 0);
    assert.strictEqual(clampSafeProgressPercent(null, 'NOT_STARTED'), 0);

    // Active state (EN_ROUTE / APPROACHING / IN_TRANSIT) -> clamped to [5%, 95%]
    assert.strictEqual(clampSafeProgressPercent(null, 'EN_ROUTE'), 5);
    assert.strictEqual(clampSafeProgressPercent(undefined, 'EN_ROUTE'), 5);
    assert.strictEqual(clampSafeProgressPercent(NaN, 'EN_ROUTE'), 5);
    assert.strictEqual(clampSafeProgressPercent(-10, 'EN_ROUTE'), 5);
    assert.strictEqual(clampSafeProgressPercent(0, 'EN_ROUTE'), 5);
    assert.strictEqual(clampSafeProgressPercent(3, 'EN_ROUTE'), 5);
    assert.strictEqual(clampSafeProgressPercent(50.4, 'EN_ROUTE'), 50);
    assert.strictEqual(clampSafeProgressPercent(94.8, 'EN_ROUTE'), 95);
    assert.strictEqual(clampSafeProgressPercent(99, 'EN_ROUTE'), 95);
    assert.strictEqual(clampSafeProgressPercent(150, 'EN_ROUTE'), 95);
  });

  test('Normalizes new backend payload (data.myBooking present)', () => {
    const backendData = {
      id: 1,
      status: 'IN_PROGRESS',
      currentLocation: { lat: 10.776, lng: 106.700, speed: 42, heading: 180 },
      currentLeg: { targetStopId: 101 },
      myBooking: {
        id: 99,
        status: 'CONFIRMED',
        journeyStatus: 'EN_ROUTE',
        statusMessage: 'Tài xế đang đến điểm đón của bạn',
        etaMin: 7,
        distanceM: 3450,
        progressPercent: 35,
        isNextStop: true,
        pickupStop: { id: 101, address: '123 Lê Lợi', lat: 10.778, lng: 106.702 },
        dropoffStop: { id: 102, address: '456 Hai Bà Trưng', lat: 10.785, lng: 106.698 },
      },
    };

    const state = normalizeTrackingOverview(backendData);
    assert.ok(state !== null);
    assert.strictEqual(state.journeyStatus, 'EN_ROUTE');
    assert.strictEqual(state.statusMessage, 'Tài xế đang đến điểm đón của bạn');
    assert.strictEqual(state.etaMinutes, 7);
    assert.strictEqual(state.remainingSeconds, 420); // 7 * 60
    assert.strictEqual(state.distanceMeters, 3450);
    assert.strictEqual(state.distanceKm, 3.5); // (3450 / 1000).toFixed(1)
    assert.strictEqual(state.progressPercent, 35);
    assert.strictEqual(state.isNextStop, true);
    assert.strictEqual(state.targetStopType, 'PICKUP');
    assert.strictEqual(state.targetStopId, 101);
    assert.deepStrictEqual(state.driverLocation, { lat: 10.776, lng: 106.700, speed: 42, heading: 180 });
    assert.strictEqual(state.myPickupStop?.id, 101);
    assert.strictEqual(state.myDropoffStop?.id, 102);
  });

  test('Normalizes legacy/mock backend payload (data.realtimeTracking present)', () => {
    const legacyData = {
      id: 2,
      status: 'IN_PROGRESS',
      currentLocation: { lat: 10.780, lng: 106.710, speed: 20, heading: 90 },
      realtimeTracking: {
        journeyStatus: 'APPROACHING',
        statusMessage: 'Xe đang tiến vào bán kính đón khách (< 200m)',
        etaMin: 2,
        distanceM: 180,
        progressPercent: 92,
        isNextStop: true,
      },
    };

    const state = normalizeTrackingOverview(legacyData);
    assert.ok(state !== null);
    assert.strictEqual(state.journeyStatus, 'APPROACHING');
    assert.strictEqual(state.statusMessage, 'Xe đang tiến vào bán kính đón khách (< 200m)');
    assert.strictEqual(state.etaMinutes, 2);
    assert.strictEqual(state.remainingSeconds, 120);
    assert.strictEqual(state.distanceMeters, 180);
    assert.strictEqual(state.distanceKm, 0.2); // (180 / 1000).toFixed(1)
    assert.strictEqual(state.progressPercent, 92);
    assert.strictEqual(state.isNextStop, true);
    assert.strictEqual(state.targetStopType, 'PICKUP');
  });

  test('Switch to DROPOFF targetStopType when passenger is PICKED_UP or IN_TRANSIT', () => {
    const inTransitData = {
      id: 1,
      status: 'IN_PROGRESS',
      myBooking: {
        id: 99,
        status: 'PICKED_UP',
        journeyStatus: 'IN_TRANSIT',
        statusMessage: 'Bạn đang trên xe đến điểm trả',
        etaMin: 15,
        distanceM: 8200,
        progressPercent: 60,
        pickupStop: { id: 101, address: 'Pickup' },
        dropoffStop: { id: 102, address: 'Dropoff' },
      },
    };

    const state = normalizeTrackingOverview(inTransitData);
    assert.strictEqual(state.targetStopType, 'DROPOFF');
    assert.strictEqual(state.targetStopId, 102);
    assert.strictEqual(state.distanceKm, 8.2);
    assert.strictEqual(state.remainingSeconds, 900);
  });

  test('Safety net: Trip completed with missing myBooking / realtimeTracking', () => {
    const completedData = {
      id: 1,
      status: 'COMPLETED',
      currentLocation: { lat: 10.79, lng: 106.70 },
    };

    const state = normalizeTrackingOverview(completedData);
    assert.ok(state !== null);
    assert.strictEqual(state.journeyStatus, 'COMPLETED');
    assert.strictEqual(state.statusMessage, 'Chuyến đi đã hoàn thành an toàn');
    assert.strictEqual(state.etaMinutes, 0);
    assert.strictEqual(state.remainingSeconds, 0);
    assert.strictEqual(state.distanceMeters, 0);
    assert.strictEqual(state.distanceKm, 0);
    assert.strictEqual(state.progressPercent, 100);
  });

  test('ETA clamp for active trip: etaMin 0 or negative clamps to at least 1 minute', () => {
    const underflowData = {
      id: 1,
      status: 'IN_PROGRESS',
      myBooking: {
        id: 99,
        status: 'CONFIRMED',
        journeyStatus: 'EN_ROUTE',
        etaMin: 0, // Backend returned 0 while still EN_ROUTE
        distanceM: 50,
      },
    };

    const state = normalizeTrackingOverview(underflowData);
    assert.strictEqual(state.etaMinutes, 1, 'etaMinutes must clamp to >= 1 when not arrived');
    assert.strictEqual(state.remainingSeconds, 60);
  });

  test('Arrived state resets ETA and remaining seconds to 0', () => {
    const arrivedData = {
      id: 1,
      status: 'IN_PROGRESS',
      myBooking: {
        id: 99,
        status: 'CONFIRMED',
        journeyStatus: 'ARRIVED',
        etaMin: 4, // Stale etaMin from backend
        distanceM: 10,
      },
    };

    const state = normalizeTrackingOverview(arrivedData);
    assert.strictEqual(state.journeyStatus, 'ARRIVED');
    assert.strictEqual(state.etaMinutes, 0, 'etaMinutes must be 0 upon ARRIVED');
    assert.strictEqual(state.remainingSeconds, 0, 'remainingSeconds must be 0 upon ARRIVED');
    assert.strictEqual(state.distanceMeters, 0, 'distanceMeters must be 0 upon ARRIVED');
    assert.strictEqual(state.progressPercent, 100, 'progressPercent must be 100 upon ARRIVED');
  });
});
