/**
 * RouteCalculatorService
 *
 * Tính toán lối ra X và lối vào Y trên polyline tuyến chính:
 * - X = điểm trên polyline cách A thời gian T_A phút (cuối pha đón)
 * - Y = điểm trên polyline cách B thời gian T_B phút (đầu pha trả)
 *
 * Sử dụng annotations thời gian tích luỹ trên polyline (VietMap Route)
 * hoặc ước lượng theo tỷ lệ khoảng cách nếu không có annotations.
 */

import { Injectable, Logger } from '@nestjs/common';
import { LatLng } from '../routing/interfaces/types.js';

export interface ExitEntryPoints {
  exitLat: number;
  exitLng: number;
  entryLat: number;
  entryLng: number;
}

@Injectable()
export class RouteCalculatorService {
  private readonly logger = new Logger(RouteCalculatorService.name);

  /**
   * Tính lối ra X (cuối pha đón) và lối vào Y (đầu pha trả)
   * @param decodedPoints Mảng toạ độ đã decode từ polyline
   * @param totalDurationSec Tổng thời gian tuyến (giây)
   * @param pickupTimeLimitMin T_A phút
   * @param dropoffTimeLimitMin T_B phút
   */
  calculateExitEntryPoints(
    decodedPoints: LatLng[],
    totalDurationSec: number,
    pickupTimeLimitMin: number,
    dropoffTimeLimitMin: number,
  ): ExitEntryPoints {
    if (decodedPoints.length < 2) {
      return {
        exitLat: decodedPoints[0]?.lat ?? 0,
        exitLng: decodedPoints[0]?.lng ?? 0,
        entryLat: decodedPoints[decodedPoints.length - 1]?.lat ?? 0,
        entryLng: decodedPoints[decodedPoints.length - 1]?.lng ?? 0,
      };
    }

    // Tính tổng khoảng cách để phân bổ thời gian theo tỷ lệ khoảng cách
    const segmentDistances = this.calculateSegmentDistances(decodedPoints);
    const totalDistance = segmentDistances.reduce((sum, d) => sum + d, 0);

    if (totalDistance === 0) {
      return {
        exitLat: decodedPoints[0].lat,
        exitLng: decodedPoints[0].lng,
        entryLat: decodedPoints[decodedPoints.length - 1].lat,
        entryLng: decodedPoints[decodedPoints.length - 1].lng,
      };
    }

    // ── Tính lối ra X: đi từ A, tìm điểm có thời gian tích luỹ = T_A phút ──
    const pickupTimeSec = pickupTimeLimitMin * 60;
    const exitPoint = this.findPointAtTime(
      decodedPoints,
      segmentDistances,
      totalDistance,
      totalDurationSec,
      pickupTimeSec,
      'forward',
    );

    // ── Tính lối vào Y: đi từ B ngược lại, tìm điểm có thời gian tích luỹ = T_B phút ──
    const dropoffTimeSec = dropoffTimeLimitMin * 60;
    const entryPoint = this.findPointAtTime(
      decodedPoints,
      segmentDistances,
      totalDistance,
      totalDurationSec,
      dropoffTimeSec,
      'backward',
    );

    // Kiểm tra X trước Y trên polyline (X phải gần A hơn Y)
    if (exitPoint.fraction >= entryPoint.fraction) {
      // T_A + T_B vượt tổng thời gian → X = Y = trung điểm
      const midFraction = (exitPoint.fraction + entryPoint.fraction) / 2;
      const midPoint = this.interpolateAtFraction(decodedPoints, segmentDistances, totalDistance, midFraction);
      this.logger.warn(
        `T_A(${pickupTimeLimitMin}m) + T_B(${dropoffTimeLimitMin}m) vượt tuyến ` +
        `(${Math.round(totalDurationSec / 60)}m) → X = Y = trung điểm`,
      );
      return {
        exitLat: midPoint.lat,
        exitLng: midPoint.lng,
        entryLat: midPoint.lat,
        entryLng: midPoint.lng,
      };
    }

    return {
      exitLat: exitPoint.lat,
      exitLng: exitPoint.lng,
      entryLat: entryPoint.lat,
      entryLng: entryPoint.lng,
    };
  }

