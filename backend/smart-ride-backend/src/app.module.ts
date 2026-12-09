import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import Joi from 'joi';
import { PrismaModule } from './prisma/prisma.module.js';
import { CommonModule } from './common/common.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersModule } from './users/users.module.js';
import { DriversModule } from './drivers/drivers.module.js';
import { VehiclesModule } from './vehicles/vehicles.module.js';
import { TripsModule } from './trips/trips.module.js';
import { TripRequestsModule } from './trip-requests/trip-requests.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { RatingsModule } from './ratings/ratings.module.js';
import { TrackingModule } from './tracking/tracking.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { MatchingModule } from './matching/matching.module.js';
import { AdminModule } from './admin/admin.module.js';
import { CoreAlgorithmModule } from './core-algorithm/core-algorithm.module.js';
import { ChatModule } from './chat/chat.module.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [
    // Config with Joi validation
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: Joi.object({
        NODE_ENV: Joi.string()
          .valid('development', 'production', 'test')
          .default('development'),
        PORT: Joi.number().default(3000),
        DATABASE_URL: Joi.string().required(),
        REDIS_HOST: Joi.string().default('localhost'),
        REDIS_PORT: Joi.number().default(6379),
        REDIS_PASSWORD: Joi.string().allow('').optional(),
        JWT_SECRET: Joi.string().required(),
        JWT_ACCESS_EXPIRATION: Joi.string().default('15m'),
        JWT_REFRESH_EXPIRATION: Joi.string().default('7d'),
        OTP_EXPIRY_MINUTES: Joi.number().default(5),
        OTP_MAX_ATTEMPTS: Joi.number().default(5),
        OTP_LOCK_MINUTES: Joi.number().default(15),
        BOOKING_HOLD_MINUTES: Joi.number().default(10),
        RIDE_REQUEST_EXPIRY_HOURS: Joi.number().default(24),
        VIETMAP_API_KEY: Joi.string().allow('').optional(),
        VIETMAP_TILEMAP_KEY: Joi.string().allow('').optional(),
        OSRM_CAR_URL: Joi.string().default('http://localhost:5000'),
        MATRIX_PROVIDER: Joi.string().valid('osrm', 'vietmap').default('vietmap'),
        ROUTE_PROVIDER: Joi.string().valid('vietmap', 'osrm').default('vietmap'),
        GEO_PROVIDER: Joi.string().valid('vietmap').default('vietmap'),
        // Mail SMTP Config
        SMTP_HOST: Joi.string().default('smtp.gmail.com'),
        SMTP_USER: Joi.string().allow('').optional(),
        SMTP_PORT: Joi.number().default(465),
        SMTP_PASSWORD: Joi.string().allow('').optional(),
        EMAIL_FROM_ADDRESS: Joi.string().allow('').optional(),
        EMAIL_FROM_NAME: Joi.string().allow('').optional(),
      }),
    }),

    // BullMQ for job queues
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('REDIS_HOST', 'localhost'),
          port: config.get<number>('REDIS_PORT', 6379),
          password: config.get<string>('REDIS_PASSWORD') || undefined,
        },
      }),
    }),

    // Core modules
    PrismaModule,
    CommonModule,
    CoreAlgorithmModule,

    // Feature modules
    AuthModule,
    UsersModule,
    DriversModule,
    VehiclesModule,
    TripsModule,
    TripRequestsModule,
    BookingsModule,
    PaymentsModule,
    RatingsModule,
    TrackingModule,
    NotificationsModule,
    MatchingModule,
    AdminModule,
    ChatModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
