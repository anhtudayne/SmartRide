import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { DocumentType, VehicleType } from '@prisma/client';

export class OnboardDriverDto {
  @ApiPropertyOptional({ description: 'ID User thường nếu nâng cấp từ user có sẵn' })
  @IsOptional()
  @IsNumber()
  userId?: number;

  @ApiPropertyOptional({ description: 'Họ tên nếu đăng ký người dùng mới' })
  @IsOptional()
  @IsString()
  fullname?: string;

  @ApiPropertyOptional({ description: 'Số điện thoại nếu đăng ký mới' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ description: 'Email nếu đăng ký mới' })
  @IsOptional()
  @IsString()
  email?: string;

  // ── Vehicle ──
  @ApiProperty({ description: 'Hãng xe', example: 'Toyota' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập hãng xe' })
  brand: string;

  @ApiProperty({ description: 'Dòng xe / model', example: 'Innova Cross' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập dòng xe' })
  model: string;

  @ApiProperty({ description: 'Biển số xe', example: '76A-123.45' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập biển số xe' })
  licensePlate: string;

  @ApiPropertyOptional({ description: 'Màu xe', example: 'Trắng' })
  @IsOptional()
  @IsString()
  color?: string;

  @ApiProperty({ description: 'Số chỗ ngồi', example: 7 })
  @IsNumber()
  @IsNotEmpty({ message: 'Vui lòng chọn số chỗ ngồi' })
  seatCapacity: number;

  @ApiPropertyOptional({ description: 'Năm sản xuất', example: 2024 })
  @IsOptional()
  @IsNumber()
  manufactureYear?: number;

  @ApiPropertyOptional({ enum: VehicleType })
  @IsOptional()
  @IsEnum(VehicleType)
  vehicleType?: VehicleType;

  // ── Document ──
  @ApiPropertyOptional({ enum: DocumentType, example: DocumentType.DRIVER_LICENSE })
  @IsOptional()
  @IsEnum(DocumentType)
  documentType?: DocumentType;

  @ApiPropertyOptional({ description: 'Số hiệu giấy tờ', example: '790182948210' })
  @IsOptional()
  @IsString()
  documentNumber?: string;

  @ApiPropertyOptional({ description: 'Ngày hết hạn', example: '2028-12-31' })
  @IsOptional()
  @IsString()
  expiryDate?: string;

  @ApiPropertyOptional({ description: 'Ảnh chụp mặt trước (Cloudinary URL)' })
  @IsOptional()
  @IsString()
  imageFrontUrl?: string;

  @ApiPropertyOptional({ description: 'Ảnh chụp mặt sau (Cloudinary URL)' })
  @IsOptional()
  @IsString()
  imageBackUrl?: string;
}

