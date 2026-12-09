import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { BookingEngineService } from './booking-engine.service.js';
import { EtaCalculatorService } from './eta-calculator.service.js';
import { HeldKarpService } from '../optimization/held-karp.service.js';
import { PhaseDecomposerService } from '../optimization/phase-decomposer.service.js';
import { ConstraintCheckerService } from '../optimization/constraint-checker.service.js';

describe('BookingEngineService (Sprint 4 - Tasks 4.2, 4.3, 4.4)', () => {
  let service: BookingEngineService;
  let mockPrisma: any;
  let mockSysConfig: any;
  let mockMatrixBuilder: any;
  let mockRouteProvider: any;
  let heldKarp: HeldKarpService;
  let phaseDecomposer: PhaseDecomposerService;
  let constraintChecker: ConstraintCheckerService;
  let etaCalculator: EtaCalculatorService;

  const futureDeparture = new Date(Date.now() + 30 * 3600 * 1000); // +30h (> 24h refund & > 120m cutoff)

  const createBaseTrip = (overrides: Record<string, any> = {}) => ({
    id: 10,
    driverId: 1,
    vehicleId: 5,
    originAddress: 'TP. Quảng Ngãi',
    originLat: 15.12,
    originLng: 108.79,
    destinationAddress: 'TP. Đà Nẵng',
    destinationLat: 16.05,
    destinationLng: 108.2,
    exitPointLat: 15.22,
    exitPointLng: 108.72,
    entryPointLat: 15.96,
    entryPointLng: 108.25,
    departureTime: futureDeparture,
    estimatedArrival: new Date(futureDeparture.getTime() + 7200 * 1000),
    availableSeats: 4,
    seatsOffered: 4,
    pricePerSeat: 150000,
    pickupTimeLimitMin: 30,
    dropoffTimeLimitMin: 30,
    bookingCutoffMin: 120,
    freezeBeforeMin: 120,
    isFrozen: false,
    optimizationMode: 'BALANCED',
    status: 'OPEN_FOR_BOOKING',
    driver: {
      id: 1,
      userId: 99,
      user: { id: 99, fullname: 'Tài xế Minh', avatarUrl: null },
    },
    vehicle: {
      id: 5,
      brand: 'Toyota',
      model: 'Innova Cross',
      licensePlate: '76A-123.45',
      seatCapacity: 7,
    },
    routeDetail: {
      tripId: 10,
      totalDistanceKm: 135,
      totalDurationMin: 120,
      polyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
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

    // Default MatrixBuilder: returns 240s (4m) and 2000m between local zone points
    mockMatrixBuilder = {
      buildSquareMatrix: vi.fn().mockImplementation(async (coords: any[]) => {
        const n = coords.length;
        const durationsSec = Array.from({ length: n }, (_, i) =>
          Array.from({ length: n }, (__, j) => (i === j ? 0 : 240)),
        );
        const distancesM = Array.from({ length: n }, (_, i) =>
          Array.from({ length: n }, (__, j) => (i === j ? 0 : 2000)),
        );
        return { durationsSec, distancesM, cacheHitCount: n * n, apiFetchCount: 0 };
      }),
    };

    // Default RouteProvider: mid-route G -> (J) -> H takes 5400s (90m) and 115km
    mockRouteProvider = {
      route: vi.fn().mockResolvedValue({
        polyline: 'mid_route_polyline_G_to_H',
        distanceM: 115000,
        durationSec: 5400,
        hasToll: true,
        hasCongestion: false,
      }),
    };

    // Mock Prisma with interactive $transaction support
    let lastCreatedStops: any[] = [];
    mockPrisma = {
      $queryRawUnsafe: vi.fn().mockResolvedValue([
        {
          in_pickup_zone: true,
          in_dropoff_zone: true,
          in_pickup_in_origin: true,
          in_dropoff_in_origin: false,
          near_route_pickup: true,
          near_route_dropoff: true,
          pickup_fraction: 0.05,
          dropoff_fraction: 0.95,
          pickup_walk_m: 50,
          dropoff_walk_m: 60,
        },
      ]),
      trip: {
        findUnique: vi.fn().mockResolvedValue(createBaseTrip()),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          ...createBaseTrip(),
          ...data,
        })),
      },
      booking: {
        create: vi.fn().mockImplementation(async ({ data }) => ({
          id: 501,
          ...data,
          trip: createBaseTrip(),
          passenger: {
            id: data.passengerId,
            fullname: 'Hành khách A',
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
          lastCreatedStops = data.map((row: any, idx: number) => ({
            id: idx + 1,
            ...row,
          }));
          return { count: data.length };
        }),
        findMany: vi.fn().mockImplementation(async () => lastCreatedStops),
      },
      notification: {
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      $transaction: vi.fn().mockImplementation(async (cb: any) => {
        return cb(mockPrisma);
      }),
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

  // ──────────── 1. Input Validation & Cutoff Rules ────────────

  describe('Validation & Cutoff (T-2h = 120m)', () => {
    it('should reject booking when trip is within 120 minutes cutoff before departure', async () => {
      const nearDeparture = new Date(Date.now() + 90 * 60 * 1000); // 90 mins left (< 120m)
      mockPrisma.trip.findUnique.mockResolvedValue(
        createBaseTrip({ departureTime: nearDeparture }),
      );

      await expect(
        service.createBooking(201, {
          tripId: 10,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'Điểm đón QNg' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'Điểm trả ĐN' },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject booking with 409 TRIP_FROZEN when trip.isFrozen is true', async () => {
      mockPrisma.trip.findUnique.mockResolvedValue(
        createBaseTrip({ isFrozen: true }),
      );

      await expect(
        service.createBooking(201, {
          tripId: 10,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'Điểm đón QNg' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'Điểm trả ĐN' },
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should reject when driver attempts to book their own trip', async () => {
      await expect(
        service.createBooking(99, {
          // userId=99 is the driver of trip 10
          tripId: 10,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'Điểm đón QNg' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'Điểm trả ĐN' },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject when passenger already has an active CONFIRMED booking on the same pickup/dropoff', async () => {
      mockPrisma.trip.findUnique.mockResolvedValue(
        createBaseTrip({
          bookings: [
            {
              id: 400,
              passengerId: 201,
              passengerCount: 1,
              pickupLat: 15.125,
              pickupLng: 108.795,
              pickupAddress: 'Điểm đón QNg',
              dropoffLat: 16.045,
              dropoffLng: 108.205,
              dropoffAddress: 'Điểm trả ĐN',
              status: 'CONFIRMED',
            },
          ],
        }),
      );

      await expect(
        service.createBooking(201, {
          tripId: 10,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'Điểm đón QNg' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'Điểm trả ĐN' },
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ──────────── 2. 100% AUTO_ACCEPT + 3-Phase Dynamic Re-optimization ────────────

  describe('100% AUTO_ACCEPT & Held-Karp 3-Phase Re-optimization', () => {
    it('should immediately confirm booking (CONFIRMED), run Held-Karp, route G->H, and save 3-phase RouteStops', async () => {
      // Trip already has Passenger 1 (bookingId=301, 2 seats)
      mockPrisma.trip.findUnique.mockResolvedValue(
        createBaseTrip({
          availableSeats: 2,
          seatsOffered: 4,
          bookings: [
            {
              id: 301,
              passengerId: 200,
              passengerCount: 2,
              pickupLat: 15.121,
              pickupLng: 108.791,
              pickupAddress: 'Khách 1 - Quảng Ngãi',
              dropoffLat: 16.048,
              dropoffLng: 108.202,
              dropoffAddress: 'Khách 1 - Đà Nẵng',
              status: 'CONFIRMED',
            },
          ],
        }),
      );

      // Passenger 2 books 1 seat
      const result = await service.createBooking(201, {
        tripId: 10,
        seats: 1,
        pickup: {
          lat: 15.125,
          lng: 108.795,
          address: 'Khách 2 - Quảng Ngãi',
        },
        dropoff: {
          lat: 16.045,
          lng: 108.205,
          address: 'Khách 2 - Đà Nẵng',
        },
      });

      // 1. Holds seats in PENDING (10m PayOS hold) with AUTO_ACCEPT flow (zero driver approval)
      expect(result.status).toBe('PENDING');
      expect(result.holdMinutes).toBe(10);
      expect(result.holdExpiresAt).toBeDefined();
      expect(result.bookingId).toBe(501);
      expect(result.acceptanceMode).toBe('AUTO_ACCEPT');
      expect(result.etaQuality).toBe('ESTIMATED');
      expect(result.reoptimization.totalStops).toBe(6);

      // 2. Mid-route G -> H was routed via RouteProvider
      expect(mockRouteProvider.route).toHaveBeenCalledTimes(1);
      const routedWaypoints = mockRouteProvider.route.mock.calls[0][0];
      expect(routedWaypoints.length).toBeGreaterThanOrEqual(2); // [G, H]

      // 3. RouteStop records were replaced with 6 stops (S, P1, P2, D1, D2, B) in continuous order 1..6
      expect(mockPrisma.routeStop.deleteMany).toHaveBeenCalledWith({
        where: { tripId: 10 },
      });
      expect(mockPrisma.routeStop.createMany).toHaveBeenCalledTimes(1);
      const createdStops = mockPrisma.routeStop.createMany.mock.calls[0][0].data;
      expect(createdStops).toHaveLength(6);
      expect(createdStops.map((s: any) => s.stopOrder)).toEqual([
        1, 2, 3, 4, 5, 6,
      ]);
      expect(createdStops[0].phase).toBe('PICKUP_ZONE');
      expect(createdStops[5].phase).toBe('DROPOFF_ZONE');

      // 4. Existing passenger (booking 301) had their ETA silently updated in DB
      expect(mockPrisma.booking.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 301 },
          data: expect.objectContaining({
            estimatedPickupTime: expect.any(Date),
            estimatedDropoffTime: expect.any(Date),
            pickupWindowStart: expect.any(Date),
            pickupWindowEnd: expect.any(Date),
          }),
        }),
      );

      // 5. Hold notification sent ONLY to new passenger (201); driver notified after PayOS PAID; existing passenger (200) never spammed
      const createdNotifications =
        mockPrisma.notification.createMany.mock.calls[0][0].data;
      const notifiedUserIds = createdNotifications.map((n: any) => n.userId);
      expect(notifiedUserIds).toContain(201);
      expect(notifiedUserIds).not.toContain(200);
    });

    it('should route G -> J -> H when there is an en-route passenger J on the highway (Phase 2 ROUTE)', async () => {
      // Simulate PostGIS returning en-route pickup on highway segment EK (in_pickup_zone = false, p_highway = true)
      mockPrisma.$queryRawUnsafe.mockResolvedValue([
        {
          has_route_line: true,
          p_zone: false,
          p_route: true,
          p_highway: true,
          d_zone: true,
          d_route: true,
          d_highway: false,
          d_in_p_zone: false,
          pos_p: 0.45,
          pos_d: 0.95,
          p_closest_lat: 15.55,
          p_closest_lng: 108.52,
          p_walk_m: 120,
          d_closest_lat: 16.045,
          d_closest_lng: 108.205,
          d_walk_m: 30,
        },
      ]);

      // Trip already has Passenger 1 in Phase 1 (PICKUP_ZONE) & Phase 3 (DROPOFF_ZONE)
      mockPrisma.trip.findUnique.mockResolvedValue(
        createBaseTrip({
          availableSeats: 3,
          seatsOffered: 4,
          bookings: [
            {
              id: 301,
              passengerId: 200,
              passengerCount: 1,
              pickupLat: 15.121,
              pickupLng: 108.791,
              pickupAddress: 'Khách 1 - Nội đô QNg',
              dropoffLat: 16.048,
              dropoffLng: 108.202,
              dropoffAddress: 'Khách 1 - Nội đô ĐN',
              status: 'CONFIRMED',
            },
          ],
        }),
      );

      mockRouteProvider.route.mockResolvedValue({
        polyline: 'mid_route_G_to_J_to_H',
        distanceM: 115000,
        durationSec: 5400,
        legs: [
          { distanceM: 50000, durationSec: 2400 },
          { distanceM: 65000, durationSec: 3000 },
        ],
      });

      const result = await service.createBooking(205, {
        tripId: 10,
        seats: 1,
        pickup: {
          lat: 15.551,
          lng: 108.521,
          address: 'Nút giao Tam Kỳ (Cao tốc)',
        },
        dropoff: {
          lat: 16.045,
          lng: 108.205,
          address: 'Trung tâm Đà Nẵng',
        },
      });

      expect(result.status).toBe('PENDING');
      expect(result.pickupMode).toBe('EN_ROUTE');

      // Verify RouteProvider was called with 3 waypoints: [G, J, H]
      expect(mockRouteProvider.route).toHaveBeenCalledTimes(1);
      const midWaypoints = mockRouteProvider.route.mock.calls[0][0];
      expect(midWaypoints).toHaveLength(3);

      // Verify RouteStop has Phase 2 ROUTE stop in between PICKUP_ZONE and DROPOFF_ZONE
      const createdStops = mockPrisma.routeStop.createMany.mock.calls[0][0].data;
      const phases = createdStops.map((s: any) => s.phase);
      expect(phases).toEqual([
        'PICKUP_ZONE', // S (Origin)
        'PICKUP_ZONE', // G (Khách 1 pickup)
        'ROUTE', // J (Khách 2 en-route pickup on highway)
        'DROPOFF_ZONE', // H (Dropoff 1)
        'DROPOFF_ZONE', // Dropoff 2
        'DROPOFF_ZONE', // B (Destination)
      ]);
    });
  });

  // ──────────── 3. Constraint Violations (C1–C6 -> 409 TRIP_NOT_FEASIBLE) ────────────

  describe('Hard Constraints Verification (C1–C6)', () => {
    it('should allow Phase 1 pickup time to scale flexibly beyond old 45m/2h budget without C5 rejection', async () => {
      // Make matrix durations 3600s = 60m per leg (exceeding old H_A 45m budget)
      mockMatrixBuilder.buildSquareMatrix.mockImplementation(
        async (coords: any[]) => {
          const n = coords.length;
          const durationsSec = Array.from({ length: n }, (_, i) =>
            Array.from({ length: n }, (__, j) => (i === j ? 0 : 3600)),
          );
          const distancesM = Array.from({ length: n }, (_, i) =>
            Array.from({ length: n }, (__, j) => (i === j ? 0 : 25000)),
          );
          return { durationsSec, distancesM, cacheHitCount: 0, apiFetchCount: 1 };
        },
      );

      const res = await service.createBooking(201, {
        tripId: 10,
        seats: 1,
        pickup: { lat: 15.125, lng: 108.795, address: 'Điểm đón xa' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'Điểm trả ĐN' },
      });

      expect(res.status).toBe('PENDING');
      expect(res.reoptimization?.totalDriverDurationSec).toBeGreaterThan(2700);
    });

    it('should throw 409 TRIP_NOT_FEASIBLE when target arrival time cannot be met (departure pushed into past)', async () => {
      // Trip with target arrival time where route duration pushes departure into the past
      const targetArrival = new Date(Date.now() + 30 * 3600 * 1000); // 30h ahead
      const tripWithTarget = createBaseTrip({
        targetArrivalTime: targetArrival,
        departureTime: new Date(targetArrival.getTime() - 2 * 3600 * 1000),
      });
      mockPrisma.trip.findUnique.mockResolvedValue(tripWithTarget);

      // Matrix duration of 20 hours per leg, pushing required departure 40h into the past (before now)
      mockMatrixBuilder.buildSquareMatrix.mockImplementation(
        async (coords: any[]) => {
          const n = coords.length;
          const durationsSec = Array.from({ length: n }, (_, i) =>
            Array.from({ length: n }, (__, j) => (i === j ? 0 : 72000)),
          );
          return { durationsSec, distancesM: [], cacheHitCount: 0, apiFetchCount: 1 };
        },
      );

      await expect(
        service.createBooking(201, {
          tripId: 10,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'Điểm đón xa' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'Điểm trả ĐN' },
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw 409 TRIP_NOT_FEASIBLE when Detour Fairness (C4) is violated for an existing passenger', async () => {
      mockPrisma.trip.findUnique.mockResolvedValue(
        createBaseTrip({
          pickupTimeLimitMin: 120,
          dropoffTimeLimitMin: 120,
          bookings: [
            {
              id: 301,
              passengerId: 200,
              passengerCount: 1,
              pickupLat: 15.121,
              pickupLng: 108.791,
              pickupAddress: 'Khách 1 - QNg',
              dropoffLat: 16.048,
              dropoffLng: 108.202,
              dropoffAddress: 'Khách 1 - ĐN',
              status: 'CONFIRMED',
            },
          ],
        }),
      );

      // Make mid-route duration very long (e.g. 36,000s = 10h) so actualInVehicleSec > 1.5 * directDurationSec + 20m
      mockRouteProvider.route.mockResolvedValue({
        polyline: 'huge_detour_polyline',
        distanceM: 350000,
        durationSec: 36000,
        hasToll: false,
        hasCongestion: false,
      });

      await expect(
        service.createBooking(201, {
          tripId: 10,
          seats: 1,
          pickup: { lat: 15.125, lng: 108.795, address: 'Khách 2 - QNg' },
          dropoff: { lat: 16.045, lng: 108.205, address: 'Khách 2 - ĐN' },
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ──────────── 4. Cancellation + Dynamic Re-optimization (Task 4.4) ────────────

  describe('cancelBooking (Task 4.4)', () => {
    it('should cancel booking, compute 100% refund (>2h), re-optimize remaining passengers via Held-Karp, and restore seats', async () => {
      const tripWithTwoBookings = createBaseTrip({
        availableSeats: 1,
        seatsOffered: 4,
        bookings: [
          {
            id: 301,
            passengerId: 200,
            passengerCount: 2,
            pickupLat: 15.121,
            pickupLng: 108.791,
            pickupAddress: 'Khách 1 - QNg',
            dropoffLat: 16.048,
            dropoffLng: 108.202,
            dropoffAddress: 'Khách 1 - ĐN',
            status: 'CONFIRMED',
          },
          {
            id: 501,
            passengerId: 201,
            passengerCount: 1,
            pickupLat: 15.125,
            pickupLng: 108.795,
            pickupAddress: 'Khách 2 - QNg',
            dropoffLat: 16.045,
            dropoffLng: 108.205,
            dropoffAddress: 'Khách 2 - ĐN',
            status: 'CONFIRMED',
          },
        ],
      });

      mockPrisma.booking.findUnique.mockResolvedValue({
        id: 501,
        tripId: 10,
        passengerId: 201,
        passengerCount: 1,
        totalPrice: 150000,
        status: 'CONFIRMED',
        trip: tripWithTwoBookings,
      });
      mockPrisma.trip.findUnique.mockResolvedValue(tripWithTwoBookings);

      const cancelRes = await service.cancelBooking(501, 201, {
        cancellationReason: 'Thay đổi lịch trình cá nhân',
      });

      expect(cancelRes.bookingId).toBe(501);
      expect(cancelRes.status).toBe('CANCELLED');
      expect(cancelRes.refundPercent).toBe(100);
      expect(cancelRes.refundAmount).toBe(150000);
      expect(cancelRes.reoptimization.remainingBookingsCount).toBe(1);

      // Verify remaining passenger 301's route stops (S, P_301, D_301, B = 4 stops) were re-created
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

      // Verify trip availableSeats restored from 1 -> 2
      expect(mockPrisma.trip.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10 },
          data: expect.objectContaining({
            availableSeats: 2,
            status: 'PARTIALLY_BOOKED',
          }),
        }),
      );
    });
  });

  // ──────────── 5. Concurrency & Race Condition Protection ────────────

  describe('Concurrent Booking Race Condition (Distributed Lock)', () => {
    it('should serialize 2 concurrent bookings for the last 1 seat so only 1 succeeds and the 2nd fails with 409', async () => {
      // Simulate stateful trip in DB with only 1 seat remaining
      let currentAvailableSeats = 1;
      let currentStatus = 'PARTIALLY_BOOKED';
      const activeBookings: any[] = [];

      mockPrisma.trip.findUnique.mockImplementation(async () =>
        createBaseTrip({
          availableSeats: currentAvailableSeats,
          seatsOffered: 4,
          status: currentStatus,
          bookings: [...activeBookings],
        }),
      );

      mockPrisma.booking.create.mockImplementation(async ({ data }: any) => {
        const created = {
          id: 600 + activeBookings.length + 1,
          ...data,
          trip: createBaseTrip(),
          passenger: {
            id: data.passengerId,
            fullname: `Passenger ${data.passengerId}`,
            avatarUrl: null,
          },
        };
        activeBookings.push(created);
        return created;
      });

      mockPrisma.trip.update.mockImplementation(async ({ data }: any) => {
        if (data.availableSeats !== undefined) {
          currentAvailableSeats = data.availableSeats;
        }
        if (data.status !== undefined) {
          currentStatus = data.status;
        }
        return createBaseTrip({
          availableSeats: currentAvailableSeats,
          status: currentStatus,
        });
      });

      // Fire 2 booking requests at the exact same millisecond for tripId=10
      const req1 = service.createBooking(301, {
        tripId: 10,
        seats: 1,
        pickup: { lat: 15.122, lng: 108.792, address: 'Khách 301' },
        dropoff: { lat: 16.042, lng: 108.202, address: 'Đà Nẵng 301' },
      });

      const req2 = service.createBooking(302, {
        tripId: 10,
        seats: 1,
        pickup: { lat: 15.124, lng: 108.794, address: 'Khách 302' },
        dropoff: { lat: 16.044, lng: 108.204, address: 'Đà Nẵng 302' },
      });

      const outcomes = await Promise.allSettled([req1, req2]);

      const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
      const rejected = outcomes.filter((o) => o.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
        ConflictException,
      );
      expect(currentAvailableSeats).toBe(0);
      expect(currentStatus).toBe('FULL');
    });
  });
});
