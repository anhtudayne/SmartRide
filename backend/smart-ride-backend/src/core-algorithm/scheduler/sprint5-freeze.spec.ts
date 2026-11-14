import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { BookingStatus, NotificationType, StopPhase, StopType, TripStatus } from '@prisma/client';
import { FreezeTripProcessor, formatTimeVN } from './freeze-trip.processor.js';
import { RemindPassengerProcessor } from './remind-passenger.processor.js';
import { RemindDriverProcessor } from './remind-driver.processor.js';
import { SchedulerService } from './scheduler.service.js';
import { EtaCalculatorService } from '../booking-engine/eta-calculator.service.js';

describe('Sprint 5 — Freeze + ETA Cam Kết (±10 phút) & In-App Notification', () => {
  let etaCalculator: EtaCalculatorService;
  let freezeProcessor: FreezeTripProcessor;
  let remindPassengerProcessor: RemindPassengerProcessor;
  let remindDriverProcessor: RemindDriverProcessor;
  let schedulerService: SchedulerService;
  let mockPrisma: any;
  let mockNotifications: any;
  let mockRouteProvider: any;
  let mockFreezeQueue: any;
  let mockRemindDriverQueue: any;
  let mockRemindPassengerQueue: any;

  // 2026-11-10T05:00:00+07:00 = 2026-11-09T22:00:00.000Z
  const departureTimeUtc = new Date('2026-11-09T22:00:00.000Z');

  const makeMockTrip = (overrides: Record<string, any> = {}) => ({
    id: 105,
    driverId: 77, // Driver table PK (KHÁC với User.id = 888)
    vehicleId: 12,
    originAddress: 'Bến xe Quảng Ngãi',
    originLat: 15.12,
    originLng: 108.79,
    destinationAddress: 'Bến xe Trung tâm Đà Nẵng',
    destinationLat: 16.05,
    destinationLng: 108.2,
    departureTime: departureTimeUtc,
    isFrozen: false,
    frozenAt: null,
    status: TripStatus.PARTIALLY_BOOKED,
    driver: {
      id: 77,
      userId: 888, // User table PK của Tài xế
      user: { id: 888, fullname: 'Tài xế Trần Văn Tài' },
    },
    routeDetail: {
      tripId: 105,
      encodedPolyline: 'old_polyline',
    },
    routeStops: [
      {
        id: 1,
        tripId: 105,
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
        id: 2,
        tripId: 105,
        stopOrder: 2,
        stopType: StopType.PICKUP,
        phase: StopPhase.PICKUP_ZONE,
        latitude: 15.14,
        longitude: 108.78,
        address: '120 Hùng Vương, TP Quảng Ngãi',
        passengerCount: 2,
        bookingId: 501,
      },
      {
        id: 3,
        tripId: 105,
        stopOrder: 3,
        stopType: StopType.DROPOFF,
        phase: StopPhase.DROPOFF_ZONE,
        latitude: 16.04,
        longitude: 108.21,
        address: '50 Nguyễn Văn Linh, Đà Nẵng',
        passengerCount: 2,
        bookingId: 501,
      },
      {
        id: 4,
        tripId: 105,
        stopOrder: 4,
        stopType: StopType.DESTINATION,
        phase: StopPhase.DROPOFF_ZONE,
        latitude: 16.05,
        longitude: 108.2,
        address: 'Bến xe Trung tâm Đà Nẵng',
        passengerCount: null,
        bookingId: null,
      },
    ],
    bookings: [
      {
        id: 501,
        tripId: 105,
        passengerId: 301,
        passengerCount: 2,
        pickupAddress: '120 Hùng Vương, TP Quảng Ngãi',
        pickupLat: 15.14,
        pickupLng: 108.78,
        dropoffAddress: '50 Nguyễn Văn Linh, Đà Nẵng',
        dropoffLat: 16.04,
        dropoffLng: 108.21,
        status: BookingStatus.CONFIRMED,
        passenger: { id: 301, fullname: 'Hành khách Lê Thị Hoa' },
      },
    ],
    ...overrides,
  });

  beforeEach(() => {
    etaCalculator = new EtaCalculatorService();

    mockNotifications = {
      create: vi.fn().mockImplementation(async (userId, type, title, body, referenceId) => ({
        id: Math.floor(Math.random() * 10000),
        userId,
        notificationType: type,
        title,
        body,
        referenceId,
      })),
    };

    mockRouteProvider = {
      route: vi.fn().mockResolvedValue({
        polyline: 'traffic_committed_polyline_v4',
        distanceM: 132000,
        durationSec: 6900,
        hasToll: true,
        hasCongestion: false,
        legs: [
          { distanceM: 5000, durationSec: 2400 }, // S -> P1: 40 phút (05:00 -> 05:40 VN)
          { distanceM: 122000, durationSec: 4200 }, // P1 (G) -> D1 (H): 70 phút
          { distanceM: 5000, durationSec: 300 }, // D1 -> B: 5 phút
        ],
      }),
    };

    mockPrisma = {
      trip: {
        findUnique: vi.fn().mockResolvedValue(makeMockTrip()),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          ...makeMockTrip(),
          ...data,
        })),
      },
      routeDetail: {
        update: vi.fn().mockResolvedValue({}),
      },
      routeStop: {
        update: vi.fn().mockResolvedValue({}),
      },
      booking: {
        update: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn().mockImplementation(async (cb) => cb(mockPrisma)),
    };

    mockFreezeQueue = {
      add: vi.fn().mockResolvedValue({ id: 'job-freeze' }),
      getJob: vi.fn().mockResolvedValue(null),
    };
    mockRemindDriverQueue = {
      add: vi.fn().mockResolvedValue({ id: 'job-driver' }),
    };
    mockRemindPassengerQueue = {
      add: vi.fn().mockResolvedValue({ id: 'job-passenger' }),
    };

    freezeProcessor = new FreezeTripProcessor(
      mockPrisma,
      mockNotifications,
      etaCalculator,
      mockRouteProvider,
    );
    remindPassengerProcessor = new RemindPassengerProcessor(
      mockPrisma,
      mockNotifications,
    );
    remindDriverProcessor = new RemindDriverProcessor(
      mockPrisma,
      mockNotifications,
    );
    schedulerService = new SchedulerService(
      mockPrisma,
      freezeProcessor,
      remindPassengerProcessor,
      remindDriverProcessor,
      mockFreezeQueue,
      mockRemindDriverQueue,
      mockRemindPassengerQueue,
    );
  });

  it('1. formatTimeVN: phải định dạng chính xác giờ Việt Nam (Asia/Ho_Chi_Minh UTC+7)', () => {
    // 2026-11-09T22:40:00.000Z tương đương 05:40 sáng ngày 10/11/2026 giờ VN
    const utcDate = new Date('2026-11-09T22:40:00.000Z');
    expect(formatTimeVN(utcDate)).toBe('05:40');
  });

  it('2. Task 5.1: FreezeTripProcessor phải chốt lịch isFrozen=true, tính khung giờ cam kết [ETA - 10p, ETA + 10p] và tạo In-App Notification cho cả Hành khách và Tài xế (dùng driver.userId)', async () => {
    const res = await freezeProcessor.executeFreezeTrip(105);

    expect(res.isFrozen).toBe(true);
    expect(res.bookingsUpdated).toBe(1);
    expect(mockRouteProvider.route).toHaveBeenCalledTimes(1);

    // Kiểm tra cập nhật Booking với promisedPickupTime (05:40 VN) và [05:30, 05:50] (±10 phút)
    const expectedPromisedMs = departureTimeUtc.getTime() + 2400 * 1000; // +40 phút
    expect(mockPrisma.booking.update).toHaveBeenCalledWith({
      where: { id: 501 },
      data: expect.objectContaining({
        promisedPickupTime: new Date(expectedPromisedMs),
        pickupWindowStart: new Date(expectedPromisedMs - 10 * 60 * 1000),
        pickupWindowEnd: new Date(expectedPromisedMs + 10 * 60 * 1000),
      }),
    });

    // Kiểm tra tạo In-App Notification cho Hành khách (userId=301) và Tài xế (userId=888, KHÔNG phải driverId=77)
    expect(mockNotifications.create).toHaveBeenCalledTimes(2);

    // Notification của Hành khách: phải chứa khoảng 05:30 - 05:50 (dự kiến 05:40)
    expect(mockNotifications.create).toHaveBeenNthCalledWith(
      1,
      301,
      NotificationType.TRIP_FROZEN,
      'Chuyến đi #SR-0105 đã chốt lịch!',
      expect.stringContaining('05:30 - 05:50 (dự kiến 05:40)'),
      105,
    );

    // Notification của Tài xế: phải gửi tới driver.userId = 888
    expect(mockNotifications.create).toHaveBeenNthCalledWith(
      2,
      888,
      NotificationType.TRIP_FROZEN,
      'Chuyến đi lúc 05:00 đã chốt lịch đón khách!',
      expect.stringContaining('Chi tiết chuyến đi (Trip Details)'),
      105,
    );
  });

  it('3. Task 5.1 (Edge Case 0 booking): Khi chuyến không có khách đặt vé tại mốc T-24h, vẫn khoá isFrozen=true an toàn và báo cho Tài xế', async () => {
    mockPrisma.trip.findUnique.mockResolvedValue(
      makeMockTrip({
        bookings: [],
        routeStops: [],
      }),
    );

    const res = await freezeProcessor.executeFreezeTrip(105);

    expect(res.isFrozen).toBe(true);
    expect(res.passengerCount).toBe(0);
    expect(res.bookingsUpdated).toBe(0);
    expect(mockRouteProvider.route).not.toHaveBeenCalled();

    // Vẫn tạo In-App Notification cho tài xế (userId = 888)
    expect(mockNotifications.create).toHaveBeenCalledTimes(1);
    expect(mockNotifications.create).toHaveBeenCalledWith(
      888,
      NotificationType.TRIP_FROZEN,
      expect.stringContaining('05:00'),
      expect.stringContaining('T-24h'),
      105,
    );
  });

  it('4. Task 5.2 & 5.3: RemindPassengerProcessor (T-30p) & RemindDriverProcessor (T-60p) gửi In-App Notification chuẩn múi giờ VN', async () => {
    const promisedMs = departureTimeUtc.getTime() + 2400 * 1000; // 05:40 VN
    mockPrisma.trip.findUnique.mockResolvedValue(
      makeMockTrip({
        isFrozen: true,
        bookings: [
          {
            id: 501,
            tripId: 105,
            passengerId: 301,
            passengerCount: 2,
            pickupAddress: '120 Hùng Vương, TP Quảng Ngãi',
            promisedPickupTime: new Date(promisedMs),
            pickupWindowStart: new Date(promisedMs - 10 * 60 * 1000),
            pickupWindowEnd: new Date(promisedMs + 10 * 60 * 1000),
            status: BookingStatus.CONFIRMED,
          },
        ],
      }),
    );

    const passengerRemindRes = await remindPassengerProcessor.executeRemindPassenger(105);
    expect(passengerRemindRes.notifiedCount).toBe(1);
    expect(mockNotifications.create).toHaveBeenCalledWith(
      301,
      NotificationType.TRIP_FROZEN,
      'Sắp đến giờ đón!',
      'Tài xế sẽ đón bạn trong khoảng 05:30 - 05:50 tại 120 Hùng Vương, TP Quảng Ngãi. Hãy chuẩn bị sẵn sàng!',
      105,
    );

    const driverRemindRes = await remindDriverProcessor.executeRemindDriver(105);
    expect(driverRemindRes.notified).toBe(true);
    expect(mockNotifications.create).toHaveBeenCalledWith(
      888,
      NotificationType.SYSTEM,
      'Nhắc nhở: Chuyến đi sắp khởi hành',
      expect.stringContaining('Chuyến đi xuất phát lúc 05:00 có 2 khách đã đặt vé'),
      105,
    );
  });

  it('5. Task 5.1 & 5.4: SchedulerService lên lịch 3 BullMQ jobs (T-120m, T-60m, T-30m) và chặn tài xế khác gọi freezeTripNow', async () => {
    const futureDep = new Date(Date.now() + 4 * 3600 * 1000);
    const scheduleRes = await schedulerService.scheduleTripJobs(105, futureDep, 120);

    expect(scheduleRes.queuedInBullMq).toBe(true);
    expect(mockFreezeQueue.add).toHaveBeenCalledTimes(1);
    expect(mockRemindDriverQueue.add).toHaveBeenCalledTimes(1);
    expect(mockRemindPassengerQueue.add).toHaveBeenCalledTimes(1);

    // Chặn tài xế không phải chủ chuyến (driverId=99 != trip.driverId=77)
    await expect(
      schedulerService.freezeTripNow(105, { driverId: 99, role: 'DRIVER' }),
    ).rejects.toThrow(ForbiddenException);

    // Cho phép đúng tài xế chủ chuyến (driverId=77) hoặc ADMIN
    const manualRes = await schedulerService.freezeTripNow(105, {
      driverId: 77,
      role: 'DRIVER',
    });
    expect(manualRes.isFrozen).toBe(true);
  });

  it('6. Milestone 3 (R3): SchedulerService tính mốc delay freeze theo Target Arrival Time T_0 - 24h', async () => {
    const now = Date.now();
    // Chuyến đi có giờ đến đích mong muốn T_0 sau 30 tiếng, giờ xuất phát sau 27 tiếng
    const targetArrival = new Date(now + 30 * 3600 * 1000);
    const departure = new Date(now + 27 * 3600 * 1000);

    const summary = await schedulerService.scheduleTripJobs(106, targetArrival, 1440, departure);

    expect(summary.queuedInBullMq).toBe(true);
    // freezeDelayMs = (now + 30h) - 24h - now = 6h = 21,600,000 ms (±5000ms)
    const freezeCall = mockFreezeQueue.add.mock.calls.find((call: any[]) => call[1]?.tripId === 106);
    expect(freezeCall).toBeDefined();
    const freezeDelay = freezeCall[2].delay;
    expect(freezeDelay).toBeGreaterThanOrEqual(6 * 3600 * 1000 - 5000);
    expect(freezeDelay).toBeLessThanOrEqual(6 * 3600 * 1000 + 5000);

    // remindDriver = departure - 1h = now + 26h
    const remindDriverCall = mockRemindDriverQueue.add.mock.calls.find((call: any[]) => call[1]?.tripId === 106);
    expect(remindDriverCall).toBeDefined();
    const driverDelay = remindDriverCall[2].delay;
    expect(driverDelay).toBeGreaterThanOrEqual(26 * 3600 * 1000 - 5000);
    expect(driverDelay).toBeLessThanOrEqual(26 * 3600 * 1000 + 5000);

    // remindPassenger = departure - 30m = now + 26.5h
    const remindPassengerCall = mockRemindPassengerQueue.add.mock.calls.find((call: any[]) => call[1]?.tripId === 106);
    expect(remindPassengerCall).toBeDefined();
    const passengerDelay = remindPassengerCall[2].delay;
    expect(passengerDelay).toBeGreaterThanOrEqual(26.5 * 3600 * 1000 - 5000);
    expect(passengerDelay).toBeLessThanOrEqual(26.5 * 3600 * 1000 + 5000);
  });

  it('7. Milestone 3 (R3): scheduleTripJobs sử dụng mặc định freezeBeforeMin = 1440 (24h) và xử lý an toàn khi T_0 - 24h <= now', async () => {
    const now = Date.now();
    // Chuyến đi có T_0 sau 12 tiếng (< 24h)
    const targetArrivalUrgent = new Date(now + 12 * 3600 * 1000);

    const summary = await schedulerService.scheduleTripJobs(107, targetArrivalUrgent);

    expect(summary.queuedInBullMq).toBe(true);
    const urgentFreezeCall = mockFreezeQueue.add.mock.calls.find((call: any[]) => call[1]?.tripId === 107);
    expect(urgentFreezeCall).toBeDefined();
    // Khi T_0 - 24h <= now, delayMs phải bằng 0 (kích hoạt ngay)
    expect(urgentFreezeCall[2].delay).toBe(0);
  });

  it('8. Milestone 3 (R3): FreezeTripProcessor tạo notification nhắc Driver xem chi tiết chuyến đi đã chốt (giờ xuất phát, thứ tự đón, thời gian đón/trả)', async () => {
    mockNotifications.create.mockClear();
    await freezeProcessor.executeFreezeTrip(105);

    expect(mockNotifications.create).toHaveBeenCalledWith(
      888, // driver.userId
      NotificationType.TRIP_FROZEN,
      'Chuyến đi lúc 05:00 đã chốt lịch đón khách!',
      expect.stringContaining('Chi tiết chuyến đi (Trip Details)'),
      105,
    );
  });
});

