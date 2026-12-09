import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsIn,
  IsBoolean,
  Min,
  Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class DriverLocationDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  tripId: number;

  @ApiProperty({ example: 15.1205 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat: number;

  @ApiProperty({ example: 108.7924 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng: number;

  @ApiPropertyOptional({ example: 45.5, description: 'Vận tốc hiện tại (km/h)' })
  @IsOptional()
  @IsNumber()
  speed?: number;

  @ApiPropertyOptional({ example: 85.0, description: 'Góc hướng xe (0 - 360 độ)' })
  @IsOptional()
  @IsNumber()
  heading?: number;

  @ApiPropertyOptional({ example: '2026-11-07T10:15:30.000Z' })
  @IsOptional()
  @IsString()
  timestamp?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'Cờ đánh dấu điểm GPS đến từ chế độ Test Simulator (không ghi đè lịch sử vận hành thật)',
  })
  @IsOptional()
  @IsBoolean()
  isSimulated?: boolean;
}

export class DriverStopStatusDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  tripId: number;

  @ApiProperty({ example: 2 })
  @IsInt()
  stopId: number;

  @ApiProperty({ enum: ['ARRIVED', 'COMPLETED', 'SKIPPED'], example: 'ARRIVED' })
  @IsIn(['ARRIVED', 'COMPLETED', 'SKIPPED'])
  status: 'ARRIVED' | 'COMPLETED' | 'SKIPPED';

  @ApiPropertyOptional({ example: 'Đã đón khách thành công' })
  @IsOptional()
  @IsString()
  note?: string;

  @ApiPropertyOptional({ example: '2026-11-07T10:18:00.000Z' })
  @IsOptional()
  @IsString()
  timestamp?: string;
}

export class TripSubscribeDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  tripId: number;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsInt()
  bookingId?: number;
}

export class TripUnsubscribeDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  tripId: number;
}

