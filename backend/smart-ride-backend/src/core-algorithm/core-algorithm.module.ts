import { Module } from '@nestjs/common';
import { SystemConfigModule } from './system-config/system-config.module.js';
import { PostgisModule } from './postgis/postgis.module.js';
import { GeoModule } from './geo/geo.module.js';
import { RoutingModule } from './routing/routing.module.js';
import { TripPublishModule } from './trip-publish/trip-publish.module.js';
import { OptimizationModule } from './optimization/optimization.module.js';
import { TripSearchModule } from './trip-search/trip-search.module.js';
import { BookingEngineModule } from './booking-engine/booking-engine.module.js';
import { SchedulerModule } from './scheduler/scheduler.module.js';

@Module({
  imports: [
    SystemConfigModule,
    PostgisModule,
    GeoModule,
    RoutingModule,
    TripPublishModule,
    OptimizationModule,
    TripSearchModule,
    BookingEngineModule,
    SchedulerModule,
  ],
  exports: [
    SystemConfigModule,
    PostgisModule,
    GeoModule,
    RoutingModule,
    TripPublishModule,
    OptimizationModule,
    TripSearchModule,
    BookingEngineModule,
    SchedulerModule,
  ],
})
export class CoreAlgorithmModule {}
