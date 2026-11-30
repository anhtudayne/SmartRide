/**
 * TripPublishService — Xử lý nghiệp vụ đăng chuyến tài xế
 *
 * Quy trình (task 2.4):
 * (a) Validate: A→B ≥ 20km, ngày ≥ hôm nay, xe thuộc tài xế + đã duyệt
 * (b) Lưu Trip + tham số thuật toán
 * (c) Decode polyline → lưu route_line PostGIS
 * (d) Gọi VietMap Isochrone cho A (T_A) và B (T_B) → lưu pickup_zone, dropoff_zone
 * (e) Gọi RouteCalculatorService tính X, Y
 * (f) Tính ΔA, HA từ SystemConfig
 * (g) Tạo 2 RouteStop gốc: ORIGIN + DESTINATION
 * (h) status = OPEN_FOR_BOOKING, availableSeats = seatsOffered
 * (i) Schedule BullMQ job freeze-trip (placeholder)
 */

import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PostgisService } from '../postgis/postgis.service.js';
import { MapboxIsochroneService } from '../routing/mapbox/mapbox-isochrone.service.js';
import { VietMapRoutingProvider } from '../routing/vietmap/vietmap-routing.provider.js';
import { SystemConfigService } from '../system-config/system-config.service.js';
import { RouteCalculatorService } from './route-calculator.service.js';
import { SchedulerService } from '../scheduler/scheduler.service.js';
import { CreateTripDto, CreateTripResponseDto } from './dto/create-trip.dto.js';
import { RouteOptionsRequestDto, RouteOptionItemDto } from './dto/route-options.dto.js';
import { LatLng, IsochroneResult } from '../routing/interfaces/types.js';

@Injectable()
export class TripPublishService {
  private readonly logger = new Logger(TripPublishService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly postgis: PostgisService,
    private readonly mapboxIsochrone: MapboxIsochroneService,
    private readonly routeProvider: VietMapRoutingProvider,
    private readonly routeCalculator: RouteCalculatorService,
    private readonly sysConfig: SystemConfigService,
    @Optional()
    private readonly schedulerService?: SchedulerService,
  ) {}

  // ──────────── Route Options (task 2.1) ────────────

  async getRouteOptions(dto: RouteOptionsRequestDto): Promise<RouteOptionItemDto[]> {
    const origin: LatLng = { lat: dto.originLat, lng: dto.originLng };
    const destination: LatLng = { lat: dto.destinationLat, lng: dto.destinationLng };

    const isIdentical =
      (origin.lat === destination.lat && origin.lng === destination.lng) ||
      (Math.abs(origin.lat - destination.lat) < 0.0001 &&
        Math.abs(origin.lng - destination.lng) < 0.0001);

    const distM = this.haversineDistance(origin, destination);
    if (isIdentical || distM < 100) {
      throw new BadRequestException('Điểm xuất phát và điểm đến không được trùng nhau');
    }

    // Gọi duy nhất 1 tuyến đường tối ưu nhất từ VietMap (paths[0], car profile)
    // Tắt alternatives để giảm 50-70% thời gian phản hồi API
    const optimalRoute = await this.routeProvider.route([origin, destination], 'car', {
      alternatives: false,
    });

    return [
      {
        routeIndex: 0,
        polyline: optimalRoute.polyline,
        distanceM: optimalRoute.distanceM,
        durationSec: optimalRoute.durationSec,
        hasToll: optimalRoute.hasToll ?? false,
        hasCongestion: optimalRoute.hasCongestion ?? false,
        tollCost: optimalRoute.tollCost ?? 0,
      },
    ];
  }

  // ──────────── Zone Preview (task 2.2) ────────────

  async getZonePreview(
    lat: number,
    lng: number,
    minutes: number,
    vehicle: 'car' | 'motorcycle' = 'car',
  ): Promise<IsochroneResult> {
    return this.mapboxIsochrone.getIsochronePolygon({ lat, lng }, minutes, vehicle);
  }

  // ──────────── Create Trip (task 2.4) ────────────

