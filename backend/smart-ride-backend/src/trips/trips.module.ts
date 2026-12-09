import { Module } from '@nestjs/common';
import { TripsService } from './trips.service.js';
import { TripsController } from './trips.controller.js';
import { DriversModule } from '../drivers/drivers.module.js';
import { SchedulerModule } from '../core-algorithm/scheduler/scheduler.module.js';
import { TrackingModule } from '../tracking/tracking.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RoutingModule } from '../core-algorithm/routing/routing.module.js';
import { SystemConfigModule } from '../core-algorithm/system-config/system-config.module.js';

@Module({
  imports: [
    DriversModule,
    SchedulerModule,
    TrackingModule,
    NotificationsModule,
    RoutingModule,
    SystemConfigModule,
  ],
  controllers: [TripsController],
  providers: [TripsService],
  exports: [TripsService],
})
export class TripsModule {}
