/**
 * TripPublishController — REST API endpoints cho tài xế đăng chuyến
 *
 * POST /api/v1/trips/route-options  → Lấy 1 tuyến tối ưu nhất theo VietMap
 * GET  /api/v1/trips/zone-preview   → Xem trước polygon vùng đón/trả
 * POST /api/v1/trips                → Tạo chuyến mới
 */

import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  HttpCode,
  HttpStatus,
  UsePipes,
  ValidationPipe,
  Logger,
  ParseIntPipe,
  ParseFloatPipe,
  DefaultValuePipe,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Public } from '../../common/decorators/public.decorator.js';
import { CurrentUser, Roles } from '../../common/decorators/index.js';
import { Role } from '@prisma/client';
import { TripPublishService } from './trip-publish.service.js';
import { CloudinaryService } from '../../common/cloudinary/cloudinary.service.js';
import { RouteOptionsRequestDto } from './dto/route-options.dto.js';
import { CreateTripDto } from './dto/create-trip.dto.js';

@Controller(['v1/trips', 'api/v1/trips'])
export class TripPublishController {
  private readonly logger = new Logger(TripPublishController.name);

  constructor(
    private readonly tripPublishService: TripPublishService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  /**
   * POST /api/v1/trips/route-options
   *
   * Tài xế gửi điểm đi/đến → nhận DUY NHẤT 1 tuyến tối ưu nhất theo VietMap (polyline, khoảng cách, thời gian)
   * FE sẽ decode polyline + vẽ lên SmartMapView
   */
  @Public()
  @Post('route-options')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getRouteOptions(@Body() dto: RouteOptionsRequestDto) {
    this.logger.log(
      `Route options: (${dto.originLat},${dto.originLng}) → (${dto.destinationLat},${dto.destinationLng})`,
    );
    const routes = await this.tripPublishService.getRouteOptions(dto);
    return { routes };
  }

  /**
   * GET /api/v1/trips/zone-preview?lat=...&lng=...&minutes=...&vehicle=car
   *
   * Tài xế xem trước vùng đón/trả (polygon GeoJSON) khi thay đổi slider T_A/T_B
   */
  @Public()
  @Get('zone-preview')
  async getZonePreview(
    @Query('lat', ParseFloatPipe) lat: number,
    @Query('lng', ParseFloatPipe) lng: number,
    @Query('minutes', ParseIntPipe) minutes: number,
    @Query('vehicle', new DefaultValuePipe('car')) vehicle: 'car' | 'motorcycle',
  ) {
    this.logger.log(`Zone preview: (${lat},${lng}), ${minutes}min, ${vehicle} (Mapbox Isochrone)`);
    return this.tripPublishService.getZonePreview(lat, lng, minutes, vehicle);
  }

  /**
   * POST /api/v1/trips
   *
   * Tạo chuyến mới (đăng chuyến) — chỉ dành cho tài xế đã xác thực JWT
   */
  @Post()
  @Roles(Role.DRIVER)
  @HttpCode(HttpStatus.CREATED)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async createTrip(
    @Body() dto: CreateTripDto,
    @CurrentUser('driverId') authDriverId?: number,
    @Query('driverId') queryDriverId?: string,
  ) {
    const driverId = authDriverId || (queryDriverId ? parseInt(queryDriverId, 10) : 0);
    this.logger.log(
      `Create trip: driver=${driverId}, vehicle=${dto.vehicleId}, ${dto.originAddress} → ${dto.destinationAddress}`,
    );
    return this.tripPublishService.createTrip(driverId, dto);
  }

  /**
   * POST /api/v1/trips/upload-image
   *
   * Tài xế tải lên ảnh giới thiệu xe / nội thất chuyến đi lên Cloudinary (tối đa 8MB)
   */
  @Post('upload-image')
  @Roles(Role.DRIVER)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  async uploadTripImage(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 8 * 1024 * 1024 }),
          new FileTypeValidator({ fileType: /(jpg|jpeg|png|webp|heic|heif)$/i }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    this.logger.log(`Uploading trip image to Cloudinary: ${file.originalname} (${file.size} bytes)`);
    const result = await this.cloudinaryService.uploadImage(file, 'smartride/trips', 1080);
    return {
      url: result.secure_url,
      publicId: result.public_id,
    };
  }
}
