import {
  Controller,
  Get,
  Patch,
  Post,
  Body,
  Param,
  Query,
  ParseIntPipe,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiConsumes,
} from '@nestjs/swagger';
import { AdminService } from './admin.service.js';
import { VerifyDriverDto } from './dto/verify-driver.dto.js';
import { OnboardDriverDto } from './dto/onboard-driver.dto.js';
import { CurrentUser, Roles } from '../common/decorators/index.js';
import { Role, AccountStatus, DocumentType, WithdrawalStatus, RefundStatus } from '@prisma/client';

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
  @ApiOperation({ summary: 'Danh sách người dùng (phân trang, tìm kiếm)' })
  @ApiResponse({ status: 200, description: 'Danh sách users' })
  getUsers(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
  ) {
    return this.adminService.getAllUsers(page ? Number(page) : 1, limit ? Number(limit) : 20, search);
  }

  @Get('drivers')
  @ApiOperation({ summary: 'Danh sách tài xế đối tác (phân trang, tìm kiếm)' })
  @ApiResponse({ status: 200, description: 'Danh sách đối tác tài xế' })
  getDrivers(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
  ) {
    return this.adminService.getAllDrivers(page ? Number(page) : 1, limit ? Number(limit) : 20, search);
  }

  @Patch('drivers/:userId/revoke')
  @ApiOperation({ summary: 'Loại bỏ tư cách tài xế (chuyển về hành khách thường)' })
  @ApiResponse({ status: 200, description: 'Đã loại bỏ tư cách tài xế thành công' })
  revokeDriver(@Param('userId', ParseIntPipe) userId: number) {
    return this.adminService.revokeDriverRole(userId);
  }

  @Patch('drivers/:userId/status')
  @ApiOperation({ summary: 'Khoá / Mở khoá tài khoản tài xế' })
  @ApiResponse({ status: 200, description: 'Đã cập nhật trạng thái' })
  updateDriverStatus(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() body: { status: AccountStatus },
  ) {
    return this.adminService.updateDriverStatus(userId, body.status);
  }

  @Post('drivers/:userId/wallet/transfer')
  @ApiOperation({ summary: 'Nạp tiền ví demo cho tài xế từ Admin Web' })
  @ApiResponse({ status: 200, description: 'Đã nạp tiền ví thành công' })
  transferWallet(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() body: { amount: number; note: string },
  ) {
    return this.adminService.transferToDriverWallet(userId, Number(body.amount), body.note);
  }

  @Get('drivers/:driverId/documents')
  @ApiOperation({ summary: 'Lấy danh sách giấy tờ của một tài xế' })
  @ApiResponse({ status: 200, description: 'Danh sách giấy tờ' })
  getDriverDocuments(@Param('driverId', ParseIntPipe) driverId: number) {
    return this.adminService.getDriverDocuments(driverId);
  }

  @Post('drivers/:driverId/documents')
  @ApiOperation({ summary: 'Admin tiếp nhận & nộp giấy tờ trực tiếp cho tài xế' })
  @ApiResponse({ status: 201, description: 'Nộp & xác thực giấy tờ thành công' })
  saveDriverDocument(
    @Param('driverId', ParseIntPipe) driverId: number,
    @CurrentUser('userId') adminUserId: number,
    @Body()
    body: {
      documentType: DocumentType;
      documentNumber: string;
      imageFrontUrl: string;
      imageBackUrl: string;
      expiryDate?: string;
    },
  ) {
    return this.adminService.saveDriverDocumentByAdmin(driverId, adminUserId, body);
  }

  @Post('drivers/onboard')
  @ApiOperation({ summary: 'Admin tiếp nhận hồ sơ trực tiếp & nâng cấp/đăng ký tài xế' })
  @ApiResponse({ status: 201, description: 'Đăng ký và duyệt hồ sơ thành công' })
  onboardDriver(
    @CurrentUser('userId') adminUserId: number,
    @Body() dto: OnboardDriverDto,
  ) {
    return this.adminService.onboardDriver(adminUserId, dto);
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Admin tải ảnh giấy tờ lên Cloudinary' })
  @ApiResponse({ status: 200, description: 'Link ảnh Cloudinary' })
  uploadImage(@UploadedFile() file: Express.Multer.File) {
    return this.adminService.uploadAdminImage(file);
  }

  @Get('statistics')
  @ApiOperation({ summary: 'Lấy dữ liệu thống kê tổng quan cho Admin Dashboard' })
  @ApiResponse({ status: 200, description: 'Số liệu KPI, biểu đồ theo ngày, top tuyến đường & tài xế' })
  getStatistics(
    @Query('range') range?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.adminService.getStatistics({ range, from, to });
  }

  @Get('transactions')
  @ApiOperation({ summary: 'Lấy danh sách lịch sử giao dịch & doanh thu toàn hệ thống' })
  @ApiResponse({ status: 200, description: 'Danh sách giao dịch tài chính' })
  getFinancialTransactions(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    return this.adminService.getFinancialTransactions({
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 50,
      search,
      status,
    });
  }

  @Get('withdrawals')
  @ApiOperation({ summary: 'Lấy danh sách yêu cầu rút tiền của tài xế' })
  @ApiResponse({ status: 200, description: 'Danh sách yêu cầu rút tiền' })
  getWithdrawals(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('status') status?: WithdrawalStatus,
  ) {
    return this.adminService.getWithdrawalRequests({
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
      search,
      status,
    });
  }

  @Post('withdrawals/:id/confirm')
  @ApiOperation({ summary: 'Xác nhận chuyển khoản và trừ tiền ví tài xế' })
  @ApiResponse({ status: 200, description: 'Đã giải ngân và cập nhật ví thành công' })
  confirmWithdrawal(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') adminUserId: number,
    @Body() body: { transferRef?: string; note?: string },
  ) {
    return this.adminService.confirmWithdrawal(id, adminUserId, body);
  }

  @Post('withdrawals/:id/reject')
  @ApiOperation({ summary: 'Từ chối yêu cầu rút tiền' })
  @ApiResponse({ status: 200, description: 'Đã từ chối yêu cầu thành công' })
  rejectWithdrawal(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') adminUserId: number,
    @Body() body: { reason: string },
  ) {
    return this.adminService.rejectWithdrawal(id, adminUserId, body);
  }

  @Get('withdrawals/export-bulk')
  @ApiOperation({ summary: 'Xuất file CSV danh sách chuyển khoản hàng loạt (Bulk Transfer)' })
  @ApiResponse({ status: 200, description: 'Dữ liệu file bulk transfer' })
  exportBulkTransfer(@Query('status') status?: WithdrawalStatus) {
    return this.adminService.exportBulkTransfer(status || 'PENDING');
  }

  @Post('withdrawals/confirm-bulk-exported')
  @ApiOperation({ summary: 'Xác nhận đã chuyển khoản cho tất cả yêu cầu rút tiền đã xuất file Bulk Transfer trong ngày' })
  @ApiResponse({ status: 200, description: 'Kết quả xác nhận hàng loạt' })
  confirmBulkExportedWithdrawals(
    @CurrentUser('userId') adminUserId: number,
    @Body() body?: { date?: string },
  ) {
    return this.adminService.confirmBulkExportedWithdrawals(adminUserId, body?.date);
  }

  @Get('refunds')
  @ApiOperation({ summary: 'Lấy danh sách yêu cầu hoàn tiền của hành khách' })
  @ApiResponse({ status: 200, description: 'Danh sách yêu cầu hoàn tiền' })
  getRefunds(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('status') status?: RefundStatus,
  ) {
    return this.adminService.getRefundRequests({
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
      search,
      status,
    });
  }

  @Post('refunds/:id/confirm')
  @ApiOperation({ summary: 'Xác nhận chuyển khoản hoàn tiền cho hành khách' })
  @ApiResponse({ status: 200, description: 'Đã hoàn tiền thành công' })
  confirmRefund(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') adminUserId: number,
    @Body() body: { transferRef?: string; note?: string },
  ) {
    return this.adminService.confirmRefund(id, adminUserId, body);
  }

  @Post('refunds/:id/reject')
  @ApiOperation({ summary: 'Từ chối yêu cầu hoàn tiền' })
  @ApiResponse({ status: 200, description: 'Đã từ chối yêu cầu hoàn tiền' })
  rejectRefund(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') adminUserId: number,
    @Body() body: { reason: string },
  ) {
    return this.adminService.rejectRefund(id, adminUserId, body);
  }

  @Get('refunds/export-bulk')
  @ApiOperation({ summary: 'Xuất file CSV danh sách hoàn tiền hàng loạt' })
  @ApiResponse({ status: 200, description: 'Dữ liệu file bulk refund' })
  exportBulkRefunds(@Query('status') status?: RefundStatus) {
    return this.adminService.exportBulkRefunds(status || 'PENDING');
  }

  @Post('refunds/confirm-bulk-exported')
  @ApiOperation({ summary: 'Xác nhận đã chuyển khoản cho tất cả yêu cầu hoàn tiền đã xuất file Bulk Transfer trong ngày' })
  @ApiResponse({ status: 200, description: 'Kết quả xác nhận hàng loạt' })
  confirmBulkExportedRefunds(
    @CurrentUser('userId') adminUserId: number,
    @Body() body?: { date?: string },
  ) {
    return this.adminService.confirmBulkExportedRefunds(adminUserId, body?.date);
  }
}
