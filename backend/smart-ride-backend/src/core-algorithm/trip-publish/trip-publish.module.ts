import { Module } from '@nestjs/common';
import { TripPublishController } from './trip-publish.controller.js';
import { TripPublishService } from './trip-publish.service.js';
import { RouteCalculatorService } from './route-calculator.service.js';
import { PostgisModule } from '../postgis/postgis.module.js';
import { RoutingModule } from '../routing/routing.module.js';
import { SystemConfigModule } from '../system-config/system-config.module.js';
import { SchedulerModule } from '../scheduler/scheduler.module.js';
import { CloudinaryModule } from '../../common/cloudinary/cloudinary.module.js';

@Module({
  imports: [PostgisModule, RoutingModule, SystemConfigModule, SchedulerModule, CloudinaryModule],
  controllers: [TripPublishController],
  providers: [TripPublishService, RouteCalculatorService],
  exports: [TripPublishService, RouteCalculatorService],
})
export class TripPublishModule {}
