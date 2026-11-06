import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from './otp.service.js';
import {
  RequestOtpDto,
  VerifyOtpDto,
  RefreshTokenDto,
  LoginDto,
  RegisterDto,
  VerifyRegisterOtpDto,
  ResendRegisterOtpDto,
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

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private otpService: OtpService,
    private config: ConfigService,
  ) {}

  /**
   * UC 2.4.1: Đăng ký tài khoản mới (Bước 1 -> Bước 6)
   * Tạo tài khoản ở trạng thái PENDING_VERIFICATION, sinh mã OTP email 10 phút, tự hủy sau 15 phút nếu chưa verify
   */
  async register(dto: RegisterDto) {
    const { fullname, phone, email, password } = dto;
    const normalizedEmail = email.toLowerCase().trim();
    const normalizedPhone = phone.trim();

    // 1. Kiểm tra xem email hoặc SĐT đã thuộc về tài khoản đã xác minh (ACTIVE) chưa
    const existingActiveAccount = await this.prisma.userAccount.findFirst({
      where: {
        OR: [{ email: normalizedEmail }, { phone: normalizedPhone }],
      },
      include: { user: true },
    });

    if (existingActiveAccount) {
      // Luồng A2: Email/SĐT đã thuộc tài khoản đã xác minh
      if (existingActiveAccount.status === AccountStatus.ACTIVE) {
        if (existingActiveAccount.email === normalizedEmail) {
          throw new ConflictException(
            'Email này đã được sử dụng bởi một tài khoản đã xác minh. Vui lòng chuyển sang Đăng nhập.',
          );
        }
        if (existingActiveAccount.phone === normalizedPhone) {
          throw new ConflictException(
            'Số điện thoại này đã được sử dụng bởi một tài khoản đã xác minh. Vui lòng chuyển sang Đăng nhập.',
          );
        }
      }

      // Luồng A2.c: Tài khoản đang ở trạng thái CHƯA XÁC MINH (PENDING_VERIFICATION)
      // Kiểm tra xem có quá 15 phút chưa: Nếu quá 15 phút, xóa tài khoản cũ để tạo mới
      const diffMinutes =
        (Date.now() - new Date(existingActiveAccount.createdAt).getTime()) / (1000 * 60);

      if (diffMinutes > 15) {
        this.logger.log(`Tài khoản chờ xác minh ${normalizedEmail} đã quá 15 phút -> Xóa tài khoản cũ để tạo lại`);
        await this.prisma.userAccount.delete({ where: { id: existingActiveAccount.id } });
        await this.prisma.user.delete({ where: { id: existingActiveAccount.userId } });
      } else {
        // Tài khoản chưa xác minh trong vòng 15 phút -> Áp dụng quy tắc gửi lại OTP (Luồng A2.c / A2.d)
        // Kiểm tra cooldown 60 giây
        const cooldownTTL = await this.otpService.checkEmailResendCooldown(normalizedEmail);
        if (cooldownTTL > 0) {
          throw new BadRequestException(
            `Vui lòng chờ ${cooldownTTL} giây trước khi yêu cầu gửi lại mã OTP.`,
          );
        }

        // Kiểm tra giới hạn 5 lần/giờ
        const isHourlyLimitReached = await this.otpService.checkEmailHourlyLimit(normalizedEmail);
        if (isHourlyLimitReached) {
          throw new BadRequestException(
            'Bạn đã đạt giới hạn 5 lần gửi mã OTP trong 1 giờ. Vui lòng thử lại sau.',
          );
        }

        // Cập nhật lại thông tin mới nhất và mật khẩu nếu người dùng thay đổi khi gửi lại
        const salt = await bcrypt.genSalt(10);
        const newPasswordHash = await bcrypt.hash(password, salt);

        await this.prisma.$transaction([
          this.prisma.user.update({
            where: { id: existingActiveAccount.userId },
            data: { fullname: fullname.trim() },
          }),
          this.prisma.userAccount.update({
            where: { id: existingActiveAccount.id },
            data: {
              phone: normalizedPhone,
              passwordHash: newPasswordHash,
            },
          }),
        ]);

        // Sinh và gửi mã OTP mới qua email (log console)
        await this.otpService.generateEmailOtp(normalizedEmail);

        return {
          message: 'Tài khoản đang chờ xác minh. Mã OTP mới đã được gửi tới email của bạn.',
          email: normalizedEmail,
          isPendingExisting: true,
          expiresInMinutes: 10,
        };
      }
    }

    // 2. Hash mật khẩu bằng bcrypt
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // 3. Tạo User + UserAccount với role PASSENGER, trạng thái PENDING_VERIFICATION
    await this.prisma.user.create({
      data: {
        fullname: fullname.trim(),
        account: {
          create: {
            phone: normalizedPhone,
            email: normalizedEmail,
            passwordHash,
            role: Role.PASSENGER,
            status: AccountStatus.PENDING_VERIFICATION as any,
          },
        },
      },
    });

    // 4. Sinh mã OTP 6 số (hiệu lực 10 phút) và log ra console (mock email)
    await this.otpService.generateEmailOtp(normalizedEmail);

    return {
      message: 'Đăng ký thành công! Vui lòng nhập mã OTP đã gửi tới email để xác thực tài khoản.',
      email: normalizedEmail,
      expiresInMinutes: 10,
    };
  }

  /**
   * UC 2.4.1: Xác thực OTP Email hoàn tất đăng ký (Bước 7 -> Bước 10)
   */
  async verifyRegisterOtp(dto: VerifyRegisterOtpDto) {
    const { email, code } = dto;
    const normalizedEmail = email.toLowerCase().trim();

    // 1. Tìm tài khoản chờ xác minh
    const account = await this.prisma.userAccount.findUnique({
      where: { email: normalizedEmail },
      include: { user: true },
    });

    if (!account) {
      throw new BadRequestException('Không tìm thấy tài khoản đăng ký với email này.');
    }

    if (account.status === AccountStatus.ACTIVE) {
      return {
        message: 'Tài khoản này đã được xác minh trước đó. Vui lòng đăng nhập.',
        alreadyVerified: true,
      };
    }

    // Kiểm tra xem tài khoản PENDING_VERIFICATION có bị quá 15 phút chưa
    const diffMinutes =
      (Date.now() - new Date(account.createdAt).getTime()) / (1000 * 60);

    if (diffMinutes > 15) {
      // Tự động xoá tài khoản quá hạn 15 phút theo đặc tả
      await this.prisma.userAccount.delete({ where: { id: account.id } });
      await this.prisma.user.delete({ where: { id: account.userId } });
      throw new BadRequestException(
        'Tài khoản chưa xác minh đã quá 15 phút và đã bị hệ thống huỷ. Vui lòng đăng ký lại.',
      );
    }

    // 2. Xác thực OTP
    const verifyResult = await this.otpService.verifyEmailOtp(normalizedEmail, code);

    if (!verifyResult.success) {
      if (verifyResult.reason === 'EXPIRED') {
        throw new BadRequestException(
          'Mã OTP đã hết hạn (quá 10 phút). Vui lòng nhấn "Gửi lại mã" để nhận mã mới.',
        );
      }
      if (verifyResult.reason === 'MAX_ATTEMPTS') {
        throw new BadRequestException(
          'Bạn đã nhập sai mã OTP quá 5 lần. Mã OTP đã bị vô hiệu. Vui lòng nhấn "Gửi lại mã" để nhận mã mới.',
        );
      }
      throw new BadRequestException(
        `Mã OTP không chính xác. Bạn còn ${verifyResult.remainingAttempts} lần thử.`,
      );
    }

    // 3. Đánh dấu tài khoản ACTIVE (đã xác minh email)
    await this.prisma.userAccount.update({
      where: { id: account.id },
      data: {
        status: AccountStatus.ACTIVE,
      },
    });

    this.logger.log(`🎉 Tài khoản ${normalizedEmail} đã xác minh email thành công và chuyển sang ACTIVE!`);

    return {
      message: 'Xác minh email thành công! Bạn có thể đăng nhập ngay bây giờ.',
      verified: true,
      email: normalizedEmail,
    };
  }

  /**
   * Gửi lại mã OTP xác thực Email
   */
  async resendRegisterOtp(dto: ResendRegisterOtpDto) {
    const { email } = dto;
    const normalizedEmail = email.toLowerCase().trim();

    const account = await this.prisma.userAccount.findUnique({
      where: { email: normalizedEmail },
    });

    if (!account) {
      throw new BadRequestException('Không tìm thấy tài khoản với email này.');
    }

    if (account.status === AccountStatus.ACTIVE) {
      throw new BadRequestException('Tài khoản này đã được xác minh email. Vui lòng đăng nhập.');
    }

    // Kiểm tra cooldown 60s
    const cooldownTTL = await this.otpService.checkEmailResendCooldown(normalizedEmail);
    if (cooldownTTL > 0) {
      throw new BadRequestException(
        `Vui lòng chờ ${cooldownTTL} giây trước khi gửi lại mã OTP mới.`,
      );
    }

    // Kiểm tra giới hạn 5 lần/giờ
    const isHourlyLimitReached = await this.otpService.checkEmailHourlyLimit(normalizedEmail);
    if (isHourlyLimitReached) {
      throw new BadRequestException(
        'Bạn đã đạt giới hạn 5 lần gửi mã OTP trong 1 giờ. Vui lòng thử lại sau.',
      );
    }

    await this.otpService.generateEmailOtp(normalizedEmail);

    return {
      message: 'Mã OTP mới đã được gửi đến email của bạn.',
      email: normalizedEmail,
      expiresInMinutes: 10,
    };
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
              email: `${phone}@smartride.temp`,
              passwordHash,
              role: role || Role.PASSENGER,
              status: AccountStatus.ACTIVE,
            },
          },
        },
        include: { account: { include: { user: true } } },
      });

      account = user.account;
    }

    if (!account || account.status !== AccountStatus.ACTIVE) {
      throw new UnauthorizedException('Tài khoản chưa được xác minh hoặc đang bị tạm khoá.');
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
        fullname: account.user.fullname,
        phone: account.phone,
        email: account.email,
        role: account.role,
      },
    };
  }

  /**
   * Làm mới Access Token
   */
  async refreshToken(dto: RefreshTokenDto) {
    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(
        dto.refreshToken,
        {
          secret: this.config.get<string>('JWT_REFRESH_SECRET') || this.config.get<string>('JWT_SECRET'),
        },
      );

      const account = await this.prisma.userAccount.findUnique({
        where: { id: payload.accountId },
      });

      if (!account || account.status !== AccountStatus.ACTIVE) {
        throw new UnauthorizedException('Tài khoản không hợp lệ hoặc đã bị khoá');
      }

      return this.generateTokens({
        sub: payload.sub,
        accountId: payload.accountId,
        role: payload.role,
        phone: payload.phone,
      });
    } catch {
      throw new UnauthorizedException('Refresh token không hợp lệ hoặc đã hết hạn');
    }
  }

  /**
   * Đăng nhập bằng Email/SĐT + Mật khẩu
   */
  async login(dto: LoginDto) {
    const { phoneOrEmail, password, role } = dto;
    const identifier = phoneOrEmail.trim().toLowerCase();

    const account = await this.prisma.userAccount.findFirst({
      where: {
        OR: [
          { phone: identifier },
          { email: identifier },
        ],
      },
      include: {
        user: {
          include: {
            driver: {
              include: {
                vehicles: true,
              },
            },
          },
        },
      },
    });

    if (!account) {
      throw new UnauthorizedException('Số điện thoại hoặc Email không tồn tại');
    }

    if (account.status === (AccountStatus.PENDING_VERIFICATION as any)) {
      throw new UnauthorizedException(
        'Tài khoản của bạn chưa xác minh email. Vui lòng nhập mã OTP để hoàn tất đăng ký.',
      );
    }

    if (account.status !== AccountStatus.ACTIVE) {
      throw new UnauthorizedException('Tài khoản đã bị tạm khoá hoặc ngưng hoạt động');
    }

    const isPasswordValid = await bcrypt
      .compare(password, account.passwordHash)
      .catch(() => false);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Mật khẩu không chính xác');
    }

    if (role === Role.DRIVER && account.role !== Role.DRIVER) {
      throw new UnauthorizedException(
        'Tài khoản này là Hành khách (PASSENGER), không có quyền Tài xế (DRIVER).',
      );
    }

    const currentAccount = account;

    await this.prisma.userAccount.update({
      where: { id: currentAccount.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.generateTokens({
      sub: currentAccount.userId,
      accountId: currentAccount.id,
      role: currentAccount.role,
      phone: currentAccount.phone,
    });

    return {
      ...tokens,
      user: {
        id: currentAccount.userId,
        fullname: currentAccount.user.fullname,
        dateOfBirth: currentAccount.user.dateOfBirth,
        gender: currentAccount.user.gender,
        avatarUrl: currentAccount.user.avatarUrl,
        account: {
          id: currentAccount.id,
          userId: currentAccount.userId,
          phone: currentAccount.phone,
          email: currentAccount.email,
          role: currentAccount.role,
          status: currentAccount.status,
        },
        driver: currentAccount.user.driver
          ? {
              id: currentAccount.user.driver.id,
              acceptanceStrategy: currentAccount.user.driver.acceptanceStrategy,
              vehicles: currentAccount.user.driver.vehicles,
            }
          : null,
      },
    };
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
