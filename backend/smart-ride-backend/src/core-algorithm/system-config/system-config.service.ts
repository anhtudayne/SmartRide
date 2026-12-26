import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SYSTEM_CONFIG_SEEDS } from './system-config.seed.js';

@Injectable()
export class SystemConfigService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SystemConfigService.name);
  private readonly redis: Redis | null = null;
  private readonly memoryCache = new Map<string, { value: string; expiresAt: number }>();
  private readonly CACHE_TTL_SECONDS = 300; // 5 phút

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    try {
      this.redis = new Redis({
        host: this.configService.get<string>('REDIS_HOST', 'localhost'),
        port: this.configService.get<number>('REDIS_PORT', 6379),
        password: this.configService.get<string>('REDIS_PASSWORD') || undefined,
        lazyConnect: true,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
      });

      this.redis.on('error', (err) => {
        this.logger.warn(`Redis error in SystemConfigService, using local cache: ${err.message}`);
      });
    } catch (err: any) {
      this.logger.warn(`Redis initialization skipped: ${err?.message}`);
    }
  }

  onModuleInit() {
    if (this.redis) {
      this.redis.connect().catch((err) => {
        this.logger.warn(`Could not connect to Redis, falling back to in-memory cache: ${err.message}`);
      });
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        // ignore on destroy
      }
    }
  }

  /**
   * Lấy giá trị cấu hình theo key (có cache 5 phút)
   */
  async getConfig(key: string): Promise<string | null> {
    const cacheKey = `sys_config:${key}`;

    // 1. Kiểm tra Redis
    if (this.redis && this.redis.status === 'ready') {
      try {
        const cached = await this.redis.get(cacheKey);
        if (cached !== null) {
          return cached;
        }
      } catch (err: any) {
        this.logger.debug(`Redis get failed for ${key}: ${err.message}`);
      }
    }

    // 2. Kiểm tra in-memory cache
    const inMem = this.memoryCache.get(key);
    if (inMem && inMem.expiresAt > Date.now()) {
      return inMem.value;
    }

    // 3. Truy vấn DB
    try {
      const configRecord = await this.prisma.systemConfig.findUnique({
        where: { key },
      });

      if (configRecord) {
        await this.setCache(key, configRecord.value);
        return configRecord.value;
      }
    } catch (err: any) {
      this.logger.warn(`Failed to fetch system config from DB for key ${key}: ${err.message}`);
    }

    // 4. Fallback từ default seed nếu DB chưa có
    const defaultSeed = SYSTEM_CONFIG_SEEDS.find((s) => s.key === key);
    if (defaultSeed) {
      return defaultSeed.value;
    }

    return null;
  }

  /**
   * Lấy giá trị dạng số (tiện ích cho các công thức tối ưu)
   */
  async getNumber(key: string, defaultValue = 0): Promise<number> {
    const raw = await this.getConfig(key);
    if (raw === null || raw === undefined) {
      return defaultValue;
    }
    const parsed = Number(raw);
    return isNaN(parsed) ? defaultValue : parsed;
  }

  /**
   * Lấy giá trị dạng boolean
   */
  async getBoolean(key: string, defaultValue = false): Promise<boolean> {
    const raw = await this.getConfig(key);
    if (raw === null || raw === undefined) {
      return defaultValue;
    }
    return raw.toLowerCase() === 'true' || raw === '1';
  }

  /**
   * Lấy nhiều cấu hình cùng lúc
   */
  async getConfigs(keys: string[]): Promise<Record<string, string>> {
    const results: Record<string, string> = {};
    for (const key of keys) {
      const val = await this.getConfig(key);
      if (val !== null) {
        results[key] = val;
      }
    }
    return results;
  }

  /**
   * Lấy tất cả cấu hình hệ thống
   */
  async getAllConfigs(): Promise<Record<string, string>> {
    const records = await this.prisma.systemConfig.findMany();
    const map: Record<string, string> = {};
    for (const r of records) {
      map[r.key] = r.value;
    }
    return map;
  }

  /**
   * Cập nhật cấu hình và làm mới cache
   */
  async setConfig(key: string, value: string, label?: string): Promise<void> {
    await this.prisma.systemConfig.upsert({
      where: { key },
      create: { key, value, label },
      update: { value, label },
    });
    await this.setCache(key, value);
  }

  private async setCache(key: string, value: string): Promise<void> {
    this.memoryCache.set(key, {
      value,
      expiresAt: Date.now() + this.CACHE_TTL_SECONDS * 1000,
    });

    if (this.redis && this.redis.status === 'ready') {
      try {
        await this.redis.set(`sys_config:${key}`, value, 'EX', this.CACHE_TTL_SECONDS);
      } catch (err: any) {
        this.logger.debug(`Redis set failed for ${key}: ${err.message}`);
      }
    }
  }
}
