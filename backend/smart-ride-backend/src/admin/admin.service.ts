import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { VerifyDriverDto } from './dto/verify-driver.dto.js';
import { VerificationStatus } from '@prisma/client';

@Injectable()
export class AdminService {
  constructor(private prisma: PrismaService) {}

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

    return this.prisma.verificationRecord.update({
      where: { id: verificationId },
      data: {
        status: dto.status,
        rejectionReason: dto.rejectionReason,
        adminId: admin?.id,
        verifiedAt: new Date(),
      },
    });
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
                  select: { fullname: true, avatarUrl: true },
                },
              },
            },
          },
        },
        vehicle: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Danh sách tất cả users (phân trang)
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
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }
}
