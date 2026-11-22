import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class SendMessageDto {
  @ApiProperty({ example: 'Tôi đã có mặt tại điểm đón', description: 'Nội dung tin nhắn' })
  @IsNotEmpty({ message: 'Nội dung tin nhắn không được để trống' })
  @IsString({ message: 'Nội dung tin nhắn phải là chuỗi ký tự' })
  @MaxLength(1000, { message: 'Nội dung tin nhắn tối đa 1000 ký tự' })
  content: string;
}
