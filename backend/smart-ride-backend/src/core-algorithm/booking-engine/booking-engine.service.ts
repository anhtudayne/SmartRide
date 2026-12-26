import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import {
  BookingStatus,
  NotificationType,
  PaymentStatus,
  RefundStatus,
  ServiceMode,
  StopPhase as PrismaStopPhase,
  StopStatus,
  StopType as PrismaStopType,
  TripStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MatrixBuilderService } from '../routing/matrix-builder.service.js';
import { ROUTE_PROVIDER } from '../routing/routing.constants.js';
import type { RoutingProvider } from '../routing/interfaces/routing-provider.interface.js';
import { LatLng } from '../routing/interfaces/types.js';
import { PhaseDecomposerService } from '../optimization/phase-decomposer.service.js';
import { ConstraintCheckerService } from '../optimization/constraint-checker.service.js';
import {
  ALPHA_VALUES,
  OptimizationMode,
  Stop,
  StopPhase,
  StopType,
} from '../optimization/optimization.types.js';
import { SystemConfigService } from '../system-config/system-config.service.js';
import {
  EnRouteMeetingPoint,
  EnRouteMeetingPointService,
} from '../geo/en-route-meeting-point.service.js';
import { EN_ROUTE_CORRIDOR_METERS } from '../trip-search/postgis-filter.service.js';
import { EtaCalculatorService, EtaCalculationResult } from './eta-calculator.service.js';
import {
  CancelBookingEngineDto,
  CreateBookingEngineDto,
} from './dto/create-booking.dto.js';
import {
  BookingResultDto,
  CancelBookingResultDto,
  RouteStopOutputDto,
} from './dto/booking-result.dto.js';

interface SpatialPlacementInfo {
  hasRealPostgisGeometry: boolean;
  isDoorToDoorPickup: boolean;
  isDoorToDoorDropoff: boolean;
  isEnRoutePickup: boolean;
  isEnRouteDropoff: boolean;
  isPickupInOriginZone: boolean;
  isDropoffInOriginZone: boolean;
  isPickupInDestZone: boolean;
  isDropoffInDestZone: boolean;
  pickupFraction: number;
  dropoffFraction: number;
  closestPickupOnRoute?: { lat: number; lng: number };
  pickupWalkDistanceMeters?: number;
  closestDropoffOnRoute?: { lat: number; lng: number };
  dropoffWalkDistanceMeters?: number;
}

