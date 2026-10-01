import { Controller, Post, Body } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { RatingsService } from './ratings.service.js';
import { CreateRatingDto } from './dto/create-rating.dto.js';
import { CurrentUser } from '../common/decorators/index.js';

@ApiTags('Ratings')
@ApiBearerAuth('access-token')
@Controller('ratings')
export class RatingsController {
  constructor(private readonly ratingsService: RatingsService) {}

  @Post()
  @ApiOperation({
    summary: 'UC-08/UC-15: Đánh giá hai chiều (hành khách ↔ tài xế)',
  })
  @ApiResponse({ status: 201, description: 'Đánh giá đã được tạo' })
  @ApiResponse({
    status: 400,
    description: 'Chuyến chưa hoàn thành hoặc đã đánh giá rồi',
  })
  create(
    @CurrentUser('userId') userId: number,
    @Body() dto: CreateRatingDto,
  ) {
    return this.ratingsService.create(userId, dto);
  }
}
