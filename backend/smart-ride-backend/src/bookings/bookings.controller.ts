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
import { BookingsService } from './bookings.service.js';
import {
  CreateBookingDto,
  UpdatePickupPointDto,
  CancelBookingDto,
} from './dto/booking.dto.js';
import { CurrentUser, Roles } from '../common/decorators/index.js';
import { Role } from '@prisma/client';

@ApiTags('Bookings')
@ApiBearerAuth('access-token')
@Controller(['bookings', 'v1/bookings'])
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @Roles(Role.PASSENGER, Role.DRIVER)
  @ApiOperation({ summary: 'UC-05: Đặt chỗ trên chuyến' })
  @ApiResponse({ status: 201, description: 'Booking đã được tạo' })
  @ApiResponse({
    status: 400,
    description: 'Không đủ ghế hoặc chuyến không mở',
  })
  create(
    @CurrentUser('userId') userId: number,
    @Body() dto: CreateBookingDto,
  ) {
    return this.bookingsService.create(userId, dto);
  }

  @Get('me')
  @ApiOperation({ summary: 'UC-09: Danh sách booking của tôi' })
  @ApiResponse({ status: 200, description: 'Danh sách booking' })
  findMyBookings(@CurrentUser('userId') userId: number) {
    return this.bookingsService.findByPassenger(userId);
  }

  @Patch(':id/pickup-point')
  @Roles(Role.PASSENGER, Role.DRIVER)
  @ApiOperation({ summary: 'UC-03: Cập nhật điểm đón' })
  @ApiResponse({ status: 200, description: 'Điểm đón đã được cập nhật' })
  updatePickupPoint(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') userId: number,
    @Body() dto: UpdatePickupPointDto,
  ) {
    return this.bookingsService.updatePickupPoint(id, userId, dto);
  }

  @Post(':id/cancel')
  @Roles(Role.PASSENGER, Role.DRIVER)
  @ApiOperation({ summary: 'UC-09: Huỷ booking (áp policy hoàn tiền)' })
  @ApiResponse({
    status: 200,
    description: 'Booking đã huỷ, thông tin hoàn tiền',
  })
  cancel(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') userId: number,
    @Body() dto: CancelBookingDto,
  ) {
    return this.bookingsService.cancel(id, userId, dto);
  }

  @Post(':id/pickup-confirm')
  @Roles(Role.DRIVER)
  @ApiOperation({ summary: 'UC-13: Xác nhận đã đón khách' })
  @ApiResponse({ status: 200, description: 'Đã xác nhận đón khách' })
  confirmPickup(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.bookingsService.confirmPickup(id, driverId);
  }

  @Post(':id/accept')
  @Roles(Role.DRIVER)
  @ApiOperation({
    summary: 'UC-12: Tài xế chấp nhận booking (Deprecated - Chỉ hỗ trợ AUTO_ACCEPT)',
    deprecated: true,
  })
  @ApiResponse({ status: 400, description: 'Luồng duyệt thủ công đã bị bãi bỏ' })
  accept(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.bookingsService.acceptBooking(id, driverId);
  }

  @Post(':id/reject')
  @Roles(Role.DRIVER)
  @ApiOperation({
    summary: 'UC-12: Tài xế từ chối booking (Deprecated - Chỉ hỗ trợ AUTO_ACCEPT)',
    deprecated: true,
  })
  @ApiResponse({ status: 400, description: 'Luồng duyệt thủ công đã bị bãi bỏ' })
  reject(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.bookingsService.rejectBooking(id, driverId);
  }
}
