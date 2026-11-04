import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { Redis } from 'ioredis';

@Injectable()
export class TrackingService {
  private readonly logger = new Logger(TrackingService.name);
  private readonly redis: Redis;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {
    this.redis = new Redis({
      host: config.get<string>('REDIS_HOST', 'localhost'),
      port: config.get<number>('REDIS_PORT', 6379),
      password: config.get<string>('REDIS_PASSWORD') || undefined,
    });
    this.redis.on('error', (err) => {
      this.logger.warn(`Redis connection issue in TrackingService: ${err.message}`);
    });
  }

  /**
   * Cập nhật vị trí tài xế trong Redis GEO + lưu lịch sử vào DB
   */
  async updateDriverLocation(
    tripId: number,
    lat: number,
    lng: number,
    speed?: number,
    heading?: number,
  ) {
    // Lưu vào Redis GEO cho truy vấn realtime
    await this.redis.geoadd(
      'driver_locations',
      lng,
      lat,
      `trip:${tripId}`,
    );

    // Lưu vào Redis hash cho latest location
    await this.redis.hset(`trip:${tripId}:location`, {
      lat: lat.toString(),
      lng: lng.toString(),
      speed: (speed || 0).toString(),
      heading: (heading || 0).toString(),
      updatedAt: new Date().toISOString(),
    });

    // Persist vào DB
    await this.prisma.locationHistory.create({
      data: {
        tripId,
        latitude: lat,
        longitude: lng,
        speed,
        heading,
        recordedAt: new Date(),
      },
    });
  }

  /**
   * Lấy vị trí hiện tại của 1 chuyến
   */
  async getLatestLocation(tripId: number) {
    const data = await this.redis.hgetall(`trip:${tripId}:location`);
    if (!data.lat) return null;

    return {
      lat: parseFloat(data.lat),
      lng: parseFloat(data.lng),
      speed: parseFloat(data.speed || '0'),
      heading: parseFloat(data.heading || '0'),
      updatedAt: data.updatedAt,
    };
  }

  /**
   * Lấy lịch sử vị trí chuyến
   */
  async getLocationHistory(tripId: number) {
    return this.prisma.locationHistory.findMany({
      where: { tripId },
      orderBy: { recordedAt: 'asc' },
    });
  }
}
