import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EnRouteMeetingPointService } from './en-route-meeting-point.service.js';

describe('EnRouteMeetingPointService (Gas Station On-Route Resolution + Fallbacks + Cache)', () => {
  let service: EnRouteMeetingPointService;
  let mockPrisma: any;
  let mockGeoService: any;

  beforeEach(() => {
    mockPrisma = {
      $queryRawUnsafe: vi.fn(),
    };
    mockGeoService = {
      searchPoiNearby: vi.fn(),
      placeDetail: vi.fn(),
      reverseGeocode: vi.fn(),
    };
    service = new EnRouteMeetingPointService(mockPrisma, mockGeoService);
  });

  it('picks the nearest ON-ROUTE Gas Station (<= 250m from route_line) and rejects off-route side-street stations', async () => {
    mockGeoService.searchPoiNearby.mockResolvedValueOnce([
      {
        refid: 'off_route_gas',
        name: 'Trạm Xăng Đường Nhánh',
        address: 'Đoàn Nguyễn Tuân, Bình Chánh',
        display: 'Trạm Xăng Đường Nhánh, Đoàn Nguyễn Tuân',
        distance: 0.4,
      },
      {
        refid: 'on_route_gas',
        name: 'Cây Xăng Quán Chuối',
        address: 'Quốc Lộ 1A, Xã Tân Quý Tây, Bình Chánh',
        display: 'Cây Xăng Quán Chuối, Quốc Lộ 1A',
        distance: 0.6,
      },
      {
        refid: 'on_route_gas_far',
        name: 'Trạm Xăng Dầu Vạn Lợi',
        address: 'D9/10 Quốc Lộ 1A, Bình Chánh',
        display: 'Trạm Xăng Dầu Vạn Lợi, Quốc Lộ 1A',
        distance: 1.5,
      },
    ]);

    mockGeoService.placeDetail.mockImplementation(async (refid: string) => {
      if (refid === 'off_route_gas') {
        return { refid, name: 'Trạm Xăng Đường Nhánh', address: 'Đoàn Nguyễn Tuân', lat: 10.67, lng: 106.59 };
      }
      if (refid === 'on_route_gas') {
        return { refid, name: 'Cây Xăng Quán Chuối', address: 'Quốc Lộ 1A, Bình Chánh', lat: 10.679, lng: 106.583 };
      }
      return { refid, name: 'Trạm Xăng Dầu Vạn Lợi', address: 'D9/10 QL1A', lat: 10.685, lng: 106.589 };
    });

    // PostGIS returns exact distance to route_line & passenger
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      { idx: 0, dist_to_route_m: 1200, dist_to_passenger_m: 350, route_fraction: 0.34 }, // OFF-ROUTE (>250m) -> rejected!
      { idx: 1, dist_to_route_m: 45, dist_to_passenger_m: 620, route_fraction: 0.35 },   // ON-ROUTE (45m) -> WINNER!
      { idx: 2, dist_to_route_m: 60, dist_to_passenger_m: 1450, route_fraction: 0.38 },  // ON-ROUTE but farther
    ]);

    const res = await service.resolveMeetingPoint({
      tripId: 101,
      passengerPoint: { lat: 10.675, lng: 106.586 },
      closestOnRoute: { lat: 10.678, lng: 106.582 },
      routeFraction: 0.35,
      role: 'PICKUP',
    });

    expect(res.meetingPointType).toBe('GAS_STATION');
    expect(res.name).toBe('Cây Xăng Quán Chuối');
    expect(res.lat).toBe(10.679);
    expect(res.lng).toBe(106.583);
    expect(res.walkDistanceMeters).toBe(620);
    expect(res.routeDistanceMeters).toBe(45);
    expect(res.routeFraction).toBe(0.35);

    // Calling again hits cache -> zero additional VietMap API calls!
    const cached = await service.resolveMeetingPoint({
      tripId: 101,
      passengerPoint: { lat: 10.675, lng: 106.586 },
      closestOnRoute: { lat: 10.678, lng: 106.582 },
      routeFraction: 0.35,
      role: 'PICKUP',
    });
    expect(cached.name).toBe('Cây Xăng Quán Chuối');
    expect(mockGeoService.searchPoiNearby).toHaveBeenCalledTimes(1);
  });

  it('supplements with "xăng dầu" query when cats=10009 returns < 3 items (Central Vietnam uncategorized stations)', async () => {
    mockGeoService.searchPoiNearby
      .mockResolvedValueOnce([]) // cats=10009 returned 0
      .mockResolvedValueOnce([
        {
          refid: 'song_lai',
          name: 'Cửa Hàng Xăng Dầu Sông Lai',
          address: 'QL1A, Điện Bàn, Quảng Nam',
          display: 'Cửa Hàng Xăng Dầu Sông Lai, QL1A',
          distance: 1.0,
        },
      ]);

    mockGeoService.placeDetail.mockResolvedValueOnce({
      refid: 'song_lai',
      name: 'Cửa Hàng Xăng Dầu Sông Lai',
      address: 'QL1A, Điện Bàn, Quảng Nam',
      lat: 15.881,
      lng: 108.286,
    });

    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      { idx: 0, dist_to_route_m: 80, dist_to_passenger_m: 980, route_fraction: 0.52 },
    ]);

    const res = await service.resolveMeetingPoint({
      tripId: 102,
      passengerPoint: { lat: 15.88, lng: 108.295 },
      closestOnRoute: { lat: 15.8801, lng: 108.285 },
      routeFraction: 0.52,
      role: 'DROPOFF',
    });

    expect(res.meetingPointType).toBe('GAS_STATION');
    expect(res.name).toBe('Cửa Hàng Xăng Dầu Sông Lai');
    expect(mockGeoService.searchPoiNearby).toHaveBeenCalledTimes(2);
  });

  it('rejects Gas Stations inside pickup_zone / dropoff_zone even if closer to route, and picks nearest outside-zone station to Passenger', async () => {
    mockGeoService.searchPoiNearby.mockResolvedValueOnce([
      {
        refid: 'inside_pickup_zone_gas',
        name: 'Trạm Xăng Dầu Tổng An Khương (363 Lê Văn Lương, Q7)',
        address: '363 Lê Văn Lương, Quận 7, TP.HCM',
        display: 'Trạm Xăng Dầu Tổng An Khương, Q7',
        distance: 0.2,
      },
      {
        refid: 'outside_enroute_gas',
        name: 'Trạm Xăng Dầu Anh Hiếu',
        address: 'Hùng Vương, Phước An, Nhơn Trạch, Đồng Nai',
        display: 'Trạm Xăng Dầu Anh Hiếu, Nhơn Trạch',
        distance: 0.8,
      },
      {
        refid: 'outside_enroute_gas_far',
        name: 'Cây Xăng Trường An 1',
        address: 'Phước An, Nhơn Trạch, Đồng Nai',
        display: 'Cây Xăng Trường An 1',
        distance: 1.9,
      },
    ]);

    mockGeoService.placeDetail.mockImplementation(async (refid: string) => {
      if (refid === 'inside_pickup_zone_gas') {
        return { refid, name: 'Trạm Xăng Dầu Tổng An Khương', address: '363 Lê Văn Lương, Q7', lat: 10.7401, lng: 106.7037 };
      }
      if (refid === 'outside_enroute_gas') {
        return { refid, name: 'Trạm Xăng Dầu Anh Hiếu', address: 'Hùng Vương, Nhơn Trạch', lat: 10.658, lng: 106.961 };
      }
      return { refid, name: 'Cây Xăng Trường An 1', address: 'Phước An, Nhơn Trạch', lat: 10.655, lng: 106.98 };
    });

    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      { idx: 0, dist_to_route_m: 15, dist_to_passenger_m: 500, route_fraction: 0.01, in_terminal_zone: true }, // INSIDE pickup_zone -> MUST REJECT!
      { idx: 1, dist_to_route_m: 50, dist_to_passenger_m: 6200, route_fraction: 0.48, in_terminal_zone: false }, // OUTSIDE zone & closest to passenger -> WINNER!
      { idx: 2, dist_to_route_m: 40, dist_to_passenger_m: 8100, route_fraction: 0.52, in_terminal_zone: false }, // Farther from passenger
    ]);

    const res = await service.resolveMeetingPoint({
      tripId: 19,
      passengerPoint: { lat: 10.728, lng: 106.885 },
      closestOnRoute: { lat: 10.672, lng: 106.876 },
      routeFraction: 0.38,
      role: 'PICKUP',
    });

    expect(res.meetingPointType).toBe('GAS_STATION');
    expect(res.name).toBe('Trạm Xăng Dầu Anh Hiếu');
    expect(res.walkDistanceMeters).toBe(6200);
    // Verify SQL filters using ST_Difference outside pickup_zone & dropoff_zone
    const sqlQuery = mockPrisma.$queryRawUnsafe.mock.calls[0][0] as string;
    expect(sqlQuery).toContain('ST_Difference');
    expect(sqlQuery).toContain('in_terminal_zone');
  });

  it('expands Gas Station search radius from 3km to 6km along en_route_geom when sparse highway has none within 3km', async () => {
    mockGeoService.searchPoiNearby
      .mockResolvedValueOnce([]) // 3km cats=10009
      .mockResolvedValueOnce([]) // 3km xăng dầu
      .mockResolvedValueOnce([
        {
          refid: 'highway_6km_gas',
          name: 'Trạm Xăng Dầu Phú Mỹ',
          address: 'QL51, Phú Mỹ, Bà Rịa - Vũng Tàu',
          display: 'Trạm Xăng Dầu Phú Mỹ',
          distance: 4.5,
        },
        { refid: 'h2', name: 'Trạm 2', address: 'QL51', display: 'Trạm 2', distance: 5.0 },
        { refid: 'h3', name: 'Trạm 3', address: 'QL51', display: 'Trạm 3', distance: 5.5 },
      ]);
    mockGeoService.placeDetail.mockResolvedValue({
      refid: 'highway_6km_gas',
      name: 'Trạm Xăng Dầu Phú Mỹ',
      address: 'QL51, Phú Mỹ, Bà Rịa - Vũng Tàu',
      lat: 10.619,
      lng: 107.095,
    });
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      { idx: 0, dist_to_route_m: 35, dist_to_passenger_m: 7400, route_fraction: 0.72, in_terminal_zone: false },
    ]);

    const res = await service.resolveMeetingPoint({
      tripId: 199,
      passengerPoint: { lat: 10.595, lng: 107.06 },
      closestOnRoute: { lat: 10.62, lng: 107.09 },
      routeFraction: 0.73,
      role: 'PICKUP',
    });

    expect(res.meetingPointType).toBe('GAS_STATION');
    expect(res.name).toBe('Trạm Xăng Dầu Phú Mỹ');
    expect(mockGeoService.searchPoiNearby).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ radiusM: 6000 }),
    );
  });

  it('falls back to REST_STOP on closed expressways when no gas station is found (3km + 6km), then ROUTE_PROJECTION with reverseGeocode', async () => {
    // 1. Test REST_STOP fallback (after 3km x2 + 6km x2 return 0)
    mockGeoService.searchPoiNearby
      .mockResolvedValueOnce([]) // 3km xăng cats=10009
      .mockResolvedValueOnce([]) // 3km xăng dầu
      .mockResolvedValueOnce([]) // 6km xăng cats=10009
      .mockResolvedValueOnce([]) // 6km xăng dầu
      .mockResolvedValueOnce([
        {
          refid: 'rest_1',
          name: 'Trạm Dừng Chân Long Thành',
          address: 'Cao tốc TP.HCM - Long Thành',
          display: 'Trạm Dừng Chân Long Thành',
          distance: 2.1,
        },
      ]);
    mockGeoService.placeDetail.mockResolvedValueOnce({
      refid: 'rest_1',
      name: 'Trạm Dừng Chân Long Thành',
      address: 'Cao tốc TP.HCM - Long Thành',
      lat: 10.795,
      lng: 107.07,
    });
    mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
      { idx: 0, dist_to_route_m: 50, dist_to_passenger_m: 2100, route_fraction: 0.44, in_terminal_zone: false },
    ]);

    const restRes = await service.resolveMeetingPoint({
      tripId: 103,
      passengerPoint: { lat: 10.8, lng: 107.08 },
      closestOnRoute: { lat: 10.7931, lng: 107.0685 },
      routeFraction: 0.44,
      role: 'PICKUP',
    });
    expect(restRes.meetingPointType).toBe('REST_STOP');
    expect(restRes.name).toBe('Trạm Dừng Chân Long Thành');

    // 2. Test ROUTE_PROJECTION fallback when even REST_STOP returns 0
    mockGeoService.searchPoiNearby
      .mockResolvedValueOnce([]) // 3km xăng
      .mockResolvedValueOnce([]) // 3km xăng dầu
      .mockResolvedValueOnce([]) // 6km xăng
      .mockResolvedValueOnce([]) // 6km xăng dầu
      .mockResolvedValueOnce([]); // REST_STOP
    mockGeoService.reverseGeocode.mockResolvedValueOnce({
      address: 'Quốc Lộ 51, Xã Long Phước, Long Thành, Đồng Nai',
      lat: 10.72,
      lng: 106.98,
    });

    const projRes = await service.resolveMeetingPoint({
      tripId: 104,
      passengerPoint: { lat: 10.725, lng: 106.99 },
      closestOnRoute: { lat: 10.72, lng: 106.98 },
      routeFraction: 0.61,
      fallbackWalkDistanceMeters: 1120,
      role: 'DROPOFF',
    });
    expect(projRes.meetingPointType).toBe('ROUTE_PROJECTION');
    expect(projRes.address).toContain('Quốc Lộ 51');
    expect(projRes.walkDistanceMeters).toBe(1120);
  });

  it('formats human-readable Vietnamese meeting point addresses cleanly', () => {
    const formatted = service.formatMeetingPointAddress(
      {
        lat: 10.7926,
        lng: 106.9531,
        name: 'Trạm Xăng Dầu Ngọc Minh Anh',
        address: 'Trường Chinh, Long Thành, Đồng Nai',
        meetingPointType: 'GAS_STATION',
        walkDistanceMeters: 1250,
        routeDistanceMeters: 30,
        routeFraction: 0.35,
      },
      'PICKUP',
    );
    expect(formatted).toContain('Trạm Xăng Dầu Ngọc Minh Anh');
    expect(formatted).toContain('Đón dọc tuyến');
    expect(formatted).toContain('1.3km');
  });

  describe('resolveMeetingPointPair — Full 4 Pickup × Dropoff Combinations & Collision Guard', () => {
    it('Case 1 (D2D + D2D): returns empty pair without calling VietMap POI', async () => {
      const pair = await service.resolveMeetingPointPair({
        fallbackPickupFraction: 0.02,
        fallbackDropoffFraction: 0.98,
      });
      expect(pair.pickup).toBeUndefined();
      expect(pair.dropoff).toBeUndefined();
      expect(mockGeoService.searchPoiNearby).not.toHaveBeenCalled();
    });

    it('Case 2 (EN_ROUTE Pickup + D2D Dropoff): resolves Gas Station for pickup only', async () => {
      mockGeoService.searchPoiNearby.mockResolvedValueOnce([
        { refid: 'g_p', name: 'Cây Xăng Long Thành', address: 'QL51, Long Thành', display: 'Cây Xăng Long Thành', distance: 0.5 },
        { refid: 'g_p2', name: 'Cây Xăng Số 2', address: 'QL51', display: 'Cây Xăng Số 2', distance: 1.0 },
        { refid: 'g_p3', name: 'Cây Xăng Số 3', address: 'QL51', display: 'Cây Xăng Số 3', distance: 1.5 },
      ]);
      mockGeoService.placeDetail.mockResolvedValue({
        refid: 'g_p',
        name: 'Cây Xăng Long Thành',
        address: 'QL51, Long Thành',
        lat: 10.79,
        lng: 106.95,
      });
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
        { idx: 0, dist_to_route_m: 35, dist_to_passenger_m: 500, route_fraction: 0.35 },
      ]);

      const pair = await service.resolveMeetingPointPair({
        pickupInput: {
          tripId: 201,
          passengerPoint: { lat: 10.785, lng: 106.955 },
          closestOnRoute: { lat: 10.79, lng: 106.95 },
          routeFraction: 0.35,
          role: 'PICKUP',
        },
        fallbackPickupFraction: 0.35,
        fallbackDropoffFraction: 0.96,
      });

      expect(pair.pickup?.meetingPointType).toBe('GAS_STATION');
      expect(pair.pickup?.name).toBe('Cây Xăng Long Thành');
      expect(pair.dropoff).toBeUndefined();
    });

    it('Case 3 (D2D Pickup + EN_ROUTE Dropoff): resolves Gas Station for dropoff only', async () => {
      mockGeoService.searchPoiNearby.mockResolvedValueOnce([
        { refid: 'g_d', name: 'Trạm Xăng Petrolimex Bà Rịa', address: 'QL51, Bà Rịa', display: 'Trạm Xăng Petrolimex Bà Rịa', distance: 0.4 },
        { refid: 'g_d2', name: 'Trạm Xăng 2', address: 'QL51', display: 'Trạm Xăng 2', distance: 0.9 },
        { refid: 'g_d3', name: 'Trạm Xăng 3', address: 'QL51', display: 'Trạm Xăng 3', distance: 1.4 },
      ]);
      mockGeoService.placeDetail.mockResolvedValue({
        refid: 'g_d',
        name: 'Trạm Xăng Petrolimex Bà Rịa',
        address: 'QL51, Bà Rịa',
        lat: 10.49,
        lng: 107.17,
      });
      mockPrisma.$queryRawUnsafe.mockResolvedValueOnce([
        { idx: 0, dist_to_route_m: 28, dist_to_passenger_m: 410, route_fraction: 0.72 },
      ]);

      const pair = await service.resolveMeetingPointPair({
        dropoffInput: {
          tripId: 202,
          passengerPoint: { lat: 10.493, lng: 107.173 },
          closestOnRoute: { lat: 10.49, lng: 107.17 },
          routeFraction: 0.72,
          role: 'DROPOFF',
        },
        fallbackPickupFraction: 0.04,
        fallbackDropoffFraction: 0.72,
      });

      expect(pair.pickup).toBeUndefined();
      expect(pair.dropoff?.meetingPointType).toBe('GAS_STATION');
      expect(pair.dropoff?.name).toBe('Trạm Xăng Petrolimex Bà Rịa');
    });

    it('Case 4a (EN_ROUTE Pickup + EN_ROUTE Dropoff): resolves distinct Gas Stations for BOTH ends when pFrac < dFrac', async () => {
      const spy = vi.spyOn(service, 'resolveMeetingPoint');
      spy
        .mockResolvedValueOnce({
          lat: 10.79,
          lng: 106.95,
          name: 'Trạm Xăng Long Thành',
          address: 'QL51, Long Thành',
          meetingPointType: 'GAS_STATION',
          walkDistanceMeters: 520,
          routeDistanceMeters: 30,
          routeFraction: 0.35,
        })
        .mockResolvedValueOnce({
          lat: 10.49,
          lng: 107.17,
          name: 'Trạm Xăng Bà Rịa',
          address: 'QL51, Bà Rịa',
          meetingPointType: 'GAS_STATION',
          walkDistanceMeters: 640,
          routeDistanceMeters: 40,
          routeFraction: 0.72,
        });

      const pair = await service.resolveMeetingPointPair({
        pickupInput: {
          tripId: 203,
          passengerPoint: { lat: 10.785, lng: 106.955 },
          closestOnRoute: { lat: 10.79, lng: 106.95 },
          routeFraction: 0.35,
          role: 'PICKUP',
        },
        dropoffInput: {
          tripId: 203,
          passengerPoint: { lat: 10.495, lng: 107.175 },
          closestOnRoute: { lat: 10.49, lng: 107.17 },
          routeFraction: 0.72,
          role: 'DROPOFF',
        },
        fallbackPickupFraction: 0.35,
        fallbackDropoffFraction: 0.72,
      });

      expect(pair.pickup?.meetingPointType).toBe('GAS_STATION');
      expect(pair.pickup?.name).toBe('Trạm Xăng Long Thành');
      expect(pair.dropoff?.meetingPointType).toBe('GAS_STATION');
      expect(pair.dropoff?.name).toBe('Trạm Xăng Bà Rịa');
      expect(pair.pickup!.routeFraction).toBeLessThan(pair.dropoff!.routeFraction);
    });

    it('Case 4b (EN_ROUTE + EN_ROUTE same-gas-station collision): keeps pickup Gas Station and safely falls back dropoff to ROUTE_PROJECTION preserving pFrac < dFrac', async () => {
      const spy = vi.spyOn(service, 'resolveMeetingPoint');
      spy
        .mockResolvedValueOnce({
          lat: 10.65,
          lng: 107.01,
          name: 'Trạm Xăng Trung Tâm',
          address: 'QL51, Phú Mỹ',
          meetingPointType: 'GAS_STATION',
          walkDistanceMeters: 400,
          routeDistanceMeters: 25,
          routeFraction: 0.50, // both snapped to 0.50!
        })
        .mockResolvedValueOnce({
          lat: 10.65,
          lng: 107.01,
          name: 'Trạm Xăng Trung Tâm',
          address: 'QL51, Phú Mỹ',
          meetingPointType: 'GAS_STATION',
          walkDistanceMeters: 450,
          routeDistanceMeters: 25,
          routeFraction: 0.50, // collision!
        });
      mockGeoService.reverseGeocode.mockResolvedValueOnce({
        address: 'QL51, Tân Thành, Bà Rịa',
        lat: 10.62,
        lng: 107.04,
      });

      const pair = await service.resolveMeetingPointPair({
        pickupInput: {
          tripId: 204,
          passengerPoint: { lat: 10.652, lng: 107.012 },
          closestOnRoute: { lat: 10.65, lng: 107.01 },
          routeFraction: 0.48,
          role: 'PICKUP',
        },
        dropoffInput: {
          tripId: 204,
          passengerPoint: { lat: 10.622, lng: 107.042 },
          closestOnRoute: { lat: 10.62, lng: 107.04 },
          routeFraction: 0.55,
          fallbackWalkDistanceMeters: 310,
          role: 'DROPOFF',
        },
        fallbackPickupFraction: 0.48,
        fallbackDropoffFraction: 0.55,
      });

      expect(pair.pickup?.meetingPointType).toBe('GAS_STATION');
      expect(pair.dropoff?.meetingPointType).toBe('ROUTE_PROJECTION');
      expect(pair.dropoff?.address).toContain('QL51, Tân Thành');
      expect(pair.pickup!.routeFraction).toBeLessThan(pair.dropoff!.routeFraction);
    });
  });
});
