import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { BookingStatus, PaymentStatus, TripStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { BookingEngineService } from '../booking-engine/booking-engine.service.js';
import { FreezeTripProcessor, FreezeTripResult } from './freeze-trip.processor.js';
import { RemindPassengerProcessor } from './remind-passenger.processor.js';
import { RemindDriverProcessor } from './remind-driver.processor.js';

export interface ScheduledTripJobsSummary {
  tripId: number;
  freezeScheduledAt: string;
  remindDriverScheduledAt: string;
  remindPassengerScheduledAt: string;
  queuedInBullMq: boolean;
}

/**
 * Sprint 5 — Task 5.1, 5.2, 5.3, 5.4: SchedulerService (Enhanced for 24h Freeze R3)
 *
 * Quản lý lập lịch tự động các BullMQ jobs vòng đời chuyến đi:
 * - `freeze-trip`: chạy tại T_0 - 24h (1440 phút trước Target Arrival Time T_0)
 * - `remind-driver`: chạy tại T_dep - 60 phút (1h trước khởi hành)
 * - `remind-passenger`: chạy tại T_dep - 30 phút (30p trước khởi hành)
 *
 * Đồng thời cung cấp hàm kích hoạt chốt lịch trực tiếp (`freezeTripNow`) cho API `POST /api/trips/:id/freeze`.
 */
@Injectable()
export class SchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private freezeSweepTimer: ReturnType<typeof setInterval> | null = null;
  private readonly freezingTripIds = new Set<number>();
  private readonly expiringBookingIds = new Set<number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly freezeTripProcessor: FreezeTripProcessor,
    private readonly remindPassengerProcessor: RemindPassengerProcessor,
    private readonly remindDriverProcessor: RemindDriverProcessor,
    @Optional()
    @InjectQueue('freeze-trip')
    private readonly freezeQueue?: Queue,
    @Optional()
    @InjectQueue('remind-driver')
    private readonly remindDriverQueue?: Queue,
    @Optional()
    @InjectQueue('remind-passenger')
    private readonly remindPassengerQueue?: Queue,
    @Optional()
    private readonly bookingEngineService?: BookingEngineService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.VITEST === 'true') {
      return;
    }
    // Quét dự phòng định kỳ mỗi 60s:
    // 1. Tự động chốt lịch (Freeze) các chuyến có khách vào mốc <= 24h trước targetArrivalTime
    // 2. Tự động thu hồi ghế cho các booking PENDING quá hạn thanh toán (BOOKING_HOLD_MINUTES = 10p)
    void this.sweepDueTripsForFreeze();
    void this.sweepExpiredPendingBookings();
    this.freezeSweepTimer = setInterval(() => {
      void this.sweepDueTripsForFreeze();
      void this.sweepExpiredPendingBookings();
    }, 60_000);
    if (typeof this.freezeSweepTimer.unref === 'function') {
      this.freezeSweepTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.freezeSweepTimer) {
      clearInterval(this.freezeSweepTimer);
      this.freezeSweepTimer = null;
    }
  }

  /**
   * Quét các chuyến có hành khách đã bước vào mốc <= 24h trước targetArrivalTime nhưng chưa isFrozen
   * để tự động chốt lịch và cập nhật giờ đón cam kết lên vé hành khách.
   */
  async sweepDueTripsForFreeze(): Promise<number> {
    if (typeof this.prisma?.trip?.findMany !== 'function') {
      return 0;
    }
    try {
      const now = new Date();
      const cutoff24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      const dueTrips = await this.prisma.trip.findMany({
        where: {
          isFrozen: false,
          status: {
            in: [
              TripStatus.PUBLISHED,
              TripStatus.OPEN_FOR_BOOKING,
              TripStatus.PARTIALLY_BOOKED,
              TripStatus.FULL,
            ],
          },
          targetArrivalTime: {
            gt: now,
            lte: cutoff24h,
          },
          bookings: {
            some: {
              status: {
                in: [BookingStatus.CONFIRMED, BookingStatus.PENDING],
              },
            },
          },
        },
        select: { id: true },
        take: 20,
      });

      let frozenCount = 0;
      for (const t of dueTrips) {
        if (this.freezingTripIds.has(t.id)) continue;
        this.freezingTripIds.add(t.id);
        try {
          await this.freezeTripProcessor.executeFreezeTrip(t.id);
          frozenCount++;
        } catch (err: any) {
          this.logger.warn(
            `[Scheduler] Auto-freeze sweep failed for trip #${t.id}: ${err?.message}`,
          );
        } finally {
          this.freezingTripIds.delete(t.id);
        }
      }

      if (frozenCount > 0) {
        this.logger.log(
          `[Scheduler] Auto-freeze sweep đã chốt lịch cho ${frozenCount} chuyến trong mốc T-24h.`,
        );
      }
      return frozenCount;
    } catch (err: any) {
      this.logger.warn(`[Scheduler] Auto-freeze sweep error: ${err?.message}`);
      return 0;
    }
  }

  /**
   * Quét định kỳ các booking đang giữ chỗ PENDING quá hạn thanh toán (mặc định 10 phút)
   * và tự động gọi BookingEngineService.expireUnpaidBooking() để trả ghế & tái tối ưu lộ trình.
   */
  async sweepExpiredPendingBookings(): Promise<number> {
    if (
      !this.bookingEngineService ||
      typeof this.prisma?.booking?.findMany !== 'function'
    ) {
      return 0;
    }

    try {
      const holdMinutes = this.bookingEngineService.getBookingHoldMinutes();
      const cutoffDate = new Date(Date.now() - holdMinutes * 60 * 1000);

      const expiredBookings = await this.prisma.booking.findMany({
        where: {
          status: BookingStatus.PENDING,
          bookedAt: {
            lte: cutoffDate,
          },
          OR: [
            { payment: null },
            {
              payment: {
                status: { not: PaymentStatus.COMPLETED },
              },
            },
          ],
        },
        select: { id: true },
        take: 30,
      });

      let expiredCount = 0;
      for (const b of expiredBookings) {
        if (this.expiringBookingIds.has(b.id)) continue;
        this.expiringBookingIds.add(b.id);
        try {
          const res = await this.bookingEngineService.expireUnpaidBooking(b.id);
          if (res?.expired) {
            expiredCount++;
          }
        } catch (err: any) {
          this.logger.warn(
            `[Scheduler] Auto-expire hold failed for booking #${b.id}: ${err?.message}`,
          );
        } finally {
          this.expiringBookingIds.delete(b.id);
        }
      }

      if (expiredCount > 0) {
        this.logger.log(
          `[Scheduler] Đã tự động thu hồi ${expiredCount} đơn giữ chỗ PENDING quá hạn ${holdMinutes} phút.`,
        );
      }
      return expiredCount;
    } catch (err: any) {
      this.logger.warn(`[Scheduler] Expired pending booking sweep error: ${err?.message}`);
      return 0;
    }
  }

  /**
   * Lên lịch 3 BullMQ jobs khi Tài xế đăng chuyến xe thành công (Task 2.4 bước i & Task 5.1–5.3)
   * Anchor chốt chuyến (Freeze) tính theo Target Arrival Time T_0 - 24h (freezeBeforeMin mặc định 1440m)
   */
  async scheduleTripJobs(
    tripId: number,
    targetArrivalTimeOrDeparture: Date,
    freezeBeforeMin = 1440,
    departureTime?: Date | null,
  ): Promise<ScheduledTripJobsSummary> {
    const time1 = new Date(targetArrivalTimeOrDeparture).getTime();
    let targetArrivalMs = time1;
    let depMs = time1;

    if (departureTime) {
      const time2 = new Date(departureTime).getTime();
      targetArrivalMs = Math.max(time1, time2);
      depMs = Math.min(time1, time2);
    }

    const nowMs = Date.now();

    const freezeAtMs = targetArrivalMs - freezeBeforeMin * 60 * 1000;
    const remindDriverAtMs = depMs - 60 * 60 * 1000;
    const remindPassengerAtMs = depMs - 30 * 60 * 1000;

    const freezeDelayMs = Math.max(0, freezeAtMs - nowMs);
    const remindDriverDelayMs = Math.max(0, remindDriverAtMs - nowMs);
    const remindPassengerDelayMs = Math.max(0, remindPassengerAtMs - nowMs);

    let queuedInBullMq = false;

    try {
      // Chỉ tự động lên lịch BullMQ freeze nếu thời điểm T-24h thực sự nằm trong tương lai (freezeAtMs > nowMs + 60000).
      // Nếu chuyến tạo cho hôm nay/ngày mai hoặc đang test (mốc T-24h đã qua hoặc đang trong vòng 24h),
      // TUYỆT ĐỐI KHÔNG enqueue với delay: 0 vì sẽ làm chuyến xe vừa tạo lập tức bị tự động freeze chốt lịch với 0 khách!
      // Thay vào đó, giữ chuyến xe mở (isFrozen: false) để hành khách đặt vé và tài xế bấm nút "Freeze" (Chốt lịch) kiểm thử.
      if (this.freezeQueue && freezeAtMs > nowMs + 60000) {
        await this.freezeQueue.add(
          'freeze-trip',
          { tripId },
          {
            jobId: `freeze-trip-${tripId}`,
            delay: freezeDelayMs,
            removeOnComplete: true,
            attempts: 2,
          },
        );
        queuedInBullMq = true;
      } else {
        this.logger.log(
          `[Scheduler] Chuyến #${tripId} có freezeAtMs <= nowMs (thời điểm T-24h đã qua hoặc tạo sát giờ). Bỏ qua auto-freeze delay 0, giữ chuyến mở (isFrozen: false) để tài xế chủ động bấm nút Freeze thủ công.`,
        );
      }

      if (this.remindDriverQueue) {
        await this.remindDriverQueue.add(
          'remind-driver',
          { tripId },
          {
            jobId: `remind-driver-${tripId}`,
            delay: remindDriverDelayMs,
            removeOnComplete: true,
            attempts: 2,
          },
        );
      }

      if (this.remindPassengerQueue) {
        await this.remindPassengerQueue.add(
          'remind-passenger',
          { tripId },
          {
            jobId: `remind-passenger-${tripId}`,
            delay: remindPassengerDelayMs,
            removeOnComplete: true,
            attempts: 2,
          },
        );
      }

      this.logger.log(
        `[Scheduler] Đã lên lịch BullMQ cho Trip #${tripId}: ` +
          `freeze=${Math.round(freezeDelayMs / 60000)}m, ` +
          `remindDriver=${Math.round(remindDriverDelayMs / 60000)}m, ` +
          `remindPassenger=${Math.round(remindPassengerDelayMs / 60000)}m`,
      );
    } catch (err: any) {
      this.logger.warn(
        `[Scheduler] Không thể đẩy job vào BullMQ cho Trip #${tripId} (Redis offline/test mode): ${err.message}`,
      );
    }

    return {
      tripId,
      freezeScheduledAt: new Date(freezeAtMs).toISOString(),
      remindDriverScheduledAt: new Date(remindDriverAtMs).toISOString(),
      remindPassengerScheduledAt: new Date(remindPassengerAtMs).toISOString(),
      queuedInBullMq,
    };
  }

  /**
   * Kích hoạt chốt lịch (Freeze) ngay lập tức (dùng cho POST /api/trips/:id/freeze bởi DRIVER hoặc ADMIN)
   */
  async freezeTripNow(
    tripId: number,
    caller?: { driverId?: number; role?: string },
  ): Promise<FreezeTripResult> {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      select: { id: true, driverId: true },
    });

    if (!trip) {
      throw new NotFoundException(`Chuyến đi #${tripId} không tồn tại`);
    }

    if (caller?.role === 'DRIVER' && caller.driverId && trip.driverId !== caller.driverId) {
      throw new ForbiddenException('Bạn không có quyền chốt lịch chuyến xe của tài xế khác');
    }

    // Gỡ job chờ trong BullMQ nếu có để tránh chạy lặp
    if (this.freezeQueue) {
      try {
        const pendingJob = await this.freezeQueue.getJob(`freeze-trip-${tripId}`);
        if (pendingJob) {
          await pendingJob.remove();
        }
      } catch {
        // ignore
      }
    }

    return this.freezeTripProcessor.executeFreezeTrip(tripId, { force: true });
  }

  /**
   * Kích hoạt nhắc nhở hành khách ngay lập tức (phục vụ kiểm thử hoặc trigger thủ công)
   */
  async remindPassengerNow(tripId: number) {
    return this.remindPassengerProcessor.executeRemindPassenger(tripId);
  }

  /**
   * Kích hoạt nhắc nhở tài xế ngay lập tức (phục vụ kiểm thử hoặc trigger thủ công)
   */
  async remindDriverNow(tripId: number) {
    return this.remindDriverProcessor.executeRemindDriver(tripId);
  }
}

