import { Controller, Post, Get, Body, Param, ParseIntPipe } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { TripRequestsService } from './trip-requests.service.js';
import {
  SearchTripsDto,
  CreateTripRequestDto,
} from './dto/trip-request.dto.js';
import { CurrentUser, Roles } from '../common/decorators/index.js';
import { Role } from '@prisma/client';

@ApiTags('Trip Requests')
@ApiBearerAuth('access-token')
@Controller('trip-requests')
export class TripRequestsController {
  constructor(private readonly tripRequestsService: TripRequestsService) {}

  @Post('search')
  @ApiOperation({
    summary:
      'UC-02: Tìm kiếm chuyến (kết quả matching, sort, cursor-based pagination)',
  })
  @ApiResponse({ status: 200, description: 'Kết quả tìm kiếm' })
  search(@Body() dto: SearchTripsDto) {
    return this.tripRequestsService.searchTrips(dto);
  }

  @Post()
  @Roles(Role.PASSENGER)
  @ApiOperation({
    summary: 'UC-06: Đăng yêu cầu tìm chuyến (khi không có kết quả phù hợp)',
  })
  @ApiResponse({ status: 201, description: 'Yêu cầu đã được tạo' })
  create(
    @CurrentUser('userId') userId: number,
    @Body() dto: CreateTripRequestDto,
  ) {
    return this.tripRequestsService.createRequest(userId, dto);
  }

  @Get('me')
  @ApiOperation({ summary: 'Danh sách yêu cầu của tôi' })
  @ApiResponse({ status: 200, description: 'Danh sách yêu cầu' })
  findMyRequests(@CurrentUser('userId') userId: number) {
    return this.tripRequestsService.findByPassenger(userId);
  }

  @Get('trip/:tripId/incoming')
  @Roles(Role.DRIVER)
  @ApiOperation({
    summary: 'UC-12: Danh sách yêu cầu ghép khách cho chuyến',
  })
  @ApiResponse({ status: 200, description: 'Danh sách yêu cầu' })
  findIncoming(@Param('tripId', ParseIntPipe) tripId: number) {
    return this.tripRequestsService.findIncomingForTrip(tripId);
  }
}
