import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class GoogleAuthDto {
  @ApiProperty({
    example: 'eyJhbGciOiJSUzI1NiIsImtpZCI6Ij...',
    description: 'ID Token từ Google Sign-In SDK',
  })
  @IsString()
  @IsNotEmpty({ message: 'Google ID Token không được để trống' })
  idToken: string;
}
