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
import { UploadModule } from './upload/upload.module.js';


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
        // Cloudinary
        CLOUDINARY_CLOUD_NAME: Joi.string().required(),
        CLOUDINARY_API_KEY: Joi.string().required(),
        CLOUDINARY_API_SECRET: Joi.string().required(),
        CLOUDINARY_FOLDER: Joi.string().default('smartride'),
        // Google OAuth
        GOOGLE_CLIENT_ID_WEB: Joi.string().allow('').optional(),
        GOOGLE_CLIENT_ID_ANDROID: Joi.string().allow('').optional(),
        GOOGLE_CLIENT_ID_IOS: Joi.string().allow('').optional(),
        GOOGLE_CLIENT_SECRET: Joi.string().allow('').optional(),
      }),
    }),

    // BullMQ for job queues
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('REDIS_HOST'),
          port: config.get<number>('REDIS_PORT'),
          password: config.get<string>('REDIS_PASSWORD'),
        },
      }),
    }),

    // Core modules
    PrismaModule,
    CommonModule,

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
    // Upload module — Cloudinary CDN (Public + Secure)
    UploadModule,
    AdminModule,
  ],
})

export class AppModule {}
