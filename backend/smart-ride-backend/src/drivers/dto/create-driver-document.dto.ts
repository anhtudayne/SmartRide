import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsDateString,
} from 'class-validator';
import { DocumentType } from '@prisma/client';

export class CreateDriverDocumentDto {
  @ApiProperty({
    enum: DocumentType,
    example: DocumentType.DRIVER_LICENSE,
  })
  @IsEnum(DocumentType)
  documentType: DocumentType;

  @ApiProperty({ example: '790182948210' })
  @IsString()
  @IsNotEmpty()
  documentNumber: string;

  @ApiProperty({ example: 'https://storage.smartride.vn/docs/front.jpg' })
  @IsString()
  @IsNotEmpty()
  imageFrontUrl: string;

  @ApiProperty({ example: 'https://storage.smartride.vn/docs/back.jpg' })
  @IsString()
  @IsNotEmpty()
  imageBackUrl: string;

  @ApiPropertyOptional({ example: '2028-12-31' })
  @IsOptional()
  @IsDateString()
  expiryDate?: string;
}

