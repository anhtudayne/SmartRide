/**
 * Unit tests — RouteCalculatorService
 *
 * - Decode/Encode polyline roundtrip
 * - Tính X, Y cho tuyến mẫu
 * - Edge cases: T_A + T_B > tổng thời gian
 */

import { RouteCalculatorService } from './route-calculator.service.js';

describe('RouteCalculatorService', () => {
  let service: RouteCalculatorService;

  beforeEach(() => {
    service = new RouteCalculatorService();
  });

  describe('decodePolyline', () => {
    it('should decode a simple encoded polyline', () => {
      // TP.HCM (10.7769, 106.7009) → Đà Lạt approx (11.9404, 108.4583)
      const points = [
        { lat: 10.7769, lng: 106.7009 },
        { lat: 11.3, lng: 107.5 },
        { lat: 11.9404, lng: 108.4583 },
      ];
      const encoded = service.encodePolyline(points);
      const decoded = service.decodePolyline(encoded);

      expect(decoded.length).toBe(3);
      expect(decoded[0].lat).toBeCloseTo(10.7769, 4);
      expect(decoded[0].lng).toBeCloseTo(106.7009, 4);
      expect(decoded[2].lat).toBeCloseTo(11.9404, 4);
      expect(decoded[2].lng).toBeCloseTo(108.4583, 4);
    });
  });

  describe('calculateExitEntryPoints', () => {
    const samplePoints = [
      { lat: 10.776, lng: 106.700 }, // A (TP.HCM)
      { lat: 10.900, lng: 107.000 },
      { lat: 11.100, lng: 107.500 },
      { lat: 11.400, lng: 108.000 },
      { lat: 11.940, lng: 108.458 }, // B (Đà Lạt)
    ];
    const totalDurationSec = 6 * 3600; // 6 giờ lái xe

    it('should place X after A and Y before B', () => {
      const result = service.calculateExitEntryPoints(
        samplePoints,
        totalDurationSec,
        20, // T_A = 20 phút
        20, // T_B = 20 phút
      );

      // X phải gần A hơn B
      expect(result.exitLat).toBeGreaterThanOrEqual(samplePoints[0].lat);
      expect(result.exitLat).toBeLessThan(samplePoints[4].lat);

      // Y phải gần B hơn A
      expect(result.entryLat).toBeGreaterThan(samplePoints[0].lat);
      expect(result.entryLat).toBeLessThanOrEqual(samplePoints[4].lat);

      // X phải "trước" Y (gần A hơn)
      expect(result.exitLat).toBeLessThan(result.entryLat);
    });

    it('should return midpoint when T_A + T_B > total duration', () => {
      const result = service.calculateExitEntryPoints(
        samplePoints,
        totalDurationSec,
        200, // T_A = 200 phút (vượt quá tổng)
        200, // T_B = 200 phút (vượt quá tổng)
      );

      // Khi vượt → X = Y = trung điểm
      expect(result.exitLat).toBeCloseTo(result.entryLat, 4);
      expect(result.exitLng).toBeCloseTo(result.entryLng, 4);
    });

    it('should handle 2-point polyline', () => {
      const twoPoints = [
        { lat: 10.0, lng: 106.0 },
        { lat: 11.0, lng: 107.0 },
      ];

      const result = service.calculateExitEntryPoints(twoPoints, 3600, 10, 10);

      expect(result.exitLat).toBeGreaterThanOrEqual(10.0);
      expect(result.entryLat).toBeLessThanOrEqual(11.0);
    });
  });

  describe('polylineToGeoJson', () => {
    it('should produce valid GeoJSON LineString', () => {
      const points = [
        { lat: 10.0, lng: 106.0 },
        { lat: 11.0, lng: 107.0 },
      ];
      const encoded = service.encodePolyline(points);
      const geoJson = service.polylineToGeoJson(encoded);
      const parsed = JSON.parse(geoJson);

      expect(parsed.type).toBe('LineString');
      expect(parsed.coordinates).toHaveLength(2);
      expect(parsed.coordinates[0]).toEqual([106.0, 10.0]); // [lng, lat]
      expect(parsed.coordinates[1]).toEqual([107.0, 11.0]);
    });
  });

  describe('extractHighwaySegment', () => {
    const routePoints = [
      { lat: 10.0, lng: 106.0 }, // Point 0 (A)
      { lat: 10.2, lng: 106.2 }, // Point 1
      { lat: 10.5, lng: 106.5 }, // Point 2
      { lat: 10.8, lng: 106.8 }, // Point 3
      { lat: 11.0, lng: 107.0 }, // Point 4 (B)
    ];

    it('should extract highway segment between E and K', () => {
      const exitPoint = { lat: 10.1, lng: 106.1 }; // On segment 0-1
      const entryPoint = { lat: 10.9, lng: 106.9 }; // On segment 3-4

      const segmentPolyline = service.extractHighwaySegment(
        routePoints,
        exitPoint,
        entryPoint,
      );

      expect(segmentPolyline).not.toBeNull();
      const decoded = service.decodePolyline(segmentPolyline!);
      expect(decoded.length).toBeGreaterThanOrEqual(2);
      expect(decoded[0].lat).toBeCloseTo(exitPoint.lat, 2);
      expect(decoded[0].lng).toBeCloseTo(exitPoint.lng, 2);
      expect(decoded[decoded.length - 1].lat).toBeCloseTo(entryPoint.lat, 2);
      expect(decoded[decoded.length - 1].lng).toBeCloseTo(entryPoint.lng, 2);
    });

    it('should return null when exit and entry points are too close (< 50m)', () => {
      const point = { lat: 10.5, lng: 106.5 };
      const segmentPolyline = service.extractHighwaySegment(
        routePoints,
        point,
        point,
      );

      expect(segmentPolyline).toBeNull();
    });

    it('should return null when exitIdx > entryIdx', () => {
      const exitPoint = { lat: 10.9, lng: 106.9 };
      const entryPoint = { lat: 10.1, lng: 106.1 };

      const segmentPolyline = service.extractHighwaySegment(
        routePoints,
        exitPoint,
        entryPoint,
      );

      expect(segmentPolyline).toBeNull();
    });
  });
});

