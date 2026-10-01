import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { TrackingService } from './tracking.service.js';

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

  constructor(private readonly trackingService: TrackingService) {}

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  /**
   * UC-07: Tài xế gửi vị trí realtime
   */
  @SubscribeMessage('driver:location')
  async handleDriverLocation(
    @MessageBody()
    data: {
      tripId: number;
      lat: number;
      lng: number;
      speed?: number;
      heading?: number;
    },
    @ConnectedSocket() client: Socket,
  ) {
    await this.trackingService.updateDriverLocation(
      data.tripId,
      data.lat,
      data.lng,
      data.speed,
      data.heading,
    );

    // Broadcast vị trí tới tất cả client đang theo dõi chuyến này
    this.server.to(`trip:${data.tripId}`).emit('driver:location', {
      tripId: data.tripId,
      lat: data.lat,
      lng: data.lng,
      speed: data.speed,
      heading: data.heading,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Hành khách subscribe theo dõi chuyến
   */
  @SubscribeMessage('trip:subscribe')
  async handleSubscribe(
    @MessageBody() data: { tripId: number },
    @ConnectedSocket() client: Socket,
  ) {
    client.join(`trip:${data.tripId}`);
    this.logger.log(
      `Client ${client.id} subscribed to trip ${data.tripId}`,
    );

    // Gửi vị trí hiện tại nếu có
    const location = await this.trackingService.getLatestLocation(
      data.tripId,
    );
    if (location) {
      client.emit('driver:location', {
        tripId: data.tripId,
        ...location,
      });
    }
  }

  /**
   * Unsubscribe
   */
  @SubscribeMessage('trip:unsubscribe')
  handleUnsubscribe(
    @MessageBody() data: { tripId: number },
    @ConnectedSocket() client: Socket,
  ) {
    client.leave(`trip:${data.tripId}`);
    this.logger.log(
      `Client ${client.id} unsubscribed from trip ${data.tripId}`,
    );
  }

  /**
   * Broadcast cập nhật trạng thái chuyến
   */
  broadcastTripStatus(tripId: number, status: string) {
    this.server.to(`trip:${tripId}`).emit('trip:status', {
      tripId,
      status,
      timestamp: new Date().toISOString(),
    });
  }
}
