import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from '../auth/otp.service.js';
import {
  UpdateUserDto,
  VerifyChangeEmailOtpDto,
  ChangePasswordDto,
  DeleteAccountDto,
} from './dto/update-user.dto.js';
import { CloudinaryService } from '../common/cloudinary/cloudinary.service.js';
import { AccountStatus, BookingStatus, TripStatus } from '@prisma/client';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  private readonly redis: Redis;

  constructor(
    private prisma: PrismaService,
    private otpService: OtpService,
    private cloudinaryService: CloudinaryService,
    private configService: ConfigService,
  ) {
    this.redis = new Redis({
      host: this.configService.get<string>('REDIS_HOST', 'localhost'),
      port: this.configService.get<number>('REDIS_PORT', 6379),
      password: this.configService.get<string>('REDIS_PASSWORD') || undefined,
    });
    this.redis.on('error', (err) => {
      this.logger.warn(`Redis connection issue in UsersService: ${err.message}`);
    });
  }

  /**
   * UC 2.4.7: Xem hồ sơ cá nhân
   * Truy vấn đầy đủ thông tin User, Account (SĐT, Email, Role, Status, ngày tạo),
   * kèm chi tiết Tài xế nếu người dùng có vai trò Tài xế.
   */
  async getProfile(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        account: {
          select: {
            id: true,
            phone: true,
            email: true,
            role: true,
            status: true,
            lastLoginAt: true,
            createdAt: true,
          },
        },
        driver: {
          select: {
            id: true,
            acceptanceStrategy: true,
            statistics: true,
            operatingRoutes: true,
            vehicles: {
              select: {
                id: true,
                licensePlate: true,
                model: true,
                seatCapacity: true,
              },
            },
            _count: {
              select: {
                trips: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Người dùng không tồn tại');
    }

    // Định dạng response hiển thị rõ ràng theo đúng yêu cầu Use Case 2.4.7
    const isEmailVerified = user.account?.status === AccountStatus.ACTIVE;
    const isPhoneVerified = Boolean(user.account?.phone && isEmailVerified);

    return {
      id: user.id,
      fullname: user.fullname,
      dateOfBirth: user.dateOfBirth,
      gender: user.gender,
      avatarUrl: user.avatarUrl,
      createdAt: user.createdAt,
      account: user.account
        ? {
            ...user.account,
            isEmailVerified,
            isPhoneVerified,
          }
        : null,
      driver: user.driver
        ? {
            id: user.driver.id,
            acceptanceStrategy: user.driver.acceptanceStrategy,
            statistics: user.driver.statistics,
            operatingRoutes: user.driver.operatingRoutes,
            vehicles: user.driver.vehicles,
            totalTrips: user.driver._count?.trips || 0,
          }
        : null,
    };
  }

  /**
   * Upload ảnh đại diện lên Cloudinary (UC 2.4.8)
   */
  async uploadAvatar(userId: number, file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn tệp ảnh hợp lệ');
    }

    // Kiểm tra dung lượng file <= 5MB theo UC 2.4.8 Bước 5
    const MAX_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      throw new BadRequestException('Kích thước ảnh không được vượt quá 5MB');
    }

    // Kiểm tra định dạng ảnh
    if (!file.mimetype.startsWith('image/')) {
      throw new BadRequestException('Tệp tải lên phải là hình ảnh (JPG, PNG, WEBP)');
    }

    this.logger.log(`Uploading avatar for user ID ${userId} to Cloudinary...`);
    const uploadResult = await this.cloudinaryService.uploadImage(file, 'smartride/avatars');

    // Lưu link ảnh vào database
    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: { avatarUrl: uploadResult.secure_url },
    });

    return {
      message: 'Cập nhật ảnh đại diện thành công!',
      avatarUrl: updatedUser.avatarUrl,
    };
  }

  /**
   * UC 2.4.8: Cập nhật hồ sơ cá nhân
   * Cho phép sửa họ tên, SĐT, ngày sinh, giới tính, avatar.
   * Nếu người dùng yêu cầu đổi email -> kích hoạt Luồng thay thế A1 (gửi OTP xác minh email mới).
   */
  async updateProfile(userId: number, dto: UpdateUserDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { account: true },
    });

    if (!user || !user.account) {
      throw new NotFoundException('Không tìm thấy tài khoản người dùng');
    }

    let emailChangePending = false;
    let emailChangeMessage: string | undefined;

    // 1. Kiểm tra SĐT nếu có cập nhật
    if (dto.phone && dto.phone.trim() !== user.account.phone) {
      const normalizedPhone = dto.phone.trim();
      const existingPhone = await this.prisma.userAccount.findFirst({
        where: {
          phone: normalizedPhone,
          id: { not: user.account.id },
        },
      });

      if (existingPhone) {
        throw new ConflictException('Số điện thoại này đã được sử dụng bởi tài khoản khác');
      }

      await this.prisma.userAccount.update({
        where: { id: user.account.id },
        data: { phone: normalizedPhone },
      });
    }

    // 2. Kiểm tra thay đổi Email (Luồng A1: Thay đổi email)
    if (dto.email && dto.email.toLowerCase().trim() !== user.account.email.toLowerCase()) {
      const normalizedNewEmail = dto.email.toLowerCase().trim();

      // Bước 6b: Kiểm tra email mới chưa thuộc tài khoản khác (Luồng A3)
      const existingEmail = await this.prisma.userAccount.findFirst({
        where: {
          email: normalizedNewEmail,
          id: { not: user.account.id },
        },
      });

      if (existingEmail) {
        throw new ConflictException('Email này đã được sử dụng bởi tài khoản khác');
      }

      // Bước 6c: Gửi mã OTP xác minh tới email mới
      await this.otpService.generateEmailOtp(normalizedNewEmail);
      emailChangePending = true;
      emailChangeMessage = `Mã OTP xác thực đã được gửi tới email mới (${normalizedNewEmail}). Vui lòng nhập OTP để hoàn tất đổi email.`;
    }

    // 3. Cập nhật thông tin User cơ bản
    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: {
        fullname: dto.fullname ? dto.fullname.trim() : undefined,
        dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
        gender: dto.gender,
        avatarUrl: dto.avatarUrl,
      },
      include: {
        account: {
          select: {
            id: true,
            phone: true,
            email: true,
            role: true,
            status: true,
          },
        },
      },
    });

    return {
      message: emailChangePending
        ? emailChangeMessage
        : 'Cập nhật hồ sơ cá nhân thành công!',
      emailChangePending,
      user: updatedUser,
    };
  }

  /**
   * UC 2.4.8 (Luồng A1.d & A1.e): Xác thực mã OTP để chính thức áp dụng email mới
   */
  async verifyChangeEmailOtp(userId: number, dto: VerifyChangeEmailOtpDto) {
    const { newEmail, code } = dto;
    const normalizedEmail = newEmail.toLowerCase().trim();

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { account: true },
    });

    if (!user || !user.account) {
      throw new NotFoundException('Người dùng không tồn tại');
    }

    // Xác minh mã OTP
    const verifyResult = await this.otpService.verifyEmailOtp(normalizedEmail, code);

    if (!verifyResult.success) {
      if (verifyResult.reason === 'EXPIRED') {
        throw new BadRequestException('Mã OTP đã hết hạn. Vui lòng yêu cầu gửi lại.');
      }
      if (verifyResult.reason === 'MAX_ATTEMPTS') {
        throw new BadRequestException('Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng thử lại sau.');
      }
      throw new BadRequestException(
        `Mã OTP không chính xác. Còn ${verifyResult.remainingAttempts} lần thử.`,
      );
    }

    // Kiểm tra lại lần cuối email có bị ai đăng ký trong lúc chờ không
    const conflict = await this.prisma.userAccount.findFirst({
      where: {
        email: normalizedEmail,
        id: { not: user.account.id },
      },
    });

    if (conflict) {
      throw new ConflictException('Email này đã được sử dụng bởi tài khoản khác');
    }

    // Bước 6e: Cập nhật email mới
    const updatedAccount = await this.prisma.userAccount.update({
      where: { id: user.account.id },
      data: { email: normalizedEmail },
    });

    return {
      message: 'Cập nhật và xác minh email mới thành công!',
      email: updatedAccount.email,
    };
  }

  /**
   * UC 2.4.6: Đổi mật khẩu
   * Xác minh mật khẩu hiện tại, kiểm tra độ mạnh mật khẩu mới, kiểm tra không trùng mật khẩu cũ,
   * đếm số lần sai (tối đa 5 lần), cập nhật mật khẩu mới băm bcrypt.
   */
  async changePassword(userId: number, dto: ChangePasswordDto) {
    const { currentPassword, newPassword, confirmPassword } = dto;

    // Bước 5 & Luồng A2: Kiểm tra xác nhận mật khẩu mới
    if (newPassword !== confirmPassword) {
      throw new BadRequestException('Xác nhận mật khẩu mới không khớp');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { account: true },
    });

    if (!user || !user.account) {
      throw new NotFoundException('Không tìm thấy tài khoản người dùng');
    }

    // Tiền điều kiện: Tài khoản có mật khẩu
    if (!user.account.passwordHash) {
      throw new BadRequestException('Tài khoản này được đăng ký qua bên thứ ba và không sử dụng mật khẩu');
    }

    const attemptsKey = `pwd_attempts:${user.account.id}`;
    const currentAttempts = parseInt((await this.redis.get(attemptsKey)) || '0', 10);

    // Luồng A1.c: Đã nhập sai quá 5 lần
    if (currentAttempts >= 5) {
      throw new UnauthorizedException('Bạn đã nhập sai mật khẩu quá 5 lần. Vui lòng đăng nhập lại.');
    }

    // Bước 4 & Luồng A1: So khớp mật khẩu hiện tại với bcrypt hash
    const isCurrentPasswordCorrect = await bcrypt.compare(
      currentPassword,
      user.account.passwordHash,
    );

    if (!isCurrentPasswordCorrect) {
      const attempts = await this.redis.incr(attemptsKey);
      if (attempts === 1) {
        await this.redis.expire(attemptsKey, 15 * 60); // 15 phút
      }
      if (attempts >= 5) {
        throw new UnauthorizedException(
          'Mật khẩu hiện tại không đúng. Bạn đã nhập sai 5 lần, vui lòng đăng nhập lại.',
        );
      }
      const remaining = 5 - attempts;
      throw new BadRequestException(
        `Mật khẩu hiện tại không đúng. Bạn còn ${remaining} lần thử.`,
      );
    }

    // Bước 6: Kiểm tra mật khẩu mới không trùng mật khẩu cũ
    const isSameAsOld = await bcrypt.compare(newPassword, user.account.passwordHash);
    if (isSameAsOld) {
      throw new BadRequestException('Mật khẩu mới không được trùng với mật khẩu hiện tại');
    }

    // Bước 7: Cập nhật mật khẩu băm bcrypt mới
    const newPasswordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.userAccount.update({
      where: { id: user.account.id },
      data: { passwordHash: newPasswordHash },
    });

    // Reset lại bộ đếm số lần nhập sai
    await this.redis.del(attemptsKey);

    return {
      message: 'Đổi mật khẩu thành công!',
    };
  }

  /**
   * Xoá / Vô hiệu hoá tài khoản (yêu cầu mật khẩu xác nhận)
   */
  async deleteAccount(userId: number, dto: DeleteAccountDto) {
    const { password } = dto;

    if (!password) {
      throw new BadRequestException('Vui lòng nhập mật khẩu xác nhận');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        account: true,
        bookings: {
          where: {
            status: {
              in: [
                BookingStatus.PENDING,
                BookingStatus.CONFIRMED,
                BookingStatus.PICKED_UP,
                BookingStatus.IN_TRANSIT,
              ],
            },
          },
        },
        driver: {
          include: {
            trips: {
              where: {
                status: {
                  in: [
                    TripStatus.PUBLISHED,
                    TripStatus.OPEN_FOR_BOOKING,
                    TripStatus.PARTIALLY_BOOKED,
                    TripStatus.FULL,
                    TripStatus.IN_PROGRESS,
                  ],
                },
              },
            },
          },
        },
      },
    });

    if (!user || !user.account) {
      throw new NotFoundException('Không tìm thấy tài khoản người dùng');
    }

    // 1. Xác minh mật khẩu
    const isPasswordValid = await bcrypt.compare(password, user.account.passwordHash);
    if (!isPasswordValid) {
      throw new BadRequestException('Mật khẩu xác nhận không chính xác');
    }

    // 2. Kiểm tra nếu đang có chuyến đi hoặc đặt chỗ đang hoạt động
    if (user.bookings && user.bookings.length > 0) {
      throw new BadRequestException('Bạn đang có chuyến đi chưa hoàn tất. Không thể xoá tài khoản lúc này.');
    }

    if (user.driver?.trips && user.driver.trips.length > 0) {
      throw new BadRequestException('Bạn đang có chuyến xe chưa hoàn tất hoặc đang mở đặt chỗ. Không thể xoá tài khoản.');
    }

    // 3. Vô hiệu hoá tài khoản
    const timestamp = Date.now();
    await this.prisma.userAccount.update({
      where: { id: user.account.id },
      data: {
        status: AccountStatus.INACTIVE,
        phone: `${user.account.phone}_del_${timestamp}`,
        email: `${user.account.email}_del_${timestamp}`,
      },
    });

    this.logger.log(`Tài khoản ID ${user.account.id} (${user.account.email}) đã được vô hiệu hoá thành công.`);

    return {
      message: 'Tài khoản của bạn đã được xoá thành công.',
    };
  }
}
