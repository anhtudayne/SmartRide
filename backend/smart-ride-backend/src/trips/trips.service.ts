import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { DriversService } from '../drivers/drivers.service.js';
import { CreateTripDto } from './dto/create-trip.dto.js';
import { UpdateTripDto } from './dto/update-trip.dto.js';
import { TripStatus, BookingStatus } from '@prisma/client';

@Injectable()
export class TripsService {
  constructor(
    private prisma: PrismaService,
    private driversService: DriversService,
  ) {}

  /**
   * UC-11: Đăng chuyến — tài xế phải đã được duyệt
   */
  async create(driverId: number, dto: CreateTripDto) {
    // Business rule: tài xế chưa APPROVED không được đăng chuyến
    await this.driversService.ensureApproved(driverId);

    // Validate vehicle belongs to driver (với fallback xe mặc định của tài xế)
    let vehicle = await this.prisma.vehicle.findFirst({
      where: { id: dto.vehicleId, driverId, isActive: true },
    });

    if (!vehicle) {
      vehicle = await this.prisma.vehicle.findFirst({
        where: { driverId, isActive: true },
        orderBy: { isDefault: 'desc' },
      });
      if (vehicle) {
        dto.vehicleId = vehicle.id;
      }
    }

    if (!vehicle) {
      throw new BadRequestException(
        'Phương tiện không tồn tại hoặc không thuộc về bạn',
      );
    }

    // Validate departure time is in the future
    if (new Date(dto.departureTime) <= new Date()) {
      throw new BadRequestException('Thời gian khởi hành phải ở tương lai');
    }

    return this.prisma.trip.create({
      data: {
        driverId,
        vehicleId: dto.vehicleId,
        originAddress: dto.originAddress,
        originLat: dto.originLat,
        originLng: dto.originLng,
        destinationAddress: dto.destinationAddress,
        destinationLat: dto.destinationLat,
        destinationLng: dto.destinationLng,
        departureTime: new Date(dto.departureTime),
        estimatedArrival: dto.estimatedArrival
          ? new Date(dto.estimatedArrival)
          : null,
        availableSeats: dto.availableSeats,
        pricePerSeat: dto.pricePerSeat,
        pickupRangeKm: dto.pickupRangeKm,
        driverNote: dto.driverNote,
        status: TripStatus.PUBLISHED,
      },
      include: {
        vehicle: true,
        driver: {
          include: {
            user: { select: { fullname: true, avatarUrl: true } },
            statistics: true,
          },
        },
      },
    });
  }

  /**
   * UC-11: Cập nhật chuyến — chỉ chủ chuyến, chỉ khi chưa bắt đầu
   */
  async update(tripId: number, driverId: number, dto: UpdateTripDto) {
    const trip = await this.findOneWithOwnership(tripId, driverId);

    if (
      trip.status === TripStatus.IN_PROGRESS ||
      trip.status === TripStatus.COMPLETED ||
      trip.status === TripStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Không thể cập nhật chuyến đã bắt đầu, hoàn thành, hoặc đã huỷ',
      );
    }

