import { Module } from '@nestjs/common';
import { BookingsService } from './bookings.service.js';
import { BookingsController } from './bookings.controller.js';
import { BookingEngineModule } from '../core-algorithm/booking-engine/booking-engine.module.js';
import { SchedulerModule } from '../core-algorithm/scheduler/scheduler.module.js';

@Module({
  imports: [BookingEngineModule, SchedulerModule],
  controllers: [BookingsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
