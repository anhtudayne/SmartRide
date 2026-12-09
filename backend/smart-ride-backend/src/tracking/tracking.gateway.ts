import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Server, Socket } from 'socket.io';
import { BookingStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { TrackingService } from './tracking.service.js';
import {
  RealtimeEtaService,
  type PersonalizedEtaUpdatePayload,
} from './realtime-eta.service.js';
import type {
  DriverLocationDto,
  DriverStopStatusDto,
  TripSubscribeDto,
  TripUnsubscribeDto,
} from './dto/tracking.dto.js';

export interface AuthenticatedSocketUser {
  userId: number;
  accountId?: number;
  role: string;
  driverId?: number | null;
  phone?: string;
}

@WebSocketGateway({
  namespace: '/tracking',
  cors: { origin: '*' },
})
export class TrackingGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(TrackingGateway.name);

  constructor(
    private readonly trackingService: TrackingService,
    @Optional()
    private readonly realtimeEtaService?: RealtimeEtaService,
    @Optional()
    private readonly prisma?: PrismaService,
    @Optional()
    private readonly jwtService?: JwtService,
    @Optional()
    private readonly configService?: ConfigService,
  ) {}

  /**
   * Task 6.1: Xác thực JWT Handshake & tự động phân phòng bảo mật
   */
  async handleConnection(client: Socket): Promise<boolean> {
    try {
      const token = this.extractTokenFromHandshake(client);
      if (!token) {
        this.logger.warn(
          `[TrackingGateway] Rejecting connection ${client.id}: Missing JWT token`,
        );
        client.emit('tracking:error', {
          code: 'UNAUTHORIZED',
          message: 'Thiếu JWT token xác thực kết nối WebSocket',
        });
        client.disconnect(true);
        return false;
      }

      const user = await this.verifyHandshakeToken(token);
      if (!user) {
        this.logger.warn(
          `[TrackingGateway] Rejecting connection ${client.id}: Invalid JWT token`,
        );
        client.emit('tracking:error', {
          code: 'UNAUTHORIZED',
          message: 'JWT token không hợp lệ hoặc đã hết hạn',
        });
        client.disconnect(true);
        return false;
      }

      client.data = client.data || {};
      client.data.user = user;

      // Tự động đưa người dùng vào phòng riêng tư `passenger:user:{userId}`
      if (user.userId) {
        await client.join(`passenger:user:${user.userId}`);
      }

      this.logger.log(
        `[TrackingGateway] Client connected: ${client.id} (userId=${user.userId}, role=${user.role})`,
      );
      return true;
    } catch (err: any) {
      this.logger.warn(
        `[TrackingGateway] Handshake error for ${client.id}: ${err?.message}`,
      );
      client.disconnect(true);
      return false;
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`[TrackingGateway] Client disconnected: ${client.id}`);
  }

  /**
   * Task 6.1 & 6.2: Tài xế gửi vị trí GPS realtime (chu kỳ 3-5s)
   * - Kiểm tra quyền sở hữu chuyến của tài xế
   * - Broadcast `driver:location` tới phòng chung `trip:{tripId}`
   * - Tính toán ETA động & phát `eta:update` RIÊNG TƯ tới `passenger:user:{userId}`
   *   (TUYỆT ĐỐI KHÔNG phát `eta:update` vào phòng chung `trip:{tripId}`)
   */
  @SubscribeMessage('driver:location')
  async handleDriverLocation(
    @MessageBody() data: DriverLocationDto,
    @ConnectedSocket() client: Socket,
  ) {
    const user: AuthenticatedSocketUser | undefined = client?.data?.user;

    // Kiểm tra quyền của tài xế đối với chuyến đi
    if (this.prisma && user) {
      if (user.role !== 'DRIVER' && user.role !== 'ADMIN') {
        client.emit('tracking:error', {
          code: 'FORBIDDEN',
          message: 'Chỉ tài xế mới được phép phát vị trí chuyến đi',
        });
        return { ok: false, error: 'FORBIDDEN' };
      }

      const trip = await this.prisma.trip.findUnique({
        where: { id: Number(data.tripId) },
        select: { id: true, driverId: true },
      });

      if (!trip) {
        client.emit('tracking:error', {
          code: 'TRIP_NOT_FOUND',
          message: 'Chuyến đi không tồn tại',
        });
        return { ok: false, error: 'TRIP_NOT_FOUND' };
      }

      if (user.role === 'DRIVER' && user.driverId && trip.driverId !== user.driverId) {
        client.emit('tracking:error', {
          code: 'FORBIDDEN_TRIP_OWNER',
          message: 'Bạn không phải tài xế phụ trách chuyến đi này',
        });
        return { ok: false, error: 'FORBIDDEN_TRIP_OWNER' };
      }
    }

    const tripId = Number(data.tripId);
    const lat = Number(data.lat);
    const lng = Number(data.lng);
    const speed = data.speed !== undefined ? Number(data.speed) : 0;
    const heading = data.heading !== undefined ? Number(data.heading) : 0;
    const timestamp = data.timestamp || new Date().toISOString();

    const isSimulated = Boolean(data.isSimulated);

    await this.trackingService.updateDriverLocation(
      tripId,
      lat,
      lng,
      speed,
      heading,
      isSimulated ? { isSimulated: true } : undefined,
    );

    // 1. Broadcast toạ độ thô `driver:location` vào phòng chung `trip:{tripId}`
    this.server.to(`trip:${tripId}`).emit('driver:location', {
      tripId,
      lat,
      lng,
      speed,
      heading,
      timestamp,
    });

    // 2. Tính toán Dynamic Cumulative ETA và phát riêng tư cho từng hành khách
    if (this.realtimeEtaService) {
      const etaResult = await this.realtimeEtaService.processDriverLocationUpdate({
        tripId,
        lat,
        lng,
        speed,
        heading,
      });

      // Nếu xe vừa tự động tiến vào vùng Geofence <= 200m (APPROACHING), phát sự kiện stop:status
      if (
        etaResult.autoTransitionedApproaching &&
        etaResult.approachingStopPayload
      ) {
        this.broadcastStopStatus({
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

      // Phát `eta:update` ĐỘC QUYỀN vào phòng riêng `passenger:user:{passengerId}`
      for (const update of etaResult.passengerUpdates) {
        this.emitPersonalizedEtaUpdate(
          update.passengerId,
          update.targetBookingId,
          update,
        );
      }
    }

    return { ok: true, tripId, timestamp };
  }

  /**
   * Task 6.1 & Artifact 5 Security Fix: Client đăng ký theo dõi chuyến đi (Phân tách 4 tầng Room)
   * BẮT BUỘC xác thực quyền sở hữu chuyến (Driver) hoặc vé hợp lệ (Passenger) trước khi join room.
   */
  @SubscribeMessage('trip:subscribe')
  async handleSubscribe(
    @MessageBody() data: TripSubscribeDto,
    @ConnectedSocket() client: Socket,
  ) {
    const tripId = Number(data.tripId);
    const user: AuthenticatedSocketUser | undefined = client?.data?.user;

    if (!Number.isFinite(tripId) || tripId <= 0) {
      client.emit('tracking:error', {
        code: 'INVALID_TRIP_ID',
        message: 'Mã chuyến đi không hợp lệ',
      });
      return { ok: false, error: 'INVALID_TRIP_ID' };
    }

    if (!user?.userId && this.prisma) {
      client.emit('tracking:error', {
        code: 'UNAUTHORIZED',
        message: 'Bạn cần đăng nhập để theo dõi chuyến đi',
      });
      return { ok: false, error: 'UNAUTHORIZED' };
    }

    let verifiedBookingId: number | null = null;

    if (this.prisma && user) {
      if (user.role === 'DRIVER') {
        const trip = await this.prisma.trip.findUnique({
          where: { id: tripId },
          select: { id: true, driverId: true },
        });
        if (!trip) {
          client.emit('tracking:error', {
            code: 'TRIP_NOT_FOUND',
            message: 'Chuyến đi không tồn tại',
          });
          return { ok: false, error: 'TRIP_NOT_FOUND' };
        }

        let resolvedDriverId = user.driverId ?? null;
        if (!resolvedDriverId && this.prisma.driver?.findUnique) {
          const driverRec = await this.prisma.driver.findUnique({
            where: { userId: user.userId },
            select: { id: true },
          });
          resolvedDriverId = driverRec?.id ?? null;
        }

        if (!resolvedDriverId || trip.driverId !== resolvedDriverId) {
          client.emit('tracking:error', {
            code: 'FORBIDDEN_TRIP_OWNER',
            message: 'Bạn không phải tài xế phụ trách chuyến đi này',
          });
          return { ok: false, error: 'FORBIDDEN_TRIP_OWNER' };
        }
      } else if (user.role !== 'ADMIN') {
        // Role PASSENGER: Chỉ cho phép theo dõi khi có vé hợp lệ thuộc chính passengerId này trên tripId
        if (this.prisma.booking?.findFirst) {
          const eligibleStatuses: BookingStatus[] = [
            BookingStatus.CONFIRMED,
            BookingStatus.PICKED_UP,
            BookingStatus.IN_TRANSIT,
            BookingStatus.DROPPED_OFF,
            BookingStatus.COMPLETED,
          ];

          const requestedBookingId = data.bookingId
            ? Number(data.bookingId)
            : undefined;

          const ownedBooking = await this.prisma.booking.findFirst({
            where: {
              tripId,
              passengerId: user.userId,
              ...(requestedBookingId ? { id: requestedBookingId } : {}),
              status: { in: eligibleStatuses },
            },
            select: { id: true, status: true },
          });

          if (!ownedBooking) {
            client.emit('tracking:error', {
              code: 'FORBIDDEN_BOOKING',
              message:
                'Bạn không có vé hợp lệ để theo dõi trực tiếp chuyến đi này',
            });
            return { ok: false, error: 'FORBIDDEN_BOOKING' };
          }

          verifiedBookingId = ownedBooking.id;
        }
      }
    }

    // Phòng chung cho toạ độ xe và trạng thái chuyến
    await client.join(`trip:${tripId}`);

    const joinedRooms: string[] = [`trip:${tripId}`];

    if (user?.role === 'DRIVER' || user?.role === 'ADMIN') {
      await client.join(`driver:trip:${tripId}`);
      joinedRooms.push(`driver:trip:${tripId}`);
    } else {
      await client.join(`passenger:trip:${tripId}`);
      joinedRooms.push(`passenger:trip:${tripId}`);
      if (user?.userId) {
        await client.join(`passenger:user:${user.userId}`);
        joinedRooms.push(`passenger:user:${user.userId}`);
      }
      if (verifiedBookingId) {
        const bookingRoom = `passenger:booking:${verifiedBookingId}`;
        await client.join(bookingRoom);
        joinedRooms.push(bookingRoom);

        // Ghi nhớ phòng booking đã join để rời sạch khi unsubscribe
        client.data = client.data || {};
        if (!(client.data.bookingRoomsByTrip instanceof Map)) {
          client.data.bookingRoomsByTrip = new Map<number, number>();
        }
        client.data.bookingRoomsByTrip.set(tripId, verifiedBookingId);
      }
    }

    this.logger.log(
      `[TrackingGateway] Client ${client.id} (role=${user?.role || 'GUEST'}) subscribed to trip:${tripId}`,
    );

    // Gửi ngay vị trí hiện tại nếu có
    const location = await this.trackingService.getLatestLocation(tripId);
    if (location) {
      client.emit('driver:location', {
        tripId,
        ...location,
      });
    }

    return {
      ok: true,
      tripId,
      bookingId: verifiedBookingId,
      rooms: joinedRooms,
    };
  }

  /**
   * Task 6.1 & Artifact 5 Fix: Huỷ đăng ký theo dõi chuyến đi (rời cả phòng booking riêng tư)
   */
  @SubscribeMessage('trip:unsubscribe')
  async handleUnsubscribe(
    @MessageBody() data: TripUnsubscribeDto,
    @ConnectedSocket() client: Socket,
  ) {
    const tripId = Number(data.tripId);
    await client.leave(`trip:${tripId}`);
    await client.leave(`driver:trip:${tripId}`);
    await client.leave(`passenger:trip:${tripId}`);

    const bookingMap: Map<number, number> | undefined =
      client?.data?.bookingRoomsByTrip;
    const joinedBookingId = bookingMap?.get(tripId);
    if (joinedBookingId) {
      await client.leave(`passenger:booking:${joinedBookingId}`);
      bookingMap?.delete(tripId);
    }

    this.logger.log(
      `[TrackingGateway] Client ${client.id} unsubscribed from trip:${tripId}`,
    );
    return { ok: true, tripId };
  }

  /**
   * Task 6.1 & 6.3 + Artifact 4 Security Fix: Tài xế gửi cập nhật trạng thái điểm dừng qua WebSocket
   * Bắt buộc kiểm tra chủ chuyến & stop thuộc đúng tripId để tránh giả mạo sự kiện.
   */
  @SubscribeMessage('driver:stop_status')
  async handleDriverStopStatus(
    @MessageBody() data: DriverStopStatusDto,
    @ConnectedSocket() client: Socket,
  ) {
    const user: AuthenticatedSocketUser | undefined = client?.data?.user;
    if (!user || (user.role !== 'DRIVER' && user.role !== 'ADMIN')) {
      client.emit('tracking:error', {
        code: 'FORBIDDEN',
        message: 'Chỉ tài xế mới được phép cập nhật trạng thái điểm dừng',
      });
      return { ok: false, error: 'FORBIDDEN' };
    }

    const tripId = Number(data.tripId);
    const stopId = Number(data.stopId);

    if (this.prisma?.trip?.findUnique && user.role === 'DRIVER') {
      const trip = await this.prisma.trip.findUnique({
        where: { id: tripId },
        select: { id: true, driverId: true },
      });
      if (!trip) {
        client.emit('tracking:error', {
          code: 'TRIP_NOT_FOUND',
          message: 'Chuyến đi không tồn tại',
        });
        return { ok: false, error: 'TRIP_NOT_FOUND' };
      }

      let resolvedDriverId = user.driverId ?? null;
      if (!resolvedDriverId && this.prisma.driver?.findUnique) {
        const driverRec = await this.prisma.driver.findUnique({
          where: { userId: user.userId },
          select: { id: true },
        });
        resolvedDriverId = driverRec?.id ?? null;
      }

      if (!resolvedDriverId || trip.driverId !== resolvedDriverId) {
        client.emit('tracking:error', {
          code: 'FORBIDDEN_TRIP_OWNER',
          message: 'Bạn không phải tài xế phụ trách chuyến đi này',
        });
        return { ok: false, error: 'FORBIDDEN_TRIP_OWNER' };
      }
    }

    let stopType = 'PICKUP';
    let bookingId: number | null | undefined = undefined;

    if (this.prisma?.routeStop) {
      try {
        const stop = await this.prisma.routeStop.findUnique({
          where: { id: stopId },
        });
        if (!stop || stop.tripId !== tripId) {
          client.emit('tracking:error', {
            code: 'STOP_NOT_FOUND',
            message: 'Điểm dừng không thuộc chuyến đi này',
          });
          return { ok: false, error: 'STOP_NOT_FOUND' };
        }
        stopType = stop.stopType;
        bookingId = stop.bookingId;
      } catch (err) {
        this.logger.warn(`Failed to look up route stop ${stopId}: ${err}`);
      }
    }

    const payload = {
      tripId,
      stopId,
      bookingId,
      stopType,
      status: data.status,
      timestamp: data.timestamp || new Date().toISOString(),
    };

    this.broadcastStopStatus(payload);
    return { ok: true, ...payload };
  }

  // ===========================================================================
  // BROADCAST HELPERS (Được gọi từ TripsService / RealtimeEtaService)
  // ===========================================================================

  /**
   * Phát sóng `eta:update` cá nhân hoá CHỈ vào phòng riêng của hành khách đó.
   * CẤM TUYỆT ĐỐI phát vào `trip:{tripId}` để đảm bảo Data Privacy Isolation.
   */
  emitPersonalizedEtaUpdate(
    passengerUserId: number,
    bookingId: number | null | undefined,
    payload: PersonalizedEtaUpdatePayload,
  ) {
    if (!this.server) return;
    this.server
      .to(`passenger:user:${passengerUserId}`)
      .emit('eta:update', payload);
    if (bookingId) {
      this.server
        .to(`passenger:booking:${bookingId}`)
        .emit('eta:update', payload);
    }
  }

  /**
   * Broadcast cập nhật trạng thái điểm dừng (`stop:status`)
   */
  broadcastStopStatus(payload: {
    tripId: number;
    stopId: number;
    bookingId?: number | null;
    stopType: string;
    status: string;
    actualArrival?: string | null;
    actualDeparture?: string | null;
    timestamp?: string;
    nextLeg?: any;
  }) {
    if (!this.server) return;
    const eventData = {
      tripId: payload.tripId,
      stopId: payload.stopId,
      bookingId: payload.bookingId ?? null,
      stopType: payload.stopType,
      status: payload.status,
      actualArrival: payload.actualArrival ?? null,
      actualDeparture: payload.actualDeparture ?? null,
      timestamp: payload.timestamp || new Date().toISOString(),
    };
    this.server.to(`trip:${payload.tripId}`).emit('stop:status', eventData);
    if (payload.nextLeg) {
      this.server
        .to(`driver:trip:${payload.tripId}`)
        .emit('driver:next_leg', payload.nextLeg);
    }
  }

  /**
   * Broadcast cập nhật trạng thái chuyến (`trip:status`)
   */
  broadcastTripStatus(tripId: number, status: string) {
    if (!this.server) return;
    this.server.to(`trip:${tripId}`).emit('trip:status', {
      tripId,
      status,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Broadcast sự kiện chuyến đi đã chốt lịch đón khách (Freeze T-24h hoặc tài xế chốt thủ công)
   */
  broadcastTripFrozen(tripId: number, frozenAt?: string) {
    if (!this.server) return;
    this.server.to(`trip:${tripId}`).emit('trip:frozen', {
      tripId,
      isFrozen: true,
      frozenAt: frozenAt || new Date().toISOString(),
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Artifact 4 & 5: Broadcast cảnh báo tài xế báo trễ giờ tới toàn bộ hành khách trên chuyến
   */
  broadcastTripDelay(
    tripId: number,
    payload: {
      delayMinutes: number;
      reason?: string;
      reportedAt?: string;
    },
  ) {
    if (!this.server) return;
    const nowIso = payload.reportedAt || new Date().toISOString();
    this.server.to(`trip:${tripId}`).emit('trip:delayed', {
      tripId,
      delayMinutes: payload.delayMinutes,
      reason: payload.reason || 'Tài xế thông báo xe di chuyển chậm hơn dự kiến',
      reportedAt: nowIso,
      timestamp: nowIso,
    });
  }

  // ===========================================================================
  // PRIVATE AUTH HELPERS
  // ===========================================================================

  private extractTokenFromHandshake(client: Socket): string | null {
    const authToken = client.handshake?.auth?.token;
    if (typeof authToken === 'string' && authToken.trim().length > 0) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }

    const authHeader = client.handshake?.headers?.authorization;
    if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
      return authHeader.replace(/^Bearer\s+/i, '').trim();
    }

    const queryToken = client.handshake?.query?.token;
    if (typeof queryToken === 'string' && queryToken.trim().length > 0) {
      return queryToken.replace(/^Bearer\s+/i, '').trim();
    }

    return null;
  }

  private async verifyHandshakeToken(
    token: string,
  ): Promise<AuthenticatedSocketUser | null> {
    if (this.jwtService) {
      try {
        const secret =
          this.configService?.get<string>('JWT_SECRET') || process.env.JWT_SECRET;
        const decoded: any = await this.jwtService.verifyAsync(
          token,
          secret ? { secret } : undefined,
        );
        if (!decoded) return null;

        const userId = Number(decoded.userId ?? decoded.sub);
        let driverId: number | null = decoded.driverId
          ? Number(decoded.driverId)
          : null;
        let role: string = decoded.role || 'PASSENGER';

        if (this.prisma && userId && !driverId && role === 'DRIVER') {
          const driver = await this.prisma.driver.findUnique({
            where: { userId },
            select: { id: true },
          });
          driverId = driver?.id ?? null;
        }

        if (!userId || Number.isNaN(userId)) {
          return null;
        }

        return {
          userId,
          accountId: decoded.accountId ? Number(decoded.accountId) : undefined,
          role,
          driverId,
          phone: decoded.phone,
        };
      } catch {
        return null;
      }
    }

    return null;
  }
}