    return this.prisma.trip.update({
      where: { id: tripId },
      data: {
        departureTime: dto.departureTime
          ? new Date(dto.departureTime)
          : undefined,
        estimatedArrival: dto.estimatedArrival
          ? new Date(dto.estimatedArrival)
          : undefined,
        availableSeats: dto.availableSeats,
        pricePerSeat: dto.pricePerSeat,
        pickupRangeKm: dto.pickupRangeKm,
        driverNote: dto.driverNote,
        status: dto.status,
      },
      include: { vehicle: true, bookings: true },
    });
  }

  /**
   * UC-13: Bắt đầu chuyến
   */
  async startTrip(tripId: number, driverId: number) {
    const trip = await this.findOneWithOwnership(tripId, driverId);

    if (trip.status !== TripStatus.PUBLISHED &&
        trip.status !== TripStatus.OPEN_FOR_BOOKING &&
        trip.status !== TripStatus.PARTIALLY_BOOKED &&
        trip.status !== TripStatus.FULL) {
      throw new BadRequestException(
        `Không thể bắt đầu chuyến ở trạng thái ${trip.status}`,
      );
    }

    return this.prisma.trip.update({
      where: { id: tripId },
      data: { status: TripStatus.IN_PROGRESS },
      include: { bookings: true },
    });
  }

  /**
   * UC-13: Kết thúc chuyến
   */
  async completeTrip(tripId: number, driverId: number) {
    const trip = await this.findOneWithOwnership(tripId, driverId);

    if (trip.status !== TripStatus.IN_PROGRESS) {
      throw new BadRequestException('Chỉ có thể kết thúc chuyến đang chạy');
    }

    // Complete all confirmed bookings
    await this.prisma.booking.updateMany({
      where: {
        tripId,
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.PICKED_UP, BookingStatus.IN_TRANSIT] },
      },
      data: { status: BookingStatus.COMPLETED },
    });

    // Update driver statistics
    const completedBookings = await this.prisma.booking.count({
      where: { tripId, status: BookingStatus.COMPLETED },
    });

    const driver = await this.prisma.driver.findUnique({
      where: { id: driverId },
      include: { statistics: true },
    });

    if (driver?.statistics) {
      await this.prisma.driverStatistics.update({
        where: { driverId },
        data: {
          totalTrips: { increment: 1 },
          totalPassengers: { increment: completedBookings },
        },
      });
    }

    return this.prisma.trip.update({
      where: { id: tripId },
      data: { status: TripStatus.COMPLETED },
      include: { bookings: true },
    });
  }

  /**
   * Lấy danh sách chuyến của tài xế (bao gồm xe, lộ trình 3 pha routeStops & hành khách đã đặt)
   */
  async findByDriver(driverId: number) {
    return this.prisma.trip.findMany({
      where: { driverId },
      include: {
        vehicle: true,
        routeDetail: true,
        routeStops: {
          orderBy: { stopOrder: 'asc' },
          include: {
            booking: {
              include: {
                passenger: {
                  select: {
                    id: true,
                    fullname: true,
                    avatarUrl: true,
                    account: { select: { phone: true } },
                  },
                },
              },
            },
          },
        },
        bookings: {
          include: {
            passenger: {
              select: {
                id: true,
                fullname: true,
                avatarUrl: true,
                account: { select: { phone: true } },
              },
            },
          },
          orderBy: { id: 'desc' },
        },
      },
      orderBy: { departureTime: 'desc' },
    });
  }

  /**
   * Lấy chi tiết 1 chuyến cho Tài xế (màn hình Chi tiết chuyến đi: lộ trình 3 pha RouteStop, hành khách, thông tin chuyến)
   */
  async findOneForDriver(tripId: number, driverId: number) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        vehicle: true,
        routeDetail: true,
        routeStops: {
          orderBy: { stopOrder: 'asc' },
          include: {
            booking: {
              include: {
                passenger: {
                  select: {
                    id: true,
                    fullname: true,
                    avatarUrl: true,
                    account: { select: { phone: true } },
                  },
                },
              },
            },
          },
        },
        bookings: {
          include: {
            passenger: {
              select: {
                id: true,
                fullname: true,
                avatarUrl: true,
                account: { select: { phone: true } },
              },
            },
          },
          orderBy: { id: 'asc' },
        },
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    if (trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }

    return trip;
  }

  /**
   * Lấy các tuyến đường phổ biến từ dữ liệu thực tế trong PostgreSQL
   */
  async getPopularRoutes() {
    const activeTrips = await this.prisma.trip.findMany({
      where: {
        status: {
          in: [
            TripStatus.OPEN_FOR_BOOKING,
            TripStatus.PUBLISHED,
            TripStatus.PARTIALLY_BOOKED,
          ],
        },
      },
      include: {
        routeDetail: true,
      },
      orderBy: { departureTime: 'asc' },
      take: 20,
    });

    const routeMap = new Map<
      string,
      {
        id: string;
        origin: string;
        destination: string;
        priceFrom: number;
        tripCount: number;
        duration: string;
        imageHint: string;
      }
    >();

    for (const trip of activeTrips) {
      const originCity = trip.originAddress.split(',').slice(-1)[0].trim() || trip.originAddress;
      const destCity = trip.destinationAddress.split(',').slice(-1)[0].trim() || trip.destinationAddress;
      const key = `${originCity}->${destCity}`;
      const price = Number(trip.pricePerSeat) || 150000;
      const durationMin = trip.routeDetail?.totalDurationMin || 150;
      const hours = Math.max(1, Math.round(durationMin / 60));
      const existing = routeMap.get(key);

      if (existing) {
        existing.tripCount += 1;
        existing.priceFrom = Math.min(existing.priceFrom, price);
      } else {
        routeMap.set(key, {
          id: `route-${trip.id}`,
          origin: originCity,
          destination: destCity,
          priceFrom: price,
          tripCount: 1,
          duration: `~${hours}h`,
          imageHint: destCity.toLowerCase().includes('đà lạt')
            ? 'mountain'
            : destCity.toLowerCase().includes('vũng tàu') || destCity.toLowerCase().includes('đà nẵng')
            ? 'beach'
            : 'city',
        });
      }
    }

    return Array.from(routeMap.values());
  }

  /**
   * UC-04: Chi tiết chuyến cho hành khách
   */
  async findOneForPassenger(tripId: number) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        vehicle: true,
        driver: {
          include: {
            user: { select: { fullname: true, avatarUrl: true, gender: true } },
            statistics: {
              select: {
                totalTrips: true,
                completionRate: true,
                totalReviews: true,
              },
            },
          },
        },
        routeStops: { orderBy: { stopOrder: 'asc' } },
        routeDetail: true,
        bookings: {
          where: { status: BookingStatus.CONFIRMED },
          select: { passengerCount: true },
        },
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    const bookedSeats = trip.bookings.reduce(
      (sum, b) => sum + b.passengerCount,
      0,
    );

    return {
      ...trip,
      bookedSeats,
      remainingSeats: trip.availableSeats - bookedSeats,
    };
  }

  /**
   * UC-14: Dashboard hiệu suất chuyến
   */
  async getDashboard(tripId: number, driverId: number) {
    const trip = await this.findOneWithOwnership(tripId, driverId);

    const bookings = await this.prisma.booking.findMany({
      where: { tripId },
      include: { payment: true },
    });

    const totalPassengers = bookings
      .filter((b) => b.status !== BookingStatus.CANCELLED)
      .reduce((sum, b) => sum + b.passengerCount, 0);

    const totalRevenue = bookings
      .filter((b) => b.payment?.status === 'COMPLETED')
      .reduce((sum, b) => sum + Number(b.totalPrice), 0);

    const occupancy =
      trip.availableSeats > 0
        ? Math.round((totalPassengers / trip.availableSeats) * 100)
        : 0;

    return {
      tripId: trip.id,
      status: trip.status,
      totalSeats: trip.availableSeats,
      bookedSeats: totalPassengers,
      occupancyPercent: occupancy,
      totalRevenue,
      bookingsCount: bookings.length,
      confirmedCount: bookings.filter(
        (b) => b.status === BookingStatus.CONFIRMED,
      ).length,
      cancelledCount: bookings.filter(
        (b) => b.status === BookingStatus.CANCELLED,
      ).length,
    };
  }

  /**
   * Tìm kiếm chuyến theo tuyến đường và ngày (dùng cho TripRequests)
   */
  async searchTrips(params: {
    originLat: number;
    originLng: number;
    destinationLat: number;
    destinationLng: number;
    date: string;
    passengerCount: number;
    priceMin?: number;
    priceMax?: number;
    cursor?: number;
    limit?: number;
    sortBy?: 'price' | 'departure' | 'bestMatch';
  }) {
    const { limit = 20, cursor, sortBy = 'bestMatch' } = params;
    const dateStart = new Date(params.date);
    dateStart.setHours(0, 0, 0, 0);
    const dateEnd = new Date(params.date);
    dateEnd.setHours(23, 59, 59, 999);

    const where: Record<string, unknown> = {
      status: { in: [TripStatus.PUBLISHED, TripStatus.OPEN_FOR_BOOKING, TripStatus.PARTIALLY_BOOKED] },
      departureTime: { gte: dateStart, lte: dateEnd },
      availableSeats: { gte: params.passengerCount },
    };

    if (params.priceMin !== undefined || params.priceMax !== undefined) {
      where.pricePerSeat = {};
      if (params.priceMin !== undefined)
        (where.pricePerSeat as Record<string, number>).gte = params.priceMin;
      if (params.priceMax !== undefined)
        (where.pricePerSeat as Record<string, number>).lte = params.priceMax;
    }

    if (cursor) {
      where.id = { lt: cursor };
    }

    // Determine sort order
    let orderBy: Record<string, string>;
    switch (sortBy) {
      case 'price':
        orderBy = { pricePerSeat: 'asc' };
        break;
      case 'departure':
        orderBy = { departureTime: 'asc' };
        break;
      default:
        orderBy = { departureTime: 'asc' };
    }

    const trips = await this.prisma.trip.findMany({
      where: where as any,
      include: {
        vehicle: {
          select: {
            brand: true,
            model: true,
            vehicleType: true,
            seatCapacity: true,
          },
        },
        driver: {
          include: {
            user: {
              select: { fullname: true, avatarUrl: true },
            },
            statistics: {
              select: { totalTrips: true, completionRate: true },
            },
          },
        },
        bookings: {
          where: { status: BookingStatus.CONFIRMED },
          select: { passengerCount: true },
        },
      },
      orderBy,
      take: limit + 1,
    });

    const hasMore = trips.length > limit;
    const data = hasMore ? trips.slice(0, limit) : trips;
    const nextCursor = hasMore ? data[data.length - 1].id : null;

    // Calculate basic match scores using Haversine distance
    const results = data.map((trip) => {
      const bookedSeats = trip.bookings.reduce(
        (sum, b) => sum + b.passengerCount,
        0,
      );
      const originDistance = this.haversineDistance(
        params.originLat,
        params.originLng,
        trip.originLat,
        trip.originLng,
      );
      const destDistance = this.haversineDistance(
        params.destinationLat,
        params.destinationLng,
        trip.destinationLat,
        trip.destinationLng,
      );
      const matchScore = Math.max(
        0,
        100 - (originDistance + destDistance) * 2,
      );

      return {
        ...trip,
        bookedSeats,
        remainingSeats: trip.availableSeats - bookedSeats,
        matchScore: Math.round(matchScore),
      };
    });

    // Sort by matchScore if bestMatch
    if (sortBy === 'bestMatch') {
      results.sort((a, b) => b.matchScore - a.matchScore);
    }

    return {
      data: results,
      nextCursor,
      hasMore,
    };
  }

  // ─── Private helpers ───────────────────────────────────────────────────

  private async findOneWithOwnership(tripId: number, driverId: number) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: { bookings: true },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    if (trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }

    return trip;
  }

  /**
   * Haversine formula — distance in km between two lat/lng points
   */
  private haversineDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 6371;
    const dLat = this.deg2rad(lat2 - lat1);
    const dLon = this.deg2rad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.deg2rad(lat1)) *
        Math.cos(this.deg2rad(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private deg2rad(deg: number): number {
    return deg * (Math.PI / 180);
  }
}
