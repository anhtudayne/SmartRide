import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { GeoService } from './geo.service.js';
import { GeoController } from './geo.controller.js';
import { EnRouteMeetingPointService } from './en-route-meeting-point.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [GeoController],
  providers: [GeoService, EnRouteMeetingPointService],
  exports: [GeoService, EnRouteMeetingPointService],
})
export class GeoModule {}
