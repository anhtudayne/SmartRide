import { Injectable, Logger, Optional } from '@nestjs/common';
import { SystemConfigService } from '../system-config/system-config.service.js';

export type TripBadge =
  | 'BEST_MATCH'
  | 'EARLIEST'
  | 'CHEAPEST'
  | 'DOOR_TO_DOOR'
  | 'EN_ROUTE_PICKUP';

export interface MatchingCandidateInput {
  tripId: string;
  driverDetourSec: number; // Thời gian đi vòng thêm của tài xế
  passengerInVehicleSec: number; // Thời gian trên xe của khách
  passengerDirectSec: number; // Thời gian đi thẳng trực tiếp của khách
  price: number; // Giá vé (VNĐ)
  isDoorToDoorPickup: boolean; // Đón tận nơi
  isDoorToDoorDropoff: boolean; // Trả tận nơi
  isEnRoute: boolean; // Đón hoặc trả trên đoạn cao tốc EK
  driverRating: number; // Đánh giá tài xế (1.0 - 5.0)
  driverCompletedTrips: number; // Số chuyến hoàn thành
  estimatedPickupTime: Date; // Thời điểm đón dự kiến
  desiredDepartureTime: Date; // Giờ khách mong muốn đi
  estimatedArrivalTime: Date; // Thời điểm trả dự kiến
  occupiedSeatsAfter: number; // Số ghế đã có khách sau khi ghép
  vehicleCapacity: number; // Tổng số ghế xe
}

export interface CandidateWithScore {
  tripId: string;
  totalScore: number; // 0 - 100
  subScores: {
    s1DriverDetour: number;
    s2PassengerInVehicle: number;
    s3Price: number;
    s4Convenience: number;
    s5DriverRating: number;
    s6DepartureAlignment: number;
    s7SeatUtilization: number;
  };
  badges: TripBadge[];
  candidate: MatchingCandidateInput;
}

@Injectable()
export class MatchingScoreService {
  private readonly logger = new Logger(MatchingScoreService.name);

  // Trọng số mặc định của 7 tiêu chí (tổng = 1.0)
  private readonly DEFAULT_WEIGHTS = {
    w1: 0.2, // Detour tài xế
    w2: 0.2, // Thời gian trên xe của khách
    w3: 0.2, // Giá vé
    w4: 0.15, // Tiện lợi đón/trả
    w5: 0.1, // Uy tín tài xế
    w6: 0.1, // Khớp giờ xuất phát
    w7: 0.05, // Tỷ lệ lấp đầy ghế
  };

  constructor(
    @Optional()
    private readonly systemConfigService?: SystemConfigService,
  ) {}

