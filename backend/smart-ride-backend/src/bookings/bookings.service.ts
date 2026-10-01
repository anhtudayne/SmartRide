import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CreateBookingDto,
  UpdatePickupPointDto,
  CancelBookingDto,
} from './dto/booking.dto.js';
import { BookingStatus, TripStatus } from '@prisma/client';

@Injectable()
export class BookingsService {
  constructor(private prisma: PrismaService) {}

  /**
   * UC-05: Đặt chỗ — giữ ghế tạm thời (PENDING), chờ thanh toán
   */
  async create(passengerId: number, dto: CreateBookingDto) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: dto.tripId },
      include: {
        bookings: {
          where: {
            status: {
              in: [BookingStatus.PENDING, BookingStatus.CONFIRMED],
            },
          },
        },
        driver: true,
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    if (
      trip.status !== TripStatus.PUBLISHED &&
      trip.status !== TripStatus.OPEN_FOR_BOOKING &&
      trip.status !== TripStatus.PARTIALLY_BOOKED
    ) {
      throw new BadRequestException(
        'Chuyến đi không mở nhận đặt chỗ',
      );
    }

    // Check available seats
    const bookedSeats = trip.bookings.reduce(
      (sum, b) => sum + b.passengerCount,
      0,
    );
    if (bookedSeats + dto.passengerCount > trip.availableSeats) {
      throw new BadRequestException(
        `Không đủ ghế trống. Còn ${trip.availableSeats - bookedSeats} ghế`,
      );
    }

    const totalPrice = Number(trip.pricePerSeat) * dto.passengerCount;

    // Determine booking status based on driver's acceptance strategy
    const status =
      trip.driver.acceptanceStrategy === 'AUTO_ACCEPT'
        ? BookingStatus.CONFIRMED
        : BookingStatus.PENDING;

    const booking = await this.prisma.booking.create({
      data: {
        tripId: dto.tripId,
        passengerId,
        rideRequestId: dto.rideRequestId,
        passengerCount: dto.passengerCount,
        pickupAddress: dto.pickupAddress,
        pickupLat: dto.pickupLat,
        pickupLng: dto.pickupLng,
        dropoffAddress: dto.dropoffAddress,
        dropoffLat: dto.dropoffLat,
        dropoffLng: dto.dropoffLng,
        totalPrice,
        status,
        bookedAt: status === BookingStatus.CONFIRMED ? new Date() : null,
      },
      include: {
        trip: {
          select: {
            originAddress: true,
            destinationAddress: true,
            departureTime: true,
            pricePerSeat: true,
          },
        },
      },
    });

    // Update trip status if needed
    const totalBooked = bookedSeats + dto.passengerCount;
    if (totalBooked >= trip.availableSeats) {
      await this.prisma.trip.update({
        where: { id: dto.tripId },
        data: { status: TripStatus.FULL },
      });
    } else if (totalBooked > 0) {
      await this.prisma.trip.update({
        where: { id: dto.tripId },
        data: { status: TripStatus.PARTIALLY_BOOKED },
      });
    }

    return booking;
  }

  /**
   * UC-03: Xác nhận điểm đón
   */
  async updatePickupPoint(
    bookingId: number,
    passengerId: number,
    dto: UpdatePickupPointDto,
  ) {
    const booking = await this.findOneWithOwnership(bookingId, passengerId);

    if (
      booking.status !== BookingStatus.PENDING &&
      booking.status !== BookingStatus.CONFIRMED
    ) {
      throw new BadRequestException(
        'Chỉ có thể cập nhật điểm đón khi booking đang chờ hoặc đã xác nhận',
      );
    }

    return this.prisma.booking.update({
      where: { id: bookingId },
      data: {
        pickupAddress: dto.pickupAddress,
        pickupLat: dto.pickupLat,
        pickupLng: dto.pickupLng,
      },
    });
  }

  /**
   * UC-09: Huỷ chuyến — áp policy hoàn tiền theo thời gian
   */
  async cancel(bookingId: number, passengerId: number, dto: CancelBookingDto) {
    const booking = await this.findOneWithOwnership(bookingId, passengerId);

    if (
      booking.status === BookingStatus.CANCELLED ||
      booking.status === BookingStatus.COMPLETED
    ) {
      throw new BadRequestException('Không thể huỷ booking đã hoàn thành hoặc đã huỷ');
    }

    // Calculate refund based on time before departure
    const trip = await this.prisma.trip.findUnique({
      where: { id: booking.tripId },
    });

    const refundResult = this.calculateRefund(
      Number(booking.totalPrice),
      trip!.departureTime,
      trip!.status,
    );

    // Update booking
    await this.prisma.booking.update({
      where: { id: bookingId },
      data: {
        status: BookingStatus.CANCELLED,
        cancelledAt: new Date(),
        cancellationReason: dto.cancellationReason,
      },
    });

    // Free up seats on the trip
    await this.prisma.trip.update({
      where: { id: booking.tripId },
      data: {
        status: TripStatus.PARTIALLY_BOOKED,
      },
    });

    return {
      message: 'Đã huỷ booking',
      refundPercent: refundResult.percent,
      refundAmount: refundResult.amount,
    };
  }

  /**
   * UC-13: Xác nhận đã đón khách
   */
  async confirmPickup(bookingId: number, driverId: number) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { trip: true },
    });

    if (!booking) {
      throw new NotFoundException('Booking không tồn tại');
    }

    if (booking.trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải tài xế của chuyến này');
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new BadRequestException('Booking phải ở trạng thái CONFIRMED');
    }

    return this.prisma.booking.update({
      where: { id: bookingId },
      data: { status: BookingStatus.PICKED_UP },
    });
  }

  /**
   * UC-09: Danh sách booking của hành khách
   */
  async findByPassenger(passengerId: number) {
    return this.prisma.booking.findMany({
      where: { passengerId },
      include: {
        trip: {
          select: {
            originAddress: true,
            destinationAddress: true,
            departureTime: true,
            status: true,
            driver: {
              include: {
                user: { select: { fullname: true, avatarUrl: true } },
              },
            },
          },
        },
        payment: true,
        review: true,
      },
      orderBy: { id: 'desc' },
    });
  }

  /**
   * UC-12: Accept/Reject request cho tài xế
   */
  async acceptBooking(bookingId: number, driverId: number) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { trip: true },
    });

    if (!booking) throw new NotFoundException('Booking không tồn tại');
    if (booking.trip.driverId !== driverId)
      throw new ForbiddenException('Không phải chuyến của bạn');
    if (booking.status !== BookingStatus.PENDING)
      throw new BadRequestException('Booking không ở trạng thái chờ duyệt');

    return this.prisma.booking.update({
      where: { id: bookingId },
      data: {
        status: BookingStatus.CONFIRMED,
        bookedAt: new Date(),
      },
    });
  }

  async rejectBooking(bookingId: number, driverId: number) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { trip: true },
    });

    if (!booking) throw new NotFoundException('Booking không tồn tại');
    if (booking.trip.driverId !== driverId)
      throw new ForbiddenException('Không phải chuyến của bạn');
    if (booking.status !== BookingStatus.PENDING)
      throw new BadRequestException('Booking không ở trạng thái chờ duyệt');

    return this.prisma.booking.update({
      where: { id: bookingId },
      data: {
        status: BookingStatus.CANCELLED,
        cancelledAt: new Date(),
        cancellationReason: 'Tài xế từ chối',
      },
    });
  }

  // ─── Private helpers ───────────────────────────────────────────────────

  private async findOneWithOwnership(bookingId: number, passengerId: number) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
    });

    if (!booking) {
      throw new NotFoundException('Booking không tồn tại');
    }

    if (booking.passengerId !== passengerId) {
      throw new ForbiddenException('Bạn không phải chủ booking');
    }

    return booking;
  }

  /**
   * Business rule: Hoàn tiền khi huỷ
   * >2h trước khởi hành = 100%
   * Trong vòng 2h = 50%
   * Sau khi tài xế bắt đầu = 0%
   */
  calculateRefund(
    totalPrice: number,
    departureTime: Date,
    tripStatus: TripStatus,
  ): { percent: number; amount: number } {
    // Sau khi tài xế đã bắt đầu chuyến
    if (tripStatus === TripStatus.IN_PROGRESS) {
      return { percent: 0, amount: 0 };
    }

    const now = new Date();
    const hoursBeforeDeparture =
      (departureTime.getTime() - now.getTime()) / (1000 * 60 * 60);

    if (hoursBeforeDeparture > 2) {
      return { percent: 100, amount: totalPrice };
    }

    if (hoursBeforeDeparture > 0) {
      return { percent: 50, amount: Math.round(totalPrice * 0.5) };
    }

    return { percent: 0, amount: 0 };
  }
}
