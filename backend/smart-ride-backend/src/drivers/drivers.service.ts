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

    return driver;
  }

  /**
   * Rút tiền từ ví tài xế (ghi trực tiếp vào PostgreSQL)
   */
  async withdrawFromWallet(userId: number, amount: number, bankInfo?: string) {
    if (!amount || amount < 50000) {
      throw new BadRequestException('Số tiền rút tối thiểu là 50.000đ');
    }

    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: { wallet: true },
    });

    if (!driver || !driver.wallet) {
      throw new NotFoundException('Không tìm thấy ví tài xế');
    }

    if (Number(driver.wallet.balance) < amount) {
      throw new BadRequestException('Số dư ví không đủ để thực hiện giao dịch');
    }

    return this.prisma.$transaction(async (tx) => {
      const updatedWallet = await tx.driverWallet.update({
        where: { id: driver.wallet!.id },
        data: {
          balance: { decrement: amount },
        },
      });

      const transaction = await tx.walletTransaction.create({
        data: {
          walletId: driver.wallet!.id,
          type: TransactionType.PLATFORM_FEE,
          amount: -amount,
          balanceAfter: updatedWallet.balance,
          description: bankInfo || 'Rút tiền về tài khoản ngân hàng liên kết',
          transactionRef: `WD-${Date.now()}`,
        },
      });

      return {
        wallet: updatedWallet,
        transaction,
      };
    });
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
