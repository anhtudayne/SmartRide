import { describe, it, expect, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { VietMapRoutingProvider } from './vietmap-routing.provider.js';
import { LatLng } from '../interfaces/types.js';

describe('VietMapRoutingProvider Matrix (Integration)', () => {
  const vietmapApiKey = (process.env.VIETMAP_API_KEY || '').trim();
  let provider: VietMapRoutingProvider;

  beforeEach(() => {
    const config = new ConfigService({
      VIETMAP_API_KEY: vietmapApiKey,
    });
    provider = new VietMapRoutingProvider(config);
  });

  it.skipIf(!vietmapApiKey)(
    'should call live VietMap Matrix v4 API with car vehicle profile',
    async () => {
    const points: LatLng[] = [
      { lat: 10.801828, lng: 106.695578 },
      { lat: 10.796095, lng: 106.683133 },
      { lat: 10.795167, lng: 106.716693 },
    ];

    try {
      const result = await provider.matrix(points, points, 'car');

      expect(result.durationsSec.length).toBe(3);
      expect(result.distancesM.length).toBe(3);

      // Diagonal is 0
      expect(result.durationsSec[0][0]).toBe(0);
      expect(result.distancesM[0][0]).toBe(0);

      // Non-zero values for other pairs
      expect(result.durationsSec[0][1]).toBeGreaterThan(0);
      expect(result.distancesM[0][1]).toBeGreaterThan(0);
    } catch (err: any) {
      if (
        err.message?.includes('fetch failed') ||
        err.message?.includes('ENOTFOUND') ||
        err.cause?.code === 'ENOTFOUND'
      ) {
        // Khi chạy test trong môi trường sandbox không có internet, bỏ qua lỗi mạng
        return;
      }
      throw err;
    }
  });

});
