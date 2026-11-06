import { IsEmail, IsNotEmpty, IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class VerifyRegisterOtpDto {
  @ApiProperty({ example: 'user@example.com', description: 'Email đăng ký' })
  @IsEmail({}, { message: 'Định dạng email không hợp lệ' })
  email: string;

  @ApiProperty({ example: '123456', description: 'Mã OTP 6 chữ số' })
  @IsString()
  @Length(6, 6, { message: 'Mã OTP phải có đúng 6 chữ số' })
  code: string;
}

export class ResendRegisterOtpDto {
  @ApiProperty({ example: 'user@example.com', description: 'Email đăng ký cần gửi lại OTP' })
  @IsEmail({}, { message: 'Định dạng email không hợp lệ' })
  email: string;
}

