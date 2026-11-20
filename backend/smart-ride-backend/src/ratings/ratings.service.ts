import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateRatingDto } from './dto/create-rating.dto.js';
import { BookingStatus } from '@prisma/client';

@Injectable()
export class RatingsService {
  constructor(private prisma: PrismaService) {}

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
    if (booking.review) {
      const updatedReview = await this.prisma.review.update({
        where: { id: booking.review.id },
        data: {
          rating: dto.rating,
          comment: dto.comment,
        },
      });
      return updatedReview;
    }

    const review = await this.prisma.review.create({
      data: {
        bookingId: dto.bookingId,
        rating: dto.rating,
        comment: dto.comment,
      },
    });

    // Update driver statistics if passenger rated
    if (isPassenger) {
      const driverId = booking.trip.driverId;
      const stats = await this.prisma.driverStatistics.findUnique({
        where: { driverId },
      });

      if (stats) {
        await this.prisma.driverStatistics.update({
          where: { driverId },
          data: {
            totalReviews: { increment: 1 },
          },
        });
      }
    }

    return review;
  }
}
