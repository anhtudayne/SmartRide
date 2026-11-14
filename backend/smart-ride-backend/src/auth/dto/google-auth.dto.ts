import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsEnum } from 'class-validator';
import { Role } from '@prisma/client';

export class GoogleAuthDto {
  @ApiPropertyOptional({ description: 'Google ID Token' })
  @IsOptional()
  @IsString()
  idToken?: string;

  @ApiPropertyOptional({ description: 'Google Token (idToken hoặc accessToken)' })
  @IsOptional()
  @IsString()
  token?: string;

  @ApiPropertyOptional({ description: 'Google Access Token' })
  @IsOptional()
  @IsString()
  accessToken?: string;

  @ApiPropertyOptional({ description: 'Authorization Code (nếu flow server-side code exchange)' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional({ enum: Role, description: 'Vai trò mong muốn đăng nhập' })
  @IsOptional()
  @IsEnum(Role, { message: 'Vai trò không hợp lệ' })
  role?: Role;
}

