import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { PayosService } from '../payments/payos.service.js';
import { RegisterDriverDto } from './dto/register-driver.dto.js';
import { CreateDriverDocumentDto } from './dto/create-driver-document.dto.js';
import { Role, VerificationStatus, TransactionType } from '@prisma/client';

@Injectable()
export class DriversService {
  constructor(
    private prisma: PrismaService,
    private payosService: PayosService,
  ) {}

  /**
   * Chuẩn hoá tỷ lệ hoàn thành chuyến về thang phần trăm nguyên [0..100].
   * - Trong CSDL (seed & TripsService), completionRate được lưu dạng tỷ lệ thập phân [0..1] (vd: 0.98) -> nhân 100 trước khi làm tròn.
   * - Nếu đã lưu sẵn ở thang (1..100] (dữ liệu tạo qua admin cũ) -> làm tròn và kẹp [0..100].
   * - Tài xế mới chưa có chuyến hoàn thành hay hủy nào -> mặc định 100%.
   */
  private normalizeCompletionRate(
    rawRate?: number | null,
    totalTrips = 0,
    cancellationCount = 0,
  ): number {
    if (
      rawRate === null ||
      rawRate === undefined ||
      !Number.isFinite(Number(rawRate))
    ) {
      return 100;
    }
    const numericRate = Number(rawRate);
    if (numericRate === 0 && totalTrips === 0 && cancellationCount === 0) {
      return 100;
    }
    const percent = numericRate <= 1 ? numericRate * 100 : numericRate;
    return Math.min(100, Math.max(0, Math.round(percent)));
  }

