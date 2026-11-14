import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';
import { VietMapRoutingProvider } from './vietmap-routing.provider.js';
import { TripPublishService } from '../../trip-publish/trip-publish.service.js';
import { RouteCalculatorService } from '../../trip-publish/route-calculator.service.js';
import { LatLng } from '../interfaces/types.js';

describe('Route Stress & Adversarial Empirical Harness (Challenger Suite)', () => {
  let provider: VietMapRoutingProvider;
  let tripPublishService: TripPublishService;
  let routeCalc: RouteCalculatorService;
  let mockPrisma: any;
  let mockPostgis: any;
  let mockIsochrone: any;
  let mockSysConfig: any;

  beforeEach(() => {
    const config = new ConfigService({
      VIETMAP_API_KEY: 'stress-test-api-key',
    });
    provider = new VietMapRoutingProvider(config);
    routeCalc = new RouteCalculatorService();

    mockPrisma = {
      trip: {
        create: vi.fn().mockResolvedValue({ id: 999 }),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      routeDetail: {
        create: vi.fn().mockResolvedValue({ id: 100 }),
      },
      routeStop: {
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      vehicle: {
        findFirst: vi.fn().mockResolvedValue({ id: 1, driverId: 10, isActive: true }),
      },
    };

    mockPostgis = {
      calcDistanceMeters: vi.fn(),
      updateTripGeometries: vi.fn().mockResolvedValue(true),
    };

    mockIsochrone = {
      getIsochronePolygon: vi.fn().mockResolvedValue({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: {
              type: 'Polygon',
              coordinates: [[[106.7, 10.7], [106.8, 10.7], [106.8, 10.8], [106.7, 10.8], [106.7, 10.7]]],
            },
            properties: {},
          },
        ],
      }),
    };

    mockSysConfig = {
      getNumber: vi.fn().mockImplementation((key: string) => {
        if (key === 'DELTA_A_FACTOR') return Promise.resolve(1.0);
        if (key === 'H_A_MIN') return Promise.resolve(45);
        if (key === 'H_A_FACTOR') return Promise.resolve(3);
        return Promise.resolve(1);
      }),
    };

    tripPublishService = new TripPublishService(
      mockPrisma,
      mockPostgis,
      mockIsochrone,
      provider,
      routeCalc,
      mockSysConfig,
    );

    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. Identical coordinates
  // =========================================================================
  describe('1. Identical coordinates rejection', () => {
    it('1.1: Exact identical coordinates (10.7712, 106.7231) -> (10.7712, 106.7231) must throw BadRequestException', async () => {
      await expect(
        tripPublishService.getRouteOptions({
          originLat: 10.7712,
          originLng: 106.7231,
          destinationLat: 10.7712,
          destinationLng: 106.7231,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('1.2: Epsilon difference (< 0.0001) identical coordinates must throw BadRequestException', async () => {
      // Delta: lat diff = 0.00003, lng diff = 0.00004
      await expect(
        tripPublishService.getRouteOptions({
          originLat: 10.77120,
          originLng: 106.72310,
          destinationLat: 10.77123,
          destinationLng: 106.72314,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('1.3: Origin (0, 0) to Destination (0, 0) must throw BadRequestException', async () => {
      await expect(
        tripPublishService.getRouteOptions({
          originLat: 0,
          originLng: 0,
          destinationLat: 0,
          destinationLng: 0,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('1.4: Inverted latitude/longitude (10.7712, 106.7231) -> (106.7231, 10.7712) are non-identical', async () => {
      // Swapped coords represent ~11,000 km distance across the globe, NOT identical
      vi.spyOn(provider, 'route').mockResolvedValueOnce({
        polyline: 'sample_polyline',
        durationSec: 36000,
        distanceM: 11000000,
        legs: [],
      });

      const res = await tripPublishService.getRouteOptions({
        originLat: 10.7712,
        originLng: 106.7231,
        destinationLat: 106.7231,
        destinationLng: 10.7712,
      });

      expect(res).toHaveLength(1);
      expect(res[0].distanceM).toBe(11000000);
    });
  });

  // =========================================================================
  // 2. Micro-distance (<100m)
  // =========================================================================
  describe('2. Micro-distance (<100m) rejection', () => {
    it('2.1: Micro-distance ~7m must throw BadRequestException', async () => {
      // 0.00006 deg lat is ~6.6 meters
      await expect(
        tripPublishService.getRouteOptions({
          originLat: 10.77120,
          originLng: 106.72310,
          destinationLat: 10.77126,
          destinationLng: 106.72310,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('2.2: Micro-distance ~50m must throw BadRequestException', async () => {
      // Delta ~0.00045 deg lat is ~50 meters
      await expect(
        tripPublishService.getRouteOptions({
          originLat: 10.77120,
          originLng: 106.72310,
          destinationLat: 10.77165,
          destinationLng: 106.72310,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('2.3: Micro-distance ~95m must throw BadRequestException', async () => {
      // Delta ~0.00085 deg lat is ~94.5 meters (< 100m)
      await expect(
        tripPublishService.getRouteOptions({
          originLat: 10.77120,
          originLng: 106.72310,
          destinationLat: 10.77205,
          destinationLng: 106.72310,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('2.4: Boundary condition: Distance >= 100m (~150m) passes validation and queries provider', async () => {
      // Delta ~0.0014 deg lat is ~155 meters (> 100m)
      vi.spyOn(provider, 'route').mockResolvedValueOnce({
        polyline: 'sample_polyline_150m',
        durationSec: 60,
        distanceM: 155,
        legs: [],
      });

      const res = await tripPublishService.getRouteOptions({
        originLat: 10.77120,
        originLng: 106.72310,
        destinationLat: 10.77260,
        destinationLng: 106.72310,
      });

      expect(res).toHaveLength(1);
      expect(res[0].distanceM).toBe(155);
      expect(provider.route).toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 3. Short trips (<20km vs >=20km)
  // =========================================================================
  describe('3. Short trips (<20km vs >=20km) business rule', () => {
    const baseDto: any = {
      originAddress: 'Điểm A',
      originLat: 10.7712,
      originLng: 106.7231,
      destinationAddress: 'Điểm B',
      destinationLat: 10.8500,
      destinationLng: 106.7800,
      encodedPolyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
      routeDistanceM: 50000,
      routeDurationSec: 3600,
      departureTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      vehicleId: 1,
      pickupTimeLimitMin: 15,
      dropoffTimeLimitMin: 15,
      seatsOffered: 3,
      pricePerSeat: 100000,
      optimizationMode: 'BALANCED',
    };

    it('3.1: 5km intra-district trip is rejected with BadRequestException', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValueOnce(5000); // 5km < 20km

      await expect(tripPublishService.createTrip(10, baseDto)).rejects.toThrow(BadRequestException);
    });

    it('3.2: 15km suburban trip is rejected with BadRequestException', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValueOnce(15000); // 15km < 20km

      await expect(tripPublishService.createTrip(10, baseDto)).rejects.toThrow(BadRequestException);
    });

    it('3.3: 19.9km threshold edge case is rejected with BadRequestException', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValueOnce(19900); // 19.9km < 20km

      await expect(tripPublishService.createTrip(10, baseDto)).rejects.toThrow(BadRequestException);
    });

    it('3.4: 20.1km threshold edge case passes distance check', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValueOnce(20100); // 20.1km >= 20km

      const res = await tripPublishService.createTrip(10, baseDto);
      expect(res.status).toBe('OPEN_FOR_BOOKING');
    });

    it('3.5: 60km inter-provincial trip (Tam Ky -> Da Nang) passes distance check', async () => {
      mockPostgis.calcDistanceMeters.mockResolvedValueOnce(60000);

      const res = await tripPublishService.createTrip(10, {
        ...baseDto,
        originAddress: 'Tam Kỳ',
        destinationAddress: 'Đà Nẵng',
      });
      expect(res.status).toBe('OPEN_FOR_BOOKING');
    });
  });

  // =========================================================================
  // 4. Large inter-provincial routes
  // =========================================================================
  describe('4. Large inter-provincial routes simulation', () => {
    it('4.1: HCM (10.7712, 106.7231) to Vung Tau (10.3456, 107.0891)', async () => {
      // Mock VietMap Route v4 response for HCM -> Vung Tau (~90km)
      const mockHcmVt = {
        paths: [
          {
            points: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
            duration: 6480, // 1h48m in sec
            distance_meters: 92500, // 92.5km
            has_toll: true,
            has_congestion: false,
            legs: [{ duration: 6480, distance_meters: 92500 }],
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockHcmVt,
      } as any);

      const waypoints: LatLng[] = [
        { lat: 10.7712, lng: 106.7231 },
        { lat: 10.3456, lng: 107.0891 },
      ];

      const res = await provider.route(waypoints, 'car');
      expect(res.distanceM).toBe(92500);
      expect(res.durationSec).toBe(6480);
      expect(res.hasToll).toBe(true);
      expect(res.polyline.length).toBeGreaterThan(0);
    });

    it('4.2: Hanoi (21.0285, 105.8542) to Hai Phong (20.8449, 106.6881)', async () => {
      // Mock VietMap Route v4 response for Hanoi -> Hai Phong (~120km via 5B Expressway)
      const mockHnHp = {
        paths: [
          {
            points: 'mock_hanoi_haiphong_polyline_5b',
            duration: 5400, // 1h30m in sec
            distance_meters: 118000, // 118km
            has_toll: true,
            has_congestion: false,
            legs: [{ duration: 5400, distance_meters: 118000 }],
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockHnHp,
      } as any);

      const waypoints: LatLng[] = [
        { lat: 21.0285, lng: 105.8542 },
        { lat: 20.8449, lng: 106.6881 },
      ];

      const res = await provider.route(waypoints, 'car');
      expect(res.distanceM).toBe(118000);
      expect(res.durationSec).toBe(5400);
      expect(res.hasToll).toBe(true);
    });

    it('4.3: Da Nang (16.0544, 108.2022) to Hue (16.4637, 107.5909)', async () => {
      // Mock VietMap Route v4 response for Da Nang -> Hue (~98km via Hai Van Tunnel)
      const mockDnHue = {
        paths: [
          {
            points: 'mock_danang_hue_polyline_haivan',
            duration: 6300, // 1h45m in sec
            distance_meters: 98000,
            has_toll: true,
            has_congestion: false,
            legs: [{ duration: 6300, distance_meters: 98000 }],
          },
        ],
      };

      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => mockDnHue,
      } as any);

      const waypoints: LatLng[] = [
        { lat: 16.0544, lng: 108.2022 },
        { lat: 16.4637, lng: 107.5909 },
      ];

      const res = await provider.route(waypoints, 'car');
      expect(res.distanceM).toBe(98000);
      expect(res.durationSec).toBe(6300);
    });

    it('4.4: Inter-provincial exit/entry point calculation and highway EK extraction', () => {
      // Polyline with 5 points representing Quang Ngai -> Da Nang (~130km)
      const polylinePoints: LatLng[] = [
        { lat: 15.1200, lng: 108.7900 }, // Origin A (Quang Ngai)
        { lat: 15.2800, lng: 108.6500 }, // Exit X
        { lat: 15.5600, lng: 108.4800 }, // Mid highway (Tam Ky)
        { lat: 15.9800, lng: 108.2500 }, // Entry Y
        { lat: 16.0600, lng: 108.2200 }, // Destination B (Da Nang)
      ];

      const totalDurationSec = 7200; // 2 hours
      const pickupTimeLimitMin = 20; // 20m exit
      const dropoffTimeLimitMin = 20; // 20m entry

      const exitEntry = routeCalc.calculateExitEntryPoints(
        polylinePoints,
        totalDurationSec,
        pickupTimeLimitMin,
        dropoffTimeLimitMin,
      );

      // Exit point X should be near origin
      expect(exitEntry.exitLat).toBeGreaterThan(15.12);
      expect(exitEntry.exitLat).toBeLessThan(15.60);

      // Entry point Y should be near destination
      expect(exitEntry.entryLat).toBeGreaterThan(15.60);
      expect(exitEntry.entryLat).toBeLessThanOrEqual(16.06);

      // Highway segment between X and Y must be extracted
      const highwaySeg = routeCalc.extractHighwaySegment(
        polylinePoints,
        { lat: exitEntry.exitLat, lng: exitEntry.exitLng },
        { lat: exitEntry.entryLat, lng: exitEntry.entryLng },
      );

      expect(highwaySeg).not.toBeNull();
      expect(typeof highwaySeg).toBe('string');
      expect(highwaySeg!.length).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // 5. Data format variations
  // =========================================================================
  describe('5. Data format variations in VietMap responses', () => {
    const waypoints: LatLng[] = [
      { lat: 10.7712, lng: 106.7231 },
      { lat: 10.3456, lng: 107.0891 },
    ];

    it('5.1: Handles duration (sec) and distance_meters (VietMap Route v4 spec)', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          paths: [
            {
              points: 'v4_polyline',
              duration: 3600,
              distance_meters: 45000,
              legs: [{ duration: 3600, distance_meters: 45000 }],
            },
          ],
        }),
      } as any);

      const res = await provider.route(waypoints, 'car');
      expect(res.durationSec).toBe(3600);
      expect(res.distanceM).toBe(45000);
    });

    it('5.2: Handles time (ms) and distance (VietMap Route v3 spec)', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          paths: [
            {
              points: 'v3_polyline',
              time: 5400000, // 5400s in ms
              distance: 65000,
              legs: [{ time: 5400000, distance: 65000 }],
            },
          ],
        }),
      } as any);

      const res = await provider.route(waypoints, 'car');
      expect(res.durationSec).toBe(5400);
      expect(res.distanceM).toBe(65000);
    });

    it('5.3: Prioritizes duration over time when both are present', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          paths: [
            {
              points: 'dual_fields_polyline',
              duration: 1800, // 1800s
              time: 99999999, // Should be ignored in favor of duration
              distance: 30000,
              distance_meters: 30000,
            },
          ],
        }),
      } as any);

      const res = await provider.route(waypoints, 'car');
      expect(res.durationSec).toBe(1800);
    });

    it('5.4: Handles string numbers safely ("3600" and "50000")', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          paths: [
            {
              points: 'string_numbers_polyline',
              duration: '3600',
              distance_meters: '50000',
              legs: [{ duration: '3600', distance_meters: '50000' }],
            },
          ],
        }),
      } as any);

      const res = await provider.route(waypoints, 'car');
      expect(res.durationSec).toBe(3600);
      expect(res.distanceM).toBe(50000);
    });

    it('5.5: Handles floating point duration/distance with Math.round', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          paths: [
            {
              points: 'float_polyline',
              duration: 3600.75,
              distance_meters: 45000.4,
              legs: [{ duration: 3600.75, distance_meters: 45000.4 }],
            },
          ],
        }),
      } as any);

      const res = await provider.route(waypoints, 'car');
      expect(res.durationSec).toBe(3601);
      expect(res.distanceM).toBe(45000);
    });

    it('5.6: Handles empty legs array by falling back to primary leg', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          paths: [
            {
              points: 'no_legs_polyline',
              duration: 2400,
              distance_meters: 25000,
              legs: [],
            },
          ],
        }),
      } as any);

      const res = await provider.route(waypoints, 'car');
      expect(res.legs).toHaveLength(1);
      expect(res.legs[0].durationSec).toBe(2400);
      expect(res.legs[0].distanceM).toBe(25000);
    });
  });

  // =========================================================================
  // 6. Resilient Fallback Mechanics
  // =========================================================================
  describe('6. Resilient Fallback when VietMap API Fails', () => {
    const waypoints: LatLng[] = [
      { lat: 10.7712, lng: 106.7231 }, // HCM
      { lat: 10.3456, lng: 107.0891 }, // Vung Tau (~70km Haversine)
    ];

    it('6.1: Complete Network Error (ENOTFOUND / fetch failed) activates approximate fallback', async () => {
      vi.spyOn(global, 'fetch').mockRejectedValue(new Error('fetch failed: ENOTFOUND maps.vietmap.vn'));

      const res = await provider.route(waypoints, 'car');
      expect(res.distanceM).toBeGreaterThan(60000);
      expect(res.durationSec).toBeGreaterThan(3000);
      expect(res.polyline.length).toBeGreaterThan(0);
      expect(res.legs.length).toBe(1);
    });

    it('6.2: HTTP 500 / 502 / 503 Server Error triggers approximate fallback', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
      } as any);

      const res = await provider.route(waypoints, 'car');
      expect(res.distanceM).toBeGreaterThan(60000);
      expect(res.durationSec).toBeGreaterThan(3000);
      expect(res.polyline.length).toBeGreaterThan(0);
    });

    it('6.3: HTTP 401 / 403 Unauthorized / Forbidden triggers approximate fallback', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: false,
        status: 401,
        statusText: 'Unauthorized - Invalid API Key',
      } as any);

      const res = await provider.route(waypoints, 'car');
      expect(res.distanceM).toBeGreaterThan(60000);
      expect(res.durationSec).toBeGreaterThan(3000);
      expect(res.polyline.length).toBeGreaterThan(0);
    });

    it('6.4: Empty paths array { paths: [] } in v4 and v3 triggers approximate fallback', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({ paths: [] }),
      } as any);

      const res = await provider.route(waypoints, 'car');
      expect(res.distanceM).toBeGreaterThan(60000);
      expect(res.durationSec).toBeGreaterThan(3000);
      expect(res.polyline.length).toBeGreaterThan(0);
    });

    it('6.5: Malformed non-JSON response triggers approximate fallback', async () => {
      vi.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON at position 0');
        },
      } as any);

      const res = await provider.route(waypoints, 'car');
      expect(res.distanceM).toBeGreaterThan(60000);
      expect(res.durationSec).toBeGreaterThan(3000);
      expect(res.polyline.length).toBeGreaterThan(0);
    });

    it('6.6: Fallback polyline encodes waypoints accurately', () => {
      // In approximateRouteFallback, waypoints are encoded
      const points: LatLng[] = [
        { lat: 10.7712, lng: 106.7231 },
        { lat: 10.3456, lng: 107.0891 },
      ];
      const encoded = routeCalc.encodePolyline(points);
      const decoded = routeCalc.decodePolyline(encoded);

      expect(decoded).toHaveLength(2);
      expect(decoded[0].lat).toBeCloseTo(10.7712, 4);
      expect(decoded[0].lng).toBeCloseTo(106.7231, 4);
      expect(decoded[1].lat).toBeCloseTo(10.3456, 4);
      expect(decoded[1].lng).toBeCloseTo(107.0891, 4);
    });
  });

  // =========================================================================
  // 7. Polyline decode safety
  // =========================================================================
  describe('7. Polyline decode safety & corrupted input handling', () => {
    it('7.1: Empty polyline string returns empty array', () => {
      expect(routeCalc.decodePolyline('')).toEqual([]);
    });

    it('7.2: Corrupted non-ASCII and symbol string does not crash or loop infinitely', () => {
      const corruptInputs = [
        '!@#$%^&*()_+',
        '~~~corrupted~~~',
        'abc',
        '???',
        '\x00\x01\x02\x03',
        '1234567890',
      ];

      for (const input of corruptInputs) {
        expect(() => {
          const res = routeCalc.decodePolyline(input);
          expect(Array.isArray(res)).toBe(true);
        }).not.toThrow();
      }
    });

    it('7.3: Truncated polyline terminated mid-varint safely finishes', () => {
      const valid = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
      const truncated = valid.substring(0, 7); // Cut in the middle
      expect(() => {
        const res = routeCalc.decodePolyline(truncated);
        expect(Array.isArray(res)).toBe(true);
      }).not.toThrow();
    });

    it('7.4: Frontend multi-format coordinate normalization logic', () => {
      // Replicate Step2RouteGrab coordinate normalization
      const normalizeCoords = (polyData: any): [number, number][] => {
        if (!polyData) return [];
        if (Array.isArray(polyData)) {
          return polyData.map((pt: any) => {
            if (Array.isArray(pt)) {
              // Chuẩn [lng, lat]: nếu pt[0] > 50 (Việt Nam lng ~102-110, lat ~8-24)
              return (pt[0] > 50 ? [pt[0], pt[1]] : [pt[1], pt[0]]) as [number, number];
            }
            if (pt && typeof pt === 'object' && 'lat' in pt && 'lng' in pt) {
              return [pt.lng, pt.lat] as [number, number];
            }
            return pt;
          });
        }
        if (typeof polyData === 'string') {
          try {
            const decoded = routeCalc.decodePolyline(polyData);
            return decoded.map((p) => [p.lng, p.lat] as [number, number]);
          } catch {
            return [];
          }
        }
        return [];
      };

      // Variant A: Array of [lng, lat] (GeoJSON standard)
      const geoJsonArray = [[106.7231, 10.7712], [107.0891, 10.3456]];
      expect(normalizeCoords(geoJsonArray)).toEqual([[106.7231, 10.7712], [107.0891, 10.3456]]);

      // Variant B: Array of [lat, lng] (Inverted standard)
      const latLngArray = [[10.7712, 106.7231], [10.3456, 107.0891]];
      expect(normalizeCoords(latLngArray)).toEqual([[106.7231, 10.7712], [107.0891, 10.3456]]);

      // Variant C: Array of objects { lat, lng }
      const objArray = [{ lat: 10.7712, lng: 106.7231 }, { lat: 10.3456, lng: 107.0891 }];
      expect(normalizeCoords(objArray)).toEqual([[106.7231, 10.7712], [107.0891, 10.3456]]);

      // Variant D: Encoded string
      const strEncoded = routeCalc.encodePolyline([{ lat: 10.7712, lng: 106.7231 }, { lat: 10.3456, lng: 107.0891 }]);
      const resFromStr = normalizeCoords(strEncoded);
      expect(resFromStr).toHaveLength(2);
      expect(resFromStr[0][0]).toBeCloseTo(106.7231, 4);
      expect(resFromStr[0][1]).toBeCloseTo(10.7712, 4);

      // Variant E: Corrupted string
      expect(normalizeCoords('')).toEqual([]);
      expect(normalizeCoords(null)).toEqual([]);
      expect(normalizeCoords(undefined)).toEqual([]);
    });

    it('7.5: Scale stress: 5,000 points polyline encodes & decodes without stack overflow', () => {
      const largePoints: LatLng[] = [];
      let curLat = 10.0;
      let curLng = 106.0;
      for (let i = 0; i < 5000; i++) {
        curLat += 0.001;
        curLng += 0.001;
        largePoints.push({ lat: Number(curLat.toFixed(5)), lng: Number(curLng.toFixed(5)) });
      }

      const start = Date.now();
      const encoded = routeCalc.encodePolyline(largePoints);
      const decoded = routeCalc.decodePolyline(encoded);
      const elapsed = Date.now() - start;

      expect(decoded.length).toBe(5000);
      expect(decoded[0].lat).toBeCloseTo(10.001, 4);
      expect(decoded[4999].lat).toBeCloseTo(curLat, 4);
      expect(elapsed).toBeLessThan(500); // Must be fast (< 500ms for 5,000 points)
    });

    it('7.6: polylineToGeoJson on empty and corrupted polylines returns valid GeoJSON LineString', () => {
      const geoEmpty = JSON.parse(routeCalc.polylineToGeoJson(''));
      expect(geoEmpty.type).toBe('LineString');
      expect(geoEmpty.coordinates).toEqual([]);

      const geoCorrupt = JSON.parse(routeCalc.polylineToGeoJson('!@#$'));
      expect(geoCorrupt.type).toBe('LineString');
      expect(Array.isArray(geoCorrupt.coordinates)).toBe(true);
    });

    it('7.7: extractHighwaySegment on reversed points or micro-distance returns null', () => {
      const multiSegmentPoints = [
        { lat: 10.0, lng: 106.0 }, // 0
        { lat: 10.2, lng: 106.2 }, // 1
        { lat: 10.5, lng: 106.5 }, // 2
        { lat: 10.8, lng: 106.8 }, // 3
        { lat: 11.0, lng: 107.0 }, // 4
      ];

      // E and K separated by only 5 meters (< 50m)
      const microE = { lat: 10.20000, lng: 106.20000 };
      const microK = { lat: 10.20004, lng: 106.20004 };
      expect(routeCalc.extractHighwaySegment(multiSegmentPoints, microE, microK)).toBeNull();

      // Reversed: exitIdx (segment 3) > entryIdx (segment 0)
      const revE = { lat: 10.9, lng: 106.9 }; // segment 3
      const revK = { lat: 10.1, lng: 106.1 }; // segment 0
      expect(routeCalc.extractHighwaySegment(multiSegmentPoints, revE, revK)).toBeNull();
    });
  });
});
