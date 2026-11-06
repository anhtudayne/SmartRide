import { Controller, Post, Get, Body, Param, ParseIntPipe } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { DriversService } from './drivers.service.js';
import { RegisterDriverDto } from './dto/register-driver.dto.js';
import { CreateDriverDocumentDto } from './dto/create-driver-document.dto.js';
import { TopUpWalletDto } from './dto/top-up-wallet.dto.js';
import { CurrentUser } from '../common/decorators/index.js';

@ApiTags('Drivers')
@ApiBearerAuth('access-token')
@Controller('drivers')
export class DriversController {
  constructor(private readonly driversService: DriversService) {}

  @Post('register')
  @ApiOperation({ summary: 'UC-10: Đăng ký trở thành tài xế' })
  @ApiResponse({
    status: 201,
    description: 'Đăng ký thành công, chờ Admin duyệt',
  })
  @ApiResponse({
    status: 400,
    description: 'Đã đăng ký tài xế hoặc dữ liệu không hợp lệ',
  })
  register(
    @CurrentUser('userId') userId: number,
    @Body() dto: RegisterDriverDto,
  ) {
    return this.driversService.register(userId, dto);
  }

  @Get('me')
  @ApiOperation({ summary: 'Lấy hồ sơ tài xế của bản thân' })
  @ApiResponse({ status: 200, description: 'Thông tin tài xế' })
  @ApiResponse({ status: 404, description: 'Chưa đăng ký tài xế' })
  getDriverProfile(@CurrentUser('userId') userId: number) {
    return this.driversService.getDriverProfile(userId);
  }

  @Get('documents')
  @ApiOperation({ summary: 'Danh sách hồ sơ, giấy tờ lái xe' })
  @ApiResponse({ status: 200, description: 'Danh sách giấy tờ' })
  getDriverDocuments(@CurrentUser('userId') userId: number) {
    return this.driversService.getDriverDocuments(userId);
  }

  @Post('documents')
  @ApiOperation({ summary: 'Tải lên / Bổ sung giấy tờ lái xe' })
  @ApiResponse({ status: 201, description: 'Tải lên thành công, chờ duyệt' })
  addDriverDocument(
    @CurrentUser('userId') userId: number,
    @Body() dto: CreateDriverDocumentDto,
  ) {
    return this.driversService.addDriverDocument(userId, dto);
  }

  @Post('wallet/withdraw')
  @ApiOperation({ summary: 'Rút tiền từ ví tài xế' })
  @ApiResponse({ status: 201, description: 'Rút tiền thành công' })
  withdrawWallet(
    @CurrentUser('userId') userId: number,
    @Body() body: { amount: number; bankInfo?: string },
  ) {
    return this.driversService.withdrawFromWallet(
      userId,
      Number(body.amount),
      body.bankInfo,
    );
  }

  @Post('wallet/topup')
  @ApiOperation({ summary: 'Tạo liên kết nạp tiền ví tài xế qua PayOS (VietQR)' })
  @ApiResponse({ status: 201, description: 'Tạo link thanh toán thành công' })
  @ApiResponse({ status: 400, description: 'Số tiền nạp không hợp lệ' })
  topUpWallet(
    @CurrentUser('userId') userId: number,
    @Body() dto: TopUpWalletDto,
  ) {
    return this.driversService.topUpWallet(
      userId,
      dto.amount,
      dto.returnUrl,
      dto.cancelUrl,
    );
  }

  @Get('wallet/topup/status/:orderCode')
  @ApiOperation({ summary: 'Kiểm tra trạng thái nạp tiền ví theo mã đơn PayOS' })
  @ApiResponse({ status: 200, description: 'Trạng thái nạp tiền' })
  checkTopUpStatus(@Param('orderCode', ParseIntPipe) orderCode: number) {
    return this.driversService.checkTopUpStatus(orderCode);
  }
}
