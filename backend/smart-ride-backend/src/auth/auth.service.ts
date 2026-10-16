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
import { OAuth2Client } from 'google-auth-library';
import { Redis } from 'ioredis';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from './otp.service.js';
import {
  RequestOtpDto,
  VerifyOtpDto,
  RefreshTokenDto,
  GoogleAuthDto,
  LoginDto,
} from './dto/index.js';
import { Role, AccountStatus } from '@prisma/client';

interface JwtPayload {
  sub: number;
  accountId: number;
  role: Role;
  phone: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly googleClient: OAuth2Client;
  private readonly redis: Redis;
  private readonly maxLoginAttempts = 5;
  private readonly lockoutMinutes = 15;

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private otpService: OtpService,
    private config: ConfigService,
  ) {
    this.googleClient = new OAuth2Client();
    this.redis = new Redis({
      host: config.get<string>('REDIS_HOST', 'localhost'),
      port: config.get<number>('REDIS_PORT', 6379),
      password: config.get<string>('REDIS_PASSWORD'),
    });
  }

  /**
   * UC-01: Request OTP — sends OTP to phone number
   */
  async requestOtp(dto: RequestOtpDto) {
    const { phone } = dto;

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

    if (await this.otpService.isLocked(phone)) {
      const ttl = await this.otpService.getLockTTL(phone);
      throw new BadRequestException(
        `Số điện thoại bị khoá. Thử lại sau ${Math.ceil(ttl / 60)} phút.`,
      );
    }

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

    let account = await this.prisma.userAccount.findUnique({
      where: { phone },
      include: { user: true },
    });

    if (!account) {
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
              status: AccountStatus.ACTIVE,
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
      await this.prisma.userAccount.update({
        where: { id: account.id },
        data: { lastLoginAt: new Date() },
      });
    }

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
        email: account!.email,
        fullname: account!.user.fullname,
        role: account!.role,
      },
    };
  }

  /**
   * Đăng nhập bằng Google OAuth (Dành cho Hành khách)
   * Kiểm tra chính xác Audience và xử lý Account Linking nếu email đã tồn tại
   */
  async googleLogin(dto: GoogleAuthDto) {
    let payload;
    try {
      const audiences = [
        this.config.get<string>('GOOGLE_CLIENT_ID_WEB', ''),
        this.config.get<string>('GOOGLE_CLIENT_ID_ANDROID', ''),
        this.config.get<string>('GOOGLE_CLIENT_ID_IOS', ''),
      ].filter(Boolean);

      const ticket = await this.googleClient.verifyIdToken({
        idToken: dto.idToken,
        audience: audiences.length > 0 ? audiences : undefined,
      });
      payload = ticket.getPayload();
    } catch (error) {
      this.logger.error('Google token verification failed', error);
      throw new UnauthorizedException('Xác thực tài khoản Google không thành công');
    }

    if (!payload || !payload.email) {
      throw new UnauthorizedException('Token Google không hợp lệ hoặc thiếu thông tin Email');
    }

    const email = payload.email.toLowerCase();
    const fullname = payload.name || `User_${email.split('@')[0]}`;
    const avatarUrl = payload.picture;

    // Tìm tài khoản theo email (Account Linking)
    let account = await this.prisma.userAccount.findUnique({
      where: { email },
      include: { user: true },
    });

    if (account) {
      // Nếu tài khoản đã tồn tại
      if (account.status === AccountStatus.BANNED) {
        throw new UnauthorizedException('Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.');
      }

      // Cập nhật avatar nếu trước đó chưa có
      if (!account.user.avatarUrl && avatarUrl) {
        await this.prisma.user.update({
          where: { id: account.userId },
          data: { avatarUrl },
        });
      }

      await this.prisma.userAccount.update({
        where: { id: account.id },
        data: { lastLoginAt: new Date() },
      });
    } else {
      // Người dùng mới -> Tự động đăng ký vai trò PASSENGER
      const placeholderPhone = `gg_${payload.sub.slice(0, 8)}_${Date.now().toString().slice(-4)}`;
      const randomPassword = uuidv4();
      const passwordHash = await bcrypt.hash(randomPassword, 10);

      const newUser = await this.prisma.user.create({
        data: {
          fullname,
          avatarUrl,
          account: {
            create: {
              phone: placeholderPhone,
              email,
              passwordHash,
              role: Role.PASSENGER,
              status: AccountStatus.ACTIVE,
            },
          },
        },
        include: { account: true },
      });

      account = (await this.prisma.userAccount.findUnique({
        where: { userId: newUser.id },
        include: { user: true },
      }))!;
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
        email: account.email,
        fullname: account.user.fullname,
        avatarUrl: account.user.avatarUrl,
        role: account.role,
      },
    };
  }

  /**
   * Đăng nhập bằng Email/SĐT + Mật khẩu (Dành cho Tài xế do Admin cấp & Admin)
   * Tích hợp Brute-force Lockout qua Redis và Anti-User Enumeration
   */
  async login(dto: LoginDto) {
    const { identifier, password } = dto;
    const lockKey = `login_lock:${identifier}`;
    const attemptsKey = `login_attempts:${identifier}`;

    // Kiểm tra khóa tạm sau nhiều lần đăng nhập sai
    const isLocked = await this.redis.get(lockKey);
    if (isLocked) {
      const ttl = await this.redis.ttl(lockKey);
      throw new BadRequestException(
        `Đăng nhập thất bại quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(ttl / 60)} phút.`,
      );
    }

    // Tìm kiếm bằng số điện thoại hoặc email
    const account = await this.prisma.userAccount.findFirst({
      where: {
        OR: [{ phone: identifier }, { email: identifier }],
      },
      include: { user: true },
    });

    // Anti-user enumeration: Báo lỗi chung nếu tài khoản không tồn tại
    if (!account) {
      await this.handleFailedLogin(identifier);
      throw new UnauthorizedException('Thông tin đăng nhập hoặc mật khẩu không chính xác.');
    }

    // So khớp mật khẩu
    const isPasswordValid = await bcrypt.compare(password, account.passwordHash);
    if (!isPasswordValid) {
      await this.handleFailedLogin(identifier);
      throw new UnauthorizedException('Thông tin đăng nhập hoặc mật khẩu không chính xác.');
    }

    // Kiểm tra trạng thái tài khoản
    if (account.status === AccountStatus.BANNED) {
      throw new UnauthorizedException('Tài khoản đã bị tạm khóa do vi phạm chính sách.');
    }

    if (account.status === AccountStatus.INACTIVE) {
      if (account.role === Role.DRIVER) {
        throw new UnauthorizedException(
          'Hồ sơ tài xế đang được Admin thẩm định hoặc chưa kích hoạt.',
        );
      }
      throw new UnauthorizedException('Tài khoản chưa được kích hoạt.');
    }

    // Đăng nhập thành công -> Xóa bộ đếm thất bại
    await this.redis.del(attemptsKey);
    await this.redis.del(lockKey);

    await this.prisma.userAccount.update({
      where: { id: account.id },
      data: { lastLoginAt: new Date() },
    });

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
        email: account.email,
        fullname: account.user.fullname,
        avatarUrl: account.user.avatarUrl,
        role: account.role,
      },
    };
  }

  private async handleFailedLogin(identifier: string) {
    const attemptsKey = `login_attempts:${identifier}`;
    const lockKey = `login_lock:${identifier}`;

    const attempts = await this.redis.incr(attemptsKey);
    await this.redis.expire(attemptsKey, this.lockoutMinutes * 60);

    if (attempts >= this.maxLoginAttempts) {
      await this.redis.setex(lockKey, this.lockoutMinutes * 60, 'locked');
      await this.redis.del(attemptsKey);
      this.logger.warn(`🔒 Tài khoản ${identifier} bị khóa ${this.lockoutMinutes} phút do thử sai nhiều lần`);
    }
  }

  /**
   * Làm mới Access Token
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

      if (!account || account.status !== AccountStatus.ACTIVE) {
        throw new UnauthorizedException('Tài khoản không hợp lệ hoặc đã bị khóa');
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
          email: account.email,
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
