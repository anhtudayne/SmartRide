import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
}

@Injectable()
export class BookingEngineService implements OnModuleDestroy {
  private readonly logger = new Logger(BookingEngineService.name);
  private readonly redis: Redis | null = null;

  /**
   * In-memory fallback lock map khi chạy môi trường test / dev không bật Redis
   * Key: lock:trip:{tripId} -> { token, expiresAt }
   */
  private readonly memoryLocks = new Map<string, { token: string; expiresAt: number }>();
  private readonly LOCK_TTL_SECONDS = 120; // 2 phút theo đặc tả 4.2(b)
  private readonly FIXED_CUTOFF_MINUTES = 24 * 60; // 24 giờ (1440 phút) theo quy tắc R2/R3 mốc T_0 - 24h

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

        this.redis.connect().catch(() => {
          // Fallback to in-memory lock seamlessly
        });
      } catch {
        // Fallback to in-memory lock
      }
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
   * 7. Transaction Commit: Tạo Booking CONFIRMED, cập nhật RouteStop 3 pha, lan truyền ETA ngầm cho khách cũ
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

      // Kiểm tra trạng thái Freeze (T-2h)
      if (trip.isFrozen) {
        throw new ConflictException({
          code: 'TRIP_FROZEN',
          message:
            'Chuyến xe đã được khoá lộ trình cam kết (Freeze T-2h), không thể nhận thêm đặt chỗ mới',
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

      // ── Bước (c): Phân tích không gian PostGIS & Kiểm tra hướng di chuyển (H6, H7, H8, H9) ──
      const spatialInfo = await this.evaluateSpatialPlacement(
        trip,
        { lat: pickupLat, lng: pickupLng },
        { lat: dropoffLat, lng: dropoffLng },
      );

      // ── Bước (d), (e), (f): Phân rã 3 pha, giải Held-Karp, nối đoạn giữa G -> (J) -> H & Kiểm tra C1-C6 ──
      const vehicleCapacity =
        trip.seatsOffered || trip.vehicle?.seatCapacity || 4;

      const existingStops = this.buildExistingPassengerStops(
        trip.routeStops || [],
        trip.bookings || [],
        trip.routeDetail,
      );

      const directDurationSec = this.calculateDirectDurationSec(
        { lat: pickupLat, lng: pickupLng },
        { lat: dropoffLat, lng: dropoffLng },
        trip.routeDetail,
      );

      const isEnRoutePickup =
        spatialInfo.isEnRoutePickup || !spatialInfo.isDoorToDoorPickup;
      const isEnRouteDropoff =
        spatialInfo.isEnRouteDropoff || !spatialInfo.isDoorToDoorDropoff;

      const effectivePickupLat =
        isEnRoutePickup && spatialInfo.closestPickupOnRoute
          ? spatialInfo.closestPickupOnRoute.lat
          : pickupLat;
      const effectivePickupLng =
        isEnRoutePickup && spatialInfo.closestPickupOnRoute
          ? spatialInfo.closestPickupOnRoute.lng
          : pickupLng;

      const effectiveDropoffLat =
        isEnRouteDropoff && spatialInfo.closestDropoffOnRoute
          ? spatialInfo.closestDropoffOnRoute.lat
          : dropoffLat;
      const effectiveDropoffLng =
        isEnRouteDropoff && spatialInfo.closestDropoffOnRoute
          ? spatialInfo.closestDropoffOnRoute.lng
          : dropoffLng;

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
        address: isEnRoutePickup
          ? `Điểm đón trên tuyến (Khách tự di chuyển ~${spatialInfo.pickupWalkDistanceMeters || 0}m): ${pickupAddress}`
          : pickupAddress,
        routePosition:
          isEnRoutePickup && spatialInfo.pickupFraction !== undefined
            ? spatialInfo.pickupFraction * 100000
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
        address: isEnRouteDropoff
          ? `Điểm trả trên tuyến (Khách tự di chuyển ~${spatialInfo.dropoffWalkDistanceMeters || 0}m): ${dropoffAddress}`
          : dropoffAddress,
        routePosition:
          isEnRouteDropoff && spatialInfo.dropoffFraction !== undefined
            ? spatialInfo.dropoffFraction * 100000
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

      // ── Bước 4.3: Transaction Commit (Booking CONFIRMED + RouteStop 3 pha + Lan truyền ETA khách cũ) ──
      const pricePerSeat = Number(trip.pricePerSeat) || 150000;
      const totalPrice = pricePerSeat * seats;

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
            message: 'Chuyến xe vừa được khoá lộ trình (Freeze T-2h)',
            tripId: trip.id,
          });
        }

        // (a) Lưu Booking với status = CONFIRMED (100% AUTO_ACCEPT)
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
            pickupMode: ServiceMode.DOOR_TO_DOOR,
            dropoffMode: ServiceMode.DOOR_TO_DOOR,
            pricePerSeat,
            totalPrice,
            estimatedPickupTime: newBookingEta.estimatedPickupTime,
            estimatedDropoffTime: newBookingEta.estimatedDropoffTime,
            pickupWindowStart: newBookingEta.pickupWindowStart,
            pickupWindowEnd: newBookingEta.pickupWindowEnd,
            promisedPickupTime: null,
            status: BookingStatus.CONFIRMED,
            bookedAt: new Date(),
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

        // Tạo thông báo xác nhận đặt vé cho hành khách mới và tài xế (Không spam khách cũ)
        if (trip.driver?.userId) {
          await tx.notification.createMany({
            data: [
              {
                userId: passengerId,
                notificationType: NotificationType.BOOKING_CONFIRMED,
                title: 'Đặt chỗ thành công!',
                body: `Tài xế ${trip.driver.user?.fullname || 'SmartRide'} (${trip.vehicle?.brand || ''} ${trip.vehicle?.model || ''} • ${trip.vehicle?.licensePlate || ''}) sẽ đón bạn tại ${pickupAddress}. Giờ đón chính xác sẽ được chốt 2 giờ trước khi khởi hành.`,
                referenceId: createdBooking.id,
              },
              {
                userId: trip.driver.userId,
                notificationType: NotificationType.BOOKING_CONFIRMED,
                title: 'Có hành khách mới ghép chuyến!',
                body: `${createdBooking.passenger?.fullname || 'Hành khách'} vừa đặt ${seats} ghế từ ${pickupAddress} đến ${dropoffAddress}. Lộ trình 3 pha đã được tự động tối ưu.`,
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
        bookedAt: (createdBooking.bookedAt || new Date()).toISOString(),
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
   * 2. Áp dụng chính sách hoàn tiền (>2h: 100%, <=2h: 50%, sau khởi hành: 0%)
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

      // (b) Tính toán số tiền hoàn theo chính sách
      const refundResult = this.calculateRefund(
        Number(booking.totalPrice),
        trip.departureTime,
        trip.status,
        trip.isFrozen,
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
      } else {
        // Không còn hành khách nào -> Khôi phục 2 điểm dừng gốc S (ORIGIN) và B (DESTINATION)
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

        reoptimizedStops = [originStop, destinationStop];
        reoptimizedEta = await this.etaCalculator.propagateEta({
          orderedStops: reoptimizedStops,
          departureTime: trip.departureTime,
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

        // (g) Hoàn trả ghế trống & Cập nhật trạng thái chuyến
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
            availableSeats: newAvailableSeats,
            status: nextTripStatus,
          },
        });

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
    const lockToken = `${passengerId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;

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
   * Chính sách hoàn tiền khi huỷ vé:
   * - Trước giờ khởi hành >= 24h: hoàn tiền 100%
   * - Trong vòng 24h trước khởi hành (hoặc sau khởi hành/chuyến đang chạy): không hoàn tiền (0%)
   */
  calculateRefund(
    totalPrice: number,
    departureTime: Date,
    tripStatus: TripStatus,
    isFrozen = false,
  ): { percent: number; amount: number } {
    if (
      tripStatus === TripStatus.IN_PROGRESS ||
      tripStatus === TripStatus.COMPLETED
    ) {
      return { percent: 0, amount: 0 };
    }

    const now = new Date();
    const hoursBeforeDeparture =
      (new Date(departureTime).getTime() - now.getTime()) / (1000 * 60 * 60);

    // Huỷ trong vòng 24 tiếng trước giờ khởi hành -> Không hoàn tiền
    if (hoursBeforeDeparture < 24) {
      return { percent: 0, amount: 0 };
    }

    // Huỷ trước giờ khởi hành >= 24 tiếng -> Hoàn tiền 100%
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

  /**
   * Đánh giá vị trí không gian của điểm đón/trả mới bằng PostGIS (nếu chuyến có geometry)
   * Kiểm tra H6 (đúng chiều) và H9 (không cùng vùng nội đô xuất phát)
   */
  private async evaluateSpatialPlacement(
    trip: any,
    pickup: LatLng,
    dropoff: LatLng,
  ): Promise<SpatialPlacementInfo> {
    try {
      const rawResult = await this.prisma.$queryRawUnsafe<
        Array<{
          has_route_line: boolean;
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
          (route_line IS NOT NULL) AS has_route_line,
          (pickup_zone IS NOT NULL AND ST_Contains(pickup_zone::geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geometry)) AS p_zone,
          (route_line IS NOT NULL AND ST_DWithin(route_line, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, 5000)) AS p_route,
          CASE
            WHEN highway_segment_polyline IS NOT NULL AND highway_segment_polyline LIKE '{"type"%'
            THEN ST_DWithin(
              ST_SetSRID(ST_GeomFromGeoJSON(highway_segment_polyline), 4326)::geography,
              ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
              500
            )
            ELSE FALSE
          END AS p_highway,
          (dropoff_zone IS NOT NULL AND ST_Contains(dropoff_zone::geometry, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geometry)) AS d_zone,
          (route_line IS NOT NULL AND ST_DWithin(route_line, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, 5000)) AS d_route,
          CASE
            WHEN highway_segment_polyline IS NOT NULL AND highway_segment_polyline LIKE '{"type"%'
            THEN ST_DWithin(
              ST_SetSRID(ST_GeomFromGeoJSON(highway_segment_polyline), 4326)::geography,
              ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography,
              500
            )
            ELSE FALSE
          END AS d_highway,
          (pickup_zone IS NOT NULL AND ST_Contains(pickup_zone::geometry, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geometry)) AS d_in_p_zone,
          ST_LineLocatePoint(route_line::geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geometry) AS pos_p,
          ST_LineLocatePoint(route_line::geometry, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geometry) AS pos_d,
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
        trip.id,
      );

      if (rawResult && rawResult.length > 0 && rawResult[0].has_route_line) {
        const row = rawResult[0];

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

        // H9: Không cùng nằm trong vùng đón xuất phát
        if (row.p_zone && row.d_in_p_zone) {
          throw new ConflictException({
            code: 'TRIP_NOT_FEASIBLE',
            message:
              'Điểm đón và điểm trả cùng nằm trong vùng nội đô xuất phát (Vi phạm H9)',
            tripId: trip.id,
          });
        }

        return {
          isDoorToDoorPickup: !!row.p_zone || (!row.p_highway && !row.p_route),
          isDoorToDoorDropoff: !!row.d_zone || (!row.d_highway && !row.d_route),
          isEnRoutePickup: !row.p_zone && (!!row.p_highway || !!row.p_route),
          isEnRouteDropoff: !row.d_zone && (!!row.d_highway || !!row.d_route),
          isPickupInOriginZone: !!row.p_zone,
          isDropoffInOriginZone: !!row.d_in_p_zone,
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
      isDoorToDoorPickup: true,
      isDoorToDoorDropoff: true,
      isEnRoutePickup: false,
      isEnRouteDropoff: false,
      isPickupInOriginZone: true,
      isDropoffInOriginZone: false,
      pickupFraction: 0.1,
      dropoffFraction: 0.9,
    };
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
      if (min && min > 0) {
        // S_U_DEFAULT trong DB lưu theo phút (ví dụ 2 hoặc 3 phút), hoặc để 120s đồng bộ với WhatIfFilter
        return 120;
      }
    } catch {
      // ignore
    }
    return 120;
  }
}
