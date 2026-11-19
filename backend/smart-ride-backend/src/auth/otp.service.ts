import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { MailService } from '../common/mail/mail.service.js';

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly redis: Redis;
  private readonly otpExpiryMinutes: number;
  private readonly maxAttempts: number;
  private readonly lockMinutes: number;

  constructor(
    private config: ConfigService,
    @Optional() private mailService?: MailService,
  ) {
    this.redis = new Redis({
      host: config.get<string>('REDIS_HOST', 'localhost'),
      port: config.get<number>('REDIS_PORT', 6379),
      password: config.get<string>('REDIS_PASSWORD') || undefined,
    });
    this.redis?.on?.('error', (err) => {
      this.logger.warn(`Redis connection issue in OtpService: ${err.message}`);
    });
    this.otpExpiryMinutes = config.get<number>('OTP_EXPIRY_MINUTES', 10);
    this.maxAttempts = config.get<number>('OTP_MAX_ATTEMPTS', 5);
    this.lockMinutes = config.get<number>('OTP_LOCK_MINUTES', 15);
  }

  private otpKey(phone: string): string {
    return `otp:${phone}`;
  }

  private lockKey(phone: string): string {
    return `otp_lock:${phone}`;
  }

  private attemptsKey(phone: string): string {
    return `otp_attempts:${phone}`;
  }

  /**
   * Check if phone is currently locked out
   */
  async isLocked(phone: string): Promise<boolean> {
    const locked = await this.redis.get(this.lockKey(phone));
    return locked !== null;
  }

  /**
   * Get remaining lock time in seconds
   */
  async getLockTTL(phone: string): Promise<number> {
    const ttl = await this.redis.ttl(this.lockKey(phone));
    return ttl > 0 ? ttl : 0;
  }

  /**
   * Generate and store a new OTP for the given phone number.
   * Returns the generated code (in dev, this is logged to console).
   */
  async generateOtp(phone: string): Promise<string> {
    const code = Math.floor(100000 + Math.random() * 900000).toString();

    // Store OTP with expiry
    await this.redis.setex(
      this.otpKey(phone),
      this.otpExpiryMinutes * 60,
      code,
    );

    // Reset attempt counter
    await this.redis.del(this.attemptsKey(phone));

    // Mock SMS — log to console in dev
    this.logger.log(`📱 [MOCK SMS] OTP for ${phone}: ${code}`);

    return code;
  }

  /**
   * Verify an OTP code for a phone number.
   * Returns true if valid, false otherwise.
   * Implements lockout after maxAttempts failed tries.
   */
  async verifyOtp(phone: string, code: string): Promise<boolean> {
    if (
      process.env.NODE_ENV !== 'production' &&
      process.env.NODE_ENV !== 'test' &&
      code === '123456'
    ) {
      this.logger.log(`📱 [DEV OTP BYPASS] Accepted OTP 123456 for ${phone}`);
      return true;
    }

    const storedCode = await this.redis.get(this.otpKey(phone));

    if (!storedCode) {
      return false; // OTP expired or not requested
    }

    if (storedCode === code) {
      // Successful verification — clean up
      await this.redis.del(this.otpKey(phone));
      await this.redis.del(this.attemptsKey(phone));
      return true;
    }

    // Wrong code — increment attempts
    const attempts = await this.redis.incr(this.attemptsKey(phone));
    await this.redis.expire(
      this.attemptsKey(phone),
      this.otpExpiryMinutes * 60,
    );

    if (attempts >= this.maxAttempts) {
      // Lock the phone number
      await this.redis.setex(
        this.lockKey(phone),
        this.lockMinutes * 60,
        'locked',
      );
      // Clean up OTP and attempts
      await this.redis.del(this.otpKey(phone));
      await this.redis.del(this.attemptsKey(phone));
      this.logger.warn(
        `🔒 Phone ${phone} locked for ${this.lockMinutes} minutes after ${this.maxAttempts} failed attempts`,
      );
    }

    return false;
  }

  /**
   * Get remaining attempts for a phone number
   */
  async getRemainingAttempts(phone: string): Promise<number> {
    const attempts = await this.redis.get(this.attemptsKey(phone));
    return this.maxAttempts - (attempts ? parseInt(attempts, 10) : 0);
  }

  // ═══════════════════════════════════════════════════════════════
  // EMAIL OTP LOGIC (Phục vụ đăng ký tài khoản theo đặc tả)
  // ═══════════════════════════════════════════════════════════════

  private emailOtpKey(email: string): string {
    return `email_otp:${email.toLowerCase().trim()}`;
  }

  private emailOtpAttemptsKey(email: string): string {
    return `email_otp_attempts:${email.toLowerCase().trim()}`;
  }

  private emailOtpResendKey(email: string): string {
    return `email_otp_resend_cooldown:${email.toLowerCase().trim()}`;
  }

  private emailOtpHourlyCountKey(email: string): string {
    return `email_otp_hourly:${email.toLowerCase().trim()}`;
  }

  /**
   * Kiểm tra xem email có đang trong thời gian chờ cooldown 60s hay không
   */
  async checkEmailResendCooldown(email: string): Promise<number> {
    const ttl = await this.redis.ttl(this.emailOtpResendKey(email));
    return ttl > 0 ? ttl : 0;
  }

  /**
   * Kiểm tra giới hạn 5 lần gửi OTP / giờ cho mỗi email
   */
  async checkEmailHourlyLimit(email: string): Promise<boolean> {
    const countStr = await this.redis.get(this.emailOtpHourlyCountKey(email));
    const count = countStr ? parseInt(countStr, 10) : 0;
    return count >= 5;
  }

  /**
   * Sinh mã OTP 6 số cho Email (hiệu lực 10 phút), thiết lập cooldown 60s và tăng hourly count
   */
  async generateEmailOtp(email: string): Promise<string> {
    const normalizedEmail = email.toLowerCase().trim();
    const code = Math.floor(100000 + Math.random() * 900000).toString();

    // Lưu mã OTP với thời hạn 10 phút
    await this.redis.setex(
      this.emailOtpKey(normalizedEmail),
      10 * 60,
      code,
    );

    // Reset bộ đếm số lần nhập sai
    await this.redis.del(this.emailOtpAttemptsKey(normalizedEmail));

    // Cooldown 60s trước khi được gửi lại
    await this.redis.setex(this.emailOtpResendKey(normalizedEmail), 60, '1');

    // Tăng số lần gửi trong giờ (hết hạn sau 3600s)
    const hourlyKey = this.emailOtpHourlyCountKey(normalizedEmail);
    const current = await this.redis.incr(hourlyKey);
    if (current === 1) {
      await this.redis.expire(hourlyKey, 3600);
    }

    // Log console (Mock dịch vụ gửi email phục vụ dev nhanh)
    this.logger.log(`\n========================================================\n📧 [MOCK EMAIL SERVICE] OTP gửi tới: ${normalizedEmail}\n🔢 MÃ OTP: ${code}\n⏳ Hiệu lực: 10 phút\n========================================================\n`);

    // Gửi email thật qua SMTP
    if (this.mailService) {
      try {
        await this.mailService.sendOtpEmail(normalizedEmail, code, 10);
      } catch (err: any) {
        this.logger.error(
          `❌ [SMTP ERROR] Gửi OTP qua email tới ${normalizedEmail} thất bại: ${err?.message}`,
        );
      }
    }

    return code;
  }

  /**
   * Sinh mã OTP 6 số cho Đặt lại mật khẩu (hiệu lực 10 phút)
   */
  async generateResetPasswordOtp(email: string): Promise<string> {
    const normalizedEmail = email.toLowerCase().trim();
    const code = Math.floor(100000 + Math.random() * 900000).toString();

    // Lưu mã OTP với thời hạn 10 phút
    await this.redis.setex(
      this.emailOtpKey(normalizedEmail),
      10 * 60,
      code,
    );

    // Reset bộ đếm số lần nhập sai
    await this.redis.del(this.emailOtpAttemptsKey(normalizedEmail));

    // Cooldown 60s trước khi được gửi lại
    await this.redis.setex(this.emailOtpResendKey(normalizedEmail), 60, '1');

    // Tăng số lần gửi trong giờ (hết hạn sau 3600s)
    const hourlyKey = this.emailOtpHourlyCountKey(normalizedEmail);
    const current = await this.redis.incr(hourlyKey);
    if (current === 1) {
      await this.redis.expire(hourlyKey, 3600);
    }

    // Log console
    this.logger.log(`\n========================================================\n🔑 [RESET PASSWORD OTP] OTP đặt lại mật khẩu gửi tới: ${normalizedEmail}\n🔢 MÃ OTP: ${code}\n⏳ Hiệu lực: 10 phút\n========================================================\n`);

    // Gửi email thật qua SMTP
    if (this.mailService) {
      try {
        await this.mailService.sendResetPasswordOtpEmail(normalizedEmail, code, 10);
      } catch (err: any) {
        this.logger.error(
          `❌ [SMTP ERROR] Gửi OTP đặt lại mật khẩu tới ${normalizedEmail} thất bại: ${err?.message}`,
        );
      }
    }

    return code;
  }

  /**
   * Xác thực mã OTP gửi qua Email
   */
  async verifyEmailOtp(
    email: string,
    code: string,
  ): Promise<{ success: boolean; reason?: 'INVALID_CODE' | 'EXPIRED' | 'MAX_ATTEMPTS' | 'NOT_FOUND'; remainingAttempts?: number }> {
    const normalizedEmail = email.toLowerCase().trim();

    // Dev bypass test
    if (
      process.env.NODE_ENV !== 'production' &&
      process.env.NODE_ENV !== 'test' &&
      code === '123456'
    ) {
      this.logger.log(`📧 [DEV OTP BYPASS] Accepted OTP 123456 for ${normalizedEmail}`);
      await this.redis.del(this.emailOtpKey(normalizedEmail));
      await this.redis.del(this.emailOtpAttemptsKey(normalizedEmail));
      return { success: true };
    }

    const storedCode = await this.redis.get(this.emailOtpKey(normalizedEmail));

    if (!storedCode) {
      return { success: false, reason: 'EXPIRED' };
    }

    if (storedCode === code) {
      await this.redis.del(this.emailOtpKey(normalizedEmail));
      await this.redis.del(this.emailOtpAttemptsKey(normalizedEmail));
      return { success: true };
    }

    // Sai mã -> tăng số lần thử
    const attemptsKey = this.emailOtpAttemptsKey(normalizedEmail);
    const attempts = await this.redis.incr(attemptsKey);
    await this.redis.expire(attemptsKey, 10 * 60);

    const remaining = 5 - attempts;

    if (attempts >= 5) {
      // Vô hiệu hóa ngay mã OTP này
      await this.redis.del(this.emailOtpKey(normalizedEmail));
      await this.redis.del(attemptsKey);
      this.logger.warn(`📧 Email OTP for ${normalizedEmail} invalidated after 5 failed attempts.`);
      return { success: false, reason: 'MAX_ATTEMPTS', remainingAttempts: 0 };
    }

    return { success: false, reason: 'INVALID_CODE', remainingAttempts: remaining };
  }
}
