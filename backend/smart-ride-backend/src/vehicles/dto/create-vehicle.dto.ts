import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsEnum,
  IsInt,
  IsOptional,
  IsBoolean,
  IsDateString,
  Min,
  Max,
} from 'class-validator';
import { VehicleType } from '@prisma/client';

export class CreateVehicleDto {
  @ApiProperty({ example: 'Toyota' })
  @IsString()
  @IsNotEmpty()
  brand: string;

  @ApiProperty({ example: 'Innova' })
  @IsString()
  @IsNotEmpty()
  model: string;

  @ApiProperty({ example: '59A-12345' })
  @IsString()
  @IsNotEmpty()
  licensePlate: string;

  @ApiProperty({ example: 'Trắng' })
  @IsString()
  @IsNotEmpty()
  color: string;

  @ApiProperty({ enum: VehicleType, example: VehicleType.CAR_7_SEATS })
  @IsEnum(VehicleType)
  vehicleType: VehicleType;

  @ApiProperty({ example: 7 })
  @IsInt()
  @Min(2)
  @Max(16)
  seatCapacity: number;

  @ApiProperty({ example: 2023 })
  @IsInt()
  @Min(2000)
  @Max(2030)
  manufactureYear: number;

  @ApiPropertyOptional({ example: 'https://storage.example.com/front.jpg' })
  @IsOptional()
  @IsString()
  photoFrontUrl?: string;

  @ApiPropertyOptional({ example: 'https://storage.example.com/back.jpg' })
  @IsOptional()
  @IsString()
  photoBackUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  registrationPaperUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  insurancePaperUrl?: string;

  @ApiPropertyOptional({ example: '2025-12-31' })
  @IsOptional()
  @IsDateString()
  insuranceExpiryDate?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
