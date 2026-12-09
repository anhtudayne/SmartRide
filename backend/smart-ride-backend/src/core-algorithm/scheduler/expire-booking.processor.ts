import { Injectable, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { BookingEngineService } from '../booking-engine/booking-engine.service.js';

/**
 * BullMQ Worker cho hàng đợi `expire-booking`:
 * Tự động thu hồi ghế & tái tối ưu lộ trình nếu hành khách không hoàn tất thanh toán PayOS VietQR
 * trong thời hạn giữ chỗ tạm (mặc định BOOKING_HOLD_MINUTES = 10 phút).
 */
@Processor('expire-booking')
@Injectable()
export class ExpireBookingProcessor extends WorkerHost {
  private readonly logger = new Logger(ExpireBookingProcessor.name);

  constructor(private readonly bookingEngineService: BookingEngineService) {
    super();
  }

  async process(job: Job<{ bookingId: number }>) {
    const bookingId = Number(job.data?.bookingId);
    if (!Number.isFinite(bookingId) || bookingId <= 0) {
      return { expired: false, bookingId, reason: 'INVALID_BOOKING_ID' };
    }
    this.logger.log(
      `[BullMQ:expire-booking] Kiểm tra hết hạn giữ chỗ job #${job.id} cho bookingId=${bookingId}`,
    );
    return this.bookingEngineService.expireUnpaidBooking(bookingId);
  }
}
