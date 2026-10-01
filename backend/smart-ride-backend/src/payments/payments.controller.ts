import { Controller, Post, Param, ParseIntPipe } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { PaymentsService } from './payments.service.js';
import { CurrentUser, Roles } from '../common/decorators/index.js';
import { Role } from '@prisma/client';

@ApiTags('Payments')
@ApiBearerAuth('access-token')
@Controller('bookings')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post(':id/pay')
  @Roles(Role.PASSENGER)
  @ApiOperation({ summary: 'UC-05: Thanh toán booking' })
  @ApiResponse({ status: 200, description: 'Thanh toán thành công' })
  @ApiResponse({ status: 400, description: 'Thanh toán thất bại' })
  pay(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') userId: number,
  ) {
    return this.paymentsService.pay(id, userId);
  }
}
