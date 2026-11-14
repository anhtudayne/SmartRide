/**
 * DTO — Route Options
 *
 * Tài xế gửi điểm đi, điểm đến, thời gian khởi hành
 * → BE gọi VietMap Route v4 (alternative=false) → trả DUY NHẤT 1 tuyến tối ưu nhất
 */

import { IsNumber, IsOptional, IsDateString, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class RouteOptionsRequestDto {
  @IsNumber()
  @Min(-90)
  @Max(90)
  originLat: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  originLng: number;

  @IsNumber()
  @Min(-90)
  @Max(90)
  destinationLat: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  destinationLng: number;

  @IsOptional()
  @IsDateString()
  departureTime?: string;
}

export class RouteOptionItemDto {
  routeIndex: number;
  polyline: string; // encoded polyline
  distanceM: number;
  durationSec: number;
  hasToll: boolean;
  hasCongestion: boolean;

  @IsOptional()
  @IsNumber()
  tollCost?: number;
}

export class RouteOptionsResponseDto {
  routes: RouteOptionItemDto[];
}
