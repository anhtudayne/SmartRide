import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from './otp.service.js';
import { RequestOtpDto } from './dto/request-otp.dto.js';
import { VerifyOtpDto } from './dto/verify-otp.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { Role } from '@prisma/client';

interface JwtPayload {
  sub: number;
  accountId: number;
  role: Role;
  phone: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private otpService: OtpService,
    private config: ConfigService,
  ) {}

  /**
   * UC-01: Request OTP — sends OTP to phone number
   */
  async requestOtp(dto: RequestOtpDto) {
    const { phone } = dto;

    // Check if phone is locked
    if (await this.otpService.isLocked(phone)) {
      const ttl = await this.otpService.getLockTTL(phone);
      throw new BadRequestException(
        `Số điện thoại bị khoá. Thử lại sau ${Math.ceil(ttl / 60)} phút.`,
      );
    }

    await this.otpService.generateOtp(phone);

    return {
      message: 'OTP đã được gửi',
      expiresInMinutes: this.config.get<number>('OTP_EXPIRY_MINUTES', 5),
    };
  }

  /**
   * UC-01: Verify OTP — authenticate or create new user
   */
  async verifyOtp(dto: VerifyOtpDto) {
    const { phone, code, fullname, role } = dto;

    // Check if phone is locked
    if (await this.otpService.isLocked(phone)) {
      const ttl = await this.otpService.getLockTTL(phone);
      throw new BadRequestException(
        `Số điện thoại bị khoá. Thử lại sau ${Math.ceil(ttl / 60)} phút.`,
      );
    }

    // Verify OTP
    const isValid = await this.otpService.verifyOtp(phone, code);
    if (!isValid) {
      const remaining = await this.otpService.getRemainingAttempts(phone);
      if (remaining <= 0) {
        throw new BadRequestException(
          `Sai OTP quá ${this.config.get('OTP_MAX_ATTEMPTS', 5)} lần. Số điện thoại bị khoá ${this.config.get('OTP_LOCK_MINUTES', 15)} phút.`,
        );
      }
      throw new UnauthorizedException(
        `Mã OTP không đúng. Còn ${remaining} lần thử.`,
      );
    }

    // Find or create user account
    let account = await this.prisma.userAccount.findUnique({
      where: { phone },
      include: { user: true },
    });

    if (!account) {
      // New user — create User + UserAccount
      const randomPassword = uuidv4();
      const passwordHash = await bcrypt.hash(randomPassword, 10);

      const user = await this.prisma.user.create({
        data: {
          fullname: fullname || `User_${phone.slice(-4)}`,
          account: {
            create: {
              phone,
              email: `${phone}@smartride.placeholder`,
              passwordHash,
              role: role || Role.PASSENGER,
            },
          },
        },
        include: { account: true },
      });
      account = (await this.prisma.userAccount.findUnique({
        where: { userId: user.id },
        include: { user: true },
      }))!;
    } else {
      // Update last login
      await this.prisma.userAccount.update({
        where: { id: account.id },
        data: { lastLoginAt: new Date() },
      });
    }

    // Generate tokens
    const tokens = await this.generateTokens({
      sub: account!.userId,
      accountId: account!.id,
      role: account!.role,
      phone: account!.phone,
    });

    return {
      ...tokens,
      user: {
        id: account!.userId,
        phone: account!.phone,
        fullname: account!.user.fullname,
        role: account!.role,
      },
    };
  }

  /**
   * Refresh access token
   */
  async refreshToken(dto: RefreshTokenDto) {
    try {
      const payload = this.jwtService.verify(dto.refreshToken, {
        secret: this.config.get<string>('JWT_SECRET'),
      });

      const account = await this.prisma.userAccount.findUnique({
        where: { id: payload.accountId },
        include: { user: true },
      });

      if (!account || account.status !== 'ACTIVE') {
        throw new UnauthorizedException('Tài khoản không hợp lệ');
      }

      const tokens = await this.generateTokens({
        sub: account.userId,
        accountId: account.id,
        role: account.role,
        phone: account.phone,
      });

      return {
        ...tokens,
        user: {
          id: account.userId,
          phone: account.phone,
          fullname: account.user.fullname,
          role: account.role,
        },
      };
    } catch {
      throw new UnauthorizedException('Refresh token không hợp lệ hoặc đã hết hạn');
    }
  }

  private async generateTokens(payload: JwtPayload) {
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        expiresIn: this.config.get<string>('JWT_ACCESS_EXPIRATION', '15m') as any,
      }),
      this.jwtService.signAsync(payload, {
        expiresIn: this.config.get<string>('JWT_REFRESH_EXPIRATION', '7d') as any,
      }),
    ]);

    return { accessToken, refreshToken };
  }
}
