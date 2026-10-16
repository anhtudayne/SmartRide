import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    example: 'driver@smartride.vn',
    description: 'Số điện thoại hoặc Email đăng nhập',
  })
  @IsString()
  @IsNotEmpty({ message: 'Tài khoản không được để trống' })
  identifier: string;

  @ApiProperty({
    example: 'Password123!',
    description: 'Mật khẩu tài khoản',
  })
  @IsString()
  @MinLength(6, { message: 'Mật khẩu phải có ít nhất 6 ký tự' })
  password: string;
}
