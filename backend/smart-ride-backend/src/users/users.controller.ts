import {
  Controller,
  Get,
  Patch,
  Post,
  Delete,
  Body,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiConsumes,
  ApiBody,
} from '@nestjs/swagger';
import { UsersService } from './users.service.js';
import {
  UpdateUserDto,
  VerifyChangeEmailOtpDto,
  ChangePasswordDto,
  DeleteAccountDto,
} from './dto/update-user.dto.js';
import { CurrentUser } from '../common/decorators/index.js';

@ApiTags('Users')
@ApiBearerAuth('access-token')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'UC 2.4.7: Lấy thông tin hồ sơ cá nhân của người dùng hiện tại' })
  @ApiResponse({ status: 200, description: 'Thông tin hồ sơ đầy đủ kèm trạng thái xác minh' })
  getProfile(@CurrentUser('userId') userId: number) {
    return this.usersService.getProfile(userId);
  }

  @Patch('me')
  @ApiOperation({ summary: 'UC 2.4.8: Cập nhật thông tin hồ sơ cá nhân' })
  @ApiResponse({ status: 200, description: 'Hồ sơ đã được cập nhật hoặc yêu cầu xác minh email mới' })
  updateProfile(
    @CurrentUser('userId') userId: number,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.updateProfile(userId, dto);
  }

  @Post('me/avatar')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'UC 2.4.8: Tải ảnh đại diện lên Cloudinary (Tối đa 5MB)' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Tải ảnh đại diện thành công' })
  uploadAvatar(
    @CurrentUser('userId') userId: number,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }),
          new FileTypeValidator({ fileType: /(jpg|jpeg|png|webp)$/i }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.usersService.uploadAvatar(userId, file);
  }

  @Post('me/verify-email')
  @ApiOperation({ summary: 'UC 2.4.8 (Luồng A1): Xác thực OTP đổi sang email mới' })
  @ApiResponse({ status: 200, description: 'Xác thực và cập nhật email thành công' })
  verifyChangeEmailOtp(
    @CurrentUser('userId') userId: number,
    @Body() dto: VerifyChangeEmailOtpDto,
  ) {
    return this.usersService.verifyChangeEmailOtp(userId, dto);
  }

  @Post('me/change-password')
  @ApiOperation({ summary: 'UC 2.4.6: Đổi mật khẩu tài khoản' })
  @ApiResponse({ status: 200, description: 'Đổi mật khẩu thành công' })
  @ApiResponse({ status: 400, description: 'Mật khẩu hiện tại sai hoặc mật khẩu mới không hợp lệ' })
  @ApiResponse({ status: 401, description: 'Sai mật khẩu quá 5 lần, yêu cầu đăng nhập lại' })
  changePassword(
    @CurrentUser('userId') userId: number,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.usersService.changePassword(userId, dto);
  }

  @Delete('me')
  @ApiOperation({ summary: 'Xoá tài khoản người dùng (yêu cầu mật khẩu xác nhận)' })
  @ApiResponse({ status: 200, description: 'Xoá tài khoản thành công' })
  @ApiResponse({ status: 400, description: 'Mật khẩu không đúng hoặc đang có chuyến đi hoạt động' })
  deleteAccount(
    @CurrentUser('userId') userId: number,
    @Body() dto: DeleteAccountDto,
  ) {
    return this.usersService.deleteAccount(userId, dto);
  }
}
