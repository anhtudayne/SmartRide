import { Injectable, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { BookingStatus, NotificationType, TripStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { formatTimeVN } from './freeze-trip.processor.js';

/**
 * Sprint 5 — Task 5.2: RemindPassengerProcessor (In-App Reminder T-30m)
 *
 * Chạy tại T_0 - 30 phút trước giờ xuất phát:
 * Gửi In-App Notification vào bảng `notifications` nhắc nhở từng hành khách CONFIRMED
 * chuẩn bị sẵn sàng tại điểm đón trong khoảng giờ đón cam kết [ETA - 10p, ETA + 10p].
 */
@Processor('remind-passenger')
@Injectable()
export class RemindPassengerProcessor extends WorkerHost {
  private readonly logger = new Logger(RemindPassengerProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {
    super();
  }

  async process(job: Job<{ tripId: number }>) {
    const tripId = Number(job.data?.tripId);
    this.logger.log(`[BullMQ:remind-passenger] Processing job #${job.id} for tripId=${tripId}`);
    return this.executeRemindPassenger(tripId);
  }

  async executeRemindPassenger(tripId: number): Promise<{ tripId: number; notifiedCount: number }> {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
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
      return { tripId, notifiedCount: 0 };
    }

    let notifiedCount = 0;

    for (const booking of trip.bookings) {
      const baseEta =
        booking.promisedPickupTime ||
        booking.estimatedPickupTime ||
        trip.departureTime;
      const winStart =
        booking.pickupWindowStart ||
        new Date(new Date(baseEta).getTime() - 10 * 60 * 1000);
      const winEnd =
        booking.pickupWindowEnd ||
        new Date(new Date(baseEta).getTime() + 10 * 60 * 1000);

      const winStartStr = formatTimeVN(winStart);
      const winEndStr = formatTimeVN(winEnd);
      const pickupAddr = booking.pickupAddress || trip.originAddress;

      await this.notificationsService.create(
        booking.passengerId,
        NotificationType.TRIP_FROZEN,
        'Sắp đến giờ đón!',
        `Tài xế sẽ đón bạn trong khoảng ${winStartStr} - ${winEndStr} tại ${pickupAddr}. Hãy chuẩn bị sẵn sàng!`,
        trip.id,
      );
      notifiedCount++;
    }

    this.logger.log(
      `[RemindPassenger] Đã tạo ${notifiedCount} In-App Notification nhắc nhở đón khách cho chuyến #${trip.id}`,
    );

    return { tripId: trip.id, notifiedCount };
  }
}