  /**
   * UC-10: Đăng ký tài xế — tạo Driver profile + submit documents
   */
  async register(userId: number, dto: RegisterDriverDto) {
    // Check if user already has driver profile
    const existingDriver = await this.prisma.driver.findUnique({
      where: { userId },
    });

    if (existingDriver) {
      throw new BadRequestException('Bạn đã đăng ký tài xế rồi');
    }

    // Update user role to DRIVER
    await this.prisma.userAccount.update({
      where: { userId },
      data: { role: Role.DRIVER },
    });

    // Create driver profile + document + verification record in a transaction
    const driver = await this.prisma.$transaction(async (tx) => {
      const newDriver = await tx.driver.create({
        data: {
          userId,
          statistics: {
            create: {},
          },
          wallet: {
            create: {},
          },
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
        include: {
          documents: true,
        },
      });

      // Create verification record for the document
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
      message:
        'Đăng ký tài xế thành công. Hồ sơ đang chờ Admin duyệt.',
      driver,
    };
  }

  /**
   * Lấy thông tin tài xế (bao gồm trạng thái xác minh, xe, ví & lịch sử giao dịch)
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
            createdAt: true,
            account: { select: { phone: true, email: true } },
          },
        },
        statistics: true,
        wallet: {
          include: {
            transactions: {
              orderBy: { createdAt: 'desc' },
              take: 30,
            },
          },
        },
        vehicles: {
          where: { isActive: true },
          include: { verification: true },
          orderBy: { isDefault: 'desc' },
        },
        documents: {
          include: { verification: true },
        },
        operatingRoutes: true,
      },
    });

    if (!driver) {
      throw new NotFoundException('Chưa đăng ký tài xế');
    }

    // Tính toán số sao đánh giá thực tế và tổng số lượt đánh giá từ bảng Review
    const reviews = await this.prisma.review.findMany({
      where: {
        booking: {
          trip: {
            driverId: driver.id,
          },
        },
      },
      select: {
        rating: true,
      },
    });

    const totalReviews = reviews.length;
    const averageRating =
      totalReviews > 0
        ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / totalReviews) * 10) / 10
        : 5.0;

    const normalizedCompletionRate = this.normalizeCompletionRate(
      driver.statistics?.completionRate,
      driver.statistics?.totalTrips ?? 0,
      driver.statistics?.cancellationCount ?? 0,
    );

    return {
      ...driver,
      rating: averageRating,
      totalReviews,
      statistics: driver.statistics
        ? {
            ...driver.statistics,
            completionRate: normalizedCompletionRate,
            rating: averageRating,
            totalReviews,
          }
        : {
            completionRate: 100,
            rating: averageRating,
            totalReviews,
          },
    };
  }

  /**
   * Hồ sơ công khai của tài xế cho hành khách xem trước khi đặt chuyến:
   * - Thông tin cơ bản, mức độ xác minh, thống kê
   * - Thông tin xe & bộ sưu tập ảnh xe từ các chuyến đã đăng
   * - Danh sách đánh giá & bình luận của các hành khách trước đó
   */
  async getDriverPublicProfile(driverId: number) {
    const driver = await this.prisma.driver.findUnique({
      where: { id: driverId },
      include: {
        user: {
          select: {
            id: true,
            fullname: true,
            avatarUrl: true,
            createdAt: true,
          },
        },
        statistics: true,
        vehicles: {
          where: { isActive: true },
          orderBy: { isDefault: 'desc' },
          select: {
            id: true,
            brand: true,
            model: true,
            color: true,
            licensePlate: true,
            seatCapacity: true,
            manufactureYear: true,
          },
        },
        documents: {
          include: { verification: true },
        },
        trips: {
          where: {
            images: { isEmpty: false },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            images: true,
          },
        },
      },
    });

    if (!driver) {
      throw new NotFoundException('Không tìm thấy thông tin tài xế');
    }

    const reviews = await this.prisma.review.findMany({
      where: {
        booking: {
          trip: {
            driverId: driver.id,
          },
        },
      },
      include: {
        booking: {
          select: {
            passenger: {
              select: {
                fullname: true,
                avatarUrl: true,
              },
            },
            trip: {
              select: {
                originAddress: true,
                destinationAddress: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    const totalReviews = reviews.length;
    const ratingDistribution: Record<1 | 2 | 3 | 4 | 5, number> = {
      5: 0,
      4: 0,
      3: 0,
      2: 0,
      1: 0,
    };
    let ratingSum = 0;

    for (const r of reviews) {
      ratingSum += r.rating;
      const star = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
      ratingDistribution[star] += 1;
    }

    const averageRating =
      totalReviews > 0 ? Math.round((ratingSum / totalReviews) * 10) / 10 : 5.0;

    const isVerified = driver.documents.some(
      (d) => d.verification?.status === 'APPROVED',
    );

    // Gom ảnh xe không trùng lặp từ các chuyến của tài xế
    const imageSet = new Set<string>();
    for (const t of driver.trips) {
      for (const img of t.images || []) {
        if (img) imageSet.add(img);
      }
    }

    return {
      driver: {
        id: driver.id,
        name: driver.user.fullname,
        avatarUrl: driver.user.avatarUrl,
        memberSince: driver.user.createdAt,
        verified: isVerified,
      },
      statistics: {
        rating: averageRating,
        totalReviews,
        totalTrips: driver.statistics?.totalTrips ?? 0,
        totalPassengers: driver.statistics?.totalPassengers ?? 0,
        totalDistanceKm: Math.round(driver.statistics?.totalDistanceKm ?? 0),
        completionRate: this.normalizeCompletionRate(
          driver.statistics?.completionRate,
          driver.statistics?.totalTrips ?? 0,
          driver.statistics?.cancellationCount ?? 0,
        ),
      },
      ratingDistribution,
      vehicles: driver.vehicles,
      vehicleImages: Array.from(imageSet).slice(0, 12),
      reviews: reviews.map((r) => {
        const shortOrigin = r.booking?.trip?.originAddress?.split(',')[0]?.trim() || '';
        const shortDest = r.booking?.trip?.destinationAddress?.split(',')[0]?.trim() || '';
        return {
          id: r.id,
          rating: r.rating,
          comment: r.comment,
          createdAt: r.createdAt,
          passengerName: r.booking?.passenger?.fullname || 'Hành khách SmartRide',
          passengerAvatar: r.booking?.passenger?.avatarUrl || null,
          route: shortOrigin && shortDest ? `${shortOrigin} ➔ ${shortDest}` : null,
        };
      }),
    };
  }

  /**
   * Lấy thông tin tài khoản ngân hàng liên kết của tài xế
   */
  async getBankAccount(userId: number) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      select: {
        id: true,
        bankName: true,
        bankAccountNumber: true,
        bankAccountName: true,
        bankBin: true,
      },
    });

    if (!driver) {
      throw new NotFoundException('Không tìm thấy thông tin tài xế');
    }

    return driver;
  }

  /**
   * Cập nhật / liên kết tài khoản ngân hàng của tài xế
   */
  async updateBankAccount(
    userId: number,
    dto: { bankName: string; bankAccountNumber: string; bankAccountName: string; bankBin?: string },
  ) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
    });

    if (!driver) {
      throw new NotFoundException('Không tìm thấy thông tin tài xế');
    }

    const normalizedHolder = (dto.bankAccountName || '')
      .trim()
      .toUpperCase();

    const updated = await this.prisma.driver.update({
      where: { id: driver.id },
      data: {
        bankName: dto.bankName.trim(),
        bankAccountNumber: dto.bankAccountNumber.trim(),
        bankAccountName: normalizedHolder,
        bankBin: dto.bankBin?.trim() || null,
      },
      select: {
        id: true,
        bankName: true,
        bankAccountNumber: true,
        bankAccountName: true,
        bankBin: true,
      },
    });

    return {
      message: 'Cập nhật tài khoản ngân hàng thành công',
      data: updated,
    };
  }

  /**
   * Tạo yêu cầu rút tiền từ ví tài xế (chờ Admin duyệt & chuyển khoản)
   */
  async createWithdrawalRequest(userId: number, amount: number) {
    if (!amount || amount < 50000) {
      throw new BadRequestException('Số tiền rút tối thiểu là 50.000đ');
    }

    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: {
        wallet: true,
        user: { select: { fullname: true } },
      },
    });

    if (!driver || !driver.wallet) {
      throw new NotFoundException('Không tìm thấy ví tài xế');
    }

    if (!driver.bankAccountNumber || !driver.bankName) {
      throw new BadRequestException(
        'Vui lòng liên kết tài khoản ngân hàng nhận tiền trước khi rút',
      );
    }

    const currentBalance = Number(driver.wallet.balance);
    const minBalance = Number(driver.wallet.minimumBalance || 100000);

    // Tính tổng số tiền các yêu cầu đang chờ duyệt (PENDING)
    const pendingWithdrawals = await this.prisma.withdrawalRequest.aggregate({
      where: {
        driverId: driver.id,
        status: 'PENDING',
      },
      _sum: { amount: true },
    });
    const totalPending = Number(pendingWithdrawals._sum.amount || 0);

    const availableToWithdraw = currentBalance - totalPending - minBalance;

    if (amount > availableToWithdraw) {
      throw new BadRequestException(
        `Số dư khả dụng không đủ để rút ${amount.toLocaleString('vi-VN')}đ. Số dư ví: ${currentBalance.toLocaleString('vi-VN')}đ, đang chờ duyệt: ${totalPending.toLocaleString('vi-VN')}đ, hạn mức duy trì: ${minBalance.toLocaleString('vi-VN')}đ.`,
      );
    }

    const request = await this.prisma.withdrawalRequest.create({
      data: {
        driverId: driver.id,
        amount,
        bankName: driver.bankName,
        bankAccount: driver.bankAccountNumber,
        accountHolder: driver.bankAccountName || driver.user.fullname,
        bankBin: driver.bankBin,
        status: 'PENDING',
      },
    });

    return {
      success: true,
      message: 'Đã gửi yêu cầu rút tiền thành công. Ban quản trị sẽ đối soát và giải ngân sớm nhất.',
      request,
    };
  }

  /**
   * Lấy lịch sử yêu cầu rút tiền của tài xế
   */
  async getDriverWithdrawals(userId: number) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
    });

    if (!driver) {
      throw new NotFoundException('Không tìm thấy thông tin tài xế');
    }

    return this.prisma.withdrawalRequest.findMany({
      where: { driverId: driver.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /**
   * Rút tiền từ ví tài xế (forward sang tạo yêu cầu rút tiền để Admin duyệt)
   */
  async withdrawFromWallet(userId: number, amount: number, bankInfo?: string) {
    return this.createWithdrawalRequest(userId, amount);
  }

  /**
   * Tạo link nạp tiền PayOS (VietQR) cho ví tài xế
   */
  async topUpWallet(
    userId: number,
    amount: number,
    returnUrl?: string,
    cancelUrl?: string,
  ) {
    return this.payosService.createDriverTopUpLink(
      userId,
      amount,
      returnUrl,
      cancelUrl,
    );
  }

  /**
   * Kiểm tra trạng thái nạp tiền theo orderCode
   */
  async checkTopUpStatus(orderCode: number) {
    return this.payosService.checkTopUpStatus(orderCode);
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

    return verifications.some((v) => v.status === VerificationStatus.APPROVED);
  }

  /**
   * Guard check — throw if driver not approved
   */
  async ensureApproved(driverId: number) {
    const approved = await this.isDriverApproved(driverId);
    if (!approved) {
      throw new ForbiddenException(
        'Hồ sơ tài xế chưa được Admin duyệt. Vui lòng chờ xác minh.',
      );
    }
  }

  /**
   * Lấy danh sách giấy tờ của tài xế kèm trạng thái xác minh
   */
  async getDriverDocuments(userId: number) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: {
        documents: {
          include: { verification: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!driver) {
      throw new NotFoundException('Chưa đăng ký tài xế');
    }

    return driver.documents;
  }

  /**
   * Thêm giấy tờ tài xế mới
   */
  async addDriverDocument(userId: number, dto: CreateDriverDocumentDto) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
    });

    if (!driver) {
      throw new NotFoundException('Chưa đăng ký tài xế');
    }

    const document = await this.prisma.driverDocument.create({
      data: {
        driverId: driver.id,
        documentType: dto.documentType,
        documentNumber: dto.documentNumber.trim(),
        imageFrontUrl: dto.imageFrontUrl,
        imageBackUrl: dto.imageBackUrl,
        expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
      },
    });

    // Tạo bản ghi chờ duyệt
    await this.prisma.verificationRecord.create({
      data: {
        verificationType: 'DOCUMENT',
        status: VerificationStatus.PENDING,
        documentId: document.id,
      },
    });

    return this.prisma.driverDocument.findUnique({
      where: { id: document.id },
      include: { verification: true },
    });
  }
}
