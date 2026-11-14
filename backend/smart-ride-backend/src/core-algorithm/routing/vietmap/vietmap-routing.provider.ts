import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RoutingProvider } from '../interfaces/routing-provider.interface.js';
import {
  LatLng,
  Profile,
  MatrixResult,
  RouteResult,
  RouteOptions,
} from '../interfaces/types.js';

@Injectable()
export class VietMapRoutingProvider implements RoutingProvider {
  private readonly logger = new Logger(VietMapRoutingProvider.name);
  private readonly apiKey: string;
  private readonly baseUrl = 'https://maps.vietmap.vn/api';

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('VIETMAP_API_KEY') || '';
  }

  /**
   * Tính tuyến đường chi tiết bằng VietMap Route v4 (hỗ trợ alternative, congestion, toll)
   */
  async route(
    waypoints: LatLng[],
    profile: Profile = 'car',
    options?: RouteOptions,
  ): Promise<RouteResult> {
    if (waypoints.length < 2) {
      return {
        polyline: '',
        durationSec: 0,
        distanceM: 0,
        legs: [],
        hasToll: false,
        hasCongestion: false,
        tollCost: 0,
      };
    }

    try {
      const url = new URL(`${this.baseUrl}/route/v4`);
      url.searchParams.set('apikey', this.apiKey);
      url.searchParams.set('vehicle', profile === 'motorcycle' ? 'motorcycle' : 'car');
      url.searchParams.set('points_encoded', 'true');
      url.searchParams.set('alternative', String(options?.alternatives ?? false));
      url.searchParams.set('annotations', 'congestion,toll');

      // Thêm waypoints dưới dạng point=lat,lng lặp lại
      for (const p of waypoints) {
        url.searchParams.append('point', `${p.lat},${p.lng}`);
      }

      const response = await fetch(url.toString());
      if (!response.ok) {
        // Fallback thử Route v3 nếu v4 gặp mã lỗi
        return this.routeV3Fallback(waypoints, profile);
      }

      const data = await response.json();
      if (!data.paths || data.paths.length === 0) {
        throw new Error('VietMap Route không tìm thấy đường đi');
      }

      // Chọn tuyến đường nhanh nhất (thời gian di chuyển ngắn nhất) trong danh sách data.paths
      const path = data.paths.reduce((fastest: any, p: any) => {
        const fastestTime =
          fastest.duration !== undefined
            ? Number(fastest.duration)
            : (Number(fastest.time) || Infinity) / 1000;
        const pTime =
          p.duration !== undefined
            ? Number(p.duration)
            : (Number(p.time) || Infinity) / 1000;
        return pTime < fastestTime ? p : fastest;
      }, data.paths[0]);

      const durationSec = Math.round(
        path.duration !== undefined
          ? Number(path.duration)
          : (Number(path.time) || 0) / 1000,
      );
      const distanceM = Math.round(
        path.distance !== undefined
          ? Number(path.distance)
          : Number(path.distance_meters) || 0,
      );

      const legs = (path.legs || []).map((leg: any) => ({
        durationSec: Math.round(
          leg.duration !== undefined
            ? Number(leg.duration)
            : (Number(leg.time) || 0) / 1000,
        ),
        distanceM: Math.round(
          leg.distance !== undefined
            ? Number(leg.distance)
            : Number(leg.distance_meters) || 0,
        ),
      }));

      const tollCost = typeof path.toll_cost === 'number' ? path.toll_cost : 0;
      const hasToll = Boolean(
        path.has_toll ||
          tollCost > 0 ||
          (Array.isArray(path.tolls) && path.tolls.length > 0),
      );

      const hasCongestion = Boolean(
        path.has_congestion ||
          (Array.isArray(path.annotations?.congestion) &&
            path.annotations.congestion.some(
              (c: any) =>
                c === 'heavy' ||
                c === 'severe' ||
                c?.value === 'heavy' ||
                c?.value === 'severe',
            )) ||
          (Array.isArray(path.congestion) &&
            path.congestion.some(
              (c: any) =>
                c === 'heavy' ||
                c === 'severe' ||
                c?.value === 'heavy' ||
                c?.value === 'severe',
            )),
      );

      return {
        polyline: path.points || '',
        durationSec,
        distanceM,
        legs: legs.length > 0 ? legs : [{ durationSec, distanceM }],
        hasToll,
        hasCongestion,
        tollCost,
      };
    } catch (err: any) {
      this.logger.warn(`VietMap Route v4 error: ${err.message}, attempting v3 fallback`);
      return this.routeV3Fallback(waypoints, profile);
    }
  }

  /**
   * Lấy tuyến đường tối ưu duy nhất (paths[0] chuẩn theo VietMap)
   * Giữ method để tương thích ngược nhưng không gọi alternative=true gây chậm
   */
  async routeAllPaths(
    waypoints: LatLng[],
    profile: Profile = 'car',
  ): Promise<RouteResult[]> {
    if (waypoints.length < 2) return [];
    const optimal = await this.route(waypoints, profile, { alternatives: false });
    return [optimal];
  }

  /**
   * VietMap Route v3 fallback
   */
  private async routeV3Fallback(
    waypoints: LatLng[],
    profile: Profile,
  ): Promise<RouteResult> {
    try {
      const url = new URL(`${this.baseUrl}/route/v3`);
      url.searchParams.set('apikey', this.apiKey);
      url.searchParams.set('vehicle', profile === 'motorcycle' ? 'motorcycle' : 'car');
      for (const p of waypoints) {
        url.searchParams.append('point', `${p.lat},${p.lng}`);
      }

      const res = await fetch(url.toString());
      if (!res.ok) {
        throw new Error(`VietMap Route v3 status: ${res.status}`);
      }

      const data = await res.json();
      const path = data.paths?.[0];
      if (!path) {
        throw new Error('No path found');
      }

      const durationSec = Math.round(
        path.duration !== undefined
          ? Number(path.duration)
          : (Number(path.time) || 0) / 1000,
      );
      const distanceM = Math.round(
        path.distance !== undefined
          ? Number(path.distance)
          : Number(path.distance_meters) || 0,
      );

      return {
        polyline: path.points || '',
        durationSec,
        distanceM,
        legs: [{ durationSec, distanceM }],
        hasToll: false,
        hasCongestion: false,
        tollCost: 0,
      };
    } catch (err: any) {
      this.logger.warn(`VietMap Route fallback failed: ${err.message}, using approximate fallback`);
      return this.approximateRouteFallback(waypoints);
    }
  }

  /**
   * Tính toán tuyến đường nội suy xấp xỉ khi VietMap API ngoại tuyến/mất kết nối
   */
  private approximateRouteFallback(waypoints: LatLng[]): RouteResult {
    let totalDist = 0;
    const legs: { durationSec: number; distanceM: number }[] = [];
    const SPEED_MPS = (45 * 1000) / 3600; // 45 km/h

    for (let i = 0; i < waypoints.length - 1; i++) {
      const dist = this.haversine(waypoints[i], waypoints[i + 1]) * 1.3;
      const duration = dist / SPEED_MPS;
      totalDist += dist;
      legs.push({ durationSec: Math.round(duration), distanceM: Math.round(dist) });
    }

    const durationSec = Math.round(totalDist / SPEED_MPS);
    const distanceM = Math.round(totalDist);

    return {
      polyline: this.encodePolyline(waypoints),
      durationSec,
      distanceM,
      legs: legs.length > 0 ? legs : [{ durationSec, distanceM }],
      hasToll: false,
      hasCongestion: false,
      tollCost: 0,
    };
  }

  private haversine(p1: LatLng, p2: LatLng): number {
    const R = 6371e3;
    const phi1 = (p1.lat * Math.PI) / 180;
    const phi2 = (p2.lat * Math.PI) / 180;
    const dPhi = ((p2.lat - p1.lat) * Math.PI) / 180;
    const dLam = ((p2.lng - p1.lng) * Math.PI) / 180;

    const a =
      Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLam / 2) * Math.sin(dLam / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private encodePolyline(points: LatLng[]): string {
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

  /**
   * VietMap Matrix v4 (chuẩn xác cao, tối ưu cho phương tiện motorcycle/car)
   */
  async matrix(
    sources: LatLng[],
    targets: LatLng[],
    profile: Profile = 'car',
  ): Promise<MatrixResult> {
    if (sources.length === 0 || targets.length === 0) {
      return { durationsSec: [], distancesM: [] };
    }

    try {
      const url = new URL(`${this.baseUrl}/matrix/v4`);
      url.searchParams.set('apikey', this.apiKey);
      url.searchParams.set('vehicle', profile === 'motorcycle' ? 'motorcycle' : 'car');

      const isSame =
        sources.length === targets.length &&
        sources.every((s, i) => s.lat === targets[i].lat && s.lng === targets[i].lng);

      if (isSame) {
        for (const p of sources) {
          url.searchParams.append('point', `${p.lat},${p.lng}`);
        }
        url.searchParams.set('sources', 'all');
        url.searchParams.set('destinations', 'all');
      } else {
        const sourceIndices: number[] = [];
        const targetIndices: number[] = [];

        for (const s of sources) {
          sourceIndices.push(sourceIndices.length);
          url.searchParams.append('point', `${s.lat},${s.lng}`);
        }

        const offset = sources.length;
        for (let i = 0; i < targets.length; i++) {
          targetIndices.push(offset + i);
          url.searchParams.append('point', `${targets[i].lat},${targets[i].lng}`);
        }

        url.searchParams.set('sources', sourceIndices.join(';'));
        url.searchParams.set('destinations', targetIndices.join(';'));
      }

      const response = await fetch(url.toString());
      if (!response.ok) {
        throw new Error(`VietMap Matrix returned status ${response.status}`);
      }

      const data = await response.json();
      if (data.code && data.code !== 'OK') {
        throw new Error(`VietMap Matrix returned code ${data.code}: ${JSON.stringify(data.messages || '')}`);
      }

      return {
        durationsSec: (data.durations || []).map((row: number[]) =>
          row.map((val) => Math.round(val)),
        ),
        distancesM: (data.distances || []).map((row: number[]) =>
          row.map((val) => Math.round(val)),
        ),
      };
    } catch (err: any) {
      this.logger.error(`VietMap Matrix error: ${err.message}`);
      throw err;
    }
  }

  async nearest(point: LatLng): Promise<LatLng> {
    return point;
  }
}

