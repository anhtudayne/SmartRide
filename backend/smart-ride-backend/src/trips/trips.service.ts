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
import { SystemConfigService } from '../core-algorithm/system-config/system-config.service.js';
import { CreateTripDto } from './dto/create-trip.dto.js';
import { UpdateTripDto } from './dto/update-trip.dto.js';
import { CancelTripDto } from './dto/cancel-trip.dto.js';
import { StartTripDto } from './dto/start-trip.dto.js';
import { UpdateStopStatusDto } from './dto/update-stop-status.dto.js';
import { ReportDelayDto } from './dto/report-delay.dto.js';
import { ReportSosDto } from './dto/report-sos.dto.js';
import {
  TripStatus,
  BookingStatus,
  StopStatus,
  StopType,
  NotificationType,
  PaymentStatus,
  TransactionType,
  Role,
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
  private readonly latestDelayByTrip = new Map<
    number,
    { delayMinutes: number; reason: string; reportedAt: string }
  >();

  private static readonly DEFAULT_PLATFORM_FEE_RATE = 0.1;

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
    @Optional()
    private systemConfigService?: SystemConfigService,
  ) {}

  /**
   * Chỉ cho phép công cụ Test Simulator (`bypassChecks`, `resetTestTrip`) ở môi trường dev/test
   * hoặc khi bật tường minh `ENABLE_SIMULATOR_TOOLS=true`.
   */
  private isSimulatorToolsEnabled(): boolean {
    if (process.env.ENABLE_SIMULATOR_TOOLS === 'true') {
      return true;
    }
    return process.env.NODE_ENV !== 'production';
  }

  /**
   * Đọc tỷ lệ phí nền tảng từ SystemConfig (mặc định 10% = 0.10, kẹp an toàn [0, 0.5])
   */
  private async getPlatformFeeRate(): Promise<number> {
    if (!this.systemConfigService) {
      return TripsService.DEFAULT_PLATFORM_FEE_RATE;
    }
    try {
      const configured = await this.systemConfigService.getNumber(
        'PLATFORM_FEE_RATE',
      );
      if (
        typeof configured === 'number' &&
        Number.isFinite(configured) &&
        configured >= 0 &&
        configured <= 0.5
      ) {
        return configured;
      }
    } catch {
      // Fallback sang mặc định 10%
    }
    return TripsService.DEFAULT_PLATFORM_FEE_RATE;
  }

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
   * UC-DRI-05: Cập nhật chuyến — chỉ chủ chuyến, chưa bắt đầu và chưa chốt lịch (Freeze T-24h)
   * - Nếu chưa có hành khách đặt: cho phép sửa giá, số ghế, giờ khởi hành, bán kính đón, ghi chú.
   * - Nếu đã có hành khách đặt: KHÓA sửa giá vé, chỉ cho phép giữ nguyên hoặc tăng ghế,
   *   chỉ cho dời giờ khởi hành trong phạm vi ±15 phút, và gửi thông báo cho tất cả hành khách đã đặt.
   */
  async update(tripId: number, driverId: number, dto: UpdateTripDto) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: { vehicle: true, bookings: true },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    if (trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }

    if (
      trip.status === TripStatus.IN_PROGRESS ||
      trip.status === TripStatus.COMPLETED ||
      trip.status === TripStatus.CANCELLED ||
      trip.status === TripStatus.EXPIRED
    ) {
      throw new BadRequestException(
        'Không thể cập nhật chuyến đã bắt đầu, hoàn thành, hoặc đã huỷ',
      );
    }

    if (trip.isFrozen) {
      throw new BadRequestException({
        code: 'TRIP_FROZEN',
        message:
          'Chuyến xe đã chốt lịch trình (Freeze T-24h), không thể chỉnh sửa thông tin chuyến',
      });
    }

    const activeBookings = (trip.bookings || []).filter(
      (b) =>
        b.status === BookingStatus.PENDING ||
        b.status === BookingStatus.CONFIRMED ||
        b.status === BookingStatus.PICKED_UP ||
        b.status === BookingStatus.IN_TRANSIT,
    );
    const hasActiveBookings = activeBookings.length > 0;
    const bookedSeats = activeBookings.reduce(
      (sum, b) => sum + Number(b.passengerCount || 1),
      0,
    );

    // 1. Khóa sửa giá khi đã có người đặt
    if (
      hasActiveBookings &&
      dto.pricePerSeat !== undefined &&
      Number(dto.pricePerSeat) !== Number(trip.pricePerSeat)
    ) {
      throw new BadRequestException({
        code: 'PRICE_LOCKED_WITH_BOOKINGS',
        message:
          'Không thể thay đổi giá vé khi chuyến đã có hành khách đặt chỗ',
      });
    }

    // 2. Kiểm tra điều chỉnh số ghế
    let nextSeatsOffered: number | undefined;
    let nextTripStatus: TripStatus | undefined;
    if (dto.availableSeats !== undefined) {
      if (hasActiveBookings && dto.availableSeats < trip.availableSeats) {
        throw new BadRequestException({
          code: 'SEATS_DECREASE_LOCKED_WITH_BOOKINGS',
          message:
            'Khi đã có hành khách đặt chỗ, chỉ được tăng số ghế trống, không thể giảm',
        });
      }

      nextSeatsOffered = hasActiveBookings
        ? bookedSeats + dto.availableSeats
        : dto.availableSeats;

      const vehicleCapacity = trip.vehicle?.seatCapacity;
      if (vehicleCapacity && vehicleCapacity > 0) {
        const maxAllowedSeats = Math.max(vehicleCapacity, trip.seatsOffered || 0);
        if (nextSeatsOffered > maxAllowedSeats) {
          throw new BadRequestException({
            code: 'SEATS_EXCEED_VEHICLE_CAPACITY',
            message: `Tổng số ghế mở bán (${nextSeatsOffered}) vượt quá sức chứa phương tiện (${maxAllowedSeats} ghế)`,
          });
        }
      }

      if (hasActiveBookings && dto.availableSeats > 0 && trip.status === TripStatus.FULL) {
        nextTripStatus = TripStatus.PARTIALLY_BOOKED;
      }
    }

    // 3. Kiểm tra điều chỉnh thời gian khởi hành
    let nextDepartureTime: Date | undefined;
    let nextEstimatedArrival: Date | undefined = dto.estimatedArrival
      ? new Date(dto.estimatedArrival)
      : undefined;
    let nextTargetArrivalTime: Date | undefined;

    if (dto.departureTime !== undefined) {
      nextDepartureTime = new Date(dto.departureTime);
      if (
        Number.isNaN(nextDepartureTime.getTime()) ||
        nextDepartureTime.getTime() <= Date.now()
      ) {
        throw new BadRequestException('Thời gian khởi hành phải ở tương lai');
      }

      if (trip.departureTime) {
        const oldDepMs = new Date(trip.departureTime).getTime();
        const deltaMs = nextDepartureTime.getTime() - oldDepMs;

        if (hasActiveBookings && Math.abs(deltaMs) > 15 * 60 * 1000) {
          throw new BadRequestException({
            code: 'DEPARTURE_SHIFT_EXCEEDED',
            message:
              'Khi đã có hành khách đặt chỗ, chỉ được điều chỉnh giờ khởi hành trong phạm vi ±15 phút',
          });
        }

        // Dịch chuyển đồng bộ estimatedArrival / targetArrivalTime nếu không truyền riêng
        if (!dto.estimatedArrival && deltaMs !== 0) {
          if (trip.estimatedArrival) {
            nextEstimatedArrival = new Date(
              new Date(trip.estimatedArrival).getTime() + deltaMs,
            );
          }
          if (trip.targetArrivalTime) {
            nextTargetArrivalTime = new Date(
              new Date(trip.targetArrivalTime).getTime() + deltaMs,
            );
          }
        }
      }
    }

    const updatedTrip = await this.prisma.trip.update({
      where: { id: tripId },
      data: {
        departureTime: nextDepartureTime,
        estimatedArrival: nextEstimatedArrival,
        targetArrivalTime: nextTargetArrivalTime,
        availableSeats: dto.availableSeats,
        seatsOffered: nextSeatsOffered,
        pricePerSeat: hasActiveBookings ? undefined : dto.pricePerSeat,
        pickupRangeKm: dto.pickupRangeKm,
        driverNote: dto.driverNote,
        status: nextTripStatus,
      },
      include: { vehicle: true, bookings: true },
    });

    // 4. Thông báo đến các hành khách đã đặt chỗ khi chuyến được cập nhật
    if (hasActiveBookings) {
      const changedLabels: string[] = [];
      if (
        nextDepartureTime &&
        trip.departureTime &&
        nextDepartureTime.getTime() !== new Date(trip.departureTime).getTime()
      ) {
        changedLabels.push('giờ khởi hành');
      }
      if (
        dto.availableSeats !== undefined &&
        dto.availableSeats !== trip.availableSeats
      ) {
        changedLabels.push('số ghế trống');
      }
      if (dto.driverNote !== undefined && dto.driverNote !== trip.driverNote) {
        changedLabels.push('ghi chú tài xế');
      }

      if (changedLabels.length > 0) {
        const uniquePassengerIds = Array.from(
          new Set(
            activeBookings
              .map((b) => b.passengerId)
              .filter((id): id is number => typeof id === 'number'),
          ),
        );
        const title = `Cập nhật thông tin chuyến #SR-${String(tripId).padStart(4, '0')}`;
        const body = `Tài xế vừa cập nhật ${changedLabels.join(', ')} cho chuyến đi của bạn. Vui lòng kiểm tra lại chi tiết chuyến.`;

        for (const passengerId of uniquePassengerIds) {
          if (this.notificationsService) {
            await this.notificationsService
              .create(passengerId, NotificationType.SYSTEM, title, body, tripId)
              .catch((err) =>
                this.logger.warn(
                  `[UpdateTrip] Không thể gửi thông báo tới hành khách #${passengerId}: ${err?.message}`,
                ),
              );
          } else if (this.prisma.notification?.create) {
            await this.prisma.notification
              .create({
                data: {
                  userId: passengerId,
                  notificationType: NotificationType.SYSTEM,
                  title,
                  body,
                  referenceId: tripId,
                },
              })
              .catch(() => undefined);
          }
        }
      }
    }

    return updatedTrip;
  }

  /**
   * UC-DRI-06: Tài xế hủy chuyến xe đã đăng
   * - Chỉ cho phép hủy khi chuyến CHƯA có bất kỳ hành khách đặt chỗ nào đang hoạt động (PENDING/CONFIRMED/PICKED_UP/IN_TRANSIT)
   * - Bắt buộc kèm lý do hủy chuyến (`reason`)
   * - Chặn hủy nếu chuyến đã có khách, đang di chuyển, đã hoàn thành hoặc đã hủy trước đó
   * - Cập nhật Trip.status = CANCELLED, đánh dấu các RouteStop sang SKIPPED, cập nhật thống kê hủy & completionRate
   */
  async cancelTrip(tripId: number, driverId: number, dto?: CancelTripDto) {
    const cancelReason = (dto?.reason ?? dto?.cancellationReason ?? '').trim();
    if (!cancelReason) {
      throw new BadRequestException({
        code: 'CANCEL_REASON_REQUIRED',
        message: 'Vui lòng nhập lý do hủy chuyến',
      });
    }

    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        bookings: true,
        routeStops: true,
        driver: {
          include: { statistics: true },
        },
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }

    if (trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }

    if (trip.status === TripStatus.CANCELLED) {
      throw new BadRequestException({
        code: 'TRIP_ALREADY_CANCELLED',
        message: 'Chuyến đi đã được hủy trước đó',
      });
    }

    if (
      trip.status === TripStatus.IN_PROGRESS ||
      trip.status === TripStatus.COMPLETED
    ) {
      throw new BadRequestException({
        code: 'TRIP_CANNOT_CANCEL_STATUS',
        message: 'Không thể hủy chuyến đang di chuyển hoặc đã hoàn thành',
      });
    }

    const activeBookings = (trip.bookings || []).filter(
      (b) =>
        b.status === BookingStatus.PENDING ||
        b.status === BookingStatus.CONFIRMED ||
        b.status === BookingStatus.PICKED_UP ||
        b.status === BookingStatus.IN_TRANSIT,
    );

    if (activeBookings.length > 0) {
      throw new BadRequestException({
        code: 'TRIP_HAS_ACTIVE_BOOKINGS',
        message:
          'Không thể hủy chuyến đã có hành khách đặt chỗ nhằm đảm bảo cam kết dịch vụ. Vui lòng liên hệ bộ phận hỗ trợ nếu gặp sự cố bất khả kháng.',
        activeBookingsCount: activeBookings.length,
      });
    }

    const now = new Date();
    const trimmedPrevNote = (trip.driverNote || '').trim();
    const updatedDriverNote = trimmedPrevNote
      ? `${trimmedPrevNote}\n[Lý do hủy chuyến]: ${cancelReason}`
      : `[Lý do hủy chuyến]: ${cancelReason}`;

    const executeCancel = async (tx: any) => {
      const updatedTrip = await tx.trip.update({
        where: { id: tripId },
        data: {
          status: TripStatus.CANCELLED,
          availableSeats: 0,
          driverNote: updatedDriverNote,
        },
      });

      if (tx.routeStop?.updateMany) {
        await tx.routeStop.updateMany({
          where: {
            tripId,
            status: { notIn: [StopStatus.COMPLETED, StopStatus.SKIPPED] },
          },
          data: { status: StopStatus.SKIPPED },
        });
      }

      const driverStats =
        trip.driver?.statistics ??
        (tx.driverStatistics?.findUnique
          ? await tx.driverStatistics.findUnique({ where: { driverId } })
          : null);

      if (driverStats && tx.driverStatistics?.update) {
        const completedTrips = Number(driverStats.totalTrips ?? 0);
        const nextCancelled = Number(driverStats.cancellationCount ?? 0) + 1;
        const nextCompletionRate = Number(
          (completedTrips / Math.max(1, completedTrips + nextCancelled)).toFixed(4),
        );

        await tx.driverStatistics.update({
          where: { driverId },
          data: {
            cancellationCount: { increment: 1 },
            completionRate: nextCompletionRate,
          },
        });
      }

      return updatedTrip;
    };

    const updatedTrip =
      typeof this.prisma.$transaction === 'function'
        ? await this.prisma.$transaction((tx) => executeCancel(tx))
        : await executeCancel(this.prisma);

    try {
      this.trackingGateway?.broadcastTripStatus?.(tripId, TripStatus.CANCELLED);
    } catch {
      // Bỏ qua lỗi broadcast khi socket chưa khởi tạo
    }

    return {
      tripId: trip.id,
      status: TripStatus.CANCELLED,
      reason: cancelReason,
      cancelledAt: now.toISOString(),
      message: 'Đã hủy chuyến đi thành công',
      trip: updatedTrip,
    };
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
        bookings: {
          include: { payment: true },
        },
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
      const latestLoc = this.trackingService
        ? await this.trackingService.getLatestLocation(tripId).catch(() => null)
        : null;
      const completedStops = (trip.routeStops || []).filter(
        (s) => s.status === StopStatus.COMPLETED,
      );
      const lastDoneStop =
        completedStops.length > 0
          ? completedStops[completedStops.length - 1]
          : null;
      const anchorLat =
        latestLoc?.lat ?? lastDoneStop?.latitude ?? trip.originLat;
      const anchorLng =
        latestLoc?.lng ?? lastDoneStop?.longitude ?? trip.originLng;

      const nextLeg = await this.buildNextLegFromOriginOrGps(
        anchorLat,
        anchorLng,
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

    // ── Kiểm tra khung giờ xuất phát [T0 - 20m, T0 + 30m] (cho phép trễ hợp lý 30 phút) ──
    // `bypassChecks` CHỈ có hiệu lực khi không chạy production (hoặc bật cờ Simulator tường minh)
    const isBypass = Boolean(dto?.bypassChecks) && this.isSimulatorToolsEnabled();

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
      const passedTargetArrival =
        trip.targetArrivalTime &&
        now.getTime() > new Date(trip.targetArrivalTime).getTime();
      if (diffMinutes < -30 || passedTargetArrival) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'START_TRIP_EXPIRED',
          message: 'Đã quá khung giờ cho phép khởi hành chuyến đi (trễ quá 30 phút)',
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

    // Nếu đang bypass kiểm thử và GPS thiết bị nằm quá xa điểm xuất bến (> 50km, vd. iOS Simulator ở tỉnh khác/Mỹ),
    // neo điểm bắt đầu về đúng bến xuất phát của chuyến để VietMap vẽ tuyến đường phố thật thay vì đường thẳng xuyên tỉnh.
    let startLat = driverLat ?? trip.originLat;
    let startLng = driverLng ?? trip.originLng;
    if (isBypass && driverLat != null && driverLng != null) {
      const distFromOriginM =
        this.haversineDistance(
          driverLat,
          driverLng,
          trip.originLat,
          trip.originLng,
        ) * 1000;
      if (!Number.isFinite(distFromOriginM) || distFromOriginM > 50000) {
        startLat = trip.originLat;
        startLng = trip.originLng;
      }
    }

    // ── Artifact 3 Sync: Thu hồi & gỡ trạm của các vé PENDING chưa thanh toán trước khi xuất phát ──
    const unpaidPendingBookings = (trip.bookings || []).filter(
      (b: any) =>
        b.status === BookingStatus.PENDING &&
        b.payment?.status !== PaymentStatus.COMPLETED,
    );

    if (unpaidPendingBookings.length > 0) {
      const unpaidIds = unpaidPendingBookings.map((b: any) => b.id);
      const reclaimedSeats = unpaidPendingBookings.reduce(
        (sum: number, b: any) => sum + Number(b.passengerCount || 1),
        0,
      );

      if (this.prisma.routeStop?.deleteMany) {
        await this.prisma.routeStop.deleteMany({
          where: {
            tripId,
            bookingId: { in: unpaidIds },
          },
        });
      }

      if (this.prisma.booking?.updateMany) {
        await this.prisma.booking.updateMany({
          where: {
            id: { in: unpaidIds },
            status: BookingStatus.PENDING,
          },
          data: {
            status: BookingStatus.CANCELLED,
            cancelledAt: now,
            cancellationReason:
              'Tự động huỷ giữ chỗ do chưa hoàn tất thanh toán khi chuyến xe xuất phát',
          },
        });
      }

      if (reclaimedSeats > 0 && this.prisma.trip?.update) {
        const nextAvail = Math.min(
          trip.seatsOffered || (trip.availableSeats ?? 0) + reclaimedSeats,
          (trip.availableSeats ?? 0) + reclaimedSeats,
        );
        await this.prisma.trip.update({
          where: { id: tripId },
          data: { availableSeats: nextAvail },
        });
      }
    }

    // Nếu chuyến chưa Freeze trước khi xuất phát, chốt promisedPickupTime (±10p) cho khách CONFIRMED
    if (!trip.isFrozen && this.prisma.booking?.update) {
      const unFrozenConfirmed = (trip.bookings || []).filter(
        (b: any) =>
          b.status === BookingStatus.CONFIRMED && !b.promisedPickupTime,
      );
      for (const b of unFrozenConfirmed) {
        const anchor = b.estimatedPickupTime
          ? new Date(b.estimatedPickupTime)
          : new Date(trip.departureTime || now);
        try {
          await this.prisma.booking.update({
            where: { id: b.id },
            data: {
              promisedPickupTime: anchor,
              pickupWindowStart: new Date(anchor.getTime() - 10 * 60 * 1000),
              pickupWindowEnd: new Date(anchor.getTime() + 10 * 60 * 1000),
            },
          });
        } catch {
          // ignore mock booking update errors
        }
      }
    }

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

    // Khởi tạo trạng thái tracking trên Redis & In-Memory + Pre-init mốc khoảng cách chuẩn cho từng hành khách
    if (this.trackingService) {
      await this.trackingService.markTripStarted(tripId, startLat, startLng);
    }
    if (typeof this.realtimeEtaService?.initTripBaselines === 'function') {
      this.realtimeEtaService.initTripBaselines({
        tripId,
        originLat: trip.originLat,
        originLng: trip.originLng,
        routeStops: updatedTrip.routeStops || [],
      });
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
    const platformFeeRate = await this.getPlatformFeeRate();

    // Chuyển các booking hợp lệ (CONFIRMED / PICKED_UP / IN_TRANSIT / DROPPED_OFF) sang COMPLETED.
    // TUYỆT ĐỐI GIỮ NGUYÊN trạng thái của các booking NO_SHOW hoặc CANCELLED!
    const completableBookings = bookings.filter(
      (b) =>
        b.status === BookingStatus.CONFIRMED ||
        b.status === BookingStatus.PICKED_UP ||
        b.status === BookingStatus.IN_TRANSIT ||
        b.status === BookingStatus.DROPPED_OFF,
    );

    const executeSettlement = async (tx: any) => {
      // 1. Đánh dấu điểm ORIGIN & DESTINATION là COMPLETED
      await tx.routeStop.updateMany({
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

      // 2. Chuyển các booking đã phục vụ sang COMPLETED (giữ nguyên NO_SHOW / CANCELLED)
      if (completableBookings.length > 0) {
        await tx.booking.updateMany({
          where: {
            id: { in: completableBookings.map((b) => b.id) },
            status: {
              notIn: [BookingStatus.NO_SHOW, BookingStatus.CANCELLED],
            },
          },
          data: { status: BookingStatus.COMPLETED },
        });
      }

      // 3. Chuyển Trip sang COMPLETED và tải đầy đủ payment + refundRequest
      const updatedTrip = await tx.trip.update({
        where: { id: tripId },
        data: {
          status: TripStatus.COMPLETED,
          completedAt: now,
        },
        include: {
          bookings: {
            include: {
              payment: true,
              refundRequest: true,
              passenger: true,
            },
          },
          routeStops: { orderBy: { stopOrder: 'asc' } },
          driver: {
            include: { user: true, wallet: true, statistics: true },
          },
        },
      });

      const allBookings: any[] = updatedTrip.bookings || [];
      const finalCompletedBookings = allBookings.filter(
        (b) => b.status === BookingStatus.COMPLETED,
      );
      const noShowBookings = allBookings.filter(
        (b) => b.status === BookingStatus.NO_SHOW,
      );
      const nonRefundableCancelledBookings = allBookings.filter(
        (b) =>
          b.status === BookingStatus.CANCELLED &&
          b.payment?.status === PaymentStatus.COMPLETED &&
          !b.refundRequest,
      );

      // ── Chính sách đã chốt (Artifact 4): Driver nhận 100% doanh thu mọi vé đã thanh toán không hoàn tiền
      //    (COMPLETED + NO_SHOW + CANCELLED sau Freeze không có refundRequest), TRỪ đi phí nền tảng (10%) ──
      const payableBookings = allBookings.filter((b) => {
        if (b.payment?.status !== PaymentStatus.COMPLETED) return false;
        if (
          b.status === BookingStatus.COMPLETED ||
          b.status === BookingStatus.NO_SHOW
        ) {
          return true;
        }
        if (b.status === BookingStatus.CANCELLED && !b.refundRequest) {
          return true;
        }
        return false;
      });

      // Fallback tương thích cho dữ liệu cũ/mock không đính kèm object payment nhưng vé đã COMPLETED/NO_SHOW
      const grossFromPaid = payableBookings.reduce(
        (sum, b) => sum + Number(b.payment?.amount ?? b.totalPrice ?? 0),
        0,
      );
      const hasAnyPaymentRecord = allBookings.some((b) => b.payment != null);
      const grossEarnings = hasAnyPaymentRecord
        ? grossFromPaid
        : [...finalCompletedBookings, ...noShowBookings].reduce(
            (sum, b) => sum + Number(b.totalPrice || 0),
            0,
          );

      const platformFee = Math.round(grossEarnings * platformFeeRate);
      const netEarnings = Math.max(0, grossEarnings - platformFee);
      const payableCount = hasAnyPaymentRecord
        ? payableBookings.length
        : finalCompletedBookings.length + noShowBookings.length;

      // 4. Cập nhật thống kê chuyến & số khách
      const driverStats =
        updatedTrip.driver?.statistics ??
        (tx.driver?.findUnique
          ? (
              await tx.driver.findUnique({
                where: { id: driverId },
                include: { statistics: true },
              })
            )?.statistics
          : null);

      if (driverStats && tx.driverStatistics?.update) {
        const nextTotalTrips = Number(driverStats.totalTrips ?? 0) + 1;
        const cancellations = Number(driverStats.cancellationCount ?? 0);
        const nextCompletionRate = Number(
          (nextTotalTrips / Math.max(1, nextTotalTrips + cancellations)).toFixed(4),
        );

        await tx.driverStatistics.update({
          where: { driverId },
          data: {
            totalTrips: { increment: 1 },
            totalPassengers: { increment: finalCompletedBookings.length },
            completionRate: nextCompletionRate,
          },
        });
      }

      // 5. Quyết toán giải ngân vào ví tài xế (2 bút toán minh bạch: +grossEarnings & -platformFee)
      let didCreditWallet = false;
      if (tx.driverWallet && tx.walletTransaction && netEarnings > 0) {
        let driverWallet = updatedTrip.driver?.wallet;
        if (!driverWallet && tx.driverWallet.findUnique) {
          driverWallet = await tx.driverWallet.findUnique({
            where: { driverId },
          });
        }
        if (!driverWallet && tx.driverWallet.create) {
          driverWallet = await tx.driverWallet.create({
            data: {
              driverId,
              balance: 0,
              minimumBalance: 50000,
            },
          });
        }

        if (driverWallet) {
          const payoutRef = `TRIP_PAYOUT_${tripId}`;
          const feeRef = `TRIP_FEE_${tripId}`;
          const existingPayout = await tx.walletTransaction.findFirst({
            where: {
              walletId: driverWallet.id,
              transactionRef: payoutRef,
            },
          });

          if (!existingPayout) {
            const prevBalance = Number(driverWallet.balance || 0);
            const balanceAfterGross = prevBalance + grossEarnings;
            const balanceAfterNet = prevBalance + netEarnings;

            await tx.driverWallet.update({
              where: { id: driverWallet.id },
              data: {
                balance: { increment: netEarnings },
              },
            });

            const feePercentLabel = Math.round(platformFeeRate * 100);
            const breakdownParts: string[] = [];
            if (finalCompletedBookings.length > 0) {
              breakdownParts.push(`${finalCompletedBookings.length} khách hoàn thành`);
            }
            if (noShowBookings.length > 0) {
              breakdownParts.push(`${noShowBookings.length} vé vắng mặt`);
            }
            if (nonRefundableCancelledBookings.length > 0) {
              breakdownParts.push(`${nonRefundableCancelledBookings.length} vé huỷ sau chốt lịch`);
            }
            const breakdownSuffix =
              breakdownParts.length > 0
                ? breakdownParts.join(', ')
                : `${payableCount} vé hợp lệ`;

            await tx.walletTransaction.create({
              data: {
                walletId: driverWallet.id,
                type: TransactionType.TRIP_PAYOUT,
                amount: grossEarnings,
                balanceAfter: balanceAfterGross,
                description: `Doanh thu vé chuyến đi #${tripId} (${breakdownSuffix})`,
                transactionRef: payoutRef,
                referenceId: tripId,
              },
            });

            if (platformFee > 0) {
              await tx.walletTransaction.create({
                data: {
                  walletId: driverWallet.id,
                  type: TransactionType.PLATFORM_FEE,
                  amount: -platformFee,
                  balanceAfter: balanceAfterNet,
                  description: `Phí nền tảng (${feePercentLabel}%) chuyến đi #${tripId}`,
                  transactionRef: feeRef,
                  referenceId: tripId,
                },
              });
            }

            if (driverStats && tx.driverStatistics?.update) {
              await tx.driverStatistics.update({
                where: { driverId },
                data: {
                  totalEarnings: { increment: netEarnings },
                },
              });
            }

            didCreditWallet = true;
          }
        }
      }

      return {
        updatedTrip,
        finalCompletedBookings,
        noShowBookings,
        grossEarnings,
        platformFee,
        netEarnings,
        didCreditWallet,
      };
    };

    const settlement =
      typeof this.prisma.$transaction === 'function'
        ? await this.prisma.$transaction((tx) => executeSettlement(tx))
        : await executeSettlement(this.prisma);

    const {
      updatedTrip,
      finalCompletedBookings,
      noShowBookings,
      grossEarnings,
      platformFee,
      netEarnings,
      didCreditWallet,
    } = settlement;

    // Gửi thông báo In-app minh bạch cho Tài xế sau khi transaction thành công
    if (
      didCreditWallet &&
      this.notificationsService &&
      updatedTrip.driver?.userId
    ) {
      const feePct = Math.round(platformFeeRate * 100);
      try {
        await this.notificationsService.create(
          updatedTrip.driver.userId,
          NotificationType.BOOKING_CONFIRMED,
          'Cộng doanh thu chuyến đi vào ví!',
          `Chuyến đi #${tripId} hoàn tất! Tổng vé ${grossEarnings.toLocaleString('vi-VN')}đ − Phí nền tảng ${feePct}% (${platformFee.toLocaleString('vi-VN')}đ) → Thực nhận +${netEarnings.toLocaleString('vi-VN')}đ vào ví.`,
          tripId,
        );
      } catch (err: any) {
        this.logger.warn(
          `Lỗi tạo thông báo cộng tiền ví cho tài xế: ${err?.message}`,
        );
      }
    }

    // Flush toàn bộ lịch sử vị trí GPS còn trong buffer & xoá cache Redis / RAM của chuyến
    this.latestDelayByTrip.delete(tripId);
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
      grossEarnings,
      platformFeeRate,
      platformFee,
      netEarnings,
      totalEarnings: netEarnings,
      bookings: updatedTrip.bookings,
    };
  }

  /**
   * Reset / Rollback chuyến đi về trạng thái ban đầu để kiểm thử Simulator
   * CHỈ hoạt động ở môi trường dev/test (hoặc ENABLE_SIMULATOR_TOOLS=true),
   * và TUYỆT ĐỐI KHÔNG hồi sinh các vé đã CANCELLED hay vé PENDING chưa thanh toán!
   */
  async resetTestTrip(tripId: number, driverId: number) {
    if (!this.isSimulatorToolsEnabled()) {
      throw new ForbiddenException(
        'Tính năng đặt lại chuyến test chỉ khả dụng ở môi trường kiểm thử/mô phỏng',
      );
    }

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

    // 2. Chỉ reset các vé đang tham gia chuyến về CONFIRMED — KHÔNG hồi sinh vé CANCELLED / PENDING!
    await this.prisma.booking.updateMany({
      where: {
        tripId,
        status: {
          in: [
            BookingStatus.PICKED_UP,
            BookingStatus.IN_TRANSIT,
            BookingStatus.DROPPED_OFF,
            BookingStatus.NO_SHOW,
            BookingStatus.COMPLETED,
          ],
        },
      },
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

    // 4. Reset Tracking Cache, ETA RAM state & Delay state
    this.latestDelayByTrip.delete(tripId);
    if (this.realtimeEtaService) {
      this.realtimeEtaService.clearTripState(tripId);
      if (typeof this.realtimeEtaService.initTripBaselines === 'function') {
        this.realtimeEtaService.initTripBaselines({
          tripId,
          originLat: trip.originLat,
          originLng: trip.originLng,
          routeStops: updatedTrip.routeStops || [],
        });
      }
    }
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
   * Artifact 4 & 5: Tài xế gửi cảnh báo trễ giờ thật tới toàn bộ hành khách trên chuyến
   */
  async reportTripDelay(
    tripId: number,
    driverId: number,
    dto: ReportDelayDto,
  ) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        bookings: {
          where: {
            status: {
              in: [
                BookingStatus.CONFIRMED,
                BookingStatus.PICKED_UP,
                BookingStatus.IN_TRANSIT,
              ],
            },
          },
        },
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }
    if (trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }
    if (
      trip.status === TripStatus.COMPLETED ||
      trip.status === TripStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Không thể gửi báo trễ cho chuyến đi đã kết thúc hoặc đã huỷ',
      );
    }

    const delayMinutes = Math.max(5, Math.min(180, Number(dto.delayMinutes || 15)));
    const reason =
      dto.reason?.trim() || 'Tình hình giao thông di chuyển chậm hơn dự kiến';
    const reportedAt = new Date().toISOString();

    this.latestDelayByTrip.set(tripId, {
      delayMinutes,
      reason,
      reportedAt,
    });

    // Gửi In-App Notification thật tới tất cả hành khách đang tham gia chuyến
    let notifiedCount = 0;
    if (this.notificationsService) {
      for (const booking of trip.bookings || []) {
        try {
          await this.notificationsService.create(
            booking.passengerId,
            NotificationType.SYSTEM,
            `Thông báo trễ giờ (+${delayMinutes} phút)`,
            `Tài xế chuyến #SR-${String(tripId).padStart(4, '0')} thông báo dự kiến trễ khoảng ${delayMinutes} phút (${reason}). Xin lỗi quý khách vì sự bất tiện này.`,
            tripId,
          );
          notifiedCount++;
        } catch (err: any) {
          this.logger.warn(
            `Failed to send delay notification to passenger ${booking.passengerId}: ${err?.message}`,
          );
        }
      }
    }

    // Broadcast Socket.IO `trip:delayed` tới phòng chuyến
    if (typeof this.trackingGateway?.broadcastTripDelay === 'function') {
      this.trackingGateway.broadcastTripDelay(tripId, {
        delayMinutes,
        reason,
        reportedAt,
      });
    }

    return {
      ok: true,
      tripId,
      delayMinutes,
      reason,
      reportedAt,
      notifiedPassengersCount: notifiedCount,
    };
  }

  /**
   * Artifact 4: Tài xế gửi tín hiệu khẩn cấp SOS kèm toạ độ GPS về trung tâm điều hành
   */
  async reportTripSos(tripId: number, driverId: number, dto: ReportSosDto) {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        driver: {
          include: {
            user: {
              select: {
                id: true,
                fullname: true,
                account: { select: { phone: true } },
              },
            },
          },
        },
        vehicle: {
          select: { brand: true, model: true, licensePlate: true },
        },
      },
    });

    if (!trip) {
      throw new NotFoundException('Chuyến đi không tồn tại');
    }
    if (trip.driverId !== driverId) {
      throw new ForbiddenException('Bạn không phải chủ chuyến');
    }

    const latestLoc = this.trackingService
      ? await this.trackingService.getLatestLocation(tripId)
      : null;

    const lat = dto.lat ?? latestLoc?.lat ?? trip.originLat;
    const lng = dto.lng ?? latestLoc?.lng ?? trip.originLng;
    const note = dto.note?.trim() || 'Tài xế kích hoạt tín hiệu khẩn cấp SOS';
    const reportedAt = new Date().toISOString();
    const incidentRef = `SOS-${tripId}-${Date.now().toString().slice(-6)}`;

    this.logger.error(
      `[SOS ALERT] ${incidentRef} | tripId=${tripId} | driver=${trip.driver?.user?.fullname ?? driverId} (${trip.driver?.user?.account?.phone ?? 'N/A'}) | plate=${trip.vehicle?.licensePlate ?? 'N/A'} | coords=(${lat}, ${lng}) | note=${note}`,
    );

    // Gửi cảnh báo khẩn cấp vào hộp thư của toàn bộ Admin trong hệ thống
    let notifiedAdminsCount = 0;
    if (this.notificationsService && this.prisma.userAccount?.findMany) {
      try {
        const admins = await this.prisma.userAccount.findMany({
          where: { role: Role.ADMIN },
          select: { userId: true },
        });
        for (const admin of admins) {
          await this.notificationsService.create(
            admin.userId,
            NotificationType.SYSTEM,
            `🚨 CẢNH BÁO SOS #${incidentRef}`,
            `Tài xế ${trip.driver?.user?.fullname ?? `#${driverId}`} (${trip.vehicle?.licensePlate ?? 'N/A'}) trên chuyến #${tripId} gửi SOS tại (${lat.toFixed(5)}, ${lng.toFixed(5)}): ${note}`,
            tripId,
          );
          notifiedAdminsCount++;
        }
      } catch (err: any) {
        this.logger.warn(
          `[SOS] Failed to notify admins for ${incidentRef}: ${err?.message}`,
        );
      }
    }

    return {
      ok: true,
      incidentRef,
      tripId,
      lat,
      lng,
      note,
      reportedAt,
      notifiedAdminsCount,
      hotline: '19006868',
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
      liveLat?: number;
      liveLng?: number;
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

    // Fallback về trạm COMPLETED gần nhất (hoặc originLat/Lng) thay vì luôn quay về origin khi chuyến đã đi qua nhiều trạm
    const completedStops = (trip.routeStops || []).filter(
      (s) => s.status === StopStatus.COMPLETED,
    );
    const lastDoneStop =
      completedStops.length > 0
        ? completedStops[completedStops.length - 1]
        : null;
    const fallbackLat = lastDoneStop?.latitude ?? trip.originLat;
    const fallbackLng = lastDoneStop?.longitude ?? trip.originLng;

    // Nếu Driver gửi kèm toạ độ liveLat/liveLng hợp lệ (nằm trong bán kính hợp lý <= 150km so với trạm), ưu tiên vẽ chặng từ vị trí xe hiện tại
    const hasValidLiveCallerCoords =
      caller.liveLat != null &&
      caller.liveLng != null &&
      Math.abs(caller.liveLat) > 0.1 &&
      this.haversineDistance(
        caller.liveLat,
        caller.liveLng,
        fallbackLat,
        fallbackLng,
      ) <= 150;

    // Bảo vệ chống toạ độ cache hỏng nằm quá xa tuyến (> 150km)
    const hasValidCachedLoc =
      latestLoc &&
      Math.abs(latestLoc.lat) > 0.1 &&
      this.haversineDistance(
        latestLoc.lat,
        latestLoc.lng,
        fallbackLat,
        fallbackLng,
      ) <= 150;

    const currentLocation = hasValidLiveCallerCoords
      ? {
          lat: caller.liveLat!,
          lng: caller.liveLng!,
          speed: latestLoc?.speed ?? 0,
          heading: latestLoc?.heading ?? 0,
          updatedAt: new Date().toISOString(),
        }
      : hasValidCachedLoc
      ? latestLoc!
      : {
          lat: fallbackLat,
          lng: fallbackLng,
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

    // ── Role PASSENGER: Bảo mật Dữ liệu Riêng tư Tuyệt đối (Sanitized) & Theo dõi 2 Giai đoạn ──
    const myBooking =
      (caller.bookingId
        ? (trip.bookings || []).find(
            (b) =>
              b.id === caller.bookingId && b.passengerId === caller.userId,
          )
        : undefined) ??
      (trip.bookings || []).find(
        (b) =>
          b.passengerId === caller.userId &&
          b.status !== BookingStatus.CANCELLED,
      ) ??
      (trip.bookings || []).find((b) => b.passengerId === caller.userId);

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

    const isRestrictedBooking =
      myBooking.status === BookingStatus.PENDING ||
      myBooking.status === BookingStatus.NO_SHOW ||
      myBooking.status === BookingStatus.CANCELLED;

    // Không rò rỉ toạ độ GPS hoặc polyline cho vé chưa thanh toán (PENDING), NO_SHOW hoặc CANCELLED
    if (isRestrictedBooking) {
      const restrictedMessage =
        myBooking.status === BookingStatus.PENDING
          ? 'Vé đang chờ hoàn tất thanh toán (giữ chỗ 10 phút)'
          : myBooking.status === BookingStatus.NO_SHOW
          ? 'Bạn đã vắng mặt tại điểm đón (No-Show)'
          : 'Vé đặt chỗ này đã bị huỷ';

      return {
        tripId: trip.id,
        status: trip.status,
        isFrozen: trip.isFrozen,
        startedAt: trip.startedAt?.toISOString() ?? null,
        targetArrivalTime:
          trip.targetArrivalTime?.toISOString() ??
          trip.estimatedArrival?.toISOString() ??
          null,
        delayNotice: null,
        driver: {
          name: trip.driver?.user?.fullname ?? 'Tài xế SmartRide',
          phone:
            myBooking.status === BookingStatus.NO_SHOW
              ? (trip.driver?.user?.account?.phone ?? null)
              : null,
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
        currentLocation: null,
        currentLeg: null,
        myBooking: {
          bookingId: myBooking.id,
          status: myBooking.status,
          pickupMode: myBooking.pickupMode,
          dropoffMode: myBooking.dropoffMode,
          promisedPickupTime:
            myBooking.promisedPickupTime?.toISOString() ?? null,
          pickupWindowStart: myBooking.pickupWindowStart?.toISOString() ?? null,
          pickupWindowEnd: myBooking.pickupWindowEnd?.toISOString() ?? null,
          etaMin: 0,
          distanceM: 0,
          progressPercent: 0,
          isNextStop: false,
          targetStopType: 'PICKUP' as const,
          journeyStatus: 'NOT_STARTED' as const,
          statusMessage: restrictedMessage,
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

    // ── Tính toán ETA & Progress % 2 giai đoạn liền mạch (Artifact 5 ĐÃ CHỐT) ──
    // Giai đoạn 1 (Chưa lên xe): Điểm đón = 100%
    // Giai đoạn 2 (Đã lên xe PICKED_UP / IN_TRANSIT): Điểm trả = 100%
    const activeStops = (trip.routeStops || []).filter(
      (s) =>
        s.stopType !== StopType.ORIGIN &&
        s.status !== StopStatus.COMPLETED &&
        s.status !== StopStatus.SKIPPED,
    );

    const isCompletedForMe =
      trip.status === TripStatus.COMPLETED ||
      myBooking.status === BookingStatus.COMPLETED ||
      myBooking.status === BookingStatus.DROPPED_OFF ||
      myDropoffStop?.status === StopStatus.COMPLETED;

    const isAlreadyPickedUp =
      !isCompletedForMe &&
      (myBooking.status === BookingStatus.PICKED_UP ||
        myBooking.status === BookingStatus.IN_TRANSIT ||
        myPickupStop?.status === StopStatus.COMPLETED);

    const targetStopType: 'PICKUP' | 'DROPOFF' =
      isAlreadyPickedUp || isCompletedForMe ? 'DROPOFF' : 'PICKUP';
    const activeTargetStop = isAlreadyPickedUp ? myDropoffStop : myPickupStop;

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
      trip.status === TripStatus.IN_PROGRESS
        ? isAlreadyPickedUp
          ? 'IN_TRANSIT'
          : 'EN_ROUTE'
        : 'NOT_STARTED';
    let statusMessage = 'Chuyến xe chưa khởi hành';

    if (isCompletedForMe) {
      journeyStatus = 'COMPLETED';
      progressPercent = 100;
      etaMin = 0;
      distanceM = 0;
      isNextStopForMe = false;
      statusMessage = 'Chuyến đi đã hoàn thành an toàn';
    } else if (trip.status === TripStatus.IN_PROGRESS && activeTargetStop) {
      const directDistToTargetM = Math.round(
        this.haversineDistance(
          currentLocation.lat,
          currentLocation.lng,
          activeTargetStop.latitude,
          activeTargetStop.longitude,
        ) * 1000,
      );
      distanceM = Math.round(directDistToTargetM * 1.25);

      if (
        typeof this.realtimeEtaService?.computeSafeEta === 'function' &&
        activeStops.length > 0
      ) {
        const nextStop = activeStops[0];
        isNextStopForMe = nextStop.id === activeTargetStop.id;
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
            : distToNextHaversineM <= RealtimeEtaService.GEOFENCE_ENTER_M
            ? distToNextHaversineM
            : Math.round(distToNextHaversineM * 1.25);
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

        const myCum = cumulative.get(activeTargetStop.id);
        if (myCum) {
          etaMin = myCum.etaMin;
          distanceM = myCum.distanceM;
          isNextStopForMe = myCum.isNextStop;
        }

        // Tính mẫu số khoảng cách cố định dọc lộ trình (ORIGIN->pickup hoặc pickup->dropoff)
        const plannedBaselineM =
          typeof this.realtimeEtaService.computePlannedChainDistanceM ===
          'function'
            ? this.realtimeEtaService.computePlannedChainDistanceM({
                allStops: trip.routeStops || [],
                targetStopId: activeTargetStop.id,
                targetStopType,
                bookingId: myBooking.id,
                originLat: trip.originLat,
                originLng: trip.originLng,
              })
            : Math.round(
                this.haversineDistance(
                  isAlreadyPickedUp && myPickupStop
                    ? myPickupStop.latitude
                    : trip.originLat,
                  isAlreadyPickedUp && myPickupStop
                    ? myPickupStop.longitude
                    : trip.originLng,
                  activeTargetStop.latitude,
                  activeTargetStop.longitude,
                ) *
                  1000 *
                  1.25,
              );

        const totalSegmentBaselineM =
          typeof this.realtimeEtaService.getOrInitPassengerInitialDistanceM ===
          'function'
            ? this.realtimeEtaService.getOrInitPassengerInitialDistanceM(
                trip.id,
                myBooking.id,
                activeTargetStop.id,
                distanceM,
                plannedBaselineM,
              )
            : Math.max(distanceM, plannedBaselineM, 100);

        progressPercent = this.realtimeEtaService.computeSafeProgressPercent(
          distanceM,
          totalSegmentBaselineM,
          activeTargetStop.status,
        );
      } else {
        // Fallback an toàn khi RealtimeEtaService chưa được inject
        const fallbackBaselineM = Math.max(
          distanceM,
          Math.round(
            this.haversineDistance(
              isAlreadyPickedUp && myPickupStop
                ? myPickupStop.latitude
                : trip.originLat,
              isAlreadyPickedUp && myPickupStop
                ? myPickupStop.longitude
                : trip.originLng,
              activeTargetStop.latitude,
              activeTargetStop.longitude,
            ) *
              1000 *
              1.25,
          ),
          100,
        );
        etaMin = Math.max(1, Math.round(distanceM / 600));
        progressPercent = Math.max(
          5,
          Math.min(95, Math.round((1 - distanceM / fallbackBaselineM) * 100)),
        );
      }

      if (activeTargetStop.status === StopStatus.ARRIVED) {
        journeyStatus = 'ARRIVED';
        progressPercent = 100;
        etaMin = 0;
        distanceM = 0;
        statusMessage = isAlreadyPickedUp
          ? 'Bạn đã đến điểm trả an toàn!'
          : 'Tài xế đã đến điểm đón';
      } else if (
        activeTargetStop.status === StopStatus.APPROACHING ||
        (isNextStopForMe && (etaMin <= 5 || distanceM <= 200))
      ) {
        journeyStatus = 'APPROACHING';
        if (isAlreadyPickedUp) {
          statusMessage =
            distanceM <= 200
              ? 'Sắp đến điểm trả (< 200m) — Vui lòng chuẩn bị hành lý!'
              : `Sắp đến điểm trả (còn ~${Math.max(1, etaMin)} phút) — Vui lòng chuẩn bị hành lý!`;
        } else {
          statusMessage =
            distanceM <= 200
              ? 'Xe sắp đến (< 200m) — Vui lòng ra điểm đón'
              : `Xe sắp đến điểm đón (còn ~${Math.max(1, etaMin)} phút)`;
        }
      } else if (isAlreadyPickedUp) {
        journeyStatus = 'IN_TRANSIT';
        statusMessage = `Đang trên xe về điểm trả • Còn ~${Math.max(1, etaMin)} phút`;
      } else {
        journeyStatus = 'EN_ROUTE';
        statusMessage = isNextStopForMe
          ? `Tài xế đang đến đón bạn (còn ~${Math.max(1, etaMin)} phút)`
          : `Đang đón khách trạm trước • Dự kiến đón bạn sau ~${Math.max(1, etaMin)} phút`;
      }
    }

    // ── Artifact 5 Privacy Fix: CHỈ trả `currentLeg` khi điểm đích của chặng chính là trạm của khách này!
    // Tuyệt đối không rò rỉ polyline trỏ vào địa chỉ nhà của hành khách khác. ──
    const safeCurrentLeg =
      nextLeg && activeTargetStop && nextLeg.targetStopId === activeTargetStop.id
        ? {
            targetStopId: nextLeg.targetStopId,
            distanceM: nextLeg.distanceM,
            durationSec: nextLeg.durationSec,
            polyline: nextLeg.polyline,
          }
        : null;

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
      delayNotice: this.latestDelayByTrip.get(trip.id) ?? null,
      driver: {
        name: trip.driver?.user?.fullname ?? 'Tài xế SmartRide',
        phone: trip.driver?.user?.account?.phone ?? null,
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
      currentLeg: safeCurrentLeg,
      myBooking: {
        bookingId: myBooking.id,
        status: myBooking.status,
        pickupMode: myBooking.pickupMode,
        dropoffMode: myBooking.dropoffMode,
        promisedPickupTime: myBooking.promisedPickupTime?.toISOString() ?? null,
        pickupWindowStart: myBooking.pickupWindowStart?.toISOString() ?? null,
        pickupWindowEnd: myBooking.pickupWindowEnd?.toISOString() ?? null,
        etaMin,
        distanceM,
        progressPercent,
        isNextStop: isNextStopForMe,
        targetStopType,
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
      } catch (err: any) {
        this.logger.warn(
          `[TripsService] VietMap Route failed for leg (${fromLat.toFixed(4)},${fromLng.toFixed(4)}) -> Stop #${targetStop.id}: ${err?.message}`,
        );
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
