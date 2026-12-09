import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SqlFilterService } from './sql-filter.service.js';
import { PostgisFilterService } from './postgis-filter.service.js';
import { MatrixFilterService } from './matrix-filter.service.js';
import { WhatifFilterService, WhatifPassedTrip } from './whatif-filter.service.js';
import { MatchingScoreService } from '../optimization/matching-score.service.js';
import {
  EnRouteMeetingPoint,
  EnRouteMeetingPointService,
} from '../geo/en-route-meeting-point.service.js';
import {
  SearchTripDto,
  TripSearchResponseDto,
  TripSearchItemDto,
} from './dto/search-trip.dto.js';

@Injectable()
export class TripSearchService {
  private readonly logger = new Logger(TripSearchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sqlFilter: SqlFilterService,
    private readonly postgisFilter: PostgisFilterService,
    private readonly matrixFilter: MatrixFilterService,
    private readonly whatifFilter: WhatifFilterService,
    private readonly matchingScoreService: MatchingScoreService,
    @Optional()
    private readonly enRouteMeetingPoint?: EnRouteMeetingPointService,
  ) {}

  /**
   * Bộ điều phối Phễu 4 tầng (Funnel Orchestrator)
   * Tầng 1 (SQL) -> Tầng 2 (PostGIS) -> Tầng 3 (Matrix) -> Tầng 4 (What-If) -> Chấm điểm & Gắn Badge
   */
  async searchTrips(dto: SearchTripDto): Promise<TripSearchResponseDto> {
    const startTime = Date.now();
    const page = dto.page || 1;
    const limit = dto.limit || 10;

    // 1. Tầng 1: Lọc SQL (~50 chuyến)
    const sqlTrips = await this.sqlFilter.filter(dto);
    this.logger.log(`Tầng 1 (SQL) lọc ra: ${sqlTrips.length} chuyến`);
    if (sqlTrips.length === 0) {
      return this.handleEmptyResults(dto, page, limit);
    }

    // 2. Tầng 2: Lọc PostGIS (~15 chuyến)
    const postgisTrips = await this.postgisFilter.filter(sqlTrips, dto);
    this.logger.log(`Tầng 2 (PostGIS) lọc ra: ${postgisTrips.length} chuyến`);
    if (postgisTrips.length === 0) {
      return this.handleEmptyResults(dto, page, limit);
    }

    // 3. Tầng 3: Lọc Detour & Isochrone VietMap Matrix v4 (~8 chuyến)
    const matrixTrips = await this.matrixFilter.filter(postgisTrips, dto);
    this.logger.log(`Tầng 3 (Matrix) lọc ra: ${matrixTrips.length} chuyến`);
    if (matrixTrips.length === 0) {
      return this.handleEmptyResults(dto, page, limit);
    }

    // 4. Tầng 4: Ghép thử What-If & Kiểm tra 6 ràng buộc cứng C1 - C6 (~3-5 chuyến)
    const whatifTrips = await this.whatifFilter.filter(matrixTrips, dto);
    this.logger.log(`Tầng 4 (What-if) lọc ra: ${whatifTrips.length} chuyến`);
    if (whatifTrips.length === 0) {
      return this.handleEmptyResults(dto, page, limit);
    }

    // 5. Chấm điểm 7 tiêu chí & Gắn badge thông minh
    const candidateInputs = whatifTrips.map((t) => t.candidateInput);
    const rankedCandidates = await this.matchingScoreService.scoreAndRankCandidates(
      candidateInputs,
    );

    // Map kết hợp với thông tin hiển thị DTO
    const tripMap = new Map<string, WhatifPassedTrip>();
    for (const t of whatifTrips) {
      tripMap.set(String(t.matrixTrip.trip.id), t);
    }

    // Phân trang trước rồi mới phân giải Trạm Xăng dọc tuyến cho đúng các chuyến trả về (tiết kiệm quota VietMap API)
    const total = rankedCandidates.length;
    const startIndex = (page - 1) * limit;
    const pagedRanked = rankedCandidates.slice(startIndex, startIndex + limit);

    const paginatedItems: TripSearchItemDto[] = await Promise.all(
      pagedRanked.map(async (ranked) => {
        const whatifData = tripMap.get(ranked.tripId)!;
        const matrixTrip = whatifData.matrixTrip;
        const trip = matrixTrip.trip;
        const driverUser = trip.driver?.user;
        const vehicle = trip.vehicle;

        const pricePerSeat = Number(trip.pricePerSeat) || 100000;
        const totalPrice = pricePerSeat * dto.seats;

        const targetArrival =
          (trip as any).targetArrivalTime ||
          (trip as any).estimatedArrival ||
          whatifData.etaDropoff;
        const targetArrivalTimeStr =
          targetArrival instanceof Date
            ? targetArrival.toISOString()
            : new Date(targetArrival).toISOString();

        const isEnRoutePickup = !matrixTrip.isDoorToDoorPickup;
        const isEnRouteDropoff = !matrixTrip.isDoorToDoorDropoff;

        let pickupMeetingPoint: EnRouteMeetingPoint | undefined;
        let dropoffMeetingPoint: EnRouteMeetingPoint | undefined;

        if (this.enRouteMeetingPoint && (isEnRoutePickup || isEnRouteDropoff)) {
          const resolvedPair = await this.enRouteMeetingPoint
            .resolveMeetingPointPair({
              pickupInput:
                isEnRoutePickup && matrixTrip.closestPickupOnRoute
                  ? {
                      tripId: trip.id,
                      passengerPoint: { lat: dto.pickup.lat, lng: dto.pickup.lng },
                      closestOnRoute: matrixTrip.closestPickupOnRoute,
                      routeFraction: matrixTrip.pickupFraction,
                      fallbackWalkDistanceMeters: matrixTrip.pickupWalkDistanceMeters,
                      role: 'PICKUP',
                    }
                  : undefined,
              dropoffInput:
                isEnRouteDropoff && matrixTrip.closestDropoffOnRoute
                  ? {
                      tripId: trip.id,
                      passengerPoint: { lat: dto.dropoff.lat, lng: dto.dropoff.lng },
                      closestOnRoute: matrixTrip.closestDropoffOnRoute,
                      routeFraction: matrixTrip.dropoffFraction,
                      fallbackWalkDistanceMeters: matrixTrip.dropoffWalkDistanceMeters,
                      role: 'DROPOFF',
                    }
                  : undefined,
              fallbackPickupFraction: matrixTrip.pickupFraction,
              fallbackDropoffFraction: matrixTrip.dropoffFraction,
            })
            .catch(() => ({ pickup: undefined, dropoff: undefined }));

          pickupMeetingPoint = resolvedPair.pickup;
          dropoffMeetingPoint = resolvedPair.dropoff;
        }

        const pickupWalkM =
          pickupMeetingPoint?.walkDistanceMeters ??
          (isEnRoutePickup ? matrixTrip.pickupWalkDistanceMeters : undefined);
        const dropoffWalkM =
          dropoffMeetingPoint?.walkDistanceMeters ??
          (isEnRouteDropoff ? matrixTrip.dropoffWalkDistanceMeters : undefined);

        return {
          tripId: trip.id,
          targetArrivalTime: targetArrivalTimeStr,
          finalDestinationAddress: trip.destinationAddress || undefined,
          driver: {
            id: trip.driverId,
            name: driverUser?.fullname || (driverUser as any)?.fullName || 'Tài xế SmartRide',
            avatarUrl: driverUser?.avatarUrl || null,
            rating:
              (trip.driver as any)?.statistics?.totalReviews > 0
                ? (trip.driver as any)?.statistics?.rating || 4.5
                : 5.0,
            totalTrips: (trip.driver as any)?.statistics?.totalTrips ?? 0,
            verified: !!(driverUser?.isVerified ?? (trip.driver as any)?.verifiedAt),
          },
          vehicle: {
            id: vehicle?.id || 0,
            model: vehicle ? `${vehicle.brand} ${vehicle.model}` : 'Toyota Vios',
            licensePlate: vehicle?.licensePlate || '92A-123.45',
            seatsTotal: vehicle?.seatCapacity || (vehicle as any)?.seatCount || 4,
            availableSeats: trip.availableSeats,
          },
          pickup: {
            address: dto.pickup.address || 'Điểm đón',
            lat: dto.pickup.lat,
            lng: dto.pickup.lng,
            eta: whatifData.etaPickup.toISOString(),
            etaRange: [
              whatifData.etaPickupRange[0].toISOString(),
              whatifData.etaPickupRange[1].toISOString(),
            ],
            mode: matrixTrip.isDoorToDoorPickup ? 'DOOR_TO_DOOR' : 'EN_ROUTE',
            walkDistanceMeters: pickupWalkM,
            meetingPoint: pickupMeetingPoint
              ? {
                  name: pickupMeetingPoint.name,
                  address: pickupMeetingPoint.address,
                  lat: pickupMeetingPoint.lat,
                  lng: pickupMeetingPoint.lng,
                  type: pickupMeetingPoint.meetingPointType,
                  walkDistanceMeters: pickupMeetingPoint.walkDistanceMeters,
                }
              : undefined,
          },
          dropoff: {
            address: dto.dropoff.address || 'Điểm đến',
            lat: dto.dropoff.lat,
            lng: dto.dropoff.lng,
            eta: whatifData.etaDropoff.toISOString(),
            mode: matrixTrip.isDoorToDoorDropoff ? 'DOOR_TO_DOOR' : 'EN_ROUTE',
            walkDistanceMeters: dropoffWalkM,
            meetingPoint: dropoffMeetingPoint
              ? {
                  name: dropoffMeetingPoint.name,
                  address: dropoffMeetingPoint.address,
                  lat: dropoffMeetingPoint.lat,
                  lng: dropoffMeetingPoint.lng,
                  type: dropoffMeetingPoint.meetingPointType,
                  walkDistanceMeters: dropoffMeetingPoint.walkDistanceMeters,
                }
              : undefined,
          },
          inVehicleMin: whatifData.inVehicleMin,
          pricePerSeat,
          totalPrice,
          matchScore: ranked.totalScore,
          badges: ranked.badges,
          acceptanceMode: 'AUTO_ACCEPT',
          etaQuality: trip.isFrozen ? 'COMMITTED' : 'ESTIMATED',
          luggagePolicy: trip.luggagePolicy,
          driverNote: trip.driverNote || null,
          images: Array.isArray((trip as any).images) ? (trip as any).images : [],
        };
      }),
    );

    const elapsedMs = Date.now() - startTime;
    this.logger.log(`Hoàn thành tìm chuyến trong ${elapsedMs}ms, trả về ${paginatedItems.length}/${total} chuyến`);

    return {
      success: true,
      total,
      page,
      limit,
      data: paginatedItems,
    };
  }

