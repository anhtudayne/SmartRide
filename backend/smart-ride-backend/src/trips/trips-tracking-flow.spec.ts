import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BookingStatus,
  Role,
  StopStatus,
  StopType,
  TripStatus,
} from '@prisma/client';
import { TripsService } from './trips.service';

describe('TripsService Tracking Lifecycle & Privacy (Sprint 6 Tasks 6.3, 6.4, 6.5 & D.4)', () => {
  let service: TripsService;
  let mockPrisma: any;
  let mockDriversService: any;
  let mockSchedulerService: any;
  let mockTrackingService: any;
  let mockTrackingGateway: any;
  let mockRealtimeEta: any;
  let mockNotifications: any;
  let mockRoutingProvider: any;

  let stopsState: any[];
  let bookingsState: any[];
  let tripState: any;

  beforeEach(() => {
    stopsState = [
      {
        id: 1,
        tripId: 10,
        bookingId: null,
        stopOrder: 1,
        stopType: StopType.ORIGIN,
        status: StopStatus.PENDING,
        latitude: 15.12,
        longitude: 108.79,
        address: 'Bến xe Quảng Ngãi',
        booking: null,
      },
      {
        id: 2,
        tripId: 10,
        bookingId: 101,
        stopOrder: 2,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 15.13,
        longitude: 108.79,
        address: '120 Lê Lợi (Khách 1)',
        passengerCount: 1,
        booking: {
          id: 101,
          passengerId: 501,
          passengerCount: 1,
          status: BookingStatus.CONFIRMED,
          passenger: {
            id: 501,
            fullname: 'Khách Một',
            avatarUrl: null,
            account: { phone: '0905111111' },
          },
        },
      },
      {
        id: 3,
        tripId: 10,
        bookingId: 102,
        stopOrder: 3,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 15.14,
        longitude: 108.79,
        address: '200 Quang Trung (Khách 2)',
        passengerCount: 2,
        booking: {
          id: 102,
          passengerId: 502,
          passengerCount: 2,
          status: BookingStatus.CONFIRMED,
          passenger: {
            id: 502,
            fullname: 'Khách Hai',
            avatarUrl: null,
            account: { phone: '0905222222' },
          },
        },
      },
      {
        id: 4,
        tripId: 10,
        bookingId: 101,
        stopOrder: 4,
        stopType: StopType.DROPOFF,
        status: StopStatus.PENDING,
        latitude: 16.05,
        longitude: 108.21,
        address: 'Trả Khách 1 Đà Nẵng',
        passengerCount: 1,
        booking: {
          id: 101,
          passengerId: 501,
          passengerCount: 1,
          status: BookingStatus.CONFIRMED,
          passenger: {
            id: 501,
            fullname: 'Khách Một',
            avatarUrl: null,
            account: { phone: '0905111111' },
          },
        },
      },
      {
        id: 5,
        tripId: 10,
        bookingId: 102,
        stopOrder: 5,
        stopType: StopType.DROPOFF,
        status: StopStatus.PENDING,
        latitude: 16.06,
        longitude: 108.22,
        address: 'Trả Khách 2 Đà Nẵng',
        passengerCount: 2,
        booking: {
          id: 102,
          passengerId: 502,
          passengerCount: 2,
          status: BookingStatus.CONFIRMED,
          passenger: {
            id: 502,
            fullname: 'Khách Hai',
            avatarUrl: null,
            account: { phone: '0905222222' },
          },
        },
      },
      {
        id: 6,
        tripId: 10,
        bookingId: null,
        stopOrder: 6,
        stopType: StopType.DESTINATION,
        status: StopStatus.PENDING,
        latitude: 16.07,
        longitude: 108.22,
        address: 'Bến xe Trung tâm Đà Nẵng',
        booking: null,
      },
    ];

    bookingsState = [
      {
        id: 101,
        tripId: 10,
        passengerId: 501,
        passengerCount: 1,
        totalPrice: 160000,
        pickupAddress: '120 Lê Lợi (Khách 1)',
        pickupLat: 15.13,
        pickupLng: 108.79,
        dropoffAddress: 'Trả Khách 1 Đà Nẵng',
        dropoffLat: 16.05,
        dropoffLng: 108.21,
        status: BookingStatus.CONFIRMED,
        promisedPickupTime: new Date('2026-11-08T00:00:00Z'),
        pickupWindowStart: new Date('2026-11-07T23:50:00Z'),
        pickupWindowEnd: new Date('2026-11-08T00:10:00Z'),
        passenger: {
          id: 501,
          fullname: 'Khách Một',
          avatarUrl: null,
          account: { phone: '0905111111' },
        },
      },
      {
        id: 102,
        tripId: 10,
        passengerId: 502,
        passengerCount: 2,
        totalPrice: 320000,
        pickupAddress: '200 Quang Trung (Khách 2)',
        pickupLat: 15.14,
        pickupLng: 108.79,
        dropoffAddress: 'Trả Khách 2 Đà Nẵng',
        dropoffLat: 16.06,
        dropoffLng: 108.22,
        status: BookingStatus.CONFIRMED,
        promisedPickupTime: new Date('2026-11-08T00:10:00Z'),
        pickupWindowStart: new Date('2026-11-08T00:00:00Z'),
        pickupWindowEnd: new Date('2026-11-08T00:20:00Z'),
        passenger: {
          id: 502,
          fullname: 'Khách Hai',
          avatarUrl: null,
          account: { phone: '0905222222' },
        },
      },
    ];

    tripState = {
      id: 10,
      driverId: 20,
      originLat: 15.12,
      originLng: 108.79,
      destinationLat: 16.07,
      destinationLng: 108.22,
      status: TripStatus.PUBLISHED,
      isFrozen: true,
      startedAt: null,
      completedAt: null,
      updatedAt: new Date(),
      driverWallet: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(async ({ data }) => ({ id: 1, balance: 0, ...data })),
        update: vi.fn(async ({ data }) => ({ id: 1, balance: data.balance?.increment || 0 })),
      },
      walletTransaction: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async ({ data }) => ({ id: 1, ...data })),
      },
      driver: {
        id: 20,
        userId: 100,
        user: {
          id: 100,
          fullname: 'Tài Xế Đức',
          avatarUrl: null,
          account: { phone: '0905000001' },
        },
        statistics: { completionRate: 99 },
      },
      vehicle: {
        licensePlate: '76A-123.45',
        brand: 'Toyota',
        model: 'Innova Cross',
        color: 'Trắng',
      },
      routeDetail: null,
      routeStops: stopsState,
      bookings: bookingsState,
    };

    mockPrisma = {
      trip: {
        findUnique: vi.fn(async () => ({
          ...tripState,
          routeStops: [...stopsState].sort((a, b) => a.stopOrder - b.stopOrder),
          bookings: bookingsState,
        })),
        update: vi.fn(async ({ data }) => {
          Object.assign(tripState, data);
          return {
            ...tripState,
            routeStops: [...stopsState].sort((a, b) => a.stopOrder - b.stopOrder),
            bookings: bookingsState,
          };
        }),
      },
      routeStop: {
        findMany: vi.fn(async () =>
          [...stopsState].sort((a, b) => a.stopOrder - b.stopOrder),
        ),
        update: vi.fn(async ({ where, data }) => {
          const s = stopsState.find((item) => item.id === where.id);
          if (s) Object.assign(s, data);
          return s;
        }),
        updateMany: vi.fn(async ({ where, data }) => {
          for (const s of stopsState) {
            if (where.id?.in && where.id.in.includes(s.id)) {
              Object.assign(s, data);
            } else if (where.stopType === s.stopType) {
              Object.assign(s, data);
            } else if (
              where.stopType?.in &&
              where.stopType.in.includes(s.stopType)
            ) {
              Object.assign(s, data);
            }
          }
          return { count: 1 };
        }),
      },
      booking: {
        update: vi.fn(async ({ where, data }) => {
          const b = bookingsState.find((item) => item.id === where.id);
          if (b) Object.assign(b, data);
          return b;
        }),
        updateMany: vi.fn(async ({ where, data }) => {
          for (const b of bookingsState) {
            if (where.id?.in?.includes(b.id)) Object.assign(b, data);
          }
          return { count: 1 };
        }),
      },
      driverWallet: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(async ({ data }) => ({ id: 1, balance: 0, ...data })),
        update: vi.fn(async ({ data }) => ({ id: 1, balance: data.balance?.increment || 0 })),
      },
      walletTransaction: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async ({ data }) => ({ id: 1, ...data })),
      },
      driver: {
        findUnique: vi.fn().mockResolvedValue({
          id: 20,
          statistics: { driverId: 20 },
        }),
      },
      driverStatistics: {
        update: vi.fn().mockResolvedValue({}),
      },
    };

    mockDriversService = {};
    mockSchedulerService = {};

    mockTrackingService = {
      markTripStarted: vi.fn().mockResolvedValue(undefined),
      getLatestLocation: vi.fn().mockResolvedValue({
        lat: 15.125,
        lng: 108.79,
        speed: 40,
        heading: 0,
        updatedAt: new Date().toISOString(),
      }),
      clearTripTracking: vi.fn().mockResolvedValue(undefined),
    };

    mockTrackingGateway = {
      broadcastTripStatus: vi.fn(),
      broadcastStopStatus: vi.fn(),
    };

    mockRealtimeEta = {
      notifyStopAdvanced: vi.fn(),
      clearTripState: vi.fn(),
    };

    mockNotifications = {
      create: vi.fn().mockResolvedValue({}),
    };

    mockRoutingProvider = {
      route: vi.fn().mockResolvedValue({
        distanceM: 1800,
        durationSec: 240,
        polyline: 'mock_leg_polyline',
        legs: [{ distanceM: 1800, durationSec: 240 }],
      }),
    };

    service = new TripsService(
      mockPrisma,
      mockDriversService,
      mockSchedulerService,
      mockTrackingService,
      mockTrackingGateway,
      mockRealtimeEta,
      mockNotifications,
      mockRoutingProvider,
    );
  });

  it('executes full trip lifecycle including No-Show cascade on Passenger 1 and completion with Passenger 2', async () => {
    // 1. Start Trip (Task 6.4)
    const startRes = await service.startTrip(10, 20);

    expect(startRes.status).toBe(TripStatus.IN_PROGRESS);
    expect(stopsState.find((s) => s.id === 1).status).toBe(
      StopStatus.COMPLETED,
    );
    expect(startRes.nextLeg).toBeDefined();
    expect(startRes.nextLeg?.polyline).toBe('mock_leg_polyline');

    // 2. Arrive at Passenger 1 Pickup (Stop 2)
    await service.updateStopStatus(10, 2, 20, {
      status: StopStatus.ARRIVED,
    });
    expect(stopsState.find((s) => s.id === 2).status).toBe(StopStatus.ARRIVED);

    // 3. Passenger 1 No-Show -> SKIPPED cascades to Booking.NO_SHOW and auto-skips paired DROPOFF (Stop 4)
    const skipRes = await service.updateStopStatus(10, 2, 20, {
      status: StopStatus.SKIPPED,
      note: 'Khách không nghe máy sau 5 phút',
    });

    expect(skipRes.cascadedStopIds).toContain(4);
    expect(bookingsState.find((b) => b.id === 101).status).toBe(
      BookingStatus.NO_SHOW,
    );
    expect(stopsState.find((s) => s.id === 4).status).toBe(StopStatus.SKIPPED);

    // 4. Passenger 2 Pickup (Stop 3) -> ARRIVED -> COMPLETED (Booking 102 becomes PICKED_UP)
    await service.updateStopStatus(10, 3, 20, {
      status: StopStatus.ARRIVED,
    });
    await service.updateStopStatus(10, 3, 20, {
      status: StopStatus.COMPLETED,
    });
    expect(bookingsState.find((b) => b.id === 102).status).toBe(
      BookingStatus.PICKED_UP,
    );

    // 5. Try completing trip while Passenger 2 is still PICKED_UP on board -> must reject with 400
    await expect(service.completeTrip(10, 20)).rejects.toThrow();

    // 6. Complete Passenger 2 Dropoff (Stop 5) -> ARRIVED -> COMPLETED
    await service.updateStopStatus(10, 5, 20, {
      status: StopStatus.ARRIVED,
    });
    await service.updateStopStatus(10, 5, 20, {
      status: StopStatus.COMPLETED,
    });

    // 7. Complete Trip (Task 6.5) -> succeeds without deadlock even though Passenger 1 stops are SKIPPED!
    const completeRes = await service.completeTrip(10, 20);
    expect(completeRes.status).toBe(TripStatus.COMPLETED);
    expect(bookingsState.find((b) => b.id === 101).status).toBe(
      BookingStatus.NO_SHOW,
    );
    expect(bookingsState.find((b) => b.id === 102).status).toBe(
      BookingStatus.COMPLETED,
    );
    expect(mockTrackingService.clearTripTracking).toHaveBeenCalledWith(10);
  });

  it('sanitizes other passengers PII in getTrackingOverview when called by a PASSENGER (Section D.4)', async () => {
    const passengerView: any = await service.getTrackingOverview(10, {
      userId: 501,
      role: Role.PASSENGER,
    });

    expect(passengerView.myBooking.bookingId).toBe(101);
    // Passenger 1 must NOT see routeStops array or Passenger 2's address/phone
    expect(passengerView.routeStops).toBeUndefined();
    const serialized = JSON.stringify(passengerView);
    expect(serialized).not.toContain('Khách Hai');
    expect(serialized).not.toContain('0905222222');
    expect(serialized).not.toContain('200 Quang Trung');

    // Driver view MUST contain full routeStops
    const driverView: any = await service.getTrackingOverview(10, {
      userId: 100,
      role: Role.DRIVER,
      driverId: 20,
    });
    expect(driverView.routeStops).toHaveLength(6);
  });

  it('tracks passenger 2-stage live progress (Stage 1 pickup -> 100% ARRIVED, Stage 2 live dropoff IN_TRANSIT)', async () => {
    await service.startTrip(10, 20);

    // Stage 1: Driver arrives at Passenger 1 pickup (Stop 2 -> ARRIVED = 100%)
    await service.updateStopStatus(10, 2, 20, { status: StopStatus.ARRIVED });
    const arrivedView: any = await service.getTrackingOverview(10, {
      userId: 501,
      role: Role.PASSENGER,
      bookingId: 101,
    });
    expect(arrivedView.myBooking.journeyStatus).toBe('ARRIVED');
    expect(arrivedView.myBooking.targetStopType).toBe('PICKUP');
    expect(arrivedView.myBooking.progressPercent).toBe(100);
    expect(arrivedView.myBooking.etaMin).toBe(0);

    // Stage 2: Passenger 1 boards -> seamlessly switches to live DROPOFF tracking
    await service.updateStopStatus(10, 2, 20, { status: StopStatus.COMPLETED });
    const boardedView: any = await service.getTrackingOverview(10, {
      userId: 501,
      role: Role.PASSENGER,
      bookingId: 101,
    });
    expect(boardedView.myBooking.status).toBe(BookingStatus.PICKED_UP);
    expect(boardedView.myBooking.targetStopType).toBe('DROPOFF');
    expect(boardedView.myBooking.journeyStatus).toBe('IN_TRANSIT');
    expect(boardedView.myBooking.progressPercent).toBeGreaterThanOrEqual(5);
    expect(boardedView.myBooking.progressPercent).toBeLessThanOrEqual(95);
    expect(boardedView.myBooking.etaMin).toBeGreaterThan(0);
    expect(boardedView.myBooking.distanceM).toBeGreaterThan(0);
    // Privacy: driver's next stop is Stop 3 (Passenger 2), so Passenger 1 must NOT receive Passenger 2's polyline
    expect(boardedView.currentLeg).toBeNull();
  });
});