  async createTrip(
    driverId: number,
    dto: CreateTripDto,
  ): Promise<CreateTripResponseDto> {
    // ── (a) Validation (và đồng bộ driverId / vehicleId thực tế trong DB) ──
    driverId = await this.validateTrip(driverId, dto);

    // ── (b) Decode polyline ──
    const decodedPoints = this.routeCalculator.decodePolyline(dto.encodedPolyline);
    if (decodedPoints.length < 2) {
      throw new BadRequestException('Polyline không hợp lệ (cần ≥ 2 điểm)');
    }

    // ── (c) Tính X, Y ──
    const exitEntry = this.routeCalculator.calculateExitEntryPoints(
      decodedPoints,
      dto.routeDurationSec,
      dto.pickupTimeLimitMin,
      dto.dropoffTimeLimitMin,
    );

    // ── (c.1) Trích xuất đoạn highway segment EK ──
    const highwaySegmentPolyline = this.routeCalculator.extractHighwaySegment(
      decodedPoints,
      { lat: exitEntry.exitLat, lng: exitEntry.exitLng },
      { lat: exitEntry.entryLat, lng: exitEntry.entryLng },
    );

    // ── (d) Lấy polygon Isochrone cho vùng đón/trả ──
    const [pickupIso, dropoffIso] = await Promise.all([
      this.mapboxIsochrone.getIsochronePolygon(
        { lat: dto.originLat, lng: dto.originLng },
        dto.pickupTimeLimitMin,
      ),
      this.mapboxIsochrone.getIsochronePolygon(
        { lat: dto.destinationLat, lng: dto.destinationLng },
        dto.dropoffTimeLimitMin,
      ),
    ]);

    // ── (f) Tính ΔA, HA từ SystemConfig ──
    const [deltaAFactor, hAMin, hAFactor] = await Promise.all([
      this.sysConfig.getNumber('DELTA_A_FACTOR'),
      this.sysConfig.getNumber('H_A_MIN'),
      this.sysConfig.getNumber('H_A_FACTOR'),
    ]);

    // ── (b) Tính toán thời gian khởi hành từ Target Arrival Time (R1) ──
    let targetArrivalDate: Date;
    let departureDate: Date;
    let plannedArrival: Date;

    if (dto.targetArrivalTime) {
      targetArrivalDate = new Date(dto.targetArrivalTime);
      const directDurationMs = (dto.routeDurationSec || 0) * 1000;
      departureDate = dto.departureTime
        ? new Date(dto.departureTime)
        : new Date(targetArrivalDate.getTime() - directDurationMs);
      plannedArrival = targetArrivalDate;
    } else {
      // Fallback backward compatibility cho legacy clients/tests
      departureDate = new Date(dto.departureTime!);
      plannedArrival = new Date(departureDate.getTime() + (dto.routeDurationSec || 0) * 1000);
      targetArrivalDate = plannedArrival;
    }

    const trip = await this.prisma.trip.create({
      data: {
        driverId,
        vehicleId: dto.vehicleId,
        originAddress: dto.originAddress,
        originLat: dto.originLat,
        originLng: dto.originLng,
        destinationAddress: dto.destinationAddress,
        destinationLat: dto.destinationLat,
        destinationLng: dto.destinationLng,
        departureTime: departureDate,
        targetArrivalTime: targetArrivalDate,
        estimatedArrival: plannedArrival,
        availableSeats: dto.seatsOffered,
        pricePerSeat: dto.pricePerSeat,
        pickupTimeLimitMin: dto.pickupTimeLimitMin,
        dropoffTimeLimitMin: dto.dropoffTimeLimitMin,
        optimizationMode: dto.optimizationMode,
        bookingCutoffMin: dto.bookingCutoffMin ?? 120,
        seatsOffered: dto.seatsOffered,
        exitPointLat: exitEntry.exitLat,
        exitPointLng: exitEntry.exitLng,
        entryPointLat: exitEntry.entryLat,
        entryPointLng: exitEntry.entryLng,
        luggagePolicy: dto.luggagePolicy ?? 'NONE',
        images: Array.isArray(dto.images) ? dto.images.slice(0, 6) : [],
        freezeBeforeMin: dto.freezeBeforeMin ?? 1440,
        driverNote: dto.driverNote ?? null,
        status: 'OPEN_FOR_BOOKING',
      },
    });

    // ── (c) Lưu RouteDetail (encoded polyline + khoảng cách + thời gian + highway segment EK dạng GeoJSON) ──
    const highwaySegmentGeoJson = highwaySegmentPolyline
      ? this.routeCalculator.polylineToGeoJson(highwaySegmentPolyline)
      : null;

    await this.prisma.routeDetail.create({
      data: {
        tripId: trip.id,
        encodedPolyline: dto.encodedPolyline,
        totalDistanceKm: Math.round(dto.routeDistanceM / 10) / 100, // m → km (2 dp)
        totalDurationMin: Math.round(dto.routeDurationSec / 60),
        highwaySegmentPolyline: highwaySegmentGeoJson,
      },
    });

    // ── (c) Lưu route_line PostGIS ──
    const routeLineGeoJson = this.routeCalculator.polylineToGeoJson(dto.encodedPolyline);
    const pickupZoneGeoJson = this.extractPolygonGeoJson(pickupIso);
    const dropoffZoneGeoJson = this.extractPolygonGeoJson(dropoffIso);

    await this.postgis.updateTripGeometries(trip.id, {
      routeLineGeoJson,
      pickupZoneGeoJson,
      dropoffZoneGeoJson,
    });

    // ── (g) Tạo 2 RouteStop gốc (ORIGIN & DESTINATION) ──
    await this.prisma.routeStop.createMany({
      data: [
        {
          tripId: trip.id,
          stopType: 'ORIGIN',
          stopOrder: 1,
          latitude: dto.originLat,
          longitude: dto.originLng,
          address: dto.originAddress,
          routePosition: 0,
          phase: 'PICKUP_ZONE',
          status: 'PENDING',
          plannedDeparture: departureDate,
        },
        {
          tripId: trip.id,
          stopType: 'DESTINATION',
          stopOrder: 10,
          latitude: dto.destinationLat,
          longitude: dto.destinationLng,
          address: dto.destinationAddress,
          routePosition: 1,
          phase: 'DROPOFF_ZONE',
          status: 'PENDING',
          plannedArrival: targetArrivalDate,
        },
      ],
    });

    // ── (i) Schedule BullMQ jobs: freeze-trip (T-24h hoặc freezeBeforeMin), remind-driver (T-60m), remind-passenger (T-30m) ──
    if (this.schedulerService) {
      const freezeAnchor = targetArrivalDate ?? departureDate;
      const freezeBeforeMin = dto.freezeBeforeMin ?? 1440;
      await this.schedulerService.scheduleTripJobs(
        trip.id,
        freezeAnchor,
        freezeBeforeMin,
        departureDate,
      );
    }

    this.logger.log(
      `Trip #${trip.id} created: ${dto.originAddress} → ${dto.destinationAddress}, ` +
      `seats=${dto.seatsOffered}, X=(${exitEntry.exitLat.toFixed(4)},${exitEntry.exitLng.toFixed(4)}), ` +
      `Y=(${exitEntry.entryLat.toFixed(4)},${exitEntry.entryLng.toFixed(4)})`,
    );

    return {
      tripId: trip.id,
      status: 'OPEN_FOR_BOOKING',
      originAddress: dto.originAddress,
      destinationAddress: dto.destinationAddress,
      targetArrivalTime: targetArrivalDate.toISOString(),
      departureTime: departureDate.toISOString(),
      estimatedArrival: plannedArrival.toISOString(),
      seatsOffered: dto.seatsOffered,
      pricePerSeat: dto.pricePerSeat,
      pickupTimeLimitMin: dto.pickupTimeLimitMin,
      dropoffTimeLimitMin: dto.dropoffTimeLimitMin,
      exitPoint: { lat: exitEntry.exitLat, lng: exitEntry.exitLng },
      entryPoint: { lat: exitEntry.entryLat, lng: exitEntry.entryLng },
      highwaySegmentPolyline: highwaySegmentPolyline ?? undefined,
      message: 'Chuyến xe đã được đăng thành công!',
    };
  }

