import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

@Injectable()
export class MatchingService {
  private readonly logger = new Logger(MatchingService.name);

  constructor(@InjectQueue('matching') private matchingQueue: Queue) {}

  /**
   * UC-16: Trigger matching khi có ride request mới
   */
  async triggerForRideRequest(rideRequestId: number) {
    this.logger.log(
      `🔍 Queueing match job for ride request #${rideRequestId}`,
    );

    await this.matchingQueue.add('match-request', { rideRequestId }, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
    });
  }

  /**
   * UC-16: Trigger matching khi có trip mới
   */
  async triggerForNewTrip(tripId: number) {
    this.logger.log(`🔍 Queueing match job for new trip #${tripId}`);

    await this.matchingQueue.add('match-trip', { tripId }, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
    });
  }

  /**
   * Tính điểm phù hợp (scoring algorithm)
   * Trọng số: routeOverlap 40%, deviation 25%, timeMatch 20%, ratingFactor 15%
   */
  calculateMatchScore(params: {
    originDistance: number; // km giữa origin của request và trip
    destDistance: number; // km giữa destination
    timeDiffHours: number; // chênh lệch giờ khởi hành
    driverCompletionRate: number; // tỷ lệ hoàn thành (0-1)
    priceMatch: boolean; // giá nằm trong range mong muốn
  }): {
    score: number;
    breakdown: {
      routeOverlap: number;
      deviation: number;
      timeMatch: number;
      ratingFactor: number;
    };
  } {
    // Route overlap: max 40 points — giảm dần theo tổng khoảng cách origin+dest
    const totalRouteDistance = params.originDistance + params.destDistance;
    const routeOverlap = Math.max(0, 40 - totalRouteDistance * 2);

    // Deviation: max 25 points — penalty cho lệch tuyến
    const deviation = Math.max(0, 25 - totalRouteDistance);

    // Time match: max 20 points — giảm theo chênh lệch giờ
    const timeMatch = Math.max(0, 20 - params.timeDiffHours * 5);

    // Rating factor: max 15 points — dựa trên completion rate
    const ratingFactor = params.driverCompletionRate * 15;

    // Bonus cho giá phù hợp
    const priceBonus = params.priceMatch ? 5 : 0;

    const score = Math.min(
      100,
      Math.round(routeOverlap + deviation + timeMatch + ratingFactor + priceBonus),
    );

    return {
      score,
      breakdown: {
        routeOverlap: Math.round(routeOverlap),
        deviation: Math.round(deviation),
        timeMatch: Math.round(timeMatch),
        ratingFactor: Math.round(ratingFactor),
      },
    };
  }
}
