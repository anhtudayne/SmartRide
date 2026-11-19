import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OtpService } from './otp.service.js';
import { ConfigService } from '@nestjs/config';

// Mock Redis
const mockRedis = {
  get: vi.fn(),
  setex: vi.fn(),
  del: vi.fn(),
  incr: vi.fn(),
  expire: vi.fn(),
  ttl: vi.fn(),
  on: vi.fn(),
};

vi.mock('ioredis', () => {
  return {
    Redis: vi.fn().mockImplementation(function () {
      return mockRedis;
    }),
    default: vi.fn().mockImplementation(function () {
      return mockRedis;
    }),
  };
});


describe('OtpService', () => {
  let service: OtpService;

  beforeEach(() => {
    vi.clearAllMocks();

    const configService = {
      get: vi.fn((key: string, defaultValue?: unknown) => {
        const config: Record<string, unknown> = {
          REDIS_HOST: 'localhost',
          REDIS_PORT: 6379,
          OTP_EXPIRY_MINUTES: 5,
          OTP_MAX_ATTEMPTS: 5,
          OTP_LOCK_MINUTES: 15,
        };
        return config[key] ?? defaultValue;
      }),
    } as unknown as ConfigService;

    service = new OtpService(configService);
  });

  describe('isLocked', () => {
    it('should return true when phone is locked', async () => {
      mockRedis.get.mockResolvedValue('locked');
      expect(await service.isLocked('0901234567')).toBe(true);
    });

    it('should return false when phone is not locked', async () => {
      mockRedis.get.mockResolvedValue(null);
      expect(await service.isLocked('0901234567')).toBe(false);
    });
  });

  describe('generateOtp', () => {
    it('should generate a 6-digit OTP code', async () => {
      const code = await service.generateOtp('0901234567');
      expect(code).toMatch(/^\d{6}$/);
    });

    it('should store OTP in Redis with correct TTL (5 minutes)', async () => {
      await service.generateOtp('0901234567');
      expect(mockRedis.setex).toHaveBeenCalledWith(
        'otp:0901234567',
        300, // 5 * 60
        expect.any(String),
      );
    });

    it('should reset attempt counter', async () => {
      await service.generateOtp('0901234567');
      expect(mockRedis.del).toHaveBeenCalledWith('otp_attempts:0901234567');
    });
  });

  describe('verifyOtp', () => {
    it('should return true for correct OTP', async () => {
      mockRedis.get.mockResolvedValue('123456');
      const result = await service.verifyOtp('0901234567', '123456');
      expect(result).toBe(true);
    });

    it('should clean up OTP and attempts after successful verification', async () => {
      mockRedis.get.mockResolvedValue('123456');
      await service.verifyOtp('0901234567', '123456');
      expect(mockRedis.del).toHaveBeenCalledWith('otp:0901234567');
      expect(mockRedis.del).toHaveBeenCalledWith('otp_attempts:0901234567');
    });

    it('should return false for expired/non-existent OTP', async () => {
      mockRedis.get.mockResolvedValue(null);
      const result = await service.verifyOtp('0901234567', '123456');
      expect(result).toBe(false);
    });

    it('should return false for wrong OTP and increment attempts', async () => {
      mockRedis.get.mockResolvedValue('123456');
      mockRedis.incr.mockResolvedValue(1);
      const result = await service.verifyOtp('0901234567', '999999');
      expect(result).toBe(false);
      expect(mockRedis.incr).toHaveBeenCalledWith('otp_attempts:0901234567');
    });

    it('should lock phone after 5 failed attempts', async () => {
      mockRedis.get.mockResolvedValue('123456');
      mockRedis.incr.mockResolvedValue(5); // 5th attempt

      await service.verifyOtp('0901234567', '999999');

      // Should set lock key with 15 min TTL
      expect(mockRedis.setex).toHaveBeenCalledWith(
        'otp_lock:0901234567',
        900, // 15 * 60
        'locked',
      );

      // Should clean up OTP and attempts
      expect(mockRedis.del).toHaveBeenCalledWith('otp:0901234567');
      expect(mockRedis.del).toHaveBeenCalledWith('otp_attempts:0901234567');
    });

    it('should NOT lock phone before 5 failed attempts', async () => {
      mockRedis.get.mockResolvedValue('123456');
      mockRedis.incr.mockResolvedValue(3); // 3rd attempt

      await service.verifyOtp('0901234567', '999999');

      // Should NOT set lock key
      expect(mockRedis.setex).not.toHaveBeenCalledWith(
        'otp_lock:0901234567',
        expect.any(Number),
        'locked',
      );
    });
  });

  describe('getRemainingAttempts', () => {
    it('should return max attempts when no attempts made', async () => {
      mockRedis.get.mockResolvedValue(null);
      const remaining = await service.getRemainingAttempts('0901234567');
      expect(remaining).toBe(5);
    });

    it('should return correct remaining attempts', async () => {
      mockRedis.get.mockResolvedValue('3');
      const remaining = await service.getRemainingAttempts('0901234567');
      expect(remaining).toBe(2);
    });
  });

  describe('generateEmailOtp & MailService integration', () => {
    it('should generate email otp and call mailService.sendOtpEmail when provided', async () => {
      const mockMailService = {
        sendOtpEmail: vi.fn().mockResolvedValue({ messageId: 'test-msg-id' }),
      };

      const configService = {
        get: vi.fn(),
      } as unknown as ConfigService;

      const serviceWithMail = new OtpService(configService, mockMailService as any);

      mockRedis.incr.mockResolvedValue(1);

      const code = await serviceWithMail.generateEmailOtp('test@smartride.vn');

      expect(code).toBeDefined();
      expect(code).toHaveLength(6);
      expect(mockRedis.setex).toHaveBeenCalledWith(
        'email_otp:test@smartride.vn',
        600,
        code,
      );
      expect(mockMailService.sendOtpEmail).toHaveBeenCalledWith(
        'test@smartride.vn',
        code,
        10,
      );
    });

    it('should not fail if mailService throws an error', async () => {
      const mockMailService = {
        sendOtpEmail: vi.fn().mockRejectedValue(new Error('SMTP Connection Refused')),
      };

      const configService = {
        get: vi.fn(),
      } as unknown as ConfigService;

      const serviceWithMail = new OtpService(configService, mockMailService as any);
      mockRedis.incr.mockResolvedValue(1);

      const code = await serviceWithMail.generateEmailOtp('test@smartride.vn');
      expect(code).toBeDefined();
      expect(code).toHaveLength(6);
    });
  });
});
