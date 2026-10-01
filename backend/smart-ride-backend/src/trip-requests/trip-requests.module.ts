import { Module } from '@nestjs/common';
import { TripRequestsService } from './trip-requests.service.js';
import { TripRequestsController } from './trip-requests.controller.js';
import { TripsModule } from '../trips/trips.module.js';

@Module({
  imports: [TripsModule],
  controllers: [TripRequestsController],
  providers: [TripRequestsService],
  exports: [TripRequestsService],
})
export class TripRequestsModule {}
