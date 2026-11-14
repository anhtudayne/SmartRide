import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { BookingEngineService } from './booking-engine.service.js';
import { EtaCalculatorService } from './eta-calculator.service.js';
import { HeldKarpService } from '../optimization/held-karp.service.js';
import { PhaseDecomposerService } from '../optimization/phase-decomposer.service.js';
import { ConstraintCheckerService } from '../optimization/constraint-checker.service.js';
import { BookingStatus, StopPhase, StopType, TripStatus } from '@prisma/client';

/**
 * EMPIRICAL ADVERSARIAL CHALLENGE SUITE - SPRINT 4 FLOW
 * 
 * Tests the 7 Core Sprint 4 Contracts:
 * 1. 100% AUTO_ACCEPT contract (Immediate CONFIRMED, zero driver approval)
 * 2. Fixed Cutoff T-2h enforcement (Strict rejection when t_0 - now < 120 min)
 * 3. Frozen trip rejection (Strict rejection when isFrozen = true)
 * 4. Concurrency & Race Condition (Redis SETNX EX 120 + Mutex serialization)
 * 5. 3-phase Held-Karp sequence (PICKUP_ZONE -> ROUTE -> DROPOFF_ZONE & continuous stopOrder 1..N)
 * 6. Cancellation re-optimization & Refund tiers (>2h: 100%, <=2h: 50%, 0%)
 * 7. ETA propagation ([ETA-10p, ETA+15p] vs [ETA-5p, ETA+5p])
 */
