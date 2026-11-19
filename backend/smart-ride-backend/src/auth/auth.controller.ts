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
  LoginDto,
  RegisterDto,
  VerifyRegisterOtpDto,
  ResendRegisterOtpDto,
  GoogleAuthDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from './dto/index.js';
import { Public } from '../common/decorators/index.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Đăng ký tài khoản mới — gửi mã OTP về Email' })
  @ApiResponse({ status: 201, description: 'Đăng ký thành công, mã OTP đã gửi về email' })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ hoặc vượt giới hạn gửi' })
  @ApiResponse({ status: 409, description: 'Email hoặc Số điện thoại đã được đăng ký' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Post('register/verify-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Xác thực OTP Email hoàn tất đăng ký tài khoản' })
  @ApiResponse({ status: 200, description: 'Xác thực thành công, tài khoản đã được kích hoạt' })
  @ApiResponse({ status: 400, description: 'Mã OTP không đúng, hết hạn hoặc sai quá số lần' })
  verifyRegisterOtp(@Body() dto: VerifyRegisterOtpDto) {
    return this.authService.verifyRegisterOtp(dto);
  }

  @Public()
  @Post('register/resend-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Gửi lại mã OTP xác thực Email' })
  @ApiResponse({ status: 200, description: 'Mã OTP mới đã được gửi' })
  @ApiResponse({ status: 400, description: 'Chưa hết 60s cooldown hoặc vượt quá 5 lần/giờ' })
  resendRegisterOtp(@Body() dto: ResendRegisterOtpDto) {
    return this.authService.resendRegisterOtp(dto);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Yêu cầu gửi mã OTP đặt lại mật khẩu qua email' })
  @ApiResponse({ status: 200, description: 'Mã OTP đặt lại mật khẩu đã được gửi' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy tài khoản' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Xác thực OTP và đặt lại mật khẩu mới' })
  @ApiResponse({ status: 200, description: 'Đặt lại mật khẩu thành công' })
  @ApiResponse({ status: 400, description: 'Mã OTP không đúng hoặc hết hạn' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đăng nhập bằng SĐT/Email và Mật khẩu (Hỗ trợ Dev Login)' })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công, trả về JWT Tokens' })
  @ApiResponse({ status: 401, description: 'Thông tin đăng nhập không hợp lệ' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đăng nhập / Đăng ký nhanh qua Google OAuth' })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công, trả về JWT Tokens' })
  @ApiResponse({ status: 401, description: 'Token Google không hợp lệ hoặc tài khoản bị cấm' })
  loginWithGoogle(@Body() dto: GoogleAuthDto) {
    return this.authService.loginWithGoogle(dto);
  }

  @Public()
  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Yêu cầu mã OTP đăng nhập/đăng ký qua SĐT' })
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
