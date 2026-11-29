import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsNumber,
  IsInt,
  IsOptional,
  Min,
} from 'class-validator';

export class CreateBookingDto {
  @ApiProperty({ example: 1, description: 'ID chuyến đi' })
  @IsInt()
  tripId: number;

  @ApiPropertyOptional({
    example: 1,
    description: 'ID yêu cầu tìm chuyến (nếu có)',
  })
  @IsOptional()
  @IsInt()
  rideRequestId?: number;

  @ApiProperty({ example: 2, description: 'Số hành khách' })
  @IsInt()
  @Min(1)
  passengerCount: number;

  @ApiProperty({ example: 'Ngã tư Bình Phước' })
  @IsString()
  @IsNotEmpty()
  pickupAddress: string;

  @ApiProperty({ example: 10.8765 })
  @IsNumber()
  pickupLat: number;

  @ApiProperty({ example: 106.6543 })
  @IsNumber()
  pickupLng: number;

  @ApiProperty({ example: 'Bến xe Đà Lạt' })
  @IsString()
  @IsNotEmpty()
  dropoffAddress: string;

  @ApiProperty({ example: 11.9465 })
  @IsNumber()
  dropoffLat: number;

  @ApiProperty({ example: 108.4419 })
  @IsNumber()
  dropoffLng: number;
}

export class UpdatePickupPointDto {
  @ApiProperty({ example: 'Trạm xăng Petrolimex Thủ Đức' })
  @IsString()
  @IsNotEmpty()
  pickupAddress: string;

  @ApiProperty({ example: 10.8521 })
  @IsNumber()
  pickupLat: number;

  @ApiProperty({ example: 106.7532 })
  @IsNumber()
  pickupLng: number;
}

export class CancelBookingDto {
  @ApiPropertyOptional({ example: 'Có việc đột xuất' })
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
