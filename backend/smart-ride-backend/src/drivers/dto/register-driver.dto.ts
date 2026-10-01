import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsEnum,
  IsDateString,
} from 'class-validator';
import { DocumentType } from '@prisma/client';

export class RegisterDriverDto {
  @ApiProperty({
    description: 'Loại giấy tờ',
    enum: DocumentType,
    example: DocumentType.DRIVER_LICENSE,
  })
  @IsEnum(DocumentType)
  documentType: DocumentType;

  @ApiProperty({ description: 'Số giấy tờ', example: '123456789012' })
  @IsString()
  @IsNotEmpty()
  documentNumber: string;

  @ApiProperty({
    description: 'URL ảnh mặt trước giấy tờ',
    example: 'https://storage.example.com/front.jpg',
  })
  @IsString()
  @IsNotEmpty()
  imageFrontUrl: string;

  @ApiProperty({
    description: 'URL ảnh mặt sau giấy tờ',
    example: 'https://storage.example.com/back.jpg',
  })
  @IsString()
  @IsNotEmpty()
  imageBackUrl: string;

  @ApiPropertyOptional({
    description: 'Ngày hết hạn giấy tờ',
    example: '2030-12-31',
  })
  @IsOptional()
  @IsDateString()
  expiryDate?: string;
}
