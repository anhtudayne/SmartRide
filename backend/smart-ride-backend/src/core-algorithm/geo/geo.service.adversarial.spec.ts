import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HttpException, HttpStatus } from '@nestjs/common';
import { GeoService } from './geo.service.js';
import { GeoController } from './geo.controller.js';

describe('GeoService & GeoController Adversarial Stress Test Suite (Requirement R1)', () => {
  let service: GeoService;
  let controller: GeoController;
  let mockConfig: any;
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'VIETMAP_API_KEY') return 'adversarial_test_api_key_12345';
        return undefined;
      }),
    };
    service = new GeoService(mockConfig as any);
    controller = new GeoController(service);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  // ==========================================================================
  // 1. Cache Isolation Tests
  // ==========================================================================
  describe('1. Cache Isolation between displayType=2 and displayType=5', () => {
    it('should NOT cross-contaminate cache entries between displayType=2 (old 3-level) and displayType=5 (new 2-level)', async () => {
      const query = 'Bến xe Miền Đông';

      const mockDataDisplay2 = [
        {
          ref_id: 'ref_display2_old',
          name: 'Bến xe Miền Đông Cũ',
          address: '292 Đinh Bộ Lĩnh, Phường 26, Quận Bình Thạnh, Thành phố Hồ Chí Minh',
          display: '292 Đinh Bộ Lĩnh, Phường 26, Quận Bình Thạnh, Thành phố Hồ Chí Minh',
          distance: 1.234,
        },
      ];

      const mockDataDisplay5 = [
        {
          ref_id: 'ref_display5_new',
          name: 'Bến xe Miền Đông',
          address: '292 Đinh Bộ Lĩnh, Phường Bình Thạnh, Thành phố Hồ Chí Minh',
          display: '292 Đinh Bộ Lĩnh, Phường Bình Thạnh, Thành phố Hồ Chí Minh',
          distance: 1.234,
        },
      ];

      const fetchUrls: string[] = [];
      global.fetch = vi.fn().mockImplementation((url: string) => {
        fetchUrls.push(url);
        if (url.includes('display_type=2')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve(mockDataDisplay2),
          } as any);
        } else if (url.includes('display_type=5')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve(mockDataDisplay5),
          } as any);
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve([]),
        } as any);
      });

      // Turn 1: Autocomplete with displayType=2
      const res2 = await service.autocomplete(query, undefined, undefined, undefined, undefined, 2);
      expect(fetchUrls.length).toBe(1);
      expect(fetchUrls[0]).toContain('display_type=2');
      expect(res2.length).toBe(1);
      expect(res2[0].refid).toBe('ref_display2_old');
      expect(res2[0].address).toContain('Quận Bình Thạnh');

      // Turn 2: Autocomplete with SAME text query but displayType=5
      const res5 = await service.autocomplete(query, undefined, undefined, undefined, undefined, 5);
      expect(fetchUrls.length).toBe(2);
      expect(fetchUrls[1]).toContain('display_type=5');
      expect(res5.length).toBe(1);
      expect(res5[0].refid).toBe('ref_display5_new');
      expect(res5[0].address).not.toContain('Quận Bình Thạnh');

      // Turn 3: Query displayType=2 again -> MUST hit cache and return 3-level data without new fetch
      const res2Cached = await service.autocomplete(query, undefined, undefined, undefined, undefined, 2);
      expect(fetchUrls.length).toBe(2); // No new network call
      expect(res2Cached[0].refid).toBe('ref_display2_old');
      expect(res2Cached[0].address).toContain('Quận Bình Thạnh');

      // Turn 4: Query displayType=5 again -> MUST hit cache and return 2-level data without new fetch
      const res5Cached = await service.autocomplete(query, undefined, undefined, undefined, undefined, 5);
      expect(fetchUrls.length).toBe(2); // No new network call
      expect(res5Cached[0].refid).toBe('ref_display5_new');
      expect(res5Cached[0].address).not.toContain('Quận Bình Thạnh');
    });

    it('should maintain cache uniqueness across different focus and circle parameters', async () => {
      const calls: string[] = [];
      global.fetch = vi.fn().mockImplementation((url: string) => {
        calls.push(url);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve([{ ref_id: 'ref_unique', name: 'Test' }]),
        } as any);
      });

      // Same text, different focus coordinates
      await service.autocomplete('Chợ Bến Thành', 10.77, 106.69, undefined, undefined, 2);
      await service.autocomplete('Chợ Bến Thành', 10.80, 106.75, undefined, undefined, 2);
      expect(calls.length).toBe(2);

      // Same text, different circle parameters
      await service.autocomplete('Chợ Bến Thành', undefined, undefined, '10.77,106.69', 500, 2);
      await service.autocomplete('Chợ Bến Thành', undefined, undefined, '10.77,106.69', 1000, 2);
      expect(calls.length).toBe(4);
    });
  });

  // ==========================================================================
  // 2. Boundary and Edge Conditions
  // ==========================================================================
  describe('2. Boundary and Edge Conditions', () => {
    describe('Coordinates outside Vietnam Bounding Box (7 <= lat <= 25, 100 <= lng <= 112)', () => {
      it('should instantly return fallback without calling VietMap API for out-of-VN coordinates', async () => {
        const fetchSpy = vi.fn();
        global.fetch = fetchSpy;

        // Origin (0, 0) - Gulf of Guinea
        const resZero = await service.reverseGeocode(0, 0);
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(resZero).toEqual({
          address: '0, 0',
          lat: 0,
          lng: 0,
          name: '',
          display: '0, 0',
          data_old: null,
        });

        // London (51.5074, -0.1278)
        const resLondon = await service.reverseGeocode(51.5074, -0.1278);
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(resLondon.address).toBe('51.5074, -0.1278');

        // Latitude below southern limit (lat < 7)
        const resSouth = await service.reverseGeocode(6.9999, 105.0);
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(resSouth.address).toBe('6.9999, 105');

        // Latitude above northern limit (lat > 25)
        const resNorth = await service.reverseGeocode(25.0001, 105.0);
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(resNorth.address).toBe('25.0001, 105');

        // Longitude below western limit (lng < 100)
        const resWest = await service.reverseGeocode(15.0, 99.9999);
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(resWest.address).toBe('15, 99.9999');

        // Longitude above eastern limit (lng > 112)
        const resEast = await service.reverseGeocode(15.0, 112.0001);
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(resEast.address).toBe('15, 112.0001');

        // NaN coordinates
        const resNaN = await service.reverseGeocode(NaN, NaN);
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(resNaN.address).toBe('0, 0');
      });

      it('should allow boundary coordinates exactly on the border (7.0, 100.0) and (25.0, 112.0)', async () => {
        const calledUrls: string[] = [];
        global.fetch = vi.fn().mockImplementation((url: string) => {
          calledUrls.push(url);
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve([
                {
                  lat: 7.0,
                  lng: 100.0,
                  display: 'Vùng biên giới Tây Nam',
                  city: 'Kiên Giang',
                  district: 'Phú Quốc',
                  ward: 'An Thới',
                },
              ]),
          } as any);
        });

        const resBorderMin = await service.reverseGeocode(7.0, 100.0);
        expect(calledUrls.length).toBe(1);
        expect(resBorderMin.city).toBe('Kiên Giang');
        expect(resBorderMin.district).toBe('Phú Quốc');

        const resBorderMax = await service.reverseGeocode(25.0, 112.0);
        expect(calledUrls.length).toBe(2);
        expect(resBorderMax.city).toBe('Kiên Giang');
      });

      it('should handle circleCenter coordinates outside Vietnam in autocomplete by falling back to "đường"', async () => {
        let autocompleteUrl = '';
        global.fetch = vi.fn().mockImplementation((url: string) => {
          autocompleteUrl = url;
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve([]),
          } as any);
        });

        // Circle center outside VN (e.g. 0,0) with empty text
        const res = await service.autocomplete('', undefined, undefined, '0,0', 500, 2);
        expect(res).toEqual([]);
        expect(autocompleteUrl).toContain('text=%C4%91%C6%B0%E1%BB%9Dng'); // encoded "đường"
        expect(autocompleteUrl).toContain('display_type=2');
      });
    });

    describe('Missing / Undefined / Null Fields in VietMap API Responses', () => {
      it('should gracefully handle reverseGeocode response when district, ward, city are missing or empty', async () => {
        global.fetch = vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve([
              {
                lat: 10.7592,
                lng: 106.6759,
                ref_id: 'ref_incomplete',
                name: '',
                address: '',
                display: '197 Trần Phú',
                // city, district, ward omitted entirely
                data_old: null,
              },
            ]),
        } as any);

        const res = await service.reverseGeocode(10.7592, 106.6759);
        expect(res.address).toBe('197 Trần Phú');
        expect(res.name).toBe('');
        expect(res.city).toBeUndefined();
        expect(res.district).toBeUndefined();
        expect(res.ward).toBeUndefined();
        expect(res.data_old).toBeNull();
      });

      it('should return fallback coordinate address when reverseGeocode returns an empty array []', async () => {
        global.fetch = vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: () => Promise.resolve([]),
        } as any);

        const res = await service.reverseGeocode(10.7592, 106.6759);
        expect(res.address).toBe('10.7592, 106.6759');
        expect(res.lat).toBe(10.7592);
        expect(res.lng).toBe(106.6759);
        expect(res.district).toBeUndefined();
      });

      it('should handle placeDetail response with missing district/ward/city fields without throwing', async () => {
        global.fetch = vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              ref_id: 'ref_sparse',
              name: '',
              display: 'Địa điểm không rõ quận',
              address: '',
              lat: 10.823,
              lng: 106.629,
              // city, district, ward are empty or null
              city: null,
              district: '',
              ward: undefined,
            }),
        } as any);

        const detail = await service.placeDetail('ref_sparse');
        expect(detail.refid).toBe('ref_sparse');
        expect(detail.name).toBe('Địa điểm không rõ quận');
        expect(detail.city).toBeUndefined();
        expect(detail.district).toBeUndefined();
        expect(detail.ward).toBeUndefined();
      });

      it('should handle autocomplete response with data wrapper and missing distance/display fields', async () => {
        global.fetch = vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              data: [
                {
                  refid: 'ref_alt_key', // using refid instead of ref_id
                  name: 'Tòa nhà Bitexco',
                  address: '2 Hải Triều, Bến Nghé, Quận 1',
                  // display omitted, distance omitted
                },
                {
                  ref_id: 'ref_with_float_dist',
                  display: 'Chợ Tân Định, Quận 3',
                  distance: 3.4567,
                },
              ],
            }),
        } as any);

        const results = await service.autocomplete('Bitexco');
        expect(results.length).toBe(2);

        // Item 1: checks refid fallback and display fallback to address
        expect(results[0].refid).toBe('ref_alt_key');
        expect(results[0].name).toBe('Tòa nhà Bitexco');
        expect(results[0].display).toBe('2 Hải Triều, Bến Nghé, Quận 1');
        expect(results[0].distance).toBeUndefined();

        // Item 2: checks distance rounded to 1 decimal place and name fallback
        expect(results[1].refid).toBe('ref_with_float_dist');
        expect(results[1].distance).toBe(3.5);
        expect(results[1].display).toBe('Chợ Tân Định, Quận 3');
      });

      it('should gracefully handle 429 rate limit response in autocomplete and return empty or cached list', async () => {
        global.fetch = vi.fn().mockResolvedValue({
          ok: false,
          status: 429,
          statusText: 'Too Many Requests',
        } as any);

        const results = await service.autocomplete('Hồ Gươm');
        expect(results).toEqual([]);
      });

      it('should catch network failure in autocomplete and return empty array without crashing', async () => {
        global.fetch = vi.fn().mockRejectedValue(new Error('Network connection timeout'));

        const results = await service.autocomplete('Chợ Tân Bình');
        expect(results).toEqual([]);
      });

      it('should throw BAD_REQUEST when placeDetail is called with empty refid', async () => {
        await expect(service.placeDetail('')).rejects.toThrow(HttpException);
        try {
          await service.placeDetail('');
        } catch (err: any) {
          expect(err.getStatus()).toBe(HttpStatus.BAD_REQUEST);
          expect(err.message).toContain('refid không được để trống');
        }
      });

      it('should throw BAD_GATEWAY when placeDetail receives non-200 from VietMap', async () => {
        global.fetch = vi.fn().mockResolvedValue({
          ok: false,
          status: 500,
        } as any);

        await expect(service.placeDetail('valid_ref_id')).rejects.toThrow(HttpException);
        try {
          await service.placeDetail('valid_ref_id');
        } catch (err: any) {
          expect(err.getStatus()).toBe(HttpStatus.BAD_GATEWAY);
        }
      });
    });
  });

  // ==========================================================================
  // 3. Fallbacks when displayType is undefined vs 0 vs 2 vs 5
  // ==========================================================================
  describe('3. Parameter Fallbacks: undefined vs 0 vs 2 vs 5', () => {
    it('should default autocomplete to display_type=2 when displayType is undefined or 0', async () => {
      const urls: string[] = [];
      global.fetch = vi.fn().mockImplementation((url: string) => {
        urls.push(url);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve([]),
        } as any);
      });

      // undefined
      await service.autocomplete('QueryA', undefined, undefined, undefined, undefined, undefined);
      expect(urls[0]).toContain('display_type=2');

      // 0 (falsy numeric fallback String(displayType || 2))
      await service.autocomplete('QueryB', undefined, undefined, undefined, undefined, 0);
      expect(urls[1]).toContain('display_type=2');

      // 2 (explicit 2)
      await service.autocomplete('QueryC', undefined, undefined, undefined, undefined, 2);
      expect(urls[2]).toContain('display_type=2');

      // 5 (explicit 5)
      await service.autocomplete('QueryD', undefined, undefined, undefined, undefined, 5);
      expect(urls[3]).toContain('display_type=5');
    });

    it('should default reverseGeocode to display_type=2 when displayType is undefined or 0', async () => {
      const urls: string[] = [];
      global.fetch = vi.fn().mockImplementation((url: string) => {
        urls.push(url);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve([{ lat: 10.77, lng: 106.69 }]),
        } as any);
      });

      // undefined
      await service.reverseGeocode(10.77, 106.69, undefined);
      expect(urls[0]).toContain('display_type=2');

      // 0
      await service.reverseGeocode(10.77, 106.69, 0);
      expect(urls[1]).toContain('display_type=2');

      // 2
      await service.reverseGeocode(10.77, 106.69, 2);
      expect(urls[2]).toContain('display_type=2');

      // 5
      await service.reverseGeocode(10.77, 106.69, 5);
      expect(urls[3]).toContain('display_type=5');
    });

    it('should verify GeoController enforces default displayType=2 for omitted or empty DTO parameters', async () => {
      const serviceAutocompleteSpy = vi.spyOn(service, 'autocomplete').mockResolvedValue([]);
      const serviceReverseSpy = vi.spyOn(service, 'reverseGeocode').mockResolvedValue({
        address: '10.77, 106.69',
        lat: 10.77,
        lng: 106.69,
      });

      // Controller autocomplete without displayType
      await controller.autocomplete({ text: 'Thảo Cầm Viên' });
      expect(serviceAutocompleteSpy).toHaveBeenCalledWith('Thảo Cầm Viên', undefined, undefined, undefined, undefined, 2);

      // Controller autocomplete with explicit displayType=5
      await controller.autocomplete({ text: 'Thảo Cầm Viên', displayType: 5 });
      expect(serviceAutocompleteSpy).toHaveBeenCalledWith('Thảo Cầm Viên', undefined, undefined, undefined, undefined, 5);

      // Controller reverseGeocode without displayType
      await controller.reverseGeocode({ lat: 10.77, lng: 106.69 });
      expect(serviceReverseSpy).toHaveBeenCalledWith(10.77, 106.69, 2);

      // Controller reverseGeocode with explicit displayType=5
      await controller.reverseGeocode({ lat: 10.77, lng: 106.69, displayType: 5 });
      expect(serviceReverseSpy).toHaveBeenCalledWith(10.77, 106.69, 5);
    });
  });

  // ==========================================================================
  // 4. Autocomplete Circle Search with displayType=2
  // ==========================================================================
  describe('4. Autocomplete Circle Search with displayType=2', () => {
    it('should perform reverseGeocode with display_type=2, get street name, then execute circle search with display_type=2', async () => {
      const calledUrls: string[] = [];

      global.fetch = vi.fn().mockImplementation((url: string) => {
        calledUrls.push(url);
        if (url.includes('/reverse/v4')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve([
                {
                  lat: 10.7769,
                  lng: 106.7009,
                  name: 'Đồng Khởi',
                  address: 'Đồng Khởi, Phường Bến Nghé, Quận 1, Thành phố Hồ Chí Minh',
                  display: 'Đồng Khởi, Phường Bến Nghé, Quận 1, Thành phố Hồ Chí Minh',
                  city: 'Thành phố Hồ Chí Minh',
                  district: 'Quận 1',
                  ward: 'Phường Bến Nghé',
                },
              ]),
          } as any);
        } else if (url.includes('/autocomplete/v4')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve([
                {
                  ref_id: 'ref_dong_khoi_hotel',
                  name: 'Grand Hotel Saigon',
                  address: '8 Đồng Khởi, Phường Bến Nghé, Quận 1, Thành phố Hồ Chí Minh',
                  display: 'Grand Hotel Saigon, 8 Đồng Khởi, Phường Bến Nghé, Quận 1, Thành phố Hồ Chí Minh',
                },
              ]),
          } as any);
        }
        return Promise.reject(new Error(`Unhandled URL: ${url}`));
      });

      // Call autocomplete with empty text and circle parameters
      const results = await service.autocomplete('', undefined, undefined, '10.7769,106.7009', 500, 2);

      expect(calledUrls.length).toBe(2);

      // 1st request: reverse geocode with display_type=2
      expect(calledUrls[0]).toContain('/reverse/v4');
      expect(calledUrls[0]).toContain('display_type=2');
      expect(calledUrls[0]).toContain('lat=10.7769');
      expect(calledUrls[0]).toContain('lng=106.7009');

      // 2nd request: autocomplete with circle_center & circle_radius and display_type=2
      expect(calledUrls[1]).toContain('/autocomplete/v4');
      expect(calledUrls[1]).toContain('display_type=2');
      expect(calledUrls[1]).toContain('circle_center=10.7769%2C106.7009');
      expect(calledUrls[1]).toContain('circle_radius=500');

      expect(results.length).toBe(1);
      expect(results[0].refid).toBe('ref_dong_khoi_hotel');
      expect(results[0].name).toBe('Grand Hotel Saigon');
      expect(results[0].address).toContain('Quận 1');
    });
  });

  // ==========================================================================
  // 5. Place Detail Lookup Inheriting District from displayType=2 Autocomplete refid
  // ==========================================================================
  describe('5. Place Detail Lookup inheriting district from displayType=2 refid', () => {
    it('should complete the end-to-end chain from autocomplete(display_type=2) to placeDetail preserving district and ward', async () => {
      // Step A: Autocomplete returns a 3-level suggestion with ref_id
      const mockSuggestion = {
        ref_id: 'auto:vn_district_flow_123',
        name: 'Bệnh viện Chợ Rẫy',
        address: '201B Nguyễn Chí Thanh, Phường 12, Quận 5, Thành phố Hồ Chí Minh',
        display: 'Bệnh viện Chợ Rẫy, 201B Nguyễn Chí Thanh, Phường 12, Quận 5, Thành phố Hồ Chí Minh',
      };

      // Step B: PlaceDetail API returns matching old administrative hierarchy
      const mockDetail = {
        ref_id: 'auto:vn_district_flow_123',
        name: 'Bệnh viện Chợ Rẫy',
        display: 'Bệnh viện Chợ Rẫy, 201B Nguyễn Chí Thanh, Phường 12, Quận 5, Thành phố Hồ Chí Minh',
        address: '201B Nguyễn Chí Thanh, Phường 12, Quận 5, Thành phố Hồ Chí Minh',
        hs_num: '201B',
        street: 'Nguyễn Chí Thanh',
        city: 'Thành phố Hồ Chí Minh',
        district: 'Quận 5',
        ward: 'Phường 12',
        lat: 10.7578,
        lng: 106.6596,
      };

      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/autocomplete/v4')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve([mockSuggestion]),
          } as any);
        } else if (url.includes('/place/v4')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve(mockDetail),
          } as any);
        }
        return Promise.reject(new Error(`Unhandled URL: ${url}`));
      });

      // 1. Client searches autocomplete
      const suggestions = await service.autocomplete('Bệnh viện Chợ Rẫy', undefined, undefined, undefined, undefined, 2);
      expect(suggestions.length).toBe(1);
      const chosenRefId = suggestions[0].refid;
      expect(chosenRefId).toBe('auto:vn_district_flow_123');

      // 2. Client selects place and queries placeDetail
      const detail = await service.placeDetail(chosenRefId);
      expect(detail.refid).toBe(chosenRefId);
      expect(detail.lat).toBeCloseTo(10.7578, 4);
      expect(detail.lng).toBeCloseTo(106.6596, 4);

      // Verify old administrative fields (3 levels)
      expect(detail.city).toBe('Thành phố Hồ Chí Minh');
      expect(detail.district).toBe('Quận 5');
      expect(detail.ward).toBe('Phường 12');
      expect(detail.hs_num).toBe('201B');
      expect(detail.street).toBe('Nguyễn Chí Thanh');
    });
  });
});
