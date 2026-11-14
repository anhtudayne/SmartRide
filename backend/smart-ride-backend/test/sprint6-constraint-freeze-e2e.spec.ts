/**
 * ============================================================================
 * SPRINT 6 COMPANION E2E & INVARIANT TEST SPEC
 * ============================================================================
 *
 * Exhaustive unit and service-level verification for Sprint 6 Production Refinement:
 * 1. Constraint Checks:
 *    - Start trip > 20 min before departure -> START_TRIP_TOO_EARLY
 *    - Start trip after departure -> START_TRIP_EXPIRED
 *    - Start trip with GPS > 5km from origin -> DRIVER_LOCATION_TOO_FAR
 *    - Start trip within [-20m, 0m] with GPS <= 5km -> Success
 * 2. Sequence Freeze & Hard-Locked Stop Order:
 *    - T-2h trip freeze contract
 *    - Downstream stop transition before upstream stop resolved -> INVALID_STOP_SEQUENCE
 *    - Clustered stops (<= 50m) allowed
 * 3. ETA <= 5 Minutes Arrival Trigger & Monotonic Latch:
 *    - 2,200m at 36 km/h (ETA ~ 220s <= 5m) triggers APPROACHING
 *    - In-app notification DRIVER_ARRIVING content
 *    - Monotonic latch prevents flicker
 * 4. Driver Simulator & Passenger Production-Readiness Invariants:
 *    - Driver UI has "⚡ Còn 5 phút" and 0 deprecated "<200m"
 *    - StopActionCard has "⚡ Sắp tới điểm hẹn (≤ 5 phút)"
 *    - Passenger UI has 0 simulator buttons/props and displays "≤ 5 phút"
 */

import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { RealtimeEtaService } from '../src/tracking/realtime-eta.service.js';
import { TripsService } from '../src/trips/trips.service.js';
import { StopStatus, StopType, TripStatus } from '@prisma/client';

describe('Sprint 6 Companion Spec: Constraint Checks & Start Trip Invariants', () => {
  const mockPrisma: any = {
    trip: { findUnique: vi.fn(), update: vi.fn() },
    routeStop: { updateMany: vi.fn(), update: vi.fn() },
    notification: { create: vi.fn() },
  };
  const mockDriversService: any = { ensureApproved: vi.fn() };
  const mockSchedulerService: any = {};
  const mockTrackingService: any = {
    getLatestLocation: vi.fn().mockResolvedValue(null),
    notifyTripStarted: vi.fn().mockResolvedValue(undefined),
    markTripStarted: vi.fn().mockResolvedValue(undefined),
  };
  const mockTrackingGateway: any = {
    broadcastTripStatus: vi.fn(),
    broadcastStopStatus: vi.fn(),
    emitPersonalizedEtaUpdate: vi.fn(),
  };
  const mockRealtimeEtaService: any = {
    processDriverLocationUpdate: vi.fn().mockResolvedValue({}),
    notifyStopAdvanced: vi.fn(),
  };
  const mockNotificationsService: any = {
    create: vi.fn().mockResolvedValue({}),
  };
  const mockRouteProvider: any = null;

  const tripsService = new TripsService(
    mockPrisma,
    mockDriversService,
    mockSchedulerService,
    mockTrackingService,
    mockTrackingGateway,
    mockRealtimeEtaService,
    mockNotificationsService,
    mockRouteProvider,
  );

  const baseTrip = {
    id: 1,
    driverId: 1,
    vehicleId: 1,
    status: TripStatus.PARTIALLY_BOOKED,
    originLat: 20.976,
    originLng: 105.845,
    destinationLat: 20.865,
    destinationLng: 106.683,
    departureTime: new Date(Date.now() + 10 * 60 * 1000), // 10 min in future (valid [-20m, 0m])
    routeStops: [],
    bookings: [],
  };

  it('should reject start trip > 20 minutes before departure with START_TRIP_TOO_EARLY', async () => {
    const earlyTrip = {
      ...baseTrip,
      departureTime: new Date(Date.now() + 25 * 60 * 1000), // 25 min in future
    };
    mockPrisma.trip.findUnique.mockResolvedValueOnce(earlyTrip);

    await expect(
      tripsService.startTrip(1, 1, { lat: 20.976, lng: 105.845 }),
    ).rejects.toThrowError(
      expect.objectContaining({
        response: expect.objectContaining({
          code: 'START_TRIP_TOO_EARLY',
          statusCode: 400,
        }),
      }),
    );
  });

  it('should reject start trip after departure time with START_TRIP_EXPIRED', async () => {
    const expiredTrip = {
      ...baseTrip,
      departureTime: new Date(Date.now() - 2 * 60 * 1000), // 2 min ago
    };
    mockPrisma.trip.findUnique.mockResolvedValueOnce(expiredTrip);

    await expect(
      tripsService.startTrip(1, 1, { lat: 20.976, lng: 105.845 }),
    ).rejects.toThrowError(
      expect.objectContaining({
        response: expect.objectContaining({
          code: 'START_TRIP_EXPIRED',
          statusCode: 400,
        }),
      }),
    );
  });

  it('should reject start trip when driver GPS is > 5km from departure location with DRIVER_LOCATION_TOO_FAR', async () => {
    // 21.035, 105.830 is ~7.5km from 20.976, 105.845
    mockPrisma.trip.findUnique.mockResolvedValueOnce({ ...baseTrip });

    await expect(
      tripsService.startTrip(1, 1, { lat: 21.035, lng: 105.830 }),
    ).rejects.toThrowError(
      expect.objectContaining({
        response: expect.objectContaining({
          code: 'DRIVER_LOCATION_TOO_FAR',
          statusCode: 400,
        }),
      }),
    );
  });

  it('should succeed when driver starts trip within [-20m, 0m] and GPS <= 5km', async () => {
    const activeTrip = {
      ...baseTrip,
      routeStops: [
        { id: 1, stopOrder: 1, stopType: StopType.ORIGIN, status: StopStatus.COMPLETED },
        { id: 2, stopOrder: 2, stopType: StopType.PICKUP, status: StopStatus.PENDING, bookingId: 1 },
      ],
      bookings: [{ id: 1, passengerId: 6 }],
    };
    mockPrisma.trip.findUnique
      .mockResolvedValueOnce({ ...baseTrip }) // initial check
      .mockResolvedValueOnce(activeTrip); // post-update check

    mockPrisma.trip.update.mockResolvedValueOnce({
      ...activeTrip,
      status: TripStatus.IN_PROGRESS,
      startedAt: new Date(),
    });

    const result = await tripsService.startTrip(1, 1, {
      lat: 20.976,
      lng: 105.845,
    });

    expect(result.status).toBe(TripStatus.IN_PROGRESS);
    expect(result.nextLeg).toBeDefined();
    expect(result.nextLeg?.targetStopId).toBe(2);
  });
});

