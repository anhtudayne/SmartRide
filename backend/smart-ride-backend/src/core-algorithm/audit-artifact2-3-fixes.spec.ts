import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { BookingStatus, LuggagePolicy, PaymentStatus, ServiceMode, TripStatus } from '@prisma/client';
import { SqlFilterService } from './trip-search/sql-filter.service.js';
import { PostgisFilterService } from './trip-search/postgis-filter.service.js';
import { MatrixFilterService } from './trip-search/matrix-filter.service.js';
import { WhatifFilterService } from './trip-search/whatif-filter.service.js';
import { HeldKarpService } from './optimization/held-karp.service.js';
import { PhaseDecomposerService } from './optimization/phase-decomposer.service.js';
import { ConstraintCheckerService } from './optimization/constraint-checker.service.js';
import { MatchingScoreService } from './optimization/matching-score.service.js';
import { BookingEngineService } from './booking-engine/booking-engine.service.js';
import { EtaCalculatorService } from './booking-engine/eta-calculator.service.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { PayosService } from '../payments/payos.service.js';

describe('Artifact 2 & Artifact 3 Audit Fixes — Full Regression & Behavior Suite', () => {
  // ──────────── A2-5.4 & A2-5.6.4: SqlFilterService ────────────
  describe('Artifact 2 — SqlFilterService (driver.userId, hierarchical luggage, overnight date)', () => {
    it('filters own trips by driver.userId (not Driver.id) and uses hierarchical luggagePolicy', async () => {
      const mockPrisma = { trip: { findMany: vi.fn().mockResolvedValue([]) } } as any;
      const sqlFilter = new SqlFilterService(mockPrisma);

      await sqlFilter.filter({
        pickup: { lat: 10.77, lng: 106.7 },
        dropoff: { lat: 10.35, lng: 107.08 },
        date: '2026-12-20',
        seats: 1,
        passengerId: 42,
        luggagePolicy: LuggagePolicy.SMALL_ONLY,
      });

      const callArg = mockPrisma.trip.findMany.mock.calls[0][0];
      expect(callArg.where.driver).toEqual({ userId: { not: 42 } });
      expect(callArg.where.driverId).toBeUndefined();
      expect(callArg.where.luggagePolicy).toEqual({
        in: [
          LuggagePolicy.SMALL_ONLY,
          LuggagePolicy.MEDIUM_SUITCASE,
          LuggagePolicy.LARGE_LUGGAGE,
          LuggagePolicy.ANY,
        ],
      });
    });
  });

  // ──────────── A2-5.5: PostgisFilterService (H9 dropoff_zone + unified 20km) ────────────
  describe('Artifact 2 — PostgisFilterService (H9 destination zone & 20km en-route)', () => {
    it('rejects intra-city trips where BOTH pickup and dropoff are inside dropoff_zone (H9)', async () => {
      const mockPrisma = {
        $queryRawUnsafe: vi.fn().mockResolvedValue([
          {
            p_zone: false,
            p_route: true,
            d_zone: true,
            d_route: true,
            d_in_p_zone: false,
            p_in_d_zone: true, // BOTH inside dropoff_zone!
            pos_p: 0.92,
            pos_d: 0.98,
            p_closest_lat: 10.35,
            p_closest_lng: 107.08,
            p_walk_m: 100,
            d_closest_lat: 10.36,
            d_closest_lng: 107.09,
            d_walk_m: 80,
          },
        ]),
      } as any;
      const pgFilter = new PostgisFilterService(mockPrisma, {} as any);

      const res = await pgFilter.filter([{ id: 1 } as any], {
        pickup: { lat: 10.35, lng: 107.08 },
        dropoff: { lat: 10.36, lng: 107.09 },
        date: '2026-12-20',
        seats: 1,
      });
      expect(res).toHaveLength(0);
    });

    it('uses 20 km (20000m) En-Route corridor in PostGIS ST_DWithin and accepts passenger at 18.5 km off-route', async () => {
      const mockPrisma = {
        $queryRawUnsafe: vi.fn().mockResolvedValue([
          {
            p_zone: false,
            p_route: true, // Within 20km corridor!
            d_zone: true,
            d_route: true,
            d_in_p_zone: false,
            p_in_d_zone: false,
            pos_p: 0.42,
            pos_d: 0.96,
            p_closest_lat: 10.75,
            p_closest_lng: 106.95,
            p_walk_m: 18500, // 18.5 km away from main route
            d_closest_lat: 10.35,
            d_closest_lng: 107.08,
            d_walk_m: 50,
          },
        ]),
      } as any;
      const pgFilter = new PostgisFilterService(mockPrisma, {} as any);

      const res = await pgFilter.filter([{ id: 77 } as any], {
        pickup: { lat: 10.88, lng: 107.06 },
        dropoff: { lat: 10.35, lng: 107.08 },
        date: '2026-12-20',
        seats: 1,
      });

      expect(res).toHaveLength(1);
      expect(res[0].isEnRoutePickup).toBe(true);
      expect(res[0].isDoorToDoorPickup).toBe(false);
      expect(res[0].pickupWalkDistanceMeters).toBe(18500);
      // Verify 6th SQL parameter passed to ST_DWithin is 20000m (20 km) AND EN_ROUTE excludes pickup_zone/dropoff_zone
      const sqlArgs = mockPrisma.$queryRawUnsafe.mock.calls[0];
      expect(sqlArgs[0]).toContain('ST_Difference');
      expect(sqlArgs[0]).toContain('en_route_geom');
      expect(sqlArgs[0]).toContain('$6::double precision');
      expect(sqlArgs[6]).toBe(20000);
    });
  });

  // ──────────── A2-5.6.3: MatrixFilterService (H8 Isochrone + entryPoint fallback) ────────────
  describe('Artifact 2 — MatrixFilterService (H8 Isochrone & entryPoint fallback to origin)', () => {
    it('rejects dropoff exceeding dropoffTimeLimitMin (H8 Isochrone) and falls back entryPoint to origin', async () => {
      const mockMatrixBuilder = {
        getDetourMetrics: vi.fn().mockResolvedValue({
          tauOriginToStopSec: 300,
          tauStopToDestSec: 1500, // 25 min > 15 min limit -> MUST REJECT!
          tauDirectSec: 1600,
          detourSec: 200, // detour is small, only Isochrone fails!
        }),
      } as any;
      const mockSysConfig = { getNumber: vi.fn().mockResolvedValue(1.0) } as any;
      const matrixFilter = new MatrixFilterService(mockMatrixBuilder, mockSysConfig);

      const res = await matrixFilter.filter(
        [
          {
            trip: {
              id: 55,
              originLat: 10.77,
              originLng: 106.7,
              destinationLat: 10.35,
              destinationLng: 107.08,
              entryPointLat: null, // missing entryPoint -> must fallback to origin, NOT destination!
              entryPointLng: null,
              pickupTimeLimitMin: 15,
              dropoffTimeLimitMin: 15,
              departureTime: new Date(Date.now() + 48 * 3600 * 1000),
            },
            isDoorToDoorPickup: false,
            isDoorToDoorDropoff: true,
            isEnRoutePickup: true,
            isEnRouteDropoff: false,
            pickupFraction: 0.4,
            dropoffFraction: 0.95,
          },
        ],
        {
          pickup: { lat: 10.6, lng: 106.9 },
          dropoff: { lat: 10.33, lng: 107.05 },
          date: '2026-12-20',
          seats: 1,
        },
      );

      expect(res).toHaveLength(0);
      // Verify first argument to getDetourMetrics was origin (10.77, 106.7), NOT destination
      expect(mockMatrixBuilder.getDetourMetrics.mock.calls[0][0]).toEqual({
        lat: 10.77,
        lng: 106.7,
      });
    });
  });

  // ──────────── A2-5.1, 5.2, 5.3, 5.6.1: WhatifFilterService ────────────
  describe('Artifact 2 — WhatifFilterService (Real S1 Detour, Real Driver Stats, Existing Passenger C4)', () => {
    const heldKarp = new HeldKarpService();
    const phaseDecomposer = new PhaseDecomposerService(heldKarp);
    const constraintChecker = new ConstraintCheckerService();

    it('computes REAL driver detour (not full 120m trip duration) so S1 > 0, and uses real driver statistics', async () => {
      const mockMatrixBuilder = {
        buildSquareMatrix: vi.fn().mockImplementation(async (pts: any[]) => ({
          durationsSec: pts.map((_, i) => pts.map((__, j) => (i === j ? 0 : 180))),
          distancesM: pts.map((_, i) => pts.map((__, j) => (i === j ? 0 : 1500))),
        })),
      } as any;

      const whatif = new WhatifFilterService(
        mockMatrixBuilder,
        phaseDecomposer,
        constraintChecker,
      );

      const futureTarget = new Date(Date.now() + 48 * 3600 * 1000);
      const res = await whatif.filter(
        [
          {
            trip: {
              id: 77,
              originLat: 15.12,
              originLng: 108.79,
              destinationLat: 16.06,
              destinationLng: 108.22,
              exitPointLat: 15.2,
              exitPointLng: 108.75,
              entryPointLat: 15.98,
              entryPointLng: 108.25,
              departureTime: new Date(futureTarget.getTime() - 120 * 60 * 1000),
              targetArrivalTime: futureTarget,
              availableSeats: 4,
              seatsOffered: 4,
              pricePerSeat: 150000,
              optimizationMode: 'PASSENGER_FIRST',
              isFrozen: false,
              driver: {
                statistics: { rating: 4.95, totalReviews: 20, totalTrips: 42 },
              },
              routeDetail: { totalDurationMin: 120, totalDistanceKm: 130 },
              routeStops: [],
              bookings: [],
            },
            isDoorToDoorPickup: true,
            isDoorToDoorDropoff: true,
            isEnRoutePickup: false,
            isEnRouteDropoff: false,
            pickupFraction: 0.0,
            dropoffFraction: 1.0,
            tauOriginToPickupSec: 180,
            tauPickupToExitSec: 300,
            tauEntryToDropoffSec: 300,
            tauDropoffToDestSec: 180,
            pickupDetourSec: 120,
            dropoffDetourSec: 120,
          },
        ],
        {
          pickup: { lat: 15.125, lng: 108.795 },
          dropoff: { lat: 16.055, lng: 108.225 },
          date: '2026-12-20',
          seats: 1,
        },
      );

      expect(res).toHaveLength(1);
      // Driver detour must be small (~6 min = 360s), NOT 7560s (126 min)!
      expect(res[0].candidateInput.driverDetourSec).toBeLessThan(1200);
      expect(res[0].candidateInput.driverRating).toBe(4.95);
      expect(res[0].candidateInput.driverCompletedTrips).toBe(42);

      // MatchingScore S1 must be strictly > 0.5 (previously always 0!)
      const scorer = new MatchingScoreService();
      const ranked = await scorer.scoreAndRankCandidates([res[0].candidateInput]);
      expect(ranked[0].subScores.s1DriverDetour).toBeGreaterThan(0.5);
    });

    it('enforces C4 Detour Fairness for EXISTING passengers during Tier 4 What-If search', async () => {
      // Phase 1 matrix has huge detour (3600s = 60 min) when picking up the new passenger after existing passenger
      const mockMatrixBuilder = {
        buildSquareMatrix: vi.fn().mockImplementation(async (pts: any[]) => ({
          durationsSec: pts.map((_, i) => pts.map((__, j) => (i === j ? 0 : 3600))),
          distancesM: pts.map((_, i) => pts.map((__, j) => (i === j ? 0 : 20000))),
        })),
      } as any;

      const whatif = new WhatifFilterService(
        mockMatrixBuilder,
        phaseDecomposer,
        constraintChecker,
      );

      const futureTarget = new Date(Date.now() + 48 * 3600 * 1000);
      const res = await whatif.filter(
        [
          {
            trip: {
              id: 78,
              originLat: 10.77,
              originLng: 106.7,
              destinationLat: 10.35,
              destinationLng: 107.08,
              exitPointLat: 10.75,
              exitPointLng: 106.75,
              entryPointLat: 10.42,
              entryPointLng: 107.05,
              departureTime: new Date(futureTarget.getTime() - 60 * 60 * 1000),
              targetArrivalTime: futureTarget,
              availableSeats: 2,
              seatsOffered: 4,
              pricePerSeat: 150000,
              isFrozen: false,
              routeDetail: { totalDurationMin: 60, totalDistanceKm: 80 },
              // Existing passenger with short 30-min direct trip -> max allowed C4 = 1.3 * 30 + 15 = 54 min
              // Adding 60-min detour in Phase 1 + 60-min detour in Phase 3 violates existing passenger's C4!
              bookings: [
                {
                  id: 500,
                  passengerCount: 1,
                  pickupLat: 10.77,
                  pickupLng: 106.7,
                  dropoffLat: 10.55,
                  dropoffLng: 106.89,
                },
              ],
              routeStops: [
                { id: 1, stopType: 'PICKUP', phase: 'PICKUP_ZONE', bookingId: 500, latitude: 10.77, longitude: 106.7, passengerCount: 1 },
                { id: 2, stopType: 'DROPOFF', phase: 'DROPOFF_ZONE', bookingId: 500, latitude: 10.55, longitude: 106.89, passengerCount: 1 },
              ],
            },
            isDoorToDoorPickup: true,
            isDoorToDoorDropoff: true,
            isEnRoutePickup: false,
            isEnRouteDropoff: false,
            pickupFraction: 0.05,
            dropoffFraction: 0.95,
            tauOriginToPickupSec: 600,
            tauPickupToExitSec: 600,
            tauEntryToDropoffSec: 600,
            tauDropoffToDestSec: 600,
            pickupDetourSec: 300,
            dropoffDetourSec: 300,
          },
        ],
        {
          pickup: { lat: 10.78, lng: 106.71 },
          dropoff: { lat: 10.36, lng: 107.07 },
          date: '2026-12-20',
          seats: 1,
        },
      );

      // Must reject candidate because existing booking #500 violates C4!
      expect(res).toHaveLength(0);
    });
  });

  // ──────────── A2-5.6.6: ConstraintChecker C6 unit mismatch ────────────
  describe('Artifact 2 — ConstraintChecker C6 unit safety', () => {
    it('does NOT trigger false C6_LINEAR_ORDER when DESTINATION has routePosition=1 after EN_ROUTE stop at 45000', async () => {
      const checker = new ConstraintCheckerService();
      const res = await checker.checkConstraints({
        vehicleCapacity: 4,
        orderedStops: [
          { id: 'ORIGIN', lat: 10.77, lng: 106.7, type: 'ORIGIN', phase: 'PICKUP_ZONE', seats: 0, serviceSec: 0, routePosition: 0 },
          { id: 'P1', lat: 10.6, lng: 106.9, type: 'EN_ROUTE', phase: 'ROUTE', seats: 1, serviceSec: 120, bookingId: 'B_1', routePosition: 45000 },
          { id: 'D1', lat: 10.5, lng: 107.0, type: 'EN_ROUTE', phase: 'ROUTE', seats: -1, serviceSec: 120, bookingId: 'B_1', routePosition: 72000 },
          { id: 'DEST', lat: 10.35, lng: 107.08, type: 'DESTINATION', phase: 'DROPOFF_ZONE', seats: 0, serviceSec: 0, routePosition: 1 },
        ],
      });
      expect(res.feasible).toBe(true);
      expect(res.violations).toHaveLength(0);
    });
  });

  // ──────────── A3-5.1, 5.3, 5.4, 5.5, 5.8: BookingEngineService ────────────
  describe('Artifact 3 — BookingEngineService (Pending Hold + Expire + Bypass Block + Post-Freeze Cancel Option A)', () => {
    let engine: BookingEngineService;
    let mockPrisma: any;
    let mockMatrix: any;
    let mockRoute: any;

    const targetArrival48h = new Date(Date.now() + 48 * 3600 * 1000);
    const dep46h = new Date(targetArrival48h.getTime() - 120 * 60 * 1000);

    beforeEach(() => {
      mockMatrix = {
        buildSquareMatrix: vi.fn().mockImplementation(async (pts: any[]) => ({
          durationsSec: pts.map((_, i) => pts.map((__, j) => (i === j ? 0 : 240))),
          distancesM: pts.map((_, i) => pts.map((__, j) => (i === j ? 0 : 2000))),
        })),
        getDetourMetrics: vi.fn().mockResolvedValue({
          tauOriginToStopSec: 240,
          tauStopToDestSec: 240,
          tauDirectSec: 360,
          detourSec: 120,
        }),
      };
      mockRoute = {
        route: vi.fn().mockResolvedValue({
          polyline: 'reopt_polyline_abc',
          distanceM: 110000,
          durationSec: 5400,
          legs: [{ durationSec: 5400, distanceM: 110000 }],
        }),
      };

      mockPrisma = {
        $queryRawUnsafe: vi.fn().mockResolvedValue([]),
        trip: { findUnique: vi.fn(), update: vi.fn() },
        booking: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
        routeStop: { deleteMany: vi.fn(), createMany: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
        routeDetail: { update: vi.fn() },
        notification: { create: vi.fn(), createMany: vi.fn() },
        $transaction: vi.fn().mockImplementation(async (cb: any) => cb(mockPrisma)),
      };

      const hk = new HeldKarpService();
      engine = new BookingEngineService(
        mockPrisma,
        mockMatrix,
        mockRoute,
        new PhaseDecomposerService(hk),
        new ConstraintCheckerService(),
        new EtaCalculatorService(),
      );
    });

    it('A3-5.4: rejects direct POST /v1/bookings when pickup/dropoff is OUTSIDE zones & 20km corridor', async () => {
      mockPrisma.trip.findUnique.mockResolvedValue({
        id: 10,
        driverId: 1,
        originLat: 10.77,
        originLng: 106.7,
        destinationLat: 10.35,
        destinationLng: 107.08,
        departureTime: dep46h,
        targetArrivalTime: targetArrival48h,
        availableSeats: 4,
        seatsOffered: 4,
        pricePerSeat: 150000,
        isFrozen: false,
        status: TripStatus.OPEN_FOR_BOOKING,
        driver: { userId: 99 },
        routeStops: [],
        bookings: [],
      });

      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
        {
          has_route_line: true,
          p_zone: false,
          p_route: false, // 80 km away from route (> 20km corridor)!
          d_zone: true,
          d_route: true,
          d_in_p_zone: false,
          p_in_d_zone: false,
          pos_p: 0.1,
          pos_d: 0.9,
        },
      ]);

      await expect(
        engine.createBooking(201, {
          tripId: 10,
          seats: 1,
          pickup: { lat: 11.5, lng: 106.0, address: 'Rất xa tuyến' },
          dropoff: { lat: 10.35, lng: 107.08, address: 'Vũng Tàu' },
        }),
      ).rejects.toThrow(ConflictException);

      // Verify PostGIS anti-bypass check passed 20000m (20 km) corridor
      const sqlArgs = mockPrisma.$queryRawUnsafe.mock.calls[0];
      expect(sqlArgs[0]).toContain('$6::double precision');
      expect(sqlArgs[6]).toBe(20000);
    });

    it('A3-5.1: expireUnpaidBooking releases seats & restores departureTime for unpaid PENDING booking, but skips PAID booking', async () => {
      // Case 1: Already paid -> must NOT cancel!
      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: 700,
        tripId: 10,
        status: BookingStatus.PENDING,
        payment: { status: PaymentStatus.COMPLETED },
        trip: { status: TripStatus.PARTIALLY_BOOKED },
      });
      const paidRes = await engine.expireUnpaidBooking(700);
      expect(paidRes.expired).toBe(false);

      // Case 2: Unpaid PENDING -> cancels, restores seats & restores departureTime to T_0 - 120m!
      const shiftedDep = new Date(targetArrival48h.getTime() - 140 * 60 * 1000);
      const pendingBooking = {
        id: 701,
        tripId: 10,
        passengerId: 201,
        passengerCount: 2,
        status: BookingStatus.PENDING,
        payment: { status: PaymentStatus.PENDING },
        trip: { status: TripStatus.PARTIALLY_BOOKED },
      };
      mockPrisma.booking.findUnique
        .mockResolvedValueOnce(pendingBooking)
        .mockResolvedValueOnce(pendingBooking);
      mockPrisma.trip.findUnique.mockResolvedValueOnce({
        id: 10,
        originLat: 10.77,
        originLng: 106.7,
        originAddress: 'Q7',
        destinationLat: 10.35,
        destinationLng: 107.08,
        destinationAddress: 'VT',
        departureTime: shiftedDep,
        targetArrivalTime: targetArrival48h,
        availableSeats: 2,
        seatsOffered: 4,
        isFrozen: false,
        status: TripStatus.PARTIALLY_BOOKED,
        routeDetail: { totalDurationMin: 120, totalDistanceKm: 105 },
        routeStops: [],
        bookings: [pendingBooking],
      });

      const expRes = await engine.expireUnpaidBooking(701);
      expect(expRes.expired).toBe(true);
      expect(mockPrisma.booking.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 701 },
          data: expect.objectContaining({ status: BookingStatus.CANCELLED }),
        }),
      );
      expect(mockPrisma.trip.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10 },
          data: expect.objectContaining({
            availableSeats: 4,
            status: TripStatus.OPEN_FOR_BOOKING,
            departureTime: dep46h, // restored from 140m back to 120m before T_0!
          }),
        }),
      );
    });

    it('A3-5.3 & A3-5.8 (Option A): post-freeze cancel updates trips.departureTime AND notifies remaining passengers + driver', async () => {
      const target12h = new Date(Date.now() + 12 * 3600 * 1000);
      const oldDep = new Date(target12h.getTime() - 150 * 60 * 1000);

      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: 801,
        tripId: 10,
        passengerId: 201,
        passengerCount: 1,
        totalPrice: 150000,
        status: BookingStatus.CONFIRMED,
        payment: { status: PaymentStatus.COMPLETED },
        trip: {
          id: 10,
          status: TripStatus.PARTIALLY_BOOKED,
          driver: { userId: 99 },
        },
      });

      mockPrisma.trip.findUnique.mockResolvedValueOnce({
        id: 10,
        originLat: 10.77,
        originLng: 106.7,
        originAddress: 'Q7',
        destinationLat: 10.35,
        destinationLng: 107.08,
        destinationAddress: 'VT',
        exitPointLat: 10.75,
        exitPointLng: 106.75,
        entryPointLat: 10.42,
        entryPointLng: 107.05,
        departureTime: oldDep,
        targetArrivalTime: target12h,
        availableSeats: 2,
        seatsOffered: 4,
        isFrozen: true, // ALREADY FROZEN!
        status: TripStatus.PARTIALLY_BOOKED,
        driver: { userId: 99, user: { id: 99, fullname: 'Tài xế Đức' } },
        routeDetail: { totalDurationMin: 120, totalDistanceKm: 105 },
        routeStops: [],
        bookings: [
          { id: 801, passengerId: 201, passengerCount: 1, pickupLat: 10.77, pickupLng: 106.7, dropoffLat: 10.35, dropoffLng: 107.08 },
          { id: 802, passengerId: 202, passengerCount: 1, pickupLat: 10.76, pickupLng: 106.71, dropoffLat: 10.36, dropoffLng: 107.07 },
        ],
      });

      const res = await engine.cancelBooking(801, 201, {});
      expect(res.refundPercent).toBe(0); // Frozen -> 0% refund
      expect(mockPrisma.trip.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10 },
          data: expect.objectContaining({
            departureTime: expect.any(Date),
            availableSeats: 3,
          }),
        }),
      );
      // Verify Option A notifications sent to remaining passenger (202) AND driver (99)
      const notifs = mockPrisma.notification.createMany.mock.calls[0][0].data;
      const recipients = notifs.map((n: any) => n.userId);
      expect(recipients).toContain(202);
      expect(recipients).toContain(99);
    });

    it('supports ALL 4 Pickup × Dropoff combinations (D2D/EN_ROUTE) in createBooking with exact ServiceMode persistence and Gas Station snapping', async () => {
      const cases = [
        {
          label: 'D2D + D2D',
          p_zone: true,
          p_route: true,
          d_zone: true,
          d_route: true,
          expectedPickupMode: ServiceMode.DOOR_TO_DOOR,
          expectedDropoffMode: ServiceMode.DOOR_TO_DOOR,
          expectPickupMp: false,
          expectDropoffMp: false,
        },
        {
          label: 'EN_ROUTE + D2D',
          p_zone: false,
          p_route: true,
          d_zone: true,
          d_route: true,
          expectedPickupMode: ServiceMode.EN_ROUTE,
          expectedDropoffMode: ServiceMode.DOOR_TO_DOOR,
          expectPickupMp: true,
          expectDropoffMp: false,
        },
        {
          label: 'D2D + EN_ROUTE',
          p_zone: true,
          p_route: true,
          d_zone: false,
          d_route: true,
          expectedPickupMode: ServiceMode.DOOR_TO_DOOR,
          expectedDropoffMode: ServiceMode.EN_ROUTE,
          expectPickupMp: false,
          expectDropoffMp: true,
        },
        {
          label: 'EN_ROUTE + EN_ROUTE',
          p_zone: false,
          p_route: true,
          d_zone: false,
          d_route: true,
          expectedPickupMode: ServiceMode.EN_ROUTE,
          expectedDropoffMode: ServiceMode.EN_ROUTE,
          expectPickupMp: true,
          expectDropoffMp: true,
        },
      ];

      const mockEnRouteSvc = {
        resolveMeetingPointPair: vi.fn().mockImplementation(async ({ pickupInput, dropoffInput }: any) => ({
          pickup: pickupInput
            ? {
                lat: 10.71,
                lng: 106.85,
                name: 'Trạm Xăng Đón QL51',
                address: 'QL51, Long Thành',
                meetingPointType: 'GAS_STATION',
                walkDistanceMeters: 850,
                routeDistanceMeters: 30,
                routeFraction: 0.35,
              }
            : undefined,
          dropoff: dropoffInput
            ? {
                lat: 10.48,
                lng: 107.12,
                name: 'Trạm Xăng Trả Bà Rịa',
                address: 'QL51, Bà Rịa',
                meetingPointType: 'GAS_STATION',
                walkDistanceMeters: 920,
                routeDistanceMeters: 40,
                routeFraction: 0.72,
              }
            : undefined,
        })),
        formatMeetingPointAddress: vi.fn().mockImplementation((mp: any, role: string) =>
          `${mp.name} — ${mp.address} (${role === 'PICKUP' ? 'Đón dọc tuyến' : 'Trả dọc tuyến'} • khách tự di chuyển ~${mp.walkDistanceMeters}m)`,
        ),
      } as any;

      const realisticRouteProvider = {
        route: vi.fn().mockImplementation(async (waypoints: any[]) => {
          const legsCount = Math.max(1, waypoints.length - 1);
          const legSec = Math.round(1800 / legsCount);
          return {
            polyline: 'reopt_polyline_4cases',
            distanceM: 40000,
            durationSec: legSec * legsCount,
            legs: Array.from({ length: legsCount }, () => ({
              durationSec: legSec,
              distanceM: Math.round(40000 / legsCount),
            })),
          };
        }),
      } as any;

      const hk = new HeldKarpService();
      const engineWithGas = new BookingEngineService(
        mockPrisma,
        mockMatrix,
        realisticRouteProvider,
        new PhaseDecomposerService(hk),
        new ConstraintCheckerService(),
        new EtaCalculatorService(),
        undefined,
        undefined,
        mockEnRouteSvc,
      );

      for (let i = 0; i < cases.length; i++) {
        const tc = cases[i];
        mockPrisma.booking.create.mockReset();
        mockPrisma.booking.create.mockResolvedValueOnce({
          id: 900 + i,
          tripId: 10,
          passengerId: 300 + i,
          status: BookingStatus.PENDING,
        });
        mockPrisma.trip.findUnique.mockResolvedValue({
          id: 10,
          driverId: 1,
          originLat: 10.77,
          originLng: 106.7,
          originAddress: 'Q7, TP.HCM',
          destinationLat: 10.35,
          destinationLng: 107.08,
          destinationAddress: 'Vũng Tàu',
          exitPointLat: 10.75,
          exitPointLng: 106.75,
          entryPointLat: 10.42,
          entryPointLng: 107.05,
          pickupTimeLimitMin: 20,
          dropoffTimeLimitMin: 20,
          departureTime: dep46h,
          targetArrivalTime: targetArrival48h,
          availableSeats: 4,
          seatsOffered: 4,
          pricePerSeat: 150000,
          isFrozen: false,
          status: TripStatus.OPEN_FOR_BOOKING,
          driver: { userId: 99 },
          routeDetail: { totalDurationMin: 120, totalDistanceKm: 105 },
          routeStops: [],
          bookings: [],
        });
        mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
          {
            has_route_line: true,
            p_zone: tc.p_zone,
            p_route: tc.p_route,
            d_zone: tc.d_zone,
            d_route: tc.d_route,
            d_in_p_zone: false,
            p_in_d_zone: false,
            pos_p: tc.p_zone ? 0.05 : 0.35,
            pos_d: tc.d_zone ? 0.95 : 0.72,
            p_closest_lat: 10.71,
            p_closest_lng: 106.85,
            p_walk_m: 850,
            d_closest_lat: 10.48,
            d_closest_lng: 107.12,
            d_walk_m: 920,
          },
        ]);

        const res = await engineWithGas.createBooking(300 + i, {
          tripId: 10,
          seats: 1,
          pickup: { lat: 10.72, lng: 106.86, address: 'Nhà khách đón' },
          dropoff: { lat: 10.49, lng: 107.13, address: 'Nhà khách trả' },
        });

        const createData = mockPrisma.booking.create.mock.calls[0][0].data;
        expect(createData.pickupMode, tc.label).toBe(tc.expectedPickupMode);
        expect(createData.dropoffMode, tc.label).toBe(tc.expectedDropoffMode);
        expect(res.pickupMode, tc.label).toBe(tc.expectedPickupMode);
        expect(res.dropoffMode, tc.label).toBe(tc.expectedDropoffMode);
        expect(Boolean(res.pickupMeetingPoint), tc.label).toBe(tc.expectPickupMp);
        expect(Boolean(res.dropoffMeetingPoint), tc.label).toBe(tc.expectDropoffMp);
        if (tc.expectPickupMp) {
          expect(createData.pickupAddress).toContain('Trạm Xăng Đón QL51');
        }
        if (tc.expectDropoffMp) {
          expect(createData.dropoffAddress).toContain('Trạm Xăng Trả Bà Rịa');
        }
      }
    });
  });

  // ──────────── A3-5.6: BookingsService.updatePickupPoint guard ────────────
  describe('Artifact 3 — BookingsService.updatePickupPoint hardening', () => {
    it('blocks pickup point edits after Freeze and blocks coordinate shifts > 50m', async () => {
      const mockPrisma = {
        booking: { findUnique: vi.fn() },
      } as any;
      const bookingsSvc = new BookingsService(mockPrisma, {} as any);

      // 1. Frozen trip -> ConflictException
      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: 1,
        passengerId: 50,
        status: BookingStatus.CONFIRMED,
        pickupLat: 10.77,
        pickupLng: 106.7,
        trip: { isFrozen: true, status: TripStatus.PARTIALLY_BOOKED },
      });
      await expect(
        bookingsSvc.updatePickupPoint(1, 50, {
          pickupAddress: 'Đổi điểm',
          pickupLat: 10.77,
          pickupLng: 106.7,
        }),
      ).rejects.toThrow(ConflictException);

      // 2. Coordinate shift > 50m (e.g. ~1.1km away) -> BadRequestException
      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: 1,
        passengerId: 50,
        status: BookingStatus.CONFIRMED,
        pickupLat: 10.77,
        pickupLng: 106.7,
        trip: { isFrozen: false, status: TripStatus.PARTIALLY_BOOKED },
      });
      await expect(
        bookingsSvc.updatePickupPoint(1, 50, {
          pickupAddress: 'Điểm cách 1km',
          pickupLat: 10.78,
          pickupLng: 106.7,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ──────────── A3-5.10: PayosService Security ────────────
  describe('Artifact 3 — PayosService Security & Expired Hold Guard', () => {
    it('blocks test-confirm in production, blocks unauthorized viewer on getBookingPaymentInfo, and rejects payment on CANCELLED booking', async () => {
      const mockConfig = {
        get: vi.fn().mockImplementation((k: string, def?: any) => {
          if (k === 'NODE_ENV') return 'production';
          if (k === 'ALLOW_TEST_PAYMENT') return 'false';
          return def ?? '';
        }),
      } as any;
      const mockPrisma = {
        booking: { findUnique: vi.fn() },
        payment: { findUnique: vi.fn() },
      } as any;

      const payosSvc = new PayosService(mockConfig, mockPrisma);
      // Close background redis client created in constructor
      await (payosSvc as any).redis?.disconnect?.();

      // 1. test-confirm forbidden in production
      await expect(
        payosSvc.simulateTestBookingPayment(123456, 1, { userId: 10, role: 'PASSENGER' }),
      ).rejects.toThrow(ForbiddenException);

      // 2. getBookingPaymentInfo forbidden for unrelated user
      mockPrisma.payment.findUnique.mockResolvedValueOnce({
        id: 1,
        bookingId: 9,
        amount: 150000,
        status: PaymentStatus.COMPLETED,
        booking: {
          passengerId: 10,
          trip: { driver: { userId: 20, user: { id: 20 } } },
        },
      });
      await expect(
        payosSvc.getBookingPaymentInfo(9, { userId: 999, role: 'PASSENGER' }),
      ).rejects.toThrow(ForbiddenException);

      // 3. createBookingPaymentLink rejects expired/CANCELLED booking
      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: 9,
        passengerId: 10,
        status: BookingStatus.CANCELLED,
        payment: null,
      });
      await expect(
        payosSvc.createBookingPaymentLink(9, 10),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
