import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BookingStatus,
  NotificationType,
  StopStatus,
  StopType,
  TripStatus,
} from '@prisma/client';
import { RealtimeEtaService } from './realtime-eta.service';

describe('RealtimeEtaService (Sprint 6 Task 6.2)', () => {
  let service: RealtimeEtaService;
  let mockPrisma: any;
  let mockNotifications: any;
  let mockRoutingProvider: any;

  const baseStop1 = {
    id: 1,
    tripId: 10,
    bookingId: 101,
    stopOrder: 1,
    stopType: StopType.PICKUP,
    status: StopStatus.PENDING,
    latitude: 10.78, // ~2.2km north of (10.76, 106.66)
    longitude: 106.66,
    address: 'Điểm đón 1',
    booking: {
      id: 101,
      passengerId: 501,
      status: BookingStatus.CONFIRMED,
      promisedPickupTime: new Date('2026-11-08T00:00:00Z'),
      pickupWindowStart: new Date('2026-11-07T23:50:00Z'),
      pickupWindowEnd: new Date('2026-11-08T00:10:00Z'),
    },
  };

  const baseStop2 = {
    id: 2,
    tripId: 10,
    bookingId: 102,
    stopOrder: 2,
    stopType: StopType.PICKUP,
    status: StopStatus.PENDING,
    latitude: 10.8,
    longitude: 106.66,
    address: 'Điểm đón 2',
    booking: {
      id: 102,
      passengerId: 502,
      status: BookingStatus.CONFIRMED,
      promisedPickupTime: new Date('2026-11-08T00:15:00Z'),
      pickupWindowStart: new Date('2026-11-08T00:05:00Z'),
      pickupWindowEnd: new Date('2026-11-08T00:25:00Z'),
    },
  };

  beforeEach(() => {
    mockPrisma = {
      trip: {
        findUnique: vi.fn().mockResolvedValue({
          id: 10,
          status: TripStatus.IN_PROGRESS,
          originLat: 10.75,
          originLng: 106.66,
          routeStops: [{ ...baseStop1 }, { ...baseStop2 }],
          bookings: [baseStop1.booking, baseStop2.booking],
        }),
      },
      routeStop: {
        update: vi.fn().mockResolvedValue({}),
      },
    };
    mockNotifications = {
      create: vi.fn().mockResolvedValue({}),
    };
    mockRoutingProvider = {
      route: vi.fn().mockResolvedValue({
        distanceM: 2500,
        durationSec: 360,
        polyline: 'encoded_poly',
        legs: [{ distanceM: 2500, durationSec: 360 }],
      }),
    };
    service = new RealtimeEtaService(
      mockPrisma,
      mockNotifications,
      mockRoutingProvider,
    );
  });

  it('classifies tiers accurately (>2000m TIER_1_FAR, 200-2000m TIER_2_MID, <=200m GEOFENCE)', () => {
    expect(service.classifyTier(2500)).toBe('TIER_1_FAR');
    expect(service.classifyTier(1200)).toBe('TIER_2_MID');
    expect(service.classifyTier(180)).toBe('GEOFENCE');
  });

  it('applies Monotonic Latch & Hysteresis (<=200m latches, stays latched at 220m, unlatches >250m)', () => {
    const enter = service.evaluateGeofenceWithHysteresis({
      distanceM: 190,
      previouslyLatched: false,
      alreadyNotified: false,
    });
    expect(enter.isApproaching).toBe(true);
    expect(enter.latched).toBe(true);
    expect(enter.shouldTriggerNotification).toBe(true);

    // At 220m, while already latched, must stay latched (no flicker) and not re-notify
    const bounce = service.evaluateGeofenceWithHysteresis({
      distanceM: 220,
      previouslyLatched: true,
      alreadyNotified: true,
    });
    expect(bounce.isApproaching).toBe(true);
    expect(bounce.latched).toBe(true);
    expect(bounce.shouldTriggerNotification).toBe(false);

    // At 260m (>250m), unlatches back to false
    const exit = service.evaluateGeofenceWithHysteresis({
      distanceM: 260,
      previouslyLatched: true,
      alreadyNotified: true,
    });
    expect(exit.isApproaching).toBe(false);
    expect(exit.latched).toBe(false);
  });

  it('applies Monotonic Latch for ETA <= 5 min (etaMin <= 5 latches, stays latched on traffic jitter etaMin = 6)', () => {
    // 1. Xe còn 5 phút (290 giây, cự ly 2.2km) -> Kích hoạt APPROACHING và thông báo
    const enter = service.evaluateApproachingTrigger({
      etaMin: 5,
      durationSec: 290,
      distanceM: 2200,
      previouslyLatched: false,
      alreadyNotified: false,
    });
    expect(enter.isApproaching).toBe(true);
    expect(enter.latched).toBe(true);
    expect(enter.shouldTriggerNotification).toBe(true);

    // 2. Kẹt xe/đèn đỏ làm ETA tăng lên 6 phút (350 giây) -> Giữ nguyên latched (Monotonic Latch), không gửi lại thông báo
    const jitter = service.evaluateApproachingTrigger({
      etaMin: 6,
      durationSec: 350,
      distanceM: 2150,
      previouslyLatched: true,
      alreadyNotified: true,
    });
    expect(jitter.isApproaching).toBe(true);
    expect(jitter.latched).toBe(true);
    expect(jitter.shouldTriggerNotification).toBe(false);

    // 3. Ngoài ngưỡng 5 phút (8 phút, 4.0km) khi chưa từng latch -> Không kích hoạt
    const far = service.evaluateApproachingTrigger({
      etaMin: 8,
      durationSec: 480,
      distanceM: 4000,
      previouslyLatched: false,
      alreadyNotified: false,
    });
    expect(far.isApproaching).toBe(false);
    expect(far.latched).toBe(false);
    expect(far.shouldTriggerNotification).toBe(false);
  });

  it('triggers APPROACHING and DRIVER_ARRIVING notification when remaining ETA <= 5 min even if distance > 2000m', async () => {
    // Tài xế ở 10.76, 106.66. Trạm đón 1 ở 10.78, 106.66 (~2.2km).
    // Routing API trả về thời gian 280 giây (~4.7 phút -> etaMin = 5)
    mockRoutingProvider.route.mockResolvedValueOnce({
      distanceM: 2200,
      durationSec: 280,
      polyline: 'encoded_poly_5min',
    });

    const res = await service.processDriverLocationUpdate({
      tripId: 10,
      lat: 10.76,
      lng: 106.66,
      speed: 40,
      nowMs: 10_000,
    });

    expect(res.autoTransitionedApproaching).toBe(true);
    expect(res.approachingStopPayload?.status).toBe(StopStatus.APPROACHING);
    expect(mockPrisma.routeStop.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { status: StopStatus.APPROACHING },
    });
    expect(mockNotifications.create).toHaveBeenCalledWith(
      501,
      NotificationType.DRIVER_ARRIVING,
      'Tài xế đang đến gần!',
      expect.stringContaining('~5 phút'),
      10,
    );

    const p1 = res.passengerUpdates.find((p) => p.passengerId === 501)!;
    expect(p1.journeyStatus).toBe('APPROACHING');
    expect(p1.etaMin).toBe(5);
  });

  it('preserves APPROACHING journeyStatus when subsequent traffic slowdown increases ETA to 6 min', async () => {
    // Update lần 1: ETA 5 phút
    mockRoutingProvider.route.mockResolvedValueOnce({
      distanceM: 2200,
      durationSec: 280,
      polyline: 'poly1',
    });
    await service.processDriverLocationUpdate({
      tripId: 10,
      lat: 10.76,
      lng: 106.66,
      speed: 30,
      nowMs: 10_000,
    });

    // Update lần 2 (10 giây sau): Xe dừng đèn đỏ, ETA tăng lên 6 phút (360s)
    mockRoutingProvider.route.mockResolvedValueOnce({
      distanceM: 2190,
      durationSec: 360,
      polyline: 'poly2',
    });
    const res2 = await service.processDriverLocationUpdate({
      tripId: 10,
      lat: 10.7601,
      lng: 106.66,
      speed: 0,
      nowMs: 20_000,
    });

    const p1 = res2.passengerUpdates.find((p) => p.passengerId === 501)!;
    expect(p1.journeyStatus).toBe('APPROACHING'); // Bảo toàn nhờ Monotonic Latch
    expect(mockNotifications.create).toHaveBeenCalledTimes(1); // Không gửi trùng thông báo
  });

  it('enforces Minimum Cooldown 5s guardrail even if distance moved > 500m (5x simulator protection)', async () => {
    // 1st call at t = 10000ms -> calls external routing API
    await service.processDriverLocationUpdate({
      tripId: 10,
      lat: 10.75,
      lng: 106.66,
      speed: 60,
      nowMs: 10_000,
    });
    expect(mockRoutingProvider.route).toHaveBeenCalledTimes(1);

    // 2nd call at t = 12000ms (only 2s later, < 5s cooldown) even though driver jumped > 600m
    await service.processDriverLocationUpdate({
      tripId: 10,
      lat: 10.756,
      lng: 106.66,
      speed: 60,
      nowMs: 12_000,
    });
    expect(mockRoutingProvider.route).toHaveBeenCalledTimes(1);

    // 3rd call at t = 16000ms (6s later >= 5s cooldown AND > 500m from 10.75) -> calls external routing API
    await service.processDriverLocationUpdate({
      tripId: 10,
      lat: 10.757,
      lng: 106.66,
      speed: 60,
      nowMs: 16_000,
    });
    expect(mockRoutingProvider.route).toHaveBeenCalledTimes(2);
  });

  it('never produces Infinity or NaN when speed = 0 km/h (red light stop) and clamps countdown >= 1 min', async () => {
    const res = await service.processDriverLocationUpdate({
      tripId: 10,
      lat: 10.7795, // ~55m from stop-1 (GEOFENCE tier)
      lng: 106.66,
      speed: 0,
      nowMs: 20_000,
    });

    expect(res.passengerUpdates).toHaveLength(2);
    const p1 = res.passengerUpdates.find((p) => p.passengerId === 501)!;
    expect(Number.isFinite(p1.durationSec)).toBe(true);
    expect(p1.etaMin).toBeGreaterThanOrEqual(1);
    expect(p1.journeyStatus).toBe('APPROACHING');
    expect(p1.stopOrder).toBe(1);
    expect(mockRoutingProvider.route).not.toHaveBeenCalled(); // GEOFENCE tier uses Haversine only
  });

  it('computes safe progressPercent clamped in [5, 95] while en-route, 5 when D_total <= 0, and 100 when ARRIVED', () => {
    expect(
      service.computeSafeProgressPercent(1000, 0, StopStatus.APPROACHING),
    ).toBe(5);
    expect(
      service.computeSafeProgressPercent(2000, 2000, StopStatus.APPROACHING),
    ).toBe(5);
    expect(
      service.computeSafeProgressPercent(1000, 2000, StopStatus.APPROACHING),
    ).toBe(50);
    expect(
      service.computeSafeProgressPercent(10, 2000, StopStatus.APPROACHING),
    ).toBe(95);
    expect(
      service.computeSafeProgressPercent(10, 2000, StopStatus.ARRIVED),
    ).toBe(100);
  });

  it('computes Dynamic Cumulative Downstream ETA for subsequent passengers on the trip', async () => {
    const res = await service.processDriverLocationUpdate({
      tripId: 10,
      lat: 10.75,
      lng: 106.66,
      speed: 45,
      nowMs: 10_000,
    });

    expect(res.passengerUpdates).toHaveLength(2);
    const p1 = res.passengerUpdates.find((p) => p.passengerId === 501)!;
    const p2 = res.passengerUpdates.find((p) => p.passengerId === 502)!;

    expect(p1.targetStopId).toBe(1);
    expect(p2.targetStopId).toBe(2);
    expect(p1.stopOrder).toBe(1);
    expect(p2.stopOrder).toBe(2);
    // Downstream passenger 2 must have cumulative durationSec > passenger 1 + dwell buffer (120s)
    expect(p2.durationSec).toBeGreaterThan(p1.durationSec + 120);
  });

  describe('shouldCallExternalRouteApi edge cases', () => {
    it('returns false in GEOFENCE tier (<= 200m) regardless of elapsed time or moved delta', () => {
      expect(
        service.shouldCallExternalRouteApi({
          distanceToTargetM: 150,
          elapsedSecSinceLastCall: 60,
          movedDeltaMFromLastCall: 1000,
          hasInitialRoute: true,
        }),
      ).toBe(false);
    });

    it('returns true on initial route call when outside geofence', () => {
      expect(
        service.shouldCallExternalRouteApi({
          distanceToTargetM: 2500,
          elapsedSecSinceLastCall: 0,
          movedDeltaMFromLastCall: 0,
          hasInitialRoute: false,
        }),
      ).toBe(true);
    });

    it('enforces minimum cooldown 5s guardrail even with large movement', () => {
      expect(
        service.shouldCallExternalRouteApi({
          distanceToTargetM: 3000,
          elapsedSecSinceLastCall: 4,
          movedDeltaMFromLastCall: 800,
          hasInitialRoute: true,
        }),
      ).toBe(false);
    });

    it('handles TIER_1_FAR (> 2000m) thresholds (30s or 500m)', () => {
      // Below both thresholds
      expect(
        service.shouldCallExternalRouteApi({
          distanceToTargetM: 3000,
          elapsedSecSinceLastCall: 20,
          movedDeltaMFromLastCall: 300,
          hasInitialRoute: true,
        }),
      ).toBe(false);

      // Elapsed time threshold >= 30s
      expect(
        service.shouldCallExternalRouteApi({
          distanceToTargetM: 3000,
          elapsedSecSinceLastCall: 30,
          movedDeltaMFromLastCall: 100,
          hasInitialRoute: true,
        }),
      ).toBe(true);

      // Moved delta threshold >= 500m (with cooldown >= 5s)
      expect(
        service.shouldCallExternalRouteApi({
          distanceToTargetM: 3000,
          elapsedSecSinceLastCall: 6,
          movedDeltaMFromLastCall: 500,
          hasInitialRoute: true,
        }),
      ).toBe(true);
    });

    it('handles TIER_2_MID (200m < d <= 2000m) thresholds (15s or 150m)', () => {
      // Below both thresholds
      expect(
        service.shouldCallExternalRouteApi({
          distanceToTargetM: 1000,
          elapsedSecSinceLastCall: 10,
          movedDeltaMFromLastCall: 100,
          hasInitialRoute: true,
        }),
      ).toBe(false);

      // Elapsed time threshold >= 15s
      expect(
        service.shouldCallExternalRouteApi({
          distanceToTargetM: 1000,
          elapsedSecSinceLastCall: 15,
          movedDeltaMFromLastCall: 50,
          hasInitialRoute: true,
        }),
      ).toBe(true);

      // Moved delta threshold >= 150m (with cooldown >= 5s)
      expect(
        service.shouldCallExternalRouteApi({
          distanceToTargetM: 1000,
          elapsedSecSinceLastCall: 6,
          movedDeltaMFromLastCall: 150,
          hasInitialRoute: true,
        }),
      ).toBe(true);
    });
  });

  describe('computeSafeEta edge cases', () => {
    it('uses MIN_EFFECTIVE_SPEED_MS when speed = 0 km/h and produces positive finite duration', () => {
      const res = service.computeSafeEta({
        distanceM: 3000,
        speedKmh: 0,
        lastDurationSec: 0,
        elapsedSec: 0,
      });

      expect(res.tier).toBe('TIER_1_FAR');
      expect(Number.isFinite(res.durationSec)).toBe(true);
      expect(res.durationSec).toBeGreaterThan(0);
      expect(res.etaMin).toBeGreaterThanOrEqual(1);
      expect(res.effectiveSpeedMs).toBeCloseTo(15 / 3.6, 2);
    });

    it('clamps negative countdown to fallback duration [30, 120]s when linearRemaining <= 0', () => {
      const res = service.computeSafeEta({
        distanceM: 1000,
        speedKmh: 20,
        lastDurationSec: 60,
        elapsedSec: 120, // 60 - 120 = -60
      });

      expect(res.durationSec).toBeGreaterThanOrEqual(30);
      expect(res.durationSec).toBeLessThanOrEqual(120);
      expect(res.etaMin).toBeGreaterThanOrEqual(1);
    });

    it('computes GEOFENCE tier ETA accurately and clamps etaMin >= 1', () => {
      const res = service.computeSafeEta({
        distanceM: 80,
        speedKmh: 30,
        lastDurationSec: 20,
        elapsedSec: 5,
      });

      expect(res.tier).toBe('GEOFENCE');
      expect(res.durationSec).toBeGreaterThanOrEqual(0);
      expect(res.etaMin).toBeGreaterThanOrEqual(1);
    });

    it('handles negative or invalid distance by clamping to 0', () => {
      const res = service.computeSafeEta({
        distanceM: -50,
        speedKmh: 0,
        lastDurationSec: 0,
        elapsedSec: 0,
      });

      expect(res.tier).toBe('GEOFENCE');
      expect(res.durationSec).toBe(0);
      expect(res.etaMin).toBe(1);
    });
  });

  describe('journeyStatus and stopOrder for DROPOFF and ARRIVED states', () => {
    it('correctly sets stopOrder, DROPOFF target (IN_TRANSIT), and ARRIVED states', async () => {
      const dropoffStop = {
        id: 3,
        tripId: 10,
        bookingId: 101,
        stopOrder: 3,
        stopType: StopType.DROPOFF,
        status: StopStatus.PENDING,
        latitude: 10.82,
        longitude: 106.66,
        address: 'Điểm trả 1',
        booking: {
          id: 101,
          passengerId: 501,
          status: BookingStatus.PICKED_UP,
          promisedPickupTime: new Date('2026-11-08T00:00:00Z'),
          pickupWindowStart: new Date('2026-11-07T23:50:00Z'),
          pickupWindowEnd: new Date('2026-11-08T00:10:00Z'),
        },
      };

      const arrivedStop = {
        ...baseStop2,
        status: StopStatus.ARRIVED,
      };

      mockPrisma.trip.findUnique.mockResolvedValueOnce({
        id: 10,
        status: TripStatus.IN_PROGRESS,
        originLat: 10.75,
        originLng: 106.66,
        routeStops: [arrivedStop, dropoffStop],
        bookings: [dropoffStop.booking, arrivedStop.booking],
      });

      const res = await service.processDriverLocationUpdate({
        tripId: 10,
        lat: 10.8,
        lng: 106.66,
        speed: 30,
        nowMs: 30_000,
      });

      const p1 = res.passengerUpdates.find((p) => p.passengerId === 501)!;
      const p2 = res.passengerUpdates.find((p) => p.passengerId === 502)!;

      // Passenger 501 is PICKED_UP -> target is DROPOFF, stopOrder = 3, journeyStatus = 'IN_TRANSIT'
      expect(p1.targetStopId).toBe(3);
      expect(p1.stopOrder).toBe(3);
      expect(p1.stopType).toBe(StopType.DROPOFF);
      expect(p1.journeyStatus).toBe('IN_TRANSIT');

      // Passenger 502 target is arrivedStop -> stopOrder = 2, journeyStatus = 'ARRIVED', etaMin = 0
      expect(p2.targetStopId).toBe(2);
      expect(p2.stopOrder).toBe(2);
      expect(p2.journeyStatus).toBe('ARRIVED');
      expect(p2.etaMin).toBe(0);
    });
  });

  describe('notifyStopAdvanced and clearTripState', () => {
    it('invalidates leg state when active stop changes', () => {
      (service as any).legStates.set(10, {
        stopId: 1,
        lastCalledAtMs: Date.now(),
        lastDriverLat: 10.75,
        lastDriverLng: 106.66,
        lastRouteDistanceM: 2000,
        approachingLatched: false,
        notifiedApproaching: false,
      });

      expect((service as any).legStates.has(10)).toBe(true);
      service.notifyStopAdvanced(10, 2);
      expect((service as any).legStates.has(10)).toBe(false);
    });

    it('clears all internal trip state completely on clearTripState', () => {
      (service as any).legStates.set(10, { stopId: 1 });
      (service as any).passengerInitialDistances.set('10:booking:101:stop:1', 1500);
      (service as any).notifiedApproachingStops.add('10:1');

      service.clearTripState(10);

      expect((service as any).legStates.has(10)).toBe(false);
      expect((service as any).passengerInitialDistances.has('10:booking:101:stop:1')).toBe(false);
      expect((service as any).notifiedApproachingStops.has('10:1')).toBe(false);
    });
  });
});
