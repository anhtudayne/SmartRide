import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ReportDelayDto {
  @ApiProperty({
    example: 15,
    description: 'Số phút dự kiến trễ (từ 5 đến 180 phút)',
  })
  @IsInt()
  @Min(5)
  @Max(180)
  delayMinutes: number;

  @ApiPropertyOptional({
    example: 'Kẹt xe khu vực cầu Trà Khúc',
    description: 'Lý do trễ giờ gửi tới hành khách',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
