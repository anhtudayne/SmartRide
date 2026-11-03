import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  RoutingProvider,
} from '../interfaces/routing-provider.interface.js';
import {
  LatLng,
  Profile,
  MatrixResult,
  RouteResult,
  RouteOptions,
} from '../interfaces/types.js';

@Injectable()
export class OsrmRoutingProvider implements RoutingProvider {
  private readonly logger = new Logger(OsrmRoutingProvider.name);
  private readonly baseUrl: string;

  constructor(private readonly config: ConfigService) {
    this.baseUrl = this.config.get<string>('OSRM_CAR_URL', 'http://localhost:5000');
  }

  /**
   * Tính ma trận thời gian/khoảng cách bằng OSRM /table
   */
  async matrix(
    sources: LatLng[],
    targets: LatLng[],
    _profile?: Profile,
  ): Promise<MatrixResult> {
    if (sources.length === 0 || targets.length === 0) {
      return { durationsSec: [], distancesM: [] };
    }

    try {
      const allPoints = [...sources, ...targets];
      const coords = allPoints.map((p) => `${p.lng},${p.lat}`).join(';');
      const srcIdx = sources.map((_, i) => i).join(';');
      const dstIdx = targets.map((_, i) => i + sources.length).join(';');

      const url = `${this.baseUrl}/table/v1/driving/${coords}?sources=${srcIdx}&destinations=${dstIdx}&annotations=duration,distance`;
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`OSRM table returned ${response.status}`);
      }

      const data = await response.json();
      if (data.code !== 'Ok' || !data.durations) {
        throw new Error(`OSRM returned code: ${data.code}`);
      }

      return {
        durationsSec: data.durations,
        distancesM: data.distances || [],
      };
    } catch (err: any) {
      this.logger.warn(`OSRM matrix unavailable (${err.message}), using distance approximation fallback`);
      return this.approximateMatrixFallback(sources, targets);
    }
  }

  /**
   * Tính tuyến đường bằng OSRM /route
   */
  async route(
    waypoints: LatLng[],
    _profile?: Profile,
    _options?: RouteOptions,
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
      const coords = waypoints.map((p) => `${p.lng},${p.lat}`).join(';');
      const url = `${this.baseUrl}/route/v1/driving/${coords}?overview=full&geometries=polyline&annotations=duration,distance`;
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`OSRM route returned ${response.status}`);
      }

      const data = await response.json();
      if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
        throw new Error(`OSRM route code: ${data.code}`);
      }

      const route = data.routes[0];
      const legs = (route.legs || []).map((leg: any) => ({
        durationSec: leg.duration,
        distanceM: leg.distance,
      }));

      return {
        polyline: route.geometry,
        durationSec: route.duration,
        distanceM: route.distance,
        legs,
      };
    } catch (err: any) {
      this.logger.warn(`OSRM route unavailable (${err.message}), using fallback`);
      return this.approximateRouteFallback(waypoints);
    }
  }

  /**
   * Snap điểm vào tim đường gần nhất qua OSRM /nearest
   */
  async nearest(point: LatLng): Promise<LatLng> {
    try {
      const url = `${this.baseUrl}/nearest/v1/driving/${point.lng},${point.lat}?number=1`;
      const response = await fetch(url);
      if (!response.ok) {
        return point;
      }
      const data = await response.json();
      if (data.code === 'Ok' && data.waypoints && data.waypoints[0]) {
        const [lng, lat] = data.waypoints[0].location;
        return { lat, lng };
      }
      return point;
    } catch {
      return point;
    }
  }

  private approximateMatrixFallback(sources: LatLng[], targets: LatLng[]): MatrixResult {
    const durationsSec: number[][] = [];
    const distancesM: number[][] = [];
    const AVERAGE_SPEED_KMH = 45; // Vận tốc trung bình 45 km/h liên tỉnh/nội đô
    const SPEED_MPS = (AVERAGE_SPEED_KMH * 1000) / 3600;

    for (let i = 0; i < sources.length; i++) {
      durationsSec[i] = [];
      distancesM[i] = [];
      for (let j = 0; j < targets.length; j++) {
        const dist = this.haversine(sources[i], targets[j]) * 1.3; // Hệ số quanh co 1.3
        distancesM[i][j] = Math.round(dist);
        durationsSec[i][j] = Math.round(dist / SPEED_MPS);
      }
    }

    return { durationsSec, distancesM };
  }

  private approximateRouteFallback(waypoints: LatLng[]): RouteResult {
    let totalDist = 0;
    const legs: { durationSec: number; distanceM: number }[] = [];
    const SPEED_MPS = (45 * 1000) / 3600;

    for (let i = 0; i < waypoints.length - 1; i++) {
      const dist = this.haversine(waypoints[i], waypoints[i + 1]) * 1.3;
      const duration = dist / SPEED_MPS;
      totalDist += dist;
      legs.push({ durationSec: Math.round(duration), distanceM: Math.round(dist) });
    }

    return {
      polyline: '',
      durationSec: Math.round(totalDist / SPEED_MPS),
      distanceM: Math.round(totalDist),
      legs,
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
}
