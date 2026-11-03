import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MatrixCacheService } from './matrix-cache.service.js';

describe('MatrixCacheService', () => {
  let service: MatrixCacheService;
  let mockConfig: any;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string, def?: any) => def),
    };
    service = new MatrixCacheService(mockConfig as any);
  });

  it('should encode geohash consistently for same coordinates', () => {
    const hash1 = service.encodeGeohash(16.0544, 108.2022);
    const hash2 = service.encodeGeohash(16.0544, 108.2022);
    expect(hash1).toBe(hash2);
    expect(hash1.length).toBe(6);
  });

  it('should cache and retrieve duration and distance via memory cache', async () => {
    const from = { lat: 15.1205, lng: 108.7924 };
    const to = { lat: 16.0544, lng: 108.2022 };

    await service.set(from, to, 7200, 130000);

    const cached = await service.get(from, to);
    expect(cached).not.toBeNull();
    expect(cached?.durationSec).toBe(7200);
    expect(cached?.distanceM).toBe(130000);
  });

  it('should return null for uncached points', async () => {
    const from = { lat: 10.0, lng: 106.0 };
    const to = { lat: 11.0, lng: 107.0 };

    const cached = await service.get(from, to);
    expect(cached).toBeNull();
  });
});
