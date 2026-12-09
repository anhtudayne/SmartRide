import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import {
  BookingStatus,
  PaymentStatus,
  Role,
  StopStatus,
  StopType,
  TransactionType,
  TripStatus,
} from '@prisma/client';
import { TripsService } from './trips.service';
import { TrackingGateway } from '../tracking/tracking.gateway';
import { RealtimeEtaService } from '../tracking/realtime-eta.service';

describe('Artifact 4 & Artifact 5 — Full Security, Financial Settlement, 2-Stage Tracking & ETA Suite', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalSimFlag = process.env.ENABLE_SIMULATOR_TOOLS;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    if (originalSimFlag === undefined) {
      delete process.env.ENABLE_SIMULATOR_TOOLS;
    } else {
      process.env.ENABLE_SIMULATOR_TOOLS = originalSimFlag;
    }
  });

  // =========================================================================
  // 1. FINANCIAL SETTLEMENT (Artifact 4 #3.4):
  //    100% of COMPLETED + NO_SHOW + post-freeze non-refundable CANCELLED,
  //    MINUS 10% PLATFORM_FEE, atomic transaction with 2 ledger entries
  // =========================================================================
  describe('1. completeTrip Financial Settlement (10% Platform Fee + Full Non-Refunded Tickets)', () => {
    it('pays netEarnings = grossEarnings - 10% platformFee across COMPLETED, NO_SHOW, and post-freeze CANCELLED (excluding refunded & unpaid)', async () => {
      const walletTxs: any[] = [];
      let walletBalance = 100000;
      let statsEarnings = 0;
      let statsTrips = 0;

      const bookings = [
        // 1. COMPLETED + paid 200,000 -> INCLUDED
        {
          id: 1,
          passengerId: 501,
          status: BookingStatus.DROPPED_OFF,
          totalPrice: 200000,
          payment: { status: PaymentStatus.COMPLETED, amount: 200000 },
          refundRequest: null,
        },
        // 2. NO_SHOW + paid 150,000 -> INCLUDED (100% minus 10% fee per locked decision)
        {
          id: 2,
          passengerId: 502,
          status: BookingStatus.NO_SHOW,
          totalPrice: 150000,
          payment: { status: PaymentStatus.COMPLETED, amount: 150000 },
          refundRequest: null,
        },
        // 3. CANCELLED post-freeze (no refundRequest) + paid 100,000 -> INCLUDED
        {
          id: 3,
          passengerId: 503,
          status: BookingStatus.CANCELLED,
          totalPrice: 100000,
          payment: { status: PaymentStatus.COMPLETED, amount: 100000 },
          refundRequest: null,
        },
        // 4. CANCELLED pre-freeze WITH refundRequest -> EXCLUDED
        {
          id: 4,
          passengerId: 504,
          status: BookingStatus.CANCELLED,
          totalPrice: 120000,
          payment: { status: PaymentStatus.COMPLETED, amount: 120000 },
          refundRequest: { id: 901, status: 'PENDING', amount: 120000 },
        },
        // 5. PENDING unpaid -> EXCLUDED
        {
          id: 5,
          passengerId: 505,
          status: BookingStatus.PENDING,
          totalPrice: 180000,
          payment: null,
          refundRequest: null,
        },
      ];

      const stops = [
        { id: 1, stopType: StopType.ORIGIN, stopOrder: 1, status: StopStatus.COMPLETED },
        { id: 2, stopType: StopType.PICKUP, bookingId: 1, stopOrder: 2, status: StopStatus.COMPLETED },
        { id: 3, stopType: StopType.PICKUP, bookingId: 2, stopOrder: 3, status: StopStatus.SKIPPED },
        { id: 4, stopType: StopType.DROPOFF, bookingId: 1, stopOrder: 4, status: StopStatus.COMPLETED },
        { id: 5, stopType: StopType.DROPOFF, bookingId: 2, stopOrder: 5, status: StopStatus.SKIPPED },
        { id: 6, stopType: StopType.DESTINATION, stopOrder: 6, status: StopStatus.PENDING },
      ];

      const txMock: any = {
        routeStop: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        booking: {
          updateMany: vi.fn(async ({ where, data }) => {
            for (const b of bookings) {
              if (where.id.in.includes(b.id) && b.status !== BookingStatus.NO_SHOW && b.status !== BookingStatus.CANCELLED) {
                b.status = data.status;
              }
            }
            return { count: 1 };
          }),
        },
        trip: {
          update: vi.fn(async () => ({
            id: 77,
            driverId: 20,
            status: TripStatus.COMPLETED,
            completedAt: new Date(),
            bookings,
            routeStops: stops,
            driver: {
              id: 20,
              userId: 100,
              wallet: { id: 5, driverId: 20, balance: walletBalance },
              statistics: { driverId: 20, totalTrips: 0, totalEarnings: 0 },
            },
          })),
        },
        driverWallet: {
          update: vi.fn(async ({ data }) => {
            walletBalance += data.balance.increment;
            return { id: 5, balance: walletBalance };
          }),
        },
        walletTransaction: {
          findFirst: vi.fn(async () => null),
          create: vi.fn(async ({ data }) => {
            walletTxs.push(data);
            return { id: walletTxs.length, ...data };
          }),
        },
        driverStatistics: {
          update: vi.fn(async ({ data }) => {
            if (data.totalTrips?.increment) statsTrips += data.totalTrips.increment;
            if (data.totalEarnings?.increment) statsEarnings += data.totalEarnings.increment;
            return {};
          }),
        },
      };

      const prismaMock: any = {
        trip: {
          findUnique: vi.fn(async () => ({
            id: 77,
            driverId: 20,
            status: TripStatus.IN_PROGRESS,
            bookings,
            routeStops: stops,
          })),
        },
        $transaction: vi.fn(async (cb: any) => cb(txMock)),
      };

      const systemConfigMock: any = {
        getNumber: vi.fn(async (key: string) =>
          key === 'PLATFORM_FEE_RATE' ? 0.1 : null,
        ),
      };
      const notifMock: any = { create: vi.fn().mockResolvedValue({}) };
      const trackingMock: any = { clearTripTracking: vi.fn().mockResolvedValue(undefined) };
      const etaMock: any = { clearTripState: vi.fn() };
      const gatewayMock: any = { broadcastTripStatus: vi.fn() };

      const service = new TripsService(
        prismaMock,
        {} as any,
        undefined,
        trackingMock,
        gatewayMock,
        etaMock,
        notifMock,
        undefined,
        systemConfigMock,
      );

      const res: any = await service.completeTrip(77, 20);

      // Gross = 200k + 150k + 100k = 450,000; Fee (10%) = 45,000; Net = 405,000
      expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
      expect(res.grossEarnings).toBe(450000);
      expect(res.platformFeeRate).toBe(0.1);
      expect(res.platformFee).toBe(45000);
      expect(res.netEarnings).toBe(405000);
      expect(res.totalEarnings).toBe(405000);

      // Wallet balance increased by exact NET (100k + 405k = 505k)
      expect(walletBalance).toBe(505000);
      expect(statsEarnings).toBe(405000);
      expect(statsTrips).toBe(1);

      // Exact 2 transparent ledger entries recorded
      expect(walletTxs).toHaveLength(2);
      expect(walletTxs[0]).toMatchObject({
        type: TransactionType.TRIP_PAYOUT,
        amount: 450000,
        balanceAfter: 550000,
        transactionRef: 'TRIP_PAYOUT_77',
      });
      expect(walletTxs[1]).toMatchObject({
        type: TransactionType.PLATFORM_FEE,
        amount: -45000,
        balanceAfter: 505000,
        transactionRef: 'TRIP_FEE_77',
      });
    });
  });

  // =========================================================================
  // 2. startTrip ARTIFACT 3 SYNC & PRODUCTION GUARDS + resetTestTrip SECURITY
  // =========================================================================
  describe('2. startTrip Unpaid PENDING Cleanup & Production Simulator Guards', () => {
    it('auto-cancels unpaid PENDING bookings and deletes their ghost routeStops on startTrip', async () => {
      const deletedStopBookingIds: number[] = [];
      const cancelledBookingIds: number[] = [];

      const prismaMock: any = {
        trip: {
          findUnique: vi.fn(async () => ({
            id: 50,
            driverId: 20,
            status: TripStatus.PARTIALLY_BOOKED,
            originLat: 15.12,
            originLng: 108.79,
            departureTime: new Date(Date.now() + 5 * 60 * 1000),
            isFrozen: true,
            seatsOffered: 4,
            availableSeats: 2,
            bookings: [
              { id: 101, passengerId: 501, passengerCount: 1, status: BookingStatus.CONFIRMED, payment: { status: PaymentStatus.COMPLETED } },
              { id: 102, passengerId: 502, passengerCount: 1, status: BookingStatus.PENDING, payment: null },
            ],
            routeStops: [
              { id: 1, stopOrder: 1, stopType: StopType.ORIGIN, latitude: 15.12, longitude: 108.79, status: StopStatus.PENDING },
              { id: 2, stopOrder: 2, stopType: StopType.PICKUP, bookingId: 101, latitude: 15.13, longitude: 108.79, status: StopStatus.PENDING },
              { id: 3, stopOrder: 3, stopType: StopType.PICKUP, bookingId: 102, latitude: 15.14, longitude: 108.79, status: StopStatus.PENDING },
              { id: 4, stopOrder: 4, stopType: StopType.DESTINATION, latitude: 16.05, longitude: 108.21, status: StopStatus.PENDING },
            ],
          })),
          update: vi.fn(async ({ data }) => ({
            id: 50,
            driverId: 20,
            status: data.status ?? TripStatus.IN_PROGRESS,
            startedAt: data.startedAt ?? new Date(),
            bookings: [
              { id: 101, passengerId: 501, status: BookingStatus.CONFIRMED },
              { id: 102, passengerId: 502, status: BookingStatus.CANCELLED },
            ],
            routeStops: [
              { id: 1, stopOrder: 1, stopType: StopType.ORIGIN, latitude: 15.12, longitude: 108.79, status: StopStatus.COMPLETED },
              { id: 2, stopOrder: 2, stopType: StopType.PICKUP, bookingId: 101, latitude: 15.13, longitude: 108.79, status: StopStatus.PENDING },
              { id: 4, stopOrder: 4, stopType: StopType.DESTINATION, latitude: 16.05, longitude: 108.21, status: StopStatus.PENDING },
            ],
          })),
        },
        routeStop: {
          deleteMany: vi.fn(async ({ where }) => {
            deletedStopBookingIds.push(...(where.bookingId?.in || []));
            return { count: 2 };
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        booking: {
          updateMany: vi.fn(async ({ where }) => {
            cancelledBookingIds.push(...(where.id?.in || []));
            return { count: 1 };
          }),
        },
      };

      const service = new TripsService(prismaMock, {} as any);
      const res = await service.startTrip(50, 20, { lat: 15.12, lng: 108.79 });

      expect(res.status).toBe(TripStatus.IN_PROGRESS);
      expect(deletedStopBookingIds).toEqual([102]);
      expect(cancelledBookingIds).toEqual([102]);
      expect(res.passengerCount).toBe(1);
    });

    it('blocks resetTestTrip in production unless ENABLE_SIMULATOR_TOOLS=true and preserves CANCELLED bookings in dev', async () => {
      process.env.NODE_ENV = 'production';
      delete process.env.ENABLE_SIMULATOR_TOOLS;

      const etaMock: any = { clearTripState: vi.fn(), initTripBaselines: vi.fn() };
      const bookingUpdateWhere: any[] = [];
      const prismaMock: any = {
        trip: {
          findUnique: vi.fn(async () => ({
            id: 50,
            driverId: 20,
            originLat: 15.12,
            originLng: 108.79,
            routeStops: [],
            bookings: [],
          })),
          update: vi.fn(async () => ({ id: 50, status: TripStatus.IN_PROGRESS, routeStops: [], bookings: [] })),
        },
        routeStop: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          findMany: vi.fn().mockResolvedValue([]),
        },
        booking: {
          updateMany: vi.fn(async ({ where }) => {
            bookingUpdateWhere.push(where);
            return { count: 1 };
          }),
        },
      };

      const service = new TripsService(
        prismaMock,
        {} as any,
        undefined,
        undefined,
        undefined,
        etaMock,
      );

      await expect(service.resetTestTrip(50, 20)).rejects.toThrow(ForbiddenException);

      // In development mode: succeeds, clears ETA state, and NEVER touches CANCELLED or PENDING bookings
      process.env.NODE_ENV = 'development';
      await service.resetTestTrip(50, 20);
      expect(etaMock.clearTripState).toHaveBeenCalledWith(50);
      expect(bookingUpdateWhere[0].status.in).not.toContain(BookingStatus.CANCELLED);
      expect(bookingUpdateWhere[0].status.in).not.toContain(BookingStatus.PENDING);
    });
  });

  // =========================================================================
  // 3. REAL DELAY REPORT & SOS ENDPOINTS (Artifact 4 #3.5)
  // =========================================================================
  describe('3. reportTripDelay & reportTripSos Real Implementation', () => {
    it('broadcasts trip:delayed + sends notifications to active passengers + surfaces delayNotice in tracking-overview', async () => {
      const notifMock = { create: vi.fn().mockResolvedValue({}) };
      const gatewayMock = { broadcastTripDelay: vi.fn() };
      const prismaMock: any = {
        trip: {
          findUnique: vi.fn(async () => ({
            id: 88,
            driverId: 20,
            status: TripStatus.IN_PROGRESS,
            originLat: 15.12,
            originLng: 108.79,
            bookings: [
              { id: 101, passengerId: 501, status: BookingStatus.CONFIRMED },
              { id: 102, passengerId: 502, status: BookingStatus.PICKED_UP },
            ],
            driver: { user: { fullname: 'Đức', account: { phone: '0901234567' } } },
            vehicle: { brand: 'Toyota', model: 'Innova', licensePlate: '76A-123.45' },
          })),
        },
        userAccount: {
          findMany: vi.fn(async () => [{ userId: 1 }]),
        },
      };

      const service = new TripsService(
        prismaMock,
        {} as any,
        undefined,
        undefined,
        gatewayMock as any,
        undefined,
        notifMock as any,
      );

      const delayRes = await service.reportTripDelay(88, 20, {
        delayMinutes: 15,
        reason: 'Kẹt xe cầu Trà Khúc',
      });
      expect(delayRes.ok).toBe(true);
      expect(delayRes.notifiedPassengersCount).toBe(2);
      expect(gatewayMock.broadcastTripDelay).toHaveBeenCalledWith(
        88,
        expect.objectContaining({ delayMinutes: 15, reason: 'Kẹt xe cầu Trà Khúc' }),
      );

      const sosRes = await service.reportTripSos(88, 20, {
        lat: 15.25,
        lng: 108.71,
        note: 'Nổ lốp trên QL1A',
      });
      expect(sosRes.ok).toBe(true);
      expect(sosRes.hotline).toBe('19006868');
      expect(sosRes.notifiedAdminsCount).toBe(1);
    });
  });

  // =========================================================================
  // 4. WEBSOCKET SECURITY HARDENING (Artifact 5 #3.1 & Artifact 4 #3.3)
  // =========================================================================
  describe('4. TrackingGateway trip:subscribe & driver:stop_status Authorization', () => {
    it('blocks passenger subscribing to another passenger bookingId and leaves booking room on unsubscribe', async () => {
      const mockTrackingService: any = {
        updateDriverLocation: vi.fn().mockResolvedValue({}),
        getLatestLocation: vi.fn().mockResolvedValue(null),
      };
      const mockPrisma: any = {
        trip: {
          findUnique: vi.fn(async () => ({ id: 10, driverId: 20 })),
        },
        booking: {
          findFirst: vi.fn(async ({ where }) => {
            if (where.passengerId === 501 && (!where.id || where.id === 101)) {
              return { id: 101, status: BookingStatus.CONFIRMED };
            }
            return null;
          }),
        },
        routeStop: {
          findUnique: vi.fn(async () => ({ id: 2, tripId: 10, stopType: 'PICKUP', bookingId: 101 })),
        },
      };

      const gateway = new TrackingGateway(mockTrackingService, undefined, mockPrisma);
      (gateway as any).server = { to: vi.fn(() => ({ emit: vi.fn() })) };

      // Attacker (userId=999) trying to eavesdrop on booking 101
      const attackerSock: any = {
        id: 'sock-attacker',
        data: { user: { userId: 999, role: Role.PASSENGER } },
        join: vi.fn(),
        leave: vi.fn(),
        emit: vi.fn(),
      };
      const denied = await gateway.handleSubscribe({ tripId: 10, bookingId: 101 }, attackerSock);
      expect(denied.ok).toBe(false);
      expect(denied.error).toBe('FORBIDDEN_BOOKING');
      expect(attackerSock.join).not.toHaveBeenCalled();

      // Legitimate passenger 501 joins and unsubscribes cleanly (leaving passenger:booking:101!)
      const legitSock: any = {
        id: 'sock-p1',
        data: { user: { userId: 501, role: Role.PASSENGER } },
        join: vi.fn(),
        leave: vi.fn(),
        emit: vi.fn(),
      };
      const okSub = await gateway.handleSubscribe({ tripId: 10, bookingId: 101 }, legitSock);
      expect(okSub.ok).toBe(true);
      expect(legitSock.join).toHaveBeenCalledWith('passenger:booking:101');

      await gateway.handleUnsubscribe({ tripId: 10 }, legitSock);
      expect(legitSock.leave).toHaveBeenCalledWith('passenger:booking:101');

      // Unauthorized driver trying to spoof driver:stop_status
      const rogueDriver: any = {
        id: 'sock-rogue',
        data: { user: { userId: 777, role: Role.DRIVER, driverId: 99 } },
        emit: vi.fn(),
      };
      const rogueRes = await gateway.handleDriverStopStatus(
        { tripId: 10, stopId: 2, status: 'ARRIVED' },
        rogueDriver,
      );
      expect(rogueRes.ok).toBe(false);
      expect(rogueRes.error).toBe('FORBIDDEN_TRIP_OWNER');
    });
  });

  // =========================================================================
  // 5. REALTIME ETA — FIX 5% PROGRESS STUCK BUG & STAGE 2 DROPOFF PROGRESS
  // =========================================================================
  describe('5. RealtimeEtaService — Deterministic Baseline Fixes 5% Stuck Bug & 2-Stage Progress', () => {
    it('computes high realistic progress (NOT stuck at 5%) when jumping directly to 1.7km before pickup on a 12km leg', async () => {
      // Origin at (15.1200, 108.7900), Pickup ~12km North at (15.2280, 108.7900), Dropoff at (16.0500, 108.2100)
      const stops = [
        { id: 1, stopOrder: 1, stopType: StopType.ORIGIN, bookingId: null, latitude: 15.12, longitude: 108.79, status: StopStatus.COMPLETED, booking: null },
        { id: 2, stopOrder: 2, stopType: StopType.PICKUP, bookingId: 101, latitude: 15.228, longitude: 108.79, status: StopStatus.PENDING, booking: { id: 101, passengerId: 501, status: BookingStatus.CONFIRMED } },
        { id: 3, stopOrder: 3, stopType: StopType.DROPOFF, bookingId: 101, latitude: 16.05, longitude: 108.21, status: StopStatus.PENDING, booking: { id: 101, passengerId: 501, status: BookingStatus.CONFIRMED } },
      ];

      const prismaMock: any = {
        trip: {
          findUnique: vi.fn(async () => ({
            id: 200,
            status: TripStatus.IN_PROGRESS,
            originLat: 15.12,
            originLng: 108.79,
            routeStops: stops,
            bookings: [{ id: 101, passengerId: 501, status: BookingStatus.CONFIRMED }],
          })),
        },
        routeStop: { update: vi.fn().mockResolvedValue({}) },
      };

      const etaService = new RealtimeEtaService(prismaMock);

      // Cold start (no prior ping in RAM!) — driver jumps directly to ~1.5km before pickup (15.2145, 108.79)
      const res = await etaService.processDriverLocationUpdate({
        tripId: 200,
        lat: 15.2145,
        lng: 108.79,
        speed: 36,
      });

      const p1 = res.passengerUpdates.find((u) => u.passengerId === 501)!;
      expect(p1).toBeDefined();
      expect(p1.journeyStatus).toBe('APPROACHING');
      // Previously stuck at 5%! Now must reflect ~85%+ of the 15km planned road chain!
      expect(p1.progressPercent).toBeGreaterThanOrEqual(80);
      expect(p1.progressPercent).toBeLessThanOrEqual(95);
    });
  });

  // =========================================================================
  // 6. getTrackingOverview PRIVACY, RESTRICTED BOOKING & NO FAKE PHONE
  // =========================================================================
  describe('6. getTrackingOverview Restricted Bookings & No Fake Phone Fallback', () => {
    it('blocks GPS & currentLeg leak for PENDING/NO_SHOW/CANCELLED and returns null when driver has no phone', async () => {
      const prismaMock: any = {
        trip: {
          findUnique: vi.fn(async () => ({
            id: 300,
            driverId: 20,
            status: TripStatus.IN_PROGRESS,
            isFrozen: true,
            originLat: 15.12,
            originLng: 108.79,
            driver: { user: { fullname: 'Tài xế Test', account: { phone: null } } },
            vehicle: { brand: 'Kia', model: 'Carnival', licensePlate: '43A-999.99' },
            routeStops: [
              { id: 1, stopOrder: 1, stopType: StopType.ORIGIN, status: StopStatus.COMPLETED, latitude: 15.12, longitude: 108.79 },
              { id: 2, stopOrder: 2, stopType: StopType.PICKUP, bookingId: 601, status: StopStatus.PENDING, latitude: 15.15, longitude: 108.8 },
            ],
            bookings: [
              { id: 601, passengerId: 701, status: BookingStatus.CONFIRMED, pickupAddress: 'A', dropoffAddress: 'B', pickupLat: 15.15, pickupLng: 108.8, dropoffLat: 16.05, dropoffLng: 108.2 },
              { id: 602, passengerId: 702, status: BookingStatus.PENDING, pickupAddress: 'C', dropoffAddress: 'D', pickupLat: 15.16, pickupLng: 108.8, dropoffLat: 16.05, dropoffLng: 108.2 },
              { id: 603, passengerId: 703, status: BookingStatus.NO_SHOW, pickupAddress: 'E', dropoffAddress: 'F', pickupLat: 15.17, pickupLng: 108.8, dropoffLat: 16.05, dropoffLng: 108.2 },
            ],
          })),
        },
      };

      const service = new TripsService(prismaMock, {} as any);

      // CONFIRMED passenger gets driver.phone = null (NOT hardcoded '0905111222')
      const confirmedView: any = await service.getTrackingOverview(300, {
        userId: 701,
        role: Role.PASSENGER,
        bookingId: 601,
      });
      expect(confirmedView.driver.phone).toBeNull();

      // PENDING (unpaid) booking receives ZERO GPS location & ZERO currentLeg
      const pendingView: any = await service.getTrackingOverview(300, {
        userId: 702,
        role: Role.PASSENGER,
        bookingId: 602,
      });
      expect(pendingView.currentLocation).toBeNull();
      expect(pendingView.currentLeg).toBeNull();
      expect(pendingView.myBooking.status).toBe(BookingStatus.PENDING);

      // NO_SHOW booking receives ZERO GPS location & ZERO currentLeg
      const noShowView: any = await service.getTrackingOverview(300, {
        userId: 703,
        role: Role.PASSENGER,
        bookingId: 603,
      });
      expect(noShowView.currentLocation).toBeNull();
      expect(noShowView.currentLeg).toBeNull();
      expect(noShowView.myBooking.status).toBe(BookingStatus.NO_SHOW);
    });
  });
});
