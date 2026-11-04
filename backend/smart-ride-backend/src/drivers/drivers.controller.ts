import { Controller, Post, Get, Body } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { DriversService } from './drivers.service.js';
import { RegisterDriverDto } from './dto/register-driver.dto.js';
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
}
