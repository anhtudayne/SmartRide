import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { Role } from '@prisma/client';

export class LoginDto {
  @ApiProperty({
    description: 'Số điện thoại hoặc Email',
    example: '0904444444',
  })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập số điện thoại hoặc email' })
  phoneOrEmail: string;

  @ApiProperty({
    description: 'Mật khẩu',
    example: 'password123',
  })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mật khẩu' })
  password: string;

  @ApiProperty({
    description: 'Vai trò mong muốn',
    enum: Role,
    required: false,
    example: 'DRIVER',
  })
  @IsOptional()
  role?: Role;
}
