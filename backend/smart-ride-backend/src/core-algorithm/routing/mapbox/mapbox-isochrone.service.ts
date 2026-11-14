import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LatLng, IsochroneResult, IsochroneFeature } from '../interfaces/types.js';

@Injectable()
export class MapboxIsochroneService {
  private readonly logger = new Logger(MapboxIsochroneService.name);
  private readonly accessToken: string;
  private readonly baseUrl = 'https://api.mapbox.com/isochrone/v1/mapbox';

  constructor(private readonly config: ConfigService) {
    this.accessToken = (this.config.get<string>('MAPBOX_ACCESS_TOKEN') || '').trim();
  }

  /**
   * Lấy polygon vùng tiếp cận (Isochrone) từ điểm trung tâm theo số phút lái xe qua Mapbox Isochrone API
   * @param center Toạ độ điểm gốc (A hoặc B)
   * @param timeLimitMinutes Thời gian tối đa (T_A hoặc T_B phút)
   * @param vehicle Phương tiện ('car' hoặc 'motorcycle')
   */
  async getIsochronePolygon(
    center: LatLng,
    timeLimitMinutes: number,
    vehicle: 'car' | 'motorcycle' = 'car',
  ): Promise<IsochroneResult> {
    if (!this.accessToken) {
      this.logger.warn('MAPBOX_ACCESS_TOKEN is not configured, falling back to geometric polygon');
      return this.generateApproximatePolygon(
        center,
        timeLimitMinutes,
        'MAPBOX_ACCESS_TOKEN chưa được cấu hình → Đa giác ước lượng',
      );
    }

    try {
      // Mapbox Isochrone profiles: 'driving', 'walking', 'cycling'
      const profile = 'driving';
      // contours_minutes phải là số nguyên từ 1 đến 60
      const minutes = Math.min(60, Math.max(1, Math.round(timeLimitMinutes)));

      // Mapbox endpoint: /isochrone/v1/mapbox/{profile}/{coordinates}
      // coordinates format: {longitude},{latitude}
      const url = new URL(`${this.baseUrl}/${profile}/${center.lng},${center.lat}`);
      url.searchParams.set('contours_minutes', String(minutes));
      url.searchParams.set('polygons', 'true');
      url.searchParams.set('access_token', this.accessToken);

      const response = await fetch(url.toString());
      if (response.ok) {
        const data = await response.json();
        if (data && (data.type === 'FeatureCollection' || data.type === 'Feature')) {
          const features = data.type === 'Feature' ? [data] : data.features;
          features.forEach((f: any) => {
            f.properties = {
              ...(f.properties || {}),
              provider: 'mapbox',
              isFallback: false,
              statusMessage: 'Mapbox Isochrone API phản hồi thành công (200 OK)',
            };
          });
          return {
            type: 'FeatureCollection',
            features,
          };
        }
      }

      this.logger.warn(
        `Mapbox Isochrone API returned status ${response.status}, generating realistic geometric polygon`,
      );
      return this.generateApproximatePolygon(
        center,
        timeLimitMinutes,
        `Mapbox HTTP ${response.status} → Đa giác ước lượng`,
      );
    } catch (err: any) {
      this.logger.warn(`Mapbox Isochrone API error (${err.message}), fallback to geometric polygon`);
      return this.generateApproximatePolygon(
        center,
        timeLimitMinutes,
        `Mapbox lỗi kết nối (${err.message}) → Đa giác ước lượng`,
      );
    }
  }

  /**
   * Sinh polygon xấp xỉ dạng GeoJSON cho vùng đón/trả khi API Isochrone gặp sự cố hoặc chưa có token
   * Ước lượng bán kính: T_A phút * 35 km/h (đô thị / ven đô)
   */
  generateApproximatePolygon(
    center: LatLng,
    timeMinutes: number,
    statusMessage = 'Đa giác xấp xỉ trắc địa (35 km/h)',
  ): IsochroneResult {
    const SPEED_KMH = 35; // Vận tốc trung bình trong vùng đón/trả
    const radiusKm = (SPEED_KMH * timeMinutes) / 60;
    const radiusMeters = radiusKm * 1000;

    const coordinates: number[][] = [];
    const NUM_POINTS = 36; // 36 đỉnh đa giác xấp xỉ đường tròn lồi

    for (let i = 0; i <= NUM_POINTS; i++) {
      const angle = (i * 360) / NUM_POINTS;
      const pt = this.offsetPoint(center, radiusMeters, angle);
      coordinates.push([pt.lng, pt.lat]);
    }

    const feature: IsochroneFeature = {
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [coordinates],
      },
      properties: {
        center: [center.lng, center.lat],
        timeMinutes,
        metric: 'time',
        provider: 'mapbox',
        isFallback: true,
        statusMessage,
      },
    };

    return {
      type: 'FeatureCollection',
      features: [feature],
    };
  }

  private offsetPoint(center: LatLng, distanceMeters: number, bearingDegrees: number): LatLng {
    const R = 6371e3;
    const d = distanceMeters / R;
    const brng = (bearingDegrees * Math.PI) / 180;
    const lat1 = (center.lat * Math.PI) / 180;
    const lon1 = (center.lng * Math.PI) / 180;

    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng),
    );
    const lon2 =
      lon1 +
      Math.atan2(
        Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
        Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
      );

    return {
      lat: (lat2 * 180) / Math.PI,
      lng: (lon2 * 180) / Math.PI,
    };
  }
}
