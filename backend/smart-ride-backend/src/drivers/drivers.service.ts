import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterDriverDto } from './dto/register-driver.dto.js';
import { Role, VerificationStatus } from '@prisma/client';

@Injectable()
export class DriversService {
  constructor(private prisma: PrismaService) {}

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
   * Lấy thông tin tài xế (bao gồm trạng thái xác minh)
   */
  async getDriverProfile(userId: number) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: {
        user: {
          select: { fullname: true, avatarUrl: true, gender: true },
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
      throw new NotFoundException('Chưa đăng ký tài xế');
    }

    return driver;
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
}
