import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Trip } from '@prisma/client';
import { CoordinateDto, SearchTripDto } from './dto/search-trip.dto.js';
import { PostgisService } from '../postgis/postgis.service.js';

export interface PostgisCandidateTrip {
  trip: any;
  isDoorToDoorPickup: boolean;
  isDoorToDoorDropoff: boolean;
  isEnRoutePickup: boolean;
  isEnRouteDropoff: boolean;
  pickupFraction: number;
  dropoffFraction: number;
  closestPickupOnRoute?: { lat: number; lng: number };
  pickupWalkDistanceMeters?: number;
  closestDropoffOnRoute?: { lat: number; lng: number };
  dropoffWalkDistanceMeters?: number;
}

@Injectable()
export class PostgisFilterService {
  private readonly logger = new Logger(PostgisFilterService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly postgisService: PostgisService,
  ) {}

  /**
   * Tầng 2: Lọc không gian PostGIS
   * Lọc hướng tuyến H6, vùng đón/trả, đoạn cao tốc EK, và loại trừ nội đô H9.
   * QUY TẮC QUAN TRỌNG:
   * - Xe KHÔNG rẽ nhánh vào vị trí của khách cách cao tốc/lộ trình.
   * - Điểm đón J được gán chính xác tại điểm chiếu trên lộ trình/cao tốc (closestPickupOnRoute).
   * - Hành khách là người chủ động di chuyển ra điểm đón này (khoảng cách <= 500m).
   */
  async filter(
    trips: Trip[],
    dto: SearchTripDto,
  ): Promise<PostgisCandidateTrip[]> {
    if (trips.length === 0) return [];

    const results: PostgisCandidateTrip[] = [];
    const { pickup, dropoff, doorToDoorOnly } = dto;

    for (const trip of trips) {
      try {
        const spatialData = await this.checkTripSpatialMatch(
          trip.id,
          pickup,
          dropoff,
        );

        if (!spatialData) {
          continue; // Không khớp không gian
        }

        // H6: Kiểm tra đúng chiều di chuyển trên tuyến đường
        if (spatialData.pickupFraction >= spatialData.dropoffFraction) {
          continue; // Ngược chiều -> Loại
        }

        // H9: Không cùng một vùng đón (tránh khách đặt cuốc nội thành đi vài km)
        if (
          spatialData.isPickupInOriginZone &&
          spatialData.isDropoffInOriginZone
        ) {
          continue; // Cả đón lẫn trả đều nằm trong pickup_zone -> Loại
        }

        // Nếu khách chọn "chỉ đón trả tận nơi"
        if (doorToDoorOnly) {
          if (!spatialData.isDoorToDoorPickup || !spatialData.isDoorToDoorDropoff) {
            continue;
          }
        }

        results.push({
          trip,
          isDoorToDoorPickup: spatialData.isDoorToDoorPickup,
          isDoorToDoorDropoff: spatialData.isDoorToDoorDropoff,
          isEnRoutePickup: spatialData.isEnRoutePickup,
          isEnRouteDropoff: spatialData.isEnRouteDropoff,
          pickupFraction: spatialData.pickupFraction,
          dropoffFraction: spatialData.dropoffFraction,
          closestPickupOnRoute: spatialData.closestPickupOnRoute,
          pickupWalkDistanceMeters: spatialData.pickupWalkDistanceMeters,
          closestDropoffOnRoute: spatialData.closestDropoffOnRoute,
          dropoffWalkDistanceMeters: spatialData.dropoffWalkDistanceMeters,
        });
      } catch (err: any) {
        this.logger.warn(
          `Spatial check failed for trip ${trip.id}: ${err.message}`,
        );
      }
    }

    return results;
  }

