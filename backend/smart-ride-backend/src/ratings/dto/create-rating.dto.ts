import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Min, Max } from 'class-validator';

export class CreateRatingDto {
  @ApiProperty({ example: 1, description: 'ID booking' })
  @IsInt()
  bookingId: number;

  @ApiProperty({ example: 5, description: 'Số sao (1-5)' })
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @ApiPropertyOptional({ example: 'Tài xế rất vui vẻ, lái xe an toàn' })
  @IsOptional()
  @IsString()
  comment?: string;
}
