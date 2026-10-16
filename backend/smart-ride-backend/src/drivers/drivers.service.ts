import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { Redis } from 'ioredis';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterDriverDto, ApplyDriverDto } from './dto/index.js';
import {
  Role,
  VerificationStatus,
  VerificationType,
  AccountStatus,
  TransactionType,
  VehicleType,
  Prisma,
} from '@prisma/client';

@Injectable()
export class DriversService {
  private readonly logger = new Logger(DriversService.name);
  private readonly redis: Redis;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {
    this.redis = new Redis({
      host: config.get<string>('REDIS_HOST', 'localhost'),
      port: config.get<number>('REDIS_PORT', 6379),
      password: config.get<string>('REDIS_PASSWORD'),
    });
  }

  /**
   * Quy trình Ứng tuyển Tài xế trực tuyến (Public Application Flow)
   * Tạo User & UserAccount (INACTIVE), Driver, Documents & Vehicle (Verification PENDING)
   */
  async apply(dto: ApplyDriverDto) {
    const existingAccount = await this.prisma.userAccount.findFirst({
      where: {
        OR: [{ phone: dto.phone }, { email: dto.email.toLowerCase() }],
      },
    });

    if (existingAccount) {
      throw new BadRequestException(
        'Số điện thoại hoặc Email này đã được đăng ký trong hệ thống.',
      );
    }

    const tempPassword = uuidv4();
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Tạo User + UserAccount
      const user = await tx.user.create({
        data: {
          fullname: dto.fullname,
          gender: dto.gender,
          dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
          account: {
            create: {
              phone: dto.phone,
              email: dto.email.toLowerCase(),
              passwordHash,
              role: Role.DRIVER,
              status: AccountStatus.INACTIVE, // Chờ duyệt
            },
          },
        },
      });

      // 2. Tạo Driver Profile + Wallet + Statistics
      const driver = await tx.driver.create({
        data: {
          userId: user.id,
          statistics: { create: {} },
          wallet: { create: { balance: 0, minimumBalance: 50000 } },
        },
      });

      // 3. Tạo các giấy tờ và bản ghi thẩm định
      for (const doc of dto.documents) {
        const createdDoc = await tx.driverDocument.create({
          data: {
            driverId: driver.id,
            documentType: doc.documentType,
            documentNumber: doc.documentNumber,
            imageFrontUrl: doc.imageFrontUrl,
            imageBackUrl: doc.imageBackUrl,
            expiryDate: doc.expiryDate ? new Date(doc.expiryDate) : null,
          },
        });

        await tx.verificationRecord.create({
          data: {
            verificationType: 'DOCUMENT',
            status: VerificationStatus.PENDING,
            documentId: createdDoc.id,
          },
        });
      }

      // 4. Tạo phương tiện nếu có
      if (dto.vehicle) {
        const v = dto.vehicle;
        const vehicle = await tx.vehicle.create({
          data: {
            driverId: driver.id,
            brand: v.brand,
            model: v.model,
            licensePlate: v.licensePlate,
            color: v.color,
            vehicleType: v.vehicleType,
            seatCapacity: v.seatCapacity,
            manufactureYear: v.manufactureYear,
            photoFrontUrl: v.photoFrontUrl,
            photoBackUrl: v.photoBackUrl,
            registrationPaperUrl: v.registrationPaperUrl,
            insurancePaperUrl: v.insurancePaperUrl,
            insuranceExpiryDate: v.insuranceExpiryDate
              ? new Date(v.insuranceExpiryDate)
              : null,
            isDefault: true,
            isActive: true,
          },
        });

        await tx.verificationRecord.create({
          data: {
            verificationType: 'VEHICLE',
            status: VerificationStatus.PENDING,
            vehicleId: vehicle.id,
          },
        });
      }

      return { userId: user.id, driverId: driver.id };
    });

    this.logger.log(`📥 Đã nhận hồ sơ ứng tuyển từ ${dto.fullname} (${dto.phone})`);

    return {
      message:
        'Hồ sơ ứng tuyển đã được ghi nhận. Vui lòng chờ Ban quản trị xét duyệt giấy tờ.',
      driverId: result.driverId,
    };
  }

  /**
   * UC-10: Đăng ký tài xế cho user đã có tài khoản
   */
  async register(userId: number, dto: RegisterDriverDto) {
    const existingDriver = await this.prisma.driver.findUnique({
      where: { userId },
    });

    if (existingDriver) {
      throw new BadRequestException('Bạn đã đăng ký tài xế rồi');
    }

    await this.prisma.userAccount.update({
      where: { userId },
      data: { role: Role.DRIVER },
    });

    const driver = await this.prisma.$transaction(async (tx) => {
      const newDriver = await tx.driver.create({
        data: {
          userId,
          statistics: { create: {} },
          wallet: { create: {} },
          documents: {
            create: {
              documentType: dto.documentType,
              documentNumber: dto.documentNumber,
              imageFrontUrl: dto.imageFrontUrl,
              imageBackUrl: dto.imageBackUrl,
              expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
            },
          },
        },
        include: { documents: true },
      });

      await tx.verificationRecord.create({
        data: {
          verificationType: 'DOCUMENT',
          status: VerificationStatus.PENDING,
          documentId: newDriver.documents[0].id,
        },
      });

      return newDriver;
    });

    return {
      message: 'Đăng ký tài xế thành công. Hồ sơ đang chờ Admin duyệt.',
      driver,
    };
  }

  /**
   * Lấy thông tin tài xế của bản thân
   */
  async getDriverProfile(userId: number) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: {
        user: {
          select: {
            fullname: true,
            avatarUrl: true,
            gender: true,
            dateOfBirth: true,
            account: { select: { phone: true, email: true, status: true } },
          },
        },
        statistics: true,
        wallet: true,
        vehicles: true,
        documents: {
          include: { verification: true },
        },
        operatingRoutes: true,
      },
    });

    if (!driver) {
      throw new NotFoundException('Hồ sơ tài xế không tồn tại');
    }

    return driver;
  }

  /**
   * Xem thông tin ví (bao gồm tiền chờ quyết toán)
   */
  async getWallet(userId: number) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: { wallet: true },
    });

    if (!driver || !driver.wallet) {
      throw new NotFoundException('Ví tài xế không tồn tại');
    }

    // Tiền chờ quyết toán = tổng booking CONFIRMED trong trip chưa COMPLETED/CANCELLED
    const pendingResult = await this.prisma.booking.aggregate({
      where: {
        trip: {
          driverId: driver.id,
          status: { notIn: ['COMPLETED', 'CANCELLED'] },
        },
        status: 'CONFIRMED',
      },
      _sum: { totalPrice: true },
    });

    return {
      walletId: driver.wallet.id,
      balance: driver.wallet.balance,
      minimumBalance: driver.wallet.minimumBalance,
      pendingBalance: pendingResult._sum.totalPrice ?? 0,
      updatedAt: driver.wallet.updatedAt,
    };
  }

  /**
   * Lịch sử giao dịch ví (Phân trang chuẩn)
   */
  async getWalletTransactions(userId: number, page = 1, limit = 10) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      select: { wallet: { select: { id: true } } },
    });

    if (!driver?.wallet) {
      throw new NotFoundException('Ví tài xế không tồn tại');
    }

    const walletId = driver.wallet.id;
    const skip = (page - 1) * limit;

    const [transactions, total] = await Promise.all([
      this.prisma.walletTransaction.findMany({
        where: { walletId },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.walletTransaction.count({ where: { walletId } }),
    ]);

    return {
      data: transactions,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPrevPage: page > 1,
      },
    };
  }

  /**
   * Nạp tiền vào ví (Chỉ cho phép ở môi trường DEV)
   * Sử dụng Transaction có khóa dòng và Idempotency Key chống giao dịch lặp
   */
  async topUpWallet(
    userId: number,
    amount: number,
    idempotencyKey?: string,
  ) {
    const isDevTopupEnabled =
      this.config.get<string>('ENABLE_DEV_WALLET_TOPUP') === 'true' ||
      this.config.get<string>('NODE_ENV') !== 'production';

    if (!isDevTopupEnabled) {
      throw new ForbiddenException(
        'Chức năng nạp tiền mô phỏng đã bị vô hiệu hóa trên môi trường này.',
      );
    }

    if (amount <= 0 || amount > 50000000) {
      throw new BadRequestException('Số tiền nạp không hợp lệ (tối thiểu 10.000đ, tối đa 50.000.000đ)');
    }

    // Kiểm tra Idempotency Key bằng Redis
    if (idempotencyKey) {
      const cached = await this.redis.get(`idempotency:topup:${idempotencyKey}`);
      if (cached) {
        return JSON.parse(cached);
      }
    }

    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      select: { wallet: { select: { id: true } } },
    });

    if (!driver?.wallet) {
      throw new NotFoundException('Ví tài xế không tồn tại');
    }

    const walletId = driver.wallet.id;
    const decimalAmount = new Prisma.Decimal(amount);

    const transaction = await this.prisma.$transaction(
      async (tx) => {
        // Khóa dòng ví tài xế để đảm bảo ACID và chống Race Condition
        const [lockedWallet] = await tx.$queryRaw<Array<{ balance: Prisma.Decimal }>>`
          SELECT balance FROM "driver_wallets" WHERE wallet_id = ${walletId} FOR UPDATE
        `;

        if (!lockedWallet) {
          throw new NotFoundException('Ví tài xế không tìm thấy khi khóa dòng');
        }

        const newBalance = Prisma.Decimal.add(lockedWallet.balance, decimalAmount);

        // Cập nhật số dư
        await tx.driverWallet.update({
          where: { id: walletId },
          data: { balance: newBalance },
        });

        // Tạo bản ghi giao dịch
        return tx.walletTransaction.create({
          data: {
            walletId,
            type: TransactionType.TOP_UP,
            amount: decimalAmount,
            balanceAfter: newBalance,
            description: `Nạp tiền vào ví tài xế (${amount.toLocaleString('vi-VN')}đ)`,
            transactionRef: idempotencyKey || `TOPUP_${Date.now()}`,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    const result = {
      message: 'Nạp tiền thành công',
      transaction,
    };

    // Cache kết quả Idempotency trong 24 giờ
    if (idempotencyKey) {
      await this.redis.setex(
        `idempotency:topup:${idempotencyKey}`,
        86400,
        JSON.stringify(result),
      );
    }

    return result;
  }

  /**
   * Thống kê doanh thu theo từng ngày trong tháng (Phục vụ biểu đồ tháng)
   */
  /**
   * Thống kê doanh thu theo từng ngày trong tháng (Phục vụ biểu đồ tháng)
   */
  async getMonthlyStatistics(userId: number, year: number, month: number) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      select: { id: true, wallet: { select: { id: true } } },
    });

    if (!driver) {
      throw new NotFoundException('Tài xế không tồn tại');
    }

    // Cache key theo tháng
    const cacheKey = `driver_monthly_stats:${driver.id}:${year}:${month}`;
    const cachedData = await this.redis.get(cacheKey);
    if (cachedData) {
      return JSON.parse(cachedData);
    }

    const daysInMonth = new Date(year, month, 0).getDate();
    const startDate = new Date(`${year}-${String(month).padStart(2, '0')}-01T00:00:00+07:00`);
    const nextMonthYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    const endDate = new Date(`${nextMonthYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00+07:00`);
    const vnOffset = 7 * 60 * 60 * 1000;

    const [completedTrips, transactions] = await Promise.all([
      this.prisma.trip.findMany({
        where: {
          driverId: driver.id,
          status: 'COMPLETED',
          departureTime: { gte: startDate, lt: endDate },
        },
        select: {
          departureTime: true,
          bookings: {
            where: { status: 'COMPLETED' },
            select: { totalPrice: true },
          },
        },
      }),
      driver.wallet
        ? this.prisma.walletTransaction.findMany({
            where: {
              walletId: driver.wallet.id,
              type: TransactionType.TOP_UP,
              createdAt: { gte: startDate, lt: endDate },
            },
            select: {
              createdAt: true,
              amount: true,
            },
          })
        : Promise.resolve([]),
    ]);

    // Build daily array
    const dailyData: Array<{ day: number; date: string; amount: number }> = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const tripAmount = completedTrips
        .filter((t) => {
          const vnDate = new Date(t.departureTime.getTime() + vnOffset);
          return vnDate.toISOString().slice(0, 10) === dateStr;
        })
        .reduce((sum, t) => {
          return sum + t.bookings.reduce((bs, b) => bs + Number(b.totalPrice), 0);
        }, 0);

      const topupAmount = transactions
        .filter((tx) => {
          const vnDate = new Date(tx.createdAt.getTime() + vnOffset);
          return vnDate.toISOString().slice(0, 10) === dateStr;
        })
        .reduce((sum, tx) => sum + Number(tx.amount), 0);

      dailyData.push({ day: d, date: dateStr, amount: tripAmount + topupAmount });
    }

    const totalMonth = dailyData.reduce((s, d) => s + d.amount, 0);
    const response = { year, month, totalMonth, dailyData };

    // Cache 10 phút
    await this.redis.setex(cacheKey, 600, JSON.stringify(response));
    return response;
  }

  /**
   * Thống kê hiệu suất & Doanh thu tài xế (Múi giờ Asia/Ho_Chi_Minh)
   */
  async getStatistics(userId: number) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: { statistics: true, wallet: true },
    });

    if (!driver) {
      throw new NotFoundException('Tài xế không tồn tại');
    }

    // Cache thống kê theo ngày trong Redis 5 phút
    const cacheKey = `driver_stats:${driver.id}`;
    const cachedStats = await this.redis.get(cacheKey);
    if (cachedStats) {
      return JSON.parse(cachedStats);
    }

    // Tính toán 7 ngày gần nhất chuẩn theo giờ Việt Nam UTC+7
    const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
    const todayVn = new Date(Date.now() + VN_OFFSET_MS);

    // Ngày bắt đầu (hôm nay - 6 ngày) lúc 00:00:00 giờ VN
    const oldestDayVn = new Date(todayVn);
    oldestDayVn.setUTCDate(oldestDayVn.getUTCDate() - 6);
    const oldestDateStr = oldestDayVn.toISOString().slice(0, 10);
    const startUtc = new Date(`${oldestDateStr}T00:00:00+07:00`);

    const [completedTrips, transactions] = await Promise.all([
      this.prisma.trip.findMany({
        where: {
          driverId: driver.id,
          status: 'COMPLETED',
          departureTime: { gte: startUtc },
        },
        select: {
          departureTime: true,
          pricePerSeat: true,
          bookings: {
            where: { status: 'COMPLETED' },
            select: { passengerCount: true, totalPrice: true },
          },
        },
      }),
      driver.wallet
        ? this.prisma.walletTransaction.findMany({
            where: {
              walletId: driver.wallet.id,
              type: TransactionType.TOP_UP,
              createdAt: { gte: startUtc },
            },
            select: {
              createdAt: true,
              amount: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const dayLabels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const weeklyData: Array<{ day: string; date: string; amount: number }> = [];

    for (let i = 6; i >= 0; i--) {
      const d = new Date(todayVn);
      d.setUTCDate(d.getUTCDate() - i);
      const dateStr = d.toISOString().slice(0, 10);
      const dayName = dayLabels[d.getUTCDay()];

      // Tổng tiền thu được từ cuốc xe hoàn thành trong ngày
      const tripAmount = completedTrips
        .filter((t) => {
          const vnDate = new Date(t.departureTime.getTime() + VN_OFFSET_MS);
          return vnDate.toISOString().slice(0, 10) === dateStr;
        })
        .reduce((sum, t) => {
          const tripTotal = t.bookings.reduce(
            (bSum, b) => bSum + Number(b.totalPrice),
            0,
          );
          return sum + tripTotal;
        }, 0);

      // Tổng tiền nạp / chuyển tiền từ Admin trong ngày
      const topupAmount = transactions
        .filter((tx) => {
          const vnDate = new Date(tx.createdAt.getTime() + VN_OFFSET_MS);
          return vnDate.toISOString().slice(0, 10) === dateStr;
        })
        .reduce((sum, tx) => sum + Number(tx.amount), 0);

      weeklyData.push({ day: dayName, date: dateStr, amount: tripAmount + topupAmount });
    }

    const response = {
      overall: driver.statistics || {
        totalTrips: 0,
        totalEarnings: 0,
        totalPassengers: 0,
        totalDistanceKm: 0,
        completionRate: 100,
        cancellationCount: 0,
      },
      weeklyEarnings: weeklyData,
    };

    await this.redis.setex(cacheKey, 300, JSON.stringify(response));

    return response;
  }

  /**
   * Check nếu tài xế đã được duyệt (APPROVED)
   */
  async isDriverApproved(driverId: number): Promise<boolean> {
    const verifications = await this.prisma.verificationRecord.findMany({
      where: {
        document: { driverId },
        verificationType: 'DOCUMENT',
      },
    });

    return (
      verifications.length > 0 &&
      verifications.every((v) => v.status === VerificationStatus.APPROVED)
    );
  }

  /**
   * Guard check — throw if driver not approved
   */
  async ensureApproved(driverId: number) {
    const approved = await this.isDriverApproved(driverId);
    if (!approved) {
      throw new ForbiddenException(
        'Hồ sơ tài xế chưa được Admin duyệt hoàn tất. Vui lòng chờ xác minh.',
      );
    }
  }

  /**
   * Cập nhật thông tin và hình ảnh phương tiện của tài xế
   */
  async updateVehicle(userId: number, vehicleId: number, dto: any) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: { vehicles: true },
    });
    if (!driver) {
      throw new NotFoundException('Không tìm thấy tài khoản tài xế');
    }

    let vehicle = null;
    if (vehicleId && vehicleId > 0) {
      vehicle = await this.prisma.vehicle.findUnique({
        where: { id: vehicleId },
      });
    } else if (driver.vehicles.length > 0) {
      vehicle = driver.vehicles[0];
    }

    if (!vehicle) {
      // Check duplicate license plate if provided
      const targetPlate = dto.licensePlate ? dto.licensePlate.trim().toUpperCase() : `43A-${Math.floor(10000 + Math.random() * 90000)}`;
      const existing = await this.prisma.vehicle.findUnique({
        where: { licensePlate: targetPlate },
      });
      if (existing) {
        throw new BadRequestException('Biển số xe đã tồn tại trong hệ thống');
      }

      const seats = dto.seatCapacity ? Number(dto.seatCapacity) : 4;
      const vType = seats >= 7 ? VehicleType.CAR_7_SEATS : VehicleType.CAR_4_SEATS;

      const newVehicle = await this.prisma.vehicle.create({
        data: {
          driverId: driver.id,
          brand: dto.brand || 'Toyota',
          model: dto.model || 'Vios',
          licensePlate: targetPlate,
          color: dto.color || 'Trắng',
          seatCapacity: seats,
          vehicleType: vType,
          manufactureYear: dto.manufactureYear ? Number(dto.manufactureYear) : 2022,
          photoFrontUrl: dto.photoFrontUrl,
          photoBackUrl: dto.photoBackUrl,
          registrationPaperUrl: dto.registrationPaperUrl,
          insurancePaperUrl: dto.insurancePaperUrl,
          isActive: true,
        },
      });
      return newVehicle;
    }

    if (vehicle.driverId !== driver.id) {
      throw new NotFoundException('Phương tiện không tồn tại hoặc không thuộc quyền sở hữu');
    }

    // Check duplicate license plate if changed
    if (dto.licensePlate && dto.licensePlate.trim().toUpperCase() !== vehicle.licensePlate) {
      const existing = await this.prisma.vehicle.findUnique({
        where: { licensePlate: dto.licensePlate.trim().toUpperCase() },
      });
      if (existing) {
        throw new BadRequestException('Biển số xe đã tồn tại trong hệ thống');
      }
    }

    const updated = await this.prisma.vehicle.update({
      where: { id: vehicle.id },
      data: {
        brand: dto.brand ?? vehicle.brand,
        model: dto.model ?? vehicle.model,
        licensePlate: dto.licensePlate ? dto.licensePlate.trim().toUpperCase() : vehicle.licensePlate,
        color: dto.color ?? vehicle.color,
        seatCapacity: dto.seatCapacity ? Number(dto.seatCapacity) : vehicle.seatCapacity,
        manufactureYear: dto.manufactureYear ? Number(dto.manufactureYear) : vehicle.manufactureYear,
        photoFrontUrl: dto.photoFrontUrl !== undefined ? dto.photoFrontUrl : vehicle.photoFrontUrl,
        photoBackUrl: dto.photoBackUrl !== undefined ? dto.photoBackUrl : vehicle.photoBackUrl,
        registrationPaperUrl: dto.registrationPaperUrl !== undefined ? dto.registrationPaperUrl : vehicle.registrationPaperUrl,
        insurancePaperUrl: dto.insurancePaperUrl !== undefined ? dto.insurancePaperUrl : vehicle.insurancePaperUrl,
        insuranceExpiryDate: dto.insuranceExpiryDate ? new Date(dto.insuranceExpiryDate) : vehicle.insuranceExpiryDate,
      },
    });

    return updated;
  }

  /**
   * Cập nhật hoặc tải lên giấy tờ lái xe (GPLX, CCCD)
   */
  async updateDocument(userId: number, dto: any) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: { documents: true },
    });
    if (!driver) {
      throw new NotFoundException('Không tìm thấy tài khoản tài xế');
    }

    const docType = dto.documentType || 'DRIVER_LICENSE';
    const existingDoc = driver.documents.find((d) => d.documentType === docType);

    if (existingDoc) {
      const updatedDoc = await this.prisma.driverDocument.update({
        where: { id: existingDoc.id },
        data: {
          documentNumber: dto.documentNumber || existingDoc.documentNumber,
          imageFrontUrl: dto.imageFrontUrl || existingDoc.imageFrontUrl,
          imageBackUrl: dto.imageBackUrl || existingDoc.imageBackUrl,
          expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : existingDoc.expiryDate,
        },
      });

      // Reset verification status to PENDING
      await this.prisma.verificationRecord.upsert({
        where: { documentId: existingDoc.id },
        update: { status: VerificationStatus.PENDING, rejectionReason: null },
        create: {
          verificationType: VerificationType.DOCUMENT,
          status: VerificationStatus.PENDING,
          documentId: existingDoc.id,
        },
      });

      return updatedDoc;
    } else {
      const newDoc = await this.prisma.driverDocument.create({
        data: {
          driverId: driver.id,
          documentType: docType,
          documentNumber: dto.documentNumber || 'GPLX-PENDING',
          imageFrontUrl: dto.imageFrontUrl || '',
          imageBackUrl: dto.imageBackUrl || '',
          expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
        },
      });

      await this.prisma.verificationRecord.create({
        data: {
          verificationType: VerificationType.DOCUMENT,
          status: VerificationStatus.PENDING,
          documentId: newDoc.id,
        },
      });

      return newDoc;
    }
  }
}

