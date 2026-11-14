import { IsIn, IsNumber, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateStopStatusDto {
  @ApiProperty({
    enum: ['APPROACHING', 'ARRIVED', 'COMPLETED', 'SKIPPED'],
    example: 'COMPLETED',
    description: 'Trạng thái mới của điểm dừng (APPROACHING | ARRIVED | COMPLETED | SKIPPED)',
  })
  @IsIn(['APPROACHING', 'ARRIVED', 'COMPLETED', 'SKIPPED'])
  status: 'APPROACHING' | 'ARRIVED' | 'COMPLETED' | 'SKIPPED';

  @ApiPropertyOptional({
    example: 'Đã đón khách thành công',
    description: 'Ghi chú cập nhật điểm dừng hoặc lý do vắng mặt (No-Show)',
  })
  @IsOptional()
  @IsString()
  note?: string;

  @ApiPropertyOptional({
    example: 15.15,
    description: 'Vĩ độ GPS hiện tại của xe (tuỳ chọn để tính toán nextLeg chính xác)',
  })
  @IsOptional()
  @IsNumber()
  currentLat?: number;

  @ApiPropertyOptional({
    example: 108.79,
    description: 'Kinh độ GPS hiện tại của xe (tuỳ chọn để tính toán nextLeg chính xác)',
  })
  @IsOptional()
  @IsNumber()
  currentLng?: number;
}