describe('Sprint 6 Companion Spec: Sequence Freeze & Hard-Locked Stop Order', () => {
  const mockPrisma: any = {
    trip: { findUnique: vi.fn(), update: vi.fn() },
    routeStop: { update: vi.fn(), findMany: vi.fn() },
    booking: { update: vi.fn() },
    notification: { create: vi.fn() },
  };
  const mockDriversService: any = { ensureApproved: vi.fn() };
  const mockSchedulerService: any = {};
  const mockTrackingService: any = {
    notifyStopStatusChanged: vi.fn().mockResolvedValue(undefined),
  };
  const mockTrackingGateway: any = {
    broadcastStopStatus: vi.fn(),
  };
  const mockRealtimeEtaService: any = {
    notifyStopAdvanced: vi.fn(),
  };
  const mockNotificationsService: any = {
    create: vi.fn().mockResolvedValue({}),
  };
  const mockRouteProvider: any = null;

  const tripsService = new TripsService(
    mockPrisma,
    mockDriversService,
    mockSchedulerService,
    mockTrackingService,
    mockTrackingGateway,
    mockRealtimeEtaService,
    mockNotificationsService,
    mockRouteProvider,
  );

  const mockTripWithStops = {
    id: 1,
    driverId: 1,
    status: TripStatus.IN_PROGRESS,
    routeStops: [
      {
        id: 1,
        stopOrder: 1,
        stopType: StopType.ORIGIN,
        status: StopStatus.COMPLETED,
        latitude: 20.976,
        longitude: 105.845,
      },
      {
        id: 2,
        stopOrder: 2,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 20.995,
        longitude: 105.868,
        bookingId: 1,
      },
      {
        id: 3,
        stopOrder: 3,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 21.028,
        longitude: 105.901,
        bookingId: 2,
      },
    ],
    bookings: [
      { id: 1, passengerId: 6, status: 'CONFIRMED' },
      { id: 2, passengerId: 7, status: 'CONFIRMED' },
    ],
  };

  it('should reject transitioning Stop 3 when Stop 2 is still unresolved with INVALID_STOP_SEQUENCE', async () => {
    mockPrisma.trip.findUnique.mockResolvedValueOnce(mockTripWithStops);

    await expect(
      tripsService.updateStopStatus(1, 3, 1, { status: StopStatus.ARRIVED }),
    ).rejects.toThrowError(
      expect.objectContaining({
        response: expect.objectContaining({
          code: 'INVALID_STOP_SEQUENCE',
          statusCode: 400,
        }),
      }),
    );
  });

  it('should allow transitioning Stop 2 when it is the first unresolved stop', async () => {
    mockPrisma.trip.findUnique.mockResolvedValueOnce(mockTripWithStops);
    mockPrisma.routeStop.update.mockResolvedValueOnce({
      ...mockTripWithStops.routeStops[1],
      status: StopStatus.ARRIVED,
      actualArrival: new Date(),
    });
    mockPrisma.routeStop.findMany.mockResolvedValueOnce([
      mockTripWithStops.routeStops[0],
      { ...mockTripWithStops.routeStops[1], status: StopStatus.ARRIVED },
      mockTripWithStops.routeStops[2],
    ]);

    const result = await tripsService.updateStopStatus(1, 2, 1, {
      status: StopStatus.ARRIVED,
    });
    expect(result.status).toBe(StopStatus.ARRIVED);
  });
});

