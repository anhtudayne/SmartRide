import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Trip, TripStatus, Prisma, LuggagePolicy } from '@prisma/client';
import { SearchTripDto } from './dto/search-trip.dto.js';

/**
 * Thứ tự bao hàm của chính sách hành lý (từ nhỏ đến lớn):
 * Hành khách yêu cầu mức X sẽ tương thích với mọi chuyến cho phép mức >= X.
 */
const LUGGAGE_HIERARCHY: LuggagePolicy[] = [
  LuggagePolicy.NONE,
  LuggagePolicy.SMALL_ONLY,
  LuggagePolicy.MEDIUM_SUITCASE,
  LuggagePolicy.LARGE_LUGGAGE,
  LuggagePolicy.ANY,
];

@Injectable()
export class SqlFilterService {
  private readonly logger = new Logger(SqlFilterService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Tầng 1: Lọc SQL nhanh qua Prisma
   * Rút gọn từ hàng ngàn chuyến xuống còn ~50 chuyến tiềm năng (< 5ms)
   */
  async filter(dto: SearchTripDto): Promise<Trip[]> {
    const {
      date,
      seats,
      earliestDeparture,
      latestDeparture,
      maxPrice,
      luggagePolicy,
      passengerId,
    } = dto;

    const cleanDate = date.split('T')[0];
    // Múi giờ Việt Nam (UTC+7)
    const startOfDay = new Date(`${cleanDate}T00:00:00+07:00`);
    const endOfDay = new Date(`${cleanDate}T23:59:59.999+07:00`);
    const now = new Date();

    // H4: Thời gian khởi hành lớn hơn hiện tại, tôn trọng ngưỡng Freeze T_0 - 24h hoặc bookingCutoffMin
    const effectiveStartTime =
      startOfDay.getTime() > now.getTime() ? startOfDay : now;

    const where: Prisma.TripWhereInput = {
      // H1: Hỗ trợ cả chuyến có targetArrivalTime rơi vào ngày tìm kiếm (kể cả chuyến chạy xuyên đêm)
      // lẫn chuyến xuất phát trong ngày tìm kiếm
      AND: [
        {
          departureTime: {
            gte: now,
          },
        },
        {
          OR: [
            {
              targetArrivalTime: {
                gte: effectiveStartTime,
                lte: endOfDay,
              },
            },
            {
              departureTime: {
                gte: effectiveStartTime,
                lte: endOfDay,
              },
            },
          ],
        },
      ],
      // H2: Trạng thái chuyến
      status: {
        in: [TripStatus.OPEN_FOR_BOOKING, TripStatus.PARTIALLY_BOOKED],
      },
      // H3: Số ghế trống thô
      availableSeats: {
        gte: seats,
      },
      // H4: Chưa bị khoá Freeze
      isFrozen: false,
    };

    // Loại bỏ chuyến của chính tài xế nếu là cùng một người (so sánh đúng userId, KHÔNG so sánh Driver.id)
    if (passengerId) {
      where.driver = {
        userId: {
          not: passengerId,
        },
      };
    }

    // Lọc giá tối đa nếu có yêu cầu
    if (maxPrice) {
      where.pricePerSeat = {
        lte: maxPrice,
      };
    }

    // H5: Chính sách hành lý theo cấp độ bao hàm (khách chọn SMALL_ONLY vẫn khớp chuyến LARGE_LUGGAGE / ANY)
    if (luggagePolicy) {
      const idx = LUGGAGE_HIERARCHY.indexOf(luggagePolicy);
      const compatiblePolicies =
        idx >= 0 ? LUGGAGE_HIERARCHY.slice(idx) : [luggagePolicy];
      where.luggagePolicy = {
        in: compatiblePolicies,
      };
    }

    try {
      const trips = await this.prisma.trip.findMany({
        where,
        include: {
          driver: {
            include: {
              user: true,
              statistics: true,
            },
          },
          vehicle: true,
          routeDetail: true,
          routeStops: {
            orderBy: {
              stopOrder: 'asc',
            },
          },
          bookings: {
            where: {
              status: {
                in: ['CONFIRMED', 'PENDING'],
              },
            },
          },
        },
        orderBy: {
          departureTime: 'asc',
        },
        take: 100, // Giới hạn tầng 1 tối đa 100 chuyến
      });

      // Lọc các chuyến chưa qua ngưỡng Freeze (T_0 - 24h hoặc bookingCutoffMin)
      const validTrips = trips.filter((t) => {
        if (t.isFrozen) return false;
        if (t.targetArrivalTime) {
          const freezeThresholdMs = t.targetArrivalTime.getTime() - 24 * 60 * 60 * 1000;
          if (now.getTime() >= freezeThresholdMs) return false;
        } else if (t.bookingCutoffMin) {
          const cutoffMs = t.departureTime.getTime() - t.bookingCutoffMin * 60 * 1000;
          if (now.getTime() >= cutoffMs) return false;
        }
        return true;
      });

      // Lọc phụ trợ theo khung giờ HH:mm (theo giờ Việt Nam UTC+7) nếu có
      if (earliestDeparture || latestDeparture) {
        return validTrips.filter((t) => {
          const vnTime = new Date(t.departureTime.getTime() + 7 * 60 * 60 * 1000);
          const depHours = vnTime.getUTCHours();
          const depMinutes = vnTime.getUTCMinutes();
          const depTimeStr = `${depHours.toString().padStart(2, '0')}:${depMinutes
            .toString()
            .padStart(2, '0')}`;

          if (earliestDeparture && depTimeStr < earliestDeparture) return false;
          if (latestDeparture && depTimeStr > latestDeparture) return false;
          return true;
        });
      }

      return validTrips;
    } catch (err: any) {
      this.logger.error(`SqlFilterService error: ${err.message}`);
      return [];
    }
  }
}
