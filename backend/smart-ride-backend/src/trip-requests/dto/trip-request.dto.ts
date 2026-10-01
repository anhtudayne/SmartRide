import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsNumber,
  IsInt,
  IsDateString,
  IsOptional,
  IsEnum,
  Min,
} from 'class-validator';
import { RequestType } from '@prisma/client';

export class SearchTripsDto {
  @ApiProperty({ example: 'TP.HCM' })
  @IsString()
  @IsNotEmpty()
  originAddress: string;

  @ApiProperty({ example: 10.8231 })
  @IsNumber()
  originLat: number;

  @ApiProperty({ example: 106.6297 })
  @IsNumber()
  originLng: number;

  @ApiProperty({ example: 'Đà Lạt' })
  @IsString()
  @IsNotEmpty()
  destinationAddress: string;

  @ApiProperty({ example: 11.9465 })
  @IsNumber()
  destinationLat: number;

  @ApiProperty({ example: 108.4419 })
  @IsNumber()
  destinationLng: number;

  @ApiProperty({ example: '2026-10-05' })
  @IsDateString()
  preferredDate: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  passengerCount: number;

  @ApiPropertyOptional({ example: 100000 })
  @IsOptional()
  @IsNumber()
  priceRangeMin?: number;

  @ApiPropertyOptional({ example: 300000 })
  @IsOptional()
  @IsNumber()
  priceRangeMax?: number;

  @ApiPropertyOptional({
    enum: ['price', 'departure', 'bestMatch'],
    default: 'bestMatch',
  })
  @IsOptional()
  @IsString()
  sortBy?: 'price' | 'departure' | 'bestMatch';

  @ApiPropertyOptional({ description: 'Cursor cho phân trang' })
  @IsOptional()
  @IsInt()
  cursor?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  limit?: number;
}

export class CreateTripRequestDto {
  @ApiProperty({ enum: RequestType, example: RequestType.SHARED })
  @IsEnum(RequestType)
  requestType: RequestType;

  @ApiProperty({ example: 'Bến xe Miền Đông' })
  @IsString()
  @IsNotEmpty()
  originAddress: string;

  @ApiProperty({ example: 10.8231 })
  @IsNumber()
  originLat: number;

  @ApiProperty({ example: 106.6297 })
  @IsNumber()
  originLng: number;

  @ApiProperty({ example: 'Đà Lạt' })
  @IsString()
  @IsNotEmpty()
  destinationAddress: string;

  @ApiProperty({ example: 11.9465 })
  @IsNumber()
  destinationLat: number;

  @ApiProperty({ example: 108.4419 })
  @IsNumber()
  destinationLng: number;

  @ApiProperty({ example: '2026-10-05' })
  @IsDateString()
  preferredDate: string;

  @ApiPropertyOptional({ example: '08:00:00' })
  @IsOptional()
  @IsString()
  timeWindowStart?: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  passengerCount: number;

  @ApiProperty({ example: 100000 })
  @IsNumber()
  @Min(0)
  priceRangeMin: number;

  @ApiProperty({ example: 300000 })
  @IsNumber()
  @Min(0)
  priceRangeMax: number;
}
