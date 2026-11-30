import {
  Controller,
  Get,
  Post,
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
import { TripsService } from './trips.service.js';
import { CreateTripDto } from './dto/create-trip.dto.js';
import { UpdateTripDto } from './dto/update-trip.dto.js';
import { StartTripDto } from './dto/start-trip.dto.js';
import { UpdateStopStatusDto } from './dto/update-stop-status.dto.js';
import { CurrentUser, Roles } from '../common/decorators/index.js';
import { Role } from '@prisma/client';

@ApiTags('Trips')
@ApiBearerAuth('access-token')
@Controller(['trips', 'v1/trips'])
export class TripsController {
  constructor(private readonly tripsService: TripsService) {}

  @Post()
  @Roles(Role.DRIVER)
  @ApiOperation({ summary: 'UC-11: Đăng chuyến mới' })
  @ApiResponse({
    status: 201,
    description: 'Chuyến đã được đăng',
  })
  @ApiResponse({
    status: 403,
    description: 'Tài xế chưa được duyệt',
  })
  create(
    @CurrentUser('driverId') driverId: number,
    @Body() dto: CreateTripDto,
  ) {
    return this.tripsService.create(driverId, dto);
  }

  @Patch(':id')
  @Roles(Role.DRIVER)
  @ApiOperation({ summary: 'UC-11: Cập nhật chuyến' })
  @ApiResponse({ status: 200, description: 'Chuyến đã được cập nhật' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
    @Body() dto: UpdateTripDto,
  ) {
    return this.tripsService.update(id, driverId, dto);
  }

  @Patch(':id/start')
  @Roles(Role.DRIVER)
  @ApiOperation({
    summary: 'Sprint 6 (Task 6.4): Bắt đầu chuyến đi & khởi tạo Realtime Tracking',
  })
  @ApiResponse({ status: 200, description: 'Chuyến đi đã bắt đầu (IN_PROGRESS)' })
  startTripPatch(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
    @Body() dto?: StartTripDto,
  ) {
    return dto
      ? this.tripsService.startTrip(id, driverId, dto)
      : this.tripsService.startTrip(id, driverId);
  }

  @Post(':id/start')
  @Roles(Role.DRIVER)
  @ApiOperation({
    summary: 'UC-13 / Sprint 6 (Task 6.4 Alias): Bắt đầu chuyến đi',
  })
  @ApiResponse({ status: 200, description: 'Chuyến đi đã bắt đầu (IN_PROGRESS)' })
  startTrip(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
    @Body() dto?: StartTripDto,
  ) {
    return dto
      ? this.tripsService.startTrip(id, driverId, dto)
      : this.tripsService.startTrip(id, driverId);
  }

  @Patch(':id/complete')
  @Roles(Role.DRIVER)
  @ApiOperation({
    summary:
      'Sprint 6 (Task 6.5): Hoàn tất chuyến đi (hỗ trợ No-Show Deadlock Resolution)',
  })
  @ApiResponse({ status: 200, description: 'Chuyến đi đã hoàn thành (COMPLETED)' })
  completeTripPatch(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.tripsService.completeTrip(id, driverId);
  }

  @Post(':id/complete')
  @Roles(Role.DRIVER)
  @ApiOperation({
    summary: 'UC-13 / Sprint 6 (Task 6.5 Alias): Kết thúc chuyến đi',
  })
  @ApiResponse({ status: 200, description: 'Chuyến đi đã hoàn thành (COMPLETED)' })
  completeTrip(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.tripsService.completeTrip(id, driverId);
  }

  @Post(':id/reset-test')
  @Roles(Role.DRIVER)
  @ApiOperation({
    summary: 'Reset / Rollback chuyến đi về trạng thái ban đầu để kiểm thử Simulator',
  })
  @ApiResponse({ status: 200, description: 'Đã rollback chuyến đi để test lại' })
  resetTest(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.tripsService.resetTestTrip(id, driverId);
  }

  @Patch(':tripId/stops/:stopId/status')
  @Roles(Role.DRIVER, Role.ADMIN)
  @ApiOperation({
    summary:
      'Sprint 6 (Task 6.3): Cập nhật trạng thái điểm dừng (APPROACHING | ARRIVED | COMPLETED | SKIPPED)',
  })
  @ApiResponse({
    status: 200,
    description:
      'Cập nhật trạng thái điểm dừng thành công, trả về kèm nextStop và nextLeg polyline',
  })
  updateStopStatus(
    @Param('tripId', ParseIntPipe) tripId: number,
    @Param('stopId', ParseIntPipe) stopId: number,
    @CurrentUser('driverId') driverId: number,
    @Body() dto: UpdateStopStatusDto,
  ) {
    return this.tripsService.updateStopStatus(tripId, stopId, driverId, dto);
  }

  @Post(':tripId/stops/:stopId/status')
  @Roles(Role.DRIVER, Role.ADMIN)
  @ApiOperation({
    summary: 'Sprint 6 (Task 6.3 Alias): Cập nhật trạng thái điểm dừng',
  })
  updateStopStatusPost(
    @Param('tripId', ParseIntPipe) tripId: number,
    @Param('stopId', ParseIntPipe) stopId: number,
    @CurrentUser('driverId') driverId: number,
    @Body() dto: UpdateStopStatusDto,
  ) {
    return this.tripsService.updateStopStatus(tripId, stopId, driverId, dto);
  }

  @Get(':id/tracking-overview')
  @ApiOperation({
    summary:
      'Sprint 6 (Section D.4): Tải trạng thái tracking tức thì (Tự động lọc bảo mật riêng tư theo Role PASSENGER / DRIVER)',
  })
  @ApiResponse({
    status: 200,
    description: 'Trạng thái tracking hiện tại của chuyến đi',
  })
  getTrackingOverview(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') userId: number,
    @CurrentUser('role') role: string,
    @CurrentUser('driverId') driverId?: number,
    @Query('bookingId') bookingId?: string,
  ) {
    const parsedBookingId =
      bookingId && !Number.isNaN(Number(bookingId))
        ? Number(bookingId)
        : undefined;
    return this.tripsService.getTrackingOverview(id, {
      userId,
      role,
      driverId,
      bookingId: parsedBookingId,
    });
  }

  @Get(':id/location-history')
  @Roles(Role.DRIVER, Role.ADMIN)
  @ApiOperation({
    summary: 'Sprint 6 (Task 6.6): Lấy lịch sử vị trí GPS của chuyến đi',
  })
  getLocationHistory(@Param('id', ParseIntPipe) id: number) {
    return this.tripsService.getLocationHistory(id);
  }

  @Post(':id/freeze')
  @Roles(Role.DRIVER, Role.ADMIN)
  @ApiOperation({
    summary: 'Sprint 5 (Task 5.4): Chốt lịch cam kết (Freeze T-2h) cho chuyến đi',
  })
  @ApiResponse({
    status: 200,
    description:
      'Chuyến đi đã được chốt lịch cam kết (±10 phút) và gửi In-App Notification',
  })
  freezeTrip(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
    @CurrentUser('role') role: string,
  ) {
    return this.tripsService.freezeTrip(id, { driverId, role });
  }

  @Get('my-trips')
  @Roles(Role.DRIVER)
  @ApiOperation({ summary: 'Danh sách chuyến của tài xế' })
  @ApiResponse({ status: 200, description: 'Danh sách chuyến' })
  findMyTrips(@CurrentUser('driverId') driverId: number) {
    return this.tripsService.findByDriver(driverId);
  }

  @Get('popular-routes')
  @ApiOperation({ summary: 'Danh sách tuyến đường phổ biến từ dữ liệu thực tế' })
  @ApiResponse({ status: 200, description: 'Tuyến đường phổ biến' })
  getPopularRoutes() {
    return this.tripsService.getPopularRoutes();
  }

  @Get(':id/for-passenger')
  @ApiOperation({
    summary: 'UC-04: Chi tiết chuyến + matching info cho hành khách',
  })
  @ApiResponse({ status: 200, description: 'Chi tiết chuyến' })
  findOneForPassenger(@Param('id', ParseIntPipe) id: number) {
    return this.tripsService.findOneForPassenger(id);
  }

  @Get(':id/for-driver')
  @Roles(Role.DRIVER)
  @ApiOperation({
    summary:
      'Chi tiết chuyến đi cho Tài xế (bao gồm lộ trình 3 pha RouteStop tối ưu & danh sách hành khách)',
  })
  @ApiResponse({ status: 200, description: 'Chi tiết chuyến đi 3 pha của tài xế' })
  findOneForDriver(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.tripsService.findOneForDriver(id, driverId);
  }

  @Get(':id/dashboard')
  @Roles(Role.DRIVER)
  @ApiOperation({ summary: 'UC-14: Dashboard hiệu suất chuyến' })
  @ApiResponse({ status: 200, description: 'Thống kê chuyến' })
  getDashboard(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.tripsService.getDashboard(id, driverId);
  }
}
