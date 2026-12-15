import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsNumber,
  IsInt,
  IsDateString,
  IsOptional,
  Min,
  Max,
  MaxLength,
} from 'class-validator';

export class CreateTripDto {
  @ApiProperty({ example: 1, description: 'ID phương tiện' })
  @IsInt()
  vehicleId: number;

  @ApiProperty({ example: 'Bến xe Miền Đông, TP.HCM' })
  @IsString()
  @IsNotEmpty()
  originAddress: string;

  @ApiProperty({ example: 10.8231 })
  @IsNumber()
  originLat: number;

  @ApiProperty({ example: 106.6297 })
  @IsNumber()
  originLng: number;

  @ApiProperty({ example: 'Bến xe Đà Lạt' })
  @IsString()
  @IsNotEmpty()
  destinationAddress: string;

  @ApiProperty({ example: 11.9465 })
  @IsNumber()
  destinationLat: number;

  @ApiProperty({ example: 108.4419 })
  @IsNumber()
  destinationLng: number;

  @ApiProperty({ example: '2026-10-05T08:00:00.000Z' })
  @IsDateString()
  departureTime: string;

  @ApiPropertyOptional({ example: '2026-10-05T14:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  estimatedArrival?: string;

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(1)
  @Max(15)
  availableSeats: number;

  @ApiProperty({ example: 250000, description: 'Giá mỗi ghế (VND, từ 10.000đ đến 2.000.000đ)' })
  @IsNumber()
  @Min(10000, { message: 'Giá mỗi ghế tối thiểu 10.000đ' })
  @Max(2000000, { message: 'Giá mỗi ghế tối đa 2.000.000đ' })
  pricePerSeat: number;

  @ApiPropertyOptional({ example: 5, description: 'Bán kính đón (km)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  pickupRangeKm?: number;

  @ApiPropertyOptional({ example: 'Xe có WiFi, nước uống miễn phí' })
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Ghi chú chuyến đi tối đa 200 ký tự' })
  driverNote?: string;
}
