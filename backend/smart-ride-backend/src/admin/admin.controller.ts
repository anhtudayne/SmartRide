import {
  Controller,
  Get,
  Patch,
  Post,
  Body,
  Param,
  Query,
  ParseIntPipe,
  DefaultValuePipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { AdminService } from './admin.service.js';
import { VerifyDriverDto } from './dto/verify-driver.dto.js';
import { CurrentUser, Roles } from '../common/decorators/index.js';
import { Role, AccountStatus } from '@prisma/client';

@ApiTags('Admin')
@ApiBearerAuth('access-token')
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  /**
   * Duyệt hoặc từ chối từng giấy tờ / phương tiện của tài xế
   */
  @Patch('verifications/:id')
  @ApiOperation({
    summary: 'Duyệt/từ chối giấy tờ hoặc phương tiện của tài xế (Tự động kích hoạt khi đủ)',
  })
  @ApiResponse({ status: 200, description: 'Đã cập nhật trạng thái thẩm định' })
  verify(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') userId: number,
    @Body() dto: VerifyDriverDto,
  ) {
    return this.adminService.verifyDriver(id, userId, dto);
  }

  /**
   * Lấy danh sách hồ sơ giấy tờ & phương tiện đang chờ duyệt
   */
  @Get('verifications/pending')
  @ApiOperation({ summary: 'Lấy danh sách hồ sơ tài xế và phương tiện đang chờ duyệt (PENDING)' })
  @ApiResponse({ status: 200, description: 'Danh sách hồ sơ chờ duyệt' })
  getPending() {
    return this.adminService.getPendingVerifications();
  }

  /**
   * Danh sách tài xế (phân trang + lọc theo trạng thái)
   */
  @Get('drivers')
  @ApiOperation({ summary: 'Danh sách đối tác tài xế (Phân trang và lọc trạng thái)' })
  @ApiQuery({ name: 'page', required: false, example: 1 })
  @ApiQuery({ name: 'limit', required: false, example: 10 })
  @ApiQuery({ name: 'status', required: false, enum: AccountStatus })
  getDrivers(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
    @Query('status') status?: AccountStatus,
  ) {
    return this.adminService.getDrivers(page, limit, status);
  }

  /**
   * Khóa hoặc Mở khóa tài khoản tài xế
   */
  @Patch('drivers/:userId/status')
  @ApiOperation({ summary: 'Cập nhật trạng thái tài xế (ACTIVE / BANNED)' })
  @ApiResponse({ status: 200, description: 'Đã cập nhật trạng thái tài xế' })
  updateDriverStatus(
    @Param('userId', ParseIntPipe) userId: number,
    @Body('status') status: AccountStatus,
  ) {
    return this.adminService.updateDriverStatus(userId, status);
  }

  /**
   * Chuyển / Nạp tiền vào ví tài xế (Phục vụ Demo / Thử nghiệm nhanh)
   */
  @Post('drivers/:userId/wallet/transfer')
  @ApiOperation({ summary: '[DEMO] Chuyển tiền vào ví tài xế (Phục vụ demo nhanh)' })
  @ApiResponse({ status: 200, description: 'Đã nạp tiền vào ví tài xế thành công' })
  transferMoney(
    @Param('userId', ParseIntPipe) userId: number,
    @Body('amount', ParseIntPipe) amount: number,
    @Body('note') note?: string,
  ) {
    return this.adminService.transferMoneyToDriver(userId, amount, note);
  }

  /**
   * Danh sách tất cả người dùng trong hệ thống
   */
  @Get('users')
  @ApiOperation({ summary: 'Danh sách người dùng (phân trang)' })
  @ApiResponse({ status: 200, description: 'Danh sách users' })
  getUsers(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    return this.adminService.getAllUsers(page, limit);
  }
}
