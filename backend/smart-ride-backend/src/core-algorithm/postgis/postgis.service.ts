import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { LatLng } from '../routing/interfaces/types.js';

@Injectable()
export class PostgisService {
  private readonly logger = new Logger(PostgisService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Tính khoảng cách đường chim bay giữa 2 điểm (mét) bằng ST_Distance(geography)
   */
  async calcDistanceMeters(p1: LatLng, p2: LatLng): Promise<number> {
    try {
      const result = await this.prisma.$queryRaw<{ distance: number }[]>`
        SELECT ST_Distance(
          ST_SetSRID(ST_MakePoint(${p1.lng}, ${p1.lat}), 4326)::geography,
          ST_SetSRID(ST_MakePoint(${p2.lng}, ${p2.lat}), 4326)::geography
        ) AS distance;
      `;
      return result[0]?.distance ?? 0;
    } catch (err: any) {
      this.logger.error(`calcDistanceMeters error: ${err.message}`);
      // Fallback Haversine formula
      return this.haversineDistance(p1, p2);
    }
  }

  /**
   * Kiểm tra điểm (lat, lng) có nằm trong vùng (pickup_zone hoặc dropoff_zone) của Trip không
   */
  async isPointInTripZone(
    tripId: number,
    zoneType: 'pickup' | 'dropoff',
    point: LatLng,
  ): Promise<boolean> {
    try {
      const column = zoneType === 'pickup' ? 'pickup_zone' : 'dropoff_zone';
      const result = await this.prisma.$queryRawUnsafe<{ inside: boolean }[]>(
        `
        SELECT ST_Contains(
          ${column}::geometry,
          ST_SetSRID(ST_MakePoint($1, $2), 4326)::geometry
        ) AS inside
        FROM trips
        WHERE trip_id = $3 AND ${column} IS NOT NULL;
        `,
        point.lng,
        point.lat,
        tripId,
      );
      return result[0]?.inside ?? false;
    } catch (err: any) {
      this.logger.error(`isPointInTripZone error for trip ${tripId}: ${err.message}`);
      return false;
    }
  }

  /**
   * Xác định vị trí tương đối của điểm chiếu trên tuyến đường route_line [0.0, 1.0]
   * Hỗ trợ kiểm tra H6 (thứ tự xuôi chiều: pos(A) < pos(B))
   */
  async getLineLocateFraction(tripId: number, point: LatLng): Promise<number | null> {
    try {
      const result = await this.prisma.$queryRaw<{ pos: number | null }[]>`
        SELECT ST_LineLocatePoint(
          route_line::geometry,
          ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geometry
        ) AS pos
        FROM trips
        WHERE trip_id = ${tripId} AND route_line IS NOT NULL;
      `;
      return result[0]?.pos ?? null;
    } catch (err: any) {
      this.logger.error(`getLineLocateFraction error for trip ${tripId}: ${err.message}`);
      return null;
    }
  }

  /**
   * Kiểm tra khoảng cách từ điểm tới tuyến đường route_line có nằm trong ngưỡng distanceMeters không
   */
  async isPointNearTripRoute(
    tripId: number,
    point: LatLng,
    maxDistanceMeters: number,
  ): Promise<boolean> {
    try {
      const result = await this.prisma.$queryRaw<{ is_near: boolean }[]>`
        SELECT ST_DWithin(
          route_line,
          ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geography,
          ${maxDistanceMeters}
        ) AS is_near
        FROM trips
        WHERE trip_id = ${tripId} AND route_line IS NOT NULL;
      `;
      return result[0]?.is_near ?? false;
    } catch (err: any) {
      this.logger.error(`isPointNearTripRoute error for trip ${tripId}: ${err.message}`);
      return false;
    }
  }

  /**
   * Tìm điểm gần nhất trên route_line chiếu từ toạ độ ngoài
   */
  async getClosestPointOnRoute(tripId: number, point: LatLng): Promise<LatLng | null> {
    try {
      const result = await this.prisma.$queryRaw<{ lat: number; lng: number }[]>`
        SELECT 
          ST_Y(ST_ClosestPoint(route_line::geometry, ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geometry)) AS lat,
          ST_X(ST_ClosestPoint(route_line::geometry, ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geometry)) AS lng
        FROM trips
        WHERE trip_id = ${tripId} AND route_line IS NOT NULL;
      `;
      if (result[0] && result[0].lat !== null && result[0].lng !== null) {
        return { lat: result[0].lat, lng: result[0].lng };
      }
      return null;
    } catch (err: any) {
      this.logger.error(`getClosestPointOnRoute error for trip ${tripId}: ${err.message}`);
      return null;
    }
  }

  /**
   * Cập nhật các trường địa lý geography cho chuyến xe (hỗ trợ chạy trong Prisma TransactionClient)
   */
  async updateTripGeometries(
    tripId: number,
    geometries: {
      routeLineGeoJson?: string | null;
      pickupZoneGeoJson?: string | null;
      dropoffZoneGeoJson?: string | null;
    },
    tx?: Pick<PrismaService, '$executeRaw'>,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    const { routeLineGeoJson, pickupZoneGeoJson, dropoffZoneGeoJson } = geometries;

    if (routeLineGeoJson) {
      await db.$executeRaw`
        UPDATE trips
        SET route_line = ST_SetSRID(ST_GeomFromGeoJSON(${routeLineGeoJson}), 4326)::geography
        WHERE trip_id = ${tripId};
      `;
    }

    if (pickupZoneGeoJson) {
      await db.$executeRaw`
        UPDATE trips
        SET pickup_zone = ST_SetSRID(ST_GeomFromGeoJSON(${pickupZoneGeoJson}), 4326)::geography
        WHERE trip_id = ${tripId};
      `;
    }

    if (dropoffZoneGeoJson) {
      await db.$executeRaw`
        UPDATE trips
        SET dropoff_zone = ST_SetSRID(ST_GeomFromGeoJSON(${dropoffZoneGeoJson}), 4326)::geography
        WHERE trip_id = ${tripId};
      `;
    }
  }

  private haversineDistance(p1: LatLng, p2: LatLng): number {
    const R = 6371e3; // bán kính trái đất (m)
    const phi1 = (p1.lat * Math.PI) / 180;
    const phi2 = (p2.lat * Math.PI) / 180;
    const deltaPhi = ((p2.lat - p1.lat) * Math.PI) / 180;
    const deltaLambda = ((p2.lng - p1.lng) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }
}
