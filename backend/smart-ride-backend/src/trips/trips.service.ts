import {
  Injectable,
  Inject,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Optional,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { DriversService } from '../drivers/drivers.service.js';
import { SchedulerService } from '../core-algorithm/scheduler/scheduler.service.js';
import { TrackingService } from '../tracking/tracking.service.js';
import { TrackingGateway } from '../tracking/tracking.gateway.js';
import { RealtimeEtaService } from '../tracking/realtime-eta.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ROUTE_PROVIDER } from '../core-algorithm/routing/routing.constants.js';
import type { RoutingProvider } from '../core-algorithm/routing/interfaces/routing-provider.interface.js';
import { CreateTripDto } from './dto/create-trip.dto.js';
import { UpdateTripDto } from './dto/update-trip.dto.js';
import { StartTripDto } from './dto/start-trip.dto.js';
import { UpdateStopStatusDto } from './dto/update-stop-status.dto.js';
import {
  TripStatus,
  BookingStatus,
  StopStatus,
  StopType,
  NotificationType,
  PaymentStatus,
  TransactionType,
} from '@prisma/client';

export interface NextLegDescriptor {
  targetStopId: number;
  stopOrder: number;
  stopType: string;
  address: string;
  lat: number;
  lng: number;
  polyline: string;
  distanceM: number;
  durationSec: number;
  isZeroOrNearDistance: boolean;
  clusteredStopIds: number[];
}

@Injectable()
export class TripsService {
  private readonly logger = new Logger(TripsService.name);

  constructor(
    private prisma: PrismaService,
    private driversService: DriversService,
    @Optional()
    private schedulerService?: SchedulerService,
    @Optional()
    private trackingService?: TrackingService,
    @Optional()
    private trackingGateway?: TrackingGateway,
    @Optional()
    private realtimeEtaService?: RealtimeEtaService,
    @Optional()
    private notificationsService?: NotificationsService,
    @Optional()
    @Inject(ROUTE_PROVIDER)
    private routeProvider?: RoutingProvider,
  ) {}

  /**
   * UC-11: Đăng chuyến — tài xế phải đã được duyệt
   */
  async create(driverId: number, dto: CreateTripDto) {
    // Business rule: tài xế chưa APPROVED không được đăng chuyến
    await this.driversService.ensureApproved(driverId);

    // Validate vehicle belongs to driver (với fallback xe mặc định của tài xế)
    let vehicle = await this.prisma.vehicle.findFirst({
      where: { id: dto.vehicleId, driverId, isActive: true },
    });

    if (!vehicle) {
      vehicle = await this.prisma.vehicle.findFirst({
        where: { driverId, isActive: true },
        orderBy: { isDefault: 'desc' },
      });
      if (vehicle) {
        dto.vehicleId = vehicle.id;
      }
    }

    if (!vehicle) {
      throw new BadRequestException(
        'Phương tiện không tồn tại hoặc không thuộc về bạn',
      );
    }

    // Validate departure time is in the future
    if (new Date(dto.departureTime) <= new Date()) {
      throw new BadRequestException('Thời gian khởi hành phải ở tương lai');
    }

    return this.prisma.trip.create({
      data: {
        driverId,
        vehicleId: dto.vehicleId,
        originAddress: dto.originAddress,
        originLat: dto.originLat,
        originLng: dto.originLng,
        destinationAddress: dto.destinationAddress,
        destinationLat: dto.destinationLat,
        destinationLng: dto.destinationLng,
        departureTime: new Date(dto.departureTime),
        estimatedArrival: dto.estimatedArrival
          ? new Date(dto.estimatedArrival)
          : null,
        availableSeats: dto.availableSeats,
        pricePerSeat: dto.pricePerSeat,
        pickupRangeKm: dto.pickupRangeKm,
        driverNote: dto.driverNote,
        status: TripStatus.PUBLISHED,
      },
      include: {
        vehicle: true,
        driver: {
          include: {
            user: { select: { fullname: true, avatarUrl: true } },
            statistics: true,
          },
        },
      },
    });
  }

  /**
   * UC-11: Cập nhật chuyến — chỉ chủ chuyến, chỉ khi chưa bắt đầu
   */
  async update(tripId: number, driverId: number, dto: UpdateTripDto) {
    const trip = await this.findOneWithOwnership(tripId, driverId);

    if (
      trip.status === TripStatus.IN_PROGRESS ||
      trip.status === TripStatus.COMPLETED ||
      trip.status === TripStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Không thể cập nhật chuyến đã bắt đầu, hoàn thành, hoặc đã huỷ',
      );
    }

    return this.prisma.trip.update({
      where: { id: tripId },
      data: {
        departureTime: dto.departureTime
          ? new Date(dto.departureTime)
          : undefined,
        estimatedArrival: dto.estimatedArrival
          ? new Date(dto.estimatedArrival)
          : undefined,
        availableSeats: dto.availableSeats,
        pricePerSeat: dto.pricePerSeat,
        pickupRangeKm: dto.pickupRangeKm,
        driverNote: dto.driverNote,
        status: dto.status,
      },
      include: { vehicle: true, bookings: true },
    });
  }

  /**
   * Sprint 6 — Task 6.4: Bắt đầu chuyến đi (`PATCH /api/v1/trips/:id/start` & `POST /api/trips/:id/start`)
   * - Kiểm tra quyền tài xế sở hữu chuyến và trạng thái hợp lệ (PUBLISHED, OPEN_FOR_BOOKING, PARTIALLY_BOOKED, FULL)
   * - Hỗ trợ Idempotency nếu chuyến đã ở IN_PROGRESS
   * - Cập nhật `Trip.status = IN_PROGRESS`, `startedAt = now()`
   * - Đánh dấu điểm ORIGIN là COMPLETED
   * - Khởi tạo trạng thái tracking Redis
   * - Tạo In-App Notification `NotificationType.TRIP_STARTED` cho toàn bộ hành khách CONFIRMED
   * - Broadcast sự kiện `trip:status` (`IN_PROGRESS`) qua Socket.IO
   */
  /**
   * Sprint 6 — Task 6.4: Bắt đầu chuyến đi (`PATCH /api/v1/trips/:id/start` hoặc `POST /trips/:id/start`)
   * - Hỗ trợ Idempotency nếu tài xế bấm nhiều lần liên tiếp
   * - Kiểm tra khung giờ xuất phát: [T0 - 20m, T0]
   * - Kiểm tra bán kính GPS tài xế: <= 5km so với điểm xuất bến (originLat, originLng)
   * - Cập nhật `Trip.status = IN_PROGRESS`, `startedAt = now()`, `isFrozen = true`
   * - Đánh dấu điểm ORIGIN là COMPLETED
   * - Khởi tạo trạng thái tracking Redis
   * - Tạo In-App Notification `NotificationType.TRIP_STARTED` cho toàn bộ hành khách CONFIRMED
   * - Broadcast sự kiện `trip:status` (`IN_PROGRESS`) qua Socket.IO
   * - Tái tính toán ETA động tức thì cho toàn bộ các điểm dừng downstream và phát `eta:update`
   */
  async startTrip(tripId: number, driverId: number, dto?: StartTripDto) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        bookings: true,
        routeStops: { orderBy: { stopOrder: 'asc' } },
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    if (trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }

    const now = new Date();

    // Hỗ trợ Idempotency nếu tài xế bấm 2 lần liên tiếp
    if (trip.status === TripStatus.IN_PROGRESS) {
      const confirmedBookings = trip.bookings.filter(
        (b) =>
          b.status === BookingStatus.CONFIRMED ||
          b.status === BookingStatus.PICKED_UP ||
          b.status === BookingStatus.IN_TRANSIT,
      );
      const nextLeg = await this.buildNextLegFromOriginOrGps(
        trip.originLat,
        trip.originLng,
        trip.routeStops || [],
      );
      return {
        tripId: trip.id,
        status: TripStatus.IN_PROGRESS,
        startedAt: (trip.startedAt || now).toISOString(),
        passengerCount: confirmedBookings.length,
        nextLeg,
        trip,
      };
    }

    if (
      trip.status !== TripStatus.PUBLISHED &&
      trip.status !== TripStatus.OPEN_FOR_BOOKING &&
      trip.status !== TripStatus.PARTIALLY_BOOKED &&
      trip.status !== TripStatus.FULL
    ) {
      throw new BadRequestException(
        `Không thể bắt đầu chuyến ở trạng thái ${trip.status}`,
      );
    }

    // ── Kiểm tra khung giờ xuất phát [T0 - 20m, T0] ──
    const isBypass = Boolean(dto?.bypassChecks);

    if (trip.departureTime && !isBypass) {
      const depTime = new Date(trip.departureTime).getTime();
      const diffMinutes = (depTime - now.getTime()) / (60 * 1000);
      if (diffMinutes > 20) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'START_TRIP_TOO_EARLY',
          message:
            'Chỉ được bắt đầu chuyến trong vòng 20 phút trước giờ khởi hành',
          departureTime: trip.departureTime,
          diffMinutes: Math.round(diffMinutes * 10) / 10,
        });
      }
      if (diffMinutes < 0) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'START_TRIP_EXPIRED',
          message: 'Đã quá giờ khởi hành chuyến đi',
          departureTime: trip.departureTime,
          diffMinutes: Math.round(diffMinutes * 10) / 10,
        });
      }
    }

    // ── Xác định tọa độ tài xế & kiểm tra bán kính GPS <= 5km ──
    let driverLat = dto?.lat ?? dto?.currentLat;
    let driverLng = dto?.lng ?? dto?.currentLng;

    if (driverLat == null || driverLng == null) {
      if (this.trackingService) {
        try {
          const cachedLocation = await this.trackingService.getLatestLocation(
            tripId,
          );
          if (cachedLocation?.lat != null && cachedLocation?.lng != null) {
            driverLat = cachedLocation.lat;
            driverLng = cachedLocation.lng;
          }
        } catch {
          // ignore cache read error
        }
      }
    }

    if (driverLat != null && driverLng != null && !isBypass) {
      const distanceM =
        this.haversineDistance(
          driverLat,
          driverLng,
          trip.originLat,
          trip.originLng,
        ) * 1000;

      if (distanceM > 5000) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'DRIVER_LOCATION_TOO_FAR',
          message:
            'Vị trí của bạn vượt quá bán kính 5km so với điểm xuất bến',
          distanceMeters: Math.round(distanceM),
          distanceM: Math.round(distanceM),
          maxAllowedM: 5000,
        });
      }
    }

    const startLat = driverLat ?? trip.originLat;
    const startLng = driverLng ?? trip.originLng;

    // Đánh dấu trạm ORIGIN là COMPLETED khi xe xuất bến
    await this.prisma.routeStop.updateMany({
      where: {
        tripId,
        stopType: StopType.ORIGIN,
        status: { not: StopStatus.COMPLETED },
      },
      data: {
        status: StopStatus.COMPLETED,
        actualArrival: now,
        actualDeparture: now,
      },
    });

    const updatedTrip = await this.prisma.trip.update({
      where: { id: tripId },
      data: {
        status: TripStatus.IN_PROGRESS,
        startedAt: now,
        isFrozen: true,
        frozenAt: trip.frozenAt ?? now,
      },
      include: {
        bookings: true,
        routeStops: { orderBy: { stopOrder: 'asc' } },
      },
    });

    // Khởi tạo trạng thái tracking trên Redis & In-Memory
    if (this.trackingService) {
      await this.trackingService.markTripStarted(tripId, startLat, startLng);
    }

    // Gửi In-App Notification `NotificationType.TRIP_STARTED` cho toàn bộ hành khách CONFIRMED
    const confirmedBookings = updatedTrip.bookings.filter(
      (b) => b.status === BookingStatus.CONFIRMED,
    );

    if (this.notificationsService) {
      for (const booking of confirmedBookings) {
        try {
          await this.notificationsService.create(
            booking.passengerId,
            NotificationType.TRIP_STARTED,
            'Chuyến đi đã xuất phát!',
            'Tài xế đã bắt đầu hành trình. Bạn có thể theo dõi xe di chuyển theo thời gian thực trên màn hình Chuyến của tôi.',
            tripId,
          );
        } catch (err: any) {
          this.logger.warn(
            `[TripsService] Failed to create TRIP_STARTED notification for passenger ${booking.passengerId}: ${err?.message}`,
          );
        }
      }
    }

    // Broadcast `trip:status` (`IN_PROGRESS`) qua Socket.IO
    if (this.trackingGateway) {
      this.trackingGateway.broadcastTripStatus(tripId, TripStatus.IN_PROGRESS);
    }

    // ── Kích hoạt tính toán ETA động tức thì khi xuất bến ──
    if (
      typeof this.realtimeEtaService?.processDriverLocationUpdate === 'function'
    ) {
      try {
        const etaResult =
          await this.realtimeEtaService.processDriverLocationUpdate({
            tripId,
            lat: startLat,
            lng: startLng,
            speed: 0,
            nowMs: now.getTime(),
          });

        if (this.trackingGateway && etaResult?.passengerUpdates) {
          for (const update of etaResult.passengerUpdates) {
            this.trackingGateway.emitPersonalizedEtaUpdate(
              update.passengerId,
              update.targetBookingId,
              update,
            );
          }

          if (
            etaResult.autoTransitionedApproaching &&
            etaResult.approachingStopPayload
          ) {
            this.trackingGateway.broadcastStopStatus({
              tripId,
              stopId: etaResult.approachingStopPayload.stopId,
              bookingId: etaResult.approachingStopPayload.bookingId,
              stopType: etaResult.approachingStopPayload.stopType,
              status: etaResult.approachingStopPayload.status,
              actualArrival: null,
              actualDeparture: null,
              timestamp: etaResult.approachingStopPayload.timestamp,
            });
          }
        }
      } catch (err: any) {
        this.logger.warn(
          `[TripsService] Initial ETA update failed on startTrip: ${err?.message}`,
        );
      }
    }

    const nextLeg = await this.buildNextLegFromOriginOrGps(
      startLat,
      startLng,
      updatedTrip.routeStops || [],
    );

    return {
      tripId: updatedTrip.id,
      status: updatedTrip.status,
      startedAt: (updatedTrip.startedAt || now).toISOString(),
      passengerCount: confirmedBookings.length,
      nextLeg,
      trip: updatedTrip,
    };
  }

  /**
   * Sprint 6 — Task 6.3: Quản lý vòng đời Điểm dừng (`PATCH /api/v1/trips/:tripId/stops/:stopId/status`)
   * - Hỗ trợ Idempotency (Double-tap trả về 200 OK trạng thái hiện tại)
   * - Luồng trạng thái 5 nấc: PENDING -> APPROACHING -> ARRIVED -> COMPLETED / SKIPPED
   * - Tự động cascade khi No-Show (`SKIPPED` tại PICKUP -> Booking = NO_SHOW & DROPOFF = SKIPPED)
   * - Stop Clustering <= 50m: tự động chuyển trạm kế tiếp tại cùng vị trí sang ARRIVED mà không gọi API 0m
   * - Trả về kèm đối tượng `nextStop` và `nextLeg` (chứa toạ độ & encoded polyline chặng mới)
   */
  async updateStopStatus(
    tripId: number,
    stopId: number,
    driverId: number,
    dto: UpdateStopStatusDto,
  ) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        routeStops: { orderBy: { stopOrder: 'asc' } },
        bookings: true,
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    if (driverId && trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }

    const targetStop = (trip.routeStops || []).find((s) => s.id === stopId);
    if (!targetStop) {
      throw new NotFoundException(
        `Điểm dừng #${stopId} không tồn tại trong chuyến #${tripId}`,
      );
    }

    const requestedStatus = dto.status as StopStatus;
    const now = new Date();

    // ── Kiểm tra Idempotency: Nếu điểm dừng đã ở đúng trạng thái yêu cầu (hoặc đã hoàn tất khi gọi lại COMPLETED) ──
    if (
      targetStop.status === requestedStatus ||
      (targetStop.status === StopStatus.COMPLETED &&
        requestedStatus === StopStatus.COMPLETED) ||
      (targetStop.status === StopStatus.SKIPPED &&
        requestedStatus === StopStatus.SKIPPED)
    ) {
      const currentGpsLat = dto.currentLat ?? targetStop.latitude;
      const currentGpsLng = dto.currentLng ?? targetStop.longitude;
      const nextLeg = await this.buildNextLegFromOriginOrGps(
        currentGpsLat,
        currentGpsLng,
        trip.routeStops,
      );
      const nextStopEntity = nextLeg
        ? trip.routeStops.find((s) => s.id === nextLeg.targetStopId) || null
        : null;

      return {
        stopId: targetStop.id,
        tripId: trip.id,
        status: targetStop.status,
        idempotent: true,
        actualArrival: targetStop.actualArrival?.toISOString() ?? null,
        actualDeparture: targetStop.actualDeparture?.toISOString() ?? null,
        nextStop: nextStopEntity
          ? {
              id: nextStopEntity.id,
              stopOrder: nextStopEntity.stopOrder,
              stopType: nextStopEntity.stopType,
              address: nextStopEntity.address,
              status: nextStopEntity.status,
            }
          : null,
        nextLeg,
      };
    }

    // ── Bảo vệ trạng thái kết thúc (Terminal Status Mutation Guard) ──
    if (
      targetStop.status === StopStatus.COMPLETED ||
      targetStop.status === StopStatus.SKIPPED
    ) {
      throw new BadRequestException(
        `Điểm dừng #${targetStop.stopOrder} đã kết thúc (${targetStop.status}), không thể thay đổi trạng thái.`,
      );
    }

    // ── Cưỡng chế thứ tự đón/trả nghiêm ngặt (Strict Stop Sequence Enforcement) ──
    let unresolvedStops = (trip.routeStops || [])
      .filter(
        (s) =>
          s.status !== StopStatus.COMPLETED &&
          s.status !== StopStatus.SKIPPED,
      )
      .sort((a, b) => a.stopOrder - b.stopOrder);

    // Tự động hoàn thành trạm ORIGIN (điểm xuất bến ban đầu) nếu tài xế đang thao tác trạm đón/trả khách đầu tiên
    if (
      unresolvedStops.length > 0 &&
      unresolvedStops[0].stopType === StopType.ORIGIN &&
      targetStop.id !== unresolvedStops[0].id
    ) {
      const originStop = unresolvedStops[0];
      await this.prisma.routeStop.update({
        where: { id: originStop.id },
        data: {
          status: StopStatus.COMPLETED,
          actualArrival: originStop.actualArrival || new Date(),
          actualDeparture: originStop.actualDeparture || new Date(),
        },
      });
      unresolvedStops = unresolvedStops.filter((s) => s.id !== originStop.id);
    }

    if (unresolvedStops.length > 0) {
      const firstUnresolved = unresolvedStops[0];
      if (
        targetStop.id !== firstUnresolved.id &&
        targetStop.stopOrder > firstUnresolved.stopOrder
      ) {
        const priorUnresolved = unresolvedStops.filter(
          (s) => s.stopOrder < targetStop.stopOrder,
        );
        const isClusteredWithAllPrior = priorUnresolved.every((s) => {
          const distMeters =
            this.haversineDistance(
              targetStop.latitude,
              targetStop.longitude,
              s.latitude,
              s.longitude,
            ) * 1000;
          return distMeters <= 50;
        });

        if (!isClusteredWithAllPrior) {
          throw new BadRequestException({
            statusCode: 400,
            code: 'INVALID_STOP_SEQUENCE',
            message: `Phải đón/trả khách theo đúng thứ tự lộ trình đã chốt. Bạn phải phục vụ điểm dừng #${firstUnresolved.stopOrder} (${firstUnresolved.address}) trước khi chuyển sang điểm dừng #${targetStop.stopOrder}.`,
            currentRequiredStopId: firstUnresolved.id,
            currentRequiredStopOrder: firstUnresolved.stopOrder,
          });
        }
      }
    }

    const linkedBooking = targetStop.bookingId
      ? trip.bookings.find((b) => b.id === targetStop.bookingId)
      : null;

    let actualArrival = targetStop.actualArrival;
    let actualDeparture = targetStop.actualDeparture;
    const cascadedStopIds: number[] = [];

    if (requestedStatus === StopStatus.APPROACHING) {
      await this.prisma.routeStop.update({
        where: { id: stopId },
        data: { status: StopStatus.APPROACHING },
      });

      if (
        linkedBooking &&
        targetStop.stopType === StopType.PICKUP &&
        this.notificationsService
      ) {
        try {
          await this.notificationsService.create(
            linkedBooking.passengerId,
            NotificationType.DRIVER_ARRIVING,
            'Tài xế đang đến gần!',
            'Xe đang đến gần điểm đón của bạn (còn ~5 phút). Quý khách vui lòng chuẩn bị sẵn sàng.',
            tripId,
          );
        } catch (err: any) {
          this.logger.warn(
            `Failed to send DRIVER_ARRIVING notification: ${err?.message}`,
          );
        }
      }
    } else if (requestedStatus === StopStatus.ARRIVED) {
      actualArrival = now;
      await this.prisma.routeStop.update({
        where: { id: stopId },
        data: {
          status: StopStatus.ARRIVED,
          actualArrival: now,
        },
      });

      if (
        linkedBooking &&
        targetStop.stopType === StopType.PICKUP &&
        this.notificationsService
      ) {
        try {
          await this.notificationsService.create(
            linkedBooking.passengerId,
            NotificationType.SYSTEM,
            'Tài xế đã đến điểm đón!',
            'Tài xế đã đỗ tại điểm hẹn. Vui lòng di chuyển ra xe (thời gian chờ tối đa 5 phút).',
            tripId,
          );
        } catch (err: any) {
          this.logger.warn(
            `Failed to send DRIVER_ARRIVED notification: ${err?.message}`,
          );
        }
      }
    } else if (requestedStatus === StopStatus.COMPLETED) {
      actualArrival = actualArrival ?? now;
      actualDeparture = now;

      await this.prisma.routeStop.update({
        where: { id: stopId },
        data: {
          status: StopStatus.COMPLETED,
          actualArrival,
          actualDeparture,
        },
      });

      // Đồng bộ trạng thái Booking và tạo In-App Notification
      if (linkedBooking) {
        if (targetStop.stopType === StopType.PICKUP) {
          await this.prisma.booking.update({
            where: { id: linkedBooking.id },
            data: { status: BookingStatus.PICKED_UP },
          });
          if (this.notificationsService) {
            try {
              await this.notificationsService.create(
                linkedBooking.passengerId,
                NotificationType.SYSTEM,
                'Đón khách thành công!',
                'Bạn đã lên xe an toàn. Chúc bạn một hành trình thoải mái cùng SmartRide!',
                tripId,
              );
            } catch (err: any) {
              this.logger.warn(
                `Failed to send PASSENGER_PICKED_UP notification: ${err?.message}`,
              );
            }
          }
        } else if (targetStop.stopType === StopType.DROPOFF) {
          await this.prisma.booking.update({
            where: { id: linkedBooking.id },
            data: { status: BookingStatus.DROPPED_OFF },
          });
          if (this.notificationsService) {
            try {
              await this.notificationsService.create(
                linkedBooking.passengerId,
                NotificationType.SYSTEM,
                'Đến nơi an toàn!',
                'Bạn đã đến điểm trả. Vui lòng kiểm tra hành lý trước khi rời xe.',
                tripId,
              );
            } catch (err: any) {
              this.logger.warn(
                `Failed to send PASSENGER_DROPPED_OFF notification: ${err?.message}`,
              );
            }
          }
        }
      }
    } else if (requestedStatus === StopStatus.SKIPPED) {
      actualDeparture = now;

      await this.prisma.routeStop.update({
        where: { id: stopId },
        data: {
          status: StopStatus.SKIPPED,
          actualDeparture,
        },
      });

      // ── Tự động Cascade khi Khách Vắng Mặt (No-Show) tại điểm đón (PICKUP) ──
      if (linkedBooking) {
        // 1. Cập nhật Booking.status = NO_SHOW
        await this.prisma.booking.update({
          where: { id: linkedBooking.id },
          data: {
            status: BookingStatus.NO_SHOW,
            cancelledAt: now,
            cancellationReason:
              dto.note || 'Hành khách vắng mặt sau 5 phút chờ tại điểm đón (No-Show)',
          },
        });

        // 2. Nếu bỏ qua điểm PICKUP -> tự động chuyển điểm DROPOFF tương ứng của khách đó sang SKIPPED
        if (targetStop.stopType === StopType.PICKUP) {
          const pairedDropoffs = (trip.routeStops || []).filter(
            (s) =>
              s.bookingId === linkedBooking.id &&
              s.stopType === StopType.DROPOFF &&
              s.status !== StopStatus.COMPLETED &&
              s.status !== StopStatus.SKIPPED,
          );

          if (pairedDropoffs.length > 0) {
            await this.prisma.routeStop.updateMany({
              where: {
                id: { in: pairedDropoffs.map((d) => d.id) },
              },
              data: {
                status: StopStatus.SKIPPED,
                actualDeparture: now,
              },
            });
            for (const d of pairedDropoffs) {
              cascadedStopIds.push(d.id);
            }
          }
        }

        // 3. Tạo thông báo In-App `NotificationType.SYSTEM` báo huỷ vé do vắng mặt
        if (this.notificationsService) {
          try {
            await this.notificationsService.create(
              linkedBooking.passengerId,
              NotificationType.SYSTEM,
              'Huỷ đặt chỗ do vắng mặt!',
              'Bạn không có mặt tại điểm đón sau thời gian chờ cam kết 5 phút. Đặt chỗ đã được huỷ tự động theo chính sách dịch vụ.',
              tripId,
            );
          } catch (err: any) {
            this.logger.warn(
              `Failed to send NO_SHOW notification: ${err?.message}`,
            );
          }
        }
      }
    }

    // Tải lại danh sách routeStops mới nhất sau khi cập nhật / cascade
    const refreshedStops = await this.prisma.routeStop.findMany({
      where: { tripId },
      orderBy: { stopOrder: 'asc' },
    });

    const currentGpsLat = dto.currentLat ?? targetStop.latitude;
    const currentGpsLng = dto.currentLng ?? targetStop.longitude;

    // Đồng bộ lại toạ độ GPS mới nhất của tài xế vào bộ đệm tracking để kênh HTTP polling luôn khớp
    if (
      dto.currentLat != null &&
      dto.currentLng != null &&
      typeof this.trackingService?.updateDriverLocation === 'function'
    ) {
      try {
        await this.trackingService.updateDriverLocation(
          tripId,
          currentGpsLat,
          currentGpsLng,
          0,
          0,
        );
      } catch {
        // Bỏ qua lỗi cache phụ
      }
    }

    // ── Cơ chế Gom cụm điểm dừng (Stop Clustering <= 50m) ──
    // Nếu vừa hoàn tất 1 trạm và trạm kế tiếp nằm ngay cùng vị trí (<= 50m),
    // tự động chuyển trạm kế tiếp đó sang ARRIVED để tài xế xác nhận đón/trả luôn khách tiếp theo
    // mà không cần gọi VietMap Route API cho chặng 0m!
    const remainingStops = refreshedStops.filter(
      (s) =>
        s.stopType !== StopType.ORIGIN &&
        s.status !== StopStatus.COMPLETED &&
        s.status !== StopStatus.SKIPPED,
    );

    if (
      (requestedStatus === StopStatus.COMPLETED ||
        requestedStatus === StopStatus.SKIPPED) &&
      remainingStops.length > 0
    ) {
      const candidateNext = remainingStops[0];
      const distMeters =
        this.haversineDistance(
          currentGpsLat,
          currentGpsLng,
          candidateNext.latitude,
          candidateNext.longitude,
        ) * 1000;

      if (
        distMeters <= 50 &&
        candidateNext.status === StopStatus.PENDING &&
        candidateNext.stopType !== StopType.DESTINATION
      ) {
        await this.prisma.routeStop.update({
          where: { id: candidateNext.id },
          data: {
            status: StopStatus.ARRIVED,
            actualArrival: now,
          },
        });
        candidateNext.status = StopStatus.ARRIVED;
        candidateNext.actualArrival = now;
      }

      if (this.realtimeEtaService) {
        this.realtimeEtaService.notifyStopAdvanced(tripId, candidateNext.id);
      }
    } else if (remainingStops.length === 0 && this.realtimeEtaService) {
      this.realtimeEtaService.notifyStopAdvanced(tripId, null);
    }

    const nextLeg = await this.buildNextLegFromOriginOrGps(
      currentGpsLat,
      currentGpsLng,
      refreshedStops,
    );

    const nextStopEntity = remainingStops.length > 0 ? remainingStops[0] : null;

    // Broadcast `stop:status` qua Socket.IO
    if (this.trackingGateway) {
      this.trackingGateway.broadcastStopStatus({
        tripId,
        stopId: targetStop.id,
        bookingId: targetStop.bookingId,
        stopType: targetStop.stopType,
        status: requestedStatus,
        actualArrival: actualArrival?.toISOString() ?? null,
        actualDeparture: actualDeparture?.toISOString() ?? null,
        timestamp: now.toISOString(),
        nextLeg,
      });
    }

    // Tái tính toán và đẩy `eta:update` tức thì cho các hành khách chờ đón phía sau khi tài xế hoàn tất 1 trạm
    if (
      (requestedStatus === StopStatus.COMPLETED ||
        requestedStatus === StopStatus.SKIPPED) &&
      trip.status === TripStatus.IN_PROGRESS &&
      typeof this.realtimeEtaService?.processDriverLocationUpdate === 'function'
    ) {
      try {
        const etaResult =
          await this.realtimeEtaService.processDriverLocationUpdate({
            tripId,
            lat: currentGpsLat,
            lng: currentGpsLng,
            speed: 0,
            nowMs: now.getTime(),
          });
        if (this.trackingGateway && etaResult?.passengerUpdates) {
          for (const update of etaResult.passengerUpdates) {
            this.trackingGateway.emitPersonalizedEtaUpdate(
              update.passengerId,
              update.targetBookingId,
              update,
            );
          }
        }
      } catch (err: any) {
        this.logger.warn(
          `[TripsService] Downstream ETA broadcast after stop ${targetStop.id} failed: ${err?.message}`,
        );
      }
    }

    return {
      stopId: targetStop.id,
      tripId: trip.id,
      status: requestedStatus,
      actualArrival: actualArrival?.toISOString() ?? null,
      actualDeparture: actualDeparture?.toISOString() ?? null,
      cascadedStopIds,
      nextStop: nextStopEntity
        ? {
            id: nextStopEntity.id,
            stopOrder: nextStopEntity.stopOrder,
            stopType: nextStopEntity.stopType,
            address: nextStopEntity.address,
            status: nextStopEntity.status,
          }
        : null,
      nextLeg,
    };
  }

  /**
   * Sprint 6 — Task 6.5: Hoàn tất chuyến đi (`PATCH /api/v1/trips/:id/complete` & `POST /api/trips/:id/complete`)
   * Khắc phục triệt để lỗi chặn hoàn tất chuyến khi khách No-Show (Deadlock Resolution):
   * 1. Mọi điểm dừng hành khách (PICKUP / DROPOFF) phải ở trạng thái kết thúc hợp lệ (`COMPLETED` hoặc `SKIPPED`).
   * 2. TUYỆT ĐỐI không còn bất kỳ booking nào đang ở trạng thái `PICKED_UP` hoặc `IN_TRANSIT` mà chưa trả khách.
   * 3. Chuyển các booking đã phục vụ sang `COMPLETED`, nhưng GIỮ NGUYÊN trạng thái `NO_SHOW` và `CANCELLED`.
   */
  async completeTrip(tripId: number, driverId: number) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        bookings: true,
        routeStops: { orderBy: { stopOrder: 'asc' } },
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    if (trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }

    if (trip.status === TripStatus.COMPLETED) {
      return {
        tripId: trip.id,
        status: TripStatus.COMPLETED,
        completedAt: (trip.completedAt || new Date()).toISOString(),
        completedBookingsCount: trip.bookings.filter(
          (b) => b.status === BookingStatus.COMPLETED,
        ).length,
        noShowBookingsCount: trip.bookings.filter(
          (b) => b.status === BookingStatus.NO_SHOW,
        ).length,
        totalEarnings: 0,
        trip,
      };
    }

    if (trip.status !== TripStatus.IN_PROGRESS) {
      throw new BadRequestException('Chỉ có thể kết thúc chuyến đang chạy');
    }

    const routeStops = trip.routeStops || [];
    const bookings = trip.bookings || [];

    // ── Quy tắc kiểm tra 1: Không còn hành khách nào đang ngồi trên xe (PICKED_UP / IN_TRANSIT) mà điểm trả chưa hoàn tất ──
    const uncompletedDropoffBookingIds = new Set(
      routeStops
        .filter(
          (s) =>
            s.stopType === StopType.DROPOFF &&
            s.status !== StopStatus.COMPLETED &&
            s.status !== StopStatus.SKIPPED,
        )
        .map((s) => s.bookingId)
        .filter((id): id is number => id !== null && id !== undefined),
    );

    const passengersStillOnBoard = bookings.filter(
      (b) =>
        (b.status === BookingStatus.PICKED_UP ||
          b.status === BookingStatus.IN_TRANSIT) &&
        (uncompletedDropoffBookingIds.size === 0 ||
          uncompletedDropoffBookingIds.has(b.id)),
    );

    // Nếu chuyến có tạo các điểm dừng PICKUP/DROPOFF và còn khách đang PICKED_UP/IN_TRANSIT chưa trả
    const hasPassengerStops = routeStops.some(
      (s) => s.stopType === StopType.PICKUP || s.stopType === StopType.DROPOFF,
    );

    if (hasPassengerStops && passengersStillOnBoard.length > 0) {
      throw new BadRequestException(
        `Còn ${passengersStillOnBoard.length} hành khách đang trên xe chưa được trả an toàn`,
      );
    }

    // ── Quy tắc kiểm tra 2: Tất cả các điểm PICKUP và DROPOFF của hành khách phải ở trạng thái COMPLETED hoặc SKIPPED ──
    const pendingPassengerStops = routeStops.filter(
      (s) =>
        (s.stopType === StopType.PICKUP || s.stopType === StopType.DROPOFF) &&
        s.status !== StopStatus.COMPLETED &&
        s.status !== StopStatus.SKIPPED,
    );

    if (pendingPassengerStops.length > 0) {
      throw new BadRequestException(
        `Còn ${pendingPassengerStops.length} điểm đón/trả khách chưa hoàn tất (${pendingPassengerStops
          .map((s) => `#${s.id}:${s.status}`)
          .join(', ')})`,
      );
    }

    const now = new Date();

    // Đánh dấu điểm DESTINATION cuối cùng là COMPLETED
    await this.prisma.routeStop.updateMany({
      where: {
        tripId,
        stopType: { in: [StopType.ORIGIN, StopType.DESTINATION] },
        status: { notIn: [StopStatus.COMPLETED, StopStatus.SKIPPED] },
      },
      data: {
        status: StopStatus.COMPLETED,
        actualArrival: now,
        actualDeparture: now,
      },
    });

    // Chuyển các booking hợp lệ (CONFIRMED / PICKED_UP / IN_TRANSIT / DROPPED_OFF) sang COMPLETED.
    // TUYỆT ĐỐI GIỮ NGUYÊN trạng thái của các booking NO_SHOW hoặc CANCELLED!
    const completableBookings = bookings.filter(
      (b) =>
        b.status === BookingStatus.CONFIRMED ||
        b.status === BookingStatus.PICKED_UP ||
        b.status === BookingStatus.IN_TRANSIT ||
        b.status === BookingStatus.DROPPED_OFF,
    );

    if (completableBookings.length > 0) {
      await this.prisma.booking.updateMany({
        where: {
          id: { in: completableBookings.map((b) => b.id) },
          status: {
            notIn: [BookingStatus.NO_SHOW, BookingStatus.CANCELLED],
          },
        },
        data: { status: BookingStatus.COMPLETED },
      });
    }

    const updatedTrip = await this.prisma.trip.update({
      where: { id: tripId },
      data: {
        status: TripStatus.COMPLETED,
        completedAt: now,
      },
      include: {
        bookings: {
          include: {
            payment: true,
            passenger: true,
          },
        },
        routeStops: { orderBy: { stopOrder: 'asc' } },
        driver: {
          include: { user: true, wallet: true, statistics: true },
        },
      },
    });

    const finalCompletedBookings = updatedTrip.bookings.filter(
      (b) => b.status === BookingStatus.COMPLETED,
    );
    const noShowBookings = updatedTrip.bookings.filter(
      (b) => b.status === BookingStatus.NO_SHOW,
    );
    const totalEarnings = finalCompletedBookings.reduce(
      (sum, b) => sum + Number(b.totalPrice || 0),
      0,
    );

    // Cập nhật thống kê tài xế (DriverStatistics)
    const driver = await this.prisma.driver.findUnique({
      where: { id: driverId },
      include: { statistics: true },
    });

    if (driver?.statistics) {
      await this.prisma.driverStatistics.update({
        where: { driverId },
        data: {
          totalTrips: { increment: 1 },
          totalPassengers: { increment: finalCompletedBookings.length },
        },
      });
    }

    // ── Quyết toán giải ngân tiền vé từ SmartRide (Escrow) vào ví tài xế ──
    const payableBookings = finalCompletedBookings.filter(
      (b) => b.payment?.status === PaymentStatus.COMPLETED,
    );

    const payoutAmount = payableBookings.reduce(
      (sum, b) => sum + Number(b.payment?.amount || b.totalPrice || 0),
      0,
    );

    if (this.prisma.driverWallet && this.prisma.walletTransaction) {
      let driverWallet = updatedTrip.driver?.wallet;
      if (!driverWallet) {
        driverWallet = await this.prisma.driverWallet.create({
          data: {
            driverId,
            balance: 0,
            minimumBalance: 50000,
          },
        });
      }

      const payoutRef = `TRIP_PAYOUT_${tripId}`;
      const existingPayout = await this.prisma.walletTransaction.findFirst({
        where: {
          walletId: driverWallet.id,
          transactionRef: payoutRef,
        },
      });

      if (!existingPayout && payoutAmount > 0) {
        const updatedWallet = await this.prisma.driverWallet.update({
          where: { id: driverWallet.id },
          data: {
            balance: { increment: payoutAmount },
          },
        });

        await this.prisma.walletTransaction.create({
          data: {
            walletId: driverWallet.id,
            type: TransactionType.TOP_UP,
            amount: payoutAmount,
            balanceAfter: updatedWallet.balance,
            description: `Quyết toán tiền vé chuyến đi #${tripId} (${payableBookings.length} khách hoàn thành)`,
            transactionRef: payoutRef,
            referenceId: tripId,
          },
        });

        // Cập nhật tổng thu nhập trong thống kê tài xế
        if (driver?.statistics) {
          await this.prisma.driverStatistics.update({
            where: { driverId },
            data: {
              totalEarnings: { increment: payoutAmount },
            },
          });
        }

        // Gửi thông báo In-app cho Tài xế: Xác nhận chuyến đi hoàn thành và tiền đã về ví
        if (this.notificationsService && updatedTrip.driver?.userId) {
          try {
            await this.notificationsService.create(
              updatedTrip.driver.userId,
              NotificationType.BOOKING_CONFIRMED,
              'Cộng tiền vé xe vào ví!',
              `Chuyến đi #${tripId} đã hoàn tất thành công! Tiền vé +${payoutAmount.toLocaleString('vi-VN')}đ đã được chuyển từ SmartRide vào ví của bạn.`,
              tripId,
            );
          } catch (err: any) {
            this.logger.warn(`Lỗi tạo thông báo cộng tiền ví cho tài xế: ${err?.message}`);
          }
        }
      }
    }

    // Flush toàn bộ lịch sử vị trí GPS còn trong buffer & xoá cache Redis của chuyến
    if (this.trackingService) {
      await this.trackingService.clearTripTracking(tripId);
    }
    if (this.realtimeEtaService) {
      this.realtimeEtaService.clearTripState(tripId);
    }

    // Tạo In-App Notification `NotificationType.REVIEW_REMINDER` cho các hành khách hoàn thành chuyến
    if (this.notificationsService) {
      for (const booking of finalCompletedBookings) {
        try {
          await this.notificationsService.create(
            booking.passengerId,
            NotificationType.REVIEW_REMINDER,
            'Chuyến đi đã hoàn tất!',
            'Cảm ơn bạn đã đồng hành cùng SmartRide. Hãy dành 30 giây đánh giá chuyến đi để giúp nâng cao chất lượng dịch vụ nhé.',
            tripId,
          );
        } catch (err: any) {
          this.logger.warn(
            `Failed to create REVIEW_REMINDER notification for passenger ${booking.passengerId}: ${err?.message}`,
          );
        }
      }
    }

    // Broadcast `trip:status` (`COMPLETED`) qua Socket.IO
    if (this.trackingGateway) {
      this.trackingGateway.broadcastTripStatus(tripId, TripStatus.COMPLETED);
    }

    return {
      tripId: updatedTrip.id,
      status: updatedTrip.status,
      completedAt: (updatedTrip.completedAt || now).toISOString(),
      completedBookingsCount: finalCompletedBookings.length,
      noShowBookingsCount: noShowBookings.length,
      totalEarnings,
      bookings: updatedTrip.bookings,
    };
  }

  /**
   * Reset / Rollback chuyến đi về trạng thái ban đầu để kiểm thử Simulator
   */
  async resetTestTrip(tripId: number, driverId: number) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        routeStops: { orderBy: { stopOrder: 'asc' } },
        bookings: true,
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    if (trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }

    const now = new Date();

    // 1. Reset RouteStops: Trạm 1 (ORIGIN) COMPLETED, các trạm còn lại PENDING
    await this.prisma.routeStop.updateMany({
      where: {
        tripId,
        stopType: StopType.ORIGIN,
      },
      data: {
        status: StopStatus.COMPLETED,
        actualArrival: now,
        actualDeparture: now,
      },
    });

    await this.prisma.routeStop.updateMany({
      where: {
        tripId,
        stopType: { not: StopType.ORIGIN },
      },
      data: {
        status: StopStatus.PENDING,
        actualArrival: null,
        actualDeparture: null,
      },
    });

    // 2. Reset Bookings: Về CONFIRMED
    await this.prisma.booking.updateMany({
      where: { tripId },
      data: {
        status: BookingStatus.CONFIRMED,
      },
    });

    // 3. Reset Trip: IN_PROGRESS
    const updatedTrip = await this.prisma.trip.update({
      where: { id: tripId },
      data: {
        status: TripStatus.IN_PROGRESS,
        startedAt: now,
        completedAt: null,
      },
      include: {
        routeStops: { orderBy: { stopOrder: 'asc' } },
        bookings: true,
      },
    });

    // 4. Reset Tracking Cache
    if (this.trackingService) {
      await this.trackingService.markTripStarted(
        tripId,
        trip.originLat,
        trip.originLng,
      );
    }

    // 5. Tải lại danh sách RouteStops
    const refreshedStops = await this.prisma.routeStop.findMany({
      where: { tripId },
      orderBy: { stopOrder: 'asc' },
    });

    const nextLeg = await this.buildNextLegFromOriginOrGps(
      trip.originLat,
      trip.originLng,
      refreshedStops,
    );

    // 6. Broadcast Socket.IO
    if (this.trackingGateway) {
      this.trackingGateway.broadcastTripStatus(tripId, TripStatus.IN_PROGRESS);
      for (const stop of refreshedStops) {
        this.trackingGateway.broadcastStopStatus({
          tripId,
          stopId: stop.id,
          bookingId: stop.bookingId,
          stopType: stop.stopType,
          status: stop.status,
          actualArrival: stop.actualArrival?.toISOString() ?? null,
          actualDeparture: stop.actualDeparture?.toISOString() ?? null,
          timestamp: now.toISOString(),
        });
      }
    }

    return {
      message: 'Đã rollback chuyến đi về trạng thái ban đầu để test',
      trip: updatedTrip,
      nextLeg,
    };
  }

  /**
   * Sprint 6 — Section D.4: Tải trạng thái tracking tức thì (`GET /api/v1/trips/:id/tracking-overview`)
   * Phân quyền & Bảo mật Riêng tư Tuyệt đối (Sanitization by Role):
   * - DRIVER / ADMIN: Trả về toàn bộ `routeStops` của chuyến để tài xế quan sát lộ trình tổng thể.
   * - PASSENGER: Bắt buộc lọc sạch (Sanitize) mảng `routeStops`. TUYỆT ĐỐI KHÔNG trả về địa chỉ,
   *   toạ độ, số điện thoại hay tên của hành khách khác. Chỉ trả về `myBooking` (điểm đón & điểm trả của chính khách đó).
   */
  async getTrackingOverview(
    tripId: number,
    caller: {
      userId: number;
      role: string;
      driverId?: number | null;
      bookingId?: number;
    },
  ) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        vehicle: true,
        driver: {
          include: {
            user: {
              select: {
                id: true,
                fullname: true,
                avatarUrl: true,
                account: { select: { phone: true } },
              },
            },
            statistics: true,
          },
        },
        routeDetail: true,
        routeStops: {
          orderBy: { stopOrder: 'asc' },
          include: {
            booking: {
              include: {
                passenger: {
                  select: {
                    id: true,
                    fullname: true,
                    avatarUrl: true,
                    account: { select: { phone: true } },
                  },
                },
              },
            },
          },
        },
        bookings: true,
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    const latestLoc = this.trackingService
      ? await this.trackingService.getLatestLocation(tripId)
      : null;

    const currentLocation = latestLoc || {
      lat: trip.originLat,
      lng: trip.originLng,
      speed: 0,
      heading: 0,
      updatedAt: (trip.startedAt || trip.updatedAt || new Date()).toISOString(),
    };

    const nextLeg = await this.buildNextLegFromOriginOrGps(
      currentLocation.lat,
      currentLocation.lng,
      trip.routeStops || [],
    );

    const isDriverOwnerOrAdmin =
      caller.role === 'ADMIN' ||
      (caller.role === 'DRIVER' && caller.driverId === trip.driverId);

    if (isDriverOwnerOrAdmin) {
      return {
        tripId: trip.id,
        status: trip.status,
        isFrozen: trip.isFrozen,
        startedAt: trip.startedAt?.toISOString() ?? null,
        completedAt: trip.completedAt?.toISOString() ?? null,
        currentLocation,
        currentLeg: nextLeg,
        routeStops: (trip.routeStops || []).map((s) => ({
          id: s.id,
          stopOrder: s.stopOrder,
          stopType: s.stopType,
          phase: s.phase,
          status: s.status,
          address: s.address,
          lat: s.latitude,
          lng: s.longitude,
          bookingId: s.bookingId,
          passengerCount: s.passengerCount,
          passengerName: s.booking?.passenger?.fullname ?? null,
          passengerPhone: s.booking?.passenger?.account?.phone ?? null,
          plannedArrival: s.plannedArrival?.toISOString() ?? null,
          actualArrival: s.actualArrival?.toISOString() ?? null,
          actualDeparture: s.actualDeparture?.toISOString() ?? null,
        })),
      };
    }

    // ── Role PASSENGER: Bảo mật Dữ liệu Riêng tư Tuyệt đối (Sanitized) ──
    const myBooking =
      (caller.bookingId
        ? (trip.bookings || []).find(
            (b) =>
              b.id === caller.bookingId &&
              b.passengerId === caller.userId &&
              b.status !== BookingStatus.CANCELLED,
          )
        : undefined) ??
      (trip.bookings || []).find(
        (b) =>
          b.passengerId === caller.userId &&
          b.status !== BookingStatus.CANCELLED,
      );

    if (!myBooking) {
      throw new ForbiddenException(
        'Bạn không có vé đặt chỗ hợp lệ trên chuyến đi này',
      );
    }

    const myPickupStop = (trip.routeStops || []).find(
      (s) => s.bookingId === myBooking.id && s.stopType === StopType.PICKUP,
    );
    const myDropoffStop = (trip.routeStops || []).find(
      (s) => s.bookingId === myBooking.id && s.stopType === StopType.DROPOFF,
    );

    // Tính toán ETA & Progress % cá nhân hoá hướng tới điểm đón của hành khách (= 100%)
    const activeStops = (trip.routeStops || []).filter(
      (s) =>
        s.stopType !== StopType.ORIGIN &&
        s.status !== StopStatus.COMPLETED &&
        s.status !== StopStatus.SKIPPED,
    );

    const isAlreadyPickedUp =
      myBooking.status === BookingStatus.PICKED_UP ||
      myBooking.status === BookingStatus.IN_TRANSIT ||
      myPickupStop?.status === StopStatus.COMPLETED;

    let etaMin = 0;
    let distanceM = 0;
    let progressPercent = 0;
    let isNextStopForMe = false;
    let journeyStatus:
      | 'NOT_STARTED'
      | 'EN_ROUTE'
      | 'APPROACHING'
      | 'ARRIVED'
      | 'IN_TRANSIT'
      | 'COMPLETED' =
      trip.status === TripStatus.IN_PROGRESS ? 'EN_ROUTE' : 'NOT_STARTED';
    let statusMessage = 'Chuyến xe chưa khởi hành';

    if (
      trip.status === TripStatus.COMPLETED ||
      myBooking.status === BookingStatus.COMPLETED ||
      myBooking.status === BookingStatus.DROPPED_OFF
    ) {
      journeyStatus = 'COMPLETED';
      progressPercent = 100;
      etaMin = 0;
      distanceM = 0;
      statusMessage = 'Chuyến đi đã hoàn thành an toàn';
    } else if (isAlreadyPickedUp) {
      // Hành khách đã lên xe: điểm đón đã đạt 100%, không cần hiển thị tiến trình sau đó
      journeyStatus = 'IN_TRANSIT';
      progressPercent = 100;
      etaMin = 0;
      distanceM = 0;
      isNextStopForMe = true;
      statusMessage = 'Đã đón bạn lên xe';
    } else if (trip.status === TripStatus.IN_PROGRESS && myPickupStop) {
      const directDistToPickupM = Math.round(
        this.haversineDistance(
          currentLocation.lat,
          currentLocation.lng,
          myPickupStop.latitude,
          myPickupStop.longitude,
        ) * 1000,
      );
      distanceM = directDistToPickupM;

      if (
        typeof this.realtimeEtaService?.computeSafeEta === 'function' &&
        activeStops.length > 0
      ) {
        const nextStop = activeStops[0];
        isNextStopForMe = nextStop.id === myPickupStop.id;
        const distToNextHaversineM = Math.round(
          this.haversineDistance(
            currentLocation.lat,
            currentLocation.lng,
            nextStop.latitude,
            nextStop.longitude,
          ) * 1000,
        );
        // Ưu tiên cự ly & thời gian thực từ VietMap (nextLeg) để khớp màn hình tài xế
        const nextLegMatches =
          nextLeg && nextLeg.targetStopId === nextStop.id;
        const effectiveNextDistM =
          nextLegMatches && nextLeg.distanceM > 0
            ? nextLeg.distanceM
            : distToNextHaversineM;
        const effectiveNextDurSec =
          nextLegMatches && nextLeg.durationSec > 0
            ? nextLeg.durationSec
            : Math.max(
                60,
                Math.round(
                  effectiveNextDistM /
                    RealtimeEtaService.MIN_EFFECTIVE_SPEED_MS,
                ),
              );

        const safeNextEta = this.realtimeEtaService.computeSafeEta({
          distanceM: effectiveNextDistM,
          speedKmh: currentLocation.speed,
          lastDurationSec: effectiveNextDurSec,
          elapsedSec: 0,
        });
        const cumulative =
          this.realtimeEtaService.computeCumulativeDownstreamEtas({
            nextStopEtaSec: safeNextEta.durationSec,
            nextStopDistanceM: effectiveNextDistM,
            pendingStops: activeStops.map((s) => ({
              id: s.id,
              stopOrder: s.stopOrder,
              stopType: s.stopType,
              bookingId: s.bookingId,
              passengerId: s.booking?.passengerId ?? null,
              latitude: s.latitude,
              longitude: s.longitude,
              plannedArrival: s.plannedArrival,
              plannedDeparture: s.plannedDeparture,
              status: s.status,
            })),
          });

        const myCum = cumulative.get(myPickupStop.id);
        if (myCum) {
          etaMin = myCum.etaMin;
          distanceM = myCum.distanceM;
          isNextStopForMe = myCum.isNextStop;
        }

        const originToPickupRoadEstM = Math.round(
          this.haversineDistance(
            trip.originLat,
            trip.originLng,
            myPickupStop.latitude,
            myPickupStop.longitude,
          ) *
            1000 *
            1.25,
        );
        const totalOriginToStopM =
          typeof this.realtimeEtaService.getOrInitPassengerInitialDistanceM ===
          'function'
            ? this.realtimeEtaService.getOrInitPassengerInitialDistanceM(
                trip.id,
                myBooking.id,
                myPickupStop.id,
                distanceM,
                originToPickupRoadEstM,
              )
            : Math.max(distanceM, originToPickupRoadEstM, 100);

        progressPercent = this.realtimeEtaService.computeSafeProgressPercent(
          distanceM,
          totalOriginToStopM,
          myPickupStop.status,
        );
      }

      if (myPickupStop.status === StopStatus.ARRIVED) {
        journeyStatus = 'ARRIVED';
        progressPercent = 100;
        etaMin = 0;
        distanceM = 0;
        statusMessage = 'Tài xế đã đến điểm đón';
      } else if (
        myPickupStop.status === StopStatus.APPROACHING ||
        (isNextStopForMe && (etaMin <= 5 || distanceM <= 200))
      ) {
        journeyStatus = 'APPROACHING';
        statusMessage =
          distanceM <= 200
            ? 'Xe sắp đến (< 200m) — Vui lòng ra điểm đón'
            : `Xe sắp đến điểm đón (còn ~${Math.max(1, etaMin)} phút)`;
      } else {
        journeyStatus = 'EN_ROUTE';
        statusMessage = isNextStopForMe
          ? `Tài xế đang đến đón bạn (còn ~${Math.max(1, etaMin)} phút)`
          : `Đang đón khách trạm trước • Dự kiến đón bạn sau ~${Math.max(1, etaMin)} phút`;
      }
    }

    // TUYỆT ĐỐI KHÔNG chứa mảng `routeStops` của các hành khách khác trong phản hồi cho PASSENGER
    return {
      tripId: trip.id,
      status: trip.status,
      isFrozen: trip.isFrozen,
      startedAt: trip.startedAt?.toISOString() ?? null,
      targetArrivalTime:
        trip.targetArrivalTime?.toISOString() ??
        trip.estimatedArrival?.toISOString() ??
        null,
      driver: {
        name: trip.driver?.user?.fullname ?? 'Tài xế SmartRide',
        phone: trip.driver?.user?.account?.phone ?? '0905111222',
        avatarUrl: trip.driver?.user?.avatarUrl ?? null,
        vehicle: trip.vehicle
          ? {
              brand: trip.vehicle.brand,
              model: trip.vehicle.model,
              color: trip.vehicle.color,
              licensePlate: trip.vehicle.licensePlate,
            }
          : null,
      },
      currentLocation,
      currentLeg: nextLeg
        ? {
            targetStopId: nextLeg.targetStopId,
            distanceM: nextLeg.distanceM,
            durationSec: nextLeg.durationSec,
            polyline: nextLeg.polyline,
          }
        : null,
      myBooking: {
        bookingId: myBooking.id,
        status: myBooking.status,
        promisedPickupTime: myBooking.promisedPickupTime?.toISOString() ?? null,
        pickupWindowStart: myBooking.pickupWindowStart?.toISOString() ?? null,
        pickupWindowEnd: myBooking.pickupWindowEnd?.toISOString() ?? null,
        etaMin,
        distanceM,
        progressPercent,
        isNextStop: isNextStopForMe,
        journeyStatus,
        statusMessage,
        pickupStop: myPickupStop
          ? {
              id: myPickupStop.id,
              stopOrder: myPickupStop.stopOrder,
              status: myPickupStop.status,
              address: myPickupStop.address ?? myBooking.pickupAddress,
              lat: myPickupStop.latitude,
              lng: myPickupStop.longitude,
            }
          : {
              id: 0,
              stopOrder: 1,
              status: StopStatus.PENDING,
              address: myBooking.pickupAddress,
              lat: myBooking.pickupLat,
              lng: myBooking.pickupLng,
            },
        dropoffStop: myDropoffStop
          ? {
              id: myDropoffStop.id,
              stopOrder: myDropoffStop.stopOrder,
              status: myDropoffStop.status,
              address: myDropoffStop.address ?? myBooking.dropoffAddress,
              lat: myDropoffStop.latitude,
              lng: myDropoffStop.longitude,
            }
          : {
              id: 0,
              stopOrder: 2,
              status: StopStatus.PENDING,
              address: myBooking.dropoffAddress,
              lat: myBooking.dropoffLat,
              lng: myBooking.dropoffLng,
            },
      },
    };
  }

  /**
   * Sprint 6 — Task 6.6: Lấy lịch sử vị trí GPS của chuyến đi
   */
  async getLocationHistory(tripId: number) {
    if (this.trackingService) {
      return this.trackingService.getLocationHistory(tripId);
    }
    return this.prisma.locationHistory.findMany({
      where: { tripId },
      orderBy: { recordedAt: 'asc' },
    });
  }

  /**
   * Lấy danh sách chuyến của tài xế (bao gồm xe, lộ trình 3 pha routeStops & hành khách đã đặt)
   */
  async findByDriver(driverId: number) {
    return this.prisma.trip.findMany({
      where: { driverId },
      include: {
        vehicle: true,
        routeDetail: true,
        routeStops: {
          orderBy: { stopOrder: 'asc' },
          include: {
            booking: {
              include: {
                passenger: {
                  select: {
                    id: true,
                    fullname: true,
                    avatarUrl: true,
                    account: { select: { phone: true } },
                  },
                },
              },
            },
          },
        },
        bookings: {
          include: {
            passenger: {
              select: {
                id: true,
                fullname: true,
                avatarUrl: true,
                account: { select: { phone: true } },
              },
            },
          },
          orderBy: { id: 'desc' },
        },
      },
      orderBy: { departureTime: 'desc' },
    });
  }

  /**
   * Lấy chi tiết 1 chuyến cho Tài xế (màn hình Chi tiết chuyến đi: lộ trình 3 pha RouteStop, hành khách, thông tin chuyến)
   */
  async findOneForDriver(tripId: number, driverId: number) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        vehicle: true,
        routeDetail: true,
        routeStops: {
          orderBy: { stopOrder: 'asc' },
          include: {
            booking: {
              include: {
                passenger: {
                  select: {
                    id: true,
                    fullname: true,
                    avatarUrl: true,
                    account: { select: { phone: true } },
                  },
                },
              },
            },
          },
        },
        bookings: {
          include: {
            passenger: {
              select: {
                id: true,
                fullname: true,
                avatarUrl: true,
                account: { select: { phone: true } },
              },
            },
          },
          orderBy: { id: 'asc' },
        },
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    if (trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }

    return trip;
  }

  /**
   * Lấy các tuyến đường phổ biến từ dữ liệu thực tế trong PostgreSQL
   */
  async getPopularRoutes() {
    const activeTrips = await this.prisma.trip.findMany({
      where: {
        status: {
          in: [
            TripStatus.OPEN_FOR_BOOKING,
            TripStatus.PUBLISHED,
            TripStatus.PARTIALLY_BOOKED,
          ],
        },
      },
      include: {
        routeDetail: true,
      },
      orderBy: { departureTime: 'asc' },
      take: 20,
    });

    const routeMap = new Map<
      string,
      {
        id: string;
        origin: string;
        destination: string;
        priceFrom: number;
        tripCount: number;
        duration: string;
        imageHint: string;
      }
    >();

    for (const trip of activeTrips) {
      const originCity =
        trip.originAddress.split(',').slice(-1)[0].trim() || trip.originAddress;
      const destCity =
        trip.destinationAddress.split(',').slice(-1)[0].trim() ||
        trip.destinationAddress;
      const key = `${originCity}->${destCity}`;
      const price = Number(trip.pricePerSeat) || 150000;
      const durationMin = trip.routeDetail?.totalDurationMin || 150;
      const hours = Math.max(1, Math.round(durationMin / 60));
      const existing = routeMap.get(key);

      if (existing) {
        existing.tripCount += 1;
        existing.priceFrom = Math.min(existing.priceFrom, price);
      } else {
        routeMap.set(key, {
          id: `route-${trip.id}`,
          origin: originCity,
          destination: destCity,
          priceFrom: price,
          tripCount: 1,
          duration: `~${hours}h`,
          imageHint: destCity.toLowerCase().includes('đà lạt')
            ? 'mountain'
            : destCity.toLowerCase().includes('vũng tàu') ||
              destCity.toLowerCase().includes('đà nẵng')
            ? 'beach'
            : 'city',
        });
      }
    }

    return Array.from(routeMap.values());
  }

  /**
   * UC-04: Chi tiết chuyến cho hành khách
   */
  async findOneForPassenger(tripId: number) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        vehicle: true,
        driver: {
          include: {
            user: { select: { fullname: true, avatarUrl: true, gender: true } },
            statistics: {
              select: {
                totalTrips: true,
                completionRate: true,
                totalReviews: true,
              },
            },
          },
        },
        routeStops: { orderBy: { stopOrder: 'asc' } },
        routeDetail: true,
        bookings: {
          where: { status: BookingStatus.CONFIRMED },
          select: { passengerCount: true },
        },
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    const bookedSeats = trip.bookings.reduce(
      (sum, b) => sum + b.passengerCount,
      0,
    );

    // Tính toán số sao đánh giá thực tế và tổng số lượt đánh giá của tài xế
    const driverReviews = await this.prisma.review.findMany({
      where: {
        booking: {
          trip: {
            driverId: trip.driverId,
          },
        },
      },
      select: { rating: true },
    });
    const totalReviews = driverReviews.length;
    const averageRating =
      totalReviews > 0
        ? Math.round((driverReviews.reduce((sum, r) => sum + r.rating, 0) / totalReviews) * 10) / 10
        : 5.0;

    return {
      ...trip,
      bookedSeats,
      remainingSeats: trip.availableSeats - bookedSeats,
      driver: {
        ...trip.driver,
        name: trip.driver.user.fullname,
        avatarUrl: trip.driver.user.avatarUrl,
        rating: averageRating,
        totalReviews,
        totalTrips: trip.driver.statistics?.totalTrips ?? 0,
        verified: true,
      },
    };
  }

  /**
   * UC-14: Dashboard hiệu suất chuyến
   */
  async getDashboard(tripId: number, driverId: number) {
    const trip = await this.findOneWithOwnership(tripId, driverId);

    const bookings = await this.prisma.booking.findMany({
      where: { tripId },
      include: { payment: true },
    });

    const totalPassengers = bookings
      .filter((b) => b.status !== BookingStatus.CANCELLED)
      .reduce((sum, b) => sum + b.passengerCount, 0);

    const totalRevenue = bookings
      .filter((b) => b.payment?.status === 'COMPLETED')
      .reduce((sum, b) => sum + Number(b.totalPrice), 0);

    const occupancy =
      trip.availableSeats > 0
        ? Math.round((totalPassengers / trip.availableSeats) * 100)
        : 0;

    return {
      tripId: trip.id,
      status: trip.status,
      totalSeats: trip.availableSeats,
      bookedSeats: totalPassengers,
      occupancyPercent: occupancy,
      totalRevenue,
      bookingsCount: bookings.length,
      confirmedCount: bookings.filter(
        (b) => b.status === BookingStatus.CONFIRMED,
      ).length,
      cancelledCount: bookings.filter(
        (b) => b.status === BookingStatus.CANCELLED,
      ).length,
    };
  }

  /**
   * Tìm kiếm chuyến theo tuyến đường và ngày (dùng cho TripRequests)
   */
  async searchTrips(params: {
    originLat: number;
    originLng: number;
    destinationLat: number;
    destinationLng: number;
    date: string;
    passengerCount: number;
    priceMin?: number;
    priceMax?: number;
    cursor?: number;
    limit?: number;
    sortBy?: 'price' | 'departure' | 'bestMatch';
  }) {
    const { limit = 20, cursor, sortBy = 'bestMatch' } = params;
    const dateStart = new Date(params.date);
    dateStart.setHours(0, 0, 0, 0);
    const dateEnd = new Date(params.date);
    dateEnd.setHours(23, 59, 59, 999);

    const where: Record<string, unknown> = {
      status: {
        in: [
          TripStatus.PUBLISHED,
          TripStatus.OPEN_FOR_BOOKING,
          TripStatus.PARTIALLY_BOOKED,
        ],
      },
      departureTime: { gte: dateStart, lte: dateEnd },
      availableSeats: { gte: params.passengerCount },
    };

    if (params.priceMin !== undefined || params.priceMax !== undefined) {
      where.pricePerSeat = {};
      if (params.priceMin !== undefined)
        (where.pricePerSeat as Record<string, number>).gte = params.priceMin;
      if (params.priceMax !== undefined)
        (where.pricePerSeat as Record<string, number>).lte = params.priceMax;
    }

    if (cursor) {
      where.id = { lt: cursor };
    }

    let orderBy: Record<string, string>;
    switch (sortBy) {
      case 'price':
        orderBy = { pricePerSeat: 'asc' };
        break;
      case 'departure':
        orderBy = { departureTime: 'asc' };
        break;
      default:
        orderBy = { departureTime: 'asc' };
    }

    const trips = await this.prisma.trip.findMany({
      where: where as any,
      include: {
        vehicle: {
          select: {
            brand: true,
            model: true,
            vehicleType: true,
            seatCapacity: true,
          },
        },
        driver: {
          include: {
            user: {
              select: { fullname: true, avatarUrl: true },
            },
            statistics: {
              select: { totalTrips: true, completionRate: true },
            },
          },
        },
        bookings: {
          where: { status: BookingStatus.CONFIRMED },
          select: { passengerCount: true },
        },
      },
      orderBy,
      take: limit + 1,
    });

    const hasMore = trips.length > limit;
    const data = hasMore ? trips.slice(0, limit) : trips;
    const nextCursor = hasMore ? data[data.length - 1].id : null;

    const results = data.map((trip) => {
      const bookedSeats = trip.bookings.reduce(
        (sum, b) => sum + b.passengerCount,
        0,
      );
      const originDistance = this.haversineDistance(
        params.originLat,
        params.originLng,
        trip.originLat,
        trip.originLng,
      );
      const destDistance = this.haversineDistance(
        params.destinationLat,
        params.destinationLng,
        trip.destinationLat,
        trip.destinationLng,
      );
      const matchScore = Math.max(
        0,
        100 - (originDistance + destDistance) * 2,
      );

      return {
        ...trip,
        bookedSeats,
        remainingSeats: trip.availableSeats - bookedSeats,
        matchScore: Math.round(matchScore),
      };
    });

    if (sortBy === 'bestMatch') {
      results.sort((a, b) => b.matchScore - a.matchScore);
    }

    return {
      data: results,
      nextCursor,
      hasMore,
    };
  }

  /**
   * Sprint 5 — Task 5.4: Kích hoạt chốt lịch cam kết (Freeze) cho chuyến xe
   * Chỉ chủ chuyến (DRIVER) hoặc ADMIN mới có quyền thực hiện.
   */
  async freezeTrip(
    tripId: number,
    caller?: { driverId?: number; role?: string },
  ) {
    if (!this.schedulerService) {
      throw new BadRequestException('SchedulerService chưa được khởi tạo');
    }
    const result = await this.schedulerService.freezeTripNow(tripId, caller);
    if (result?.isFrozen && this.trackingGateway) {
      this.trackingGateway.broadcastTripFrozen(tripId, result.frozenAt);
    }
    return result;
  }

  // ─── Private helpers ───────────────────────────────────────────────────

  private async findOneWithOwnership(tripId: number, driverId: number) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: { bookings: true },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    if (trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }

    return trip;
  }

  /**
   * Tính toán thông tin chặng kế tiếp (`nextLeg`) từ vị trí hiện tại tới điểm dừng kế tiếp S_next.
   * Nếu khoảng cách <= 50m (Stop Clustering / 0m leg), bỏ qua gọi Route API ngoài.
   */
  private async buildNextLegFromOriginOrGps(
    fromLat: number,
    fromLng: number,
    stops: Array<{
      id: number;
      stopOrder: number;
      stopType: StopType | string;
      address: string | null;
      latitude: number;
      longitude: number;
      status: StopStatus | string;
    }>,
  ): Promise<NextLegDescriptor | null> {
    const pendingStops = (stops || [])
      .filter(
        (s) =>
          s.stopType !== StopType.ORIGIN &&
          s.status !== StopStatus.COMPLETED &&
          s.status !== StopStatus.SKIPPED,
      )
      .sort((a, b) => a.stopOrder - b.stopOrder);

    if (pendingStops.length === 0) {
      return null;
    }

    const targetStop = pendingStops[0];
    const directDistM = Math.round(
      this.haversineDistance(
        fromLat,
        fromLng,
        targetStop.latitude,
        targetStop.longitude,
      ) * 1000,
    );

    const clusteredStops = pendingStops.filter(
      (s) =>
        this.haversineDistance(
          targetStop.latitude,
          targetStop.longitude,
          s.latitude,
          s.longitude,
        ) *
          1000 <=
        50,
    );

    const isZeroOrNearDistance = directDistM < 50;
    let distanceM = directDistM;
    let durationSec = Math.max(30, Math.round(directDistM / 8));
    let polyline = this.encodePolyline([
      { lat: fromLat, lng: fromLng },
      { lat: targetStop.latitude, lng: targetStop.longitude },
    ]);

    if (!isZeroOrNearDistance && this.routeProvider) {
      try {
        const routeRes = await this.routeProvider.route(
          [
            { lat: fromLat, lng: fromLng },
            { lat: targetStop.latitude, lng: targetStop.longitude },
          ],
          'car',
        );
        const rawDist =
          routeRes?.distanceM ?? (routeRes as any)?.distanceMeters;
        const rawDur =
          routeRes?.durationSec ?? (routeRes as any)?.durationSeconds;
        const rawPoly =
          routeRes?.polyline ?? (routeRes as any)?.encodedPolyline;

        if (rawDist) {
          distanceM = Math.round(rawDist);
        }
        if (rawDur) {
          durationSec = Math.round(rawDur);
        }
        if (rawPoly) {
          polyline = rawPoly;
        }
      } catch {
        // Fallback sang polyline thẳng và cự ly Haversine đã tính ở trên
      }
    } else if (isZeroOrNearDistance) {
      durationSec = 0;
    }

    return {
      targetStopId: targetStop.id,
      stopOrder: targetStop.stopOrder,
      stopType: String(targetStop.stopType),
      address: targetStop.address || 'Điểm dừng kế tiếp',
      lat: targetStop.latitude,
      lng: targetStop.longitude,
      polyline,
      distanceM,
      durationSec,
      isZeroOrNearDistance,
      clusteredStopIds: clusteredStops.map((s) => s.id),
    };
  }

  /**
   * Encode danh sách toạ độ thành Google Encoded Polyline chuẩn
   */
  private encodePolyline(points: Array<{ lat: number; lng: number }>): string {
    let prevLat = 0;
    let prevLng = 0;
    let result = '';

    const encodeValue = (val: number) => {
      let v = val < 0 ? ~(val << 1) : val << 1;
      let out = '';
      while (v >= 0x20) {
        out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
        v >>= 5;
      }
      out += String.fromCharCode(v + 63);
      return out;
    };

    for (const p of points) {
      const lat = Math.round(p.lat * 1e5);
      const lng = Math.round(p.lng * 1e5);
      result += encodeValue(lat - prevLat);
      result += encodeValue(lng - prevLng);
      prevLat = lat;
      prevLng = lng;
    }

    return result;
  }

  /**
   * Haversine formula — distance in km between two lat/lng points
   */
  private haversineDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 6371;
    const dLat = this.deg2rad(lat2 - lat1);
    const dLon = this.deg2rad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.deg2rad(lat1)) *
        Math.cos(this.deg2rad(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private deg2rad(deg: number): number {
    return deg * (Math.PI / 180);
  }
}
