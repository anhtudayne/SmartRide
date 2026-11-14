import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { VietMapRoutingProvider } from './vietmap-routing.provider.js';
import { LatLng } from '../interfaces/types.js';

describe('VietMapRoutingProvider', () => {
  let provider: VietMapRoutingProvider;

  beforeEach(() => {
    const config = new ConfigService({
      VIETMAP_API_KEY: 'test-api-key',
    });
    provider = new VietMapRoutingProvider(config);
    vi.restoreAllMocks();
  });

  it('should return empty result if waypoints < 2', async () => {
    const result = await provider.route([{ lat: 10.7, lng: 106.7 }]);
    expect(result.distanceM).toBe(0);
    expect(result.durationSec).toBe(0);
    expect(result.polyline).toBe('');
    expect(result.legs).toEqual([]);
    expect(result.hasToll).toBe(false);
    expect(result.hasCongestion).toBe(false);
    expect(result.tollCost).toBe(0);
  });

  it('should parse authentic VietMap v4 response with toll_cost and tolls array', async () => {
    const mockResponse = {
      paths: [
        {
          points: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
          duration: 21155,
          distance_meters: 397104,
          toll_cost: 518000,
          tolls: [
            { id: 212, name: 'Trạm Thu Phí Cầu Phú Mỹ', toll: 14000 },
            { id: 215, name: 'Trạm Thu Phí Cao Tốc Phan Thiết Dầu Giây', toll: 87000 },
          ],
          annotations: {
            congestion: ['low', 'low', 'moderate'],
          },
          legs: [
            {
              duration: 21155,
              distance_meters: 397104,
            },
          ],
        },
      ],
    };

    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    } as any);

    const waypoints: LatLng[] = [
      { lat: 10.7612, lng: 106.7375 },
      { lat: 12.2561, lng: 109.1970 },
    ];

    const result = await provider.route(waypoints, 'car');
    expect(result.durationSec).toBe(21155);
    expect(result.distanceM).toBe(397104);
    expect(result.polyline).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(result.hasToll).toBe(true);
    expect(result.tollCost).toBe(518000);
    expect(result.hasCongestion).toBe(false);
    expect(result.legs[0].durationSec).toBe(21155);

    // Verify request URL
    const callUrl = fetchSpy.mock.calls[0][0] as string;
    expect(callUrl).toContain('annotations=congestion%2Ctoll');
    expect(callUrl).not.toContain('avoid=toll');
    expect(callUrl).toContain('vehicle=car');
  });

  it('should correctly detect route without tolls (toll_cost = 0, tolls = [])', async () => {
    const mockResponse = {
      paths: [
        {
          points: 'standard_local_route_points',
          duration: 3600,
          distance_meters: 45000,
          toll_cost: 0,
          tolls: [],
          legs: [
            {
              duration: 3600,
              distance_meters: 45000,
            },
          ],
        },
      ],
    };

    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    } as any);

    const waypoints: LatLng[] = [
      { lat: 10.7712, lng: 106.7231 },
      { lat: 10.3456, lng: 107.0891 },
    ];

    const result = await provider.route(waypoints, 'car');
    expect(result.durationSec).toBe(3600);
    expect(result.distanceM).toBe(45000);
    expect(result.hasToll).toBe(false);
    expect(result.tollCost).toBe(0);
  });

  it('should select the fastest path among multiple paths returned by VietMap v4', async () => {
    const mockResponse = {
      paths: [
        {
          points: 'slow_scenic_path_polyline',
          duration: 25200, // 7 hours
          distance_meters: 448000,
          toll_cost: 0,
          tolls: [],
          legs: [{ duration: 25200, distance_meters: 448000 }],
        },
        {
          points: 'fastest_highway_ct01_polyline',
          duration: 21155, // 5 hours 52 min (FASTEST)
          distance_meters: 397104,
          toll_cost: 518000,
          tolls: [{ id: 1, name: 'BOT Expressway' }],
          legs: [{ duration: 21155, distance_meters: 397104 }],
        },
        {
          points: 'medium_path_polyline',
          duration: 23400, // 6.5 hours
          distance_meters: 410000,
          toll_cost: 150000,
          tolls: [{ id: 2, name: 'BOT National Road' }],
          legs: [{ duration: 23400, distance_meters: 410000 }],
        },
      ],
    };

    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    } as any);

    const waypoints: LatLng[] = [
      { lat: 10.7612, lng: 106.7375 },
      { lat: 12.2561, lng: 109.1970 },
    ];

    const result = await provider.route(waypoints, 'car');
    // Must select the second path (fastest)
    expect(result.durationSec).toBe(21155);
    expect(result.distanceM).toBe(397104);
    expect(result.polyline).toBe('fastest_highway_ct01_polyline');
    expect(result.hasToll).toBe(true);
    expect(result.tollCost).toBe(518000);
  });

  it('should extract congestion from annotations.congestion containing heavy or severe', async () => {
    const mockResponse = {
      paths: [
        {
          points: 'congested_route_points',
          duration: 5400,
          distance_meters: 30000,
          toll_cost: 0,
          annotations: {
            congestion: ['low', 'heavy', 'moderate'],
          },
          legs: [{ duration: 5400, distance_meters: 30000 }],
        },
      ],
    };

    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    } as any);

    const waypoints: LatLng[] = [
      { lat: 10.7712, lng: 106.7231 },
      { lat: 10.8200, lng: 106.6500 },
    ];

    const result = await provider.route(waypoints, 'car');
    expect(result.hasCongestion).toBe(true);
  });

  it('should parse path.time (in ms) and path.distance correctly when duration is absent', async () => {
    const mockResponse = {
      paths: [
        {
          points: 'abcde',
          time: 7200000, // 2 hours in ms
          distance: 120000,
          legs: [
            {
              time: 7200000,
              distance: 120000,
            },
          ],
        },
      ],
    };

    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    } as any);

    const waypoints: LatLng[] = [
      { lat: 10.7712, lng: 106.7231 },
      { lat: 10.3456, lng: 107.0891 },
    ];

    const result = await provider.route(waypoints, 'car');
    expect(result.durationSec).toBe(7200);
    expect(result.distanceM).toBe(120000);
    expect(result.polyline).toBe('abcde');
    expect(result.tollCost).toBe(0);
    expect(result.hasToll).toBe(false);
  });

  it('should use approximateRouteFallback when VietMap v4 and v3 APIs fail', async () => {
    // Both v4 and v3 fail
    vi.spyOn(global, 'fetch').mockRejectedValue(new Error('Network error: ENOTFOUND'));

    const waypoints: LatLng[] = [
      { lat: 10.7712, lng: 106.7231 }, // Ho Chi Minh City
      { lat: 10.3456, lng: 107.0891 }, // Vung Tau (~60-90km)
    ];

    const result = await provider.route(waypoints, 'car');
    expect(result.distanceM).toBeGreaterThan(40000);
    expect(result.durationSec).toBeGreaterThan(3000);
    expect(result.polyline.length).toBeGreaterThan(0);
    expect(result.legs.length).toBe(1);
    expect(result.tollCost).toBe(0);
    expect(result.hasToll).toBe(false);
  });
});
