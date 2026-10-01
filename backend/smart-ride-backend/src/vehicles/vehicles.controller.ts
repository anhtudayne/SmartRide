import {
  Controller,
  Get,
  Post,
  Delete,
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
import { VehiclesService } from './vehicles.service.js';
import { CreateVehicleDto } from './dto/create-vehicle.dto.js';
import { CurrentUser, Roles } from '../common/decorators/index.js';
import { Role } from '@prisma/client';

@ApiTags('Vehicles')
@ApiBearerAuth('access-token')
@Roles(Role.DRIVER)
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehiclesService: VehiclesService) {}

  @Post()
  @ApiOperation({ summary: 'Thêm phương tiện mới' })
  @ApiResponse({ status: 201, description: 'Phương tiện đã được tạo' })
  create(
    @CurrentUser('driverId') driverId: number,
    @Body() dto: CreateVehicleDto,
  ) {
    return this.vehiclesService.create(driverId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Danh sách phương tiện của tài xế' })
  @ApiResponse({ status: 200, description: 'Danh sách phương tiện' })
  findAll(@CurrentUser('driverId') driverId: number) {
    return this.vehiclesService.findAllByDriver(driverId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết phương tiện' })
  @ApiResponse({ status: 200, description: 'Thông tin phương tiện' })
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.vehiclesService.findOne(id, driverId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xóa phương tiện (soft delete)' })
  @ApiResponse({ status: 200, description: 'Phương tiện đã bị ẩn' })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('driverId') driverId: number,
  ) {
    return this.vehiclesService.remove(id, driverId);
  }
}
