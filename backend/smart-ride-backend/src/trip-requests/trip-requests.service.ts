import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { TripsService } from '../trips/trips.service.js';
import {
  SearchTripsDto,
  CreateTripRequestDto,
} from './dto/trip-request.dto.js';
import { RideRequestStatus } from '@prisma/client';

@Injectable()
export class TripRequestsService {
  constructor(
    private prisma: PrismaService,
    private tripsService: TripsService,
    private config: ConfigService,
  ) {}

  /**
   * UC-02: Tìm kiếm chuyến (trả kết quả matching, phân trang cursor-based)
   */
  async searchTrips(dto: SearchTripsDto) {
    return this.tripsService.searchTrips({
      originLat: dto.originLat,
      originLng: dto.originLng,
      destinationLat: dto.destinationLat,
      destinationLng: dto.destinationLng,
      date: dto.preferredDate,
      passengerCount: dto.passengerCount,
      priceMin: dto.priceRangeMin,
      priceMax: dto.priceRangeMax,
      sortBy: dto.sortBy,
      cursor: dto.cursor,
      limit: dto.limit || 20,
    });
  }

  /**
   * UC-06: Đăng yêu cầu chuyến đi (khi không tìm thấy kết quả phù hợp)
   */
  async createRequest(passengerId: number, dto: CreateTripRequestDto) {
    const expiryHours = this.config.get<number>(
      'RIDE_REQUEST_EXPIRY_HOURS',
      24,
    );
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + expiryHours);

    return this.prisma.rideRequest.create({
      data: {
        passengerId,
        requestType: dto.requestType,
        originAddress: dto.originAddress,
        originLat: dto.originLat,
        originLng: dto.originLng,
        destinationAddress: dto.destinationAddress,
        destinationLat: dto.destinationLat,
        destinationLng: dto.destinationLng,
        preferredDate: new Date(dto.preferredDate),
        timeWindowStart: dto.timeWindowStart
          ? new Date(`1970-01-01T${dto.timeWindowStart}`)
          : null,
        passengerCount: dto.passengerCount,
        priceRangeMin: dto.priceRangeMin,
        priceRangeMax: dto.priceRangeMax,
        status: RideRequestStatus.OPEN,
        expiresAt,
      },
    });
  }

  /**
   * Lấy danh sách yêu cầu của hành khách
   */
  async findByPassenger(passengerId: number) {
    return this.prisma.rideRequest.findMany({
      where: { passengerId },
      orderBy: { createdAt: 'desc' },
      include: { booking: true },
    });
  }

  /**
   * UC-12: Lấy danh sách incoming requests cho 1 chuyến (cho tài xế)
   */
  async findIncomingForTrip(tripId: number) {
    // Find all open ride requests that match this trip's route
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    // Find ride requests matching the trip's date and rough route
    return this.prisma.rideRequest.findMany({
      where: {
        status: RideRequestStatus.OPEN,
        preferredDate: trip.departureTime,
      },
      include: {
        passenger: {
          select: { fullname: true, avatarUrl: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
