import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly redis: Redis;
  private readonly otpExpiryMinutes: number;
  private readonly maxAttempts: number;
  private readonly lockMinutes: number;

  constructor(private config: ConfigService) {
    this.redis = new Redis({
      host: config.get<string>('REDIS_HOST', 'localhost'),
      port: config.get<number>('REDIS_PORT', 6379),
      password: config.get<string>('REDIS_PASSWORD') || undefined,
    });
    this.redis.on('error', (err) => {
      this.logger.warn(`Redis connection issue in OtpService: ${err.message}`);
    });
    this.otpExpiryMinutes = config.get<number>('OTP_EXPIRY_MINUTES', 5);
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
}
