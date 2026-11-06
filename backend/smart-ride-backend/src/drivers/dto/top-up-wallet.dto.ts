import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, Min, IsOptional, IsString } from 'class-validator';

export class TopUpWalletDto {
  @ApiProperty({
    description: 'Số tiền nạp vào ví (VND), tối thiểu 10.000đ',
    example: 100000,
  })
  @IsNumber()
  @Min(10000, { message: 'Số tiền nạp tối thiểu là 10.000đ' })
  amount: number;

  @ApiProperty({
    description: 'Return URL khi thanh toán xong trên PayOS',
    required: false,
  })
  @IsOptional()
  @IsString()
  returnUrl?: string;

  @ApiProperty({
    description: 'Cancel URL khi huỷ thanh toán trên PayOS',
    required: false,
  })
  @IsOptional()
  @IsString()
  cancelUrl?: string;
}

