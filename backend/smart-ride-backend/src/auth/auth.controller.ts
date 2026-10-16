import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { AuthService } from './auth.service.js';
import {
  RequestOtpDto,
  VerifyOtpDto,
  RefreshTokenDto,
  GoogleAuthDto,
  LoginDto,
} from './dto/index.js';
import { Public } from '../common/decorators/index.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Yêu cầu mã OTP đăng nhập/đăng ký' })
  @ApiResponse({ status: 200, description: 'OTP đã được gửi' })
  @ApiResponse({ status: 400, description: 'Số điện thoại bị khoá' })
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.authService.requestOtp(dto);
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Xác thực OTP — trả về JWT tokens',
  })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công' })
  @ApiResponse({ status: 401, description: 'Mã OTP không đúng' })
  @ApiResponse({
    status: 400,
    description: 'Sai quá số lần cho phép, bị khoá',
  })
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto);
  }

  @Public()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đăng nhập/Đăng ký bằng Google OAuth (Hành khách)' })
  @ApiResponse({ status: 200, description: 'Đăng nhập Google thành công, trả về JWT tokens' })
  @ApiResponse({ status: 401, description: 'Token Google không hợp lệ hoặc thiếu thông tin' })
  googleLogin(@Body() dto: GoogleAuthDto) {
    return this.authService.googleLogin(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Đăng nhập bằng Email/SĐT + Mật khẩu (Dành cho Tài xế do Admin cấp & Admin)',
  })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công, trả về JWT tokens' })
  @ApiResponse({
    status: 401,
    description: 'Thông tin đăng nhập hoặc mật khẩu không chính xác / Hồ sơ tài xế chưa duyệt',
  })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Làm mới access token bằng refresh token' })
  @ApiResponse({ status: 200, description: 'Token đã được làm mới' })
  @ApiResponse({
    status: 401,
    description: 'Refresh token không hợp lệ hoặc hết hạn',
  })
  @ApiBearerAuth('access-token')
  refreshToken(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshToken(dto);
  }
}