  /**
   * Kiểm tra không gian chi tiết cho một chuyến qua PostGIS
   */
  private async checkTripSpatialMatch(
    tripId: number,
    pickup: CoordinateDto,
    dropoff: CoordinateDto,
  ): Promise<{
    isDoorToDoorPickup: boolean;
    isDoorToDoorDropoff: boolean;
    isEnRoutePickup: boolean;
    isEnRouteDropoff: boolean;
    isPickupInOriginZone: boolean;
    isDropoffInOriginZone: boolean;
    pickupFraction: number;
    dropoffFraction: number;
    closestPickupOnRoute?: { lat: number; lng: number };
    pickupWalkDistanceMeters?: number;
    closestDropoffOnRoute?: { lat: number; lng: number };
    dropoffWalkDistanceMeters?: number;
  } | null> {
    const rawResult = await this.prisma.$queryRawUnsafe<
      Array<{
        p_zone: boolean;
        p_route: boolean;
        p_highway: boolean;
        d_zone: boolean;
        d_route: boolean;
        d_highway: boolean;
        d_in_p_zone: boolean;
        pos_p: number | null;
        pos_d: number | null;
        p_closest_lat: number | null;
        p_closest_lng: number | null;
        p_walk_m: number | null;
        d_closest_lat: number | null;
        d_closest_lng: number | null;
        d_walk_m: number | null;
      }>
    >(
      `
      SELECT
        -- Đón: trong vùng pickup_zone
        (pickup_zone IS NOT NULL AND ST_Contains(pickup_zone::geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geometry)) AS p_zone,
        -- Đón: gần tuyến đường chính <= 5km
        (route_line IS NOT NULL AND ST_DWithin(route_line, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, 5000)) AS p_route,
        -- Đón: gần đoạn cao tốc <= 500m (Khách đi bộ/di chuyển ra cao tốc)
        CASE
          WHEN highway_segment_polyline IS NOT NULL AND highway_segment_polyline LIKE '{"type"%'
          THEN ST_DWithin(
            ST_SetSRID(ST_GeomFromGeoJSON(highway_segment_polyline), 4326)::geography,
            ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
            500
          )
          ELSE FALSE
        END AS p_highway,
        
        -- Trả: trong vùng dropoff_zone
        (dropoff_zone IS NOT NULL AND ST_Contains(dropoff_zone::geometry, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geometry)) AS d_zone,
        -- Trả: gần tuyến đường chính <= 5km
        (route_line IS NOT NULL AND ST_DWithin(route_line, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, 5000)) AS d_route,
        -- Trả: gần đoạn cao tốc <= 500m
        CASE
          WHEN highway_segment_polyline IS NOT NULL AND highway_segment_polyline LIKE '{"type"%'
          THEN ST_DWithin(
            ST_SetSRID(ST_GeomFromGeoJSON(highway_segment_polyline), 4326)::geography,
            ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography,
            500
          )
          ELSE FALSE
        END AS d_highway,
        
        -- Kiểm tra H9: Điểm trả có nằm trong vùng pickup_zone không
        (pickup_zone IS NOT NULL AND ST_Contains(pickup_zone::geometry, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geometry)) AS d_in_p_zone,
        
        -- H6: Chiếu tỉ lệ trên route_line
        ST_LineLocatePoint(route_line::geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geometry) AS pos_p,
        ST_LineLocatePoint(route_line::geometry, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geometry) AS pos_d,

        -- Điểm chiếu gần nhất trên route_line để xe đón (Xe không rời tuyến)
        ST_Y(ST_ClosestPoint(route_line::geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geometry)) AS p_closest_lat,
        ST_X(ST_ClosestPoint(route_line::geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geometry)) AS p_closest_lng,
        ST_Distance(route_line, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS p_walk_m,

        ST_Y(ST_ClosestPoint(route_line::geometry, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geometry)) AS d_closest_lat,
        ST_X(ST_ClosestPoint(route_line::geometry, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geometry)) AS d_closest_lng,
        ST_Distance(route_line, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography) AS d_walk_m
      FROM trips
      LEFT JOIN route_details ON route_details.trip_id = trips.trip_id
      WHERE trips.trip_id = $5;
      `,
      pickup.lng,
      pickup.lat,
      dropoff.lng,
      dropoff.lat,
      tripId,
    );

    if (!rawResult || rawResult.length === 0) {
      return null;
    }

    const row = rawResult[0];

    const hasPickupMatch = row.p_zone || row.p_route || row.p_highway;
    const hasDropoffMatch = row.d_zone || row.d_route || row.d_highway;

    if (!hasPickupMatch || !hasDropoffMatch) {
      return null;
    }

    if (row.pos_p === null || row.pos_d === null) {
      return null;
    }

    return {
      isDoorToDoorPickup: !!row.p_zone,
      isDoorToDoorDropoff: !!row.d_zone,
      isEnRoutePickup: !row.p_zone && (!!row.p_highway || !!row.p_route),
      isEnRouteDropoff: !row.d_zone && (!!row.d_highway || !!row.d_route),
      isPickupInOriginZone: !!row.p_zone,
      isDropoffInOriginZone: !!row.d_in_p_zone,
      pickupFraction: row.pos_p,
      dropoffFraction: row.pos_d,
      closestPickupOnRoute:
        row.p_closest_lat !== null && row.p_closest_lng !== null
          ? { lat: row.p_closest_lat, lng: row.p_closest_lng }
          : undefined,
      pickupWalkDistanceMeters: row.p_walk_m !== null ? Math.round(row.p_walk_m) : undefined,
      closestDropoffOnRoute:
        row.d_closest_lat !== null && row.d_closest_lng !== null
          ? { lat: row.d_closest_lat, lng: row.d_closest_lng }
          : undefined,
      dropoffWalkDistanceMeters: row.d_walk_m !== null ? Math.round(row.d_walk_m) : undefined,
    };
  }
}
