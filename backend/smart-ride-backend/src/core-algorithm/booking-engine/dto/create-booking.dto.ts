import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class BookingPointDto {
  @ApiProperty({ example: 15.1205 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @ApiProperty({ example: 108.7924 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;

  @ApiPropertyOptional({ example: 'Bến xe Quảng Ngãi' })
  @IsOptional()
  @IsString()
  address?: string;
}

/**
 * DTO Đặt chỗ trên chuyến — Hỗ trợ đồng thời cả định dạng lồng (pickup/dropoff object)
 * và định dạng phẳng (pickupLat/pickupLng/pickupAddress, passengerCount/seats) để tương thích 100% với Frontend.
 */
export class CreateBookingEngineDto {
  @ApiProperty({ example: 1, description: 'ID chuyến đi' })
  @IsInt()
  @IsNotEmpty()
  tripId!: number;

  @ApiPropertyOptional({ example: 2, description: 'Số ghế đặt (tương đương passengerCount)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(16)
  seats?: number;

  @ApiPropertyOptional({ example: 2, description: 'Số hành khách (tương đương seats)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(16)
  passengerCount?: number;

  @ApiPropertyOptional({ type: BookingPointDto, description: 'Toạ độ & địa chỉ đón (dạng object)' })
  @IsOptional()
  @ValidateNested()
  @Type(() => BookingPointDto)
  pickup?: BookingPointDto;

  @ApiPropertyOptional({ type: BookingPointDto, description: 'Toạ độ & địa chỉ trả (dạng object)' })
  @IsOptional()
  @ValidateNested()
  @Type(() => BookingPointDto)
  dropoff?: BookingPointDto;

  @ApiPropertyOptional({ example: '26 Bà Triệu, TP. Quảng Ngãi' })
  @IsOptional()
  @IsString()
  pickupAddress?: string;

  @ApiPropertyOptional({ example: 15.1205 })
  @IsOptional()
  @IsNumber()
  pickupLat?: number;

  @ApiPropertyOptional({ example: 108.7924 })
  @IsOptional()
  @IsNumber()
  pickupLng?: number;

  @ApiPropertyOptional({ example: 'Bến xe Trung tâm Đà Nẵng' })
  @IsOptional()
  @IsString()
  dropoffAddress?: string;

  @ApiPropertyOptional({ example: 16.0544 })
  @IsOptional()
  @IsNumber()
  dropoffLat?: number;

  @ApiPropertyOptional({ example: 108.1722 })
  @IsOptional()
  @IsNumber()
  dropoffLng?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  rideRequestId?: number;
}

export class CancelBookingEngineDto {
  @ApiPropertyOptional({ example: 'Thay đổi kế hoạch cá nhân' })
  @IsOptional()
  @IsString()
  cancellationReason?: string;

  @ApiPropertyOptional({ example: 'Vietcombank' })
  @IsOptional()
  @IsString()
  bankName?: string;

  @ApiPropertyOptional({ example: '1023456789' })
  @IsOptional()
  @IsString()
  bankAccount?: string;

  @ApiPropertyOptional({ example: 'NGUYEN VAN A' })
  @IsOptional()
  @IsString()
  accountHolder?: string;

  @ApiPropertyOptional({ example: '970436' })
  @IsOptional()
  @IsString()
  bankBin?: string;
}

