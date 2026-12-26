import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CancelTripDto {
  @ApiProperty({
    example: 'Xe gặp sự cố kỹ thuật, cần bảo dưỡng đột xuất',
    description: 'Lý do tài xế hủy chuyến (bắt buộc khi hủy chuyến)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({
    example: 'Thay đổi lịch trình cá nhân',
    description: 'Alias tương thích cho trường reason',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cancellationReason?: string;
}