  // ──────────── Private Helpers ────────────

  private async validateTrip(driverId: number, dto: CreateTripDto): Promise<number> {
    // Kiểm tra khoảng cách A→B ≥ 20km
    const distanceM = await this.postgis.calcDistanceMeters(
      { lat: dto.originLat, lng: dto.originLng },
      { lat: dto.destinationLat, lng: dto.destinationLng },
    );
    if (distanceM < 20000) {
      throw new BadRequestException(
        `Khoảng cách A→B quá ngắn (${(distanceM / 1000).toFixed(1)} km). ` +
        `Yêu cầu tối thiểu 20 km cho chuyến xe ghép.`,
      );
    }

    // R1: Kiểm tra tính khả thi của Target Arrival Time và Thời gian xuất phát tính toán
    let targetArrivalDate: Date | null = dto.targetArrivalTime ? new Date(dto.targetArrivalTime) : null;
    let departureDate: Date;

    if (targetArrivalDate) {
      if (isNaN(targetArrivalDate.getTime()) || targetArrivalDate.getTime() <= Date.now()) {
        throw new BadRequestException('Thời gian đến đích mong muốn phải sau thời điểm hiện tại');
      }
      const directDurationMs = (dto.routeDurationSec || 0) * 1000;
      departureDate = dto.departureTime
        ? new Date(dto.departureTime)
        : new Date(targetArrivalDate.getTime() - directDurationMs);
    } else if (dto.departureTime) {
      departureDate = new Date(dto.departureTime);
    } else {
      throw new BadRequestException('Vui lòng nhập thời gian đến đích mong muốn (Target Arrival Time)');
    }

    if (isNaN(departureDate.getTime()) || departureDate.getTime() <= Date.now()) {
      throw new BadRequestException(
        'Thời gian khởi hành tính toán phải sau thời điểm hiện tại. Vui lòng chọn giờ đến muộn hơn.',
      );
    }

    // R2/R3: Chuyến đi tự động chốt lịch trước 24h nên giờ đến đích phải cách hiện tại > 24h để mở đặt chỗ
    if (targetArrivalDate && targetArrivalDate.getTime() <= Date.now() + 24 * 60 * 60 * 1000) {
      throw new BadRequestException(
        'Thời gian đến đích phải cách hiện tại ít nhất 24 giờ (do hệ thống tự động chốt chuyến trước 24 giờ)',
      );
    }

    // Kiểm tra xe thuộc tài xế đang đăng nhập trong DB
    let vehicle = await this.prisma.vehicle.findFirst({
      where: {
        id: dto.vehicleId,
        driverId,
        isActive: true,
      },
    });

    // Nếu FE chưa kịp đồng bộ vehicleId của tài xế đang đăng nhập, lấy đúng xe mặc định của chính driverId đó trong DB
    if (!vehicle && driverId) {
      vehicle = await this.prisma.vehicle.findFirst({
        where: {
          driverId,
          isActive: true,
        },
        orderBy: { isDefault: 'desc' },
      });
      if (vehicle) {
        this.logger.log(
          `Đồng bộ xe đăng ký của tài xế driverId=${driverId}: vehicleId=${vehicle.id} (${vehicle.licensePlate})`,
        );
        dto.vehicleId = vehicle.id;
      }
    }

    if (!vehicle) {
      throw new NotFoundException('Xe không tồn tại hoặc không thuộc tài xế');
    }

    // Kiểm tra không trùng chuyến khác cùng ngày (cùng khoảng thời gian ±2h)
    const twoHoursBefore = new Date(departureDate.getTime() - 2 * 60 * 60 * 1000);
    const twoHoursAfter = new Date(departureDate.getTime() + 2 * 60 * 60 * 1000);

    const conflictTrip = await this.prisma.trip.findFirst({
      where: {
        driverId,
        departureTime: {
          gte: twoHoursBefore,
          lte: twoHoursAfter,
        },
        status: {
          in: ['OPEN_FOR_BOOKING', 'PARTIALLY_BOOKED', 'FULL', 'IN_PROGRESS'],
        },
      },
    });
    if (conflictTrip) {
      if (process.env.NODE_ENV === 'development') {
        this.logger.warn(
          `[DEV MODE] Bỏ qua kiểm tra trùng lặp chuyến xe (±2h) cho driver ${driverId} (Trip conflict #${conflictTrip.id}) để phục vụ test tính năng.`,
        );
      } else {
        throw new BadRequestException(
          'Bạn đã có chuyến xe khác trong khoảng ±2h của thời gian khởi hành này',
        );
      }
    }

    return driverId;
  }


  private extractPolygonGeoJson(iso: IsochroneResult): string | null {
    if (!iso.features || iso.features.length === 0) return null;

    const feature = iso.features[0];
    if (!feature.geometry) return null;

    return JSON.stringify(feature.geometry);
  }

  private haversineDistance(p1: LatLng, p2: LatLng): number {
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
}
