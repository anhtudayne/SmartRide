import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsEnum,
  IsDateString,
  IsEmail,
  Matches,
} from 'class-validator';
import { Gender } from '@prisma/client';

export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'Nguyễn Văn A', description: 'Họ và tên' })
  @IsOptional()
  @IsString()
  @Matches(/^[\p{L}\s]{2,80}$/u, {
    message: 'Họ và tên không hợp lệ (chỉ được chứa chữ cái và khoảng trắng, từ 2–80 ký tự)',
  })
  fullname?: string;

  @ApiPropertyOptional({ example: '1995-06-15', description: 'Ngày sinh YYYY-MM-DD' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ enum: Gender, description: 'Giới tính' })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @ApiPropertyOptional({ example: '0912345678', description: 'Số điện thoại mới' })
  @IsOptional()
  @IsString()
  @Matches(/^(0[3|5|7|8|9])+([0-9]{8})$/, {
    message: 'Số điện thoại không hợp lệ (VD: 0912345678)',
  })
  phone?: string;

  @ApiPropertyOptional({ example: 'newemail@example.com', description: 'Email mới (cần OTP)' })
  @IsOptional()
  @IsEmail({}, { message: 'Định dạng email không hợp lệ' })
  email?: string;

  @ApiPropertyOptional({ example: 'https://example.com/avatar.jpg', description: 'Link ảnh đại diện' })
  @IsOptional()
  @IsString()
  avatarUrl?: string;
}

export class VerifyChangeEmailOtpDto {
  @ApiPropertyOptional({ example: 'newemail@example.com' })
  @IsEmail({}, { message: 'Định dạng email không hợp lệ' })
  newEmail: string;

  @ApiPropertyOptional({ example: '123456' })
  @IsString()
  code: string;
}

export class ChangePasswordDto {
  @ApiPropertyOptional({ example: 'password123', description: 'Mật khẩu hiện tại' })
  @IsString()
  currentPassword: string;

  @ApiPropertyOptional({ example: 'NewPass@123', description: 'Mật khẩu mới' })
  @IsString()
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/, {
    message: 'Mật khẩu mới phải có tối thiểu 8 ký tự, bao gồm ít nhất một chữ hoa, một chữ thường và một chữ số',
  })
  newPassword: string;

  @ApiPropertyOptional({ example: 'NewPass@123', description: 'Xác nhận mật khẩu mới' })
  @IsString()
  confirmPassword: string;
}

export class DeleteAccountDto {
  @ApiPropertyOptional({ example: 'password123', description: 'Mật khẩu xác nhận xoá tài khoản' })
  @IsString()
  password: string;
}
