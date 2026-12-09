import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { SystemConfigModule } from '../system-config/system-config.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { RoutingModule } from '../routing/routing.module.js';
import { OptimizationModule } from '../optimization/optimization.module.js';
import { EtaCalculatorService } from './eta-calculator.service.js';
import { BookingEngineService } from './booking-engine.service.js';
import { BookingEngineController } from './booking-engine.controller.js';

@Module({
  imports: [
    PrismaModule,
    SystemConfigModule,
    GeoModule,
    RoutingModule,
    OptimizationModule,
    BullModule.registerQueue({ name: 'expire-booking' }),
  ],
  controllers: [BookingEngineController],
  providers: [EtaCalculatorService, BookingEngineService],
  exports: [EtaCalculatorService, BookingEngineService],
})
export class BookingEngineModule {}

