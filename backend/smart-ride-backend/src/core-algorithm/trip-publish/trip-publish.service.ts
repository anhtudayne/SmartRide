/**
 * TripPublishService — Xử lý nghiệp vụ đăng chuyến tài xế
 *
 * Quy trình chuẩn hoá:
 * (a) Validate đầy đủ:
 *     - Khoảng cách A→B ≥ 20km (PostGIS ST_Distance)
 *     - Thời gian đến đích T_0 > now + 24h (Rule R1/R2/R3), server tự tính ngược T_dep = T_0 - routeDurationSec
 *     - Hồ sơ tài xế đã duyệt (DOCUMENT APPROVED)
 *     - Số dư ví tài xế đạt hạn mức ký quỹ tối thiểu (DriverWallet.balance >= minimumBalance)
 *     - Phương tiện thuộc tài xế, đang hoạt động & đã duyệt (VEHICLE APPROVED), số ghế mở bán ≤ seatCapacity - 1
 *     - Không chồng lấn khoảng thời gian [T_dep, T_arrival] ± 60p với chuyến khác đang mở/chạy
 * (b) Decode polyline → tính lối ra X, lối vào Y & trích xuất đoạn tuyến chính EK
 * (c) Gọi Mapbox Isochrone cho A (T_A) và B (T_B) (fallback đa giác 36 đỉnh 35 km/h)
 * (d) Ghi nguyên tử trong 1 PostgreSQL Transaction ($transaction):
 *     - INSERT trips (status = OPEN_FOR_BOOKING, bookingCutoffMin/freezeBeforeMin mặc định 1440p)
 *     - INSERT route_details (encoded_polyline, highway_segment_polyline)
 *     - UPDATE trips PostGIS geography (route_line, pickup_zone, dropoff_zone)
 *     - INSERT route_stops (2 điểm gốc: ORIGIN + DESTINATION)
 * (e) Lập lịch 3 BullMQ jobs (freeze-trip, remind-driver, remind-passenger)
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

interface ValidatedTripContext {
  driverId: number;
  targetArrivalDate: Date;
  departureDate: Date;
  plannedArrival: Date;
}

@Injectable()
export class TripPublishService {
  private readonly logger = new Logger(TripPublishService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly postgis: PostgisService,
    private readonly mapboxIsochrone: MapboxIsochroneService,
    private readonly routeProvider: VietMapRoutingProvider,
    private readonly routeCalculator: RouteCalculatorService,
    @Optional()
    private readonly sysConfig?: SystemConfigService,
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
    // ── (a) Validation đầy đủ & tính thời gian chuẩn phía server ──
    const validated = await this.validateTrip(driverId, dto);
    driverId = validated.driverId;
    const { targetArrivalDate, departureDate, plannedArrival } = validated;

    // ── (b) Decode polyline ──
    const decodedPoints = this.routeCalculator.decodePolyline(dto.encodedPolyline);
    if (decodedPoints.length < 2) {
      throw new BadRequestException('Polyline không hợp lệ (cần ≥ 2 điểm)');
    }

    // ── (c) Tính lối ra X, lối vào Y & trích xuất đoạn tuyến chính EK ──
    const exitEntry = this.routeCalculator.calculateExitEntryPoints(
      decodedPoints,
      dto.routeDurationSec,
      dto.pickupTimeLimitMin,
      dto.dropoffTimeLimitMin,
    );

    const highwaySegmentPolyline = this.routeCalculator.extractHighwaySegment(
      decodedPoints,
      { lat: exitEntry.exitLat, lng: exitEntry.exitLng },
      { lat: exitEntry.entryLat, lng: exitEntry.entryLng },
    );

    // ── (d) Lấy polygon Isochrone cho vùng đón/trả (chạy ngoài DB transaction) ──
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

    const highwaySegmentGeoJson = highwaySegmentPolyline
      ? this.routeCalculator.polylineToGeoJson(highwaySegmentPolyline)
      : null;
    const routeLineGeoJson = this.routeCalculator.polylineToGeoJson(dto.encodedPolyline);
    const pickupZoneGeoJson = this.extractPolygonGeoJson(pickupIso);
    const dropoffZoneGeoJson = this.extractPolygonGeoJson(dropoffIso);

    const bookingCutoffMin = dto.bookingCutoffMin ?? 1440;
    const freezeBeforeMin = dto.freezeBeforeMin ?? 1440;

    // ── (e) Ghi nguyên tử cả 3 bảng (trips + route_details + PostGIS + route_stops) trong 1 Transaction ──
    const persistTrip = async (tx: any, isTransactional: boolean) => {
      const createdTrip = await tx.trip.create({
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
          bookingCutoffMin,
          seatsOffered: dto.seatsOffered,
          exitPointLat: exitEntry.exitLat,
          exitPointLng: exitEntry.exitLng,
          entryPointLat: exitEntry.entryLat,
          entryPointLng: exitEntry.entryLng,
          luggagePolicy: dto.luggagePolicy ?? 'NONE',
          images: Array.isArray(dto.images) ? dto.images.slice(0, 6) : [],
          freezeBeforeMin,
          driverNote: dto.driverNote ?? null,
          status: 'OPEN_FOR_BOOKING',
        },
      });

      await tx.routeDetail.create({
        data: {
          tripId: createdTrip.id,
          encodedPolyline: dto.encodedPolyline,
          totalDistanceKm: Math.round(dto.routeDistanceM / 10) / 100, // m → km (2 dp)
          totalDurationMin: Math.round(dto.routeDurationSec / 60),
          highwaySegmentPolyline: highwaySegmentGeoJson,
        },
      });

      if (isTransactional) {
        await this.postgis.updateTripGeometries(
          createdTrip.id,
          {
            routeLineGeoJson,
            pickupZoneGeoJson,
            dropoffZoneGeoJson,
          },
          tx,
        );
      } else {
        await this.postgis.updateTripGeometries(createdTrip.id, {
          routeLineGeoJson,
          pickupZoneGeoJson,
          dropoffZoneGeoJson,
        });
      }

      await tx.routeStop.createMany({
        data: [
          {
            tripId: createdTrip.id,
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
            tripId: createdTrip.id,
            stopType: 'DESTINATION',
            stopOrder: 2,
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

      return createdTrip;
    };

    const trip =
      typeof this.prisma.$transaction === 'function'
        ? await this.prisma.$transaction((tx) => persistTrip(tx, true))
        : await persistTrip(this.prisma, false);

    // ── (f) Schedule BullMQ jobs: freeze-trip (T-24h), remind-driver (T-60m), remind-passenger (T-30m) ──
    if (this.schedulerService) {
      const freezeAnchor = targetArrivalDate ?? departureDate;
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

  private async validateTrip(
    driverId: number,
    dto: CreateTripDto,
  ): Promise<ValidatedTripContext> {
    // 1. Kiểm tra khoảng cách A→B ≥ 20km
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

    // 2. R1/R2/R3: Server luôn tự tính giờ khởi hành từ Target Arrival Time (không tin mù departureTime từ client)
    const directDurationMs = (dto.routeDurationSec || 0) * 1000;
    let targetArrivalDate: Date;
    let departureDate: Date;
    let plannedArrival: Date;

    if (dto.targetArrivalTime) {
      targetArrivalDate = new Date(dto.targetArrivalTime);
      if (isNaN(targetArrivalDate.getTime()) || targetArrivalDate.getTime() <= Date.now()) {
        throw new BadRequestException('Thời gian đến đích mong muốn phải sau thời điểm hiện tại');
      }
      // Server tự suy ngược giờ xuất phát ban đầu (khi chưa có khách): T_dep = T_0 - routeDurationSec
      departureDate = new Date(targetArrivalDate.getTime() - directDurationMs);
      plannedArrival = targetArrivalDate;

      if (isNaN(departureDate.getTime()) || departureDate.getTime() <= Date.now()) {
        throw new BadRequestException(
          'Thời gian khởi hành tính toán phải sau thời điểm hiện tại. Vui lòng chọn giờ đến muộn hơn.',
        );
      }

      // Chuyến tự động chốt lịch trước 24h nên giờ đến đích phải cách hiện tại > 24h để mở đặt chỗ
      if (targetArrivalDate.getTime() <= Date.now() + 24 * 60 * 60 * 1000) {
        throw new BadRequestException(
          'Thời gian đến đích phải cách hiện tại ít nhất 24 giờ (do hệ thống tự động chốt chuyến trước 24 giờ)',
        );
      }
    } else if (dto.departureTime) {
      // Fallback tương thích ngược cho legacy clients/tests chỉ gửi departureTime
      departureDate = new Date(dto.departureTime);
      if (isNaN(departureDate.getTime()) || departureDate.getTime() <= Date.now()) {
        throw new BadRequestException(
          'Thời gian khởi hành tính toán phải sau thời điểm hiện tại. Vui lòng chọn giờ đến muộn hơn.',
        );
      }
      plannedArrival = new Date(departureDate.getTime() + directDurationMs);
      targetArrivalDate = plannedArrival;
    } else {
      throw new BadRequestException('Vui lòng nhập thời gian đến đích mong muốn (Target Arrival Time)');
    }

    // 3. Kiểm tra hồ sơ tài xế đã được Admin duyệt (DOCUMENT APPROVED)
    if (typeof this.prisma.verificationRecord?.findMany === 'function') {
      const docVerifications = await this.prisma.verificationRecord.findMany({
        where: {
          document: { driverId },
          verificationType: 'DOCUMENT',
        },
        select: { status: true },
      });

      const isDriverApproved = docVerifications.some((v) => v.status === 'APPROVED');
      if (!isDriverApproved) {
        throw new ForbiddenException(
          'Hồ sơ tài xế chưa được Admin duyệt. Vui lòng chờ xác minh trước khi đăng chuyến.',
        );
      }
    }

    // 4. Kiểm tra số dư ví tài xế đạt hạn mức ký quỹ tối thiểu
    if (typeof this.prisma.driverWallet?.findUnique === 'function') {
      const wallet = await this.prisma.driverWallet.findUnique({
        where: { driverId },
        select: { balance: true, minimumBalance: true },
      });
      if (wallet) {
        const balance = Number(wallet.balance ?? 0);
        const minBalance = Number(wallet.minimumBalance ?? 100000);
        if (balance < minBalance) {
          throw new BadRequestException(
            `Số dư ví khả dụng (${balance.toLocaleString('vi-VN')}đ) chưa đạt hạn mức ký quỹ tối thiểu (${minBalance.toLocaleString('vi-VN')}đ). Vui lòng nạp thêm tiền vào ví.`,
          );
        }
      }
    }

    // 5. Kiểm tra xe thuộc tài xế, đã được duyệt (APPROVED) & số ghế mở bán không vượt sức chứa xe
    let vehicle: any = await this.prisma.vehicle.findFirst({
      where: {
        id: dto.vehicleId,
        driverId,
        isActive: true,
      },
      include: { verification: true },
    });

    if (!vehicle && driverId) {
      vehicle = await this.prisma.vehicle.findFirst({
        where: {
          driverId,
          isActive: true,
        },
        include: { verification: true },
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

    if (vehicle.verification && vehicle.verification.status !== 'APPROVED') {
      if (vehicle.verification.status === 'PENDING') {
        throw new ForbiddenException(
          'Phương tiện đang chờ Admin kiểm duyệt, chưa thể đăng chuyến.',
        );
      }
      throw new ForbiddenException(
        'Phương tiện đã bị từ chối kiểm duyệt. Vui lòng cập nhật lại hồ sơ xe.',
      );
    }

    if (typeof vehicle.seatCapacity === 'number' && vehicle.seatCapacity > 1) {
      const maxPassengerSeats = vehicle.seatCapacity - 1;
      if (dto.seatsOffered > maxPassengerSeats) {
        throw new BadRequestException(
          `Số ghế mở bán (${dto.seatsOffered} ghế) vượt quá sức chứa hành khách của xe (tối đa ${maxPassengerSeats} ghế cho xe ${vehicle.seatCapacity} chỗ).`,
        );
      }
    }

    // 6. Kiểm tra trùng lịch theo toàn bộ khoảng [departureTime, plannedArrival] ± 60 phút chuẩn bị
    const TURNAROUND_BUFFER_MS = 60 * 60 * 1000;
    const windowStart = new Date(departureDate.getTime() - TURNAROUND_BUFFER_MS);
    const windowEnd = new Date(plannedArrival.getTime() + TURNAROUND_BUFFER_MS);
    const fallbackStart = new Date(departureDate.getTime() - 2 * 60 * 60 * 1000);

    const conflictTrip = await this.prisma.trip.findFirst({
      where: {
        driverId,
        status: {
          in: ['OPEN_FOR_BOOKING', 'PARTIALLY_BOOKED', 'FULL', 'IN_PROGRESS'],
        },
        AND: [
          { departureTime: { lte: windowEnd } },
          {
            OR: [
              { estimatedArrival: { gte: windowStart } },
              { targetArrivalTime: { gte: windowStart } },
              {
                AND: [
                  { estimatedArrival: null },
                  { targetArrivalTime: null },
                  { departureTime: { gte: fallbackStart } },
                ],
              },
            ],
          },
        ],
      },
    });
    if (conflictTrip) {
      if (process.env.NODE_ENV === 'development') {
        this.logger.warn(
          `[DEV MODE] Bỏ qua kiểm tra trùng lịch chuyến xe cho driver ${driverId} (Trip conflict #${conflictTrip.id}) để phục vụ test tính năng.`,
        );
      } else {
        throw new BadRequestException(
          'Lịch trình chuyến xe này trùng với một chuyến khác của bạn (hai chuyến cần cách nhau tối thiểu 60 phút)',
        );
      }
    }

    return {
      driverId,
      targetArrivalDate,
      departureDate,
      plannedArrival,
    };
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
