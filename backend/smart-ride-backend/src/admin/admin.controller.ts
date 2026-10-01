import {
  Controller,
  Get,
  Patch,
  Body,
  Param,
  Query,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { AdminService } from './admin.service.js';
import { VerifyDriverDto } from './dto/verify-driver.dto.js';
import { CurrentUser, Roles } from '../common/decorators/index.js';
import { Role } from '@prisma/client';

@ApiTags('Admin')
@ApiBearerAuth('access-token')
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Patch('verifications/:id')
  @ApiOperation({ summary: 'Duyệt/từ chối hồ sơ tài xế' })
  @ApiResponse({ status: 200, description: 'Đã cập nhật trạng thái' })
  @ApiResponse({ status: 400, description: 'Hồ sơ đã được xử lý' })
  verify(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') userId: number,
    @Body() dto: VerifyDriverDto,
  ) {
    return this.adminService.verifyDriver(id, userId, dto);
  }

  @Get('verifications/pending')
  @ApiOperation({ summary: 'Danh sách hồ sơ chờ duyệt' })
  @ApiResponse({ status: 200, description: 'Danh sách pending' })
  getPending() {
    return this.adminService.getPendingVerifications();
  }

  @Get('users')
  @ApiOperation({ summary: 'Danh sách người dùng (phân trang)' })
  @ApiResponse({ status: 200, description: 'Danh sách users' })
  getUsers(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.adminService.getAllUsers(page, limit);
  }
}
