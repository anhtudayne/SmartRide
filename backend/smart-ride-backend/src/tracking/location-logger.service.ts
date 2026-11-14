import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export interface LocationPointBuffer {
  tripId: number;
  latitude: number;
  longitude: number;
  speed: number | null;
  heading: number | null;
  recordedAt: Date;
}

@Injectable()
export class LocationLoggerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LocationLoggerService.name);

  /** Ngưỡng số điểm GPS tối đa trong buffer trước khi ghi lô vào PostgreSQL */
  public static readonly BATCH_THRESHOLD = 6;

  /** Chu kỳ tự động flush định kỳ (30 giây) */
  public static readonly FLUSH_INTERVAL_MS = 30_000;

  private readonly buffers = new Map<number, LocationPointBuffer[]>();
  private flushTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.startPeriodicFlush();
  }

  async onModuleDestroy() {
    this.stopPeriodicFlush();
    await this.flushAll();
  }

  /**
   * Khởi tạo bộ hẹn giờ flush định kỳ mỗi 30 giây
   */
  startPeriodicFlush(intervalMs = LocationLoggerService.FLUSH_INTERVAL_MS) {
    if (this.flushTimer) return;
    this.flushTimer = setInterval(() => {
      void this.flushAll();
    }, intervalMs);
    if (typeof this.flushTimer.unref === 'function') {
      this.flushTimer.unref();
    }
  }

  stopPeriodicFlush() {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
  }

  /**
   * Nhận toạ độ GPS từ TrackingGateway/TrackingService đẩy vào bộ đệm in-memory.
   * Tự động flush khi đạt ngưỡng BATCH_THRESHOLD (6 điểm).
   */
  async recordPoint(params: {
    tripId: number;
    lat: number;
    lng: number;
    speed?: number;
    heading?: number;
    recordedAt?: Date;
  }): Promise<{ bufferedCount: number; flushedCount: number }> {
    const { tripId, lat, lng, speed, heading, recordedAt } = params;

    const point: LocationPointBuffer = {
      tripId,
      latitude: lat,
      longitude: lng,
      speed: speed !== undefined && speed !== null ? Number(speed) : null,
      heading: heading !== undefined && heading !== null ? Number(heading) : null,
      recordedAt: recordedAt ?? new Date(),
    };

    const currentBuffer = this.buffers.get(tripId) ?? [];
    currentBuffer.push(point);
    this.buffers.set(tripId, currentBuffer);

    if (currentBuffer.length >= LocationLoggerService.BATCH_THRESHOLD) {
      const flushedCount = await this.flush(tripId);
      return {
        bufferedCount: this.getBufferedCount(tripId),
        flushedCount,
      };
    }

    return {
      bufferedCount: currentBuffer.length,
      flushedCount: 0,
    };
  }

  /**
   * Atomic Drain & Batch Insert vào bảng location_histories cho 1 chuyến đi.
   * Tách mảng cần ghi khỏi Map ngay lập tức trước khi await DB để không làm mất
   * hoặc nhân đôi các điểm GPS mới tới trong lúc đang ghi DB.
   */
  async flush(tripId: number): Promise<number> {
    const existing = this.buffers.get(tripId);
    if (!existing || existing.length === 0) {
      return 0;
    }

    // Atomic drain: rút toàn bộ phần tử hiện tại và đặt lại mảng rỗng ngay lập tức
    const pointsToFlush = existing.slice();
    this.buffers.set(tripId, []);

    try {
      const result = await this.prisma.locationHistory.createMany({
        data: pointsToFlush.map((p) => ({
          tripId: p.tripId,
          latitude: p.latitude,
          longitude: p.longitude,
          speed: p.speed,
          heading: p.heading,
          recordedAt: p.recordedAt,
        })),
      });
      return result?.count ?? pointsToFlush.length;
    } catch (err: any) {
      // Độc lập lỗi DB để không bao giờ làm đứt luồng WebSocket realtime
      this.logger.warn(
        `[LocationLoggerService] Batch insert failed for trip ${tripId}: ${err?.message || err}`,
      );
      return 0;
    }
  }

  /**
   * Flush toàn bộ các chuyến đi đang có dữ liệu tồn đọng trong buffer
   */
  async flushAll(): Promise<number> {
    let totalFlushed = 0;
    const tripIds = Array.from(this.buffers.keys());
    for (const tripId of tripIds) {
      totalFlushed += await this.flush(tripId);
    }
    return totalFlushed;
  }

  /**
   * Trả về số lượng điểm đang nằm trong buffer của 1 chuyến
   */
  getBufferedCount(tripId: number): number {
    return this.buffers.get(tripId)?.length ?? 0;
  }

  /**
   * Lấy toàn bộ lịch sử vị trí GPS của chuyến đi (tự động flush phần còn trong buffer trước khi đọc)
   */
  async getLocationHistory(tripId: number) {
    await this.flush(tripId);
    return this.prisma.locationHistory.findMany({
      where: { tripId },
      orderBy: { recordedAt: 'asc' },
    });
  }
}

