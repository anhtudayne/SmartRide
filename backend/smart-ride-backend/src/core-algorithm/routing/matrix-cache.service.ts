import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { LatLng, Profile } from './interfaces/types.js';

@Injectable()
export class MatrixCacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MatrixCacheService.name);
  private readonly redis: Redis | null = null;
  private readonly memoryCache = new Map<string, { durationSec: number; distanceM: number; expiresAt: number }>();
  private readonly TTL_SECONDS = 600; // 10 phút

  constructor(private readonly config: ConfigService) {
    try {
      this.redis = new Redis({
        host: this.config.get<string>('REDIS_HOST', 'localhost'),
        port: this.config.get<number>('REDIS_PORT', 6379),
        password: this.config.get<string>('REDIS_PASSWORD') || undefined,
        lazyConnect: true,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
      });

      this.redis.on('error', (err) => {
        this.logger.debug(`Redis error in MatrixCacheService: ${err.message}`);
      });
    } catch {
      // Memory cache fallback
    }
  }

  onModuleInit() {
    if (this.redis) {
      this.redis.connect().catch(() => {});
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        // ignore
      }
    }
  }

  /**
   * Tính mã Geohash 6 ký tự (~1km độ phân giải)
   */
  encodeGeohash(lat: number, lng: number, precision = 6): string {
    const BITS = [16, 8, 4, 2, 1];
    const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';
    let isEven = true;
    let latMin = -90.0, latMax = 90.0;
    let lngMin = -180.0, lngMax = 180.0;
    let bit = 0;
    let ch = 0;
    let geohash = '';

    while (geohash.length < precision) {
      if (isEven) {
        const mid = (lngMin + lngMax) / 2;
        if (lng >= mid) {
          ch |= BITS[bit];
          lngMin = mid;
        } else {
          lngMax = mid;
        }
      } else {
        const mid = (latMin + latMax) / 2;
        if (lat >= mid) {
          ch |= BITS[bit];
          latMin = mid;
        } else {
          latMax = mid;
        }
      }

      isEven = !isEven;
      if (bit < 4) {
        bit++;
      } else {
        geohash += BASE32[ch];
        bit = 0;
        ch = 0;
      }
    }

    return geohash;
  }

  /**
   * Sinh khoá cache ma trận theo toạ độ 2 điểm, loại phương tiện và khung giờ
   */
  getCacheKey(
    from: LatLng,
    to: LatLng,
    profileOrDate?: Profile | Date,
    departureTime?: Date,
  ): string {
    const fromHash = this.encodeGeohash(from.lat, from.lng);
    const toHash = this.encodeGeohash(to.lat, to.lng);
    let profile: Profile = 'car';
    let date = departureTime;

    if (profileOrDate instanceof Date) {
      date = profileOrDate;
    } else if (typeof profileOrDate === 'string') {
      profile = profileOrDate;
    }

    const d = date || new Date();
    const hourBand = d.getHours(); // 0-23
    return `matrix:${profile}:${fromHash}:${toHash}:${hourBand}`;
  }

  /**
   * Lấy giá trị thời gian và khoảng cách từ cache (Redis / In-memory fallback)
   */
  async get(
    from: LatLng,
    to: LatLng,
    profileOrDate?: Profile | Date,
    departureTime?: Date,
  ): Promise<{ durationSec: number; distanceM: number } | null> {
    const key = this.getCacheKey(from, to, profileOrDate, departureTime);

    // 1. Kiểm tra Redis
    if (this.redis && this.redis.status === 'ready') {
      try {
        const raw = await this.redis.get(key);
        if (raw) {
          return JSON.parse(raw);
        }
      } catch {
        // fallback
      }
    }

    // 2. In-memory fallback
    const mem = this.memoryCache.get(key);
    if (mem && mem.expiresAt > Date.now()) {
      return { durationSec: mem.durationSec, distanceM: mem.distanceM };
    }

    return null;
  }

  /**
   * Lưu kết quả ma trận vào cache
   */
  async set(
    from: LatLng,
    to: LatLng,
    durationSec: number,
    distanceM: number,
    profileOrDate?: Profile | Date,
    departureTime?: Date,
  ): Promise<void> {
    const key = this.getCacheKey(from, to, profileOrDate, departureTime);

    this.memoryCache.set(key, {
      durationSec,
      distanceM,
      expiresAt: Date.now() + this.TTL_SECONDS * 1000,
    });

    if (this.redis && this.redis.status === 'ready') {
      try {
        await this.redis.set(
          key,
          JSON.stringify({ durationSec, distanceM }),
          'EX',
          this.TTL_SECONDS,
        );
      } catch {
        // ignore
      }
    }
  }

  /**
   * Batch get nhiều cặp toạ độ cùng lúc
   */
  async getMany(
    pairs: Array<{ from: LatLng; to: LatLng }>,
    profile: Profile = 'car',
    departureTime?: Date,
  ): Promise<Array<{ durationSec: number; distanceM: number } | null>> {
    if (pairs.length === 0) return [];

    const keys = pairs.map((p) => this.getCacheKey(p.from, p.to, profile, departureTime));

    // Thử dùng Redis mget nếu kết nối sẵn sàng
    if (this.redis && this.redis.status === 'ready') {
      try {
        const results = await this.redis.mget(...keys);
        return results.map((val, idx) => {
          if (val) {
            try {
              return JSON.parse(val);
            } catch {
              return null;
            }
          }
          // fallback memory
          const mem = this.memoryCache.get(keys[idx]);
          if (mem && mem.expiresAt > Date.now()) {
            return { durationSec: mem.durationSec, distanceM: mem.distanceM };
          }
          return null;
        });
      } catch {
        // fallback memory
      }
    }

    // Memory cache
    const now = Date.now();
    return keys.map((key) => {
      const mem = this.memoryCache.get(key);
      if (mem && mem.expiresAt > now) {
        return { durationSec: mem.durationSec, distanceM: mem.distanceM };
      }
      return null;
    });
  }

  /**
   * Batch set nhiều cặp toạ độ vào cache cùng lúc
   */
  async setMany(
    items: Array<{ from: LatLng; to: LatLng; durationSec: number; distanceM: number }>,
    profile: Profile = 'car',
    departureTime?: Date,
  ): Promise<void> {
    if (items.length === 0) return;

    const pipeline = this.redis && this.redis.status === 'ready' ? this.redis.pipeline() : null;
    const expiresAt = Date.now() + this.TTL_SECONDS * 1000;

    for (const item of items) {
      const key = this.getCacheKey(item.from, item.to, profile, departureTime);
      this.memoryCache.set(key, {
        durationSec: item.durationSec,
        distanceM: item.distanceM,
        expiresAt,
      });

      if (pipeline) {
        pipeline.set(
          key,
          JSON.stringify({ durationSec: item.durationSec, distanceM: item.distanceM }),
          'EX',
          this.TTL_SECONDS,
        );
      }
    }

    if (pipeline) {
      try {
        await pipeline.exec();
      } catch {
        // ignore redis error
      }
    }
  }
}

