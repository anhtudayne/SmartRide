import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MapboxIsochroneService } from './mapbox-isochrone.service.js';
import { ConfigService } from '@nestjs/config';

describe('MapboxIsochroneService', () => {
  let service: MapboxIsochroneService;
  let mockConfig: ConfigService;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'MAPBOX_ACCESS_TOKEN') return 'pk.test_mapbox_token';
        return null;
      }),
    } as any;
    service = new MapboxIsochroneService(mockConfig);
  });

  it('nên sinh đa giác xấp xỉ hợp lệ khi gọi generateApproximatePolygon', () => {
    const center = { lat: 10.762622, lng: 106.660172 };
    const result = service.generateApproximatePolygon(center, 15);

    expect(result.type).toBe('FeatureCollection');
    expect(result.features).toHaveLength(1);
    expect(result.features[0].geometry.type).toBe('Polygon');
    expect(result.features[0].geometry.coordinates[0].length).toBe(37); // 36 vertices + closing point
    expect(result.features[0].properties.timeMinutes).toBe(15);
  });

  it('nên tự động fallback đa giác xấp xỉ khi MAPBOX_ACCESS_TOKEN không tồn tại', async () => {
    const emptyConfig = {
      get: vi.fn().mockReturnValue(''),
    } as any;
    const noTokenService = new MapboxIsochroneService(emptyConfig);

    const center = { lat: 10.762622, lng: 106.660172 };
    const result = await noTokenService.getIsochronePolygon(center, 15);

    expect(result.type).toBe('FeatureCollection');
    expect(result.features[0].geometry.type).toBe('Polygon');
  });

  it('nên gọi đúng endpoint Mapbox Isochrone khi có token', async () => {
    const center = { lat: 10.762622, lng: 106.660172 };
    const mockFeature = {
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [[[106.6, 10.7], [106.7, 10.7], [106.7, 10.8], [106.6, 10.7]]],
      },
      properties: { contour: 15 },
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        type: 'FeatureCollection',
        features: [mockFeature],
      }),
    });
    global.fetch = fetchMock;

    const result = await service.getIsochronePolygon(center, 15);

    expect(fetchMock).toHaveBeenCalled();
    const calledUrl = fetchMock.mock.calls[0][0];
    expect(calledUrl).toContain('https://api.mapbox.com/isochrone/v1/mapbox/driving/106.660172,10.762622');
    expect(calledUrl).toContain('contours_minutes=15');
    expect(calledUrl).toContain('access_token=pk.test_mapbox_token');
    expect(result.features[0].geometry.type).toBe('Polygon');
  });

  it('nên fallback về đa giác xấp xỉ khi Mapbox API trả về lỗi', async () => {
    const center = { lat: 10.762622, lng: 106.660172 };
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
    });

    const result = await service.getIsochronePolygon(center, 15);

    expect(result.type).toBe('FeatureCollection');
    expect(result.features[0].geometry.type).toBe('Polygon');
  });

  it('nên loại bỏ khoảng trắng thừa (trim) ở hai đầu MAPBOX_ACCESS_TOKEN khi khởi tạo và gọi API', async () => {
    const configWithWhitespace = {
      get: vi.fn((key: string) => {
        if (key === 'MAPBOX_ACCESS_TOKEN') return '  pk.token_with_trailing_spaces   \n';
        return null;
      }),
    } as any;
    const trimmedTokenService = new MapboxIsochroneService(configWithWhitespace);

    const center = { lat: 10.762622, lng: 106.660172 };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [[[106.6, 10.7], [106.7, 10.7], [106.7, 10.8], [106.6, 10.7]]] },
          properties: { contour: 15 },
        }],
      }),
    });
    global.fetch = fetchMock;

    await trimmedTokenService.getIsochronePolygon(center, 15);

    expect(fetchMock).toHaveBeenCalled();
    const calledUrl = fetchMock.mock.calls[0][0];
    // Token must be trimmed without trailing or leading whitespace/newlines
    expect(calledUrl).toContain('access_token=pk.token_with_trailing_spaces');
    expect(calledUrl).not.toContain('%20');
  });
});