  /**
   * Xử lý gợi ý ngày lân cận khi không tìm thấy chuyến phù hợp
   */
  private async handleEmptyResults(
    dto: SearchTripDto,
    page: number,
    limit: number,
  ): Promise<TripSearchResponseDto> {
    const cleanDate = dto.date.split('T')[0];
    const baseDate = new Date(`${cleanDate}T00:00:00.000Z`);
    const searchFrom = new Date(baseDate.getTime() - 3 * 24 * 60 * 60 * 1000);
    const searchTo = new Date(baseDate.getTime() + 7 * 24 * 60 * 60 * 1000);

    const now = new Date();
    const nearbyTrips = await this.prisma.trip.findMany({
      where: {
        departureTime: {
          gte: searchFrom.getTime() > now.getTime() ? searchFrom : now,
          lte: searchTo,
        },
        status: {
          in: ['OPEN_FOR_BOOKING', 'PARTIALLY_BOOKED'],
        },
        availableSeats: {
          gte: dto.seats,
        },
        isFrozen: false,
      },
      select: {
        departureTime: true,
        targetArrivalTime: true,
        bookingCutoffMin: true,
      },
      take: 50,
    });

    const dateCounts = new Map<string, number>();
    for (const t of nearbyTrips) {
      // Chỉ gợi ý các ngày có chuyến thực sự còn trong thời hạn nhận khách (> 24h trước giờ đến)
      if (t.targetArrivalTime) {
        if (now.getTime() >= t.targetArrivalTime.getTime() - 24 * 60 * 60 * 1000) {
          continue;
        }
      } else if (t.bookingCutoffMin) {
        if (now.getTime() >= t.departureTime.getTime() - t.bookingCutoffMin * 60 * 1000) {
          continue;
        }
      }
      // Chuẩn hoá ngày theo múi giờ Việt Nam (UTC+7)
      const vnDate = new Date(t.departureTime.getTime() + 7 * 60 * 60 * 1000);
      const dStr = vnDate.toISOString().split('T')[0];
      if (dStr !== cleanDate) {
        dateCounts.set(dStr, (dateCounts.get(dStr) || 0) + 1);
      }
    }

    const alternativeDates = Array.from(dateCounts.entries()).map(
      ([date, tripCount]) => ({ date, tripCount }),
    );

    return {
      success: true,
      total: 0,
      page,
      limit,
      data: [],
      suggestions: {
        alternativeDates,
        message:
          'Không tìm thấy chuyến phù hợp trong ngày đã chọn. Bạn có thể chọn xem các ngày lân cận.',
      },
    };
  }
}
