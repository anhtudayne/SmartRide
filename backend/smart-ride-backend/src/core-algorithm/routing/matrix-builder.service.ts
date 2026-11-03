import { Inject, Injectable, Logger } from '@nestjs/common';
import type { RoutingProvider } from './interfaces/routing-provider.interface.js';
import { LatLng, Profile } from './interfaces/types.js';
import { MATRIX_PROVIDER } from './routing.constants.js';
import { MatrixCacheService } from './matrix-cache.service.js';


export interface SquareMatrixResult {
  points: LatLng[];
  durationsSec: number[][]; // N x N
  distancesM: number[][];   // N x N
  fromCacheRatio: number;   // Tỉ lệ % lấy từ Redis cache (0.0 - 1.0)
}

export interface DetourMetrics {
  tauOriginToStopSec: number;
  tauStopToDestSec: number;
  tauDirectSec: number;
  detourSec: number; // tau(O, S) + tau(S, D) - tau(O, D)
  distOriginToStopM: number;
  distStopToDestM: number;
  distDirectM: number;
  detourDistM: number; // D(O, S) + D(S, D) - D(O, D)
}

@Injectable()
export class MatrixBuilderService {
  private readonly logger = new Logger(MatrixBuilderService.name);

  constructor(
    @Inject(MATRIX_PROVIDER)
    private readonly routingProvider: RoutingProvider,
    private readonly matrixCache: MatrixCacheService,
  ) {}

