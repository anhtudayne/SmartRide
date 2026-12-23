import {
  Controller,
  Post,
  Get,
  Body,
  HttpCode,
  HttpStatus,
  Query,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString } from 'class-validator';
import { PayosService } from './payos.service.js';
import { Public, CurrentUser, Roles } from '../common/decorators/index.js';
import { Role } from '@prisma/client';

export class CreateBookingPaymentDto {
  @ApiProperty({ description: 'ID của booking cần thanh toán', example: 8 })
  @IsNumber()
  bookingId: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  customReturnUrl?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  customCancelUrl?: string;
}

export class TestConfirmBookingPaymentDto {
  @ApiProperty({ description: 'Mã đơn PayOS cần xác nhận test', example: 266466530 })
  @IsNumber()
  orderCode: number;

  @ApiProperty({ required: false, description: 'ID booking tương ứng' })
  @IsOptional()
  @IsNumber()
  bookingId?: number;
}

@ApiTags('PayOS')
@Controller('payments')
export class PayosController {
  constructor(private readonly payosService: PayosService) {}

  @Roles(Role.PASSENGER, Role.DRIVER, Role.ADMIN)
  @ApiBearerAuth('access-token')
  @Post('booking/create-payment')
  @ApiOperation({ summary: 'Tạo liên kết thanh toán PayOS (VietQR) cho vé xe của hành khách' })
  @ApiResponse({ status: 201, description: 'Tạo link thanh toán vé xe thành công' })
  createBookingPayment(
    @CurrentUser('userId') userId: number,
    @Body() dto: CreateBookingPaymentDto,
  ) {
    return this.payosService.createBookingPaymentLink(
      dto.bookingId,
      userId,
      dto.customReturnUrl,
      dto.customCancelUrl,
    );
  }

  @Public()
  @Get('booking/status/:orderCode')
  @ApiOperation({ summary: 'Kiểm tra trạng thái thanh toán vé xe theo mã đơn PayOS' })
  @ApiResponse({ status: 200, description: 'Trạng thái thanh toán vé xe' })
  checkBookingStatus(@Param('orderCode', ParseIntPipe) orderCode: number) {
    return this.payosService.checkBookingPaymentStatus(orderCode);
  }

  @Roles(Role.PASSENGER, Role.DRIVER, Role.ADMIN)
  @ApiBearerAuth('access-token')
  @Post('booking/test-confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '[TEST] Xác nhận thanh toán vé xe không cần chuyển khoản thật (chỉ bật ở môi trường dev/test)' })
  @ApiResponse({ status: 200, description: 'Đã ghi nhận thanh toán thành công vào DB' })
  testConfirmBookingPayment(
    @CurrentUser('userId') userId: number,
    @CurrentUser('role') role: Role,
    @Body() dto: TestConfirmBookingPaymentDto,
  ) {
    return this.payosService.simulateTestBookingPayment(
      dto.orderCode,
      dto.bookingId,
      { userId, role },
    );
  }

  @Roles(Role.PASSENGER, Role.DRIVER, Role.ADMIN)
  @ApiBearerAuth('access-token')
  @Get('booking/:bookingId')
  @ApiOperation({ summary: 'Lấy thông tin thanh toán của vé xe theo bookingId (yêu cầu đăng nhập đúng chủ vé/tài xế)' })
  getBookingPayment(
    @Param('bookingId', ParseIntPipe) bookingId: number,
    @CurrentUser('userId') userId: number,
    @CurrentUser('role') role: Role,
  ) {
    return this.payosService.getBookingPaymentInfo(bookingId, { userId, role });
  }

  @Public()
  @Post(['payos-webhook', 'payos/ipn'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Webhook / IPN nhận thông báo thanh toán từ PayOS' })
  @ApiResponse({ status: 200, description: 'Xác thực webhook thành công' })
  handleWebhook(@Body() webhookBody: any) {
    return this.payosService.handleWebhook(webhookBody);
  }

  @Public()
  @Get('return')
  @ApiOperation({ summary: 'Trang kết quả khi hoàn tất thanh toán PayOS' })
  handleReturn(
    @Query('orderCode') orderCode?: string,
    @Query('status') status?: string,
  ) {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>SmartRide — Thanh toán hoàn tất</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background: #F8FAF9; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 16px; }
            .card { background: #FFFFFF; border-radius: 16px; box-shadow: 0 4px 20px rgba(0,0,0,0.08); padding: 32px 24px; max-width: 400px; width: 100%; text-align: center; }
            .icon { width: 64px; height: 64px; border-radius: 32px; background: #E6F9F2; color: #00B37D; display: flex; align-items: center; justify-content: center; margin: 0 auto 16px; font-size: 32px; }
            h2 { color: #1E293B; margin: 0 0 8px; font-size: 20px; }
            p { color: #64748B; font-size: 14px; margin: 0 0 24px; line-height: 1.5; }
            .btn { display: inline-block; background: #00B37D; color: #FFFFFF; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold; font-size: 14px; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="icon">✓</div>
            <h2>Nạp tiền thành công!</h2>
            <p>Giao dịch #${orderCode || ''} đã được tiếp nhận. Bạn có thể quay lại ứng dụng SmartRide để tiếp tục hành trình.</p>
            <a href="smartride://driver/wallet" class="btn">Quay lại SmartRide</a>
          </div>
        </body>
      </html>
    `;
  }

  @Public()
  @Get('cancel')
  @ApiOperation({ summary: 'Trang kết quả khi hủy thanh toán PayOS' })
  handleCancel(@Query('orderCode') orderCode?: string) {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>SmartRide — Đã huỷ giao dịch</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background: #F8FAF9; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 16px; }
            .card { background: #FFFFFF; border-radius: 16px; box-shadow: 0 4px 20px rgba(0,0,0,0.08); padding: 32px 24px; max-width: 400px; width: 100%; text-align: center; }
            .icon { width: 64px; height: 64px; border-radius: 32px; background: #FEF2F2; color: #DC2626; display: flex; align-items: center; justify-content: center; margin: 0 auto 16px; font-size: 32px; }
            h2 { color: #1E293B; margin: 0 0 8px; font-size: 20px; }
            p { color: #64748B; font-size: 14px; margin: 0 0 24px; line-height: 1.5; }
            .btn { display: inline-block; background: #64748B; color: #FFFFFF; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold; font-size: 14px; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="icon">✕</div>
            <h2>Giao dịch đã được huỷ</h2>
            <p>Giao dịch nạp tiền #${orderCode || ''} chưa hoàn tất. Bạn có thể mở lại ứng dụng SmartRide để tạo giao dịch mới.</p>
            <a href="smartride://driver/wallet" class="btn">Quay lại SmartRide</a>
          </div>
        </body>
      </html>
    `;
  }
}

