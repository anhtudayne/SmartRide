import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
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
import { CurrentUser, Roles } from '../common/decorators/index.js';
import { Role } from '@prisma/client';

@ApiTags('Trips')
@ApiBearerAuth('access-token')
@Controller('trips')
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

  @Post(':id/start')
  @Roles(Role.DRIVER)
  @ApiOperation({ summary: 'UC-13: Bắt đầu chuyến' })
  @ApiResponse({ status: 200, description: 'Chuyến đã bắt đầu' })
  startTrip(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.tripsService.startTrip(id, driverId);
  }

  @Post(':id/complete')
  @Roles(Role.DRIVER)
  @ApiOperation({ summary: 'UC-13: Kết thúc chuyến' })
  @ApiResponse({ status: 200, description: 'Chuyến đã hoàn thành' })
  completeTrip(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.tripsService.completeTrip(id, driverId);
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