  /**
   * Decode encoded polyline (Google Polyline Algorithm format)
   */
  decodePolyline(encoded: string): LatLng[] {
    const points: LatLng[] = [];
    let index = 0;
    let lat = 0;
    let lng = 0;

    while (index < encoded.length) {
      let shift = 0;
      let result = 0;
      let byte: number;

      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);

      const dlat = result & 1 ? ~(result >> 1) : result >> 1;
      lat += dlat;

      shift = 0;
      result = 0;

      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);

      const dlng = result & 1 ? ~(result >> 1) : result >> 1;
      lng += dlng;

      points.push({ lat: lat / 1e5, lng: lng / 1e5 });
    }

    return points;
  }

  /**
   * Encode mảng toạ độ thành polyline (dùng khi lưu vào DB)
   */
  encodePolyline(points: LatLng[]): string {
    let output = '';
    let prevLat = 0;
    let prevLng = 0;

    for (const point of points) {
      const lat = Math.round(point.lat * 1e5);
      const lng = Math.round(point.lng * 1e5);

      output += this.encodeValue(lat - prevLat);
      output += this.encodeValue(lng - prevLng);

      prevLat = lat;
      prevLng = lng;
    }

    return output;
  }

  /**
   * Chuyển encoded polyline thành GeoJSON LineString
   */
  polylineToGeoJson(encoded: string): string {
    const points = this.decodePolyline(encoded);
    const coordinates = points.map((p) => [p.lng, p.lat]);
    return JSON.stringify({
      type: 'LineString',
      coordinates,
    });
  }

  /**
   * Trích xuất sub-polyline giữa 2 điểm E (exit) và K (entry) trên polyline gốc.
   *
   * @param decodedPoints Mảng toạ độ polyline toàn tuyến
   * @param exitPoint Toạ độ điểm E (lối ra vùng đón)
   * @param entryPoint Toạ độ điểm K (lối vào vùng trả)
   * @returns Encoded polyline của đoạn EK, hoặc null nếu E ≈ K (hoặc T_A + T_B >= tuyến)
   */
  extractHighwaySegment(
    decodedPoints: LatLng[],
    exitPoint: LatLng,
    entryPoint: LatLng,
  ): string | null {
    if (decodedPoints.length < 2) return null;

    // Khoảng cách giữa E và K < 50m xem như không có đoạn highway độc lập
    if (this.haversine(exitPoint, entryPoint) < 50) {
      return null;
    }

    const exitIdx = this.findNearestSegmentIndex(decodedPoints, exitPoint);
    const entryIdx = this.findNearestSegmentIndex(decodedPoints, entryPoint);

    if (exitIdx > entryIdx) {
      return null;
    }

    const subPoints: LatLng[] = [exitPoint];
    for (let i = exitIdx + 1; i <= entryIdx; i++) {
      const pt = decodedPoints[i];
      if (this.haversine(subPoints[subPoints.length - 1], pt) > 5) {
        subPoints.push(pt);
      }
    }
    if (this.haversine(subPoints[subPoints.length - 1], entryPoint) > 5) {
      subPoints.push(entryPoint);
    }

    if (subPoints.length < 2) {
      return null;
    }

    return this.encodePolyline(subPoints);
  }

  /**
   * Tìm chỉ số segment [i, i+1] trên polyline gần điểm mục tiêu nhất.
   */
  findNearestSegmentIndex(points: LatLng[], target: LatLng): number {
    if (points.length < 2) return 0;
    let minDistance = Infinity;
    let bestIdx = 0;

    for (let i = 0; i < points.length - 1; i++) {
      const dist = this.distanceToSegment(target, points[i], points[i + 1]);
      if (dist < minDistance) {
        minDistance = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private distanceToSegment(p: LatLng, a: LatLng, b: LatLng): number {
    const meanLatRad = ((a.lat + b.lat) / 2) * (Math.PI / 180);
    const cosLat = Math.cos(meanLatRad);

    const dx = (b.lng - a.lng) * cosLat;
    const dy = b.lat - a.lat;
    const l2 = dx * dx + dy * dy;

    if (l2 === 0) {
      return this.haversine(p, a);
    }

    const px = (p.lng - a.lng) * cosLat;
    const py = p.lat - a.lat;
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / l2));

    const projLat = a.lat + t * dy;
    const projLng = a.lng + t * (b.lng - a.lng);

    return this.haversine(p, { lat: projLat, lng: projLng });
  }

  // ──────────── Private helpers ────────────

  private findPointAtTime(
    points: LatLng[],
    segmentDistances: number[],
    totalDistance: number,
    totalDurationSec: number,
    targetTimeSec: number,
    direction: 'forward' | 'backward',
  ): LatLng & { fraction: number } {
    if (totalDistance <= 0 || totalDurationSec <= 0) {
      const idx = direction === 'forward' ? points.length - 1 : 0;
      return {
        ...points[idx],
        fraction: direction === 'forward' ? 1 : 0,
      };
    }

    // Clamp target time
    if (targetTimeSec >= totalDurationSec) {
      const idx = direction === 'forward' ? points.length - 1 : 0;
      return {
        ...points[idx],
        fraction: direction === 'forward' ? 1 : 0,
      };
    }

    // Tính thời gian ước tính mỗi segment dựa trên tỷ lệ khoảng cách
    let accumulated = 0;

    if (direction === 'forward') {
      for (let i = 0; i < segmentDistances.length; i++) {
        const segFraction = segmentDistances[i] / totalDistance;
        const segDuration = segFraction * totalDurationSec;

        if (accumulated + segDuration >= targetTimeSec) {
          // Nội suy trong segment này
          const remainingTime = targetTimeSec - accumulated;
          const ratio = segDuration > 0 ? remainingTime / segDuration : 0;
          const lat = points[i].lat + ratio * (points[i + 1].lat - points[i].lat);
          const lng = points[i].lng + ratio * (points[i + 1].lng - points[i].lng);
          const distSoFar = segmentDistances.slice(0, i).reduce((s, d) => s + d, 0) + ratio * segmentDistances[i];
          return { lat, lng, fraction: distSoFar / totalDistance };
        }
        accumulated += segDuration;
      }
      return { ...points[points.length - 1], fraction: 1 };
    } else {
      // backward: đi từ cuối về đầu
      for (let i = segmentDistances.length - 1; i >= 0; i--) {
        const segFraction = segmentDistances[i] / totalDistance;
        const segDuration = segFraction * totalDurationSec;

        if (accumulated + segDuration >= targetTimeSec) {
          const remainingTime = targetTimeSec - accumulated;
          const ratio = segDuration > 0 ? 1 - remainingTime / segDuration : 1;
          const lat = points[i].lat + ratio * (points[i + 1].lat - points[i].lat);
          const lng = points[i].lng + ratio * (points[i + 1].lng - points[i].lng);
          const distSoFar = segmentDistances.slice(0, i).reduce((s, d) => s + d, 0) + ratio * segmentDistances[i];
          return { lat, lng, fraction: distSoFar / totalDistance };
        }
        accumulated += segDuration;
      }
      return { ...points[0], fraction: 0 };
    }
  }

  private interpolateAtFraction(
    points: LatLng[],
    segmentDistances: number[],
    totalDistance: number,
    fraction: number,
  ): LatLng {
    if (totalDistance <= 0) {
      return points[0] || { lat: 0, lng: 0 };
    }

    const targetDist = fraction * totalDistance;
    let accumulated = 0;

    for (let i = 0; i < segmentDistances.length; i++) {
      if (accumulated + segmentDistances[i] >= targetDist) {
        const ratio = segmentDistances[i] > 0 ? (targetDist - accumulated) / segmentDistances[i] : 0;
        return {
          lat: points[i].lat + ratio * (points[i + 1].lat - points[i].lat),
          lng: points[i].lng + ratio * (points[i + 1].lng - points[i].lng),
        };
      }
      accumulated += segmentDistances[i];
    }
    return points[points.length - 1];
  }

  private calculateSegmentDistances(points: LatLng[]): number[] {
    const distances: number[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      distances.push(this.haversine(points[i], points[i + 1]));
    }
    return distances;
  }

  private haversine(p1: LatLng, p2: LatLng): number {
    const R = 6371e3;
    const phi1 = (p1.lat * Math.PI) / 180;
    const phi2 = (p2.lat * Math.PI) / 180;
    const deltaPhi = ((p2.lat - p1.lat) * Math.PI) / 180;
    const deltaLambda = ((p2.lng - p1.lng) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) ** 2 +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private encodeValue(value: number): string {
    let v = value < 0 ? ~(value << 1) : value << 1;
    let encoded = '';
    while (v >= 0x20) {
      encoded += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    encoded += String.fromCharCode(v + 63);
    return encoded;
  }
}
