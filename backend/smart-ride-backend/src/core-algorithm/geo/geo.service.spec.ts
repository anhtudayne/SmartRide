import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GeoService } from './geo.service.js';

describe('GeoService', () => {
  let service: GeoService;
  let mockConfig: any;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'VIETMAP_API_KEY') return 'test_key';
        return undefined;
      }),
    };
    service = new GeoService(mockConfig as any);
  });

  it('should return empty list when autocomplete input is empty', async () => {
    const res = await service.autocomplete('');
    expect(res).toEqual([]);
  });

  it('should return empty list when geocode input is empty', async () => {
    const res = await service.geocode('   ');
    expect(res).toEqual([]);
  });

  it('should parse autocomplete response correctly and pass display_type=2 by default', async () => {
    const mockData = [
      {
        ref_id: 'ref_123',
        name: 'Bến xe Đà Nẵng',
        address: 'Tôn Đức Thắng, Phường Hòa An, Quận Cẩm Lệ, Đà Nẵng',
        display: 'Bến xe Trung tâm Đà Nẵng, Tôn Đức Thắng, Phường Hòa An, Quận Cẩm Lệ, Đà Nẵng',
      },
    ];

    let calledUrl = '';
    global.fetch = vi.fn().mockImplementation((url: string) => {
      calledUrl = url;
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockData),
      } as any);
    });

    const res = await service.autocomplete('Đà Nẵng');
    expect(calledUrl).toContain('display_type=2');
    expect(res.length).toBe(1);
    expect(res[0].refid).toBe('ref_123');
    expect(res[0].name).toBe('Bến xe Đà Nẵng');
  });

  it('should pass custom displayType in autocomplete when specified', async () => {
    let calledUrl = '';
    global.fetch = vi.fn().mockImplementation((url: string) => {
      calledUrl = url;
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve([]),
      } as any);
    });

    await service.autocomplete('Hà Nội', undefined, undefined, undefined, undefined, 5);
    expect(calledUrl).toContain('display_type=5');
  });

  it('should parse reverse geocode v4 response with old 3-level format by default', async () => {
    const mockData = [
      {
        lat: 10.759221,
        lng: 106.675901,
        ref_id: 'ref_old_3level',
        name: '197 Trần Phú',
        address: '197 Trần Phú, Phường 4, Quận 5, Thành phố Hồ Chí Minh',
        display: '197 Trần Phú, Phường 4, Quận 5, Thành phố Hồ Chí Minh',
        city: 'Thành phố Hồ Chí Minh',
        district: 'Quận 5',
        ward: 'Phường 4',
        data_old: null,
      },
    ];

    let calledUrl = '';
    global.fetch = vi.fn().mockImplementation((url: string) => {
      calledUrl = url;
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockData),
      } as any);
    });

    const res = await service.reverseGeocode(10.759221, 106.675901);
    expect(calledUrl).toContain('display_type=2');
    expect(res.address).toBe('197 Trần Phú, Phường 4, Quận 5, Thành phố Hồ Chí Minh');
    expect(res.lat).toBe(10.759221);
    expect(res.lng).toBe(106.675901);
    expect(res.name).toBe('197 Trần Phú');
    expect(res.city).toBe('Thành phố Hồ Chí Minh');
    expect(res.district).toBe('Quận 5');
    expect(res.ward).toBe('Phường 4');
  });

  it('should parse reverse geocode v4 response with data_old when displayType=5 is requested', async () => {
    const mockData = [
      {
        lat: 10.759221,
        lng: 106.675901,
        ref_id: 'ref_new',
        name: '197 Trần Phú',
        address: 'Phường Chợ Quán,Thành phố Hồ Chí Minh',
        display: '197 Trần Phú Phường Chợ Quán,Thành phố Hồ Chí Minh',
        data_old: {
          lat: 10.759221,
          lng: 106.675901,
          ref_id: 'ref_old',
          name: '197 Trần Phú',
          address: 'Phường 4,Quận 5,Thành Phố Hồ Chí Minh',
          display: '197 Trần Phú Phường 4,Quận 5,Thành Phố Hồ Chí Minh',
        },
      },
    ];

    let calledUrl = '';
    global.fetch = vi.fn().mockImplementation((url: string) => {
      calledUrl = url;
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockData),
      } as any);
    });

    const res = await service.reverseGeocode(10.759221, 106.675901, 5);
    expect(calledUrl).toContain('display_type=5');
    expect(res.address).toBe('197 Trần Phú Phường Chợ Quán,Thành phố Hồ Chí Minh');
    expect(res.lat).toBe(10.759221);
    expect(res.lng).toBe(106.675901);
    expect(res.name).toBe('197 Trần Phú');
    expect(res.data_old).not.toBeNull();
    expect(res.data_old?.address).toBe('197 Trần Phú Phường 4,Quận 5,Thành Phố Hồ Chí Minh');
  });

  it('should parse placeDetail v4 response correctly with district', async () => {
    const mockData = {
      display: '197 Đường Trần Phú, Phường 4, Quận 5, Thành Phố Hồ Chí Minh',
      name: '',
      hs_num: '197',
      street: 'Đường Trần Phú',
      address: '197 Đường Trần Phú, Phường 4, Quận 5, Thành Phố Hồ Chí Minh',
      city_id: 12,
      city: 'Thành Phố Hồ Chí Minh',
      district_id: 145,
      district: 'Quận 5',
      ward_id: 18700,
      ward: 'Phường 4',
      lat: 10.759222947000069,
      lng: 106.67590269100003,
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue(mockData),
    } as any);

    const res = await service.placeDetail('auto:RAkPcicmZ3d-NQ...');
    expect(res.refid).toBe('auto:RAkPcicmZ3d-NQ...');
    expect(res.address).toBe('197 Đường Trần Phú, Phường 4, Quận 5, Thành Phố Hồ Chí Minh');
    expect(res.lat).toBeCloseTo(10.7592, 4);
    expect(res.lng).toBeCloseTo(106.6759, 4);
    expect(res.city).toBe('Thành Phố Hồ Chí Minh');
    expect(res.district).toBe('Quận 5');
    expect(res.ward).toBe('Phường 4');
  });
});
