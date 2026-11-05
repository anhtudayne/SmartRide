import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { SystemConfigModule } from '../system-config/system-config.module.js';
import { RoutingModule } from '../routing/routing.module.js';
import { OptimizationModule } from '../optimization/optimization.module.js';
import { EtaCalculatorService } from './eta-calculator.service.js';
import { BookingEngineService } from './booking-engine.service.js';
import { BookingEngineController } from './booking-engine.controller.js';

@Module({
  imports: [
    PrismaModule,
    SystemConfigModule,
    RoutingModule,
    OptimizationModule,
  ],
  controllers: [BookingEngineController],
  providers: [EtaCalculatorService, BookingEngineService],
  exports: [EtaCalculatorService, BookingEngineService],
})
export class BookingEngineModule {}

