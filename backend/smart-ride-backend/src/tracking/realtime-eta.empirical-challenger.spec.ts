import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BookingStatus, StopStatus, StopType, TripStatus } from '@prisma/client';
import { RealtimeEtaService } from './realtime-eta.service.js';

describe('RealtimeEtaService — Empirical Challenge Suite (Milestone 2)', () => {
  let service: RealtimeEtaService;
  let mockPrisma: any;
  let mockNotifications: any;
  let mockRoutingProvider: any;

  beforeEach(() => {
    mockPrisma = {
      trip: {
        findUnique: vi.fn(),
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
        distanceM: 2000,
        durationSec: 180,
        polyline: 'polyline_mock',
      }),
    };
    service = new RealtimeEtaService(
      mockPrisma,
      mockNotifications,
      mockRoutingProvider,
    );
  });

  // =========================================================================
  // SCOPE 1: ZERO-SPEED CONDITION (v = 0 km/h floor 15 km/h)
  // =========================================================================
  describe('Scope 1: Zero-Speed Condition (v = 0 km/h floor 15 km/h)', () => {
    it('applies 15 km/h floor (4.1667 m/s) when speedKmh is 0 inside Geofence', () => {
      const at180m = service.computeSafeEta({
        distanceM: 180,
        speedKmh: 0,
        lastDurationSec: 0,
        elapsedSec: 0,
      });

      expect(at180m.tier).toBe('GEOFENCE');
      expect(at180m.effectiveSpeedMs).toBeCloseTo(15 / 3.6, 3);
      expect(at180m.durationSec).toBe(Math.round(180 / (15 / 3.6))); // ~43s
      expect(at180m.etaMin).toBe(1);
      expect(Number.isFinite(at180m.durationSec)).toBe(true);

      const atZeroM = service.computeSafeEta({
        distanceM: 0,
        speedKmh: 0,
        lastDurationSec: 0,
        elapsedSec: 0,
      });
      expect(atZeroM.durationSec).toBe(0);
      expect(atZeroM.etaMin).toBe(1);
    });

    it('handles negative, NaN, and undefined speed gracefully without division by zero', () => {
      const negativeSpeed = service.computeSafeEta({
        distanceM: 500,
        speedKmh: -25,
        lastDurationSec: 60,
        elapsedSec: 10,
      });
      expect(negativeSpeed.effectiveSpeedMs).toBeCloseTo(15 / 3.6, 3);
      expect(Number.isFinite(negativeSpeed.durationSec)).toBe(true);
      expect(negativeSpeed.durationSec).toBeGreaterThan(0);

      const nanSpeed = service.computeSafeEta({
        distanceM: 500,
        speedKmh: NaN,
        lastDurationSec: 60,
        elapsedSec: 10,
      });
      expect(nanSpeed.effectiveSpeedMs).toBeCloseTo(15 / 3.6, 3);
      expect(Number.isFinite(nanSpeed.durationSec)).toBe(true);

      const undefSpeed = service.computeSafeEta({
        distanceM: 500,
        speedKmh: undefined,
        lastDurationSec: 60,
        elapsedSec: 10,
      });
      expect(undefSpeed.effectiveSpeedMs).toBeCloseTo(15 / 3.6, 3);
      expect(Number.isFinite(undefSpeed.durationSec)).toBe(true);
    });

    it('emits valid stopOrder and positive finite ETA in processDriverLocationUpdate when speed = 0', async () => {
      const stop1 = {
        id: 10,
        tripId: 99,
        bookingId: 201,
        stopOrder: 1,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 10.78,
        longitude: 106.66,
        booking: {
          id: 201,
          passengerId: 601,
          status: BookingStatus.CONFIRMED,
        },
      };

      const stop2 = {
        id: 11,
        tripId: 99,
        bookingId: 202,
        stopOrder: 2,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 10.82,
        longitude: 106.66,
        booking: {
          id: 202,
          passengerId: 602,
          status: BookingStatus.CONFIRMED,
        },
      };

      mockPrisma.trip.findUnique.mockResolvedValueOnce({
        id: 99,
        status: TripStatus.IN_PROGRESS,
        routeStops: [stop1, stop2],
        bookings: [stop1.booking, stop2.booking],
      });

      const res = await service.processDriverLocationUpdate({
        tripId: 99,
        lat: 10.76,
        lng: 106.66,
        speed: 0,
        nowMs: 100_000,
      });

      expect(res.passengerUpdates).toHaveLength(2);

      const p1 = res.passengerUpdates.find((p) => p.passengerId === 601)!;
      const p2 = res.passengerUpdates.find((p) => p.passengerId === 602)!;

      expect(p1.stopOrder).toBe(1);
      expect(p1.targetStopId).toBe(10);
      expect(p1.durationSec).toBeGreaterThan(0);
      expect(p1.etaMin).toBeGreaterThanOrEqual(1);
      expect(Number.isFinite(p1.durationSec)).toBe(true);

      expect(p2.stopOrder).toBe(2);
      expect(p2.targetStopId).toBe(11);
      expect(p2.durationSec).toBeGreaterThan(p1.durationSec);
      expect(p2.etaMin).toBeGreaterThanOrEqual(p1.etaMin);
    });
  });

  // =========================================================================
  // SCOPE 2: HIGH SPEED & MULTIPLE STOPS ALONG CT04 CORRIDOR
  // =========================================================================
  describe('Scope 2: High Speed and Multiple Stops along CT04 Corridor', () => {
    // Da Nang - Quang Ngai Expressway Corridor (CT04)
    const ct04Stop1Pickup = {
      id: 101,
      tripId: 500,
      bookingId: 301,
      stopOrder: 1,
      stopType: StopType.PICKUP,
      status: StopStatus.PENDING,
      latitude: 15.892,
      longitude: 108.231, // Km 15 (Phong Thu)
      booking: {
        id: 301,
        passengerId: 701,
        status: BookingStatus.CONFIRMED,
      },
    };

    const ct04Stop2Pickup = {
      id: 102,
      tripId: 500,
      bookingId: 302,
      stopOrder: 2,
      stopType: StopType.PICKUP,
      status: StopStatus.PENDING,
      latitude: 15.683,
      longitude: 108.412, // Km 42 (Ha Lam)
      booking: {
        id: 302,
        passengerId: 702,
        status: BookingStatus.CONFIRMED,
      },
    };

    const ct04Stop3Dropoff = {
      id: 103,
      tripId: 500,
      bookingId: 301,
      stopOrder: 3,
      stopType: StopType.DROPOFF,
      status: StopStatus.PENDING,
      latitude: 15.541,
      longitude: 108.52, // Km 68 (Tam Ky)
      booking: ct04Stop1Pickup.booking,
    };

    const ct04Stop4Dropoff = {
      id: 104,
      tripId: 500,
      bookingId: 302,
      stopOrder: 4,
      stopType: StopType.DROPOFF,
      status: StopStatus.PENDING,
      latitude: 15.39,
      longitude: 108.68, // Km 95 (Chu Lai)
      booking: ct04Stop2Pickup.booking,
    };

    it('preserves high speed (120 km/h) in computeSafeEta without artificial capping', () => {
      const res = service.computeSafeEta({
        distanceM: 10000,
        speedKmh: 120, // 33.33 m/s
        lastDurationSec: 300,
        elapsedSec: 10,
      });

      expect(res.effectiveSpeedMs).toBeCloseTo(120 / 3.6, 2);
      expect(res.effectiveSpeedMs).toBeGreaterThan(service.haversineMeters(0, 0, 0, 0)); // positive
      expect(res.tier).toBe('TIER_1_FAR');
    });

    it('accurately emits distinct stopOrder for multiple stops along CT04 corridor at high speed', async () => {
      mockPrisma.trip.findUnique.mockResolvedValueOnce({
        id: 500,
        status: TripStatus.IN_PROGRESS,
        routeStops: [
          ct04Stop1Pickup,
          ct04Stop2Pickup,
          ct04Stop3Dropoff,
          ct04Stop4Dropoff,
        ],
        bookings: [ct04Stop1Pickup.booking, ct04Stop2Pickup.booking],
      });

      // Driver at km 5 cruising at 100 km/h
      const res = await service.processDriverLocationUpdate({
        tripId: 500,
        lat: 15.95,
        lng: 108.18,
        speed: 100,
        nowMs: 200_000,
      });

      expect(res.passengerUpdates).toHaveLength(2);

      const p1 = res.passengerUpdates.find((p) => p.passengerId === 701)!;
      const p2 = res.passengerUpdates.find((p) => p.passengerId === 702)!;

      // Passenger 701 targets Stop 1 (Pickup)
      expect(p1.targetStopId).toBe(101);
      expect(p1.stopOrder).toBe(1);
      expect(p1.stopType).toBe(StopType.PICKUP);
      expect(p1.isNextStop).toBe(true);
      expect(p1.journeyStatus).toBe('EN_ROUTE');

      // Passenger 702 targets Stop 2 (Pickup)
      expect(p2.targetStopId).toBe(102);
      expect(p2.stopOrder).toBe(2);
      expect(p2.stopType).toBe(StopType.PICKUP);
      expect(p2.isNextStop).toBe(false);
      expect(p2.journeyStatus).toBe('EN_ROUTE');
      expect(p2.distanceM).toBeGreaterThan(p1.distanceM);
      expect(p2.durationSec).toBeGreaterThan(p1.durationSec);
    });

    it('triggers external API at 120 km/h once delta exceeds 500m and cooldown passes', () => {
      // Cooldown guardrail: 4s elapsed -> false even if delta is 600m
      expect(
        service.shouldCallExternalRouteApi({
          distanceToTargetM: 8000,
          elapsedSecSinceLastCall: 4,
          movedDeltaMFromLastCall: 600,
          hasInitialRoute: true,
        }),
      ).toBe(false);

      // Cooldown passed: 6s elapsed, delta 600m (>500m) -> true
      expect(
        service.shouldCallExternalRouteApi({
          distanceToTargetM: 8000,
          elapsedSecSinceLastCall: 6,
          movedDeltaMFromLastCall: 600,
          hasInitialRoute: true,
        }),
      ).toBe(true);
    });
  });

  // =========================================================================
  // SCOPE 3: DROPPED-OFF VS IN-TRANSIT PASSENGERS
  // =========================================================================
  describe('Scope 3: Dropped-Off vs In-Transit Passengers', () => {
    it('completely excludes dropped-off passengers and assigns correct DROPOFF stopOrder to in-transit passengers', async () => {
      // Trip with 3 passengers:
      // Passenger 801: COMPLETED (already dropped off)
      // Passenger 802: IN_TRANSIT (onboard, heading to dropoff stopOrder 4)
      // Passenger 803: CONFIRMED (waiting at pickup stopOrder 3)

      const stop1PickupP801 = {
        id: 201,
        tripId: 600,
        bookingId: 401,
        stopOrder: 1,
        stopType: StopType.PICKUP,
        status: StopStatus.COMPLETED,
        latitude: 10.75,
        longitude: 106.65,
        booking: { id: 401, passengerId: 801, status: BookingStatus.COMPLETED },
      };

      const stop2DropoffP801 = {
        id: 202,
        tripId: 600,
        bookingId: 401,
        stopOrder: 2,
        stopType: StopType.DROPOFF,
        status: StopStatus.COMPLETED,
        latitude: 10.77,
        longitude: 106.66,
        booking: stop1PickupP801.booking,
      };

      const stop3PickupP803 = {
        id: 203,
        tripId: 600,
        bookingId: 403,
        stopOrder: 3,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 10.79,
        longitude: 106.67,
        booking: { id: 403, passengerId: 803, status: BookingStatus.CONFIRMED },
      };

      const stop4DropoffP802 = {
        id: 204,
        tripId: 600,
        bookingId: 402,
        stopOrder: 4,
        stopType: StopType.DROPOFF,
        status: StopStatus.PENDING,
        latitude: 10.83,
        longitude: 106.69,
        booking: { id: 402, passengerId: 802, status: BookingStatus.IN_TRANSIT },
      };

      // Prisma trip query returns only active bookings (CONFIRMED, PICKED_UP, IN_TRANSIT)
      mockPrisma.trip.findUnique.mockResolvedValueOnce({
        id: 600,
        status: TripStatus.IN_PROGRESS,
        routeStops: [
          stop1PickupP801,
          stop2DropoffP801,
          stop3PickupP803,
          stop4DropoffP802,
        ],
        bookings: [stop4DropoffP802.booking, stop3PickupP803.booking],
      });

      const res = await service.processDriverLocationUpdate({
        tripId: 600,
        lat: 10.78,
        lng: 106.66,
        speed: 40,
        nowMs: 300_000,
      });

      // Passenger 801 (COMPLETED) must NOT be present in passengerUpdates
      const p801 = res.passengerUpdates.find((p) => p.passengerId === 801);
      expect(p801).toBeUndefined();

      // Passenger 803 (CONFIRMED) must target Stop 3 (Pickup) with stopOrder 3
      const p803 = res.passengerUpdates.find((p) => p.passengerId === 803)!;
      expect(p803).toBeDefined();
      expect(p803.targetStopId).toBe(203);
      expect(p803.stopOrder).toBe(3);
      expect(p803.stopType).toBe(StopType.PICKUP);
      // Under Sprint 6 invariant: rawDur = 180s (3 min) <= 5 min ETA threshold triggers APPROACHING
      expect(p803.journeyStatus).toBe('APPROACHING');

      // Passenger 802 (IN_TRANSIT) must target Stop 4 (Dropoff) with stopOrder 4
      const p802 = res.passengerUpdates.find((p) => p.passengerId === 802)!;
      expect(p802).toBeDefined();
      expect(p802.targetStopId).toBe(204);
      expect(p802.stopOrder).toBe(4);
      expect(p802.stopType).toBe(StopType.DROPOFF);
      expect(p802.journeyStatus).toBe('IN_TRANSIT');
      expect(p802.statusMessage).toContain('Đang trên xe về điểm trả');
    });

    it('transitions in-transit passenger to APPROACHING when within 200m of dropoff stop', async () => {
      const dropoffStop = {
        id: 204,
        tripId: 600,
        bookingId: 402,
        stopOrder: 4,
        stopType: StopType.DROPOFF,
        status: StopStatus.APPROACHING,
        latitude: 10.83,
        longitude: 106.69,
        booking: { id: 402, passengerId: 802, status: BookingStatus.IN_TRANSIT },
      };

      mockPrisma.trip.findUnique.mockResolvedValueOnce({
        id: 600,
        status: TripStatus.IN_PROGRESS,
        routeStops: [dropoffStop],
        bookings: [dropoffStop.booking],
      });

      const res = await service.processDriverLocationUpdate({
        tripId: 600,
        lat: 10.829, // ~110m away
        lng: 106.69,
        speed: 20,
        nowMs: 310_000,
      });

      const p802 = res.passengerUpdates.find((p) => p.passengerId === 802)!;
      expect(p802.stopOrder).toBe(4);
      expect(p802.journeyStatus).toBe('APPROACHING');
      expect(p802.statusMessage).toContain('Xe đang đến gần (< 200m)');
    });
  });

  // =========================================================================
  // SCOPE 4: SEVERE TRAFFIC DELAY COUNTDOWN NON-NEGATIVE CLAMPING
  // =========================================================================
  describe('Scope 4: Severe Traffic Delay Countdown Non-Negative Clamping', () => {
    it('clamps severe delay countdown to safe positive fallback [30, 120]s when linearRemaining is negative', () => {
      // Last API gave duration 60s. Vehicle is delayed for 900s (15 min) in traffic jam.
      // linearRemaining = 60 - 900 = -840s.
      const res = service.computeSafeEta({
        distanceM: 1500,
        speedKmh: 0,
        lastDurationSec: 60,
        elapsedSec: 900,
      });

      expect(res.durationSec).toBeGreaterThanOrEqual(30);
      expect(res.durationSec).toBeLessThanOrEqual(120);
      expect(res.etaMin).toBeGreaterThanOrEqual(1);
      expect(Number.isFinite(res.durationSec)).toBe(true);
      expect(res.durationSec).not.toBeNaN();
    });

    it('clamps extreme delay of 1 hour (3600s) gracefully', () => {
      const res = service.computeSafeEta({
        distanceM: 800,
        speedKmh: 5,
        lastDurationSec: 120,
        elapsedSec: 3600,
      });

      expect(res.durationSec).toBeGreaterThanOrEqual(30);
      expect(res.durationSec).toBeLessThanOrEqual(120);
      expect(res.etaMin).toBeGreaterThanOrEqual(1);
    });

    it('clamps safe progress percent between 5% and 95% during severe delays and zero total distance', () => {
      // Corrupted total distance <= 0
      expect(service.computeSafeProgressPercent(500, 0)).toBe(5);
      expect(service.computeSafeProgressPercent(500, -100)).toBe(5);
      expect(service.computeSafeProgressPercent(500, NaN)).toBe(5);

      // Remaining distance greater than initial distance (driver took detour)
      expect(service.computeSafeProgressPercent(3000, 2000)).toBe(5);

      // Normal progress
      expect(service.computeSafeProgressPercent(1000, 2000)).toBe(50);

      // Almost arrived but not yet ARRIVED
      expect(service.computeSafeProgressPercent(10, 2000)).toBe(95);

      // ARRIVED or COMPLETED -> 100%
      expect(service.computeSafeProgressPercent(10, 2000, StopStatus.ARRIVED)).toBe(100);
      expect(service.computeSafeProgressPercent(0, 2000, StopStatus.COMPLETED)).toBe(100);
    });
  });
});
