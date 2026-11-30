import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CreateBookingDto,
  UpdatePickupPointDto,
  CancelBookingDto,
} from './dto/booking.dto.js';
import { BookingStatus, TripStatus } from '@prisma/client';
import { BookingEngineService } from '../core-algorithm/booking-engine/booking-engine.service.js';
import { FreezeTripProcessor } from '../core-algorithm/scheduler/freeze-trip.processor.js';

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    private prisma: PrismaService,
    private bookingEngineService: BookingEngineService,
    @Optional()
    private freezeTripProcessor?: FreezeTripProcessor,
  ) {}

  /**
   * UC-05: Đặt chỗ — 100% AUTO_ACCEPT + Dynamic Re-optimization (Held-Karp 3 Pha)
   * Uỷ quyền cho BookingEngineService (Sprint 4)
   */
  async create(passengerId: number, dto: CreateBookingDto) {
    return this.bookingEngineService.createBooking(passengerId, {
      tripId: dto.tripId,
      passengerCount: dto.passengerCount,
      pickupLat: dto.pickupLat,
      pickupLng: dto.pickupLng,
      pickupAddress: dto.pickupAddress,
      dropoffLat: dto.dropoffLat,
      dropoffLng: dto.dropoffLng,
      dropoffAddress: dto.dropoffAddress,
      rideRequestId: dto.rideRequestId,
    });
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
   * UC-09: Huỷ chuyến — áp policy hoàn tiền theo thời gian + Dynamic Re-optimization cho khách còn lại
   */
  async cancel(bookingId: number, passengerId: number, dto: CancelBookingDto) {
    return this.bookingEngineService.cancelBooking(bookingId, passengerId, {
      cancellationReason: dto?.cancellationReason,
      bankName: dto?.bankName,
      bankAccount: dto?.bankAccount,
      accountHolder: dto?.accountHolder,
      bankBin: dto?.bankBin,
    });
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
   * Tự động đảm bảo chốt lịch (Freeze T-24h) nếu chuyến đã tiến vào khung <= 24h trước giờ đến đích cam kết
   * để vé của hành khách luôn hiển thị chính xác khung giờ đón cam kết.
   */
  async findByPassenger(passengerId: number) {
    const queryBookings = () =>
      this.prisma.booking.findMany({
        where: { passengerId },
        include: {
          trip: {
            include: {
              vehicle: true,
              routeStops: { orderBy: { stopOrder: 'asc' } },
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

    const bookings = await queryBookings();

    if (this.freezeTripProcessor && bookings.length > 0) {
      const nowMs = Date.now();
      const cutoffWindowMs = 24 * 60 * 60 * 1000;
      const dueTripIds = new Set<number>();

      for (const b of bookings) {
        const t = b.trip;
        if (!t || t.isFrozen) continue;
        if (
          b.status !== BookingStatus.CONFIRMED &&
          b.status !== BookingStatus.PENDING
        ) {
          continue;
        }
        if (
          t.status !== TripStatus.PUBLISHED &&
          t.status !== TripStatus.OPEN_FOR_BOOKING &&
          t.status !== TripStatus.PARTIALLY_BOOKED &&
          t.status !== TripStatus.FULL
        ) {
          continue;
        }
        if (t.targetArrivalTime) {
          const arrivalMs = new Date(t.targetArrivalTime).getTime();
          if (arrivalMs > nowMs && arrivalMs - nowMs <= cutoffWindowMs) {
            dueTripIds.add(t.id);
          }
        }
      }

      if (dueTripIds.size > 0) {
        let anyFrozen = false;
        for (const tripId of dueTripIds) {
          try {
            const res = await this.freezeTripProcessor.executeFreezeTrip(tripId);
            if (res?.isFrozen && !res.skipped) {
              anyFrozen = true;
            }
          } catch (err: any) {
            this.logger.warn(
              `[BookingsService] Lazy auto-freeze failed for trip #${tripId}: ${err?.message}`,
            );
          }
        }
        if (anyFrozen) {
          return queryBookings();
        }
      }
    }

    return bookings;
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
