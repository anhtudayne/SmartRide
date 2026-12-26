import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  BookingStatus,
  StopStatus,
  StopType,
  TripStatus,
} from '@prisma/client';
import { TripsService } from './trips.service.js';

describe('TripsService Unit Tests — Sprint 6 Production Invariants', () => {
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
    const now = new Date();
    // Khởi tạo giờ khởi hành mặc định nằm chính xác trong khung hợp lệ: now + 10 phút
    const defaultDepartureTime = new Date(now.getTime() + 10 * 60 * 1000);

    stopsState = [
      {
        id: 1,
        tripId: 10,
        bookingId: null,
        stopOrder: 1,
        stopType: StopType.ORIGIN,
        status: StopStatus.PENDING,
        latitude: 20.976,
        longitude: 105.845,
        address: 'Bến xe Nước Ngầm, Hà Nội',
        actualArrival: null,
        actualDeparture: null,
        booking: null,
      },
      {
        id: 2,
        tripId: 10,
        bookingId: 101,
        stopOrder: 2,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 20.995,
        longitude: 105.868,
        address: '458 Minh Khai (Khách 1)',
        actualArrival: null,
        actualDeparture: null,
        booking: {
          id: 101,
          passengerId: 501,
          status: BookingStatus.CONFIRMED,
        },
      },
      {
        id: 3,
        tripId: 10,
        bookingId: 102,
        stopOrder: 3,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 21.018,
        longitude: 105.902,
        address: 'Nút giao Cổ Linh (Khách 2)',
        actualArrival: null,
        actualDeparture: null,
        booking: {
          id: 102,
          passengerId: 502,
          status: BookingStatus.CONFIRMED,
        },
      },
      {
        id: 4,
        tripId: 10,
        bookingId: 101,
        stopOrder: 4,
        stopType: StopType.DROPOFF,
        status: StopStatus.PENDING,
        latitude: 20.852,
        longitude: 106.698,
        address: 'Vincom Lê Hồng Phong, Hải Phòng (Khách 1)',
        actualArrival: null,
        actualDeparture: null,
        booking: {
          id: 101,
          passengerId: 501,
          status: BookingStatus.CONFIRMED,
        },
      },
      {
        id: 5,
        tripId: 10,
        bookingId: 102,
        stopOrder: 5,
        stopType: StopType.DROPOFF,
        status: StopStatus.PENDING,
        latitude: 20.835,
        longitude: 106.755,
        address: 'Cảng Đình Vũ, Hải Phòng (Khách 2)',
        actualArrival: null,
        actualDeparture: null,
        booking: {
          id: 102,
          passengerId: 502,
          status: BookingStatus.CONFIRMED,
        },
      },
      {
        id: 6,
        tripId: 10,
        bookingId: null,
        stopOrder: 6,
        stopType: StopType.DESTINATION,
        status: StopStatus.PENDING,
        latitude: 20.871,
        longitude: 106.658,
        address: 'Bến xe Thượng Lý, Hải Phòng',
        actualArrival: null,
        actualDeparture: null,
        booking: null,
      },
    ];

    bookingsState = [
      {
        id: 101,
        tripId: 10,
        passengerId: 501,
        status: BookingStatus.CONFIRMED,
      },
      {
        id: 102,
        tripId: 10,
        passengerId: 502,
        status: BookingStatus.CONFIRMED,
      },
    ];

    tripState = {
      id: 10,
      driverId: 20,
      originLat: 20.976,
      originLng: 105.845,
      destinationLat: 20.871,
      destinationLng: 106.658,
      departureTime: defaultDepartureTime,
      status: TripStatus.PARTIALLY_BOOKED,
      isFrozen: true,
      frozenAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      startedAt: null,
      completedAt: null,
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
      },
    };

    mockDriversService = {};
    mockSchedulerService = {};
    mockTrackingService = {
      markTripStarted: vi.fn().mockResolvedValue(undefined),
      getLatestLocation: vi.fn().mockResolvedValue({
        lat: 20.976,
        lng: 105.845,
        speed: 0,
        heading: 0,
        updatedAt: new Date().toISOString(),
      }),
      clearTripTracking: vi.fn().mockResolvedValue(undefined),
    };

    mockTrackingGateway = {
      broadcastTripStatus: vi.fn(),
      broadcastStopStatus: vi.fn(),
      emitPersonalizedEtaUpdate: vi.fn(),
    };

    mockRealtimeEta = {
      processDriverLocationUpdate: vi.fn().mockResolvedValue({
        tripId: 10,
        activeStopId: 2,
        tier: 'TIER_1_FAR',
        calledExternalApi: false,
        discardedStale: false,
        autoTransitionedApproaching: false,
        passengerUpdates: [
          {
            passengerId: 501,
            targetBookingId: 101,
            etaMin: 12,
            distanceM: 3500,
            journeyStatus: 'EN_ROUTE',
          },
          {
            passengerId: 502,
            targetBookingId: 102,
            etaMin: 25,
            distanceM: 8000,
            journeyStatus: 'EN_ROUTE',
          },
        ],
      }),
      notifyStopAdvanced: vi.fn(),
      clearTripState: vi.fn(),
    };

    mockNotifications = {
      create: vi.fn().mockResolvedValue({}),
    };

    mockRoutingProvider = {
      route: vi.fn().mockResolvedValue({
        distanceM: 3500,
        durationSec: 720,
        polyline: 'encoded_mock_polyline',
        legs: [{ distanceM: 3500, durationSec: 720 }],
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

  describe('Strict Stop Sequence Enforcement (updateStopStatus)', () => {
    it('rejects updating downstream Stop 3 when earlier Stop 2 is still PENDING (INVALID_STOP_SEQUENCE)', async () => {
      // ORIGIN đã xong sau khi bắt đầu chuyến
      stopsState[0].status = StopStatus.COMPLETED;
      tripState.status = TripStatus.IN_PROGRESS;

      // Thử cập nhật Stop 3 (Khách 2 PICKUP) sang ARRIVED khi Stop 2 (Khách 1 PICKUP) vẫn PENDING
      await expect(
        service.updateStopStatus(10, 3, 20, { status: StopStatus.ARRIVED }),
      ).rejects.toThrow(BadRequestException);

      try {
        await service.updateStopStatus(10, 3, 20, { status: StopStatus.ARRIVED });
      } catch (err: any) {
        expect(err.response?.code).toBe('INVALID_STOP_SEQUENCE');
        expect(err.response?.currentRequiredStopId).toBe(2);
        expect(err.response?.currentRequiredStopOrder).toBe(2);
      }
    });

    it('rejects skipping downstream Stop 3 when Stop 2 is unresolved', async () => {
      stopsState[0].status = StopStatus.COMPLETED;
      tripState.status = TripStatus.IN_PROGRESS;

      await expect(
        service.updateStopStatus(10, 3, 20, { status: StopStatus.SKIPPED }),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows updating Stop 3 after Stop 2 is COMPLETED', async () => {
      stopsState[0].status = StopStatus.COMPLETED;
      tripState.status = TripStatus.IN_PROGRESS;

      // Đón khách 1 (Stop 2) thành công
      await service.updateStopStatus(10, 2, 20, { status: StopStatus.ARRIVED });
      await service.updateStopStatus(10, 2, 20, { status: StopStatus.COMPLETED });

      // Bây giờ cập nhật Stop 3 sang ARRIVED phải thành công
      const res = await service.updateStopStatus(10, 3, 20, {
        status: StopStatus.ARRIVED,
      });

      expect(res.status).toBe(StopStatus.ARRIVED);
      expect(stopsState.find((s) => s.id === 3).status).toBe(StopStatus.ARRIVED);
    });

    it('allows updating Stop 3 after Stop 2 is SKIPPED (No-Show)', async () => {
      stopsState[0].status = StopStatus.COMPLETED;
      tripState.status = TripStatus.IN_PROGRESS;

      // Khách 1 No-Show tại Stop 2
      await service.updateStopStatus(10, 2, 20, {
        status: StopStatus.SKIPPED,
        note: 'Khách không nghe máy',
      });

      // Stop 2 và Stop 4 (paired dropoff) đã bị SKIPPED, nên Stop 3 là unresolved đầu tiên
      const res = await service.updateStopStatus(10, 3, 20, {
        status: StopStatus.ARRIVED,
      });

      expect(res.status).toBe(StopStatus.ARRIVED);
    });

    it('allows updating Stop 3 when Stop 2 and Stop 3 are clustered within <= 50 meters', async () => {
      stopsState[0].status = StopStatus.COMPLETED;
      tripState.status = TripStatus.IN_PROGRESS;

      // Giả lập 2 điểm dừng đón cùng tại 1 địa điểm (khoảng cách ~ 10m)
      stopsState[1].latitude = 20.976;
      stopsState[1].longitude = 105.845;
      stopsState[2].latitude = 20.97608;
      stopsState[2].longitude = 105.84505;

      // Cập nhật Stop 3 sang ARRIVED khi Stop 2 vẫn PENDING phải thành công nhờ clustering
      const res = await service.updateStopStatus(10, 3, 20, {
        status: StopStatus.ARRIVED,
      });

      expect(res.status).toBe(StopStatus.ARRIVED);
    });

    it('rejects mutating a COMPLETED stop to another status', async () => {
      stopsState[0].status = StopStatus.COMPLETED;
      tripState.status = TripStatus.IN_PROGRESS;

      await service.updateStopStatus(10, 2, 20, { status: StopStatus.COMPLETED });

      await expect(
        service.updateStopStatus(10, 2, 20, { status: StopStatus.ARRIVED }),
      ).rejects.toThrow(BadRequestException);
    });

    it('supports idempotent double-tap on COMPLETED stop without throwing', async () => {
      stopsState[0].status = StopStatus.COMPLETED;
      tripState.status = TripStatus.IN_PROGRESS;

      await service.updateStopStatus(10, 2, 20, { status: StopStatus.COMPLETED });
      const doubleTapRes = await service.updateStopStatus(10, 2, 20, {
        status: StopStatus.COMPLETED,
      });

      expect(doubleTapRes.idempotent).toBe(true);
      expect(doubleTapRes.status).toBe(StopStatus.COMPLETED);
    });
  });

  describe('Start Trip Constraints (startTrip)', () => {
    it('rejects starting trip earlier than 20 minutes before departure (START_TRIP_TOO_EARLY)', async () => {
      // Giờ khởi hành sau 45 phút (> 20 phút)
      tripState.departureTime = new Date(Date.now() + 45 * 60 * 1000);

      await expect(service.startTrip(10, 20)).rejects.toThrow(
        BadRequestException,
      );

      try {
        await service.startTrip(10, 20);
      } catch (err: any) {
        expect(err.response?.code).toBe('START_TRIP_TOO_EARLY');
      }
    });

    it('rejects starting trip more than 30 minutes after departure time (START_TRIP_EXPIRED)', async () => {
      // Giờ khởi hành đã qua 35 phút trước (< -30)
      tripState.departureTime = new Date(Date.now() - 35 * 60 * 1000);

      await expect(service.startTrip(10, 20)).rejects.toThrow(
        BadRequestException,
      );

      try {
        await service.startTrip(10, 20);
      } catch (err: any) {
        expect(err.response?.code).toBe('START_TRIP_EXPIRED');
      }
    });

    it('allows starting trip up to 30 minutes late (grace window [-20m, +30m])', async () => {
      // Trễ 5 phút vẫn cho phép xuất phát bình thường
      tripState.departureTime = new Date(Date.now() - 5 * 60 * 1000);

      const res = await service.startTrip(10, 20);
      expect(res.status).toBe(TripStatus.IN_PROGRESS);
    });

    it('rejects starting trip when driver GPS is > 5km from departure location (DRIVER_LOCATION_TOO_FAR)', async () => {
      // Tọa độ cách bến xe Nước Ngầm khoảng 8.5km (Hồ Gươm)
      const farDto = { lat: 21.0285, lng: 105.8542 };

      await expect(service.startTrip(10, 20, farDto)).rejects.toThrow(
        BadRequestException,
      );

      try {
        await service.startTrip(10, 20, farDto);
      } catch (err: any) {
        expect(err.response?.code).toBe('DRIVER_LOCATION_TOO_FAR');
        expect(err.response?.distanceMeters).toBeGreaterThan(5000);
      }
    });

    it('successfully starts trip within [-20m, 0m] window and <= 5km GPS radius', async () => {
      // 10 phút trước khởi hành, cách bến 500m
      const validDto = { lat: 20.978, lng: 105.847 };

      const res = await service.startTrip(10, 20, validDto);

      expect(res.status).toBe(TripStatus.IN_PROGRESS);
      expect(tripState.status).toBe(TripStatus.IN_PROGRESS);
      expect(tripState.isFrozen).toBe(true);
      expect(stopsState.find((s) => s.id === 1).status).toBe(
        StopStatus.COMPLETED,
      );
    });

    it('triggers dynamic ETA recalculation on start and emits to passenger rooms', async () => {
      const validDto = { lat: 20.976, lng: 105.845 };

      await service.startTrip(10, 20, validDto);

      expect(mockRealtimeEta.processDriverLocationUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          tripId: 10,
          lat: 20.976,
          lng: 105.845,
          speed: 0,
        }),
      );

      // Phát riêng tư eta:update cho 2 hành khách 501 và 502
      expect(
        mockTrackingGateway.emitPersonalizedEtaUpdate,
      ).toHaveBeenCalledTimes(2);
      expect(mockTrackingGateway.emitPersonalizedEtaUpdate).toHaveBeenCalledWith(
        501,
        101,
        expect.objectContaining({ passengerId: 501 }),
      );
    });

    it('is idempotent when startTrip is called multiple times on an already IN_PROGRESS trip', async () => {
      const validDto = { lat: 20.976, lng: 105.845 };
      await service.startTrip(10, 20, validDto);

      // Gọi lần 2
      const secondCallRes = await service.startTrip(10, 20, validDto);
      expect(secondCallRes.status).toBe(TripStatus.IN_PROGRESS);
    });
  });

  describe('Driver Edit Trip (UC-DRI-05: update)', () => {
    beforeEach(() => {
      const futureDep = new Date(Date.now() + 48 * 60 * 60 * 1000);
      tripState.isFrozen = false;
      tripState.departureTime = futureDep;
      tripState.estimatedArrival = new Date(futureDep.getTime() + 2 * 60 * 60 * 1000);
      tripState.targetArrivalTime = new Date(futureDep.getTime() + 2 * 60 * 60 * 1000);
      tripState.pricePerSeat = 180000;
      tripState.availableSeats = 2;
      tripState.seatsOffered = 4;
      tripState.driverNote = 'Ghi chú ban đầu';
      tripState.vehicle = { seatCapacity: 7 };
    });

    it('locks pricePerSeat when trip already has active bookings (PRICE_LOCKED_WITH_BOOKINGS)', async () => {
      await expect(
        service.update(10, 20, { pricePerSeat: 220000 }),
      ).rejects.toThrow(BadRequestException);

      try {
        await service.update(10, 20, { pricePerSeat: 220000 });
      } catch (err: any) {
        expect(err.response?.code).toBe('PRICE_LOCKED_WITH_BOOKINGS');
      }
    });

    it('rejects decreasing availableSeats when trip has active bookings', async () => {
      await expect(
        service.update(10, 20, { availableSeats: 1 }),
      ).rejects.toThrow(BadRequestException);

      try {
        await service.update(10, 20, { availableSeats: 1 });
      } catch (err: any) {
        expect(err.response?.code).toBe('SEATS_DECREASE_LOCKED_WITH_BOOKINGS');
      }
    });

    it('rejects shifting departureTime beyond ±15 minutes when trip has active bookings', async () => {
      const shifted30Min = new Date(tripState.departureTime.getTime() + 30 * 60 * 1000);

      await expect(
        service.update(10, 20, { departureTime: shifted30Min.toISOString() }),
      ).rejects.toThrow(BadRequestException);

      try {
        await service.update(10, 20, { departureTime: shifted30Min.toISOString() });
      } catch (err: any) {
        expect(err.response?.code).toBe('DEPARTURE_SHIFT_EXCEEDED');
      }
    });

    it('allows increasing seats, shifting departure within ±15 min, updating note, and notifies booked passengers', async () => {
      const shifted10Min = new Date(tripState.departureTime.getTime() + 10 * 60 * 1000);

      const updated = await service.update(10, 20, {
        availableSeats: 3,
        departureTime: shifted10Min.toISOString(),
        driverNote: 'Nhận thêm 1 ghế trống',
      });

      expect(updated.availableSeats).toBe(3);
      expect(updated.driverNote).toBe('Nhận thêm 1 ghế trống');
      expect(mockNotifications.create).toHaveBeenCalledTimes(2);
    });

    it('allows editing pricePerSeat freely when trip has no active bookings', async () => {
      bookingsState = [];
      tripState.bookings = [];
      tripState.status = TripStatus.OPEN_FOR_BOOKING;
      tripState.availableSeats = 4;

      const updated = await service.update(10, 20, {
        pricePerSeat: 210000,
        availableSeats: 5,
      });

      expect(updated.pricePerSeat).toBe(210000);
      expect(updated.availableSeats).toBe(5);
      expect(mockNotifications.create).not.toHaveBeenCalled();
    });

    it('rejects editing a frozen trip (TRIP_FROZEN)', async () => {
      tripState.isFrozen = true;
      await expect(
        service.update(10, 20, { driverNote: 'Sửa sau chốt lịch' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Driver Cancel Trip (UC-DRI-06: cancelTrip)', () => {
    let driverStatsState: { totalTrips: number; cancellationCount: number; completionRate: number };

    beforeEach(() => {
      driverStatsState = {
        totalTrips: 9,
        cancellationCount: 0,
        completionRate: 1,
      };
      tripState.isFrozen = false;
      tripState.driverNote = 'Ghi chú cũ';
      tripState.driver = { statistics: driverStatsState };
      mockPrisma.driverStatistics = {
        findUnique: vi.fn(async () => driverStatsState),
        update: vi.fn(async ({ data }) => {
          if (data.cancellationCount?.increment) {
            driverStatsState.cancellationCount += data.cancellationCount.increment;
          }
          if (data.completionRate !== undefined) {
            driverStatsState.completionRate = data.completionRate;
          }
          return driverStatsState;
        }),
      };
    });

    it('rejects cancelling without a reason (CANCEL_REASON_REQUIRED)', async () => {
      bookingsState = [];
      tripState.bookings = [];

      await expect(service.cancelTrip(10, 20, { reason: '   ' })).rejects.toThrow(
        BadRequestException,
      );

      try {
        await service.cancelTrip(10, 20, { reason: '' });
      } catch (err: any) {
        expect(err.response?.code).toBe('CANCEL_REASON_REQUIRED');
      }
    });

    it('blocks driver from cancelling when trip already has active bookings (TRIP_HAS_ACTIVE_BOOKINGS)', async () => {
      await expect(
        service.cancelTrip(10, 20, { reason: 'Bận việc đột xuất' }),
      ).rejects.toThrow(BadRequestException);

      try {
        await service.cancelTrip(10, 20, { reason: 'Bận việc đột xuất' });
      } catch (err: any) {
        expect(err.response?.code).toBe('TRIP_HAS_ACTIVE_BOOKINGS');
        expect(err.response?.activeBookingsCount).toBe(2);
      }
    });

    it('rejects non-owner driver with ForbiddenException', async () => {
      bookingsState = [];
      tripState.bookings = [];

      await expect(
        service.cancelTrip(10, 999, { reason: 'Xe hỏng' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('cancels trip successfully when no active bookings exist and reason is provided, updating stats & completionRate', async () => {
      // Chỉ còn booking đã bị khách hủy trước đó -> không tính là active booking
      bookingsState = [
        { id: 101, tripId: 10, passengerId: 501, status: BookingStatus.CANCELLED },
      ];
      tripState.bookings = bookingsState;
      tripState.status = TripStatus.OPEN_FOR_BOOKING;

      const result = await service.cancelTrip(10, 20, {
        reason: 'Xe gặp sự cố kỹ thuật',
      });

      expect(result.status).toBe(TripStatus.CANCELLED);
      expect(result.reason).toBe('Xe gặp sự cố kỹ thuật');
      expect(tripState.status).toBe(TripStatus.CANCELLED);
      expect(tripState.availableSeats).toBe(0);
      expect(tripState.driverNote).toContain('[Lý do hủy chuyến]: Xe gặp sự cố kỹ thuật');
      expect(driverStatsState.cancellationCount).toBe(1);
      expect(driverStatsState.completionRate).toBe(0.9);
      expect(mockTrackingGateway.broadcastTripStatus).toHaveBeenCalledWith(
        10,
        TripStatus.CANCELLED,
      );
    });
  });
});
