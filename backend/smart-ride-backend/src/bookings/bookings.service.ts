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
import { BookingStatus, TripStatus, NotificationType, StopType, StopPhase } from '@prisma/client';

@Injectable()
export class BookingsService {
  constructor(private prisma: PrismaService) {}

  /**
   * UC-05: Đặt chỗ — xác nhận ngay (Instant Booking / AUTO_ACCEPT) và lưu vào PostgreSQL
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
        driver: {
          include: { user: true },
        },
        vehicle: true,
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    // Kiểm tra hạn chót nhận đặt chỗ theo cấu hình bookingCutoffMin của chuyến
    const now = new Date();
    const cutoffMin = trip.bookingCutoffMin ?? 60;
    const cutoffTimeMs = cutoffMin * 60 * 1000;
    if (trip.isFrozen || trip.departureTime.getTime() - now.getTime() < cutoffTimeMs) {
      throw new BadRequestException(
        `Đã quá thời hạn đặt chỗ (hạn chót nhận khách là ${cutoffMin} phút trước khi khởi hành)`,
      );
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

    // Check available seats (availableSeats là số ghế còn trống thực tế của chuyến)
    if (dto.passengerCount > trip.availableSeats) {
      throw new BadRequestException(
        `Không đủ ghế trống. Còn ${trip.availableSeats} ghế`,
      );
    }

    const pricePerSeat = Number(trip.pricePerSeat) || 150000;
    const totalPrice = pricePerSeat * dto.passengerCount;

    // Instant Booking: Xác nhận ngay (AUTO_ACCEPT)
    const status = BookingStatus.CONFIRMED;
    const estPickup = new Date(trip.departureTime.getTime() + 15 * 60 * 1000);
    const estDropoff =
      trip.estimatedArrival ??
      new Date(trip.departureTime.getTime() + 150 * 60 * 1000);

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
        pricePerSeat,
        totalPrice,
        estimatedPickupTime: estPickup,
        estimatedDropoffTime: estDropoff,
        pickupWindowStart: new Date(estPickup.getTime() - 10 * 60 * 1000),
        pickupWindowEnd: new Date(estPickup.getTime() + 15 * 60 * 1000),
        status,
        bookedAt: new Date(),
      },
      include: {
        trip: {
          include: {
            vehicle: true,
            driver: {
              include: {
                user: { select: { fullname: true, avatarUrl: true } },
              },
            },
          },
        },
        passenger: {
          select: { fullname: true },
        },
      },
    });

    // Thêm điểm dừng đón & trả vào route_stops để lộ trình chuyến đi luôn đồng bộ
    const stopCount = await this.prisma.routeStop.count({
      where: { tripId: dto.tripId },
    });
    await this.prisma.routeStop.createMany({
      data: [
        {
          tripId: dto.tripId,
          bookingId: booking.id,
          stopType: StopType.PICKUP,
          stopOrder: stopCount + 1,
          latitude: dto.pickupLat,
          longitude: dto.pickupLng,
          address: dto.pickupAddress,
          phase: StopPhase.PICKUP_ZONE,
          passengerCount: dto.passengerCount,
          plannedArrival: estPickup,
          plannedDeparture: new Date(estPickup.getTime() + 2 * 60 * 1000),
        },
        {
          tripId: dto.tripId,
          bookingId: booking.id,
          stopType: StopType.DROPOFF,
          stopOrder: stopCount + 2,
          latitude: dto.dropoffLat,
          longitude: dto.dropoffLng,
          address: dto.dropoffAddress,
          phase: StopPhase.DROPOFF_ZONE,
          passengerCount: dto.passengerCount,
          plannedArrival: estDropoff,
        },
      ],
    });

    // Giảm số ghế còn trống và cập nhật trạng thái chuyến
    const remainingSeats = Math.max(0, trip.availableSeats - dto.passengerCount);
    await this.prisma.trip.update({
      where: { id: dto.tripId },
      data: {
        availableSeats: remainingSeats,
        status:
          remainingSeats === 0
            ? TripStatus.FULL
            : TripStatus.PARTIALLY_BOOKED,
      },
    });

    // Tạo thông báo thật trong PostgreSQL cho Hành khách và Tài xế
    await this.prisma.notification.createMany({
      data: [
        {
          userId: passengerId,
          notificationType: NotificationType.BOOKING_CONFIRMED,
          title: 'Đặt chỗ thành công!',
          body: `Tài xế ${trip.driver.user.fullname} (${trip.vehicle.brand} ${trip.vehicle.model} • ${trip.vehicle.licensePlate}) sẽ đón bạn tại ${dto.pickupAddress}.`,
          referenceId: booking.id,
        },
        {
          userId: trip.driver.userId,
          notificationType: NotificationType.BOOKING_CONFIRMED,
          title: 'Có hành khách mới đặt chỗ!',
          body: `${booking.passenger.fullname} vừa đặt ${dto.passengerCount} ghế từ ${dto.pickupAddress} đến ${dto.dropoffAddress}.`,
          referenceId: booking.id,
        },
      ],
    });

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

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    const refundResult = this.calculateRefund(
      Number(booking.totalPrice),
      trip.departureTime,
      trip.status,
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

    // Free up seats on the trip & remove route stops of cancelled booking
    await this.prisma.routeStop.deleteMany({
      where: { bookingId },
    });

    const newAvailableSeats = Math.min(
      trip.seatsOffered || trip.availableSeats + booking.passengerCount,
      trip.availableSeats + booking.passengerCount,
    );

    const remainingActiveBookings = await this.prisma.booking.count({
      where: {
        tripId: booking.tripId,
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.PENDING] },
      },
    });

    await this.prisma.trip.update({
      where: { id: booking.tripId },
      data: {
        availableSeats: newAvailableSeats,
        status:
          remainingActiveBookings > 0
            ? TripStatus.PARTIALLY_BOOKED
            : TripStatus.OPEN_FOR_BOOKING,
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
          include: {
            vehicle: true,
            driver: {
              include: {
                user: {
                  select: {
                    fullname: true,
                    avatarUrl: true,
                    account: { select: { phone: true } },
                  },
                },
                statistics: true,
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
   * @deprecated Đã bãi bỏ luồng DRIVER_APPROVAL theo quyết định nghiệp vụ GĐ1 (Instant Booking duy nhất)
   */
  async acceptBooking(_bookingId: number, _driverId: number) {
    throw new BadRequestException('Hệ thống áp dụng Instant Booking (AUTO_ACCEPT) độc quyền. Không còn tính năng duyệt thủ công.');
  }

  /**
   * @deprecated Đã bãi bỏ luồng DRIVER_APPROVAL theo quyết định nghiệp vụ GĐ1
   */
  async rejectBooking(_bookingId: number, _driverId: number) {
    throw new BadRequestException('Tính năng từ chối booking thủ công không còn được hỗ trợ.');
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
