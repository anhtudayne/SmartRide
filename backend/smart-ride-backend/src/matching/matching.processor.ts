import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { MatchingService } from './matching.service.js';
import { TripStatus, RideRequestStatus } from '@prisma/client';

@Processor('matching')
export class MatchingProcessor extends WorkerHost {
  private readonly logger = new Logger(MatchingProcessor.name);

  constructor(
    private prisma: PrismaService,
    private matchingService: MatchingService,
  ) {
    super();
  }

  async process(job: Job) {
    this.logger.log(`Processing matching job: ${job.name} (${job.id})`);

    switch (job.name) {
      case 'match-request':
        return this.matchRideRequest(job.data.rideRequestId);
      case 'match-trip':
        return this.matchNewTrip(job.data.tripId);
      default:
        this.logger.warn(`Unknown job type: ${job.name}`);
    }
  }

  /**
   * Tìm các chuyến phù hợp cho 1 ride request
   */
  private async matchRideRequest(rideRequestId: number) {
    const request = await this.prisma.rideRequest.findUnique({
      where: { id: rideRequestId },
    });

    if (!request || request.status !== RideRequestStatus.OPEN) {
      this.logger.log(`Request #${rideRequestId} not eligible for matching`);
      return;
    }

    // Find open trips on the same date
    const dateStart = new Date(request.preferredDate);
    dateStart.setHours(0, 0, 0, 0);
    const dateEnd = new Date(request.preferredDate);
    dateEnd.setHours(23, 59, 59, 999);

    const trips = await this.prisma.trip.findMany({
      where: {
        status: {
          in: [
            TripStatus.PUBLISHED,
            TripStatus.OPEN_FOR_BOOKING,
            TripStatus.PARTIALLY_BOOKED,
          ],
        },
        departureTime: { gte: dateStart, lte: dateEnd },
        availableSeats: { gte: request.passengerCount },
      },
      include: {
        driver: {
          include: { statistics: true },
        },
      },
    });

    this.logger.log(
      `Found ${trips.length} potential trips for request #${rideRequestId}`,
    );

    for (const trip of trips) {
      const originDist = this.haversine(
        request.originLat,
        request.originLng,
        trip.originLat,
        trip.originLng,
      );
      const destDist = this.haversine(
        request.destinationLat,
        request.destinationLng,
        trip.destinationLat,
        trip.destinationLng,
      );
      const timeDiff = Math.abs(
        trip.departureTime.getTime() - dateStart.getTime(),
      ) / (1000 * 60 * 60);

      const pricePerSeat = Number(trip.pricePerSeat);
      const priceMatch =
        pricePerSeat >= Number(request.priceRangeMin) &&
        pricePerSeat <= Number(request.priceRangeMax);

      const { score, breakdown } =
        this.matchingService.calculateMatchScore({
          originDistance: originDist,
          destDistance: destDist,
          timeDiffHours: timeDiff,
          driverCompletionRate:
            trip.driver.statistics?.completionRate || 0,
          priceMatch,
        });

      if (score > 20) {
        this.logger.log(
          `Match: trip #${trip.id} ↔ request #${rideRequestId} — score: ${score}`,
        );
      }
    }

    // Update request status
    await this.prisma.rideRequest.update({
      where: { id: rideRequestId },
      data: { status: RideRequestStatus.MATCHING },
    });
  }

  /**
   * Tìm các ride request phù hợp cho 1 trip mới
   */
  private async matchNewTrip(tripId: number) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        driver: { include: { statistics: true } },
      },
    });

    if (!trip) return;

    const dateStart = new Date(trip.departureTime);
    dateStart.setHours(0, 0, 0, 0);
    const dateEnd = new Date(trip.departureTime);
    dateEnd.setHours(23, 59, 59, 999);

    const requests = await this.prisma.rideRequest.findMany({
      where: {
        status: RideRequestStatus.OPEN,
        preferredDate: { gte: dateStart, lte: dateEnd },
        passengerCount: { lte: trip.availableSeats },
      },
    });

    this.logger.log(
      `Found ${requests.length} potential requests for trip #${tripId}`,
    );

    for (const request of requests) {
      const originDist = this.haversine(
        request.originLat,
        request.originLng,
        trip.originLat,
        trip.originLng,
      );
      const destDist = this.haversine(
        request.destinationLat,
        request.destinationLng,
        trip.destinationLat,
        trip.destinationLng,
      );

      const pricePerSeat = Number(trip.pricePerSeat);
      const priceMatch =
        pricePerSeat >= Number(request.priceRangeMin) &&
        pricePerSeat <= Number(request.priceRangeMax);

      const { score } = this.matchingService.calculateMatchScore({
        originDistance: originDist,
        destDistance: destDist,
        timeDiffHours: 0,
        driverCompletionRate:
          trip.driver?.statistics?.completionRate || 0,
        priceMatch,
      });

      if (score > 20) {
        this.logger.log(
          `Match: trip #${tripId} ↔ request #${request.id} — score: ${score}`,
        );
      }
    }
  }

  private haversine(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
}
