import {
  Controller,
  Post,
  Patch,
  Body,
  Param,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CurrentUser, Roles } from '../../common/decorators/index.js';
import { BookingEngineService } from './booking-engine.service.js';
import {
  CreateBookingEngineDto,
  CancelBookingEngineDto,
} from './dto/create-booking.dto.js';

@ApiTags('Booking Engine (Sprint 4 - v1)')
@ApiBearerAuth('access-token')
@Controller('v1/bookings')
export class BookingEngineController {
  constructor(private readonly bookingEngineService: BookingEngineService) {}

  @Post()
  @Roles(Role.PASSENGER, Role.DRIVER)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Task 4.2 & 4.3: Đặt chỗ 100% AUTO_ACCEPT + Dynamic Re-optimization (Held-Karp 3 Pha)',
  })
  @ApiResponse({
    status: 201,
    description:
      'Booking được CONFIRMED ngay lập tức, lộ trình 3 pha và ETA được cập nhật động',
  })
  @ApiResponse({
    status: 400,
    description: 'Quá hạn cutoff 120 phút hoặc dữ liệu không hợp lệ',
  })
  @ApiResponse({
    status: 409,
    description:
      'TRIP_NOT_FEASIBLE (vi phạm ràng buộc C1..C6), TRIP_FROZEN hoặc hết ghế',
  })
  createBooking(
    @CurrentUser('userId') userId: number,
    @Body() dto: CreateBookingEngineDto,
  ) {
    return this.bookingEngineService.createBooking(userId, dto);
  }

  @Post(':id/cancel')
  @Roles(Role.PASSENGER, Role.DRIVER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Task 4.4: Huỷ đặt chỗ + Dynamic Re-optimization cho các hành khách còn lại',
  })
  @ApiResponse({
    status: 200,
    description:
      'Booking đã huỷ, hoàn trả ghế và tối ưu lại lộ trình cho khách còn lại',
  })
  cancelBookingPost(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') userId: number,
    @Body() dto: CancelBookingEngineDto,
  ) {
    return this.bookingEngineService.cancelBooking(id, userId, dto);
  }

  @Patch(':id/cancel')
  @Roles(Role.PASSENGER, Role.DRIVER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Task 4.4: Huỷ đặt chỗ (PATCH) + Dynamic Re-optimization cho các hành khách còn lại',
  })
  @ApiResponse({
    status: 200,
    description:
      'Booking đã huỷ, hoàn trả ghế và tối ưu lại lộ trình cho khách còn lại',
  })
  cancelBookingPatch(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') userId: number,
    @Body() dto: CancelBookingEngineDto,
  ) {
    return this.bookingEngineService.cancelBooking(id, userId, dto);
  }
}