describe('Sprint 4 Flow Challenger - Empirical Verification Suite', () => {
  let service: BookingEngineService;
  let mockPrisma: any;
  let mockSysConfig: any;
  let mockMatrixBuilder: any;
  let mockRouteProvider: any;
  let heldKarp: HeldKarpService;
  let phaseDecomposer: PhaseDecomposerService;
  let constraintChecker: ConstraintCheckerService;
  let etaCalculator: EtaCalculatorService;

  const departure6h = new Date(Date.now() + 6 * 3600 * 1000);

  const makeBaseTrip = (overrides: Record<string, any> = {}) => ({
    id: 42,
    driverId: 10,
    vehicleId: 8,
    originAddress: 'Bến xe Quảng Ngãi',
    originLat: 15.12,
    originLng: 108.79,
    destinationAddress: 'Bến xe Trung tâm Đà Nẵng',
    destinationLat: 16.05,
    destinationLng: 108.2,
    exitPointLat: 15.22,
    exitPointLng: 108.72,
    entryPointLat: 15.96,
    entryPointLng: 108.25,
    departureTime: departure6h,
    estimatedArrival: new Date(departure6h.getTime() + 7200 * 1000),
    availableSeats: 4,
    seatsOffered: 4,
    pricePerSeat: 160000,
    pickupTimeLimitMin: 30,
    dropoffTimeLimitMin: 30,
    bookingCutoffMin: 120,
    freezeBeforeMin: 120,
    isFrozen: false,
    optimizationMode: 'BALANCED',
    status: TripStatus.OPEN_FOR_BOOKING,
    driver: {
      id: 10,
      userId: 999,
      user: { id: 999, fullname: 'Tài xế Nguyễn Văn A', avatarUrl: null },
    },
    vehicle: {
      id: 8,
      brand: 'Mitsubishi',
      model: 'Xpander',
      licensePlate: '76A-888.88',
      seatCapacity: 7,
    },
    routeDetail: {
      tripId: 42,
      totalDistanceKm: 130,
      totalDurationMin: 120,
      polyline: 'mock_trip_base_polyline',
    },
    routeStops: [],
    bookings: [],
    ...overrides,
  });

  beforeEach(() => {
    mockSysConfig = {
      getNumber: vi.fn().mockImplementation(async (key: string) => {
        const defaults: Record<string, number> = {
          BOOKING_CUTOFF_MIN: 120,
          FREEZE_BEFORE_MIN: 120,
          SERVICE_TIME_SEC: 120,
          DETOUR_FACTOR_MAX: 1.5,
          RHO: 1.5,
          SIGMA: 20,
          MAX_DETOUR_WAIT_MIN: 20,
          DELTA_A_FACTOR: 1.5,
          H_A_MIN: 45,
          H_A_FACTOR: 5,
          H_B_DEFAULT: 45,
          D_CORRIDOR_MAX_M: 3000,
          EPSILON_MINUS: 10,
          EPSILON_PLUS: 15,
        };
        return defaults[key] ?? 45;
      }),
    };

    heldKarp = new HeldKarpService();
    phaseDecomposer = new PhaseDecomposerService(heldKarp);
    constraintChecker = new ConstraintCheckerService(mockSysConfig);
    etaCalculator = new EtaCalculatorService(mockSysConfig);

    mockMatrixBuilder = {
      buildSquareMatrix: vi.fn().mockImplementation(async (coords: any[]) => {
        const n = coords.length;
        const durationsSec = Array.from({ length: n }, (_, i) =>
          Array.from({ length: n }, (__, j) => (i === j ? 0 : 200)),
        );
        const distancesM = Array.from({ length: n }, (_, i) =>
          Array.from({ length: n }, (__, j) => (i === j ? 0 : 1500)),
        );
        return { durationsSec, distancesM, cacheHitCount: n * n, apiFetchCount: 0 };
      }),
    };

    mockRouteProvider = {
      route: vi.fn().mockResolvedValue({
        polyline: 'mid_route_G_to_H_polyline',
        distanceM: 110000,
        durationSec: 5000,
        hasToll: true,
        hasCongestion: false,
        legs: [{ distanceM: 110000, durationSec: 5000 }],
      }),
    };

    let stopsStore: any[] = [];
    mockPrisma = {
      $queryRawUnsafe: vi.fn().mockResolvedValue([
        {
          has_route_line: true,
          p_zone: true,
          p_route: false,
          p_highway: false,
          d_zone: true,
          d_route: false,
          d_highway: false,
          d_in_p_zone: false,
          pos_p: 0.08,
          pos_d: 0.92,
          p_closest_lat: 15.122,
          p_closest_lng: 108.792,
          p_walk_m: 20,
          d_closest_lat: 16.048,
          d_closest_lng: 108.202,
          d_walk_m: 25,
        },
      ]),
      trip: {
        findUnique: vi.fn().mockResolvedValue(makeBaseTrip()),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          ...makeBaseTrip(),
          ...data,
        })),
      },
      booking: {
        create: vi.fn().mockImplementation(async ({ data }) => ({
          id: 801,
          ...data,
          trip: makeBaseTrip(),
          passenger: {
            id: data.passengerId,
            fullname: `Passenger ${data.passengerId}`,
            avatarUrl: null,
          },
        })),
        update: vi.fn().mockImplementation(async ({ where, data }) => ({
          id: where.id,
          ...data,
        })),
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
      },
      routeStop: {
        deleteMany: vi.fn().mockResolvedValue({ count: 2 }),
        createMany: vi.fn().mockImplementation(async ({ data }) => {
          stopsStore = data.map((row: any, idx: number) => ({
            id: idx + 1,
            ...row,
          }));
          return { count: data.length };
        }),
        findMany: vi.fn().mockImplementation(async () => stopsStore),
      },
      notification: {
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      $transaction: vi.fn().mockImplementation(async (cb: any) => cb(mockPrisma)),
    };

    service = new BookingEngineService(
      mockPrisma,
      mockMatrixBuilder,
      mockRouteProvider,
      phaseDecomposer,
      constraintChecker,
      etaCalculator,
      mockSysConfig,
    );
  });

  // =========================================================================
  // 1. 100% AUTO_ACCEPT CONTRACT
  // =========================================================================
  describe('Requirement 1: 100% AUTO_ACCEPT Contract', () => {
    it('should immediately create booking in CONFIRMED status without driver approval step', async () => {
      const res = await service.createBooking(101, {
        tripId: 42,
        seats: 2,
        pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
      });

      // Strict AUTO_ACCEPT assertions
      expect(res.status).toBe(BookingStatus.CONFIRMED);
      expect(res.acceptanceMode).toBe('AUTO_ACCEPT');
      expect(res.bookingId).toBe(801);
      expect(res.seats).toBe(2);
      expect(res.pricePerSeat).toBe(160000);
      expect(res.totalPrice).toBe(320000);

      // Verify Prisma created booking with CONFIRMED directly
      expect(mockPrisma.booking.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: BookingStatus.CONFIRMED,
            passengerCount: 2,
            totalPrice: 320000,
          }),
        }),
      );

      // Verify notifications dispatched to both passenger and driver with BOOKING_CONFIRMED
      const notifCall = mockPrisma.notification.createMany.mock.calls[0][0].data;
      expect(notifCall).toHaveLength(2);
      expect(notifCall[0].userId).toBe(101);
      expect(notifCall[0].notificationType).toBe('BOOKING_CONFIRMED');
      expect(notifCall[1].userId).toBe(999); // Driver userId
      expect(notifCall[1].notificationType).toBe('BOOKING_CONFIRMED');
    });

    it('should calculate totalPrice proportionally for multi-seat bookings (e.g. 3 seats)', async () => {
      const res = await service.createBooking(102, {
        tripId: 42,
        seats: 3,
        pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
      });

      expect(res.seats).toBe(3);
      expect(res.totalPrice).toBe(480000); // 3 * 160,000
    });
  });

  // =========================================================================
  // 2. FIXED CUTOFF T-2H (120 MIN) ENFORCEMENT
  // =========================================================================
  describe('Requirement 2: Fixed Cutoff T-2h (120 min) Enforcement', () => {
    it('should strictly REJECT when departure is in 119 minutes (< 120m) with CUTOFF_EXCEEDED', async () => {
      const nearDeparture = new Date(Date.now() + 119 * 60 * 1000);
      mockPrisma.trip.findUnique.mockResolvedValue(
        makeBaseTrip({ departureTime: nearDeparture }),
      );

      await expect(
        service.createBooking(101, {
          tripId: 42,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'CUTOFF_EXCEEDED',
        }),
      });
    });

    it('should strictly REJECT when departure is in the past (< 0m)', async () => {
      const pastDeparture = new Date(Date.now() - 10 * 60 * 1000);
      mockPrisma.trip.findUnique.mockResolvedValue(
        makeBaseTrip({ departureTime: pastDeparture }),
      );

      await expect(
        service.createBooking(101, {
          tripId: 42,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should enforce minimum 120m even if trip.bookingCutoffMin is configured to 60m', async () => {
      // System business rule: fixed cutoff minimum 120m
      const departure90m = new Date(Date.now() + 90 * 60 * 1000);
      mockPrisma.trip.findUnique.mockResolvedValue(
        makeBaseTrip({
          departureTime: departure90m,
          bookingCutoffMin: 60, // Trip mistakenly configured to 60m
        }),
      );

      await expect(
        service.createBooking(101, {
          tripId: 42,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'CUTOFF_EXCEEDED',
        }),
      });
    });

    it('should ALLOW booking when departure is exactly 121 minutes (> 120m)', async () => {
      const allowedDeparture = new Date(Date.now() + 121 * 60 * 1000);
      mockPrisma.trip.findUnique.mockResolvedValue(
        makeBaseTrip({ departureTime: allowedDeparture }),
      );

      const res = await service.createBooking(101, {
        tripId: 42,
        seats: 1,
        pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
      });

      expect(res.status).toBe(BookingStatus.CONFIRMED);
    });
  });

  // =========================================================================
  // 3. FROZEN TRIP REJECTION
  // =========================================================================
  describe('Requirement 3: Frozen Trip Rejection (isFrozen = true)', () => {
    it('should strictly REJECT booking with 409 TRIP_FROZEN when trip is frozen, even if departure is far in future', async () => {
      const farFuture = new Date(Date.now() + 24 * 3600 * 1000); // 24h away
      mockPrisma.trip.findUnique.mockResolvedValue(
        makeBaseTrip({
          departureTime: farFuture,
          isFrozen: true,
        }),
      );

      await expect(
        service.createBooking(101, {
          tripId: 42,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'TRIP_FROZEN',
        }),
      });
    });

    it('should catch freeze transition inside $transaction and abort booking with TRIP_FROZEN', async () => {
      // Initially not frozen when queried outside tx
      mockPrisma.trip.findUnique.mockResolvedValueOnce(
        makeBaseTrip({ isFrozen: false }),
      );

      // But becomes frozen inside transaction
      mockPrisma.$transaction.mockImplementationOnce(async (cb: any) => {
        const txPrisma = {
          ...mockPrisma,
          trip: {
            findUnique: vi.fn().mockResolvedValue(makeBaseTrip({ isFrozen: true })),
          },
        };
        return cb(txPrisma);
      });

      await expect(
        service.createBooking(101, {
          tripId: 42,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'TRIP_FROZEN',
        }),
      });
    });
  });

  // =========================================================================
  // 4. CONCURRENCY & RACE CONDITION PROTECTION (DISTRIBUTED LOCK / MUTEX)
  // =========================================================================
  describe('Requirement 4: Concurrency & Race Condition Protection', () => {
    it('should serialize 10 concurrent requests competing for 1 remaining seat: exactly 1 succeeds and 9 fail', async () => {
      let availableSeats = 1;
      let tripStatus = TripStatus.PARTIALLY_BOOKED;
      const bookedList: any[] = [];

      mockPrisma.trip.findUnique.mockImplementation(async () =>
        makeBaseTrip({
          availableSeats,
          seatsOffered: 4,
          status: tripStatus,
          bookings: [...bookedList],
        }),
      );

      mockPrisma.booking.create.mockImplementation(async ({ data }: any) => {
        const created = {
          id: 900 + bookedList.length + 1,
          ...data,
          trip: makeBaseTrip(),
          passenger: { id: data.passengerId, fullname: `Khách ${data.passengerId}` },
        };
        bookedList.push(created);
        return created;
      });

      mockPrisma.trip.update.mockImplementation(async ({ data }: any) => {
        if (data.availableSeats !== undefined) availableSeats = data.availableSeats;
        if (data.status !== undefined) tripStatus = data.status;
        return makeBaseTrip({ availableSeats, status: tripStatus });
      });

      // Fire 10 concurrent requests at the exact same instant
      const requests = Array.from({ length: 10 }, (_, i) =>
        service.createBooking(200 + i, {
          tripId: 42,
          seats: 1,
          pickup: { lat: 15.12 + i * 0.001, lng: 108.79 + i * 0.001, address: `Đón ${i}` },
          dropoff: { lat: 16.04 + i * 0.001, lng: 108.2 + i * 0.001, address: `Trả ${i}` },
        }),
      );

      const results = await Promise.allSettled(requests);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      // Exactly 1 seat granted, 9 rejected
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(9);
      expect(availableSeats).toBe(0);
      expect(tripStatus).toBe(TripStatus.FULL);
      expect(bookedList).toHaveLength(1);

      // Verify all rejected requests got ConflictException (INSUFFICIENT_SEATS or TRIP_LOCKED_CONCURRENCY)
      for (const rej of rejected) {
        const reason = (rej as PromiseRejectedResult).reason;
        expect(reason).toBeInstanceOf(ConflictException);
      }
    });

    it('should properly release the lock when an unfeasible booking fails, allowing subsequent bookings to succeed', async () => {
      // 1st request fails because of spatial unfeasibility (reversed direction)
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
        {
          has_route_line: true,
          p_zone: true,
          pos_p: 0.95, // Pickup at end of route
          pos_d: 0.05, // Dropoff at beginning -> reverse direction H6!
        },
      ]);

      await expect(
        service.createBooking(101, {
          tripId: 42,
          seats: 1,
          pickup: { lat: 16.045, lng: 108.205, address: 'Đà Nẵng' },
          dropoff: { lat: 15.125, lng: 108.795, address: 'Quảng Ngãi' },
        }),
      ).rejects.toThrow(ConflictException);

      // 2nd request for the same trip must NOT be locked out!
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
        {
          has_route_line: true,
          p_zone: true,
          d_zone: true,
          pos_p: 0.1,
          pos_d: 0.9,
        },
      ]);

      const res2 = await service.createBooking(102, {
        tripId: 42,
        seats: 1,
        pickup: { lat: 15.125, lng: 108.795, address: 'Quảng Ngãi' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'Đà Nẵng' },
      });

      expect(res2.status).toBe(BookingStatus.CONFIRMED);
    });
  });

  // =========================================================================
  // 5. 3-PHASE HELD-KARP SEQUENCE & G -> (J) -> H ROUTING
  // =========================================================================
  describe('Requirement 5: 3-Phase Held-Karp Sequence & Continuous StopOrder', () => {
    it('should strictly enforce StopPhase order: PICKUP_ZONE -> ROUTE -> DROPOFF_ZONE and stopOrder 1..N', async () => {
      // Simulate trip with 1 existing passenger and 1 en-route passenger J on highway
      mockPrisma.$queryRawUnsafe.mockResolvedValue([
        {
          has_route_line: true,
          p_zone: false,
          p_route: true,
          p_highway: true, // Highway en-route passenger J
          d_zone: true,
          d_route: false,
          pos_p: 0.5,
          pos_d: 0.9,
          p_closest_lat: 15.55,
          p_closest_lng: 108.52,
          p_walk_m: 50,
        },
      ]);

      mockPrisma.trip.findUnique.mockResolvedValue(
        makeBaseTrip({
          availableSeats: 3,
          bookings: [
            {
              id: 701,
              passengerId: 100,
              passengerCount: 1,
              pickupLat: 15.122,
              pickupLng: 108.792,
              pickupAddress: 'Nội đô QNg',
              dropoffLat: 16.042,
              dropoffLng: 108.202,
              dropoffAddress: 'Nội đô ĐN',
              status: BookingStatus.CONFIRMED,
            },
          ],
        }),
      );

      mockRouteProvider.route.mockResolvedValue({
        polyline: 'mid_route_G_to_J_to_H',
        distanceM: 110000,
        durationSec: 5000,
        legs: [
          { distanceM: 50000, durationSec: 2200 },
          { distanceM: 60000, durationSec: 2800 },
        ],
      });

      const res = await service.createBooking(105, {
        tripId: 42,
        seats: 1,
        pickup: { lat: 15.55, lng: 108.52, address: 'Nút giao Tam Kỳ (Cao tốc)' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'Đà Nẵng' },
      });

      expect(res.status).toBe(BookingStatus.CONFIRMED);

      // Verify mid-route G -> J -> H called with 3 waypoints
      expect(mockRouteProvider.route).toHaveBeenCalledTimes(1);
      const waypoints = mockRouteProvider.route.mock.calls[0][0];
      expect(waypoints).toHaveLength(3); // G, J, H

      // Verify DB RouteStops
      const savedStops = mockPrisma.routeStop.createMany.mock.calls[0][0].data;
      expect(savedStops).toHaveLength(6);

      // Verify stopOrder is strictly continuous 1..6
      const stopOrders = savedStops.map((s: any) => s.stopOrder);
      expect(stopOrders).toEqual([1, 2, 3, 4, 5, 6]);

      // Verify 3 phases sequence:
      // Stop 1: ORIGIN (PICKUP_ZONE)
      // Stop 2: PICKUP G (PICKUP_ZONE)
      // Stop 3: EN_ROUTE J (ROUTE)
      // Stop 4: DROPOFF H (DROPOFF_ZONE)
      // Stop 5: DROPOFF (DROPOFF_ZONE)
      // Stop 6: DESTINATION (DROPOFF_ZONE)
      const phases = savedStops.map((s: any) => s.phase);
      expect(phases).toEqual([
        'PICKUP_ZONE',
        'PICKUP_ZONE',
        'ROUTE',
        'DROPOFF_ZONE',
        'DROPOFF_ZONE',
        'DROPOFF_ZONE',
      ]);
    });
  });

  // =========================================================================
  // 6. CANCELLATION RE-OPTIMIZATION & REFUND CALCULATION
  // =========================================================================
  describe('Requirement 6: Cancellation Re-optimization & Refund Calculation', () => {
    it('should refund 100% when cancellation is > 2h before departure', async () => {
      const departure4h = new Date(Date.now() + 4 * 3600 * 1000);
      const trip = makeBaseTrip({ departureTime: departure4h, availableSeats: 2 });
      const booking = {
        id: 555,
        tripId: 42,
        passengerId: 101,
        passengerCount: 1,
        totalPrice: 160000,
        status: BookingStatus.CONFIRMED,
        trip,
      };

      mockPrisma.booking.findUnique.mockResolvedValue(booking);
      mockPrisma.trip.findUnique.mockResolvedValue(trip);

      const cancelRes = await service.cancelBooking(555, 101);

      expect(cancelRes.status).toBe('CANCELLED');
      expect(cancelRes.refundPercent).toBe(100);
      expect(cancelRes.refundAmount).toBe(160000);
    });

    it('should refund 50% when cancellation is <= 2h (e.g. 90m) before departure', async () => {
      const departure90m = new Date(Date.now() + 90 * 60 * 1000);
      const trip = makeBaseTrip({ departureTime: departure90m, availableSeats: 2 });
      const booking = {
        id: 556,
        tripId: 42,
        passengerId: 101,
        passengerCount: 1,
        totalPrice: 160000,
        status: BookingStatus.CONFIRMED,
        trip,
      };

      mockPrisma.booking.findUnique.mockResolvedValue(booking);
      mockPrisma.trip.findUnique.mockResolvedValue(trip);

      const cancelRes = await service.cancelBooking(556, 101);

      expect(cancelRes.status).toBe('CANCELLED');
      expect(cancelRes.refundPercent).toBe(50);
      expect(cancelRes.refundAmount).toBe(80000); // 50% of 160,000
    });

    it('should reject cancellation by unauthorized user with 403 ForbiddenException', async () => {
      const booking = {
        id: 557,
        tripId: 42,
        passengerId: 101,
        status: BookingStatus.CONFIRMED,
        trip: makeBaseTrip(),
      };
      mockPrisma.booking.findUnique.mockResolvedValue(booking);

      await expect(
        service.cancelBooking(557, 9999), // User 9999 is neither passenger nor driver
      ).rejects.toThrow(ForbiddenException);
    });

    it('should re-route remaining passengers and restore available seats when 1 of 2 bookings is cancelled', async () => {
      const tripWithTwoBookings = makeBaseTrip({
        availableSeats: 2,
        seatsOffered: 4,
        bookings: [
          {
            id: 301,
            passengerId: 200,
            passengerCount: 1,
            pickupLat: 15.121,
            pickupLng: 108.791,
            pickupAddress: 'Khách 1',
            dropoffLat: 16.048,
            dropoffLng: 108.202,
            dropoffAddress: 'Khách 1',
            status: BookingStatus.CONFIRMED,
          },
          {
            id: 302,
            passengerId: 201,
            passengerCount: 1,
            pickupLat: 15.125,
            pickupLng: 108.795,
            pickupAddress: 'Khách 2',
            dropoffLat: 16.045,
            dropoffLng: 108.205,
            dropoffAddress: 'Khách 2',
            status: BookingStatus.CONFIRMED,
          },
        ],
      });

      mockPrisma.booking.findUnique.mockResolvedValue({
        id: 302,
        tripId: 42,
        passengerId: 201,
        passengerCount: 1,
        totalPrice: 160000,
        status: BookingStatus.CONFIRMED,
        trip: tripWithTwoBookings,
      });
      mockPrisma.trip.findUnique.mockResolvedValue(tripWithTwoBookings);

      const cancelRes = await service.cancelBooking(302, 201);

      expect(cancelRes.status).toBe('CANCELLED');
      expect(cancelRes.reoptimization.remainingBookingsCount).toBe(1);

      // Verify seats incremented from 2 -> 3
      expect(mockPrisma.trip.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 42 },
          data: expect.objectContaining({
            availableSeats: 3,
            status: TripStatus.PARTIALLY_BOOKED,
          }),
        }),
      );

      // Verify RouteStops re-generated for remaining passenger (S, P_301, D_301, B = 4 stops)
      const createdStops = mockPrisma.routeStop.createMany.mock.calls[0][0].data;
      expect(createdStops).toHaveLength(4);
      expect(createdStops.map((s: any) => s.stopOrder)).toEqual([1, 2, 3, 4]);

      // Verify remaining passenger 301's ETA was updated
      expect(mockPrisma.booking.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 301 },
          data: expect.objectContaining({
            estimatedPickupTime: expect.any(Date),
            estimatedDropoffTime: expect.any(Date),
          }),
        }),
      );
    });

    it('should restore base route (S and B only) and OPEN_FOR_BOOKING when the last passenger cancels', async () => {
      const tripWithOneBooking = makeBaseTrip({
        availableSeats: 3,
        seatsOffered: 4,
        bookings: [
          {
            id: 301,
            passengerId: 200,
            passengerCount: 1,
            status: BookingStatus.CONFIRMED,
          },
        ],
      });

      mockPrisma.booking.findUnique.mockResolvedValue({
        id: 301,
        tripId: 42,
        passengerId: 200,
        passengerCount: 1,
        totalPrice: 160000,
        status: BookingStatus.CONFIRMED,
        trip: tripWithOneBooking,
      });
      mockPrisma.trip.findUnique.mockResolvedValue(tripWithOneBooking);

      const cancelRes = await service.cancelBooking(301, 200);

      expect(cancelRes.reoptimization.remainingBookingsCount).toBe(0);

      // RouteStops reset to base S and B (2 stops)
      const createdStops = mockPrisma.routeStop.createMany.mock.calls[0][0].data;
      expect(createdStops).toHaveLength(2);
      expect(createdStops[0].stopType).toBe(StopType.ORIGIN);
      expect(createdStops[1].stopType).toBe(StopType.DESTINATION);

      // Trip seats restored to 4 and status OPEN_FOR_BOOKING
      expect(mockPrisma.trip.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 42 },
          data: expect.objectContaining({
            availableSeats: 4,
            status: TripStatus.OPEN_FOR_BOOKING,
          }),
        }),
      );
    });
  });

  // =========================================================================
  // 7. ETA PROPAGATION & PICKUP WINDOWS
  // =========================================================================
  describe('Requirement 7: ETA Propagation & Pickup Windows', () => {
    it('should compute [ETA - 10m, ETA + 15m] before Freeze and clamp windowStart to departureTime if pickup is near origin', async () => {
      // With default matrix leg = 200s (3.33 min) after departure,
      // etaMs - 10 min is before departureTime, so pickupWindowStart is safely clamped to departureTime!
      const res = await service.createBooking(101, {
        tripId: 42,
        seats: 1,
        pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
      });

      expect(res.etaQuality).toBe('ESTIMATED');
      expect(res.promisedPickupTime).toBeNull();

      const pickupTime = new Date(res.estimatedPickupTime).getTime();
      const depTime = departure6h.getTime();
      const windowStart = new Date(res.pickupWindowStart).getTime();
      const windowEnd = new Date(res.pickupWindowEnd).getTime();

      // windowStart clamped to departureTime because pickup is within 10 min of origin
      expect(windowStart).toBe(Math.max(depTime, pickupTime - 10 * 60 * 1000));
      expect(windowEnd).toBe(pickupTime + 15 * 60 * 1000);
    });

    it('should compute exact [ETA - 10m, ETA + 15m] when pickup is > 10 min after departure', async () => {
      // Configure matrix so leg S -> P takes 900s (15 min)
      mockMatrixBuilder.buildSquareMatrix.mockImplementationOnce(async (coords: any[]) => {
        const n = coords.length;
        const durationsSec = Array.from({ length: n }, (_, i) =>
          Array.from({ length: n }, (__, j) => (i === j ? 0 : 900)),
        );
        const distancesM = Array.from({ length: n }, (_, i) =>
          Array.from({ length: n }, (__, j) => (i === j ? 0 : 10000)),
        );
        return { durationsSec, distancesM, cacheHitCount: 0, apiFetchCount: 1 };
      });

      const res = await service.createBooking(101, {
        tripId: 42,
        seats: 1,
        pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
      });

      const pickupTime = new Date(res.estimatedPickupTime).getTime();
      const depTime = departure6h.getTime();
      const windowStart = new Date(res.pickupWindowStart).getTime();
      const windowEnd = new Date(res.pickupWindowEnd).getTime();

      // Pickup is at depTime + 900s, so pickupTime - 10m is depTime + 300s > depTime
      expect(windowStart).toBeGreaterThan(depTime);
      expect(windowStart).toBe(pickupTime - 10 * 60 * 1000);
      expect(windowEnd).toBe(pickupTime + 15 * 60 * 1000);
    });

    it('should compute COMMITTED [ETA - 10m, ETA + 10m] and lock promisedPickupTime after Freeze in EtaCalculatorService', async () => {
      const departureTime = new Date('2026-11-10T08:00:00.000Z');
      const stops = [
        {
          id: 'S',
          lat: 15.12,
          lng: 108.79,
          type: 'ORIGIN' as const,
          phase: 'PICKUP_ZONE' as const,
          seats: 0,
          serviceSec: 0,
        },
        {
          id: 'P1',
          lat: 15.125,
          lng: 108.795,
          type: 'PICKUP' as const,
          phase: 'PICKUP_ZONE' as const,
          bookingId: 'B_999',
          seats: 1,
          serviceSec: 120,
        },
        {
          id: 'D1',
          lat: 16.045,
          lng: 108.205,
          type: 'DROPOFF' as const,
          phase: 'DROPOFF_ZONE' as const,
          bookingId: 'B_999',
          seats: -1,
          serviceSec: 120,
        },
        {
          id: 'B',
          lat: 16.05,
          lng: 108.2,
          type: 'DESTINATION' as const,
          phase: 'DROPOFF_ZONE' as const,
          seats: 0,
          serviceSec: 0,
        },
      ];

      const etaRes = await etaCalculator.propagateEta({
        orderedStops: stops,
        departureTime,
        legDurationsSec: [600, 4000, 300], // S->P1: 600s (10m)
        isFrozen: true,
      });

      const bEta = etaRes.bookingEtas.get('B_999');
      expect(bEta).toBeDefined();
      expect(bEta!.etaQuality).toBe('COMMITTED');

      const expectedPickupMs = departureTime.getTime() + 600 * 1000;
      expect(bEta!.estimatedPickupTime.getTime()).toBe(expectedPickupMs);
      expect(bEta!.promisedPickupTime?.getTime()).toBe(expectedPickupMs);
      expect(bEta!.pickupWindowStart.getTime()).toBe(expectedPickupMs - 10 * 60 * 1000);
      expect(bEta!.pickupWindowEnd.getTime()).toBe(expectedPickupMs + 10 * 60 * 1000);
    });

    it('should silently update existing passengers ETA in database without sending push notifications to them', async () => {
      // Trip with existing passenger 100 (bookingId=200)
      mockPrisma.trip.findUnique.mockResolvedValue(
        makeBaseTrip({
          availableSeats: 3,
          bookings: [
            {
              id: 200,
              passengerId: 100,
              passengerCount: 1,
              pickupLat: 15.121,
              pickupLng: 108.791,
              pickupAddress: 'Khách cũ QNg',
              dropoffLat: 16.048,
              dropoffLng: 108.202,
              dropoffAddress: 'Khách cũ ĐN',
              status: BookingStatus.CONFIRMED,
            },
          ],
        }),
      );

      // New passenger 101 books
      const res = await service.createBooking(101, {
        tripId: 42,
        seats: 1,
        pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
      });

      expect(res.status).toBe(BookingStatus.CONFIRMED);

      // Existing booking 200 must have been updated in DB with new ETA
      expect(mockPrisma.booking.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 200 },
          data: expect.objectContaining({
            estimatedPickupTime: expect.any(Date),
            pickupWindowStart: expect.any(Date),
            pickupWindowEnd: expect.any(Date),
          }),
        }),
      );

      // Notification must NOT be sent to existing passenger (100)
      const notifs = mockPrisma.notification.createMany.mock.calls[0][0].data;
      const targetUserIds = notifs.map((n: any) => n.userId);
      expect(targetUserIds).not.toContain(100);
      expect(targetUserIds).toContain(101); // new passenger
      expect(targetUserIds).toContain(999); // driver
    });
  });

  // =========================================================================
  // 8. ADVANCED STRESS TESTING & BOUNDARY INVARIANTS
  // =========================================================================
  describe('Requirement 8: Advanced Stress Testing & Boundary Invariants', () => {
    it('should correctly handle multi-seat competition so total booked seats NEVER exceed capacity', async () => {
      // 3 seats available, 3 concurrent requests: Req A (2 seats), Req B (2 seats), Req C (1 seat)
      let availableSeats = 3;
      let tripStatus = TripStatus.PARTIALLY_BOOKED;
      const bookedList: any[] = [];

      mockPrisma.trip.findUnique.mockImplementation(async () =>
        makeBaseTrip({
          availableSeats,
          seatsOffered: 4,
          status: tripStatus,
          bookings: [...bookedList],
        }),
      );

      mockPrisma.booking.create.mockImplementation(async ({ data }: any) => {
        const created = {
          id: 950 + bookedList.length + 1,
          ...data,
          trip: makeBaseTrip(),
          passenger: { id: data.passengerId, fullname: `Khách ${data.passengerId}` },
        };
        bookedList.push(created);
        return created;
      });

      mockPrisma.trip.update.mockImplementation(async ({ data }: any) => {
        if (data.availableSeats !== undefined) availableSeats = data.availableSeats;
        if (data.status !== undefined) tripStatus = data.status;
        return makeBaseTrip({ availableSeats, status: tripStatus });
      });

      const reqA = service.createBooking(301, {
        tripId: 42,
        seats: 2,
        pickup: { lat: 15.122, lng: 108.792, address: 'Đón A' },
        dropoff: { lat: 16.042, lng: 108.202, address: 'Trả A' },
      });

      const reqB = service.createBooking(302, {
        tripId: 42,
        seats: 2,
        pickup: { lat: 15.124, lng: 108.794, address: 'Đón B' },
        dropoff: { lat: 16.044, lng: 108.204, address: 'Trả B' },
      });

      const reqC = service.createBooking(303, {
        tripId: 42,
        seats: 1,
        pickup: { lat: 15.126, lng: 108.796, address: 'Đón C' },
        dropoff: { lat: 16.046, lng: 108.206, address: 'Trả C' },
      });

      const results = await Promise.allSettled([reqA, reqB, reqC]);
      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      // Either: (A and C win = 3 seats), or (B and C win = 3 seats), but NEVER A and B together (4 seats > 3)!
      const totalSeatsBooked = bookedList.reduce((sum, b) => sum + b.passengerCount, 0);
      expect(totalSeatsBooked).toBeLessThanOrEqual(3);
      expect(availableSeats).toBe(3 - totalSeatsBooked);
      expect(fulfilled.length).toBeGreaterThanOrEqual(1);
      expect(rejected.length).toBeGreaterThanOrEqual(1);
    });

    it('should verify Lock Token security: releaseTripLock with mismatched token must NOT remove another owner lock', async () => {
      // Direct empirical verification of acquireTripLock and releaseTripLock
      const token1 = await service.acquireTripLock(99, 101);
      expect(token1).toBeDefined();

      // Attempt to release with a fraudulent / mismatched token
      await service.releaseTripLock(99, 'fraudulent_token_123');

      // Another user attempts to acquire lock immediately -> should fail with conflict because lock is still held by token1!
      await expect(service.acquireTripLock(99, 102)).rejects.toThrow(ConflictException);

      // Now release with the genuine token1
      await service.releaseTripLock(99, token1);

      // Now another user can successfully acquire the lock
      const token2 = await service.acquireTripLock(99, 102);
      expect(token2).toBeDefined();
      await service.releaseTripLock(99, token2);
    });

    it('should strictly verify sub-second cutoff boundary (119m 59s rejected, 120m 01s accepted)', async () => {
      // 119 minutes and 59 seconds = 7199 seconds (< 7200 seconds)
      const dep119m59s = new Date(Date.now() + 7199 * 1000);
      mockPrisma.trip.findUnique.mockResolvedValue(
        makeBaseTrip({ departureTime: dep119m59s }),
      );

      await expect(
        service.createBooking(101, {
          tripId: 42,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'CUTOFF_EXCEEDED',
        }),
      });

      // 120 minutes and 5 seconds = 7205 seconds (> 7200 seconds)
      const dep120m05s = new Date(Date.now() + 7205 * 1000);
      mockPrisma.trip.findUnique.mockResolvedValue(
        makeBaseTrip({ departureTime: dep120m05s }),
      );

      const res = await service.createBooking(101, {
        tripId: 42,
        seats: 1,
        pickup: { lat: 15.125, lng: 108.795, address: 'TP Quảng Ngãi' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'TP Đà Nẵng' },
      });

      expect(res.status).toBe(BookingStatus.CONFIRMED);
    });
  });
});
