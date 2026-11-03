import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MatrixBuilderService } from './matrix-builder.service.js';
import { MatrixCacheService } from './matrix-cache.service.js';
import { RoutingProvider } from './interfaces/routing-provider.interface.js';
import { LatLng } from './interfaces/types.js';

describe('MatrixBuilderService', () => {
  let service: MatrixBuilderService;
  let mockRoutingProvider: RoutingProvider;
  let mockMatrixCache: MatrixCacheService;
  let cacheStore: Map<string, { durationSec: number; distanceM: number }>;

  beforeEach(() => {
    cacheStore = new Map();

    mockRoutingProvider = {
      matrix: vi.fn().mockImplementation(async (sources: LatLng[], targets: LatLng[]) => {
        // Mock matrix return
        const n = sources.length;
        const durationsSec = Array.from({ length: n }, (_, i) =>
          Array.from({ length: targets.length }, (_, j) => (i === j ? 0 : 300 + (i + j) * 50)),
        );
        const distancesM = Array.from({ length: n }, (_, i) =>
          Array.from({ length: targets.length }, (_, j) => (i === j ? 0 : 2500 + (i + j) * 400)),
        );
        return { durationsSec, distancesM };
      }),
      route: vi.fn(),
      nearest: vi.fn(),
    };

    mockMatrixCache = {
      encodeGeohash: vi.fn().mockReturnValue('w4rqpu'),
      getCacheKey: vi.fn((from, to, profile) => `matrix:${profile}:${from.lat},${from.lng}:${to.lat},${to.lng}`),
      get: vi.fn(async (from: LatLng, to: LatLng, profile: string) => {
        const key = `matrix:${profile}:${from.lat},${from.lng}:${to.lat},${to.lng}`;
        return cacheStore.get(key) || null;
      }),
      set: vi.fn(async (from: LatLng, to: LatLng, dur: number, dist: number, profile: string) => {
        const key = `matrix:${profile}:${from.lat},${from.lng}:${to.lat},${to.lng}`;
        cacheStore.set(key, { durationSec: dur, distanceM: dist });
      }),
      getMany: vi.fn(async (pairs: Array<{ from: LatLng; to: LatLng }>, profile: string) => {
        return pairs.map((p: { from: LatLng; to: LatLng }) => {
          const key = `matrix:${profile}:${p.from.lat},${p.from.lng}:${p.to.lat},${p.to.lng}`;
          return cacheStore.get(key) || null;
        });
      }),
      setMany: vi.fn(async (items: Array<{ from: LatLng; to: LatLng; durationSec: number; distanceM: number }>, profile: string) => {
        for (const item of items) {
          const key = `matrix:${profile}:${item.from.lat},${item.from.lng}:${item.to.lat},${item.to.lng}`;
          cacheStore.set(key, { durationSec: item.durationSec, distanceM: item.distanceM });
        }
      }),
    } as unknown as MatrixCacheService;

    service = new MatrixBuilderService(mockRoutingProvider, mockMatrixCache);
  });

  it('should return empty square matrix for 0 points', async () => {
    const result = await service.buildSquareMatrix([]);
    expect(result.durationsSec).toEqual([]);
    expect(result.distancesM).toEqual([]);
    expect(result.fromCacheRatio).toBe(1.0);
  });

  it('should return 1x1 zero matrix for 1 point', async () => {
    const result = await service.buildSquareMatrix([{ lat: 10.8, lng: 106.7 }]);
    expect(result.durationsSec).toEqual([[0]]);
    expect(result.distancesM).toEqual([[0]]);
    expect(result.fromCacheRatio).toBe(1.0);
  });

  it('should build square matrix and cache pairs on cache miss', async () => {
    const points: LatLng[] = [
      { lat: 10.8018, lng: 106.6955 }, // S
      { lat: 10.7960, lng: 106.6831 }, // P1
      { lat: 10.7951, lng: 106.7166 }, // E
    ];

    // Kiểm tra gọi mặc định profile: car
    const result = await service.buildSquareMatrix(points);

    expect(mockRoutingProvider.matrix).toHaveBeenCalledWith(points, points, 'car');
    expect(result.durationsSec.length).toBe(3);
    expect(result.durationsSec[0].length).toBe(3);
    // Diagonal must be 0
    expect(result.durationsSec[0][0]).toBe(0);
    expect(result.durationsSec[1][1]).toBe(0);
    expect(result.durationsSec[2][2]).toBe(0);

    // Should have cached all 6 non-diagonal pairs
    expect(mockMatrixCache.setMany).toHaveBeenCalled();
  });

  it('should retrieve from cache and avoid provider call on 100% cache hit', async () => {
    const points: LatLng[] = [
      { lat: 10.8018, lng: 106.6955 },
      { lat: 10.7960, lng: 106.6831 },
    ];

    // Seed cache với profile car
    await mockMatrixCache.set(points[0], points[1], 450, 3200, 'car');
    await mockMatrixCache.set(points[1], points[0], 480, 3300, 'car');

    const result = await service.buildSquareMatrix(points, 'car');

    expect(mockRoutingProvider.matrix).not.toHaveBeenCalled();
    expect(result.fromCacheRatio).toBe(1.0);
    expect(result.durationsSec[0][1]).toBe(450);
    expect(result.durationsSec[1][0]).toBe(480);
    expect(result.distancesM[0][1]).toBe(3200);
    expect(result.distancesM[1][0]).toBe(3300);
  });

  it('should calculate detour metrics correctly for Tầng 3 Matrix Filter', async () => {
    const origin: LatLng = { lat: 10.80, lng: 106.69 };
    const stop: LatLng = { lat: 10.81, lng: 106.70 };
    const destination: LatLng = { lat: 10.85, lng: 106.75 };

    // Seed cache for the 3 legs
    await mockMatrixCache.set(origin, stop, 300, 2000, 'car');
    await mockMatrixCache.set(stop, destination, 600, 4000, 'car');
    await mockMatrixCache.set(origin, destination, 700, 5000, 'car');

    const metrics = await service.getDetourMetrics(origin, stop, destination, 'car');

    expect(metrics.tauOriginToStopSec).toBe(300);
    expect(metrics.tauStopToDestSec).toBe(600);
    expect(metrics.tauDirectSec).toBe(700);
    expect(metrics.detourSec).toBe(200);

    expect(metrics.distOriginToStopM).toBe(2000);
    expect(metrics.distStopToDestM).toBe(4000);
    expect(metrics.distDirectM).toBe(5000);
    expect(metrics.detourDistM).toBe(1000);
  });

});
