import { IsNumber, IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class StartTripDto {
  @ApiPropertyOptional({
    example: 20.976,
    description:
      'Vĩ độ GPS hiện tại của tài xế khi bắt đầu chuyến đi (chuẩn REST)',
  })
  @IsOptional()
  @IsNumber()
  lat?: number;

  @ApiPropertyOptional({
    example: 105.845,
    description:
      'Kinh độ GPS hiện tại của tài xế khi bắt đầu chuyến đi (chuẩn REST)',
  })
  @IsOptional()
  @IsNumber()
  lng?: number;

  @ApiPropertyOptional({
    example: 20.976,
    description:
      'Vĩ độ GPS hiện tại của tài xế (alias tương thích với UpdateStopStatusDto)',
  })
  @IsOptional()
  @IsNumber()
  currentLat?: number;

  @ApiPropertyOptional({
    example: 105.845,
    description:
      'Kinh độ GPS hiện tại của tài xế (alias tương thích với UpdateStopStatusDto)',
  })
  @IsOptional()
  @IsNumber()
  currentLng?: number;

  @ApiPropertyOptional({
    example: true,
    description:
      'Cờ cho phép bỏ qua kiểm tra thời gian/khoảng cách khi test hoặc dev',
  })
  @IsOptional()
  bypassChecks?: boolean;
}
