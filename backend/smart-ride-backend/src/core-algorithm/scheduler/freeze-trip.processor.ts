import { Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { BookingStatus, NotificationType, StopPhase, TripStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { EtaCalculatorService } from '../booking-engine/eta-calculator.service.js';
import { ROUTE_PROVIDER } from '../routing/routing.constants.js';
import type { RoutingProvider } from '../routing/interfaces/routing-provider.interface.js';
import type { Stop } from '../optimization/optimization.types.js';

/**
 * Định dạng thời gian theo chuẩn múi giờ Việt Nam (Asia/Ho_Chi_Minh / UTC+7) dạng HH:mm
 * Tránh lỗi in giờ UTC bị lùi 7 tiếng trên server.
 */
export function formatTimeVN(dateInput?: Date | string | null): string {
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
    // Fallback cộng +7h thủ công nếu môi trường thiếu ICU locale
    const vnTime = new Date(d.getTime() + 7 * 3600 * 1000);
    const hh = String(vnTime.getUTCHours()).padStart(2, '0');
    const mm = String(vnTime.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
}

export interface FreezeTripResult {
  tripId: number;
  isFrozen: boolean;
  frozenAt: string;
  alreadyFrozen?: boolean;
  skipped?: boolean;
  reason?: string;
  passengerCount: number;
  bookingsUpdated: number;
  lastPickupGStopId?: string;
  firstDropoffHStopId?: string;
}

/**
 * Sprint 5 — Task 5.1: FreezeTripProcessor (BullMQ Worker & Service)
 *
 * Thực thi tại T_0 - 2h (freezeBeforeMin = 120):
 * 1. Cập nhật isFrozen = true, frozenAt = now()
 * 2. Xử lý an toàn Edge Case 0 booking (khoá chuyến + tạo In-App Notification báo tài xế)
 * 3. Khi có khách: Lấy RouteStop 3 pha (xác định mốc G, khách dọc đường J, mốc H),
 *    gọi VietMap Route v4 chốt lộ trình hoàn chỉnh S -> Pha 1 -> G -> (J) -> H -> Pha 3 -> B
 * 4. Gọi EtaCalculatorService.propagateEta({ isFrozen: true, epsilonMinusMin: 10, epsilonPlusMin: 10 })
 *    cập nhật promisedPickupTime = ETA và khung giờ đón cam kết [ETA - 10p, ETA + 10p]
 * 5. Tạo In-App Notification (bảng notifications) cho tất cả hành khách CONFIRMED và cho Tài xế (qua trip.driver.userId)
 */
@Processor('freeze-trip')
@Injectable()
export class FreezeTripProcessor extends WorkerHost {
  private readonly logger = new Logger(FreezeTripProcessor.name);
  public readonly FROZEN_WINDOW_BUFFER_MIN = 10;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly etaCalculator: EtaCalculatorService,
    @Optional()
    @Inject(ROUTE_PROVIDER)
    private readonly routeProvider?: RoutingProvider,
  ) {
    super();
  }

  async process(job: Job<{ tripId: number }>): Promise<FreezeTripResult> {
    const tripId = Number(job.data?.tripId);
    this.logger.log(`[BullMQ:freeze-trip] Processing job #${job.id} for tripId=${tripId}`);
    return this.executeFreezeTrip(tripId);
  }

  /**
   * Thực thi chốt lịch (Freeze) cho một chuyến xe (gọi từ BullMQ job hoặc API manual trigger)
   */
  async executeFreezeTrip(
    tripId: number,
    options?: { force?: boolean },
  ): Promise<FreezeTripResult> {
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
            status: {
              in: [
                BookingStatus.CONFIRMED,
                BookingStatus.PENDING,
                BookingStatus.PICKED_UP,
                BookingStatus.IN_TRANSIT,
              ],
            },
          },
          include: {
            passenger: { select: { id: true, fullname: true } },
          },
          orderBy: { id: 'asc' },
        },
      },
    });

    if (!trip) {
      throw new NotFoundException(`Chuyến đi #${tripId} không tồn tại`);
    }

    if (
      trip.status === TripStatus.CANCELLED ||
      trip.status === TripStatus.COMPLETED ||
      trip.status === TripStatus.EXPIRED
    ) {
      this.logger.warn(
        `[FreezeTrip] Bỏ qua chuyến #${tripId} vì đang ở trạng thái ${trip.status}`,
      );
      return {
        tripId: trip.id,
        isFrozen: Boolean(trip.isFrozen),
        frozenAt: (trip.frozenAt || new Date()).toISOString(),
        skipped: true,
        reason: `TRIP_STATUS_${trip.status}`,
        passengerCount: 0,
        bookingsUpdated: 0,
      };
    }

    if (trip.isFrozen && !options?.force) {
      this.logger.log(`[FreezeTrip] Chuyến #${tripId} đã được Freeze trước đó.`);
      return {
        tripId: trip.id,
        isFrozen: true,
        frozenAt: (trip.frozenAt || new Date()).toISOString(),
        alreadyFrozen: true,
        passengerCount: trip.bookings.length,
        bookingsUpdated: 0,
      };
    }

    const frozenAt = new Date();
    const depTimeVN = formatTimeVN(trip.departureTime);
    const driverUserId = trip.driver?.userId;

    // ── (c) Xử lý Edge Case 0 booking khi đến T-2h ──
    if (!trip.bookings || trip.bookings.length === 0) {
      await this.prisma.trip.update({
        where: { id: trip.id },
        data: {
          isFrozen: true,
          frozenAt,
        },
      });

      if (driverUserId) {
        await this.notificationsService.create(
          driverUserId,
          NotificationType.TRIP_FROZEN,
          `Chuyến đi lúc ${depTimeVN} đã chốt lịch đón khách!`,
          `Chuyến đi #SR-${String(trip.id).padStart(4, '0')} đã đến mốc khóa lộ trình (T-24h) nhưng hiện chưa có hành khách đặt vé.`,
          trip.id,
        );
      }

      this.logger.log(
        `[FreezeTrip] Chuyến #${trip.id} có 0 khách đặt vé -> Đã khoá isFrozen=true và thông báo cho tài xế (userId=${driverUserId}).`,
      );

      return {
        tripId: trip.id,
        isFrozen: true,
        frozenAt: frozenAt.toISOString(),
        passengerCount: 0,
        bookingsUpdated: 0,
      };
    }

    // ── (d) Khi chuyến có khách: Chuẩn bị danh sách điểm dừng 3 pha ──
    const orderedStops = this.buildOrderedStopsFromTrip(trip);

    // Xác định điểm đón cuối G (Pha 1) và điểm trả đầu H (Pha 3)
    const phase1PassengerPickups = orderedStops.filter(
      (s) => s.phase === 'PICKUP_ZONE' && s.type !== 'ORIGIN',
    );
    const lastPickupG =
      phase1PassengerPickups.length > 0
        ? phase1PassengerPickups[phase1PassengerPickups.length - 1]
        : orderedStops[0];

    const phase3PassengerDropoffs = orderedStops.filter(
      (s) => s.phase === 'DROPOFF_ZONE' && s.type !== 'DESTINATION',
    );
    const firstDropoffH =
      phase3PassengerDropoffs.length > 0
        ? phase3PassengerDropoffs[0]
        : orderedStops[orderedStops.length - 1];

    // ── (e) Gọi VietMap Route v4 traffic-aware chốt lộ trình hoàn chỉnh toàn tuyến ──
    let legDurationsSec: number[] | undefined;
    let finalPolyline: string | undefined;

    if (this.routeProvider && orderedStops.length >= 2) {
      try {
        const allWaypoints = orderedStops.map((s) => ({
          lat: s.lat,
          lng: s.lng,
        }));

        const routeRes = await this.routeProvider.route(allWaypoints, 'car');

        if (routeRes?.polyline) {
          finalPolyline = routeRes.polyline;
        }

        if (
          routeRes?.legs &&
          routeRes.legs.length === orderedStops.length - 1
        ) {
          legDurationsSec = routeRes.legs.map((l: any) =>
            Math.max(60, Math.round(l.durationSec)),
          );
        }
      } catch (err: any) {
        this.logger.warn(
          `[FreezeTrip] VietMap Route v4 fallback cho chuyến #${trip.id}: ${err.message}`,
        );
      }
    }

    // ── (f) Lan truyền ETA cam kết với biên độ ±10 phút (FROZEN_WINDOW_BUFFER_MIN = 10) ──
    // Nếu chuyến có targetArrivalTime (T_0): Neo cứng giờ đến đích T_final = targetArrivalTime (Backward Scheduling)
    const targetArrivalDate = trip.targetArrivalTime
      ? new Date(trip.targetArrivalTime)
      : null;

    let effectiveDeparture = new Date(trip.departureTime);

    if (targetArrivalDate) {
      // (f.1) Bước 1: Tính sơ bộ tổng thời gian toàn tuyến (gồm các chặng VietMap + dwell time dừng đón/trả)
      const prelimEta = await this.etaCalculator.propagateEta({
        orderedStops,
        departureTime: trip.departureTime,
        legDurationsSec,
        isFrozen: true,
      });

      const totalTripDurationSec = prelimEta.totalTripDurationSec;
      const targetArrivalSec = Math.floor(targetArrivalDate.getTime() / 1000);
      const backwardDepSec = targetArrivalSec - totalTripDurationSec;
      effectiveDeparture = new Date(backwardDepSec * 1000);
      this.logger.log(
        `[FreezeTrip] Chuyến #${trip.id} có targetArrivalTime=${targetArrivalDate.toISOString()}, totalTripDuration=${totalTripDurationSec}s -> backwardDeparture=${effectiveDeparture.toISOString()}`,
      );
    }

    // (f.2) Bước 2: Lan truyền ETA chính thức theo effectiveDeparture (đảm bảo điểm đích đến đúng targetArrivalTime)
    const etaResult = await this.etaCalculator.propagateEta({
      orderedStops,
      departureTime: effectiveDeparture,
      legDurationsSec,
      isFrozen: true,
      epsilonMinusMin: this.FROZEN_WINDOW_BUFFER_MIN,
      epsilonPlusMin: this.FROZEN_WINDOW_BUFFER_MIN,
    });

    // Neo cứng điểm đích cuối cùng chính xác theo targetArrivalDate (triệt tiêu sai số mili-giây)
    if (targetArrivalDate && etaResult.stopEtas.length > 0) {
      const lastStopEta = etaResult.stopEtas[etaResult.stopEtas.length - 1];
      if (lastStopEta) {
        lastStopEta.arrival = targetArrivalDate;
        lastStopEta.departure = targetArrivalDate;
      }
    }

    const finalDepTimeVN = formatTimeVN(effectiveDeparture);

    // ── Lưu kết quả Freeze vào Database trong Transaction ──
    let bookingsUpdated = 0;

    await this.prisma.$transaction(async (tx) => {
      await tx.trip.update({
        where: { id: trip.id },
        data: {
          isFrozen: true,
          frozenAt,
          departureTime: effectiveDeparture,
          estimatedArrival:
            targetArrivalDate ??
            etaResult.stopEtas[orderedStops.length - 1]?.arrival,
        },
      });

      if (finalPolyline && trip.routeDetail) {
        await tx.routeDetail.update({
          where: { tripId: trip.id },
          data: {
            encodedPolyline: finalPolyline,
          },
        });
      }

      // Cập nhật plannedArrival / plannedDeparture cho từng RouteStop hiện có
      for (let i = 0; i < orderedStops.length; i++) {
        const stop = orderedStops[i];
        const stopEta = etaResult.stopEtas[i];
        if (!stopEta) continue;

        if (stop.id.startsWith('RS_')) {
          const rsId = Number(stop.id.slice(3));
          if (!Number.isNaN(rsId)) {
            await tx.routeStop.update({
              where: { id: rsId },
              data: {
                stopOrder: i + 1,
                plannedArrival: stopEta.arrival,
                plannedDeparture: stopEta.departure,
                estimatedArrival: stopEta.arrival,
              },
            });
          }
        }
      }

      // Cập nhật promisedPickupTime và khung đón cam kết [ETA - 10p, ETA + 10p] cho từng Booking
      for (const booking of trip.bookings) {
        const bEta =
          etaResult.bookingEtas.get(`B_${booking.id}`) ||
          etaResult.bookingEtas.get(String(booking.id));

        if (bEta) {
          await tx.booking.update({
            where: { id: booking.id },
            data: {
              estimatedPickupTime: bEta.estimatedPickupTime,
              estimatedDropoffTime: bEta.estimatedDropoffTime,
              promisedPickupTime: bEta.promisedPickupTime ?? bEta.estimatedPickupTime,
              pickupWindowStart: bEta.pickupWindowStart,
              pickupWindowEnd: bEta.pickupWindowEnd,
            },
          });
          bookingsUpdated++;
        }
      }
    });

    // ── (g) Tạo In-App Notification cho TẤT CẢ hành khách CONFIRMED ──
    for (const booking of trip.bookings) {
      const bEta =
        etaResult.bookingEtas.get(`B_${booking.id}`) ||
        etaResult.bookingEtas.get(String(booking.id));

      const promisedDate =
        bEta?.promisedPickupTime ||
        bEta?.estimatedPickupTime ||
        booking.estimatedPickupTime ||
        trip.departureTime;
      const winStartDate =
        bEta?.pickupWindowStart ||
        new Date(new Date(promisedDate).getTime() - 10 * 60 * 1000);
      const winEndDate =
        bEta?.pickupWindowEnd ||
        new Date(new Date(promisedDate).getTime() + 10 * 60 * 1000);

      const winStartStr = formatTimeVN(winStartDate);
      const winEndStr = formatTimeVN(winEndDate);
      const promisedStr = formatTimeVN(promisedDate);
      const pickupAddr = booking.pickupAddress || trip.originAddress;

      await this.notificationsService.create(
        booking.passengerId,
        NotificationType.TRIP_FROZEN,
        `Chuyến đi #SR-${String(trip.id).padStart(4, '0')} đã được chốt lịch!`,
        `Chuyến đi của bạn đã được chốt lịch! Giờ xe đến đón bạn dự kiến là: ${promisedStr} (khung cam kết ${winStartStr} - ${winEndStr}) tại ${pickupAddr}. Vui lòng chuẩn bị sẵn sàng.`,
        trip.id,
      );
    }

    // ── (h) Tạo In-App Notification cho Tài xế (dùng trip.driver.userId, tuyệt đối không dùng trip.driverId) ──
    if (driverUserId) {
      const passengerCount = trip.bookings.reduce(
        (sum: number, b: any) => sum + Number(b.passengerCount || 1),
        0,
      );
      const targetArrStr = formatTimeVN(targetArrivalDate ?? trip.estimatedArrival ?? trip.departureTime);
      await this.notificationsService.create(
        driverUserId,
        NotificationType.TRIP_FROZEN,
        `Chuyến đi lúc ${finalDepTimeVN} đã chốt lịch đón khách!`,
        `Chuyến đi đến ${trip.destinationAddress} lúc ${targetArrStr} đã chốt lịch trình (Giờ xuất phát: ${finalDepTimeVN} • ${passengerCount} hành khách). Vui lòng mở Chi tiết chuyến đi để xem giờ xuất phát và danh sách hành khách cần đón.`,
        trip.id,
      );
    }

    this.logger.log(
      `[FreezeTrip] Hoàn tất chốt lịch chuyến #${trip.id}: bookingsUpdated=${bookingsUpdated}, G=${lastPickupG?.id}, H=${firstDropoffH?.id}`,
    );

    return {
      tripId: trip.id,
      isFrozen: true,
      frozenAt: frozenAt.toISOString(),
      passengerCount: trip.bookings.length,
      bookingsUpdated,
      lastPickupGStopId: lastPickupG?.id,
      firstDropoffHStopId: firstDropoffH?.id,
    };
  }

  /**
   * Chuyển đổi danh sách RouteStop (hoặc Bookings nếu RouteStop chưa đầy đủ) thành chuỗi Stop[] 3 pha
   */
  private buildOrderedStopsFromTrip(trip: any): Stop[] {
    const rawStops: any[] = Array.isArray(trip.routeStops) ? trip.routeStops : [];
    const bookings: any[] = Array.isArray(trip.bookings) ? trip.bookings : [];

    // Kiểm tra xem rawStops đã chứa các điểm đón/trả của hành khách chưa
    const hasPassengerStops = rawStops.some(
      (rs) => rs.stopType === 'PICKUP' || rs.stopType === 'DROPOFF',
    );

    if (hasPassengerStops && rawStops.length >= 2) {
      return rawStops.map((rs: any) => {
        const isPickup = rs.stopType === 'PICKUP';
        const isDropoff = rs.stopType === 'DROPOFF';
        const absSeats = Math.abs(Number(rs.passengerCount || 1));

        return {
          id: `RS_${rs.id}`,
          lat: Number(rs.latitude),
          lng: Number(rs.longitude),
          type:
            rs.stopType === 'ORIGIN'
              ? 'ORIGIN'
              : rs.stopType === 'DESTINATION'
              ? 'DESTINATION'
              : rs.phase === StopPhase.ROUTE
              ? 'EN_ROUTE'
              : isPickup
              ? 'PICKUP'
              : 'DROPOFF',
          phase: (rs.phase ||
            (rs.stopType === 'ORIGIN' || isPickup
              ? 'PICKUP_ZONE'
              : 'DROPOFF_ZONE')) as Stop['phase'],
          seats: isPickup ? absSeats : isDropoff ? -absSeats : 0,
          serviceSec:
            rs.stopType === 'ORIGIN' || rs.stopType === 'DESTINATION' ? 0 : 120,
          bookingId: rs.bookingId ? `B_${rs.bookingId}` : undefined,
          address: rs.address || undefined,
          routePosition: rs.routePosition ?? undefined,
        };
      });
    }

    // Fallback: Dựng chuỗi Stop[] từ Origin + Bookings + Destination
    const originStop: Stop = {
      id: `ORIGIN_${trip.id}`,
      lat: Number(trip.originLat),
      lng: Number(trip.originLng),
      type: 'ORIGIN',
      phase: 'PICKUP_ZONE',
      seats: 0,
      serviceSec: 0,
      address: trip.originAddress,
    };

    const pickupStops: Stop[] = bookings.map((b: any) => ({
      id: `P_${b.id}`,
      lat: Number(b.pickupLat),
      lng: Number(b.pickupLng),
      type: 'PICKUP',
      phase: 'PICKUP_ZONE',
      seats: Math.abs(Number(b.passengerCount || 1)),
      serviceSec: 120,
      bookingId: `B_${b.id}`,
      address: b.pickupAddress,
    }));

    const dropoffStops: Stop[] = bookings.map((b: any) => ({
      id: `D_${b.id}`,
      lat: Number(b.dropoffLat),
      lng: Number(b.dropoffLng),
      type: 'DROPOFF',
      phase: 'DROPOFF_ZONE',
      seats: -Math.abs(Number(b.passengerCount || 1)),
      serviceSec: 120,
      bookingId: `B_${b.id}`,
      address: b.dropoffAddress,
    }));

    const destinationStop: Stop = {
      id: `DEST_${trip.id}`,
      lat: Number(trip.destinationLat),
      lng: Number(trip.destinationLng),
      type: 'DESTINATION',
      phase: 'DROPOFF_ZONE',
      seats: 0,
      serviceSec: 0,
      address: trip.destinationAddress,
    };

    return [originStop, ...pickupStops, ...dropoffStops, destinationStop];
  }
}
