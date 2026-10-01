import { Module } from '@nestjs/common';
import { TrackingGateway } from './tracking.gateway.js';
import { TrackingService } from './tracking.service.js';

@Module({
  providers: [TrackingGateway, TrackingService],
  exports: [TrackingService],
})
export class TrackingModule {}
