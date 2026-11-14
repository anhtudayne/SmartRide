import { Injectable, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { BookingStatus, NotificationType, TripStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { formatTimeVN } from './freeze-trip.processor.js';

/**
 * Sprint 5 — Task 5.3: RemindDriverProcessor (In-App Driver Reminder T-60m)
 *
 * Chạy tại T_0 - 60 phút trước giờ xuất phát:
 * Gửi In-App Notification vào bảng `notifications` nhắc nhở Tài xế (qua trip.driver.userId)
 * kiểm tra xe và lộ trình đón khách.
 */
@Processor('remind-driver')
@Injectable()
export class RemindDriverProcessor extends WorkerHost {
  private readonly logger = new Logger(RemindDriverProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {
    super();
  }

  async process(job: Job<{ tripId: number }>) {
    const tripId = Number(job.data?.tripId);
    this.logger.log(`[BullMQ:remind-driver] Processing job #${job.id} for tripId=${tripId}`);
    return this.executeRemindDriver(tripId);
  }

  async executeRemindDriver(tripId: number): Promise<{ tripId: number; notified: boolean }> {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        driver: true,
        bookings: {
          where: {
            status: BookingStatus.CONFIRMED,
          },
        },
      },
    });

    if (
      !trip ||
      trip.status === TripStatus.CANCELLED ||
      trip.status === TripStatus.COMPLETED ||
      trip.status === TripStatus.EXPIRED
    ) {
      return { tripId, notified: false };
    }

    const driverUserId = trip.driver?.userId;
    if (!driverUserId) {
      return { tripId: trip.id, notified: false };
    }

    const depTimeVN = formatTimeVN(trip.departureTime);
    const passengerCount = trip.bookings.reduce(
      (sum, b) => sum + Number(b.passengerCount || 1),
      0,
    );

    await this.notificationsService.create(
      driverUserId,
      NotificationType.SYSTEM,
      'Nhắc nhở: Chuyến đi sắp khởi hành',
      `Chuyến đi xuất phát lúc ${depTimeVN} có ${passengerCount} khách đã đặt vé. Vui lòng kiểm tra xe và sẵn sàng đón khách theo lộ trình.`,
      trip.id,
    );

    this.logger.log(
      `[RemindDriver] Đã gửi In-App Notification nhắc nhở tài xế (userId=${driverUserId}) cho chuyến #${trip.id}`,
    );

    return { tripId: trip.id, notified: true };
  }
}

