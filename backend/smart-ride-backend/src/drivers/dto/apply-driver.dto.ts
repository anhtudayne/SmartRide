import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsEmail,
  IsOptional,
  IsEnum,
  IsArray,
  ValidateNested,
  IsNumber,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DocumentType, Gender, VehicleType } from '@prisma/client';

export class DocumentApplicationDto {
  @ApiProperty({ enum: DocumentType, example: DocumentType.DRIVER_LICENSE })
  @IsEnum(DocumentType)
  documentType: DocumentType;

  @ApiProperty({ example: 'B2-790123456789' })
  @IsString()
  @IsNotEmpty()
  documentNumber: string;

  @ApiProperty({ example: '/upload/secure/doc-front-uuid.jpg' })
  @IsString()
  @IsNotEmpty()
  imageFrontUrl: string;

  @ApiProperty({ example: '/upload/secure/doc-back-uuid.jpg' })
  @IsString()
  @IsNotEmpty()
  imageBackUrl: string;

  @ApiPropertyOptional({ example: '2028-12-31' })
  @IsOptional()
  @IsString()
  expiryDate?: string;
}

export class VehicleApplicationDto {
  @ApiProperty({ example: 'Toyota' })
  @IsString()
  @IsNotEmpty()
  brand: string;

  @ApiProperty({ example: 'Vios' })
  @IsString()
  @IsNotEmpty()
  model: string;

  @ApiProperty({ example: '51K-123.45' })
  @IsString()
  @IsNotEmpty()
  licensePlate: string;

  @ApiProperty({ example: 'Trắng' })
  @IsString()
  @IsNotEmpty()
  color: string;

  @ApiProperty({ enum: VehicleType, example: VehicleType.CAR_4_SEATS })
  @IsEnum(VehicleType)
  vehicleType: VehicleType;

  @ApiProperty({ example: 4 })
  @IsNumber()
  @Min(4)
  @Max(16)
  seatCapacity: number;

  @ApiProperty({ example: 2022 })
  @IsNumber()
  manufactureYear: number;

  @ApiPropertyOptional({ example: '/uploads/public/car-front.jpg' })
  @IsOptional()
  @IsString()
  photoFrontUrl?: string;

  @ApiPropertyOptional({ example: '/uploads/public/car-back.jpg' })
  @IsOptional()
  @IsString()
  photoBackUrl?: string;

  @ApiPropertyOptional({ example: '/upload/secure/cavet.jpg' })
  @IsOptional()
  @IsString()
  registrationPaperUrl?: string;

  @ApiPropertyOptional({ example: '/upload/secure/insurance.jpg' })
  @IsOptional()
  @IsString()
  insurancePaperUrl?: string;

  @ApiPropertyOptional({ example: '2027-05-15' })
  @IsOptional()
  @IsString()
  insuranceExpiryDate?: string;
}

export class ApplyDriverDto {
  @ApiProperty({ example: 'Nguyễn Văn Tài Xế' })
  @IsString()
  @IsNotEmpty({ message: 'Họ và tên không được để trống' })
  fullname: string;

  @ApiProperty({ example: '0987654321' })
  @IsString()
  @IsNotEmpty({ message: 'Số điện thoại không được để trống' })
  phone: string;

  @ApiProperty({ example: 'taixe@smartride.vn' })
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email: string;

  @ApiPropertyOptional({ enum: Gender, example: Gender.MALE })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @ApiPropertyOptional({ example: '1990-05-20' })
  @IsOptional()
  @IsString()
  dateOfBirth?: string;

  @ApiProperty({ type: [DocumentApplicationDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DocumentApplicationDto)
  documents: DocumentApplicationDto[];

  @ApiPropertyOptional({ type: VehicleApplicationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => VehicleApplicationDto)
  vehicle?: VehicleApplicationDto;
}
