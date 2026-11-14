import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';
import { BookingEngineModule } from '../booking-engine/booking-engine.module.js';
import { RoutingModule } from '../routing/routing.module.js';
import { FreezeTripProcessor } from './freeze-trip.processor.js';
import { RemindPassengerProcessor } from './remind-passenger.processor.js';
import { RemindDriverProcessor } from './remind-driver.processor.js';
import { SchedulerService } from './scheduler.service.js';

@Module({
  imports: [
    PrismaModule,
    NotificationsModule,
    BookingEngineModule,
    RoutingModule,
    BullModule.registerQueue(
      { name: 'freeze-trip' },
      { name: 'remind-driver' },
      { name: 'remind-passenger' },
    ),
  ],
  providers: [
    FreezeTripProcessor,
    RemindPassengerProcessor,
    RemindDriverProcessor,
    SchedulerService,
  ],
  exports: [
    FreezeTripProcessor,
    RemindPassengerProcessor,
    RemindDriverProcessor,
    SchedulerService,
  ],
})
export class SchedulerModule {}

