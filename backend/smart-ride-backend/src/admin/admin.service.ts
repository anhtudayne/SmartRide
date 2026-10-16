import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service.js';
import { VerifyDriverDto } from './dto/verify-driver.dto.js';
import { VerificationStatus, AccountStatus, Role, TransactionType, Prisma } from '@prisma/client';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);
  private readonly redis: Redis;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {
    this.redis = new Redis({
      host: this.config.get<string>('REDIS_HOST', 'localhost'),
      port: this.config.get<number>('REDIS_PORT', 6379),
      password: this.config.get<string>('REDIS_PASSWORD'),
    });
  }

  private async clearDriverStatsCache(driverId: number) {
    try {
      await this.redis.del(`driver_stats:${driverId}`);
      const monthlyKeys = await this.redis.keys(`driver_monthly_stats:${driverId}:*`);
      if (monthlyKeys.length > 0) {
        await this.redis.del(...monthlyKeys);
      }
    } catch (err) {
      this.logger.warn(`Failed to clear driver stats cache: ${err}`);
    }
  }

  /**
   * Duyệt / từ chối từng giấy tờ của tài xế
   * Tự động kích hoạt tài khoản và cấp mật khẩu ban đầu khi toàn bộ giấy tờ bắt buộc đạt APPROVED
   */
  async verifyDriver(
    verificationId: number,
    adminUserId: number,
    dto: VerifyDriverDto,
  ) {
    const record = await this.prisma.verificationRecord.findUnique({
      where: { id: verificationId },
      include: {
        document: true,
        vehicle: true,
      },
    });

    if (!record) {
      throw new NotFoundException('Bản ghi xác minh không tồn tại');
    }

    if (record.status !== VerificationStatus.PENDING) {
      throw new BadRequestException('Bản ghi thẩm định này đã được xử lý trước đó');
    }

    if (dto.status === VerificationStatus.REJECTED && !dto.rejectionReason) {
      throw new BadRequestException('Vui lòng cung cấp lý do từ chối hồ sơ');
    }

    // Tìm admin ID
    const admin = await this.prisma.admin.findUnique({
      where: { userId: adminUserId },
    });

    // Cập nhật trạng thái bản ghi thẩm định
    const updatedRecord = await this.prisma.verificationRecord.update({
      where: { id: verificationId },
      data: {
        status: dto.status,
        rejectionReason: dto.rejectionReason || null,
        adminId: admin?.id,
        verifiedAt: new Date(),
      },
    });

    let accountActivated = false;
    let generatedPassword: string | null = null;

    // Nếu vừa duyệt APPROVED, kiểm tra xem tài xế đã đủ điều kiện kích hoạt tài khoản chưa
    if (dto.status === VerificationStatus.APPROVED) {
      const driverId = record.document?.driverId || record.vehicle?.driverId;

      if (driverId) {
        const driver = await this.prisma.driver.findUnique({
          where: { id: driverId },
          include: {
            user: { include: { account: true } },
            documents: { include: { verification: true } },
          },
        });

        if (driver && driver.user.account?.status === AccountStatus.INACTIVE) {
          // Kiểm tra xem tất cả các giấy tờ đã nộp có đều APPROVED không
          const allDocsApproved = driver.documents.every((doc) => {
            if (doc.id === record.documentId) return true;
            return doc.verification?.status === VerificationStatus.APPROVED;
          });

          if (allDocsApproved && driver.documents.length > 0) {
            // Sinh mật khẩu khởi tạo ngẫu nhiên
            generatedPassword = `SmartRide@${Math.floor(1000 + Math.random() * 9000)}`;
            const passwordHash = await bcrypt.hash(generatedPassword, 10);

            await this.prisma.userAccount.update({
              where: { id: driver.user.account.id },
              data: {
                status: AccountStatus.ACTIVE,
                passwordHash,
              },
            });

            accountActivated = true;
            this.logger.log(
              `🎉 [THẨM ĐỊNH HOÀN TẤT] Kích hoạt tài xế #${driverId} (${driver.user.fullname}). Mật khẩu cấp: ${generatedPassword}`,
            );
          }
        }
      }
    }

    return {
      record: updatedRecord,
      accountActivated,
      generatedPassword,
      message: accountActivated
        ? `Đã duyệt giấy tờ và TỰ ĐỘNG KÍCH HOẠT tài khoản tài xế. Mật khẩu khởi tạo: ${generatedPassword}`
        : dto.status === VerificationStatus.APPROVED
          ? 'Đã duyệt giấy tờ thành công'
          : 'Đã từ chối giấy tờ',
    };
  }

  /**
   * Danh sách hồ sơ giấy tờ và phương tiện đang chờ duyệt (PENDING)
   */
  async getPendingVerifications() {
    return this.prisma.verificationRecord.findMany({
      where: { status: VerificationStatus.PENDING },
      include: {
        document: {
          include: {
            driver: {
              include: {
                user: {
                  select: {
                    fullname: true,
                    avatarUrl: true,
                    account: { select: { phone: true, email: true, status: true } },
                  },
                },
              },
            },
          },
        },
        vehicle: {
          include: {
            driver: {
              include: {
                user: {
                  select: { fullname: true, account: { select: { phone: true } } },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Danh sách tài xế (phân trang + lọc theo status)
   */
  async getDrivers(page = 1, limit = 10, status?: AccountStatus) {
    const skip = (page - 1) * limit;

    const whereCondition = {
      role: Role.DRIVER,
      ...(status ? { status } : {}),
    };

    const [accounts, total] = await Promise.all([
      this.prisma.userAccount.findMany({
        where: whereCondition,
        skip,
        take: limit,
        include: {
          user: {
            include: {
              driver: {
                include: {
                  wallet: true,
                  vehicles: true,
                  documents: { include: { verification: true } },
                  statistics: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.userAccount.count({ where: whereCondition }),
    ]);

    return {
      data: accounts.map((acc) => ({
        accountId: acc.id,
        userId: acc.userId,
        phone: acc.phone,
        email: acc.email,
        status: acc.status,
        lastLoginAt: acc.lastLoginAt,
        fullname: acc.user.fullname,
        avatarUrl: acc.user.avatarUrl,
        driver: acc.user.driver,
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Khóa hoặc Mở khóa tài khoản tài xế (BANNED <-> ACTIVE)
   */
  async updateDriverStatus(userId: number, status: AccountStatus) {
    const account = await this.prisma.userAccount.findUnique({
      where: { userId },
    });

    if (!account) {
      throw new NotFoundException('Tài khoản không tồn tại');
    }

    return this.prisma.userAccount.update({
      where: { userId },
      data: { status },
    });
  }

  /**
   * Danh sách tất cả người dùng (phân trang)
   */
  async getAllUsers(page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        skip,
        take: limit,
        include: {
          account: {
            select: {
              phone: true,
              email: true,
              role: true,
              status: true,
              lastLoginAt: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count(),
    ]);

    return {
      data: users,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Chuyển / Nạp tiền vào ví tài xế (Phục vụ Demo / Thử nghiệm nhanh)
   */
  async transferMoneyToDriver(
    driverUserId: number,
    amount: number,
    note?: string,
  ) {
    if (!amount || amount <= 0) {
      throw new BadRequestException('Số tiền chuyển phải lớn hơn 0');
    }

    const driver = await this.prisma.driver.findUnique({
      where: { userId: driverUserId },
      include: { wallet: true, user: true },
    });

    if (!driver) {
      throw new NotFoundException('Không tìm thấy tài xế trong hệ thống');
    }

    // Nếu chưa có ví thì tự tạo ví
    let wallet = driver.wallet;
    if (!wallet) {
      wallet = await this.prisma.driverWallet.create({
        data: {
          driverId: driver.id,
          balance: new Prisma.Decimal(0),
        },
      });
    }

    const decimalAmount = new Prisma.Decimal(amount);
    const newBalance = Prisma.Decimal.add(wallet.balance, decimalAmount);

    const description = note?.trim()
      ? `[Admin chuyển tiền] ${note.trim()}`
      : `Admin nạp ví (+${amount.toLocaleString('vi-VN')} đ)`;

    const transaction = await this.prisma.$transaction(async (tx) => {
      // 1. Cập nhật số dư ví
      await tx.driverWallet.update({
        where: { id: wallet.id },
        data: { balance: newBalance },
      });

      // 2. Cập nhật doanh thu tổng của tài xế
      await tx.driverStatistics.upsert({
        where: { driverId: driver.id },
        create: {
          driverId: driver.id,
          totalEarnings: decimalAmount,
        },
        update: {
          totalEarnings: { increment: decimalAmount },
        },
      });

      // 3. Tạo bản ghi giao dịch rõ ràng
      return tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          type: TransactionType.TOP_UP,
          amount: decimalAmount,
          balanceAfter: newBalance,
          description,
          transactionRef: `ADMIN_DEMO_${Date.now()}`,
        },
      });
    });

    // 4. Xóa cache Redis để ứng dụng hiển thị doanh thu mới ngay lập tức
    await this.clearDriverStatsCache(driver.id);

    return {
      success: true,
      message: `Đã chuyển ${amount.toLocaleString('vi-VN')} đ vào ví tài xế ${driver.user.fullname}`,
      newBalance: Number(newBalance),
      transaction,
    };
  }
}
