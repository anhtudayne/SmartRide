/**
 * ============================================================================
 * MILESTONE 4 — CHALLENGER 2: ADVERSARIAL STRESS TEST SPEC
 * 24h Freeze Mechanism, Booking Lockout & In-App Notification Integrity
 * ============================================================================
 *
 * EMPIRICAL CHALLENGES:
 * 1. BullMQ delayed job delay calculation anchored to T_0 - 24h (1440 min)
 *    vs legacy T_dep - 2h.
 * 2. Booking lockout invariants when now >= T_0 - 24h or trip.isFrozen = true.
 * 3. In-App Notification delivery and recipient routing:
 *    - Passenger confirmed pickup window (±10m)
 *    - Driver recipient routed to trip.driver.userId (NEVER trip.driverId)
 *    - Explicit directive to Trip Details screen with stop order & schedule
 * 4. Edge cases: late trip postings (< 24h), boundary ms precision,
 *    terminal states, idempotency, and timezone crossing.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  BookingStatus,
  NotificationType,
  StopPhase,
  StopType,
  TripStatus,
} from '@prisma/client';
import { FreezeTripProcessor, formatTimeVN } from './freeze-trip.processor.js';
import { RemindPassengerProcessor } from './remind-passenger.processor.js';
import { RemindDriverProcessor } from './remind-driver.processor.js';
import { SchedulerService } from './scheduler.service.js';
import { EtaCalculatorService } from '../booking-engine/eta-calculator.service.js';
import { BookingEngineService } from '../booking-engine/booking-engine.service.js';
import { SqlFilterService } from '../trip-search/sql-filter.service.js';
import { HeldKarpService } from '../optimization/held-karp.service.js';
import { PhaseDecomposerService } from '../optimization/phase-decomposer.service.js';
import { ConstraintCheckerService } from '../optimization/constraint-checker.service.js';

describe('Milestone 4 — Challenger 2: 24h Freeze Mechanism & Notification Adversarial Suite', () => {
  // ──────────────────────────────────────────────────────────────────────────
  // 1. BullMQ Delay Calculation & Timing Anchor (T_0 - 24h = 1440m)
  // ──────────────────────────────────────────────────────────────────────────
  describe('Suite 1: BullMQ Delayed Job Delay Calculation ($T_0 - 24h$)', () => {
    let schedulerService: SchedulerService;
    let mockFreezeQueue: any;
    let mockRemindDriverQueue: any;
    let mockRemindPassengerQueue: any;
    let mockPrisma: any;
    let mockFreezeProcessor: any;
    let mockRemindPassenger: any;
    let mockRemindDriver: any;

    beforeEach(() => {
      mockFreezeQueue = {
        add: vi.fn().mockResolvedValue({ id: 'freeze-job-id' }),
        getJob: vi.fn().mockResolvedValue(null),
      };
      mockRemindDriverQueue = {
        add: vi.fn().mockResolvedValue({ id: 'driver-job-id' }),
      };
      mockRemindPassengerQueue = {
        add: vi.fn().mockResolvedValue({ id: 'passenger-job-id' }),
      };
      mockPrisma = {
        trip: { findUnique: vi.fn() },
      };
      mockFreezeProcessor = {
        executeFreezeTrip: vi.fn(),
      };
      mockRemindPassenger = {
        executeRemindPassenger: vi.fn(),
      };
      mockRemindDriver = {
        executeRemindDriver: vi.fn(),
      };

      schedulerService = new SchedulerService(
        mockPrisma,
        mockFreezeProcessor,
        mockRemindPassenger,
        mockRemindDriver,
        mockFreezeQueue,
        mockRemindDriverQueue,
        mockRemindPassengerQueue,
      );
    });

    it('1.1. Invariant: BullMQ delay is strictly anchored to T_0 - 24h (NOT departureTime - 2h)', async () => {
      const nowMs = Date.now();
      // Target arrival T_0 is in 48 hours
      const targetArrival = new Date(nowMs + 48 * 3600 * 1000);
      // Departure is in 44 hours
      const departure = new Date(nowMs + 44 * 3600 * 1000);

      const summary = await schedulerService.scheduleTripJobs(
        901,
        targetArrival,
        1440,
        departure,
      );

      expect(summary.queuedInBullMq).toBe(true);

      const freezeJobCall = mockFreezeQueue.add.mock.calls.find(
        (c: any[]) => c[1]?.tripId === 901,
      );
      expect(freezeJobCall).toBeDefined();

      const delay = freezeJobCall[2].delay;
      // Target arrival - 24h = 48h - 24h = 24h = 86,400,000 ms from nowMs
      const expectedDelayMs = 24 * 3600 * 1000;
      expect(delay).toBeGreaterThanOrEqual(expectedDelayMs - 1000);
      expect(delay).toBeLessThanOrEqual(expectedDelayMs + 1000);

      // Counter-factual verification: if it had been anchored to departureTime - 2h (44h - 2h = 42h)
      const erroneousLegacyDelayMs = 42 * 3600 * 1000;
      expect(Math.abs(delay - erroneousLegacyDelayMs)).toBeGreaterThan(
        15 * 3600 * 1000,
      );
    });

    it('1.2. Invariant: scheduleTripJobs defaults freezeBeforeMin to 1440 (24h) when omitted', async () => {
      const nowMs = Date.now();
      const targetArrival = new Date(nowMs + 36 * 3600 * 1000);

      // Call without specifying freezeBeforeMin (relying on default parameter)
      const summary = await schedulerService.scheduleTripJobs(902, targetArrival);

      expect(summary.queuedInBullMq).toBe(true);
      const freezeJobCall = mockFreezeQueue.add.mock.calls.find(
        (c: any[]) => c[1]?.tripId === 902,
      );
      const delay = freezeJobCall[2].delay;
      // 36h - 24h = 12h = 43,200,000 ms
      const expectedDelayMs = 12 * 3600 * 1000;
      expect(delay).toBeGreaterThanOrEqual(expectedDelayMs - 1000);
      expect(delay).toBeLessThanOrEqual(expectedDelayMs + 1000);
    });

    it('1.3. Edge Case: Late trip posting (< 24h before T_0) skips auto-freeze delay 0 so driver can freeze manually', async () => {
      const nowMs = Date.now();

      // Case A: Trip posted 18 hours before target arrival (6 hours past cutoff)
      const arrival18h = new Date(nowMs + 18 * 3600 * 1000);
      const summaryA = await schedulerService.scheduleTripJobs(903, arrival18h);
      const callA = mockFreezeQueue.add.mock.calls.find(
        (c: any[]) => c[1]?.tripId === 903,
      );
      expect(summaryA.queuedInBullMq).toBe(false);
      expect(callA).toBeUndefined();

      // Case B: Trip posted 1 hour before target arrival
      const arrival1h = new Date(nowMs + 1 * 3600 * 1000);
      const summaryB = await schedulerService.scheduleTripJobs(904, arrival1h);
      const callB = mockFreezeQueue.add.mock.calls.find(
        (c: any[]) => c[1]?.tripId === 904,
      );
      expect(summaryB.queuedInBullMq).toBe(false);
      expect(callB).toBeUndefined();

      // Case C: Target arrival already in the past
      const arrivalPast = new Date(nowMs - 2 * 3600 * 1000);
      const summaryC = await schedulerService.scheduleTripJobs(905, arrivalPast);
      const callC = mockFreezeQueue.add.mock.calls.find(
        (c: any[]) => c[1]?.tripId === 905,
      );
      expect(summaryC.queuedInBullMq).toBe(false);
      expect(callC).toBeUndefined();
    });

    it('1.4. Invariant: Defensive handling of inverted time inputs (targetArrival < departure)', async () => {
      const nowMs = Date.now();
      const timeEarly = new Date(nowMs + 30 * 3600 * 1000);
      const timeLate = new Date(nowMs + 40 * 3600 * 1000);

      // Pass inverted: early as 1st param, late as departure
      await schedulerService.scheduleTripJobs(906, timeEarly, 1440, timeLate);

      const freezeJobCall = mockFreezeQueue.add.mock.calls.find(
        (c: any[]) => c[1]?.tripId === 906,
      );
      // Math.max guarantees targetArrivalMs = timeLate (now + 40h)
      // delay = (now + 40h) - 24h - now = 16h
      const expectedDelay = 16 * 3600 * 1000;
      expect(freezeJobCall[2].delay).toBeGreaterThanOrEqual(expectedDelay - 1000);
      expect(freezeJobCall[2].delay).toBeLessThanOrEqual(expectedDelay + 1000);
    });

    it('1.5. Fuzzing: 50 randomized time offsets queue when T_0 - 24h > now and skip auto-freeze otherwise', async () => {
      const nowMs = Date.now();

      for (let i = 0; i < 50; i++) {
        // Random offset from -12h to +72h
        const offsetHours = -12 + Math.random() * 84;
        const arrivalDate = new Date(nowMs + offsetHours * 3600 * 1000);
        const tripId = 1000 + i;

        const summary = await schedulerService.scheduleTripJobs(tripId, arrivalDate);

        const call = mockFreezeQueue.add.mock.calls.find(
          (c: any[]) => c[1]?.tripId === tripId,
        );
        const expectedDelay = Math.round((offsetHours - 24) * 3600 * 1000);

        if (expectedDelay > 1000) {
          expect(summary.queuedInBullMq).toBe(true);
          expect(call).toBeDefined();
          expect(Math.abs(call[2].delay - expectedDelay)).toBeLessThan(2000);
        } else if (expectedDelay < -1000) {
          expect(summary.queuedInBullMq).toBe(false);
          expect(call).toBeUndefined();
        }
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // 2. Booking Lockout Invariants (now >= T_0 - 24h or trip.isFrozen = true)
  // ──────────────────────────────────────────────────────────────────────────
  describe('Suite 2: Booking Lockout Invariants (Cutoff & Freeze)', () => {
    let bookingEngine: BookingEngineService;
    let sqlFilter: SqlFilterService;
    let mockPrisma: any;
    let mockSysConfig: any;
    let mockMatrixBuilder: any;
    let mockRouteProvider: any;
    let phaseDecomposer: PhaseDecomposerService;
    let constraintChecker: ConstraintCheckerService;
    let etaCalculator: EtaCalculatorService;

    const baseValidTrip = (overrides: Record<string, any> = {}) => ({
      id: 201,
      driverId: 10,
      vehicleId: 2,
      originAddress: 'Quảng Ngãi',
      originLat: 15.12,
      originLng: 108.79,
      destinationAddress: 'Đà Nẵng',
      destinationLat: 16.05,
      destinationLng: 108.2,
      exitPointLat: 15.22,
      exitPointLng: 108.72,
      entryPointLat: 15.96,
      entryPointLng: 108.25,
      targetArrivalTime: new Date(Date.now() + 48 * 3600 * 1000), // +48h (> 24h cutoff)
      departureTime: new Date(Date.now() + 44 * 3600 * 1000),
      availableSeats: 4,
      seatsOffered: 4,
      pricePerSeat: 150000,
      isFrozen: false,
      status: TripStatus.OPEN_FOR_BOOKING,
      driver: {
        id: 10,
        userId: 88,
        user: { id: 88, fullname: 'Tài xế Nguyễn Văn A' },
      },
      vehicle: { id: 2, seatCapacity: 7 },
      routeDetail: {
        tripId: 201,
        totalDistanceKm: 130,
        totalDurationMin: 120,
        polyline: 'polyline_str',
      },
      routeStops: [],
      bookings: [],
      ...overrides,
    });

    beforeEach(() => {
      mockSysConfig = {
        getNumber: vi.fn().mockImplementation(async (k: string) => {
          const cfg: Record<string, number> = {
            BOOKING_CUTOFF_MIN: 1440,
            FREEZE_BEFORE_MIN: 1440,
            SERVICE_TIME_SEC: 120,
            EPSILON_MINUS: 10,
            EPSILON_PLUS: 10,
          };
          return cfg[k] ?? 30;
        }),
      };

      const heldKarp = new HeldKarpService();
      phaseDecomposer = new PhaseDecomposerService(heldKarp);
      constraintChecker = new ConstraintCheckerService(mockSysConfig);
      etaCalculator = new EtaCalculatorService(mockSysConfig);

      mockMatrixBuilder = {
        buildSquareMatrix: vi.fn().mockResolvedValue({
          durationsSec: [[0, 200], [200, 0]],
          distancesM: [[0, 2000], [2000, 0]],
          cacheHitCount: 4,
          apiFetchCount: 0,
        }),
      };

      mockRouteProvider = {
        route: vi.fn().mockResolvedValue({
          polyline: 'committed_polyline',
          distanceM: 120000,
          durationSec: 5400,
          hasToll: true,
          hasCongestion: false,
        }),
      };

      mockPrisma = {
        $queryRawUnsafe: vi.fn().mockResolvedValue([
          {
            in_pickup_zone: true,
            in_dropoff_zone: true,
            in_pickup_in_origin: true,
            in_dropoff_in_origin: false,
            near_route_pickup: true,
            near_route_dropoff: true,
            pickup_fraction: 0.1,
            dropoff_fraction: 0.9,
            pickup_walk_m: 50,
            dropoff_walk_m: 50,
          },
        ]),
        trip: {
          findUnique: vi.fn(),
          findMany: vi.fn(),
          update: vi.fn(),
        },
        booking: {
          create: vi.fn(),
          update: vi.fn(),
          findMany: vi.fn().mockResolvedValue([]),
        },
        routeStop: {
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
          createMany: vi.fn().mockResolvedValue({ count: 2 }),
          findMany: vi.fn().mockResolvedValue([]),
        },
        notification: {
          createMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        $transaction: vi.fn().mockImplementation(async (cb: any) => cb(mockPrisma)),
      };

      bookingEngine = new BookingEngineService(
        mockPrisma,
        mockMatrixBuilder,
        mockRouteProvider,
        phaseDecomposer,
        constraintChecker,
        etaCalculator,
        mockSysConfig,
      );

      sqlFilter = new SqlFilterService(mockPrisma);
    });

    it('2.1. Invariant: Booking is rejected with TRIP_FROZEN when trip.isFrozen = true', async () => {
      // Even if targetArrivalTime is 7 days in the future, if trip is frozen, reject!
      const frozenTrip = baseValidTrip({
        isFrozen: true,
        targetArrivalTime: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      });
      mockPrisma.trip.findUnique.mockResolvedValue(frozenTrip);

      await expect(
        bookingEngine.createBooking(555, {
          tripId: 201,
          seats: 1,
          pickupAddress: 'Quảng Ngãi',
          pickupLat: 15.13,
          pickupLng: 108.8,
          dropoffAddress: 'Đà Nẵng',
          dropoffLat: 16.04,
          dropoffLng: 108.21,
        }),
      ).rejects.toThrowError(
        expect.objectContaining({
          response: expect.objectContaining({
            code: 'TRIP_FROZEN',
          }),
        }),
      );
    });

    it('2.2. Invariant: Booking is rejected with CUTOFF_EXCEEDED when now >= T_0 - 24h', async () => {
      // Trip is NOT frozen yet, but targetArrivalTime is within 23 hours (< 24h cutoff)
      const pastCutoffTrip = baseValidTrip({
        isFrozen: false,
        targetArrivalTime: new Date(Date.now() + 23 * 3600 * 1000), // cutoff was 1 hour ago
      });
      mockPrisma.trip.findUnique.mockResolvedValue(pastCutoffTrip);

      await expect(
        bookingEngine.createBooking(555, {
          tripId: 201,
          seats: 1,
          pickupAddress: 'Quảng Ngãi',
          pickupLat: 15.13,
          pickupLng: 108.8,
          dropoffAddress: 'Đà Nẵng',
          dropoffLat: 16.04,
          dropoffLng: 108.21,
        }),
      ).rejects.toThrowError(
        expect.objectContaining({
          response: expect.objectContaining({
            code: 'CUTOFF_EXCEEDED',
          }),
        }),
      );
    });

    it('2.3. Boundary precision: now exactly at T_0 - 24h triggers CUTOFF_EXCEEDED', async () => {
      // Test exact millisecond boundary
      const exactCutoffTarget = new Date(Date.now() + 24 * 60 * 60 * 1000);
      mockPrisma.trip.findUnique.mockResolvedValue(
        baseValidTrip({
          isFrozen: false,
          targetArrivalTime: exactCutoffTarget,
        }),
      );

      await expect(
        bookingEngine.createBooking(555, {
          tripId: 201,
          seats: 1,
          pickupAddress: 'Quảng Ngãi',
          pickupLat: 15.13,
          pickupLng: 108.8,
          dropoffAddress: 'Đà Nẵng',
          dropoffLat: 16.04,
          dropoffLng: 108.21,
        }),
      ).rejects.toThrowError(
        expect.objectContaining({
          response: expect.objectContaining({
            code: 'CUTOFF_EXCEEDED',
          }),
        }),
      );
    });

    it('2.4. Concurrency race condition: freshTrip.isFrozen checked inside transaction', async () => {
      // Initial fetch: trip.isFrozen = false (booking engine continues)
      // Transaction fetch: freshTrip.isFrozen = true (another concurrent worker or driver frozen it)
      const unfrozenInitial = baseValidTrip({ isFrozen: false });
      const frozenConcurrent = baseValidTrip({ isFrozen: true });

      let callCount = 0;
      mockPrisma.trip.findUnique.mockImplementation(async () => {
        callCount++;
        return callCount === 1 ? unfrozenInitial : frozenConcurrent;
      });

      await expect(
        bookingEngine.createBooking(555, {
          tripId: 201,
          seats: 1,
          pickupAddress: 'Quảng Ngãi',
          pickupLat: 15.13,
          pickupLng: 108.8,
          dropoffAddress: 'Đà Nẵng',
          dropoffLat: 16.04,
          dropoffLng: 108.21,
        }),
      ).rejects.toThrowError(
        expect.objectContaining({
          response: expect.objectContaining({
            code: 'TRIP_FROZEN',
          }),
        }),
      );

      // Verify no booking was created in tx
      expect(mockPrisma.booking.create).not.toHaveBeenCalled();
    });

    it('2.5. Search funnel SqlFilterService excludes frozen trips and trips past T_0 - 24h', async () => {
      const now = Date.now();
      const mockTripList = [
        // Trip 1: Valid (+36h, isFrozen: false) -> MATCH
        baseValidTrip({
          id: 301,
          targetArrivalTime: new Date(now + 36 * 3600 * 1000),
          departureTime: new Date(now + 32 * 3600 * 1000),
          isFrozen: false,
        }),
        // Trip 2: Past 24h cutoff (+20h, isFrozen: false) -> EXCLUDED
        baseValidTrip({
          id: 302,
          targetArrivalTime: new Date(now + 20 * 3600 * 1000),
          departureTime: new Date(now + 17 * 3600 * 1000),
          isFrozen: false,
        }),
        // Trip 3: Frozen (+36h, isFrozen: true) -> EXCLUDED
        baseValidTrip({
          id: 303,
          targetArrivalTime: new Date(now + 36 * 3600 * 1000),
          departureTime: new Date(now + 32 * 3600 * 1000),
          isFrozen: true,
        }),
        // Trip 4: Legacy cutoff (< 120m, no targetArrivalTime) -> EXCLUDED
        baseValidTrip({
          id: 304,
          targetArrivalTime: null,
          departureTime: new Date(now + 60 * 60 * 1000),
          bookingCutoffMin: 120,
          isFrozen: false,
        }),
      ];

      mockPrisma.trip.findMany.mockResolvedValue(mockTripList);

      const filtered = await sqlFilter.filter({
        seats: 1,
        date: new Date(now + 30 * 3600 * 1000).toISOString().slice(0, 10),
      } as any);

      // Only Trip 1 should pass
      expect(filtered.length).toBe(1);
      expect(filtered[0].id).toBe(301);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // 3. Notification Delivery & Recipient Routing Integrity
  // ──────────────────────────────────────────────────────────────────────────
  describe('Suite 3: Notification Payload & Recipient Routing Integrity', () => {
    let freezeProcessor: FreezeTripProcessor;
    let mockPrisma: any;
    let mockNotifications: any;
    let mockRouteProvider: any;
    let etaCalculator: EtaCalculatorService;

    // Fixed UTC time: 2026-11-10T01:00:00.000Z = 08:00 AM VN (UTC+7)
    const departureTimeUtc = new Date('2026-11-10T01:00:00.000Z');

    const makeMockMultiPassengerTrip = (overrides: Record<string, any> = {}) => ({
      id: 401,
      driverId: 88, // Driver Table PK (DIFFERENT from User.id)
      vehicleId: 15,
      originAddress: 'Bến xe Quảng Ngãi',
      originLat: 15.12,
      originLng: 108.79,
      destinationAddress: 'Bến xe Đà Nẵng',
      destinationLat: 16.05,
      destinationLng: 108.2,
      departureTime: departureTimeUtc,
      isFrozen: false,
      frozenAt: null,
      status: TripStatus.PARTIALLY_BOOKED,
      driver: {
        id: 88,
        userId: 9999, // User Table Foreign Key for Driver Notification
        user: { id: 9999, fullname: 'Tài xế Nguyễn Văn Trực' },
      },
      routeDetail: {
        tripId: 401,
        encodedPolyline: 'old_poly',
      },
      routeStops: [
        {
          id: 11,
          tripId: 401,
          stopOrder: 1,
          stopType: StopType.ORIGIN,
          phase: StopPhase.PICKUP_ZONE,
          latitude: 15.12,
          longitude: 108.79,
          address: 'Bến xe Quảng Ngãi',
          passengerCount: null,
          bookingId: null,
        },
        {
          id: 12,
          tripId: 401,
          stopOrder: 2,
          stopType: StopType.PICKUP,
          phase: StopPhase.PICKUP_ZONE,
          latitude: 15.14,
          longitude: 108.78,
          address: 'Điểm đón Khách 1',
          passengerCount: 2,
          bookingId: 701,
        },
        {
          id: 13,
          tripId: 401,
          stopOrder: 3,
          stopType: StopType.PICKUP,
          phase: StopPhase.PICKUP_ZONE,
          latitude: 15.16,
          longitude: 108.77,
          address: 'Điểm đón Khách 2',
          passengerCount: 1,
          bookingId: 702,
        },
        {
          id: 14,
          tripId: 401,
          stopOrder: 4,
          stopType: StopType.DROPOFF,
          phase: StopPhase.DROPOFF_ZONE,
          latitude: 16.03,
          longitude: 108.22,
          address: 'Điểm trả Khách 1',
          passengerCount: 2,
          bookingId: 701,
        },
        {
          id: 15,
          tripId: 401,
          stopOrder: 5,
          stopType: StopType.DROPOFF,
          phase: StopPhase.DROPOFF_ZONE,
          latitude: 16.04,
          longitude: 108.21,
          address: 'Điểm trả Khách 2',
          passengerCount: 1,
          bookingId: 702,
        },
        {
          id: 16,
          tripId: 401,
          stopOrder: 6,
          stopType: StopType.DESTINATION,
          phase: StopPhase.DROPOFF_ZONE,
          latitude: 16.05,
          longitude: 108.2,
          address: 'Bến xe Đà Nẵng',
          passengerCount: null,
          bookingId: null,
        },
      ],
      bookings: [
        {
          id: 701,
          tripId: 401,
          passengerId: 1001, // User ID of Passenger 1
          passengerCount: 2,
          pickupAddress: 'Điểm đón Khách 1',
          pickupLat: 15.14,
          pickupLng: 108.78,
          dropoffAddress: 'Điểm trả Khách 1',
          dropoffLat: 16.03,
          dropoffLng: 108.22,
          status: BookingStatus.CONFIRMED,
          passenger: { id: 1001, fullname: 'Hành khách Lan' },
        },
        {
          id: 702,
          tripId: 401,
          passengerId: 1002, // User ID of Passenger 2
          passengerCount: 1,
          pickupAddress: 'Điểm đón Khách 2',
          pickupLat: 15.16,
          pickupLng: 108.77,
          dropoffAddress: 'Điểm trả Khách 2',
          dropoffLat: 16.04,
          dropoffLng: 108.21,
          status: BookingStatus.CONFIRMED,
          passenger: { id: 1002, fullname: 'Hành khách Tuấn' },
        },
      ],
      ...overrides,
    });

    beforeEach(() => {
      etaCalculator = new EtaCalculatorService();

      mockNotifications = {
        create: vi.fn().mockImplementation(async (userId, type, title, body, refId) => ({
          id: Math.floor(Math.random() * 1000),
          userId,
          notificationType: type,
          title,
          body,
          referenceId: refId,
        })),
      };

      // Legs:
      // S -> P1: 1800s (30m) -> 08:00 + 30m = 08:30 VN
      // P1 -> P2: 600s (10m) + 120s service -> 08:32 + 10m = 08:42 VN
      // P2 -> D1: 3600s (60m)
      // D1 -> D2: 300s (5m)
      // D2 -> B: 300s (5m)
      mockRouteProvider = {
        route: vi.fn().mockResolvedValue({
          polyline: 'frozen_committed_polyline',
          distanceM: 135000,
          durationSec: 6600,
          hasToll: true,
          hasCongestion: false,
          legs: [
            { distanceM: 3000, durationSec: 1800 },
            { distanceM: 2000, durationSec: 600 },
            { distanceM: 125000, durationSec: 3600 },
            { distanceM: 2500, durationSec: 300 },
            { distanceM: 2500, durationSec: 300 },
          ],
        }),
      };

      mockPrisma = {
        trip: {
          findUnique: vi.fn().mockResolvedValue(makeMockMultiPassengerTrip()),
          update: vi.fn().mockResolvedValue({}),
        },
        routeDetail: { update: vi.fn().mockResolvedValue({}) },
        routeStop: { update: vi.fn().mockResolvedValue({}) },
        booking: { update: vi.fn().mockResolvedValue({}) },
        $transaction: vi.fn().mockImplementation(async (cb: any) => cb(mockPrisma)),
      };

      freezeProcessor = new FreezeTripProcessor(
        mockPrisma,
        mockNotifications,
        etaCalculator,
        mockRouteProvider,
      );
    });

    it('3.1. Invariant: Confirmed pickup window is exactly ±10 minutes around promised ETA', async () => {
      const res = await freezeProcessor.executeFreezeTrip(401);

      expect(res.isFrozen).toBe(true);
      expect(res.bookingsUpdated).toBe(2);

      // Verify booking 701 (Passenger 1) ETA window
      const b1Call = mockPrisma.booking.update.mock.calls.find(
        (c: any[]) => c[0]?.where?.id === 701,
      );
      expect(b1Call).toBeDefined();

      const { promisedPickupTime, pickupWindowStart, pickupWindowEnd } = b1Call[0].data;
      const promisedMs = promisedPickupTime.getTime();
      const winStartMs = pickupWindowStart.getTime();
      const winEndMs = pickupWindowEnd.getTime();

      // Delta must be exactly 10 minutes (600,000 ms) on both sides
      expect(promisedMs - winStartMs).toBe(10 * 60 * 1000);
      expect(winEndMs - promisedMs).toBe(10 * 60 * 1000);
      expect(winEndMs - winStartMs).toBe(20 * 60 * 1000);
    });

    it('3.2. Invariant: Passenger notification content contains pickup window and pickup address', async () => {
      await freezeProcessor.executeFreezeTrip(401);

      // Notification 1: Passenger 1 (userId = 1001)
      const p1Notif = mockNotifications.create.mock.calls.find(
        (c: any[]) => c[0] === 1001,
      );
      expect(p1Notif).toBeDefined();
      expect(p1Notif[1]).toBe(NotificationType.TRIP_FROZEN);
      expect(p1Notif[2]).toBe('Chuyến đi #SR-0401 đã được chốt lịch!');
      // Departure 08:00 + 30m leg = 08:30 VN. Window: 08:20 - 08:40
      expect(p1Notif[3]).toContain('08:20 - 08:40');
      expect(p1Notif[3]).toContain('dự kiến là: 08:30');
      expect(p1Notif[3]).toContain('Điểm đón Khách 1');

      // Notification 2: Passenger 2 (userId = 1002)
      const p2Notif = mockNotifications.create.mock.calls.find(
        (c: any[]) => c[0] === 1002,
      );
      expect(p2Notif).toBeDefined();
      expect(p2Notif[1]).toBe(NotificationType.TRIP_FROZEN);
      expect(p2Notif[2]).toBe('Chuyến đi #SR-0401 đã được chốt lịch!');
      expect(p2Notif[3]).toContain('Điểm đón Khách 2');
    });

    it('3.3. Invariant: Driver notification is routed strictly to trip.driver.userId (NEVER trip.driverId)', async () => {
      await freezeProcessor.executeFreezeTrip(401);

      // User ID of driver is 9999; driverId is 88
      const driverCall = mockNotifications.create.mock.calls.find(
        (c: any[]) => c[0] === 9999,
      );
      expect(driverCall).toBeDefined();

      // Ensure NO notification was sent to driverId = 88
      const invalidDriverIdCall = mockNotifications.create.mock.calls.find(
        (c: any[]) => c[0] === 88,
      );
      expect(invalidDriverIdCall).toBeUndefined();
    });

    it('3.4. Invariant: Driver notification explicitly directs driver to Trip Details and aggregates seats', async () => {
      await freezeProcessor.executeFreezeTrip(401);

      const driverCall = mockNotifications.create.mock.calls.find(
        (c: any[]) => c[0] === 9999,
      );
      expect(driverCall).toBeDefined();

      const title = driverCall[2];
      const body = driverCall[3];

      // Title contains formatted departure time (08:00 VN)
      expect(title).toBe('Chuyến đi lúc 08:00 đã chốt lịch đón khách!');

      // Body contains aggregated passenger seats: 2 (Booking 1) + 1 (Booking 2) = 3 passengers
      expect(body).toContain('3 hành khách');

      // Body explicitly directs driver to Trip Details screen
      expect(body).toContain('Chi tiết chuyến đi');
      expect(body).toContain('giờ xuất phát');
      expect(body).toContain('danh sách hành khách cần đón');
    });

    it('3.5. Edge Case 0 bookings: Safe freeze with zero routing calls and driver notification', async () => {
      mockPrisma.trip.findUnique.mockResolvedValue(
        makeMockMultiPassengerTrip({
          bookings: [],
          routeStops: [],
        }),
      );

      const res = await freezeProcessor.executeFreezeTrip(401);

      expect(res.isFrozen).toBe(true);
      expect(res.passengerCount).toBe(0);
      expect(res.bookingsUpdated).toBe(0);

      // Route provider should NOT be called for 0 bookings
      expect(mockRouteProvider.route).not.toHaveBeenCalled();

      // Exactly 1 notification should be generated (for the driver)
      expect(mockNotifications.create).toHaveBeenCalledTimes(1);
      expect(mockNotifications.create).toHaveBeenCalledWith(
        9999, // driver.userId
        NotificationType.TRIP_FROZEN,
        'Chuyến đi lúc 08:00 đã chốt lịch đón khách!',
        expect.stringContaining('chưa có hành khách đặt vé'),
        401,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // 4. Edge Cases, Security & Robustness
  // ──────────────────────────────────────────────────────────────────────────
  describe('Suite 4: Idempotency, Terminal States & Timezone Boundaries', () => {
    let freezeProcessor: FreezeTripProcessor;
    let schedulerService: SchedulerService;
    let mockPrisma: any;
    let mockNotifications: any;
    let mockFreezeQueue: any;

    beforeEach(() => {
      mockNotifications = {
        create: vi.fn().mockResolvedValue({ id: 1 }),
      };
      mockFreezeQueue = {
        add: vi.fn().mockResolvedValue({ id: 'freeze-job' }),
        getJob: vi.fn().mockResolvedValue({ remove: vi.fn().mockResolvedValue({}) }),
      };
      mockPrisma = {
        trip: {
          findUnique: vi.fn(),
          update: vi.fn().mockResolvedValue({}),
        },
        $transaction: vi.fn().mockImplementation(async (cb: any) => cb(mockPrisma)),
      };

      freezeProcessor = new FreezeTripProcessor(
        mockPrisma,
        mockNotifications,
        new EtaCalculatorService(),
      );

      schedulerService = new SchedulerService(
        mockPrisma,
        freezeProcessor,
        {} as any,
        {} as any,
        mockFreezeQueue,
      );
    });

    it('4.1. Idempotency: Duplicate calls to executeFreezeTrip do not duplicate DB writes or notifications', async () => {
      // Trip is ALREADY frozen
      mockPrisma.trip.findUnique.mockResolvedValue({
        id: 501,
        driverId: 10,
        isFrozen: true,
        frozenAt: new Date(),
        status: TripStatus.PARTIALLY_BOOKED,
        bookings: [{ id: 1, status: BookingStatus.CONFIRMED }],
        routeStops: [],
        driver: { userId: 99 },
      });

      const res = await freezeProcessor.executeFreezeTrip(501);

      expect(res.alreadyFrozen).toBe(true);
      expect(res.bookingsUpdated).toBe(0);
      expect(mockPrisma.trip.update).not.toHaveBeenCalled();
      expect(mockNotifications.create).not.toHaveBeenCalled();
    });

    it('4.2. Terminal Statuses: executeFreezeTrip skips CANCELLED, COMPLETED, and EXPIRED trips', async () => {
      for (const terminalStatus of [
        TripStatus.CANCELLED,
        TripStatus.COMPLETED,
        TripStatus.EXPIRED,
      ]) {
        mockPrisma.trip.findUnique.mockResolvedValue({
          id: 502,
          status: terminalStatus,
          isFrozen: false,
          bookings: [],
        });

        const res = await freezeProcessor.executeFreezeTrip(502);

        expect(res.skipped).toBe(true);
        expect(res.reason).toBe(`TRIP_STATUS_${terminalStatus}`);
        expect(mockPrisma.trip.update).not.toHaveBeenCalled();
        expect(mockNotifications.create).not.toHaveBeenCalled();
      }
    });

    it('4.3. Security: freezeTripNow rejects callers who are not the trip owner driver', async () => {
      mockPrisma.trip.findUnique.mockResolvedValue({
        id: 503,
        driverId: 77, // Real owner
      });

      // Caller is another driver (driverId = 99)
      await expect(
        schedulerService.freezeTripNow(503, { driverId: 99, role: 'DRIVER' }),
      ).rejects.toThrow(ForbiddenException);

      // Caller is non-existent trip
      mockPrisma.trip.findUnique.mockResolvedValueOnce(null);
      await expect(
        schedulerService.freezeTripNow(999, { driverId: 77, role: 'DRIVER' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('4.4. Timezone & Formatting: formatTimeVN correctly renders Vietnam Time (UTC+7) across boundaries', () => {
      // Midnight in VN (17:00 UTC previous day)
      const midnightUtc = new Date('2026-11-09T17:00:00.000Z');
      expect(formatTimeVN(midnightUtc)).toBe('00:00');

      // 00:30 in VN (17:30 UTC previous day)
      const halfPastMidnightUtc = new Date('2026-11-09T17:30:00.000Z');
      expect(formatTimeVN(halfPastMidnightUtc)).toBe('00:30');

      // 23:59 in VN (16:59 UTC same day)
      const lateNightUtc = new Date('2026-11-10T16:59:00.000Z');
      expect(formatTimeVN(lateNightUtc)).toBe('23:59');

      // Null, undefined, invalid date string safety
      expect(formatTimeVN(null)).toBe('--:--');
      expect(formatTimeVN(undefined)).toBe('--:--');
      expect(formatTimeVN('invalid-date')).toBe('--:--');
    });
  });
});
