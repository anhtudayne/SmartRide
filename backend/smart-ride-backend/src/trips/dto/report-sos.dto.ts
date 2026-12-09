import { IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ReportSosDto {
  @ApiPropertyOptional({ example: 15.1205, description: 'Vĩ độ GPS khẩn cấp' })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @ApiPropertyOptional({ example: 108.7924, description: 'Kinh độ GPS khẩn cấp' })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;

  @ApiPropertyOptional({
    example: 'Xe gặp sự cố nổ lốp trên QL1A cần hỗ trợ gấp',
    description: 'Mô tả tình huống khẩn cấp',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