  /**
   * Tính điểm khớp nối và gắn badge cho danh sách chuyến khả thi
   */
  public async scoreAndRankCandidates(
    candidates: MatchingCandidateInput[],
  ): Promise<CandidateWithScore[]> {
    if (candidates.length === 0) {
      return [];
    }

    const weights = await this.getWeights();

    // 1. Tìm min/max giá vé để chuẩn hóa S3
    let minPrice = Infinity;
    let maxPrice = -Infinity;
    let earliestArrival = Infinity;
    let minPriceTripId = '';
    let earliestTripId = '';

    for (const c of candidates) {
      if (c.price < minPrice) {
        minPrice = c.price;
        minPriceTripId = c.tripId;
      }
      if (c.price > maxPrice) {
        maxPrice = c.price;
      }

      const arrivalMs = c.estimatedArrivalTime.getTime();
      if (arrivalMs < earliestArrival) {
        earliestArrival = arrivalMs;
        earliestTripId = c.tripId;
      }
    }

    // 2. Tính 7 điểm thành phần cho từng ứng viên
    const scoredList: CandidateWithScore[] = candidates.map((c) => {
      // S1: Detour tài xế (max 45 phút detour chấp nhận được)
      const maxDriverDetourSec = 45 * 60;
      const s1 = Math.max(0, 1 - c.driverDetourSec / maxDriverDetourSec);

      // S2: Thời gian trên xe của khách so với đi thẳng (cho phép dôi ra tối đa 40 phút)
      const passengerDetourSec = Math.max(
        0,
        c.passengerInVehicleSec - c.passengerDirectSec,
      );
      const maxPassengerDetourSec = 40 * 60;
      const s2 = Math.max(0, 1 - passengerDetourSec / maxPassengerDetourSec);

      // S3: Giá vé (rẻ hơn -> điểm cao hơn)
      let s3 = 1.0;
      if (maxPrice > minPrice) {
        s3 = 1 - (c.price - minPrice) / (maxPrice - minPrice);
      }

      // S4: Tiện ích đón/trả
      let s4 = 0.7; // Mặc định điểm an toàn / đi bộ
      if (c.isDoorToDoorPickup && c.isDoorToDoorDropoff) {
        s4 = 1.0; // Đón tận nơi cả 2 đầu
      } else if (c.isDoorToDoorPickup || c.isDoorToDoorDropoff) {
        s4 = 0.85; // Một đầu tận nơi
      }

      // S5: Đánh giá và kinh nghiệm tài xế
      const ratingNormalized = Math.min(5, Math.max(1, c.driverRating)) / 5.0;
      const expNormalized = Math.min(1.0, c.driverCompletedTrips / 50);
      const s5 = ratingNormalized * 0.7 + expNormalized * 0.3;

      // S6: Khớp giờ xuất phát (cho phép lệch tối đa 60 phút)
      const timeDiffMin =
        Math.abs(
          c.estimatedPickupTime.getTime() - c.desiredDepartureTime.getTime(),
        ) /
        (60 * 1000);
      const s6 = Math.max(0, 1 - timeDiffMin / 60);

      // S7: Tỷ lệ lấp đầy ghế (khuyến khích xe có người đi cùng)
      const s7 = Math.min(1.0, c.occupiedSeatsAfter / Math.max(1, c.vehicleCapacity));

      // Tổng điểm có trọng số: thang điểm 0 - 100
      const totalScore =
        (s1 * weights.w1 +
          s2 * weights.w2 +
          s3 * weights.w3 +
          s4 * weights.w4 +
          s5 * weights.w5 +
          s6 * weights.w6 +
          s7 * weights.w7) *
        100;

      const badges: TripBadge[] = [];

      // Gắn badge tiện ích
      if (c.isDoorToDoorPickup && c.isDoorToDoorDropoff) {
        badges.push('DOOR_TO_DOOR');
      }
      if (c.isEnRoute) {
        badges.push('EN_ROUTE_PICKUP');
      }

      return {
        tripId: c.tripId,
        totalScore: Math.round(totalScore * 10) / 10,
        subScores: {
          s1DriverDetour: Math.round(s1 * 100) / 100,
          s2PassengerInVehicle: Math.round(s2 * 100) / 100,
          s3Price: Math.round(s3 * 100) / 100,
          s4Convenience: Math.round(s4 * 100) / 100,
          s5DriverRating: Math.round(s5 * 100) / 100,
          s6DepartureAlignment: Math.round(s6 * 100) / 100,
          s7SeatUtilization: Math.round(s7 * 100) / 100,
        },
        badges,
        candidate: c,
      };
    });

    // 3. Sắp xếp theo totalScore giảm dần
    scoredList.sort((a, b) => b.totalScore - a.totalScore);

    // 4. Gắn các badge nổi bật (BEST_MATCH, EARLIEST, CHEAPEST)
    if (scoredList.length > 0) {
      // Top 1 điểm số cao nhất là BEST_MATCH
      scoredList[0].badges.unshift('BEST_MATCH');

      for (const item of scoredList) {
        if (item.tripId === earliestTripId && !item.badges.includes('EARLIEST')) {
          item.badges.push('EARLIEST');
        }
        if (item.tripId === minPriceTripId && !item.badges.includes('CHEAPEST')) {
          item.badges.push('CHEAPEST');
        }
      }
    }

    return scoredList;
  }

  private async getWeights(): Promise<typeof this.DEFAULT_WEIGHTS> {
    if (!this.systemConfigService) {
      return this.DEFAULT_WEIGHTS;
    }

    try {
      const w1 =
        (await this.systemConfigService.getNumber('MATCHING_W1')) ??
        this.DEFAULT_WEIGHTS.w1;
      const w2 =
        (await this.systemConfigService.getNumber('MATCHING_W2')) ??
        this.DEFAULT_WEIGHTS.w2;
      const w3 =
        (await this.systemConfigService.getNumber('MATCHING_W3')) ??
        this.DEFAULT_WEIGHTS.w3;
      const w4 =
        (await this.systemConfigService.getNumber('MATCHING_W4')) ??
        this.DEFAULT_WEIGHTS.w4;
      const w5 =
        (await this.systemConfigService.getNumber('MATCHING_W5')) ??
        this.DEFAULT_WEIGHTS.w5;
      const w6 =
        (await this.systemConfigService.getNumber('MATCHING_W6')) ??
        this.DEFAULT_WEIGHTS.w6;
      const w7 =
        (await this.systemConfigService.getNumber('MATCHING_W7')) ??
        this.DEFAULT_WEIGHTS.w7;

      return { w1, w2, w3, w4, w5, w6, w7 };
    } catch {
      return this.DEFAULT_WEIGHTS;
    }
  }
}
