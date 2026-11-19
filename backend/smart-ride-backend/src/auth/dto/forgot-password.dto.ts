import { IsNotEmpty, IsString, Matches, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ForgotPasswordDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'Email hoặc Số điện thoại đăng ký',
  })
  @IsNotEmpty({ message: 'Vui lòng nhập Email hoặc Số điện thoại' })
  @IsString()
  phoneOrEmail: string;
}

export class ResetPasswordDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'Email hoặc Số điện thoại',
  })
  @IsNotEmpty({ message: 'Vui lòng nhập Email hoặc Số điện thoại' })
  @IsString()
  phoneOrEmail: string;

  @ApiProperty({ example: '123456', description: 'Mã OTP 6 chữ số' })
  @IsNotEmpty({ message: 'Vui lòng nhập mã OTP' })
  @IsString()
  code: string;

  @ApiProperty({
    example: 'Password123',
    description: 'Mật khẩu mới (tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và số)',
  })
  @IsNotEmpty({ message: 'Vui lòng nhập mật khẩu mới' })
  @IsString()
  @MinLength(8, { message: 'Mật khẩu phải từ 8 ký tự trở lên' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Mật khẩu phải chứa ít nhất 1 chữ hoa, 1 chữ thường và 1 chữ số',
  })
  newPassword: string;
}
