import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TrackingGateway } from './tracking.gateway.js';
import { TrackingService } from './tracking.service.js';
import { RealtimeEtaService } from './realtime-eta.service.js';
import { LocationLoggerService } from './location-logger.service.js';
import { RoutingModule } from '../core-algorithm/routing/routing.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET', 'smartride-dev-secret'),
      }),
    }),
    RoutingModule,
    NotificationsModule,
  ],
  providers: [
    TrackingGateway,
    TrackingService,
    RealtimeEtaService,
    LocationLoggerService,
  ],
  exports: [
    TrackingGateway,
    TrackingService,
    RealtimeEtaService,
    LocationLoggerService,
  ],
})
export class TrackingModule {}
