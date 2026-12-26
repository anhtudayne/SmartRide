import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';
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
  GoogleAuthDto,
  ForgotPasswordDto,
  ResetPasswordDto,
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
  private googleClient: OAuth2Client;

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private otpService: OtpService,
    private config: ConfigService,
  ) {
    this.googleClient = new OAuth2Client({
      clientId: this.config.get<string>('GOOGLE_CLIENT_ID_WEB'),
      clientSecret: this.config.get<string>('GOOGLE_CLIENT_SECRET'),
    });
  }

  /**
   * UC 2.4.1: Đăng ký tài khoản mới (Bước 1 -> Bước 6)
   * Tạo tài khoản ở trạng thái PENDING_VERIFICATION, sinh mã OTP email 10 phút, tự hủy sau 15 phút nếu chưa verify
   */
  async register(dto: RegisterDto) {
    const { fullname, phone, email, password } = dto;
    const normalizedEmail = email.toLowerCase().trim();
    const normalizedPhone = phone.trim();

    // 1. Kiểm tra tài khoản đã tồn tại theo Email hoặc SĐT
    const [existingByEmail, existingByPhone] = await Promise.all([
      this.prisma.userAccount.findUnique({
        where: { email: normalizedEmail },
        include: { user: true },
      }),
      this.prisma.userAccount.findUnique({
        where: { phone: normalizedPhone },
        include: { user: true },
      }),
    ]);

    // Luồng A2: Email/SĐT đã thuộc tài khoản đã xác minh (ACTIVE)
    if (existingByEmail && existingByEmail.status === AccountStatus.ACTIVE) {
      throw new ConflictException(
        'Email này đã được sử dụng bởi một tài khoản đã xác minh. Vui lòng chuyển sang Đăng nhập.',
      );
    }
    if (existingByPhone && existingByPhone.status === AccountStatus.ACTIVE) {
      throw new ConflictException(
        'Số điện thoại này đã được sử dụng bởi một tài khoản đã xác minh. Vui lòng chuyển sang Đăng nhập.',
      );
    }

    // Nếu có 2 tài khoản pending khác nhau trùng 1 cái email và 1 cái phone -> dọn dẹp cả 2 để tạo mới
    if (existingByEmail && existingByPhone && existingByEmail.id !== existingByPhone.id) {
      await this.prisma.userAccount.delete({ where: { id: existingByEmail.id } });
      await this.prisma.user.delete({ where: { id: existingByEmail.userId } });
      await this.prisma.userAccount.delete({ where: { id: existingByPhone.id } });
      await this.prisma.user.delete({ where: { id: existingByPhone.userId } });
    } else {
      const pendingAccount = existingByEmail || existingByPhone;
      if (pendingAccount) {
        // Luồng A2.c: Tài khoản đang ở trạng thái CHƯA XÁC MINH (PENDING_VERIFICATION)
        const diffMinutes =
          (Date.now() - new Date(pendingAccount.createdAt).getTime()) / (1000 * 60);

        if (diffMinutes > 15) {
          this.logger.log(`Tài khoản chờ xác minh ${normalizedEmail} đã quá 15 phút -> Xóa tài khoản cũ để tạo lại`);
          await this.prisma.userAccount.delete({ where: { id: pendingAccount.id } });
          await this.prisma.user.delete({ where: { id: pendingAccount.userId } });
        } else {
          // Tài khoản chưa xác minh trong vòng 15 phút -> Áp dụng quy tắc gửi lại OTP (Luồng A2.c / A2.d)
          const cooldownTTL = await this.otpService.checkEmailResendCooldown(normalizedEmail);
          if (cooldownTTL > 0) {
            throw new BadRequestException(
              `Vui lòng chờ ${cooldownTTL} giây trước khi yêu cầu gửi lại mã OTP.`,
            );
          }

          const isHourlyLimitReached = await this.otpService.checkEmailHourlyLimit(normalizedEmail);
          if (isHourlyLimitReached) {
            throw new BadRequestException(
              'Bạn đã đạt giới hạn 5 lần gửi mã OTP trong 1 giờ. Vui lòng thử lại sau.',
            );
          }

          // Cập nhật lại thông tin mới nhất bao gồm cả Email, SĐT và mật khẩu mới
          const salt = await bcrypt.genSalt(10);
          const newPasswordHash = await bcrypt.hash(password, salt);

          await this.prisma.$transaction([
            this.prisma.user.update({
              where: { id: pendingAccount.userId },
              data: { fullname: fullname.trim() },
            }),
            this.prisma.userAccount.update({
              where: { id: pendingAccount.id },
              data: {
                phone: normalizedPhone,
                email: normalizedEmail,
                passwordHash: newPasswordHash,
              },
            }),
          ]);

          // Sinh và gửi mã OTP mới qua email
          await this.otpService.generateEmailOtp(normalizedEmail);

          return {
            message: 'Tài khoản đang chờ xác minh. Mã OTP mới đã được gửi tới email của bạn.',
            email: normalizedEmail,
            isPendingExisting: true,
            expiresInMinutes: 10,
          };
        }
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
   * Quên mật khẩu — gửi mã OTP 6 số qua email
   */
  async forgotPassword(dto: ForgotPasswordDto) {
    const rawInput = dto.phoneOrEmail.trim();
    const normalizedInput = rawInput.toLowerCase();

    // Tìm tài khoản theo Email hoặc SĐT
    const account = await this.prisma.userAccount.findFirst({
      where: {
        OR: [{ email: normalizedInput }, { phone: rawInput }],
      },
      include: { user: true },
    });

    if (!account) {
      throw new NotFoundException(
        'Không tìm thấy tài khoản nào khớp với thông tin đã nhập.',
      );
    }

    if (account.status !== AccountStatus.ACTIVE) {
      throw new BadRequestException(
        'Tài khoản này chưa được kích hoạt hoặc đang bị tạm khóa.',
      );
    }

    // Kiểm tra cooldown 60s
    const cooldownTTL = await this.otpService.checkEmailResendCooldown(account.email);
    if (cooldownTTL > 0) {
      throw new BadRequestException(
        `Vui lòng chờ ${cooldownTTL} giây trước khi yêu cầu gửi lại mã OTP.`,
      );
    }

    // Kiểm tra giới hạn 5 lần/giờ
    const isHourlyLimitReached = await this.otpService.checkEmailHourlyLimit(account.email);
    if (isHourlyLimitReached) {
      throw new BadRequestException(
        'Bạn đã vượt quá giới hạn 5 lần gửi mã OTP trong 1 giờ. Vui lòng thử lại sau.',
      );
    }

    // Sinh mã OTP và gửi qua email
    await this.otpService.generateResetPasswordOtp(account.email);

    return {
      message: `Mã OTP đặt lại mật khẩu đã được gửi đến email ${account.email}.`,
      email: account.email,
      phone: account.phone,
      expiresInMinutes: 10,
    };
  }

  /**
   * Xác thực OTP và đặt lại mật khẩu mới
   */
  async resetPassword(dto: ResetPasswordDto) {
    const { phoneOrEmail, code, newPassword } = dto;
    const rawInput = phoneOrEmail.trim();
    const normalizedInput = rawInput.toLowerCase();

    const account = await this.prisma.userAccount.findFirst({
      where: {
        OR: [{ email: normalizedInput }, { phone: rawInput }],
      },
    });

    if (!account) {
      throw new NotFoundException('Không tìm thấy tài khoản để đặt lại mật khẩu.');
    }

    // Xác thực OTP
    const verifyResult = await this.otpService.verifyEmailOtp(account.email, code);
    if (!verifyResult.success) {
      if (verifyResult.reason === 'EXPIRED') {
        throw new BadRequestException('Mã OTP đã hết hạn. Vui lòng yêu cầu mã mới.');
      }
      if (verifyResult.reason === 'MAX_ATTEMPTS') {
        throw new BadRequestException(
          'Bạn đã nhập sai mã OTP quá 5 lần. Mã đã bị vô hiệu, vui lòng gửi lại mã mới.',
        );
      }
      throw new BadRequestException(
        `Mã OTP không chính xác. Bạn còn ${verifyResult.remainingAttempts} lần thử.`,
      );
    }

    // Hash mật khẩu mới
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    await this.prisma.userAccount.update({
      where: { id: account.id },
      data: { passwordHash },
    });

    this.logger.log(`🔑 Tài khoản ${account.email} đã đặt lại mật khẩu thành công!`);

    return {
      message: 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập ngay bằng mật khẩu mới.',
      success: true,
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
      expiresInMinutes: this.config.get<number>('OTP_EXPIRY_MINUTES', 10),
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

  /**
   * Đăng nhập / Đăng ký nhanh bằng Google OAuth
   */
  async loginWithGoogle(dto: GoogleAuthDto) {
    const rawToken = dto.idToken || dto.token || dto.accessToken;
    let googlePayload: {
      email?: string;
      name?: string;
      picture?: string;
      sub?: string;
      email_verified?: boolean;
    } | null = null;

    // 1. Nếu client truyền Authorization Code, đổi code lấy tokens
    if (dto.code && !rawToken) {
      try {
        const { tokens } = await this.googleClient.getToken(dto.code);
        if (tokens.id_token) {
          const ticket = await this.googleClient.verifyIdToken({
            idToken: tokens.id_token,
            audience: this.getGoogleAudiences(),
          });
          googlePayload = ticket.getPayload() as any;
        } else if (tokens.access_token) {
          googlePayload = await this.fetchGoogleUserInfo(tokens.access_token);
        }
      } catch (err) {
        this.logger.error(`Đổi Google auth code thất bại: ${err}`);
        throw new BadRequestException('Mã xác thực Google code không hợp lệ');
      }
    }

    // 2. Thử xác thực dưới dạng Google ID Token
    if (!googlePayload && rawToken) {
      try {
        const ticket = await this.googleClient.verifyIdToken({
          idToken: rawToken,
          audience: this.getGoogleAudiences(),
        });
        googlePayload = ticket.getPayload() as any;
      } catch (err: any) {
        this.logger.debug(`verifyIdToken không thành công, thử qua userinfo: ${err?.message}`);
        // Thử xác thực như Google Access Token
        googlePayload = await this.fetchGoogleUserInfo(rawToken);
      }
    }

    if (!googlePayload || !googlePayload.email) {
      throw new UnauthorizedException(
        'Không thể xác thực danh tính Google. Token không hợp lệ hoặc đã hết hạn.',
      );
    }

    if (googlePayload.email_verified === false) {
      throw new BadRequestException('Email tài khoản Google chưa được xác minh.');
    }

    const normalizedEmail = googlePayload.email.toLowerCase().trim();

    // 3. Tìm tài khoản theo email
    let account = await this.prisma.userAccount.findUnique({
      where: { email: normalizedEmail },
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

    if (account) {
      // Kiểm tra trạng thái tài khoản
      if (account.status === AccountStatus.BANNED) {
        throw new UnauthorizedException('Tài khoản của bạn đã bị cấm khỏi hệ thống.');
      }
      if (account.status === AccountStatus.INACTIVE) {
        throw new UnauthorizedException('Tài khoản của bạn đang bị tạm ngưng hoạt động.');
      }

      // Nếu đang PENDING_VERIFICATION thì tự động kích hoạt ACTIVE vì Google đã verify email
      if (account.status === (AccountStatus.PENDING_VERIFICATION as any)) {
        await this.prisma.userAccount.update({
          where: { id: account.id },
          data: { status: AccountStatus.ACTIVE },
        });
        account.status = AccountStatus.ACTIVE;
      }

      // Cập nhật avatar nếu user chưa có avatar
      if (!account.user.avatarUrl && googlePayload.picture) {
        await this.prisma.user.update({
          where: { id: account.userId },
          data: { avatarUrl: googlePayload.picture },
        });
        account.user.avatarUrl = googlePayload.picture;
      }

      // Cập nhật thời điểm đăng nhập cuối
      await this.prisma.userAccount.update({
        where: { id: account.id },
        data: { lastLoginAt: new Date() },
      });
    } else {
      // 4. Nếu chưa có tài khoản, tạo mới người dùng với vai trò PASSENGER
      const fullname = googlePayload.name || 'Người dùng Google';
      const avatarUrl = googlePayload.picture || null;
      const randomPassword = uuidv4();
      const passwordHash = await bcrypt.hash(randomPassword, 10);
      const tempPhone = `google_${googlePayload.sub?.slice(0, 10) || uuidv4().replace(/-/g, '').slice(0, 10)}`;

      const newUser = await this.prisma.user.create({
        data: {
          fullname,
          avatarUrl,
          account: {
            create: {
              email: normalizedEmail,
              phone: tempPhone,
              passwordHash,
              role: Role.PASSENGER,
              status: AccountStatus.ACTIVE,
              lastLoginAt: new Date(),
            },
          },
        },
        include: {
          account: true,
          driver: {
            include: {
              vehicles: true,
            },
          },
        },
      });

      account = {
        ...newUser.account!,
        user: newUser,
      };
      this.logger.log(`Tạo mới tài khoản qua Google: ${normalizedEmail} (ID: ${newUser.id})`);
    }

    // Kiểm tra nếu đăng nhập yêu cầu vai trò DRIVER nhưng tài khoản không phải DRIVER
    if (dto.role === Role.DRIVER && account.role !== Role.DRIVER) {
      throw new UnauthorizedException(
        'Tài khoản này là Hành khách (PASSENGER), chưa có quyền Tài xế.',
      );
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
        dateOfBirth: account.user.dateOfBirth,
        gender: account.user.gender,
        avatarUrl: account.user.avatarUrl,
        account: {
          id: account.id,
          userId: account.userId,
          phone: account.phone,
          email: account.email,
          role: account.role,
          status: account.status,
        },
        driver: account.user.driver
          ? {
              id: account.user.driver.id,
              acceptanceStrategy: account.user.driver.acceptanceStrategy,
              vehicles: account.user.driver.vehicles,
            }
          : null,
      },
    };
  }

  private getGoogleAudiences(): string[] {
    const webId = this.config.get<string>('GOOGLE_CLIENT_ID_WEB');
    const androidId = this.config.get<string>('GOOGLE_CLIENT_ID_ANDROID');
    const iosId = this.config.get<string>('GOOGLE_CLIENT_ID_IOS');
    return [webId, androidId, iosId].filter(Boolean) as string[];
  }

  private async fetchGoogleUserInfo(accessToken: string): Promise<{
    email?: string;
    name?: string;
    picture?: string;
    sub?: string;
    email_verified?: boolean;
  } | null> {
    try {
      const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        return (await res.json()) as any;
      }
    } catch {
      // ignore
    }
    return null;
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
