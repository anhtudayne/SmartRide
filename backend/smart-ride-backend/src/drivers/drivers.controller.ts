import {
  Controller,
  Post,
  Get,
  Patch,
  Put,
  Param,
  Body,
  Query,
  Headers,
  ParseIntPipe,
  DefaultValuePipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiHeader,
  ApiQuery,
} from '@nestjs/swagger';
import { DriversService } from './drivers.service.js';
import { RegisterDriverDto, ApplyDriverDto } from './dto/index.js';
import { CurrentUser, Public, Roles } from '../common/decorators/index.js';
import { Role } from '@prisma/client';

@ApiTags('Drivers')
@Controller('drivers')
export class DriversController {
  constructor(private readonly driversService: DriversService) {}

  /**
   * Nộp hồ sơ ứng tuyển tài xế trực tuyến (Public không cần đăng nhập)
   */
  @Public()
  @Post('apply')
  @ApiOperation({
    summary: 'Nộp hồ sơ ứng tuyển làm tài xế đối tác (Public, tạo hồ sơ chờ Admin duyệt)',
  })
  @ApiResponse({
    status: 201,
    description: 'Hồ sơ đã được gửi thành công, đang chờ thẩm định',
  })
  @ApiResponse({
    status: 400,
    description: 'Số điện thoại hoặc Email đã được đăng ký',
  })
  apply(@Body() dto: ApplyDriverDto) {
    return this.driversService.apply(dto);
  }

  /**
   * UC-10: Đăng ký trở thành tài xế (User đã có tài khoản)
   */
  @Post('register')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'UC-10: Đăng ký trở thành tài xế cho user đã có tài khoản' })
  @ApiResponse({ status: 201, description: 'Đăng ký thành công, chờ Admin duyệt' })
  register(
    @CurrentUser('userId') userId: number,
    @Body() dto: RegisterDriverDto,
  ) {
    return this.driversService.register(userId, dto);
  }

  /**
   * Lấy hồ sơ tài xế của bản thân
   */
  @Get('me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Lấy hồ sơ tài xế của bản thân' })
  @ApiResponse({ status: 200, description: 'Thông tin tài xế chi tiết' })
  getDriverProfile(@CurrentUser('userId') userId: number) {
    return this.driversService.getDriverProfile(userId);
  }

  /**
   * Xem thông tin số dư ví
   */
  @Get('wallet')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Lấy thông tin ví và số dư khả dụng' })
  @ApiResponse({ status: 200, description: 'Số dư ví' })
  getWallet(@CurrentUser('userId') userId: number) {
    return this.driversService.getWallet(userId);
  }

  /**
   * Xem lịch sử giao dịch ví (Phân trang)
   */
  @Get('wallet/transactions')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Xem lịch sử biến động số dư ví (Phân trang)' })
  @ApiQuery({ name: 'page', required: false, example: 1 })
  @ApiQuery({ name: 'limit', required: false, example: 10 })
  getWalletTransactions(
    @CurrentUser('userId') userId: number,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
  ) {
    return this.driversService.getWalletTransactions(userId, page, limit);
  }

  /**
   * Nạp tiền vào ví (Chỉ kích hoạt ở môi trường DEV)
   */
  @Post('wallet/topup')
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Nạp tiền vào ví tài xế (Dev-only, có khóa dòng và Idempotency key)',
  })
  @ApiHeader({
    name: 'X-Idempotency-Key',
    required: false,
    description: 'Khóa UUIDv4 chống nạp trùng giao dịch',
  })
  topUpWallet(
    @CurrentUser('userId') userId: number,
    @Body('amount', ParseIntPipe) amount: number,
    @Headers('x-idempotency-key') idempotencyKey?: string,
  ) {
    return this.driversService.topUpWallet(userId, amount, idempotencyKey);
  }

  /**
   * Thống kê hiệu suất & Doanh thu 7 ngày (Múi giờ Asia/Ho_Chi_Minh)
   */
  @Get('statistics')
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Thống kê tổng quan và doanh thu 7 ngày gần nhất của tài xế',
  })
  @ApiResponse({ status: 200, description: 'Thống kê doanh thu theo ngày' })
  getStatistics(@CurrentUser('userId') userId: number) {
    return this.driversService.getStatistics(userId);
  }

  /**
   * Thống kê doanh thu theo từng ngày trong tháng
   */
  @Get('statistics/monthly')
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Thống kê doanh thu theo ngày trong một tháng cụ thể',
  })
  @ApiQuery({ name: 'year', required: false, example: new Date().getFullYear() })
  @ApiQuery({ name: 'month', required: false, example: new Date().getMonth() + 1 })
  @ApiResponse({ status: 200, description: 'Danh sách doanh thu theo từng ngày trong tháng' })
  getMonthlyStatistics(
    @CurrentUser('userId') userId: number,
    @Query('year', new DefaultValuePipe(new Date().getFullYear()), ParseIntPipe) year: number,
    @Query('month', new DefaultValuePipe(new Date().getMonth() + 1), ParseIntPipe) month: number,
  ) {
    return this.driversService.getMonthlyStatistics(userId, year, month);
  }

  /**
   * Cập nhật thông tin và hình ảnh phương tiện
   */
  @Patch('vehicle/:id')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Cập nhật thông tin và hình ảnh phương tiện' })
  updateVehicle(
    @CurrentUser('userId') userId: number,
    @Param('id', ParseIntPipe) vehicleId: number,
    @Body() dto: any,
  ) {
    return this.driversService.updateVehicle(userId, vehicleId, dto);
  }

  /**
   * Cập nhật hoặc tải lên giấy tờ lái xe (GPLX, CCCD)
   */
  @Put('documents')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Cập nhật hoặc tải lên giấy tờ lái xe' })
  updateDocument(
    @CurrentUser('userId') userId: number,
    @Body() dto: any,
  ) {
    return this.driversService.updateDocument(userId, dto);
  }
}
