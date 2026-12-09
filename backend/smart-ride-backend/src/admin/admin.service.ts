import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service.js';
import { VerifyDriverDto } from './dto/verify-driver.dto.js';
import { OnboardDriverDto } from './dto/onboard-driver.dto.js';
import {
  VerificationStatus,
  VerificationType,
  AccountStatus,
  DocumentType,
  Role,
  VehicleType,
  RequestAcceptanceStrategy,
  TripStatus,
  WithdrawalStatus,
  RefundStatus,
  TransactionType,
  NotificationType,
} from '@prisma/client';
import { CloudinaryService } from '../common/cloudinary/cloudinary.service.js';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private prisma: PrismaService,
    private cloudinaryService: CloudinaryService,
  ) {}

  /**
   * UC-10 (Admin): Duyệt / từ chối hồ sơ tài xế
   */
  async verifyDriver(
    verificationId: number,
    adminUserId: number,
    dto: VerifyDriverDto,
  ) {
    const record = await this.prisma.verificationRecord.findUnique({
      where: { id: verificationId },
      include: {
        document: {
          include: {
            driver: {
              include: { user: { include: { account: true } } },
            },
          },
        },
      },
    });

    if (!record) {
      throw new NotFoundException('Bản ghi xác minh không tồn tại');
    }

    if (record.status !== VerificationStatus.PENDING) {
      throw new BadRequestException('Bản ghi đã được xử lý');
    }

    if (
      dto.status === VerificationStatus.REJECTED &&
      !dto.rejectionReason
    ) {
      throw new BadRequestException(
        'Phải cung cấp lý do từ chối',
      );
    }

    // Find admin by userId
    const admin = await this.prisma.admin.findUnique({
      where: { userId: adminUserId },
    });

    const updated = await this.prisma.verificationRecord.update({
      where: { id: verificationId },
      data: {
        status: dto.status,
        rejectionReason: dto.rejectionReason,
        adminId: admin?.id,
        verifiedAt: new Date(),
      },
    });

    return updated;
  }

  /**
   * Danh sách hồ sơ chờ duyệt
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
                    account: {
                      select: { phone: true, email: true },
                    },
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
                  select: {
                    fullname: true,
                    avatarUrl: true,
                    account: {
                      select: { phone: true, email: true },
                    },
                  },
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
   * Danh sách tất cả users (phân trang, hỗ trợ tìm kiếm)
   */
  async getAllUsers(page = 1, limit = 20, search?: string) {
    const skip = (page - 1) * limit;

    const where: any = {};
    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { fullname: { contains: q, mode: 'insensitive' } },
        { account: { phone: { contains: q, mode: 'insensitive' } } },
        { account: { email: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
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
          driver: {
            include: {
              wallet: true,
              vehicles: true,
              documents: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data: users,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Danh sách tài xế đối tác (cho Admin Web, hỗ trợ tìm kiếm)
   */
  async getAllDrivers(page = 1, limit = 20, search?: string) {
    const skip = (page - 1) * limit;

    const where: any = {
      user: {
        account: {
          role: Role.DRIVER,
        },
      },
    };

    if (search && search.trim()) {
      const q = search.trim();
      where.AND = [
        {
          OR: [
            { user: { fullname: { contains: q, mode: 'insensitive' } } },
            { user: { account: { phone: { contains: q, mode: 'insensitive' } } } },
            { user: { account: { email: { contains: q, mode: 'insensitive' } } } },
            { vehicles: { some: { licensePlate: { contains: q, mode: 'insensitive' } } } },
          ],
        },
      ];
    }

    const [drivers, total] = await Promise.all([
      this.prisma.driver.findMany({
        where,
        skip,
        take: limit,
        include: {
          user: {
            include: {
              account: {
                select: {
                  id: true,
                  phone: true,
                  email: true,
                  status: true,
                  lastLoginAt: true,
                },
              },
            },
          },
          wallet: true,
          documents: {
            include: { verification: true },
          },
          vehicles: true,
        },
        orderBy: { id: 'desc' },
      }),
      this.prisma.driver.count({ where }),
    ]);

    // Format theo chuẩn admin-web mong muốn
    const formatted = drivers.map((d: any) => ({
      userId: d.userId,
      accountId: d.user?.account?.id,
      fullname: d.user?.fullname || '',
      phone: d.user?.account?.phone || '',
      email: d.user?.account?.email || '',
      status: d.user?.account?.status || AccountStatus.ACTIVE,
      lastLoginAt: d.user?.account?.lastLoginAt || null,
      driver: {
        id: d.id,
        wallet: d.wallet
          ? {
              id: d.wallet.id,
              balance: Number(d.wallet.balance),
            }
          : null,
        documents: d.documents,
        vehicles: d.vehicles,
      },
    }));

    return {
      data: formatted,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Cập nhật trạng thái tài xế (Khóa / Mở khóa)
   */
  async updateDriverStatus(userId: number, status: AccountStatus) {
    const account = await this.prisma.userAccount.findUnique({
      where: { userId },
    });

    if (!account) {
      throw new NotFoundException('Không tìm thấy tài khoản người dùng');
    }

    return this.prisma.userAccount.update({
      where: { id: account.id },
      data: { status },
    });
  }

  /**
   * Loại bỏ tư cách tài xế (Chuyển về PASSENGER và vô hiệu hoá phương tiện)
   */
  async revokeDriverRole(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        account: true,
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

    if (user.account.role !== Role.DRIVER) {
      throw new BadRequestException('Người dùng này hiện không có vai trò tài xế');
    }

    if (user.driver?.trips && user.driver.trips.length > 0) {
      throw new BadRequestException(
        'Tài xế đang có chuyến đi đã công bố hoặc đang diễn ra, không thể loại bỏ tư cách tài xế lúc này!',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      // 1. Chuyển vai trò tài khoản về PASSENGER
      await tx.userAccount.update({
        where: { id: user.account!.id },
        data: { role: Role.PASSENGER },
      });

      // 2. Vô hiệu hóa phương tiện của tài xế
      if (user.driver) {
        await tx.vehicle.updateMany({
          where: { driverId: user.driver.id },
          data: { isActive: false, isDefault: false },
        });

        // 3. Vô hiệu hóa các tuyến hoạt động nếu có
        await tx.operatingRoute.updateMany({
          where: { driverId: user.driver.id },
          data: { isActive: false },
        });
      }
    });

    this.logger.log(`Admin đã loại bỏ tư cách tài xế của người dùng ID ${userId} (${user.fullname})`);

    return {
      success: true,
      message: `Đã loại bỏ tư cách tài xế của ${user.fullname}. Tài khoản đã trở về Hành khách thường.`,
    };
  }

  /**
   * Nạp tiền ví demo cho tài xế từ Admin Web
   */
  async transferToDriverWallet(userId: number, amount: number, note: string) {
    if (!amount || amount <= 0) {
      throw new BadRequestException('Số tiền nạp phải lớn hơn 0');
    }

    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: { wallet: true },
    });

    if (!driver || !driver.wallet) {
      throw new NotFoundException('Không tìm thấy ví tài xế');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const updatedWallet = await tx.driverWallet.update({
        where: { id: driver.wallet!.id },
        data: {
          balance: {
            increment: amount,
          },
        },
      });

      await tx.walletTransaction.create({
        data: {
          walletId: driver.wallet!.id,
          amount,
          balanceAfter: updatedWallet.balance,
          type: 'TOP_UP',
          description: note || '[Demo] Admin nạp tiền vào ví đối tác',
          transactionRef: `ADM-${Date.now()}`,
        },
      });

      return updatedWallet;
    });

    return {
      message: `Đã nạp ${amount.toLocaleString('vi-VN')} đ vào ví tài xế thành công!`,
      newBalance: Number(result.balance),
    };
  }

  /**
   * Lấy danh sách giấy tờ của một tài xế cụ thể (cho Admin Web)
   */
  async getDriverDocuments(driverId: number) {
    return this.prisma.driverDocument.findMany({
      where: { driverId },
      include: { verification: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Admin tiếp nhận & nộp giấy tờ trực tiếp cho tài xế từ trang Admin Web
   * (Tự động duyệt APPROVED vì tài xế mang giấy tờ gốc đến văn phòng nộp)
   */
  async saveDriverDocumentByAdmin(
    driverId: number,
    adminUserId: number,
    dto: {
      documentType: DocumentType;
      documentNumber: string;
      imageFrontUrl: string;
      imageBackUrl: string;
      expiryDate?: string;
    },
  ) {
    const driver = await this.prisma.driver.findUnique({
      where: { id: driverId },
      include: { user: { include: { account: true } } },
    });

    if (!driver) {
      throw new NotFoundException('Không tìm thấy đối tác tài xế');
    }

    // 1. Lưu hoặc cập nhật giấy tờ
    let document = await this.prisma.driverDocument.findFirst({
      where: {
        driverId,
        documentType: dto.documentType,
      },
    });

    if (document) {
      document = await this.prisma.driverDocument.update({
        where: { id: document.id },
        data: {
          documentNumber: dto.documentNumber,
          imageFrontUrl: dto.imageFrontUrl,
          imageBackUrl: dto.imageBackUrl,
          expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
        },
      });
    } else {
      document = await this.prisma.driverDocument.create({
        data: {
          driverId,
          documentType: dto.documentType,
          documentNumber: dto.documentNumber,
          imageFrontUrl: dto.imageFrontUrl,
          imageBackUrl: dto.imageBackUrl,
          expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
        },
      });
    }

    // 2. Tự động xác thực APPROVED bởi Admin
    const admin = await this.prisma.admin.findUnique({
      where: { userId: adminUserId },
    });

    await this.prisma.verificationRecord.upsert({
      where: { documentId: document.id },
      create: {
        documentId: document.id,
        verificationType: 'DOCUMENT',
        status: VerificationStatus.APPROVED,
        adminId: admin?.id,
        verifiedAt: new Date(),
      },
      update: {
        status: VerificationStatus.APPROVED,
        adminId: admin?.id,
        verifiedAt: new Date(),
        rejectionReason: null,
      },
    });

    // 3. Nếu tài khoản tài xế chưa ACTIVE, kích hoạt tài khoản
    if (driver.user.account && driver.user.account.status !== AccountStatus.ACTIVE) {
      await this.prisma.userAccount.update({
        where: { id: driver.user.account.id },
        data: { status: AccountStatus.ACTIVE },
      });
    }

    this.logger.log(
      `Admin ID ${adminUserId} đã nộp & xác thực giấy tờ ${dto.documentType} cho tài xế ID ${driverId}`,
    );

    return {
      message: 'Nộp và xác thực giấy tờ tài xế thành công!',
      document,
    };
  }

  /**
   * Onboard tài xế trực tiếp tại quầy / trung tâm bởi Admin:
   * Chuyển user thường thành DRIVER hoặc tạo mới,
   * Tạo hồ sơ xe (APPROVED), lưu giấy tờ (APPROVED), kích hoạt ví & tài khoản.
   */
  async onboardDriver(adminUserId: number, dto: OnboardDriverDto) {
    const admin = await this.prisma.admin.findUnique({
      where: { userId: adminUserId },
    });

    let user: any = null;

    if (dto.userId) {
      user = await this.prisma.user.findUnique({
        where: { id: dto.userId },
        include: { account: true, driver: true },
      });
      if (!user) {
        throw new NotFoundException(`Không tìm thấy người dùng ID ${dto.userId}`);
      }
    } else {
      if (!dto.phone) {
        throw new BadRequestException('Vui lòng chọn người dùng hoặc nhập số điện thoại');
      }

      // Kiểm tra xem số điện thoại hoặc email đã tồn tại chưa
      const existingAccount = await this.prisma.userAccount.findFirst({
        where: {
          OR: [
            { phone: dto.phone },
            ...(dto.email ? [{ email: dto.email }] : []),
          ],
        },
        include: { user: { include: { driver: true } } },
      });

      if (existingAccount) {
        user = existingAccount.user;
      } else {
        // Tạo người dùng mới với mật khẩu mặc định
        const defaultPassword = 'password123';
        const passwordHash = await bcrypt.hash(defaultPassword, 10);
        user = await this.prisma.user.create({
          data: {
            fullname: dto.fullname || `Tài xế ${dto.phone}`,
            account: {
              create: {
                phone: dto.phone,
                email: dto.email || `${dto.phone}@smartride.vn`,
                passwordHash,
                role: Role.DRIVER,
                status: AccountStatus.ACTIVE,
              },
            },
          },
          include: { account: true, driver: true },
        });
      }
    }

    // Đảm bảo vai trò tài xế & tài khoản ACTIVE
    if (user.account) {
      await this.prisma.userAccount.update({
        where: { id: user.account.id },
        data: {
          role: Role.DRIVER,
          status: AccountStatus.ACTIVE,
        },
      });
    }

    // Đảm bảo Driver profile & Wallet & Stats tồn tại
    let driver = user.driver;
    if (!driver) {
      driver = await this.prisma.driver.create({
        data: {
          userId: user.id,
          acceptanceStrategy: RequestAcceptanceStrategy.AUTO_ACCEPT,
          statistics: {
            create: {
              totalTrips: 0,
              totalEarnings: 0,
              totalPassengers: 0,
              totalDistanceKm: 0,
              totalReviews: 0,
              completionRate: 100,
              cancellationCount: 0,
            },
          },
          wallet: {
            create: {
              balance: 0,
              minimumBalance: 50000,
            },
          },
        },
      });
    }

    // Xác định vehicleType
    let vehicleType: VehicleType = dto.vehicleType || VehicleType.CAR_4_SEATS;
    if (!dto.vehicleType) {
      const seats = Number(dto.seatCapacity) || 4;
      vehicleType =
        seats >= 10
          ? VehicleType.CAR_10_SEATS
          : seats >= 7
          ? VehicleType.CAR_7_SEATS
          : VehicleType.CAR_4_SEATS;
    }

    const cleanPlate = dto.licensePlate.trim().toUpperCase();

    // Kiểm tra biển số xe
    let vehicle = await this.prisma.vehicle.findUnique({
      where: { licensePlate: cleanPlate },
    });

    if (vehicle && vehicle.driverId !== driver.id) {
      throw new BadRequestException(`Biển số xe ${cleanPlate} đã được đăng ký bởi tài xế khác`);
    }

    if (!vehicle) {
      const existingCount = await this.prisma.vehicle.count({
        where: { driverId: driver.id },
      });

      vehicle = await this.prisma.vehicle.create({
        data: {
          driverId: driver.id,
          brand: dto.brand,
          model: dto.model,
          licensePlate: cleanPlate,
          color: dto.color || 'Trắng',
          seatCapacity: Number(dto.seatCapacity),
          manufactureYear: Number(dto.manufactureYear || new Date().getFullYear()),
          vehicleType,
          photoFrontUrl: dto.imageFrontUrl || null,
          photoBackUrl: dto.imageBackUrl || null,
          isDefault: existingCount === 0,
          isActive: true,
        },
      });

      // Tạo verification record cho phương tiện
      await this.prisma.verificationRecord.create({
        data: {
          vehicleId: vehicle.id,
          verificationType: VerificationType.VEHICLE,
          status: VerificationStatus.APPROVED,
          adminId: admin?.id,
          verifiedAt: new Date(),
        },
      });
    }

    // Xử lý nộp giấy tờ nếu có
    if (dto.documentType && (dto.documentNumber || dto.imageFrontUrl)) {
      const document = await this.prisma.driverDocument.create({
        data: {
          driverId: driver.id,
          documentType: dto.documentType,
          documentNumber: dto.documentNumber || 'N/A',
          imageFrontUrl: dto.imageFrontUrl || '',
          imageBackUrl: dto.imageBackUrl || '',
          expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
        },
      });

      await this.prisma.verificationRecord.create({
        data: {
          documentId: document.id,
          verificationType: VerificationType.DOCUMENT,
          status: VerificationStatus.APPROVED,
          adminId: admin?.id,
          verifiedAt: new Date(),
        },
      });
    }

    this.logger.log(
      `Admin ID ${adminUserId} đã tiếp nhận & phê duyệt tài xế ID ${driver.id} (User: ${user.fullname})`,
    );

    return {
      success: true,
      message: 'Tiếp nhận hồ sơ & đăng ký tài xế thành công!',
      driverId: driver.id,
      userId: user.id,
      vehicleId: vehicle.id,
    };
  }

  /**
   * Upload ảnh giấy tờ lên Cloudinary
   */
  async uploadAdminImage(file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn tệp ảnh');
    }
    const result = await this.cloudinaryService.uploadImage(file, 'smartride/documents');
    return {
      url: result.secure_url,
    };
  }

  /**
   * Lấy lịch sử giao dịch thanh toán & doanh thu toàn hệ thống cho Admin Web
   */
  async getFinancialTransactions(params?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
  }) {
    const page = params?.page || 1;
    const limit = params?.limit || 50;
    const skip = (page - 1) * limit;

    // 1. Lấy danh sách Payment của các Booking
    const [payments, totalPayments] = await Promise.all([
      this.prisma.payment.findMany({
        include: {
          booking: {
            include: {
              passenger: {
                select: {
                  id: true,
                  fullname: true,
                  account: { select: { phone: true, email: true } },
                },
              },
              trip: {
                include: {
                  driver: {
                    include: {
                      user: {
                        select: {
                          id: true,
                          fullname: true,
                          account: { select: { phone: true } },
                        },
                      },
                    },
                  },
                  vehicle: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.payment.count(),
    ]);

    // 2. Tính tổng doanh thu vé xe hoàn thành
    const completedPaymentsAgg = await this.prisma.payment.aggregate({
      _sum: { amount: true },
      _count: { id: true },
      where: { status: 'COMPLETED' },
    });

    // 3. Tính tổng nạp ví tài xế
    const driverTopupAgg = await this.prisma.walletTransaction.aggregate({
      _sum: { amount: true },
      _count: { id: true },
      where: { type: 'TOP_UP' },
    });

    const totalRevenue = Number(completedPaymentsAgg._sum.amount || 0);
    const totalDriverTopup = Number(driverTopupAgg._sum.amount || 0);
    const paidBookingsCount = completedPaymentsAgg._count.id || 0;

    const formattedItems = (payments as any[]).map((p) => ({
      paymentId: p.id,
      bookingId: p.bookingId,
      bookingCode: `SR-${String(p.bookingId).padStart(4, '0')}`,
      amount: Number(p.amount),
      status: p.status,
      paidAt: p.paidAt,
      createdAt: p.createdAt,
      type: 'BOOKING_PAYMENT',
      typeLabel: 'Thanh toán vé xe (VietQR)',
      passenger: p.booking?.passenger
        ? {
            id: p.booking.passenger.id,
            fullname: p.booking.passenger.fullname,
            phone: p.booking.passenger.account?.phone,
            email: p.booking.passenger.account?.email,
          }
        : null,
      driver: p.booking?.trip?.driver
        ? {
            id: p.booking.trip.driver.id,
            fullname: p.booking.trip.driver.user?.fullname || 'Tài xế đối tác',
            phone: p.booking.trip.driver.user?.account?.phone,
            licensePlate: p.booking.trip.vehicle?.licensePlate,
            model: `${p.booking.trip.vehicle?.brand || ''} ${p.booking.trip.vehicle?.model || ''}`.trim(),
          }
        : null,
      trip: p.booking
        ? {
            tripId: p.booking.tripId,
            pickupAddress: p.booking.pickupAddress,
            dropoffAddress: p.booking.dropoffAddress,
            passengerCount: p.booking.passengerCount,
          }
        : null,
    }));

    return {
      summary: {
        totalRevenue,
        totalDriverTopup,
        paidBookingsCount,
        totalTransactions: totalPayments,
      },
      pagination: {
        page,
        limit,
        total: totalPayments,
        totalPages: Math.ceil(totalPayments / limit),
      },
      items: formattedItems,
    };
  }

  /**
   * Lấy danh sách yêu cầu rút tiền từ ví tài xế (quản lý phê duyệt & giải ngân)
   */
  async getWithdrawalRequests(options?: {
    page?: number;
    limit?: number;
    status?: WithdrawalStatus;
    search?: string;
  }) {
    const page = options?.page || 1;
    const limit = options?.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (options?.status) {
      where.status = options.status;
    }

    if (options?.search) {
      const q = options.search.trim();
      where.OR = [
        { bankAccount: { contains: q, mode: 'insensitive' } },
        { accountHolder: { contains: q, mode: 'insensitive' } },
        { bankName: { contains: q, mode: 'insensitive' } },
        { transferRef: { contains: q, mode: 'insensitive' } },
        {
          driver: {
            user: {
              fullname: { contains: q, mode: 'insensitive' },
            },
          },
        },
        {
          driver: {
            user: {
              account: {
                phone: { contains: q, mode: 'insensitive' },
              },
            },
          },
        },
      ];
      const numId = parseInt(q, 10);
      if (!isNaN(numId)) {
        where.OR.push({ id: numId });
      }
    }

    const [total, items, pendingAgg, completedAgg, rejectedAgg] = await Promise.all([
      this.prisma.withdrawalRequest.count({ where }),
      this.prisma.withdrawalRequest.findMany({
        where,
        include: {
          driver: {
            include: {
              user: {
                select: {
                  id: true,
                  fullname: true,
                  avatarUrl: true,
                  account: { select: { phone: true, email: true } },
                },
              },
              wallet: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.withdrawalRequest.aggregate({
        where: { status: 'PENDING' },
        _count: { id: true },
        _sum: { amount: true },
      }),
      this.prisma.withdrawalRequest.aggregate({
        where: { status: 'COMPLETED' },
        _count: { id: true },
        _sum: { amount: true },
      }),
      this.prisma.withdrawalRequest.aggregate({
        where: { status: 'REJECTED' },
        _count: { id: true },
        _sum: { amount: true },
      }),
    ]);

    const formattedItems = items.map((item) => ({
      id: item.id,
      requestCode: `WD-${String(item.id).padStart(5, '0')}`,
      driverId: item.driverId,
      driverName: item.driver.user.fullname,
      driverPhone: item.driver.user.account?.phone,
      driverAvatar: item.driver.user.avatarUrl,
      walletBalance: Number(item.driver.wallet?.balance || 0),
      amount: Number(item.amount),
      bankName: item.bankName,
      bankAccount: item.bankAccount,
      accountHolder: item.accountHolder,
      bankBin: item.bankBin,
      status: item.status,
      adminNote: item.adminNote,
      transferRef: item.transferRef,
      bulkExportedAt: item.bulkExportedAt,
      createdAt: item.createdAt,
      processedAt: item.processedAt,
      transferContent: `SMARTRIDE RUT TIEN YC${item.id} ${(item.driver.user.fullname || item.accountHolder)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()}`,
    }));

    return {
      summary: {
        pendingCount: pendingAgg._count.id || 0,
        pendingAmount: Number(pendingAgg._sum.amount || 0),
        completedCount: completedAgg._count.id || 0,
        completedAmount: Number(completedAgg._sum.amount || 0),
        rejectedCount: rejectedAgg._count.id || 0,
        rejectedAmount: Number(rejectedAgg._sum.amount || 0),
      },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      items: formattedItems,
    };
  }

  /**
   * Admin xác nhận đã chuyển khoản thành công -> trừ tiền ví tài xế, ghi log, gửi thông báo
   */
  async confirmWithdrawal(
    requestId: number,
    adminUserId: number,
    dto: { transferRef?: string; note?: string },
  ) {
    const request = await this.prisma.withdrawalRequest.findUnique({
      where: { id: requestId },
      include: {
        driver: {
          include: {
            wallet: true,
            user: true,
          },
        },
      },
    });

    if (!request) {
      throw new NotFoundException('Không tìm thấy yêu cầu rút tiền');
    }

    if (request.status !== 'PENDING') {
      throw new BadRequestException(`Yêu cầu rút tiền này đã ở trạng thái ${request.status}`);
    }

    const driverWallet = request.driver.wallet;
    if (!driverWallet) {
      throw new BadRequestException('Không tìm thấy ví tài xế');
    }

    const amountNum = Number(request.amount);
    if (Number(driverWallet.balance) < amountNum) {
      throw new BadRequestException(
        `Số dư ví tài xế hiện tại (${Number(driverWallet.balance).toLocaleString('vi-VN')}đ) không đủ để trừ ${amountNum.toLocaleString('vi-VN')}đ`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Trừ tiền ví tài xế
      const updatedWallet = await tx.driverWallet.update({
        where: { id: driverWallet.id },
        data: {
          balance: { decrement: amountNum },
        },
      });

      // 2. Ghi WalletTransaction
      const transferRef = dto.transferRef?.trim() || `WD-REF-${requestId}-${Date.now().toString().slice(-6)}`;
      await tx.walletTransaction.create({
        data: {
          walletId: driverWallet.id,
          type: TransactionType.WITHDRAWAL,
          amount: -amountNum,
          balanceAfter: updatedWallet.balance,
          description: `Rút tiền về ${request.bankName} - ${request.bankAccount} (${request.accountHolder})`,
          transactionRef: transferRef,
        },
      });

      // 3. Cập nhật WithdrawalRequest
      const updatedRequest = await tx.withdrawalRequest.update({
        where: { id: requestId },
        data: {
          status: 'COMPLETED',
          transferRef,
          adminNote: dto.note?.trim() || 'Admin xác nhận chuyển khoản thành công',
          processedAt: new Date(),
        },
      });

      // 4. Tạo thông báo cho tài xế
      await tx.notification.create({
        data: {
          userId: request.driver.userId,
          title: 'Rút tiền ví thành công 💸',
          body: `Yêu cầu rút ${amountNum.toLocaleString('vi-VN')}đ đã được chuyển khoản thành công vào tài khoản ${request.bankName} - ${request.bankAccount} (${request.accountHolder}). Mã GD: ${transferRef}.`,
          notificationType: NotificationType.WALLET_WITHDRAWAL,
          referenceId: requestId,
        },
      });

      return {
        message: 'Xác nhận chuyển khoản và trừ tiền ví tài xế thành công',
        request: updatedRequest,
        wallet: updatedWallet,
      };
    });
  }

  /**
   * Admin từ chối yêu cầu rút tiền (kèm lý do)
   */
  async rejectWithdrawal(
    requestId: number,
    adminUserId: number,
    dto: { reason: string },
  ) {
    if (!dto.reason || !dto.reason.trim()) {
      throw new BadRequestException('Vui lòng nhập lý do từ chối yêu cầu');
    }

    const request = await this.prisma.withdrawalRequest.findUnique({
      where: { id: requestId },
      include: {
        driver: {
          include: { user: true },
        },
      },
    });

    if (!request) {
      throw new NotFoundException('Không tìm thấy yêu cầu rút tiền');
    }

    if (request.status !== 'PENDING') {
      throw new BadRequestException(`Yêu cầu rút tiền này đã ở trạng thái ${request.status}`);
    }

    const updatedRequest = await this.prisma.withdrawalRequest.update({
      where: { id: requestId },
      data: {
        status: 'REJECTED',
        adminNote: dto.reason.trim(),
        processedAt: new Date(),
      },
    });

    // Thông báo cho tài xế biết lý do
    await this.prisma.notification.create({
      data: {
        userId: request.driver.userId,
        title: 'Yêu cầu rút tiền bị từ chối ⚠️',
        body: `Yêu cầu rút ${Number(request.amount).toLocaleString('vi-VN')}đ về ${request.bankName} (${request.bankAccount}) đã bị từ chối. Lý do: ${dto.reason.trim()}`,
        notificationType: NotificationType.WALLET_WITHDRAWAL,
        referenceId: requestId,
      },
    });

    return {
      message: 'Đã từ chối yêu cầu rút tiền',
      request: updatedRequest,
    };
  }

  /**
   * Xuất danh sách chuyển khoản hàng loạt (Bulk Transfer) dạng CSV / Excel UTF-8 with BOM
   */
  async exportBulkTransfer(status: WithdrawalStatus = 'PENDING') {
    const requests = await this.prisma.withdrawalRequest.findMany({
      where: { status },
      include: {
        driver: {
          include: {
            user: {
              select: {
                fullname: true,
                account: { select: { phone: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    // Tạo CSV với UTF-8 BOM (\uFEFF) để Excel trên Windows/Mac không bị lỗi font tiếng Việt
    const headers = [
      'STT',
      'Ma yeu cau',
      'Ngay tao',
      'Ho ten tai xe',
      'So dien thoai',
      'Ngan hang nhan',
      'Ma BIN',
      'So tai khoan nhan',
      'Chu tai khoan',
      'So tien (VND)',
      'Noi dung chuyen khoan',
      'Trang thai',
    ];

    const rows = requests.map((req, idx) => {
      const cleanName = (req.driver.user.fullname || req.accountHolder || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase();
      const content = `SMARTRIDE RUT TIEN YC${req.id} ${cleanName}`;
      const createdDate = req.createdAt.toISOString().replace('T', ' ').slice(0, 19);

      return [
        idx + 1,
        `WD-${String(req.id).padStart(5, '0')}`,
        `"${createdDate}"`,
        `"${req.driver.user.fullname}"`,
        `"${req.driver.user.account?.phone || ''}"`,
        `"${req.bankName}"`,
        `"${req.bankBin || ''}"`,
        `"${req.bankAccount}"`,
        `"${req.accountHolder}"`,
        Number(req.amount),
        `"${content}"`,
        req.status,
      ].join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const exportedAt = new Date();
    if (requests.length > 0) {
      await this.prisma.withdrawalRequest.updateMany({
        where: { id: { in: requests.map((r) => r.id) } },
        data: { bulkExportedAt: exportedAt },
      });
    }

    return {
      count: requests.length,
      exportedAt,
      filename: `SmartRide-Bulk-Transfer-${status}-${new Date().toISOString().slice(0, 10)}.csv`,
      csv: csvContent,
      rows: requests.map((req, idx) => ({
        stt: idx + 1,
        requestCode: `WD-${String(req.id).padStart(5, '0')}`,
        createdAt: req.createdAt,
        driverName: req.driver.user.fullname,
        phone: req.driver.user.account?.phone || '',
        bankName: req.bankName,
        bankBin: req.bankBin || '',
        bankAccount: req.bankAccount,
        accountHolder: req.accountHolder,
        amount: Number(req.amount),
        transferContent: `SMARTRIDE RUT TIEN YC${req.id} ${(req.driver.user.fullname || req.accountHolder || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toUpperCase()}`,
        status: req.status,
      })),
    };
  }

  /**
   * Lấy danh sách yêu cầu hoàn tiền cho hành khách khi huỷ vé trước 24h
   */
  async getRefundRequests(options?: {
    page?: number;
    limit?: number;
    status?: RefundStatus;
    search?: string;
  }) {
    const page = options?.page || 1;
    const limit = options?.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (options?.status) {
      where.status = options.status;
    }

    if (options?.search) {
      const q = options.search.trim();
      where.OR = [
        { bankAccount: { contains: q, mode: 'insensitive' } },
        { accountHolder: { contains: q, mode: 'insensitive' } },
        { bankName: { contains: q, mode: 'insensitive' } },
        { transferRef: { contains: q, mode: 'insensitive' } },
        { reason: { contains: q, mode: 'insensitive' } },
        {
          passenger: {
            fullname: { contains: q, mode: 'insensitive' },
          },
        },
        {
          passenger: {
            account: {
              phone: { contains: q, mode: 'insensitive' },
            },
          },
        },
      ];
      const numId = parseInt(q, 10);
      if (!isNaN(numId)) {
        where.OR.push({ id: numId }, { bookingId: numId });
      }
    }

    const [total, items, pendingAgg, completedAgg, rejectedAgg] = await Promise.all([
      this.prisma.refundRequest.count({ where }),
      this.prisma.refundRequest.findMany({
        where,
        include: {
          passenger: {
            select: {
              id: true,
              fullname: true,
              avatarUrl: true,
              account: { select: { phone: true, email: true } },
            },
          },
          booking: {
            select: {
              id: true,
              totalPrice: true,
              cancelledAt: true,
              cancellationReason: true,
              trip: {
                select: {
                  id: true,
                  originAddress: true,
                  destinationAddress: true,
                  departureTime: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.refundRequest.aggregate({
        where: { status: 'PENDING' },
        _count: { id: true },
        _sum: { amount: true },
      }),
      this.prisma.refundRequest.aggregate({
        where: { status: 'COMPLETED' },
        _count: { id: true },
        _sum: { amount: true },
      }),
      this.prisma.refundRequest.aggregate({
        where: { status: 'REJECTED' },
        _count: { id: true },
        _sum: { amount: true },
      }),
    ]);

    const formattedItems = items.map((item) => ({
      id: item.id,
      requestCode: `RF-${String(item.id).padStart(5, '0')}`,
      bookingId: item.bookingId,
      bookingCode: `SR-${String(item.bookingId).padStart(4, '0')}`,
      passengerId: item.passengerId,
      passengerName: item.passenger.fullname,
      passengerPhone: item.passenger.account?.phone,
      passengerAvatar: item.passenger.avatarUrl,
      amount: Number(item.amount),
      bankName: item.bankName,
      bankAccount: item.bankAccount,
      accountHolder: item.accountHolder,
      bankBin: item.bankBin,
      reason: item.reason || item.booking?.cancellationReason || 'Huỷ vé trước 24h',
      status: item.status,
      adminNote: item.adminNote,
      transferRef: item.transferRef,
      bulkExportedAt: item.bulkExportedAt,
      createdAt: item.createdAt,
      processedAt: item.processedAt,
      tripRoute: item.booking?.trip ? `${item.booking.trip.originAddress} ➔ ${item.booking.trip.destinationAddress}` : '',
      departureTime: item.booking?.trip?.departureTime,
      transferContent: `SMARTRIDE HOAN TIEN VE SR${item.bookingId} ${(item.passenger.fullname || item.accountHolder)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()}`,
    }));

    return {
      summary: {
        pendingCount: pendingAgg._count.id || 0,
        pendingAmount: Number(pendingAgg._sum.amount || 0),
        completedCount: completedAgg._count.id || 0,
        completedAmount: Number(completedAgg._sum.amount || 0),
        rejectedCount: rejectedAgg._count.id || 0,
        rejectedAmount: Number(rejectedAgg._sum.amount || 0),
      },
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      items: formattedItems,
    };
  }

  /**
   * Admin xác nhận đã chuyển khoản hoàn tiền thành công cho hành khách
   */
  async confirmRefund(
    requestId: number,
    adminUserId: number,
    dto: { transferRef?: string; note?: string },
  ) {
    const request = await this.prisma.refundRequest.findUnique({
      where: { id: requestId },
      include: {
        passenger: true,
        booking: true,
      },
    });

    if (!request) {
      throw new NotFoundException('Không tìm thấy yêu cầu hoàn tiền');
    }

    if (request.status !== 'PENDING') {
      throw new BadRequestException(`Yêu cầu hoàn tiền này đã ở trạng thái ${request.status}`);
    }

    const amountNum = Number(request.amount);
    const transferRef = dto.transferRef?.trim() || `RF-REF-${requestId}-${Date.now().toString().slice(-6)}`;

    return this.prisma.$transaction(async (tx) => {
      // 1. Cập nhật RefundRequest
      const updatedRequest = await tx.refundRequest.update({
        where: { id: requestId },
        data: {
          status: 'COMPLETED',
          transferRef,
          adminNote: dto.note?.trim() || 'Admin xác nhận chuyển khoản hoàn tiền thành công',
          processedAt: new Date(),
        },
      });

      // 2. Gửi thông báo cho hành khách
      await tx.notification.create({
        data: {
          userId: request.passengerId,
          title: 'Hoàn tiền vé thành công 💸',
          body: `SmartRide đã hoàn tất chuyển khoản ${amountNum.toLocaleString('vi-VN')}đ cho vé #SR-${String(request.bookingId).padStart(4, '0')} vào tài khoản ${request.bankName} - ${request.bankAccount} (${request.accountHolder}). Mã GD: ${transferRef}.`,
          notificationType: NotificationType.BOOKING_REFUND,
          referenceId: request.bookingId,
        },
      });

      return {
        message: 'Xác nhận chuyển khoản hoàn tiền thành công',
        request: updatedRequest,
      };
    });
  }

  /**
   * Admin từ chối yêu cầu hoàn tiền (kèm lý do)
   */
  async rejectRefund(
    requestId: number,
    adminUserId: number,
    dto: { reason: string },
  ) {
    if (!dto.reason || !dto.reason.trim()) {
      throw new BadRequestException('Vui lòng nhập lý do từ chối yêu cầu hoàn tiền');
    }

    const request = await this.prisma.refundRequest.findUnique({
      where: { id: requestId },
      include: {
        passenger: true,
        booking: true,
      },
    });

    if (!request) {
      throw new NotFoundException('Không tìm thấy yêu cầu hoàn tiền');
    }

    if (request.status !== 'PENDING') {
      throw new BadRequestException(`Yêu cầu hoàn tiền này đã ở trạng thái ${request.status}`);
    }

    return this.prisma.$transaction(async (tx) => {
      const updatedRequest = await tx.refundRequest.update({
        where: { id: requestId },
        data: {
          status: 'REJECTED',
          adminNote: dto.reason.trim(),
          processedAt: new Date(),
        },
      });

      // Thông báo cho khách hàng
      await tx.notification.create({
        data: {
          userId: request.passengerId,
          title: 'Yêu cầu hoàn tiền bị từ chối ⚠️',
          body: `Yêu cầu hoàn tiền vé #SR-${String(request.bookingId).padStart(4, '0')} (${Number(request.amount).toLocaleString('vi-VN')}đ) đã bị từ chối. Lý do: "${dto.reason.trim()}".`,
          notificationType: NotificationType.BOOKING_REFUND,
          referenceId: request.bookingId,
        },
      });

      return {
        message: 'Đã từ chối yêu cầu hoàn tiền',
        request: updatedRequest,
      };
    });
  }

  /**
   * Xuất file CSV danh sách hoàn tiền hàng loạt
   */
  async exportBulkRefunds(status: RefundStatus = 'PENDING') {
    const requests = await this.prisma.refundRequest.findMany({
      where: { status },
      include: {
        passenger: {
          select: {
            fullname: true,
            account: { select: { phone: true } },
          },
        },
        booking: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    const headers = [
      'STT',
      'Ma yeu cau',
      'Ma ve',
      'Ngay tao',
      'Ho ten hanh khach',
      'So dien thoai',
      'Ngan hang nhan',
      'Ma BIN',
      'So tai khoan nhan',
      'Chu tai khoan',
      'So tien hoan (VND)',
      'Noi dung chuyen khoan',
      'Trang thai',
    ];

    const rows = requests.map((req, idx) => {
      const cleanName = (req.passenger.fullname || req.accountHolder || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase();
      const content = `SMARTRIDE HOAN TIEN VE SR${req.bookingId} ${cleanName}`;
      return [
        idx + 1,
        `RF-${String(req.id).padStart(5, '0')}`,
        `SR-${String(req.bookingId).padStart(4, '0')}`,
        req.createdAt.toISOString().replace('T', ' ').slice(0, 19),
        `"${req.passenger.fullname}"`,
        `"${req.passenger.account?.phone || ''}"`,
        `"${req.bankName}"`,
        req.bankBin || '',
        `'${req.bankAccount}`,
        `"${req.accountHolder}"`,
        Number(req.amount),
        `"${content}"`,
        req.status,
      ].join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const exportedAt = new Date();
    if (requests.length > 0) {
      await this.prisma.refundRequest.updateMany({
        where: { id: { in: requests.map((r) => r.id) } },
        data: { bulkExportedAt: exportedAt },
      });
    }

    return {
      count: requests.length,
      exportedAt,
      filename: `SmartRide-Bulk-Refunds-${status}-${new Date().toISOString().slice(0, 10)}.csv`,
      csv: csvContent,
      rows: requests.map((req, idx) => ({
        stt: idx + 1,
        requestCode: `RF-${String(req.id).padStart(5, '0')}`,
        bookingCode: `SR-${String(req.bookingId).padStart(4, '0')}`,
        createdAt: req.createdAt,
        passengerName: req.passenger.fullname,
        phone: req.passenger.account?.phone || '',
        bankName: req.bankName,
        bankBin: req.bankBin || '',
        bankAccount: req.bankAccount,
        accountHolder: req.accountHolder,
        amount: Number(req.amount),
        transferContent: `SMARTRIDE HOAN TIEN VE SR${req.bookingId} ${(req.passenger.fullname || req.accountHolder || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toUpperCase()}`,
        status: req.status,
      })),
    };
  }

  private getVietnamDayRange(dateStr?: string): { targetDate: string; startOfDay: Date; endOfDay: Date } {
    const clean = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())
      ? dateStr.trim()
      : new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return {
      targetDate: clean,
      startOfDay: new Date(`${clean}T00:00:00.000+07:00`),
      endOfDay: new Date(`${clean}T23:59:59.999+07:00`),
    };
  }

  /**
   * Xác nhận đã chuyển khoản hàng loạt cho tất cả yêu cầu rút tiền PENDING đã xuất file Bulk Transfer trong ngày
   */
  async confirmBulkExportedWithdrawals(adminUserId: number, dateStr?: string) {
    const { targetDate, startOfDay, endOfDay } = this.getVietnamDayRange(dateStr);
    const pendingRequests = await this.prisma.withdrawalRequest.findMany({
      where: {
        status: 'PENDING',
        bulkExportedAt: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
      orderBy: { id: 'asc' },
    });

    let confirmedCount = 0;
    const failedItems: Array<{ id: number; requestCode: string; reason: string }> = [];

    for (const req of pendingRequests) {
      try {
        await this.confirmWithdrawal(req.id, adminUserId, {
          note: `Admin xác nhận chuyển khoản hàng loạt theo file Bulk Transfer ngày ${targetDate}`,
        });
        confirmedCount++;
      } catch (err: any) {
        failedItems.push({
          id: req.id,
          requestCode: `WD-${String(req.id).padStart(5, '0')}`,
          reason: err?.message || 'Lỗi không xác định',
        });
      }
    }

    return {
      date: targetDate,
      totalMatched: pendingRequests.length,
      confirmedCount,
      failedCount: failedItems.length,
      failedItems,
      message:
        pendingRequests.length === 0
          ? `Không có yêu cầu rút tiền chờ duyệt nào đã xuất file trong ngày ${targetDate}`
          : `Đã xác nhận chuyển khoản ${confirmedCount}/${pendingRequests.length} yêu cầu rút tiền đã xuất file ngày ${targetDate}`,
    };
  }

  /**
   * Xác nhận đã chuyển khoản hàng loạt cho tất cả yêu cầu hoàn tiền PENDING đã xuất file Bulk Transfer trong ngày
   */
  async confirmBulkExportedRefunds(adminUserId: number, dateStr?: string) {
    const { targetDate, startOfDay, endOfDay } = this.getVietnamDayRange(dateStr);
    const pendingRequests = await this.prisma.refundRequest.findMany({
      where: {
        status: 'PENDING',
        bulkExportedAt: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
      orderBy: { id: 'asc' },
    });

    let confirmedCount = 0;
    const failedItems: Array<{ id: number; requestCode: string; reason: string }> = [];

    for (const req of pendingRequests) {
      try {
        await this.confirmRefund(req.id, adminUserId, {
          note: `Admin xác nhận hoàn tiền hàng loạt theo file Bulk Transfer ngày ${targetDate}`,
        });
        confirmedCount++;
      } catch (err: any) {
        failedItems.push({
          id: req.id,
          requestCode: `RF-${String(req.id).padStart(5, '0')}`,
          reason: err?.message || 'Lỗi không xác định',
        });
      }
    }

    return {
      date: targetDate,
      totalMatched: pendingRequests.length,
      confirmedCount,
      failedCount: failedItems.length,
      failedItems,
      message:
        pendingRequests.length === 0
          ? `Không có yêu cầu hoàn tiền chờ duyệt nào đã xuất file trong ngày ${targetDate}`
          : `Đã xác nhận hoàn tiền ${confirmedCount}/${pendingRequests.length} yêu cầu đã xuất file ngày ${targetDate}`,
    };
  }

  /**
   * Thống kê tổng quan cho Admin Dashboard (KPIs, chuỗi theo ngày, Top tuyến đường & Top tài xế)
   */
  async getStatistics(options?: { range?: string; from?: string; to?: string }) {
    const nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const todayStr = nowVn.toISOString().slice(0, 10);
    const range = options?.range || '30d';

    let fromStr = options?.from && /^\d{4}-\d{2}-\d{2}$/.test(options.from) ? options.from : '';
    let toStr = options?.to && /^\d{4}-\d{2}-\d{2}$/.test(options.to) ? options.to : todayStr;

    if (!fromStr) {
      if (range === 'today') {
        fromStr = todayStr;
      } else if (range === '7d') {
        const d = new Date(nowVn);
        d.setUTCDate(d.getUTCDate() - 6);
        fromStr = d.toISOString().slice(0, 10);
      } else if (range === 'month') {
        fromStr = `${todayStr.slice(0, 7)}-01`;
      } else {
        // Mặc định 30 ngày gần nhất
        const d = new Date(nowVn);
        d.setUTCDate(d.getUTCDate() - 29);
        fromStr = d.toISOString().slice(0, 10);
      }
    }

    const startDate = new Date(`${fromStr}T00:00:00.000+07:00`);
    const endDate = new Date(`${toStr}T23:59:59.999+07:00`);

    const toVnYmd = (dt: Date) =>
      new Date(dt.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const [
      payments,
      refunds,
      withdrawals,
      trips,
      bookings,
      newUsersCount,
      newDriversCount,
      pendingVerifications,
      pendingWithdrawals,
      pendingRefunds,
    ] = await Promise.all([
      this.prisma.payment.findMany({
        where: {
          status: 'COMPLETED',
          createdAt: { gte: startDate, lte: endDate },
        },
        select: {
          id: true,
          amount: true,
          paidAt: true,
          createdAt: true,
          booking: {
            select: {
              tripId: true,
            },
          },
        },
      }),
      this.prisma.refundRequest.findMany({
        where: {
          status: 'COMPLETED',
          processedAt: { gte: startDate, lte: endDate },
        },
        select: { id: true, amount: true, processedAt: true, createdAt: true },
      }),
      this.prisma.withdrawalRequest.findMany({
        where: {
          status: 'COMPLETED',
          processedAt: { gte: startDate, lte: endDate },
        },
        select: { id: true, amount: true, processedAt: true, createdAt: true },
      }),
      this.prisma.trip.findMany({
        where: {
          createdAt: { gte: startDate, lte: endDate },
        },
        select: {
          id: true,
          driverId: true,
          originAddress: true,
          destinationAddress: true,
          seatsOffered: true,
          availableSeats: true,
          status: true,
          createdAt: true,
          driver: {
            select: {
              id: true,
              user: {
                select: {
                  fullname: true,
                  avatarUrl: true,
                  account: { select: { phone: true } },
                },
              },
            },
          },
          bookings: {
            select: {
              id: true,
              passengerCount: true,
              status: true,
              totalPrice: true,
              payment: { select: { status: true, amount: true } },
              review: { select: { rating: true } },
            },
          },
        },
      }),
      this.prisma.booking.findMany({
        where: {
          bookedAt: { gte: startDate, lte: endDate },
        },
        select: { id: true, status: true, passengerCount: true, bookedAt: true },
      }),
      this.prisma.user.count({
        where: { createdAt: { gte: startDate, lte: endDate } },
      }),
      this.prisma.driver.count({
        where: { user: { createdAt: { gte: startDate, lte: endDate } } },
      }),
      this.prisma.verificationRecord.count({
        where: { status: VerificationStatus.PENDING },
      }),
      this.prisma.withdrawalRequest.count({
        where: { status: 'PENDING' },
      }),
      this.prisma.refundRequest.count({
        where: { status: 'PENDING' },
      }),
    ]);

    // Tạo danh sách ngày liên tục trong khoảng [fromStr, toStr]
    const dailyMap = new Map<
      string,
      { date: string; label: string; revenue: number; refunds: number; withdrawals: number; trips: number; bookings: number }
    >();
    const cursor = new Date(`${fromStr}T00:00:00.000Z`);
    const endCursor = new Date(`${toStr}T00:00:00.000Z`);
    let safety = 0;
    while (cursor <= endCursor && safety < 366) {
      const ymd = cursor.toISOString().slice(0, 10);
      const [, mm, dd] = ymd.split('-');
      dailyMap.set(ymd, {
        date: ymd,
        label: `${dd}/${mm}`,
        revenue: 0,
        refunds: 0,
        withdrawals: 0,
        trips: 0,
        bookings: 0,
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      safety++;
    }

    let grossRevenue = 0;
    for (const p of payments) {
      const amt = Number(p.amount);
      grossRevenue += amt;
      const ymd = toVnYmd(p.paidAt || p.createdAt);
      const entry = dailyMap.get(ymd);
      if (entry) entry.revenue += amt;
    }

    let refundedAmount = 0;
    for (const r of refunds) {
      const amt = Number(r.amount);
      refundedAmount += amt;
      const ymd = toVnYmd(r.processedAt || r.createdAt);
      const entry = dailyMap.get(ymd);
      if (entry) entry.refunds += amt;
    }

    let withdrawnAmount = 0;
    for (const w of withdrawals) {
      const amt = Number(w.amount);
      withdrawnAmount += amt;
      const ymd = toVnYmd(w.processedAt || w.createdAt);
      const entry = dailyMap.get(ymd);
      if (entry) entry.withdrawals += amt;
    }

    const tripStatusBreakdown = {
      COMPLETED: 0,
      IN_PROGRESS: 0,
      PUBLISHED: 0,
      CANCELLED: 0,
      OTHER: 0,
    };

    let occupancySum = 0;
    let occupancyCount = 0;

    const routeMap = new Map<
      string,
      { route: string; tripCount: number; passengerCount: number; revenue: number }
    >();
    const driverMap = new Map<
      number,
      {
        driverId: number;
        fullname: string;
        phone: string;
        avatarUrl: string | null;
        tripCount: number;
        completedTrips: number;
        revenue: number;
        ratingSum: number;
        ratingCount: number;
      }
    >();

    for (const t of trips) {
      const ymd = toVnYmd(t.createdAt);
      const entry = dailyMap.get(ymd);
      if (entry) entry.trips += 1;

      if (t.status === 'COMPLETED') tripStatusBreakdown.COMPLETED++;
      else if (t.status === 'IN_PROGRESS') tripStatusBreakdown.IN_PROGRESS++;
      else if (
        t.status === 'PUBLISHED' ||
        t.status === 'OPEN_FOR_BOOKING' ||
        t.status === 'PARTIALLY_BOOKED' ||
        t.status === 'FULL'
      ) {
        tripStatusBreakdown.PUBLISHED++;
      } else if (t.status === 'CANCELLED') tripStatusBreakdown.CANCELLED++;
      else tripStatusBreakdown.OTHER++;

      if (t.seatsOffered > 0 && t.status !== 'CANCELLED') {
        const occupied = Math.max(0, t.seatsOffered - t.availableSeats);
        occupancySum += (occupied / t.seatsOffered) * 100;
        occupancyCount++;
      }

      let tripRevenue = 0;
      let tripPassengers = 0;
      for (const b of t.bookings) {
        if (b.status !== 'CANCELLED' && b.status !== 'NO_SHOW') {
          tripPassengers += b.passengerCount;
        }
        if (b.payment?.status === 'COMPLETED') {
          tripRevenue += Number(b.payment.amount);
        }
      }

      const shortOrigin = t.originAddress.split(',')[0].trim();
      const shortDest = t.destinationAddress.split(',')[0].trim();
      const routeKey = `${shortOrigin} ➔ ${shortDest}`;
      const existingRoute = routeMap.get(routeKey) || {
        route: routeKey,
        tripCount: 0,
        passengerCount: 0,
        revenue: 0,
      };
      existingRoute.tripCount += 1;
      existingRoute.passengerCount += tripPassengers;
      existingRoute.revenue += tripRevenue;
      routeMap.set(routeKey, existingRoute);

      const dEntry = driverMap.get(t.driverId) || {
        driverId: t.driverId,
        fullname: t.driver.user.fullname,
        phone: t.driver.user.account?.phone || '',
        avatarUrl: t.driver.user.avatarUrl,
        tripCount: 0,
        completedTrips: 0,
        revenue: 0,
        ratingSum: 0,
        ratingCount: 0,
      };
      dEntry.tripCount += 1;
      if (t.status === 'COMPLETED') dEntry.completedTrips += 1;
      dEntry.revenue += tripRevenue;
      for (const b of t.bookings) {
        if (b.review?.rating) {
          dEntry.ratingSum += b.review.rating;
          dEntry.ratingCount += 1;
        }
      }
      driverMap.set(t.driverId, dEntry);
    }

    let cancelledBookings = 0;
    for (const b of bookings) {
      if (b.status === 'CANCELLED' || b.status === 'NO_SHOW') cancelledBookings++;
      if (b.bookedAt) {
        const ymd = toVnYmd(b.bookedAt);
        const entry = dailyMap.get(ymd);
        if (entry) entry.bookings += 1;
      }
    }

    const topRoutes = Array.from(routeMap.values())
      .sort((a, b) => b.tripCount - a.tripCount || b.revenue - a.revenue)
      .slice(0, 5);

    const topDrivers = Array.from(driverMap.values())
      .map((d) => ({
        driverId: d.driverId,
        fullname: d.fullname,
        phone: d.phone,
        avatarUrl: d.avatarUrl,
        tripCount: d.tripCount,
        completedTrips: d.completedTrips,
        revenue: d.revenue,
        ratingAvg: d.ratingCount > 0 ? Number((d.ratingSum / d.ratingCount).toFixed(1)) : null,
      }))
      .sort((a, b) => b.revenue - a.revenue || b.tripCount - a.tripCount)
      .slice(0, 5);

    return {
      period: {
        range,
        from: fromStr,
        to: toStr,
      },
      kpis: {
        grossRevenue,
        refundedAmount,
        netRevenue: grossRevenue - refundedAmount,
        withdrawnAmount,
        totalTrips: trips.length,
        completedTrips: tripStatusBreakdown.COMPLETED,
        cancelledTrips: tripStatusBreakdown.CANCELLED,
        avgSeatOccupancyPct:
          occupancyCount > 0 ? Math.round(occupancySum / occupancyCount) : 0,
        totalBookings: bookings.length,
        cancelledBookings,
        cancellationRatePct:
          bookings.length > 0
            ? Math.round((cancelledBookings / bookings.length) * 100)
            : 0,
        newUsers: newUsersCount,
        newDrivers: newDriversCount,
      },
      dailySeries: Array.from(dailyMap.values()),
      tripStatusBreakdown,
      topRoutes,
      topDrivers,
      pendingAlerts: {
        pendingVerifications,
        pendingWithdrawals,
        pendingRefunds,
      },
    };
  }
}