  /**
   * Xây dựng ma trận vuông N x N thời gian & khoảng cách giữa danh sách các điểm toạ độ
   * Phục vụ thuật toán Held-Karp (Sprint 3 & 4)
   * Tự động kiểm tra và tận dụng Redis Cache theo Geohash (~1km)
   *
   * @param points Danh sách điểm [S, P1, P2, ..., Pnew, E]
   * @param profile Loại phương tiện ('car' hoặc 'motorcycle', mặc định 'car')
   * @param departureTime Khung giờ xuất phát
   */
  async buildSquareMatrix(
    points: LatLng[],
    profile: Profile = 'car',
    departureTime?: Date,
  ): Promise<SquareMatrixResult> {
    const n = points.length;
    if (n === 0) {
      return {
        points: [],
        durationsSec: [],
        distancesM: [],
        fromCacheRatio: 1.0,
      };
    }

    if (n === 1) {
      return {
        points,
        durationsSec: [[0]],
        distancesM: [[0]],
        fromCacheRatio: 1.0,
      };
    }

    // Khởi tạo ma trận rỗng N x N
    const durationsSec: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
    const distancesM: number[][] = Array.from({ length: n }, () => Array(n).fill(0));

    // Thu thập danh sách các cặp (i, j) với i != j để kiểm tra cache
    const pairs: Array<{ from: LatLng; to: LatLng; i: number; j: number }> = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i !== j) {
          pairs.push({ from: points[i], to: points[j], i, j });
        }
      }
    }

    // Lấy từ cache
    const cachedResults = await this.matrixCache.getMany(
      pairs.map((p) => ({ from: p.from, to: p.to })),
      profile,
      departureTime,
    );

    let cacheHitCount = 0;
    const missingPairs: typeof pairs = [];

    for (let k = 0; k < pairs.length; k++) {
      const cached = cachedResults[k];
      const { i, j } = pairs[k];

      if (cached) {
        durationsSec[i][j] = cached.durationSec;
        distancesM[i][j] = cached.distanceM;
        cacheHitCount++;
      } else {
        missingPairs.push(pairs[k]);
      }
    }

    // Nếu tất cả các cặp đều có trong cache -> trả về ngay (0 API calls)
    if (missingPairs.length === 0) {
      return {
        points,
        durationsSec,
        distancesM,
        fromCacheRatio: 1.0,
      };
    }

    // Nếu có cặp bị thiếu, gọi VietMap Matrix Provider để tính toán toàn bộ ma trận
    try {
      const apiResult = await this.routingProvider.matrix(points, points, profile);

      const itemsToCache: Array<{
        from: LatLng;
        to: LatLng;
        durationSec: number;
        distanceM: number;
      }> = [];

      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          if (i !== j) {
            const dSec = apiResult.durationsSec[i]?.[j] ?? 0;
            const distM = apiResult.distancesM[i]?.[j] ?? 0;
            durationsSec[i][j] = dSec;
            distancesM[i][j] = distM;

            itemsToCache.push({
              from: points[i],
              to: points[j],
              durationSec: dSec,
              distanceM: distM,
            });
          }
        }
      }

      // Lưu lại vào Redis Cache cho các truy vấn kế tiếp
      await this.matrixCache.setMany(itemsToCache, profile, departureTime);

      const fromCacheRatio = pairs.length > 0 ? cacheHitCount / pairs.length : 1.0;

      return {
        points,
        durationsSec,
        distancesM,
        fromCacheRatio,
      };
    } catch (err: any) {
      this.logger.error(`Error building square matrix: ${err.message}`);
      throw err;
    }
  }

  /**
   * Tính toán các chỉ số Detour giữa 3 điểm: Gốc (Origin) -> Điểm dừng (Stop) -> Đích (Destination)
   * Dùng để kiểm tra bộ lọc Tầng 3 Matrix Filter:
   * Detour = tau(O, S) + tau(S, D) - tau(O, D) <= Delta
   */
  async getDetourMetrics(
    origin: LatLng,
    stop: LatLng,
    destination: LatLng,
    profile: Profile = 'car',
    departureTime?: Date,
  ): Promise<DetourMetrics> {
    const pairs = [
      { from: origin, to: stop },       // O -> S
      { from: stop, to: destination },  // S -> D
      { from: origin, to: destination },// O -> D
    ];

    const results = await this.getBatchPairs(pairs, profile, departureTime);

    const [os, sd, od] = results;

    const detourSec = Math.max(0, os.durationSec + sd.durationSec - od.durationSec);
    const detourDistM = Math.max(0, os.distanceM + sd.distanceM - od.distanceM);

    return {
      tauOriginToStopSec: os.durationSec,
      tauStopToDestSec: sd.durationSec,
      tauDirectSec: od.durationSec,
      detourSec,
      distOriginToStopM: os.distanceM,
      distStopToDestM: sd.distanceM,
      distDirectM: od.distanceM,
      detourDistM,
    };
  }

  /**
   * Truy vấn hàng loạt các cặp điểm bất kỳ (tận dụng Redis cache)
   */
  async getBatchPairs(
    pairs: Array<{ from: LatLng; to: LatLng }>,
    profile: Profile = 'car',
    departureTime?: Date,
  ): Promise<Array<{ durationSec: number; distanceM: number }>> {
    if (pairs.length === 0) return [];

    const cached = await this.matrixCache.getMany(pairs, profile, departureTime);
    const finalResults: Array<{ durationSec: number; distanceM: number }> = [];
    const missingIndices: number[] = [];

    for (let k = 0; k < pairs.length; k++) {
      if (cached[k]) {
        finalResults[k] = cached[k]!;
      } else {
        missingIndices.push(k);
      }
    }

    if (missingIndices.length === 0) {
      return finalResults;
    }

    // Xử lý các cặp bị thiếu: gọi routing provider
    const missingPairs = missingIndices.map((idx) => pairs[idx]);
    const sources = missingPairs.map((p) => p.from);
    const targets = missingPairs.map((p) => p.to);

    try {
      const matrixResult = await this.routingProvider.matrix(sources, targets, profile);
      const itemsToCache: Array<{
        from: LatLng;
        to: LatLng;
        durationSec: number;
        distanceM: number;
      }> = [];

      for (let m = 0; m < missingIndices.length; m++) {
        const origIdx = missingIndices[m];
        // Trong ma trận sources x targets: phần tử m, m là cặp missingPairs[m].from -> missingPairs[m].to
        const dSec = matrixResult.durationsSec[m]?.[m] ?? 0;
        const distM = matrixResult.distancesM[m]?.[m] ?? 0;

        finalResults[origIdx] = { durationSec: dSec, distanceM: distM };
        itemsToCache.push({
          from: missingPairs[m].from,
          to: missingPairs[m].to,
          durationSec: dSec,
          distanceM: distM,
        });
      }

      await this.matrixCache.setMany(itemsToCache, profile, departureTime);
    } catch (err: any) {
      this.logger.warn(`Fallback error in getBatchPairs: ${err.message}`);
      // Fallback tính khoảng cách haversine nếu API lỗi
      for (const idx of missingIndices) {
        if (!finalResults[idx]) {
          const from = pairs[idx].from;
          const to = pairs[idx].to;
          const distM = this.haversineDistance(from, to);
          // Xe máy trung bình 30 km/h (~8.33 m/s)
          const dSec = Math.round(distM / 8.33);
          finalResults[idx] = { durationSec: dSec, distanceM: Math.round(distM) };
        }
      }
    }

    return finalResults;
  }

  /**
   * Tính khoảng cách đường chim bay (Haversine) làm fallback an toàn
   */
  private haversineDistance(p1: LatLng, p2: LatLng): number {
    const R = 6371000; // m
    const dLat = ((p2.lat - p1.lat) * Math.PI) / 180;
    const dLng = ((p2.lng - p1.lng) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((p1.lat * Math.PI) / 180) *
        Math.cos((p2.lat * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }
}
