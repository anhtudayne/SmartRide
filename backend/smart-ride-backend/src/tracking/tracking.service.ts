import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { LocationLoggerService } from './location-logger.service.js';
import { Redis } from 'ioredis';

export interface CachedDriverLocation {
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  updatedAt: string;
}

@Injectable()
export class TrackingService {
  private readonly logger = new Logger(TrackingService.name);
  private readonly redis: Redis | null = null;
  private readonly memoryLocations = new Map<number, CachedDriverLocation>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    private readonly config?: ConfigService,
    @Optional()
    private readonly locationLoggerService?: LocationLoggerService,
  ) {
    try {
      this.redis = new Redis({
        host: this.config?.get<string>('REDIS_HOST', 'localhost') ?? 'localhost',
        port: this.config?.get<number>('REDIS_PORT', 6379) ?? 6379,
        password: this.config?.get<string>('REDIS_PASSWORD') || undefined,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
      });
      this.redis.on('error', (err) => {
        this.logger.warn(
          `Redis connection issue in TrackingService (using in-memory fallback): ${err.message}`,
        );
      });
    } catch (err: any) {
      this.logger.warn(
        `Could not initialize Redis in TrackingService: ${err?.message}`,
      );
    }
  }

  /**
   * Cập nhật vị trí tài xế trong bộ nhớ + Redis GEO/Hash + đẩy vào LocationLoggerService (batch buffer)
   * Nếu `options.isSimulated === true`, vẫn cập nhật RAM/Redis phục vụ Simulator nhưng không ghi bẩn bảng `location_histories`
   */
  async updateDriverLocation(
    tripId: number,
    lat: number,
    lng: number,
    speed?: number,
    heading?: number,
    options?: { isSimulated?: boolean },
  ): Promise<CachedDriverLocation> {
    const nowIso = new Date().toISOString();
    const locationData: CachedDriverLocation = {
      lat: Number(lat),
      lng: Number(lng),
      speed: Number(speed || 0),
      heading: Number(heading || 0),
      updatedAt: nowIso,
    };

    // 1. Lưu ngay vào bộ đệm in-memory để đọc tức thì 0ms
    this.memoryLocations.set(tripId, locationData);

    // 2. Lưu vào Redis GEO & Hash (không chặn nếu Redis offline)
    if (this.redis) {
      try {
        await Promise.all([
          this.redis.geoadd('driver_locations', lng, lat, `trip:${tripId}`),
          this.redis.hset(`trip:${tripId}:location`, {
            lat: lat.toString(),
            lng: lng.toString(),
            speed: (speed || 0).toString(),
            heading: (heading || 0).toString(),
            updatedAt: nowIso,
          }),
        ]);
      } catch {
        // Fallback sang in-memory đã lưu ở bước 1
      }
    }

    // 3. Chỉ ghi lịch sử GPS thực tế vào DB (bỏ qua nếu đang chạy Test Simulator)
    if (options?.isSimulated) {
      return locationData;
    }

    // Ghi lịch sử GPS theo lô qua LocationLoggerService (giảm 85-90% I/O DB)
    if (this.locationLoggerService) {
      await this.locationLoggerService.recordPoint({
        tripId,
        lat,
        lng,
        speed,
        heading,
        recordedAt: new Date(nowIso),
      });
    } else {
      try {
        await this.prisma.locationHistory.create({
          data: {
            tripId,
            latitude: lat,
            longitude: lng,
            speed: speed ?? null,
            heading: heading ?? null,
            recordedAt: new Date(nowIso),
          },
        });
      } catch (err: any) {
        this.logger.warn(
          `Fallback locationHistory create failed for trip ${tripId}: ${err?.message}`,
        );
      }
    }

    return locationData;
  }

  /**
   * Lấy vị trí hiện tại của 1 chuyến (từ Redis hoặc In-Memory cache)
   */
  async getLatestLocation(tripId: number): Promise<CachedDriverLocation | null> {
    if (this.redis) {
      try {
        const data = await this.redis.hgetall(`trip:${tripId}:location`);
        if (data && data.lat && data.lng) {
          return {
            lat: parseFloat(data.lat),
            lng: parseFloat(data.lng),
            speed: parseFloat(data.speed || '0'),
            heading: parseFloat(data.heading || '0'),
            updatedAt: data.updatedAt || new Date().toISOString(),
          };
        }
      } catch {
        // Fallback sang memoryLocations
      }
    }

    return this.memoryLocations.get(tripId) ?? null;
  }

  /**
   * Đánh dấu chuyến bắt đầu tracking trên Redis
   */
  async markTripStarted(tripId: number, originLat?: number, originLng?: number) {
    const nowIso = new Date().toISOString();
    if (originLat !== undefined && originLng !== undefined) {
      this.memoryLocations.set(tripId, {
        lat: originLat,
        lng: originLng,
        speed: 0,
        heading: 0,
        updatedAt: nowIso,
      });
    }

    if (this.redis) {
      try {
        await this.redis.hset(`trip:${tripId}:tracking_meta`, {
          active: 'true',
          startedAt: nowIso,
        });
      } catch {
        // Ignore Redis offline error
      }
    }
  }

  /**
   * Dọn dẹp cache tracking của chuyến khi hoàn tất chuyến đi
   */
  async clearTripTracking(tripId: number) {
    this.memoryLocations.delete(tripId);
    if (this.locationLoggerService) {
      await this.locationLoggerService.flush(tripId);
    }
    if (this.redis) {
      try {
        await this.redis.del(
          `trip:${tripId}:location`,
          `trip:${tripId}:tracking_meta`,
        );
        await this.redis.zrem('driver_locations', `trip:${tripId}`);
      } catch {
        // Ignore Redis offline error
      }
    }
  }

  /**
   * Lấy lịch sử vị trí chuyến (tự động flush buffer trước khi truy vấn)
   */
  async getLocationHistory(tripId: number) {
    if (this.locationLoggerService) {
      return this.locationLoggerService.getLocationHistory(tripId);
    }
    return this.prisma.locationHistory.findMany({
      where: { tripId },
      orderBy: { recordedAt: 'asc' },
    });
  }
}