@Injectable()
export class BookingEngineService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BookingEngineService.name);
  private readonly redis: Redis | null = null;

  /**
   * In-memory fallback lock map khi chạy môi trường test / dev không bật Redis
   * Key: lock:trip:{tripId} -> { token, expiresAt }
   */
  private readonly memoryLocks = new Map<string, { token: string; expiresAt: number }>();
  private readonly LOCK_TTL_SECONDS = 120; // 2 phút theo đặc tả 4.2(b)
  private readonly FIXED_CUTOFF_MINUTES = 24 * 60; // 24 giờ (1440 phút) theo quy tắc R2/R3 mốc T_0 - 24h
  private readonly DEFAULT_BOOKING_HOLD_MINUTES = 10; // Giữ ghế tạm 10 phút chờ thanh toán PayOS VietQR

  constructor(
    private readonly prisma: PrismaService,
    private readonly matrixBuilder: MatrixBuilderService,
    @Inject(ROUTE_PROVIDER)
    private readonly routeProvider: RoutingProvider,
    private readonly phaseDecomposer: PhaseDecomposerService,
    private readonly constraintChecker: ConstraintCheckerService,
    private readonly etaCalculator: EtaCalculatorService,
    @Optional()
    private readonly systemConfig?: SystemConfigService,
    @Optional()
    private readonly configService?: ConfigService,
    @Optional()
    private readonly enRouteMeetingPoint?: EnRouteMeetingPointService,
    @Optional()
    @InjectQueue('expire-booking')
    private readonly expireBookingQueue?: Queue,
  ) {
    if (this.configService) {
      try {
        this.redis = new Redis({
          host: this.configService.get<string>('REDIS_HOST', 'localhost'),
          port: this.configService.get<number>('REDIS_PORT', 6379),
          password: this.configService.get<string>('REDIS_PASSWORD') || undefined,
          lazyConnect: true,
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
        });

        this.redis.on('error', (err) => {
          this.logger.debug(`Redis error in BookingEngineService: ${err.message}`);
        });
      } catch {
        // Fallback to in-memory lock
      }
    }
  }

  onModuleInit() {
    if (this.redis) {
      this.redis.connect().catch(() => {
        // Fallback to in-memory lock seamlessly
      });
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        // ignore
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TASK 4.2 & 4.3: ĐẶT CHỖ + DYNAMIC RE-OPTIMIZATION + COMMIT 3 PHA
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Đặt chỗ tức thời (100% AUTO_ACCEPT) kèm Dynamic Re-optimization:
   * 1. Giữ khóa phân tán Redis SETNX `lock:trip:{tripId}` (chống Race Condition)
   * 2. Validate trạng thái chuyến, ghế trống, cutoff cố định 120 phút (T-2h), trạng thái Freeze
   * 3. Phân tích không gian PostGIS & bổ sung ma trận VietMap Matrix v4
   * 4. Phân rã 3 pha + Giải Seat-weighted Held-Karp tự do (xác định lại G và H)
   * 5. Định tuyến đoạn giữa G -> (J) -> H qua VietMap Route v4
   * 6. Lan truyền ETA toàn tuyến & Kiểm tra 6 ràng buộc cứng (C1 - C6) cho tất cả hành khách
   * 7. Transaction Commit: Tạo Booking PENDING (giữ chỗ tạm 10 phút chờ thanh toán PayOS), cập nhật RouteStop 3 pha, lan truyền ETA ngầm cho khách cũ
   */
  async createBooking(
    passengerId: number,
    rawDto: CreateBookingEngineDto,
  ): Promise<BookingResultDto> {
    const normalized = this.normalizeBookingInput(rawDto);
    const {
      tripId,
      seats,
      pickupLat,
      pickupLng,
      pickupAddress,
      dropoffLat,
      dropoffLng,
      dropoffAddress,
      rideRequestId,
    } = normalized;

    // ── Bước (b): Giữ ghế tạm bằng Distributed Lock (Redis SETNX EX 120) ──
    const lockToken = await this.acquireTripLock(tripId, passengerId);

    try {
      // ── Bước (a): Truy vấn thông tin chuyến mới nhất (bên trong Lock) & Validate đầu vào ──
      const trip = await this.prisma.trip.findUnique({
        where: { id: tripId },
        include: {
          driver: {
            include: {
              user: { select: { id: true, fullname: true, avatarUrl: true } },
            },
          },
          vehicle: true,
          routeDetail: true,
          routeStops: {
            orderBy: { stopOrder: 'asc' },
          },
          bookings: {
            where: {
              status: { in: [BookingStatus.CONFIRMED, BookingStatus.PENDING] },
            },
          },
        },
      });

      if (!trip) {
        throw new NotFoundException('Chuyến đi không tồn tại');
      }

      // Chặn tài xế tự đặt chuyến của chính mình
      if (trip.driver?.userId === passengerId) {
        throw new BadRequestException(
          'Tài xế không thể tự đặt chỗ trên chuyến xe của chính mình',
        );
      }

      // Kiểm tra trạng thái Freeze (T-24h)
      if (trip.isFrozen) {
        throw new ConflictException({
          code: 'TRIP_FROZEN',
          message:
            'Chuyến xe đã được khoá lộ trình cam kết (Freeze T-24h), không thể nhận thêm đặt chỗ mới',
          tripId,
        });
      }

      // Kiểm tra hạn chót nhận khách 24h trước Target Arrival Time (R2/R3) hoặc bookingCutoffMin
      const now = new Date();
      if (trip.targetArrivalTime) {
        const freezeThreshold = new Date(
          trip.targetArrivalTime.getTime() - 24 * 60 * 60 * 1000,
        );
        if (now.getTime() >= freezeThreshold.getTime()) {
          throw new BadRequestException({
            code: 'CUTOFF_EXCEEDED',
            message:
              'Đã quá thời hạn đặt chỗ (hệ thống chốt chuyến 24 giờ trước thời gian đến đích cam kết)',
            tripId,
          });
        }
      } else {
        const cutoffMin = Math.max(
          trip.bookingCutoffMin ?? 120,
          120,
        );
        const timeUntilDepartureMs =
          new Date(trip.departureTime).getTime() - now.getTime();
        if (timeUntilDepartureMs < cutoffMin * 60 * 1000) {
          throw new BadRequestException({
            code: 'CUTOFF_EXCEEDED',
            message: `Đã quá thời hạn đặt chỗ (hệ thống đóng nhận khách ${cutoffMin} phút trước giờ khởi hành)`,
            tripId,
          });
        }
      }

      // Kiểm tra trạng thái chuyến
      if (
        trip.status !== TripStatus.OPEN_FOR_BOOKING &&
        trip.status !== TripStatus.PARTIALLY_BOOKED &&
        trip.status !== TripStatus.PUBLISHED
      ) {
        throw new ConflictException({
          code: 'INSUFFICIENT_SEATS',
          message:
            trip.status === TripStatus.FULL
              ? 'Chuyến xe đã hết chỗ trống'
              : 'Chuyến đi hiện không mở nhận đặt chỗ',
          tripId,
        });
      }

      // Kiểm tra ghế trống thô
      if (trip.availableSeats < seats) {
        throw new ConflictException({
          code: 'INSUFFICIENT_SEATS',
          message: `Không đủ ghế trống. Chuyến xe chỉ còn ${trip.availableSeats} ghế trống`,
          tripId,
        });
      }

      // Kiểm tra trùng lặp booking (cùng hành khách đặt trùng điểm đón/trả trên cùng chuyến)
      const duplicateBooking = (trip.bookings || []).find(
        (b: any) =>
          b.passengerId === passengerId &&
          Math.abs(Number(b.pickupLat) - pickupLat) < 0.0001 &&
          Math.abs(Number(b.pickupLng) - pickupLng) < 0.0001 &&
          Math.abs(Number(b.dropoffLat) - dropoffLat) < 0.0001 &&
          Math.abs(Number(b.dropoffLng) - dropoffLng) < 0.0001,
      );
      if (duplicateBooking) {
        throw new ConflictException({
          code: 'DUPLICATE_BOOKING',
          message: 'Bạn đã có vé xác nhận tại cùng điểm đón và điểm trả trên chuyến xe này',
          tripId,
        });
      }

      // ── Bước (c): Phân tích không gian PostGIS (H6, H9, hành lang 20km) & kiểm tra H7/H8 chống bypass ──
      const spatialInfo = await this.evaluateSpatialPlacement(
        trip,
        { lat: pickupLat, lng: pickupLng },
        { lat: dropoffLat, lng: dropoffLng },
      );

      // Nếu có dữ liệu PostGIS thật, kiểm tra bổ sung Tầng 3 Matrix Detour & Isochrone (H7/H8) cho đầu DOOR_TO_DOOR
      // ngăn chặn tuyệt đối việc gọi thẳng API POST /v1/bookings để bypass bộ lọc Tầng 3
      if (spatialInfo.hasRealPostgisGeometry) {
        await this.enforceMatrixDetourConstraints(
          trip,
          spatialInfo,
          { lat: pickupLat, lng: pickupLng },
          { lat: dropoffLat, lng: dropoffLng },
        );
      }

      // ── Bước (d), (e), (f): Phân rã 3 pha, giải Held-Karp, nối đoạn giữa G -> (J) -> H & Kiểm tra C1-C7 ──
      const vehicleCapacity =
        trip.seatsOffered || trip.vehicle?.seatCapacity || 4;

      const existingStops = this.buildExistingPassengerStops(
        trip.routeStops || [],
        trip.bookings || [],
        trip.routeDetail,
      );

      const isEnRoutePickup =
        spatialInfo.isEnRoutePickup || !spatialInfo.isDoorToDoorPickup;
      const isEnRouteDropoff =
        spatialInfo.isEnRouteDropoff || !spatialInfo.isDoorToDoorDropoff;

      // Tự động chốt điểm đón/trả dọc tuyến tại Trạm Xăng gần nhất sát tuyến (qua Redis cache từ bước Search hoặc VietMap POI v4)
      let pickupMeetingPoint: EnRouteMeetingPoint | undefined;
      let dropoffMeetingPoint: EnRouteMeetingPoint | undefined;

      if (this.enRouteMeetingPoint && (isEnRoutePickup || isEnRouteDropoff)) {
        const resolvedPair = await this.enRouteMeetingPoint
          .resolveMeetingPointPair({
            pickupInput:
              isEnRoutePickup && spatialInfo.closestPickupOnRoute
                ? {
                    tripId: trip.id,
                    passengerPoint: { lat: pickupLat, lng: pickupLng },
                    closestOnRoute: spatialInfo.closestPickupOnRoute,
                    routeFraction: spatialInfo.pickupFraction,
                    fallbackWalkDistanceMeters: spatialInfo.pickupWalkDistanceMeters,
                    role: 'PICKUP',
                  }
                : undefined,
            dropoffInput:
              isEnRouteDropoff && spatialInfo.closestDropoffOnRoute
                ? {
                    tripId: trip.id,
                    passengerPoint: { lat: dropoffLat, lng: dropoffLng },
                    closestOnRoute: spatialInfo.closestDropoffOnRoute,
                    routeFraction: spatialInfo.dropoffFraction,
                    fallbackWalkDistanceMeters: spatialInfo.dropoffWalkDistanceMeters,
                    role: 'DROPOFF',
                  }
                : undefined,
            fallbackPickupFraction: spatialInfo.pickupFraction,
            fallbackDropoffFraction: spatialInfo.dropoffFraction,
          })
          .catch(() => ({ pickup: undefined, dropoff: undefined }));

        pickupMeetingPoint = resolvedPair.pickup;
        dropoffMeetingPoint = resolvedPair.dropoff;
      }

      const effectivePickupLat = isEnRoutePickup
        ? pickupMeetingPoint?.lat ?? spatialInfo.closestPickupOnRoute?.lat ?? pickupLat
        : pickupLat;
      const effectivePickupLng = isEnRoutePickup
        ? pickupMeetingPoint?.lng ?? spatialInfo.closestPickupOnRoute?.lng ?? pickupLng
        : pickupLng;
      const effectivePickupFraction = isEnRoutePickup
        ? pickupMeetingPoint?.routeFraction ?? spatialInfo.pickupFraction
        : spatialInfo.pickupFraction;

      const effectiveDropoffLat = isEnRouteDropoff
        ? dropoffMeetingPoint?.lat ?? spatialInfo.closestDropoffOnRoute?.lat ?? dropoffLat
        : dropoffLat;
      const effectiveDropoffLng = isEnRouteDropoff
        ? dropoffMeetingPoint?.lng ?? spatialInfo.closestDropoffOnRoute?.lng ?? dropoffLng
        : dropoffLng;
      const effectiveDropoffFraction = isEnRouteDropoff
        ? dropoffMeetingPoint?.routeFraction ?? spatialInfo.dropoffFraction
        : spatialInfo.dropoffFraction;

      // Kiểm tra trùng lặp lần 2 theo tọa độ sau khi snap Trạm Xăng (chặn double-tap với vé EN_ROUTE)
      const duplicateSnappedBooking = (trip.bookings || []).find(
        (b: any) =>
          b.passengerId === passengerId &&
          Math.abs(Number(b.pickupLat) - effectivePickupLat) < 0.0001 &&
          Math.abs(Number(b.pickupLng) - effectivePickupLng) < 0.0001 &&
          Math.abs(Number(b.dropoffLat) - effectiveDropoffLat) < 0.0001 &&
          Math.abs(Number(b.dropoffLng) - effectiveDropoffLng) < 0.0001,
      );
      if (duplicateSnappedBooking) {
        throw new ConflictException({
          code: 'DUPLICATE_BOOKING',
          message: 'Bạn đã có vé đang giữ chỗ / xác nhận tại cùng điểm đón và điểm trả trên chuyến xe này',
          tripId,
        });
      }

      const formatWalkDistLabel = (meters?: number): string => {
        const m = Math.max(0, Math.round(meters || 0));
        return m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${m}m`;
      };

      const effectivePickupAddress = isEnRoutePickup
        ? pickupMeetingPoint && this.enRouteMeetingPoint
          ? this.enRouteMeetingPoint.formatMeetingPointAddress(
              pickupMeetingPoint,
              'PICKUP',
            )
          : `Điểm đón trên tuyến (Khách tự di chuyển ~${formatWalkDistLabel(spatialInfo.pickupWalkDistanceMeters)}): ${pickupAddress}`
        : pickupAddress;

      const effectiveDropoffAddress = isEnRouteDropoff
        ? dropoffMeetingPoint && this.enRouteMeetingPoint
          ? this.enRouteMeetingPoint.formatMeetingPointAddress(
              dropoffMeetingPoint,
              'DROPOFF',
            )
          : `Điểm trả trên tuyến (Khách tự di chuyển ~${formatWalkDistLabel(spatialInfo.dropoffWalkDistanceMeters)}): ${dropoffAddress}`
        : dropoffAddress;

      const directDurationSec = this.calculateDirectDurationSec(
        { lat: effectivePickupLat, lng: effectivePickupLng },
        { lat: effectiveDropoffLat, lng: effectiveDropoffLng },
        trip.routeDetail,
      );

      const serviceSecDefault = await this.getServiceSecDefault();

      const newPickupStop: Stop = {
        id: 'NEW_PICKUP',
        lat: effectivePickupLat,
        lng: effectivePickupLng,
        type: isEnRoutePickup ? 'EN_ROUTE' : 'PICKUP',
        phase: isEnRoutePickup ? 'ROUTE' : 'PICKUP_ZONE',
        seats,
        serviceSec: serviceSecDefault,
        bookingId: 'NEW_BOOKING',
        directDurationSec,
        address: effectivePickupAddress,
        routePosition:
          isEnRoutePickup && effectivePickupFraction !== undefined
            ? effectivePickupFraction * 100000
            : undefined,
      };

      const newDropoffStop: Stop = {
        id: 'NEW_DROPOFF',
        lat: effectiveDropoffLat,
        lng: effectiveDropoffLng,
        type: isEnRouteDropoff ? 'EN_ROUTE' : 'DROPOFF',
        phase: isEnRouteDropoff ? 'ROUTE' : 'DROPOFF_ZONE',
        seats: -seats,
        serviceSec: serviceSecDefault,
        bookingId: 'NEW_BOOKING',
        address: effectiveDropoffAddress,
        routePosition:
          isEnRouteDropoff && effectiveDropoffFraction !== undefined
            ? effectiveDropoffFraction * 100000
            : undefined,
      };

      const allPassengerStops = [...existingStops, newPickupStop, newDropoffStop];

      const reoptResult = await this.runDynamicReoptimization(
        trip,
        allPassengerStops,
        vehicleCapacity,
      );

      if (!reoptResult.feasible) {
        throw new ConflictException({
          code: 'TRIP_NOT_FEASIBLE',
          message:
            'Rất tiếc, chuyến này không còn đủ điều kiện đón trả phù hợp với lộ trình của bạn. Vui lòng chọn chuyến khác.',
          tripId: trip.id,
          violations: reoptResult.violations,
          suggestion:
            'Vui lòng chọn chuyến xe khác hoặc điều chỉnh điểm đón/trả gần trục lộ trình chính hơn.',
        });
      }

      const {
        orderedStops,
        etaResult,
        lastPickupG,
        firstDropoffH,
        midRoutePolyline,
      } = reoptResult;

      const newBookingEta = etaResult.bookingEtas.get('NEW_BOOKING');
      if (!newBookingEta) {
        throw new ConflictException({
          code: 'TRIP_NOT_FEASIBLE',
          message: 'Không thể xác định thời gian đón trả khả thi cho lộ trình này.',
          tripId: trip.id,
        });
      }

      // ── Bước 4.3: Transaction Commit (Giữ chỗ PENDING 10p chờ PayOS + RouteStop 3 pha + Lan truyền ETA khách cũ) ──
      const pricePerSeat = Number(trip.pricePerSeat) || 150000;
      const totalPrice = pricePerSeat * seats;
      const holdMinutes = this.getBookingHoldMinutes();
      const bookedAt = new Date();
      const holdExpiresAt = new Date(bookedAt.getTime() + holdMinutes * 60 * 1000);

      const commitOutput = await this.prisma.$transaction(async (tx) => {
        // Kiểm tra lại ghế trống trong Transaction để đảm bảo tính nguyên tử tuyệt đối
        const freshTrip = await tx.trip.findUnique({
          where: { id: trip.id },
        });

        if (!freshTrip || freshTrip.availableSeats < seats) {
          throw new ConflictException({
            code: 'INSUFFICIENT_SEATS',
            message: 'Chuyến xe vừa hết ghế trống do có hành khách khác đặt trước',
            tripId: trip.id,
          });
        }

        if (freshTrip.isFrozen) {
          throw new ConflictException({
            code: 'TRIP_FROZEN',
            message: 'Chuyến xe vừa được khoá lộ trình (Freeze T-24h)',
            tripId: trip.id,
          });
        }

        // (a) Lưu Booking với status = PENDING (giữ ghế tạm chờ thanh toán PayOS trong BOOKING_HOLD_MINUTES)
        //     Chỉ chuyển sang CONFIRMED và bắn thông báo cho tài xế khi PayOS xác nhận PAID!
        const createdBooking = await tx.booking.create({
          data: {
            tripId: trip.id,
            passengerId,
            rideRequestId: rideRequestId ?? undefined,
            passengerCount: seats,
            pickupAddress: newPickupStop.address || pickupAddress,
            pickupLat: effectivePickupLat,
            pickupLng: effectivePickupLng,
            dropoffAddress: newDropoffStop.address || dropoffAddress,
            dropoffLat: effectiveDropoffLat,
            dropoffLng: effectiveDropoffLng,
            pickupMode: isEnRoutePickup
              ? ServiceMode.EN_ROUTE
              : ServiceMode.DOOR_TO_DOOR,
            dropoffMode: isEnRouteDropoff
              ? ServiceMode.EN_ROUTE
              : ServiceMode.DOOR_TO_DOOR,
            pricePerSeat,
            totalPrice,
            estimatedPickupTime: newBookingEta.estimatedPickupTime,
            estimatedDropoffTime: newBookingEta.estimatedDropoffTime,
            pickupWindowStart: newBookingEta.pickupWindowStart,
            pickupWindowEnd: newBookingEta.pickupWindowEnd,
            promisedPickupTime: null,
            status: BookingStatus.PENDING,
            bookedAt,
          },
          include: {
            trip: {
              include: {
                vehicle: true,
                driver: {
                  include: {
                    user: { select: { fullname: true, avatarUrl: true } },
                  },
                },
              },
            },
            passenger: {
              select: { id: true, fullname: true, avatarUrl: true },
            },
          },
        });

        // (b) Xoá RouteStop cũ & Ghi lại toàn bộ danh sách RouteStop theo chuẩn thứ tự 3 pha
        await tx.routeStop.deleteMany({
          where: { tripId: trip.id },
        });

        const routeStopRows = this.mapOrderedStopsToDbRows(
          trip.id,
          orderedStops,
          etaResult,
          createdBooking.id,
        );

        await tx.routeStop.createMany({
          data: routeStopRows,
        });

        const savedRouteStops = await tx.routeStop.findMany({
          where: { tripId: trip.id },
          orderBy: { stopOrder: 'asc' },
        });

        // (f) Lan truyền ETA ngầm cho toàn bộ hành khách cũ đã đặt trên chuyến (Không bắn push notification làm phiền)
        let updatedExistingBookingsCount = 0;
        for (const existingBooking of trip.bookings || []) {
          const updatedEta =
            etaResult.bookingEtas.get(`B_${existingBooking.id}`) ||
            etaResult.bookingEtas.get(String(existingBooking.id));

          if (updatedEta) {
            await tx.booking.update({
              where: { id: existingBooking.id },
              data: {
                estimatedPickupTime: updatedEta.estimatedPickupTime,
                estimatedDropoffTime: updatedEta.estimatedDropoffTime,
                pickupWindowStart: updatedEta.pickupWindowStart,
                pickupWindowEnd: updatedEta.pickupWindowEnd,
              },
            });
            updatedExistingBookingsCount++;
          }
        }

        // (g) Cập nhật số ghế còn trống, trạng thái chuyến, và dời lùi giờ khởi hành theo lộ trình mới (Backward Scheduling)
        const remainingSeats = Math.max(0, freshTrip.availableSeats - seats);
        const nextTripStatus =
          remainingSeats === 0 ? TripStatus.FULL : TripStatus.PARTIALLY_BOOKED;

        await tx.trip.update({
          where: { id: trip.id },
          data: {
            departureTime:
              reoptResult.calculatedDepartureTime ?? trip.departureTime,
            estimatedArrival:
              trip.targetArrivalTime ??
              trip.estimatedArrival ??
              reoptResult.calculatedEstimatedArrival,
            availableSeats: remainingSeats,
            status: nextTripStatus,
          },
        });

        // Cập nhật route_details.encoded_polyline & total_detour_min theo lộ trình tái tối ưu mới
        if (
          trip.routeDetail &&
          tx.routeDetail &&
          typeof tx.routeDetail.update === 'function'
        ) {
          const baseMin = trip.routeDetail.totalDurationMin || 0;
          const totalMin = Math.round(etaResult.totalTripDurationSec / 60);
          const detourMin = Math.max(0, totalMin - baseMin);
          await tx.routeDetail.update({
            where: { tripId: trip.id },
            data: {
              ...(midRoutePolyline ? { encodedPolyline: midRoutePolyline } : {}),
              totalDetourMin: detourMin,
            },
          });
        }

        // Gửi thông báo giữ chỗ tạm cho hành khách (Tài xế chỉ nhận thông báo sau khi thanh toán PayOS hoàn tất)
        if (trip.driver?.userId && tx.notification) {
          await tx.notification.createMany({
            data: [
              {
                userId: passengerId,
                notificationType: NotificationType.BOOKING_CONFIRMED,
                title: `Đã giữ ${seats} chỗ tạm thời (${holdMinutes} phút)`,
                body: `Vé #SR-${String(createdBooking.id).padStart(4, '0')} đang được giữ chỗ trong ${holdMinutes} phút tại ${effectivePickupAddress}. Vui lòng hoàn tất thanh toán VietQR để xác nhận vé. Giờ đón chính xác sẽ được chốt 24 giờ trước giờ đến đích cam kết.`,
                referenceId: createdBooking.id,
              },
            ],
          });
        }
        return {
          createdBooking,
          savedRouteStops,
          updatedExistingBookingsCount,
        };
      });

      const { createdBooking, savedRouteStops, updatedExistingBookingsCount } =
        commitOutput;

      // Lên lịch tự động thu hồi ghế sau BOOKING_HOLD_MINUTES nếu khách không thanh toán PayOS
      await this.scheduleBookingHoldExpiration(createdBooking.id, holdMinutes);

      return {
        id: createdBooking.id,
        bookingId: createdBooking.id,
        bookingCode: `SR-${String(createdBooking.id).padStart(4, '0')}`,
        tripId: trip.id,
        passengerId,
        passengerCount: seats,
        seats,
        status: createdBooking.status,
        acceptanceMode: 'AUTO_ACCEPT',
        etaQuality: 'ESTIMATED',
        pickupAddress: createdBooking.pickupAddress,
        pickupLat: createdBooking.pickupLat,
        pickupLng: createdBooking.pickupLng,
        dropoffAddress: createdBooking.dropoffAddress,
        dropoffLat: createdBooking.dropoffLat,
        dropoffLng: createdBooking.dropoffLng,
        pickupMode: isEnRoutePickup ? 'EN_ROUTE' : 'DOOR_TO_DOOR',
        dropoffMode: isEnRouteDropoff ? 'EN_ROUTE' : 'DOOR_TO_DOOR',
        pickupMeetingPoint: pickupMeetingPoint
          ? {
              name: pickupMeetingPoint.name,
              address: pickupMeetingPoint.address,
              lat: pickupMeetingPoint.lat,
              lng: pickupMeetingPoint.lng,
              type: pickupMeetingPoint.meetingPointType,
              walkDistanceMeters: pickupMeetingPoint.walkDistanceMeters,
            }
          : undefined,
        dropoffMeetingPoint: dropoffMeetingPoint
          ? {
              name: dropoffMeetingPoint.name,
              address: dropoffMeetingPoint.address,
              lat: dropoffMeetingPoint.lat,
              lng: dropoffMeetingPoint.lng,
              type: dropoffMeetingPoint.meetingPointType,
              walkDistanceMeters: dropoffMeetingPoint.walkDistanceMeters,
            }
          : undefined,
        holdMinutes,
        holdExpiresAt: holdExpiresAt.toISOString(),
        pricePerSeat,
        totalPrice,
        estimatedPickupTime: newBookingEta.estimatedPickupTime.toISOString(),
        estimatedDropoffTime: newBookingEta.estimatedDropoffTime.toISOString(),
        pickupWindowStart: newBookingEta.pickupWindowStart.toISOString(),
        pickupWindowEnd: newBookingEta.pickupWindowEnd.toISOString(),
        etaPickupRange: [
          newBookingEta.pickupWindowStart.toISOString(),
          newBookingEta.pickupWindowEnd.toISOString(),
        ],
        promisedPickupTime: null,
        inVehicleMin: newBookingEta.inVehicleDurationMin,
        bookedAt: (createdBooking.bookedAt || bookedAt).toISOString(),
        trip: createdBooking.trip,
        passenger: createdBooking.passenger,
        reoptimization: {
          lastPickupStopId: lastPickupG?.id,
          firstDropoffStopId: firstDropoffH?.id,
          totalStops: savedRouteStops.length,
          totalDriverDurationSec: etaResult.totalDriverDurationSec,
          midRoutePolyline,
          updatedExistingBookingsCount,
          routeStops: this.formatRouteStopsOutput(savedRouteStops),
        },
      };
    } finally {
      // ── Bước (h): Luôn giải phóng Redis Lock trong khối finally ──
      await this.releaseTripLock(tripId, lockToken);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TASK 4.4: HUỶ BOOKING + DYNAMIC CANCELLATION RE-OPTIMIZATION
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Huỷ đặt chỗ và tự động tái tối ưu lại lộ trình 3 pha cho những hành khách còn lại:
   * 1. Kiểm tra quyền sở hữu & trạng thái chuyến (chưa bắt đầu IN_PROGRESS)
   * 2. Áp dụng chính sách hoàn tiền đồng bộ mốc chốt lịch T_0 - 24h (trước 24h & chưa Freeze: 100%, < 24h hoặc đã Freeze / sau khởi hành: 0%)
   * 3. Loại bỏ các RouteStop của booking bị huỷ
   * 4. Nếu còn khách trên chuyến: chạy lại Held-Karp (xác định lại G, H), nối lại G -> (J) -> H, cập nhật lại ETA
   * 5. Hoàn trả ghế trống và cập nhật trạng thái chuyến (OPEN_FOR_BOOKING / PARTIALLY_BOOKED)
   */
  async cancelBooking(
    bookingId: number,
    userId: number,
    dto: CancelBookingEngineDto = {},
  ): Promise<CancelBookingResultDto> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        passenger: true,
        payment: true,
        trip: {
          include: {
            driver: true,
          },
        },
      },
    });

    if (!booking) {
      throw new NotFoundException('Booking không tồn tại');
    }

    const isPassengerOwner = booking.passengerId === userId;
    const isTripDriver = booking.trip?.driver?.userId === userId;
    if (!isPassengerOwner && !isTripDriver) {
      throw new ForbiddenException('Bạn không phải chủ sở hữu của đặt chỗ này');
    }

    if (
      booking.status === BookingStatus.CANCELLED ||
      booking.status === BookingStatus.COMPLETED
    ) {
      throw new BadRequestException(
        'Không thể huỷ booking đã hoàn thành hoặc đã được huỷ trước đó',
      );
    }

    if (
      booking.trip.status === TripStatus.IN_PROGRESS ||
      booking.trip.status === TripStatus.COMPLETED
    ) {
      throw new BadRequestException(
        'Không thể huỷ đặt chỗ khi chuyến xe đang di chuyển hoặc đã hoàn thành',
      );
    }

    const tripId = booking.tripId;
    const lockToken = await this.acquireTripLock(tripId, userId);

    try {
      const trip = await this.prisma.trip.findUnique({
        where: { id: tripId },
        include: {
          driver: {
            include: {
              user: { select: { id: true, fullname: true } },
            },
          },
          vehicle: true,
          routeDetail: true,
          routeStops: {
            orderBy: { stopOrder: 'asc' },
          },
          bookings: {
            where: {
              status: { in: [BookingStatus.CONFIRMED, BookingStatus.PENDING] },
            },
          },
        },
      });

      if (!trip) {
        throw new NotFoundException('Chuyến đi không tồn tại');
      }

      // (b) Tính toán số tiền hoàn theo chính sách (neo đồng bộ mốc T_0 - 24h với Freeze)
      const refundResult = this.calculateRefund(
        Number(booking.totalPrice),
        trip.departureTime,
        trip.status,
        trip.isFrozen,
        trip.targetArrivalTime,
      );

      // Lọc các booking và điểm dừng còn lại sau khi loại trừ bookingId vừa huỷ
      const remainingBookings = (trip.bookings || []).filter(
        (b: any) => b.id !== bookingId,
      );
      const remainingRouteStops = (trip.routeStops || []).filter(
        (rs: any) => rs.bookingId !== bookingId,
      );

      const vehicleCapacity =
        trip.seatsOffered || trip.vehicle?.seatCapacity || 4;

      let reoptimizedStops: Stop[] = [];
      let reoptimizedEta: EtaCalculationResult | null = null;
      let nextDepartureTime: Date = new Date(trip.departureTime);
      let updatedPolyline: string | undefined;

      if (remainingBookings.length > 0) {
        // (d) & (e): Vẫn còn khách trên xe -> Chạy lại Held-Karp & Routing đoạn giữa G -> (J) -> H
        const remainingPassengerStops = this.buildExistingPassengerStops(
          remainingRouteStops,
          remainingBookings,
          trip.routeDetail,
        );

        const reopt = await this.runDynamicReoptimization(
          trip,
          remainingPassengerStops,
          vehicleCapacity,
          true, // Khi huỷ chỗ, lộ trình ngắn hơn nên luôn cho phép cập nhật lại thứ tự tối ưu
        );

        reoptimizedStops = reopt.orderedStops;
        reoptimizedEta = reopt.etaResult;
        updatedPolyline = reopt.midRoutePolyline;

        if (reopt.calculatedDepartureTime) {
          nextDepartureTime = reopt.calculatedDepartureTime;
        }

        // Phương án A (đã chốt): Nếu huỷ sau Freeze (chưa IN_PROGRESS), gọi VietMap Route v4 toàn tuyến
        // để chốt lại polyline & khung giờ đón ±10 phút chuẩn xác trước khi thông báo cho khách còn lại & tài xế
        if (trip.isFrozen && reoptimizedStops.length >= 2) {
          try {
            const fullRouteRes = await this.routeProvider.route(
              reoptimizedStops.map((s) => ({ lat: s.lat, lng: s.lng })),
              'car',
            );
            if (fullRouteRes?.polyline) {
              updatedPolyline = fullRouteRes.polyline;
            }
            if (
              fullRouteRes?.legs &&
              fullRouteRes.legs.length === reoptimizedStops.length - 1
            ) {
              const fullLegsSec = fullRouteRes.legs.map((l: any) =>
                Math.max(60, Math.round(l.durationSec)),
              );
              const prelimEta = await this.etaCalculator.propagateEta({
                orderedStops: reoptimizedStops,
                departureTime: nextDepartureTime,
                legDurationsSec: fullLegsSec,
                isFrozen: true,
              });
              if (trip.targetArrivalTime) {
                const targetSec = Math.floor(
                  new Date(trip.targetArrivalTime).getTime() / 1000,
                );
                const backDep = new Date(
                  (targetSec - prelimEta.totalTripDurationSec) * 1000,
                );
                if (backDep.getTime() > Date.now()) {
                  nextDepartureTime = backDep;
                }
              }
              reoptimizedEta = await this.etaCalculator.propagateEta({
                orderedStops: reoptimizedStops,
                departureTime: nextDepartureTime,
                legDurationsSec: fullLegsSec,
                isFrozen: true,
                epsilonMinusMin: 10,
                epsilonPlusMin: 10,
              });
            }
          } catch (err: any) {
            this.logger.warn(
              `[CancelAfterFreeze] Fallback route recalculation for trip #${tripId}: ${err.message}`,
            );
          }
        }
      } else {
        // Không còn hành khách nào -> Khôi phục 2 điểm dừng gốc S (ORIGIN) và B (DESTINATION)
        // và khôi phục lại giờ xuất phát gốc T_dep = T_0 - baseDurationSec
        const originStop: Stop = {
          id: `ORIGIN_${trip.id}`,
          lat: trip.originLat,
          lng: trip.originLng,
          type: 'ORIGIN',
          phase: 'PICKUP_ZONE',
          seats: 0,
          serviceSec: 0,
          address: trip.originAddress,
          routePosition: 0,
        };
        const destinationStop: Stop = {
          id: `DEST_${trip.id}`,
          lat: trip.destinationLat,
          lng: trip.destinationLng,
          type: 'DESTINATION',
          phase: 'DROPOFF_ZONE',
          seats: 0,
          serviceSec: 0,
          address: trip.destinationAddress,
          routePosition: 1,
        };
        const baseDurationSec =
          (trip.routeDetail?.totalDurationMin || 120) * 60;

        if (trip.targetArrivalTime) {
          const restoredDep = new Date(
            new Date(trip.targetArrivalTime).getTime() - baseDurationSec * 1000,
          );
          if (restoredDep.getTime() > Date.now()) {
            nextDepartureTime = restoredDep;
          }
        }

        reoptimizedStops = [originStop, destinationStop];
        reoptimizedEta = await this.etaCalculator.propagateEta({
          orderedStops: reoptimizedStops,
          departureTime: nextDepartureTime,
          legDurationsSec: [baseDurationSec],
          isFrozen: trip.isFrozen,
        });
      }

      const cancelledAt = new Date();

      const txResult = await this.prisma.$transaction(async (tx) => {
        // Cập nhật trạng thái Booking = CANCELLED
        await tx.booking.update({
          where: { id: bookingId },
          data: {
            status: BookingStatus.CANCELLED,
            cancelledAt,
            cancellationReason:
              dto.cancellationReason || 'Hành khách chủ động huỷ đặt chỗ',
          },
        });

        // Xoá các RouteStop cũ và lưu lại RouteStop mới đã tái tối ưu
        await tx.routeStop.deleteMany({
          where: { tripId },
        });

        if (reoptimizedStops.length > 0 && reoptimizedEta) {
          const newStopRows = this.mapOrderedStopsToDbRows(
            tripId,
            reoptimizedStops,
            reoptimizedEta,
          );
          await tx.routeStop.createMany({
            data: newStopRows,
          });
        }

        const savedRouteStops = await tx.routeStop.findMany({
          where: { tripId },
          orderBy: { stopOrder: 'asc' },
        });

        // (f) Cập nhật lại ETA cho các hành khách còn lại trong DB (đồng bộ ngầm, không spam push notification)
        let updatedBookingsCount = 0;
        if (reoptimizedEta && remainingBookings.length > 0) {
          for (const remBooking of remainingBookings) {
            const updatedEta =
              reoptimizedEta.bookingEtas.get(`B_${remBooking.id}`) ||
              reoptimizedEta.bookingEtas.get(String(remBooking.id));

            if (updatedEta) {
              await tx.booking.update({
                where: { id: remBooking.id },
                data: {
                  estimatedPickupTime: updatedEta.estimatedPickupTime,
                  estimatedDropoffTime: updatedEta.estimatedDropoffTime,
                  pickupWindowStart: updatedEta.pickupWindowStart,
                  pickupWindowEnd: updatedEta.pickupWindowEnd,
                  ...(trip.isFrozen
                    ? { promisedPickupTime: updatedEta.promisedPickupTime }
                    : {}),
                },
              });
              updatedBookingsCount++;
            }
          }
        }

        // (g) Hoàn trả ghế trống, đồng bộ lại giờ khởi hành mới (Backward Scheduling) & trạng thái chuyến
        const maxSeats =
          trip.seatsOffered || trip.availableSeats + booking.passengerCount;
        const newAvailableSeats = Math.min(
          maxSeats,
          trip.availableSeats + booking.passengerCount,
        );

        const nextTripStatus =
          remainingBookings.length > 0
            ? TripStatus.PARTIALLY_BOOKED
            : TripStatus.OPEN_FOR_BOOKING;

        await tx.trip.update({
          where: { id: tripId },
          data: {
            departureTime: nextDepartureTime,
            estimatedArrival: trip.targetArrivalTime ?? trip.estimatedArrival,
            availableSeats: newAvailableSeats,
            status: nextTripStatus,
          },
        });

        // Cập nhật lại route_details (encoded_polyline & total_detour_min) sau khi rút ngắn lộ trình
        if (
          trip.routeDetail &&
          tx.routeDetail &&
          typeof tx.routeDetail.update === 'function'
        ) {
          const baseMin = trip.routeDetail.totalDurationMin || 0;
          const totalMin = reoptimizedEta
            ? Math.round(reoptimizedEta.totalTripDurationSec / 60)
            : baseMin;
          await tx.routeDetail.update({
            where: { tripId },
            data: {
              ...(updatedPolyline ? { encodedPolyline: updatedPolyline } : {}),
              totalDetourMin: Math.max(0, totalMin - baseMin),
            },
          });
        }

        // (g2) Phương án A: Nếu chuyến ĐÃ FREEZE (chưa IN_PROGRESS) mà có khách huỷ ->
        //      Bắt buộc gửi thông báo cập nhật giờ đón mới (±10p) cho tất cả khách còn lại & giờ xuất phát mới cho tài xế!
        if (
          trip.isFrozen &&
          tx.notification &&
          typeof tx.notification.createMany === 'function'
        ) {
          const freezeUpdateNotifs: Array<{
            userId: number;
            notificationType: NotificationType;
            title: string;
            body: string;
            referenceId: number;
          }> = [];

          if (reoptimizedEta && remainingBookings.length > 0) {
            for (const remBooking of remainingBookings) {
              const updatedEta =
                reoptimizedEta.bookingEtas.get(`B_${remBooking.id}`) ||
                reoptimizedEta.bookingEtas.get(String(remBooking.id));
              if (!updatedEta) continue;

              const promisedStr = this.formatTimeVN(
                updatedEta.promisedPickupTime ?? updatedEta.estimatedPickupTime,
              );
              const winStartStr = this.formatTimeVN(updatedEta.pickupWindowStart);
              const winEndStr = this.formatTimeVN(updatedEta.pickupWindowEnd);

              freezeUpdateNotifs.push({
                userId: remBooking.passengerId,
                notificationType: NotificationType.TRIP_FROZEN,
                title: `Cập nhật giờ đón chuyến #SR-${String(tripId).padStart(4, '0')}`,
                body: `Lộ trình chuyến xe vừa được tối ưu lại do có hành khách huỷ vé. Giờ đón cam kết mới của bạn là ${promisedStr} (khung ${winStartStr} - ${winEndStr}).`,
                referenceId: tripId,
              });
            }
          }

          const driverUserId = trip.driver?.userId ?? booking.trip?.driver?.userId;
          if (driverUserId) {
            const depTimeStr = this.formatTimeVN(nextDepartureTime);
            const remainingSeatsCount = remainingBookings.reduce(
              (sum: number, b: any) => sum + Number(b.passengerCount || 1),
              0,
            );
            freezeUpdateNotifs.push({
              userId: driverUserId,
              notificationType: NotificationType.TRIP_FROZEN,
              title: `Cập nhật lịch đón chuyến #SR-${String(tripId).padStart(4, '0')}`,
              body:
                remainingBookings.length > 0
                  ? `Có 1 hành khách vừa huỷ vé sau khi chốt lịch. Lộ trình đã tự động tối ưu lại: Giờ xuất phát mới ${depTimeStr} • còn ${remainingSeatsCount} hành khách cần đón.`
                  : `Hành khách cuối cùng trên chuyến #SR-${String(tripId).padStart(4, '0')} vừa huỷ vé. Hiện chuyến không còn hành khách nào cần đón.`,
              referenceId: tripId,
            });
          }

          if (freezeUpdateNotifs.length > 0) {
            await tx.notification.createMany({ data: freezeUpdateNotifs });
          }
        }

        // (h) Tạo yêu cầu hoàn tiền nếu đủ điều kiện (huỷ trước 24h) và vé đã thanh toán
        let createdRefundRequest: any = null;
        if (
          refundResult.percent > 0 &&
          booking.payment &&
          booking.payment.status === PaymentStatus.COMPLETED
        ) {
          createdRefundRequest = await tx.refundRequest.create({
            data: {
              bookingId,
              passengerId: booking.passengerId,
              amount: refundResult.amount,
              bankName: dto.bankName?.trim() || 'Ngân hàng',
              bankAccount: dto.bankAccount?.trim() || 'Đang cập nhật',
              accountHolder: (dto.accountHolder?.trim() || booking.passenger?.fullname || 'HÀNH KHÁCH').toUpperCase(),
              bankBin: dto.bankBin?.trim() || null,
              reason: dto.cancellationReason || 'Hành khách chủ động huỷ đặt chỗ',
              status: RefundStatus.PENDING,
            },
          });

          await tx.notification.create({
            data: {
              userId: booking.passengerId,
              title: 'Yêu cầu hoàn tiền đã được ghi nhận ⏱️',
              body: `Vé #SR-${String(bookingId).padStart(4, '0')} đã được huỷ thành công. Yêu cầu hoàn tiền ${refundResult.amount.toLocaleString('vi-VN')}đ (100%) đã được chuyển đến ban quản trị SmartRide để duyệt và chuyển khoản hoàn lại cho bạn.`,
              notificationType: NotificationType.BOOKING_REFUND,
              referenceId: bookingId,
            },
          });
        }

        return {
          savedRouteStops,
          updatedBookingsCount,
          refundRequest: createdRefundRequest,
        };
      });

      return {
        message: 'Đã huỷ booking và cập nhật lại lộ trình chuyến đi',
        bookingId,
        tripId,
        status: 'CANCELLED',
        refundPercent: refundResult.percent,
        refundAmount: refundResult.amount,
        hasRefundRequest: Boolean(txResult.refundRequest),
        refundRequestId: txResult.refundRequest?.id,
        cancelledAt: cancelledAt.toISOString(),
        reoptimization: {
          remainingBookingsCount: remainingBookings.length,
          totalStops: txResult.savedRouteStops.length,
          updatedBookingsCount: txResult.updatedBookingsCount,
          routeStops: this.formatRouteStopsOutput(txResult.savedRouteStops),
        },
      };
    } finally {
      await this.releaseTripLock(tripId, lockToken);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // AUTO-EXPIRE UNPAID PENDING BOOKING HOLD (BOOKING_HOLD_MINUTES = 10p)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Tự động thu hồi ghế & tái tối ưu lộ trình nếu hành khách bấm Đặt Ngay nhưng không thanh toán PayOS
   * trong thời hạn giữ chỗ tạm (mặc định 10 phút).
   * Hoàn toàn an toàn trước race-condition thanh toán phút chót (re-check Payment.COMPLETED bên trong Lock).
   */
  async expireUnpaidBooking(bookingId: number): Promise<{
    expired: boolean;
    bookingId: number;
    reason?: string;
  }> {
    const initial = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { payment: true, trip: true },
    });

    if (!initial) {
      return { expired: false, bookingId, reason: 'NOT_FOUND' };
    }

    if (
      initial.status !== BookingStatus.PENDING ||
      initial.payment?.status === PaymentStatus.COMPLETED
    ) {
      return { expired: false, bookingId, reason: 'ALREADY_PAID_OR_PROCESSED' };
    }

    if (
      initial.trip.status === TripStatus.IN_PROGRESS ||
      initial.trip.status === TripStatus.COMPLETED ||
      initial.trip.status === TripStatus.CANCELLED
    ) {
      return { expired: false, bookingId, reason: `TRIP_${initial.trip.status}` };
    }

    const tripId = initial.tripId;
    const lockToken = await this.acquireTripLock(tripId, 0);

    try {
      // Kiểm tra lại lần cuối bên trong Lock phòng khách vừa thanh toán xong ở giây cuối
      const freshBooking = await this.prisma.booking.findUnique({
        where: { id: bookingId },
        include: { payment: true },
      });

      if (
        !freshBooking ||
        freshBooking.status !== BookingStatus.PENDING ||
        freshBooking.payment?.status === PaymentStatus.COMPLETED
      ) {
        return { expired: false, bookingId, reason: 'PAID_BEFORE_EXPIRATION' };
      }

      const trip = await this.prisma.trip.findUnique({
        where: { id: tripId },
        include: {
          vehicle: true,
          routeDetail: true,
          routeStops: { orderBy: { stopOrder: 'asc' } },
          bookings: {
            where: {
              status: { in: [BookingStatus.CONFIRMED, BookingStatus.PENDING] },
            },
          },
        },
      });

      if (!trip) {
        return { expired: false, bookingId, reason: 'TRIP_NOT_FOUND' };
      }

      const remainingBookings = (trip.bookings || []).filter(
        (b: any) => b.id !== bookingId,
      );
      const remainingRouteStops = (trip.routeStops || []).filter(
        (rs: any) => rs.bookingId !== bookingId,
      );

      const vehicleCapacity =
        trip.seatsOffered || trip.vehicle?.seatCapacity || 4;

      let reoptimizedStops: Stop[] = [];
      let reoptimizedEta: EtaCalculationResult | null = null;
      let nextDepartureTime: Date = new Date(trip.departureTime);
      let updatedPolyline: string | undefined;

      if (remainingBookings.length > 0) {
        const remainingPassengerStops = this.buildExistingPassengerStops(
          remainingRouteStops,
          remainingBookings,
          trip.routeDetail,
        );
        const reopt = await this.runDynamicReoptimization(
          trip,
          remainingPassengerStops,
          vehicleCapacity,
          true,
        );
        reoptimizedStops = reopt.orderedStops;
        reoptimizedEta = reopt.etaResult;
        updatedPolyline = reopt.midRoutePolyline;
        if (reopt.calculatedDepartureTime) {
          nextDepartureTime = reopt.calculatedDepartureTime;
        }
      } else {
        const baseDurationSec =
          (trip.routeDetail?.totalDurationMin || 120) * 60;
        if (trip.targetArrivalTime) {
          const restoredDep = new Date(
            new Date(trip.targetArrivalTime).getTime() - baseDurationSec * 1000,
          );
          if (restoredDep.getTime() > Date.now()) {
            nextDepartureTime = restoredDep;
          }
        }
        reoptimizedStops = [
          {
            id: `ORIGIN_${trip.id}`,
            lat: trip.originLat,
            lng: trip.originLng,
            type: 'ORIGIN',
            phase: 'PICKUP_ZONE',
            seats: 0,
            serviceSec: 0,
            address: trip.originAddress,
            routePosition: 0,
          },
          {
            id: `DEST_${trip.id}`,
            lat: trip.destinationLat,
            lng: trip.destinationLng,
            type: 'DESTINATION',
            phase: 'DROPOFF_ZONE',
            seats: 0,
            serviceSec: 0,
            address: trip.destinationAddress,
            routePosition: 1,
          },
        ];
        reoptimizedEta = await this.etaCalculator.propagateEta({
          orderedStops: reoptimizedStops,
          departureTime: nextDepartureTime,
          legDurationsSec: [baseDurationSec],
          isFrozen: trip.isFrozen,
        });
      }

      const holdMinutes = this.getBookingHoldMinutes();
      const expiredAt = new Date();

      const expiredTx = await this.prisma.$transaction(async (tx) => {
        if (typeof tx.booking.updateMany === 'function') {
          const guarded = await tx.booking.updateMany({
            where: {
              id: bookingId,
              status: BookingStatus.PENDING,
              OR: [
                { payment: null },
                { payment: { status: { not: PaymentStatus.COMPLETED } } },
              ],
            },
            data: {
              status: BookingStatus.CANCELLED,
              cancelledAt: expiredAt,
              cancellationReason: `Hết thời hạn giữ chỗ thanh toán (${holdMinutes} phút)`,
            },
          });
          if (guarded.count === 0) {
            return { expired: false };
          }
        } else {
          await tx.booking.update({
            where: { id: bookingId },
            data: {
              status: BookingStatus.CANCELLED,
              cancelledAt: expiredAt,
              cancellationReason: `Hết thời hạn giữ chỗ thanh toán (${holdMinutes} phút)`,
            },
          });
        }

        await tx.routeStop.deleteMany({ where: { tripId } });
        if (reoptimizedStops.length > 0 && reoptimizedEta) {
          const newStopRows = this.mapOrderedStopsToDbRows(
            tripId,
            reoptimizedStops,
            reoptimizedEta,
          );
          await tx.routeStop.createMany({ data: newStopRows });
        }

        if (reoptimizedEta && remainingBookings.length > 0) {
          for (const remBooking of remainingBookings) {
            const updatedEta =
              reoptimizedEta.bookingEtas.get(`B_${remBooking.id}`) ||
              reoptimizedEta.bookingEtas.get(String(remBooking.id));
            if (updatedEta) {
              await tx.booking.update({
                where: { id: remBooking.id },
                data: {
                  estimatedPickupTime: updatedEta.estimatedPickupTime,
                  estimatedDropoffTime: updatedEta.estimatedDropoffTime,
                  pickupWindowStart: updatedEta.pickupWindowStart,
                  pickupWindowEnd: updatedEta.pickupWindowEnd,
                },
              });
            }
          }
        }

        const maxSeats =
          trip.seatsOffered || trip.availableSeats + freshBooking.passengerCount;
        const newAvailableSeats = Math.min(
          maxSeats,
          trip.availableSeats + freshBooking.passengerCount,
        );
        const nextTripStatus =
          remainingBookings.length > 0
            ? TripStatus.PARTIALLY_BOOKED
            : TripStatus.OPEN_FOR_BOOKING;

        await tx.trip.update({
          where: { id: tripId },
          data: {
            departureTime: nextDepartureTime,
            estimatedArrival: trip.targetArrivalTime ?? trip.estimatedArrival,
            availableSeats: newAvailableSeats,
            status: nextTripStatus,
          },
        });

        if (
          trip.routeDetail &&
          tx.routeDetail &&
          typeof tx.routeDetail.update === 'function'
        ) {
          const baseMin = trip.routeDetail.totalDurationMin || 0;
          const totalMin = reoptimizedEta
            ? Math.round(reoptimizedEta.totalTripDurationSec / 60)
            : baseMin;
          await tx.routeDetail.update({
            where: { tripId },
            data: {
              ...(updatedPolyline ? { encodedPolyline: updatedPolyline } : {}),
              totalDetourMin: Math.max(0, totalMin - baseMin),
            },
          });
        }

        if (tx.notification && typeof tx.notification.create === 'function') {
          await tx.notification.create({
            data: {
              userId: freshBooking.passengerId,
              notificationType: NotificationType.SYSTEM,
              title: `Đơn giữ chỗ #SR-${String(bookingId).padStart(4, '0')} đã hết hạn`,
              body: `Bạn chưa hoàn tất thanh toán VietQR trong vòng ${holdMinutes} phút. Ghế đã được tự động trả lại chuyến đi.`,
              referenceId: bookingId,
            },
          });
        }

        return { expired: true };
      });

      if (!expiredTx?.expired) {
        return { expired: false, bookingId, reason: 'PAID_BEFORE_EXPIRATION' };
      }

      this.logger.log(
        `[ExpireHold] Đã thu hồi ghế cho Booking #${bookingId} (Trip #${tripId}) do quá hạn ${holdMinutes}p chưa thanh toán.`,
      );
      return { expired: true, bookingId };
    } finally {
      await this.releaseTripLock(tripId, lockToken);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CORE DYNAMIC RE-OPTIMIZATION ENGINE (HELD-KARP + MID-ROUTE + C1-C6)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Thực thi chuỗi thuật toán tái tối ưu 3 pha:
   * 1. Phân rã các điểm dừng vào Pha 1 (PICKUP_ZONE), Pha 2 (ROUTE), Pha 3 (DROPOFF_ZONE)
   * 2. Xây dựng ma trận vuông Pha 1 [S, ...pickups, E] và Pha 3 [K, ...dropoffs, B]
   * 3. Giải Seat-weighted Held-Karp tìm điểm đón cuối G và điểm trả đầu H
   * 4. Gọi VietMap Route v4 nối đoạn giữa G -> (J) -> H
   * 5. Lan truyền ETA chính xác qua EtaCalculatorService
   * 6. Kiểm tra 6 ràng buộc cứng C1 - C6 qua ConstraintCheckerService
   */
  async runDynamicReoptimization(
    trip: any,
    allPassengerStops: Stop[],
    vehicleCapacity: number,
    skipConstraintRejection = false,
  ): Promise<{
    feasible: boolean;
    orderedStops: Stop[];
    etaResult: EtaCalculationResult;
    lastPickupG?: Stop;
    firstDropoffH?: Stop;
    midRoutePolyline?: string;
    calculatedDepartureTime?: Date;
    calculatedEstimatedArrival?: Date;
    violations: any[];
  }> {
    const originStop: Stop = {
      id: `ORIGIN_${trip.id}`,
      lat: trip.originLat,
      lng: trip.originLng,
      type: 'ORIGIN',
      phase: 'PICKUP_ZONE',
      seats: 0,
      serviceSec: 0,
      address: trip.originAddress,
    };

    const destinationStop: Stop = {
      id: `DEST_${trip.id}`,
      lat: trip.destinationLat,
      lng: trip.destinationLng,
      type: 'DESTINATION',
      phase: 'DROPOFF_ZONE',
      seats: 0,
      serviceSec: 0,
      address: trip.destinationAddress,
    };

    const exitStop: Stop = {
      id: `EXIT_${trip.id}`,
      lat: trip.exitPointLat || trip.destinationLat,
      lng: trip.exitPointLng || trip.destinationLng,
      type: 'DESTINATION',
      seats: 0,
      serviceSec: 0,
    };

    const entryStop: Stop = {
      id: `ENTRY_${trip.id}`,
      lat: trip.entryPointLat || trip.originLat,
      lng: trip.entryPointLng || trip.originLng,
      type: 'ORIGIN',
      seats: 0,
      serviceSec: 0,
    };

    // 1. Phân rã 3 pha
    const decomposed = this.phaseDecomposer.decomposeStops(allPassengerStops);

    // 2. Xây dựng ma trận vuông cho Pha 1: [S, ...pickups, E]
    const p1Points: LatLng[] = [
      { lat: originStop.lat, lng: originStop.lng },
      ...decomposed.phase1Pickups.map((p) => ({ lat: p.lat, lng: p.lng })),
      { lat: exitStop.lat, lng: exitStop.lng },
    ];
    const p1MatrixRes = await this.matrixBuilder.buildSquareMatrix(
      p1Points,
      'car',
      trip.departureTime,
    );

    // 3. Xây dựng ma trận vuông cho Pha 3: [K, ...dropoffs, B]
    const p3Points: LatLng[] = [
      { lat: entryStop.lat, lng: entryStop.lng },
      ...decomposed.phase3Dropoffs.map((d) => ({ lat: d.lat, lng: d.lng })),
      { lat: destinationStop.lat, lng: destinationStop.lng },
    ];
    const p3MatrixRes = await this.matrixBuilder.buildSquareMatrix(
      p3Points,
      'car',
      trip.departureTime,
    );

    // Hệ số alpha theo chế độ tối ưu của chuyến
    const optMode = (trip.optimizationMode as OptimizationMode) || 'BALANCED';
    const alpha = ALPHA_VALUES[optMode] ?? ALPHA_VALUES.BALANCED;
    const departureTimeSec = Math.floor(
      new Date(trip.departureTime).getTime() / 1000,
    );

    // 4. Giải Seat-weighted Held-Karp cho Pha 1 & Pha 3, xác định G và H
    const routePlan = this.phaseDecomposer.solveAndStitchRoute({
      originStop,
      destinationStop,
      exitStop,
      entryStop,
      pickupStops: decomposed.phase1Pickups,
      enRouteStops: decomposed.phase2EnRoute,
      dropoffStops: decomposed.phase3Dropoffs,
      phase1Matrix: p1MatrixRes.durationsSec,
      phase3Matrix: p3MatrixRes.durationsSec,
      vehicleCapacity,
      alpha,
      startTimeSec: departureTimeSec,
    });

    if (!routePlan.feasible) {
      const emptyEta = await this.etaCalculator.propagateEta({
        orderedStops: [],
        departureTime: trip.departureTime,
      });
      return {
        feasible: false,
        orderedStops: [],
        etaResult: emptyEta,
        violations: routePlan.violations,
      };
    }

    const lastPickupG = routePlan.lastPickupG || originStop;
    const firstDropoffH = routePlan.firstDropoffH || destinationStop;
    const phase2Stops = routePlan.phase2Stops || [];

    // 5. Định tuyến đoạn giữa G -> (J) -> H qua VietMap Route v4 (Task 4.3c)
    const midWaypoints: LatLng[] = [
      { lat: lastPickupG.lat, lng: lastPickupG.lng },
      ...phase2Stops.map((j) => ({ lat: j.lat, lng: j.lng })),
      { lat: firstDropoffH.lat, lng: firstDropoffH.lng },
    ];

    let midRoutePolyline: string | undefined;
    let midLegsDurationsSec: number[] = [];

    try {
      const midRoute = await this.routeProvider.route(midWaypoints, 'car');
      midRoutePolyline = midRoute.polyline || undefined;

      if (
        midRoute.legs &&
        midRoute.legs.length === midWaypoints.length - 1
      ) {
        midLegsDurationsSec = midRoute.legs.map((l) => l.durationSec);
      } else if (midRoute.durationSec > 0 && midWaypoints.length === 2) {
        midLegsDurationsSec = [midRoute.durationSec];
      }
    } catch (err: any) {
      this.logger.warn(
        `Mid-route G->(J)->H routing fallback for trip ${trip.id}: ${err.message}`,
      );
    }

    // 6. Ghép thời gian di chuyển từng chặng thực tế:
    //    Pha 1 legs (từ p1Matrix) + Mid legs G -> (J) -> H + Pha 3 legs (từ p3Matrix)
    const p1StopIndexMap = new Map<string, number>();
    p1StopIndexMap.set(originStop.id, 0);
    decomposed.phase1Pickups.forEach((s, idx) =>
      p1StopIndexMap.set(s.id, idx + 1),
    );

    const p3StopIndexMap = new Map<string, number>();
    decomposed.phase3Dropoffs.forEach((s, idx) =>
      p3StopIndexMap.set(s.id, idx + 1),
    );
    p3StopIndexMap.set(
      destinationStop.id,
      decomposed.phase3Dropoffs.length + 1,
    );

    const midLegLookup = new Map<string, number>();
    if (midLegsDurationsSec.length === midWaypoints.length - 1) {
      const midStopsChain: Stop[] = [lastPickupG, ...phase2Stops, firstDropoffH];
      for (let m = 0; m < midStopsChain.length - 1; m++) {
        const key = `${midStopsChain[m].id}->${midStopsChain[m + 1].id}`;
        midLegLookup.set(key, midLegsDurationsSec[m]);
      }
    }

    const orderedStops = routePlan.orderedStops;
    const legDurationsSec: number[] = [];

    for (let i = 0; i < orderedStops.length - 1; i++) {
      const fromStop = orderedStops[i];
      const toStop = orderedStops[i + 1];
      const midKey = `${fromStop.id}->${toStop.id}`;

      if (
        p1StopIndexMap.has(fromStop.id) &&
        p1StopIndexMap.has(toStop.id)
      ) {
        const u = p1StopIndexMap.get(fromStop.id)!;
        const v = p1StopIndexMap.get(toStop.id)!;
        const matrixSec = p1MatrixRes.durationsSec[u]?.[v];
        legDurationsSec.push(
          matrixSec !== undefined && matrixSec > 0
            ? matrixSec
            : this.etaCalculator.estimateLegDurationSec(fromStop, toStop),
        );
      } else if (
        p3StopIndexMap.has(fromStop.id) &&
        p3StopIndexMap.has(toStop.id)
      ) {
        const u = p3StopIndexMap.get(fromStop.id)!;
        const v = p3StopIndexMap.get(toStop.id)!;
        const matrixSec = p3MatrixRes.durationsSec[u]?.[v];
        legDurationsSec.push(
          matrixSec !== undefined && matrixSec > 0
            ? matrixSec
            : this.etaCalculator.estimateLegDurationSec(fromStop, toStop),
        );
      } else if (midLegLookup.has(midKey) && midLegLookup.get(midKey)! > 0) {
        // LƯU Ý QUAN TRỌNG: Để đảm bảo tính nhất quán tuyệt đối với Tầng 4 WhatIfFilter (Sprint 3)
        // đối với ràng buộc công bằng C4, ta lấy thời gian chặng giữa từ Route API nếu hợp lý,
        // hoặc ước lượng đồng bộ với PhaseDecomposer
        legDurationsSec.push(midLegLookup.get(midKey)!);
      } else {
        legDurationsSec.push(
          this.etaCalculator.estimateLegDurationSec(fromStop, toStop),
        );
      }
    }

    // 7. Lan truyền ETA ban đầu để tính tổng thời lượng tuyến Delta_T(pi)
    const initialEtaResult = await this.etaCalculator.propagateEta({
      orderedStops,
      departureTime: new Date(trip.departureTime),
      legDurationsSec,
      isFrozen: Boolean(trip.isFrozen),
    });

    // 8. Backward Scheduling từ Target Arrival Time T_0 (R2)
    const targetArrivalDate = trip.targetArrivalTime
      ? new Date(trip.targetArrivalTime)
      : null;

    let finalEtaResult = initialEtaResult;
    let calculatedDepartureTime = new Date(trip.departureTime);

    if (targetArrivalDate) {
      const targetArrivalSec = Math.floor(targetArrivalDate.getTime() / 1000);
      const totalTripDurationSec = initialEtaResult.totalTripDurationSec;
      const backwardDepSec = targetArrivalSec - totalTripDurationSec;
      calculatedDepartureTime = new Date(backwardDepSec * 1000);

      // Nếu giờ xuất phát tính lùi <= thời điểm hiện tại thì chuyến không còn khả thi
      if (calculatedDepartureTime.getTime() <= Date.now()) {
        return {
          feasible: false,
          orderedStops,
          etaResult: initialEtaResult,
          calculatedDepartureTime,
          calculatedEstimatedArrival: targetArrivalDate,
          violations: [
            {
              code: 'C7_TARGET_ARRIVAL' as any,
              message:
                'Thời gian xuất phát tính lùi đã qua thời điểm hiện tại, không thể đảm bảo giờ đến đích cam kết.',
              actualValue: backwardDepSec,
              allowedValue: Math.floor(Date.now() / 1000),
            },
          ],
        };
      }

      // Tái lan truyền ETA với giờ xuất phát mới tính lùi (bảo đảm T_final = T_0)
      finalEtaResult = await this.etaCalculator.propagateEta({
        orderedStops,
        departureTime: calculatedDepartureTime,
        legDurationsSec,
        isFrozen: Boolean(trip.isFrozen),
      });

      // 9. Kiểm tra 6 ràng buộc cứng C1 - C6 + C7 Target Arrival Guarantee
      const constraintCheck = await this.constraintChecker.checkConstraints({
        orderedStops,
        vehicleCapacity,
        isFrozen: Boolean(trip.isFrozen),
        arrivalsSec: finalEtaResult.arrivalsSec,
        departuresSec: finalEtaResult.departuresSec,
        targetArrivalSec,
      });

      if (!constraintCheck.feasible && !skipConstraintRejection) {
        return {
          feasible: false,
          orderedStops,
          etaResult: finalEtaResult,
          calculatedDepartureTime,
          calculatedEstimatedArrival: targetArrivalDate,
          lastPickupG,
          firstDropoffH,
          midRoutePolyline,
          violations: constraintCheck.violations,
        };
      }
    } else {
      // Chuyến cũ không có targetArrivalTime: kiểm tra C1 - C6 thông thường
      const constraintCheck = await this.constraintChecker.checkConstraints({
        orderedStops,
        vehicleCapacity,
        isFrozen: Boolean(trip.isFrozen),
        arrivalsSec: initialEtaResult.arrivalsSec,
        departuresSec: initialEtaResult.departuresSec,
      });

      if (!constraintCheck.feasible && !skipConstraintRejection) {
        return {
          feasible: false,
          orderedStops,
          etaResult: initialEtaResult,
          calculatedDepartureTime,
          calculatedEstimatedArrival: targetArrivalDate ?? undefined,
          lastPickupG,
          firstDropoffH,
          midRoutePolyline,
          violations: constraintCheck.violations,
        };
      }
    }

    return {
      feasible: true,
      orderedStops,
      etaResult: finalEtaResult,
      calculatedDepartureTime,
      calculatedEstimatedArrival: targetArrivalDate ?? undefined,
      lastPickupG,
      firstDropoffH,
      midRoutePolyline,
      violations: [],
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // REDIS DISTRIBUTED LOCK (SETNX EX 120) + IN-MEMORY FALLBACK
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Giữ khóa phân tán cho chuyến đi:
   * Redis command: SET lock:trip:{tripId} {token} NX EX 120
   * Ngăn chặn triệt để Race Condition khi nhiều khách bấm "Đặt Ngay" cùng lúc vào ghế cuối cùng.
   */
  async acquireTripLock(tripId: number, passengerId: number): Promise<string> {
    const lockKey = `lock:trip:${tripId}`;
    const lockToken = `${passengerId}:${Date.now()}:${randomBytes(6).toString('hex')}`;

    const maxAttempts = 8;
    const retryDelayMs = 40;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      // 1. Kiểm tra khóa in-memory (luôn kích hoạt để bảo vệ cả khi chạy cùng tiến trình Node)
      const now = Date.now();
      const existingMem = this.memoryLocks.get(lockKey);
      const isMemUnlocked = !existingMem || existingMem.expiresAt <= now;

      if (isMemUnlocked) {
        // 2. Nếu có kết nối Redis sẵn sàng, thực thi lệnh nguyên tử SET key value EX 120 NX
        if (this.redis && this.redis.status === 'ready') {
          try {
            const res = await this.redis.set(
              lockKey,
              lockToken,
              'EX',
              this.LOCK_TTL_SECONDS,
              'NX',
            );
            if (res === 'OK') {
              this.memoryLocks.set(lockKey, {
                token: lockToken,
                expiresAt: now + this.LOCK_TTL_SECONDS * 1000,
              });
              return lockToken;
            }
          } catch (err: any) {
            this.logger.debug(`Redis SETNX fallback on ${lockKey}: ${err.message}`);
            // Fallback sang memory lock nếu Redis gặp sự cố
            this.memoryLocks.set(lockKey, {
              token: lockToken,
              expiresAt: now + this.LOCK_TTL_SECONDS * 1000,
            });
            return lockToken;
          }
        } else {
          // Sử dụng memory lock nguyên tử
          this.memoryLocks.set(lockKey, {
            token: lockToken,
            expiresAt: now + this.LOCK_TTL_SECONDS * 1000,
          });
          return lockToken;
        }
      }

      // Nếu chuyến đang bị khoá bởi một request đồng thời khác, đợi ngắn để tuần tự hoá
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }

    throw new ConflictException({
      code: 'TRIP_LOCKED_CONCURRENCY',
      message:
        'Chuyến xe đang được giữ ghế bởi hành khách khác hoặc vừa hết chỗ trống. Vui lòng thử lại.',
      tripId,
    });
  }

  /**
   * Giải phóng khóa phân tán (chỉ xoá khóa nếu đúng token của chủ sở hữu)
   */
  async releaseTripLock(tripId: number, lockToken: string): Promise<void> {
    const lockKey = `lock:trip:${tripId}`;

    const memLock = this.memoryLocks.get(lockKey);
    if (memLock && memLock.token === lockToken) {
      this.memoryLocks.delete(lockKey);
    }

    if (this.redis && this.redis.status === 'ready') {
      try {
        const luaUnlock = `
          if redis.call("get", KEYS[1]) == ARGV[1] then
            return redis.call("del", KEYS[1])
          else
            return 0
          end
        `;
        await this.redis.eval(luaUnlock, 1, lockKey, lockToken);
      } catch {
        // ignore unlock error
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // HELPER METHODS
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Chính sách hoàn tiền khi huỷ vé (đồng bộ mốc Freeze T-24h theo targetArrivalTime):
   * - Trước mốc chốt lịch (targetArrivalTime - 24h, hoặc departureTime - 24h nếu chuyến cũ không có T_0) & chưa Freeze: hoàn tiền 100%
   * - Trong vòng 24h trước mốc chốt lịch / đã Freeze / chuyến đang chạy / đã hoàn thành: không hoàn tiền (0%)
   */
  calculateRefund(
    totalPrice: number,
    departureTime: Date,
    tripStatus: TripStatus,
    isFrozen = false,
    targetArrivalTime?: Date | null,
  ): { percent: number; amount: number } {
    if (
      tripStatus === TripStatus.IN_PROGRESS ||
      tripStatus === TripStatus.COMPLETED ||
      isFrozen
    ) {
      return { percent: 0, amount: 0 };
    }

    const now = new Date();
    const anchorDate = targetArrivalTime
      ? new Date(targetArrivalTime)
      : new Date(departureTime);
    const hoursBeforeAnchor =
      (anchorDate.getTime() - now.getTime()) / (1000 * 60 * 60);

    // Huỷ trong vòng 24 tiếng trước mốc cam kết -> Không hoàn tiền
    if (hoursBeforeAnchor < 24) {
      return { percent: 0, amount: 0 };
    }

    // Huỷ trước >= 24 tiếng -> Hoàn tiền 100%
    return { percent: 100, amount: totalPrice };
  }

  private normalizeBookingInput(dto: CreateBookingEngineDto) {
    const seats = dto.seats ?? dto.passengerCount ?? 1;
    const pickupLat = dto.pickup?.lat ?? dto.pickupLat;
    const pickupLng = dto.pickup?.lng ?? dto.pickupLng;
    const pickupAddress =
      dto.pickup?.address ?? dto.pickupAddress ?? 'Điểm đón hành khách';

    const dropoffLat = dto.dropoff?.lat ?? dto.dropoffLat;
    const dropoffLng = dto.dropoff?.lng ?? dto.dropoffLng;
    const dropoffAddress =
      dto.dropoff?.address ?? dto.dropoffAddress ?? 'Điểm trả hành khách';

    if (
      pickupLat === undefined ||
      pickupLng === undefined ||
      dropoffLat === undefined ||
      dropoffLng === undefined
    ) {
      throw new BadRequestException(
        'Vui lòng cung cấp đầy đủ toạ độ điểm đón (pickupLat, pickupLng) và điểm trả (dropoffLat, dropoffLng)',
      );
    }

    if (seats < 1) {
      throw new BadRequestException('Số lượng ghế đặt phải ít nhất là 1');
    }

    return {
      tripId: Number(dto.tripId),
      seats: Number(seats),
      pickupLat: Number(pickupLat),
      pickupLng: Number(pickupLng),
      pickupAddress: String(pickupAddress).trim(),
      dropoffLat: Number(dropoffLat),
      dropoffLng: Number(dropoffLng),
      dropoffAddress: String(dropoffAddress).trim(),
      rideRequestId: dto.rideRequestId,
    };
  }

  private async getEnRouteCorridorMeters(): Promise<number> {
    if (!this.systemConfig) {
      return EN_ROUTE_CORRIDOR_METERS;
    }
    try {
      const configured = await this.systemConfig.getNumber(
        'EN_ROUTE_CORRIDOR_METERS',
        EN_ROUTE_CORRIDOR_METERS,
      );
      if (Number.isFinite(configured) && configured >= 1000 && configured <= 100000) {
        return Math.round(configured);
      }
    } catch {
      // fallback default
    }
    return EN_ROUTE_CORRIDOR_METERS;
  }

  /**
   * Đánh giá vị trí không gian của điểm đón/trả mới bằng PostGIS:
   * - DOOR_TO_DOOR: nằm trong pickup_zone / dropoff_zone
   * - EN_ROUTE: chỉ tính trên đoạn lộ trình dọc chuyến nằm NGOÀI pickup_zone & dropoff_zone
   *   (`en_route_geom = route_line \ (pickup_zone ∪ dropoff_zone)`) trong hành lang 20 km;
   * - Chống bypass Tầng 2, kiểm tra H6 (đúng chiều) và H9 (không cùng nằm trong pickup_zone hoặc cùng nằm trong dropoff_zone).
   */
  private async evaluateSpatialPlacement(
    trip: any,
    pickup: LatLng,
    dropoff: LatLng,
  ): Promise<SpatialPlacementInfo> {
    const corridorMeters = await this.getEnRouteCorridorMeters();
    const corridorKmLabel = Number((corridorMeters / 1000).toFixed(1));
    try {
      const rawResult = await this.prisma.$queryRawUnsafe<
        Array<{
          has_route_line: boolean;
          p_zone: boolean;
          p_route: boolean;
          d_zone: boolean;
          d_route: boolean;
          d_in_p_zone: boolean;
          p_in_d_zone: boolean;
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
        WITH base AS (
          SELECT
            trips.trip_id,
            trips.route_line,
            trips.pickup_zone,
            trips.dropoff_zone,
            ST_SetSRID(ST_MakePoint($1, $2), 4326) AS p_geom,
            ST_SetSRID(ST_MakePoint($3, $4), 4326) AS d_geom,
            CASE
              WHEN trips.route_line IS NULL THEN NULL
              ELSE (
                SELECT CASE WHEN g IS NOT NULL AND NOT ST_IsEmpty(g) THEN g ELSE NULL END
                FROM (
                  SELECT ST_CollectionExtract(
                    ST_Difference(
                      ST_Difference(
                        trips.route_line::geometry,
                        COALESCE(ST_MakeValid(trips.pickup_zone::geometry), ST_GeomFromText('POLYGON EMPTY', 4326))
                      ),
                      COALESCE(ST_MakeValid(trips.dropoff_zone::geometry), ST_GeomFromText('POLYGON EMPTY', 4326))
                    ),
                    2
                  ) AS g
                ) sub
              )
            END AS en_route_geom
          FROM trips
          LEFT JOIN route_details ON route_details.trip_id = trips.trip_id
          WHERE trips.trip_id = $5
        ),
        projected AS (
          SELECT
            base.*,
            (route_line IS NOT NULL) AS has_route_line,
            (pickup_zone IS NOT NULL AND ST_Contains(pickup_zone::geometry, p_geom)) AS p_zone,
            (en_route_geom IS NOT NULL AND ST_DWithin(en_route_geom::geography, p_geom::geography, $6::double precision)) AS p_route,
            (dropoff_zone IS NOT NULL AND ST_Contains(dropoff_zone::geometry, d_geom)) AS d_zone,
            (en_route_geom IS NOT NULL AND ST_DWithin(en_route_geom::geography, d_geom::geography, $6::double precision)) AS d_route,
            (pickup_zone IS NOT NULL AND ST_Contains(pickup_zone::geometry, d_geom)) AS d_in_p_zone,
            (dropoff_zone IS NOT NULL AND ST_Contains(dropoff_zone::geometry, p_geom)) AS p_in_d_zone,
            CASE WHEN en_route_geom IS NOT NULL THEN ST_ClosestPoint(en_route_geom, p_geom) ELSE NULL END AS p_closest,
            CASE WHEN en_route_geom IS NOT NULL THEN ST_ClosestPoint(en_route_geom, d_geom) ELSE NULL END AS d_closest
          FROM base
        )
        SELECT
          has_route_line,
          p_zone,
          p_route,
          d_zone,
          d_route,
          d_in_p_zone,
          p_in_d_zone,
          CASE
            WHEN route_line IS NULL THEN NULL
            ELSE ST_LineLocatePoint(route_line::geometry, CASE WHEN p_zone THEN p_geom ELSE COALESCE(p_closest, p_geom) END)
          END AS pos_p,
          CASE
            WHEN route_line IS NULL THEN NULL
            ELSE ST_LineLocatePoint(route_line::geometry, CASE WHEN d_zone THEN d_geom ELSE COALESCE(d_closest, d_geom) END)
          END AS pos_d,
          ST_Y(p_closest) AS p_closest_lat,
          ST_X(p_closest) AS p_closest_lng,
          CASE WHEN en_route_geom IS NOT NULL THEN ST_Distance(en_route_geom::geography, p_geom::geography) ELSE NULL END AS p_walk_m,
          ST_Y(d_closest) AS d_closest_lat,
          ST_X(d_closest) AS d_closest_lng,
          CASE WHEN en_route_geom IS NOT NULL THEN ST_Distance(en_route_geom::geography, d_geom::geography) ELSE NULL END AS d_walk_m
        FROM projected;
        `,
        pickup.lng,
        pickup.lat,
        dropoff.lng,
        dropoff.lat,
        trip.id,
        corridorMeters,
      );

      if (rawResult && rawResult.length > 0 && rawResult[0].has_route_line) {
        const row = rawResult[0];

        // Chống bypass Tầng 2: Cả điểm đón & điểm trả bắt buộc phải nằm trong vùng đón/trả HOẶC trong hành lang 20km dọc tuyến
        const hasPickupMatch = Boolean(row.p_zone || row.p_route);
        const hasDropoffMatch = Boolean(row.d_zone || row.d_route);
        if (!hasPickupMatch || !hasDropoffMatch) {
          throw new ConflictException({
            code: 'TRIP_NOT_FEASIBLE',
            message: `Điểm đón hoặc điểm trả nằm ngoài phạm vi phục vụ (vùng đón/trả hoặc hành lang ${corridorKmLabel} km dọc tuyến) của chuyến xe.`,
            tripId: trip.id,
          });
        }

        // H6: Kiểm tra đúng chiều di chuyển trên tuyến
        if (
          row.pos_p !== null &&
          row.pos_d !== null &&
          row.pos_p >= row.pos_d
        ) {
          throw new ConflictException({
            code: 'TRIP_NOT_FEASIBLE',
            message:
              'Điểm đón và điểm trả ngược chiều di chuyển của chuyến xe (Vi phạm H6)',
            tripId: trip.id,
          });
        }

        // H9: Không cùng nằm trong vùng nội đô xuất phát HOẶC cùng nằm trong vùng nội đô đích
        if (
          (row.p_zone && row.d_in_p_zone) ||
          (row.p_in_d_zone && row.d_zone)
        ) {
          throw new ConflictException({
            code: 'TRIP_NOT_FEASIBLE',
            message:
              'Điểm đón và điểm trả cùng nằm trong cùng một vùng nội đô (Vi phạm H9)',
            tripId: trip.id,
          });
        }

        return {
          hasRealPostgisGeometry: true,
          isDoorToDoorPickup: !!row.p_zone,
          isDoorToDoorDropoff: !!row.d_zone,
          isEnRoutePickup: !row.p_zone && !!row.p_route,
          isEnRouteDropoff: !row.d_zone && !!row.d_route,
          isPickupInOriginZone: !!row.p_zone,
          isDropoffInOriginZone: !!row.d_in_p_zone,
          isPickupInDestZone: !!row.p_in_d_zone,
          isDropoffInDestZone: !!row.d_zone,
          pickupFraction: row.pos_p ?? 0.1,
          dropoffFraction: row.pos_d ?? 0.9,
          closestPickupOnRoute:
            row.p_closest_lat !== null && row.p_closest_lng !== null
              ? { lat: row.p_closest_lat, lng: row.p_closest_lng }
              : undefined,
          pickupWalkDistanceMeters:
            row.p_walk_m !== null ? Math.round(row.p_walk_m) : undefined,
          closestDropoffOnRoute:
            row.d_closest_lat !== null && row.d_closest_lng !== null
              ? { lat: row.d_closest_lat, lng: row.d_closest_lng }
              : undefined,
          dropoffWalkDistanceMeters:
            row.d_walk_m !== null ? Math.round(row.d_walk_m) : undefined,
        };
      }
    } catch (err: any) {
      if (err instanceof ConflictException) {
        throw err;
      }
      this.logger.debug(
        `PostGIS spatial query skipped/fallback for trip ${trip.id}: ${err.message}`,
      );
    }

    // Fallback mặc định khi chuyến không có PostGIS geometry (hoặc trong unit test)
    return {
      hasRealPostgisGeometry: false,
      isDoorToDoorPickup: true,
      isDoorToDoorDropoff: true,
      isEnRoutePickup: false,
      isEnRouteDropoff: false,
      isPickupInOriginZone: true,
      isDropoffInOriginZone: false,
      isPickupInDestZone: false,
      isDropoffInDestZone: true,
      pickupFraction: 0.1,
      dropoffFraction: 0.9,
    };
  }

  /**
   * Kiểm tra lại Tầng 3 Matrix Detour & Isochrone (H7/H8) ngay lúc Đặt vé để chống gọi API trực tiếp bypass Tầng 3
   */
  private async enforceMatrixDetourConstraints(
    trip: any,
    spatialInfo: SpatialPlacementInfo,
    pickup: LatLng,
    dropoff: LatLng,
  ): Promise<void> {
    if (typeof this.matrixBuilder?.getDetourMetrics !== 'function') {
      return;
    }

    const deltaAFactor =
      (await this.getConfigNumberSafe('DELTA_A_FACTOR', 1.0, 0.1, 5.0));
    const deltaBFactor =
      (await this.getConfigNumberSafe('DELTA_B_FACTOR', 1.0, 0.1, 5.0));

    const origin: LatLng = { lat: trip.originLat, lng: trip.originLng };
    const destination: LatLng = { lat: trip.destinationLat, lng: trip.destinationLng };
    const exitPoint: LatLng =
      trip.exitPointLat && trip.exitPointLng
        ? { lat: trip.exitPointLat, lng: trip.exitPointLng }
        : destination;
    const entryPoint: LatLng =
      trip.entryPointLat && trip.entryPointLng
        ? { lat: trip.entryPointLat, lng: trip.entryPointLng }
        : origin;

    if (spatialInfo.isDoorToDoorPickup) {
      const pDetour = await this.matrixBuilder.getDetourMetrics(
        origin,
        pickup,
        exitPoint,
        'car',
        trip.departureTime,
      );
      const maxPickupLimitSec = (trip.pickupTimeLimitMin || 15) * 60;
      if (
        pDetour.tauOriginToStopSec > maxPickupLimitSec ||
        pDetour.detourSec > maxPickupLimitSec * deltaAFactor
      ) {
        throw new ConflictException({
          code: 'TRIP_NOT_FEASIBLE',
          message:
            'Điểm đón vượt quá bán kính thời gian đón hoặc độ lệch hướng tuyến cho phép của tài xế (Vi phạm H7).',
          tripId: trip.id,
        });
      }
    }

    if (spatialInfo.isDoorToDoorDropoff) {
      const dDetour = await this.matrixBuilder.getDetourMetrics(
        entryPoint,
        dropoff,
        destination,
        'car',
        trip.departureTime,
      );
      const maxDropoffLimitSec = (trip.dropoffTimeLimitMin || 15) * 60;
      if (
        dDetour.tauStopToDestSec > maxDropoffLimitSec ||
        dDetour.detourSec > maxDropoffLimitSec * deltaBFactor
      ) {
        throw new ConflictException({
          code: 'TRIP_NOT_FEASIBLE',
          message:
            'Điểm trả vượt quá bán kính thời gian trả hoặc độ lệch hướng tuyến cho phép của tài xế (Vi phạm H8).',
          tripId: trip.id,
        });
      }
    }
  }

  /**
   * Chuyển đổi danh sách RouteStop & Booking hiện có của chuyến sang mảng Stop[]
   * Gắn đầy đủ directDurationSec cho từng booking cũ để kiểm tra ràng buộc C4 công bằng cho TẤT CẢ khách
   */
  private buildExistingPassengerStops(
    routeStops: any[],
    bookings: any[],
    tripRouteDetail?: any,
  ): Stop[] {
    const bookingMap = new Map<number, any>();
    for (const b of bookings) {
      bookingMap.set(b.id, b);
    }

    const passengerRouteStops = routeStops.filter(
      (rs: any) =>
        rs.stopType !== 'ORIGIN' &&
        rs.stopType !== 'DESTINATION' &&
        rs.bookingId !== null &&
        rs.bookingId !== undefined &&
        bookingMap.has(rs.bookingId),
    );

    if (passengerRouteStops.length > 0) {
      return passengerRouteStops.map((rs: any) => {
        const b = bookingMap.get(rs.bookingId);
        const isPickup = rs.stopType === 'PICKUP';
        const seatsCount = Math.abs(
          rs.passengerCount ?? b?.passengerCount ?? 1,
        );

        let directDurationSec: number | undefined;
        if (isPickup && b) {
          directDurationSec = this.calculateDirectDurationSec(
            { lat: b.pickupLat, lng: b.pickupLng },
            { lat: b.dropoffLat, lng: b.dropoffLng },
            tripRouteDetail,
          );
        }

        return {
          id: `RS_${rs.id}`,
          lat: rs.latitude,
          lng: rs.longitude,
          type: (rs.phase === 'ROUTE' ? 'EN_ROUTE' : rs.stopType) as StopType,
          phase: (rs.phase || (isPickup ? 'PICKUP_ZONE' : 'DROPOFF_ZONE')) as StopPhase,
          seats: isPickup ? seatsCount : -seatsCount,
          serviceSec: 120,
          bookingId: `B_${rs.bookingId}`,
          routePosition: rs.routePosition ?? undefined,
          directDurationSec,
          address: rs.address || (isPickup ? b?.pickupAddress : b?.dropoffAddress),
        };
      });
    }

    // Fallback: Nếu booking đang active chưa có bản ghi trong route_stops, dựng từ bảng bookings
    const fallbackStops: Stop[] = [];
    for (const b of bookings) {
      const seatsCount = Math.abs(b.passengerCount || 1);
      const directDurationSec = this.calculateDirectDurationSec(
        { lat: b.pickupLat, lng: b.pickupLng },
        { lat: b.dropoffLat, lng: b.dropoffLng },
        tripRouteDetail,
      );

      fallbackStops.push({
        id: `B_PICKUP_${b.id}`,
        lat: b.pickupLat,
        lng: b.pickupLng,
        type: 'PICKUP',
        phase: 'PICKUP_ZONE',
        seats: seatsCount,
        serviceSec: 120,
        bookingId: `B_${b.id}`,
        directDurationSec,
        address: b.pickupAddress,
      });

      fallbackStops.push({
        id: `B_DROPOFF_${b.id}`,
        lat: b.dropoffLat,
        lng: b.dropoffLng,
        type: 'DROPOFF',
        phase: 'DROPOFF_ZONE',
        seats: -seatsCount,
        serviceSec: 120,
        bookingId: `B_${b.id}`,
        address: b.dropoffAddress,
      });
    }

    return fallbackStops;
  }

  private mapOrderedStopsToDbRows(
    tripId: number,
    orderedStops: Stop[],
    etaResult: EtaCalculationResult,
    newBookingId?: number,
  ) {
    return orderedStops.map((stop, idx) => {
      let dbStopType: PrismaStopType = PrismaStopType.PICKUP;
      if (stop.type === 'ORIGIN') {
        dbStopType = PrismaStopType.ORIGIN;
      } else if (stop.type === 'DESTINATION') {
        dbStopType = PrismaStopType.DESTINATION;
      } else if (stop.seats < 0 || stop.type === 'DROPOFF') {
        dbStopType = PrismaStopType.DROPOFF;
      } else {
        dbStopType = PrismaStopType.PICKUP;
      }

      let dbPhase: PrismaStopPhase = PrismaStopPhase.PICKUP_ZONE;
      if (stop.type === 'ORIGIN') {
        dbPhase = PrismaStopPhase.PICKUP_ZONE;
      } else if (stop.type === 'DESTINATION') {
        dbPhase = PrismaStopPhase.DROPOFF_ZONE;
      } else if (stop.phase === 'ROUTE' || stop.type === 'EN_ROUTE') {
        dbPhase = PrismaStopPhase.ROUTE;
      } else if (stop.phase === 'DROPOFF_ZONE' || stop.seats < 0) {
        dbPhase = PrismaStopPhase.DROPOFF_ZONE;
      } else {
        dbPhase = PrismaStopPhase.PICKUP_ZONE;
      }

      let resolvedBookingId: number | null = null;
      if (stop.bookingId === 'NEW_BOOKING' && newBookingId) {
        resolvedBookingId = newBookingId;
      } else if (stop.bookingId?.startsWith('B_')) {
        const parsed = Number(stop.bookingId.slice(2));
        resolvedBookingId = Number.isNaN(parsed) ? null : parsed;
      } else if (stop.bookingId && !Number.isNaN(Number(stop.bookingId))) {
        resolvedBookingId = Number(stop.bookingId);
      }

      const arrivalDate = etaResult.arrivals[idx] || null;
      const departureDate = etaResult.departures[idx] || null;

      return {
        tripId,
        bookingId: resolvedBookingId,
        stopType: dbStopType,
        stopOrder: idx + 1,
        latitude: stop.lat,
        longitude: stop.lng,
        address: stop.address ?? null,
        routePosition:
          stop.type === 'ORIGIN'
            ? 0
            : stop.type === 'DESTINATION'
            ? 1
            : stop.routePosition ?? null,
        phase: dbPhase,
        passengerCount: stop.seats !== 0 ? Math.abs(stop.seats) : null,
        plannedArrival: arrivalDate,
        plannedDeparture: departureDate,
        estimatedArrival: arrivalDate,
        status: StopStatus.PENDING,
      };
    });
  }

  private formatRouteStopsOutput(savedStops: any[]): RouteStopOutputDto[] {
    return savedStops.map((s) => ({
      id: s.id,
      stopOrder: s.stopOrder,
      stopType: s.stopType,
      phase: s.phase,
      latitude: s.latitude,
      longitude: s.longitude,
      address: s.address,
      routePosition: s.routePosition,
      passengerCount: s.passengerCount,
      bookingId: s.bookingId,
      plannedArrival: s.plannedArrival ? s.plannedArrival.toISOString() : null,
      plannedDeparture: s.plannedDeparture
        ? s.plannedDeparture.toISOString()
        : null,
      estimatedArrival: s.estimatedArrival
        ? s.estimatedArrival.toISOString()
        : null,
      status: s.status,
    }));
  }

  /**
   * Tính thời gian đi thẳng trực tiếp R_i^dir (giây) phục vụ ràng buộc công bằng C4
   * Đồng bộ công thức với WhatifFilterService (Sprint 3)
   */
  public calculateDirectDurationSec(
    from: LatLng,
    to: LatLng,
    tripRouteDetail?: { totalDurationMin?: number; totalDistanceKm?: number } | null,
  ): number {
    const R = 6371e3;
    const phi1 = (from.lat * Math.PI) / 180;
    const phi2 = (to.lat * Math.PI) / 180;
    const deltaPhi = ((to.lat - from.lat) * Math.PI) / 180;
    const deltaLambda = ((to.lng - from.lng) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) *
        Math.cos(phi2) *
        Math.sin(deltaLambda / 2) *
        Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const directDistanceM = R * c;

    if (directDistanceM < 10) return 0;

    if (tripRouteDetail?.totalDurationMin && tripRouteDetail.totalDurationMin > 0) {
      const baselineSec = tripRouteDetail.totalDurationMin * 60;
      const totalDistM = (tripRouteDetail.totalDistanceKm || 0) * 1000;
      if (totalDistM > 0) {
        const ratio = Math.min(1.0, directDistanceM / totalDistM);
        return Math.max(300, Math.round(ratio * baselineSec));
      }
      return Math.max(300, baselineSec);
    }

    // Piecewise model: Nội đô (<= 15km @ 35 km/h, 9.72 m/s, detour 1.3) vs Cao tốc (> 15km @ 80 km/h, 22.22 m/s, detour 1.15)
    if (directDistanceM <= 15000) {
      return Math.max(60, Math.round((directDistanceM * 1.3) / 9.72));
    } else {
      return Math.max(300, Math.round((directDistanceM * 1.15) / 22.22));
    }
  }

  private async getServiceSecDefault(): Promise<number> {
    if (!this.systemConfig) return 120;
    try {
      const min = await this.systemConfig.getNumber('S_U_DEFAULT');
      if (min && min >= 1 && min <= 10) {
        return Math.round(min * 60);
      }
    } catch {
      // ignore
    }
    return 120;
  }

  private async getConfigNumberSafe(
    key: string,
    defaultValue: number,
    min: number,
    max: number,
  ): Promise<number> {
    if (!this.systemConfig) return defaultValue;
    try {
      const val = await this.systemConfig.getNumber(key);
      if (val !== undefined && val !== null && val >= min && val <= max) {
        return val;
      }
    } catch {
      // ignore
    }
    return defaultValue;
  }

  public getBookingHoldMinutes(): number {
    const raw = this.configService?.get<number>('BOOKING_HOLD_MINUTES');
    if (raw && Number.isFinite(Number(raw)) && Number(raw) > 0) {
      return Number(raw);
    }
    return this.DEFAULT_BOOKING_HOLD_MINUTES;
  }

  private async scheduleBookingHoldExpiration(
    bookingId: number,
    holdMinutes: number,
  ): Promise<void> {
    if (!this.expireBookingQueue) return;
    try {
      await this.expireBookingQueue.add(
        'expire-booking',
        { bookingId },
        {
          jobId: `expire-booking-${bookingId}`,
          delay: holdMinutes * 60 * 1000,
          removeOnComplete: true,
          attempts: 2,
        },
      );
    } catch (err: any) {
      this.logger.debug(
        `[BookingEngine] Không thể đẩy job expire-booking cho #${bookingId} (dự phòng sweep 60s sẽ xử lý): ${err.message}`,
      );
    }
  }

  private formatTimeVN(dateInput?: Date | string | null): string {
    if (!dateInput) return '--:--';
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (Number.isNaN(d.getTime())) return '--:--';
    try {
      const parts = new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(d);
      const hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
      const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
      return `${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`;
    } catch {
      const vn = new Date(d.getTime() + 7 * 3600 * 1000);
      return `${String(vn.getUTCHours()).padStart(2, '0')}:${String(vn.getUTCMinutes()).padStart(2, '0')}`;
    }
  }
}
