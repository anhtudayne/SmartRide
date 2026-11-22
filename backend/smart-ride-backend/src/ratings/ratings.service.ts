import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CreateRatingDto } from './dto/create-rating.dto.js';
import { BookingStatus, NotificationType } from '@prisma/client';

@Injectable()
export class RatingsService {
  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
  ) {}

  /**
   * UC-08/UC-15: Đánh giá (chung cho cả hành khách và tài xế)
   */
  async create(userId: number, dto: CreateRatingDto) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: dto.bookingId },
      include: {
        trip: { include: { driver: true } },
        review: true,
      },
    });

    if (!booking) {
      throw new NotFoundException('Booking không tồn tại');
    }

    const isCompleted =
      booking.status === BookingStatus.COMPLETED ||
      booking.status === BookingStatus.DROPPED_OFF ||
      (booking.trip && ((booking.trip.status as string) === 'COMPLETED'));

    if (!isCompleted) {
      throw new BadRequestException(
        'Chỉ có thể đánh giá khi chuyến đã hoàn thành',
      );
    }

    // Check if user is either the passenger or the driver
    const isPassenger = booking.passengerId === userId;
    const isDriver = booking.trip.driver.userId === userId;

    if (!isPassenger && !isDriver) {
      throw new BadRequestException(
        'Bạn không liên quan đến booking này',
      );
    }

    // If already reviewed, update the review
    let review;
    if (booking.review) {
      review = await this.prisma.review.update({
        where: { id: booking.review.id },
        data: {
          rating: dto.rating,
          comment: dto.comment,
        },
      });
    } else {
      review = await this.prisma.review.create({
        data: {
          bookingId: dto.bookingId,
          rating: dto.rating,
          comment: dto.comment,
        },
      });
    }

    // Tự động tính toán lại số sao và số lượt đánh giá thực tế của tài xế
    if (isPassenger) {
      const driverId = booking.trip.driverId;

      const driverReviews = await this.prisma.review.findMany({
        where: {
          booking: {
            trip: {
              driverId,
            },
          },
        },
        select: { rating: true },
      });

      const actualReviewsCount = driverReviews.length;

      await this.prisma.driverStatistics.upsert({
        where: { driverId },
        update: {
          totalReviews: actualReviewsCount,
        },
        create: {
          driverId,
          totalReviews: actualReviewsCount,
        },
      });

      // Bắn thông báo đẩy In-app cho tài xế
      try {
        const passengerUser = await this.prisma.user.findUnique({
          where: { id: userId },
          select: { fullname: true },
        });
        const passengerName = passengerUser?.fullname || 'Hành khách';
        await this.notificationsService.create(
          booking.trip.driver.userId,
          NotificationType.SYSTEM,
          `⭐ Đánh giá mới từ ${passengerName}`,
          `Hành khách đã đánh giá bạn ${dto.rating}★: "${dto.comment || 'Chuyến đi an toàn, chu đáo'}"`,
          booking.tripId,
        );
      } catch {
        // Bỏ qua lỗi thông báo để không gián đoạn luồng đánh giá
      }
    }

    return review;
  }
}