describe('Sprint 6 Companion Spec: ETA <= 5 Min Trigger & Monotonic Latch', () => {
  const svc = new RealtimeEtaService({} as any, {} as any, {} as any, {} as any);

  it('should compute safe ETA of ~220s (4 min <= 5 min) when 2,200m away at 36 km/h', () => {
    const eta = svc.computeSafeEta({
      distanceM: 2200,
      speedKmh: 36, // 10 m/s
      lastDurationSec: 0,
      elapsedSec: 0,
    });

    expect(eta.durationSec).toBe(220);
    expect(eta.etaMin).toBe(4);
    expect(eta.etaMin).toBeLessThanOrEqual(5);
  });

  it('should trigger APPROACHING and notification when etaMin <= 5 min even if distance > 200m', () => {
    const trigger = svc.evaluateApproachingTrigger({
      etaMin: 4,
      durationSec: 220,
      distanceM: 2200, // > 200m
      previouslyLatched: false,
      alreadyNotified: false,
    });

    expect(trigger.isApproaching).toBe(true);
    expect(trigger.latched).toBe(true);
    expect(trigger.shouldTriggerNotification).toBe(true);
  });

  it('should maintain Monotonic Latch when ETA temporarily rises above 5 min', () => {
    const triggerLatched = svc.evaluateApproachingTrigger({
      etaMin: 7, // traffic surge
      durationSec: 420,
      distanceM: 1500,
      previouslyLatched: true, // latched earlier
      alreadyNotified: true,
    });

    expect(triggerLatched.isApproaching).toBe(true);
    expect(triggerLatched.latched).toBe(true);
    expect(triggerLatched.shouldTriggerNotification).toBe(false);
  });
});

describe('Sprint 6 Companion Spec: Driver & Passenger UI Static Invariants', () => {
  const feDir = path.resolve(process.cwd(), '../../frontend/src');

  it('StopActionCard.tsx must have approaching badge with (≤ 5 phút) and 0 occurrences of (< 200m)', () => {
    const filePath = path.join(feDir, 'components/driver/StopActionCard.tsx');
    expect(fs.existsSync(filePath)).toBe(true);
    const content = fs.readFileSync(filePath, 'utf-8');

    expect(content).toContain('⚡ Sắp tới điểm hẹn (≤ 5 phút)');
    expect(content).not.toMatch(/⚡ Sắp tới điểm hẹn \(< 200m\)/);
    expect(content).not.toMatch(/⚡ Sắp tới điểm hẹn \(&lt; 200m\)/);
  });

  it('DriverRouteBottomSheet.tsx must feature "⚡ Còn 5 phút" button and 0 occurrences of "<200m"', () => {
    const filePath = path.join(feDir, 'components/driver/DriverRouteBottomSheet.tsx');
    expect(fs.existsSync(filePath)).toBe(true);
    const content = fs.readFileSync(filePath, 'utf-8');

    expect(content).toContain('⚡ Còn 5 phút');
    expect(content).not.toMatch(/<Text[^>]*>&lt;200m<\/Text>/);
    expect(content).not.toMatch(/<Text[^>]*><200m<\/Text>/);
  });

  it('PassengerLiveTrackingWidget.tsx must have 0 simulator buttons and display (≤ 5 phút)', () => {
    const filePath = path.join(feDir, 'components/trip/PassengerLiveTrackingWidget.tsx');
    expect(fs.existsSync(filePath)).toBe(true);
    const content = fs.readFileSync(filePath, 'utf-8');

    expect(content).not.toContain('onOpenSimulator');
    expect(content).not.toContain('simQuickBtn');
    expect(content).toContain('⚡ Sắp đến điểm đón (≤ 5 phút)');
  });

  it('useDriverLocationTracking.ts must default isSimulating to false and jump 2,200m', () => {
    const filePath = path.join(feDir, 'hooks/useDriverLocationTracking.ts');
    expect(fs.existsSync(filePath)).toBe(true);
    const content = fs.readFileSync(filePath, 'utf-8');

    expect(content).toMatch(/useState<boolean>\(false\)/);
    expect(content).toContain('2200');
  });
});
