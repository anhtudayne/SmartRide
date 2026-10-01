import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { VerificationStatus } from '@prisma/client';

export class VerifyDriverDto {
  @ApiProperty({
    enum: [VerificationStatus.APPROVED, VerificationStatus.REJECTED],
    example: VerificationStatus.APPROVED,
  })
  @IsEnum(VerificationStatus)
  status: VerificationStatus;

  @ApiPropertyOptional({
    example: 'Giấy tờ không rõ ràng',
    description: 'Lý do từ chối (bắt buộc khi status = REJECTED)',
  })
  @IsOptional()
  @IsString()
  rejectionReason?: string;
}
