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

      const path = data.paths[0];
      const durationSec = Math.round((path.time || 0) / 1000);
      const distanceM = Math.round(path.distance || 0);

      const legs = (path.legs || []).map((leg: any) => ({
        durationSec: Math.round((leg.time || 0) / 1000),
        distanceM: Math.round(leg.distance || 0),
      }));

      return {
        polyline: path.points || '',
        durationSec,
        distanceM,
        legs: legs.length > 0 ? legs : [{ durationSec, distanceM }],
        hasToll: path.has_toll || false,
        hasCongestion: path.has_congestion || false,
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

      const durationSec = Math.round((path.time || 0) / 1000);
      const distanceM = Math.round(path.distance || 0);

      return {
        polyline: path.points || '',
        durationSec,
        distanceM,
        legs: [{ durationSec, distanceM }],
      };
    } catch (err: any) {
      this.logger.error(`VietMap Route fallback failed: ${err.message}`);
      throw err;
    }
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

