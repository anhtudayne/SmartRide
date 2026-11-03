import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { TripSearchService } from './trip-search.service.js';
import { SearchTripDto, TripSearchResponseDto } from './dto/search-trip.dto.js';

@Controller(['v1/trips', 'api/v1/trips'])
export class TripSearchController {
  constructor(private readonly tripSearchService: TripSearchService) {}

  /**
   * API Tìm kiếm chuyến đi — Phễu 4 tầng + Seat-weighted Held-Karp
   * POST /api/v1/trips/search
   */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async searchTrips(
    @Body() searchTripDto: SearchTripDto,
  ): Promise<TripSearchResponseDto> {
    return this.tripSearchService.searchTrips(searchTripDto);
  }
}
