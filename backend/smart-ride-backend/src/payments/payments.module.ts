import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service.js';
import { PaymentsController } from './payments.controller.js';
import { PayosService } from './payos.service.js';
import { PayosController } from './payos.controller.js';

@Module({
  controllers: [PaymentsController, PayosController],
  providers: [PaymentsService, PayosService],
  exports: [PaymentsService, PayosService],
})
export class PaymentsModule {}
