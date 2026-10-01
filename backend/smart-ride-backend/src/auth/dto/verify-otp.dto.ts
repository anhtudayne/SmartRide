import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsIn,
  Matches,
  Length,
} from 'class-validator';
import { Role } from '@prisma/client';

export class VerifyOtpDto {
  @ApiProperty({
    description: 'Số điện thoại đã nhận OTP',
    example: '0901234567',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^(0[3|5|7|8|9])+([0-9]{8})$/, {
    message: 'Số điện thoại không hợp lệ',
  })
  phone: string;

  @ApiProperty({
    description: 'Mã OTP 6 chữ số',
    example: '123456',
  })
  @IsString()
  @IsNotEmpty()
  @Length(6, 6, { message: 'Mã OTP phải có 6 chữ số' })
  code: string;

  @ApiPropertyOptional({
    description: 'Họ tên (chỉ cần khi đăng ký lần đầu)',
    example: 'Nguyễn Văn A',
  })
  @IsOptional()
  @IsString()
  fullname?: string;

  @ApiPropertyOptional({
    description: 'Vai trò (chỉ khi đăng ký lần đầu)',
    enum: [Role.PASSENGER, Role.DRIVER],
    example: Role.PASSENGER,
  })
  @IsOptional()
  @IsIn([Role.PASSENGER, Role.DRIVER], { message: 'Vai trò đăng ký không hợp lệ, không được phép tạo ADMIN' })
  role?: Role;
}
