import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateVehicleDto } from './dto/create-vehicle.dto.js';
import { UpdateVehicleDto } from './dto/update-vehicle.dto.js';
import { VerificationStatus } from '@prisma/client';

@Injectable()
export class VehiclesService {
  constructor(private prisma: PrismaService) {}

  async create(driverId: number, dto: CreateVehicleDto) {
    // Check duplicate license plate
    const existing = await this.prisma.vehicle.findUnique({
      where: { licensePlate: dto.licensePlate.trim().toUpperCase() },
    });
    if (existing) {
      throw new BadRequestException('Biển số xe đã tồn tại trong hệ thống');
    }

    const count = await this.prisma.vehicle.count({
      where: { driverId, isActive: true },
    });

    const isDefault = dto.isDefault ?? count === 0;

    if (isDefault) {
      await this.prisma.vehicle.updateMany({
        where: { driverId },
        data: { isDefault: false },
      });
    }

    const vehicle = await this.prisma.vehicle.create({
      data: {
        driverId,
        brand: dto.brand.trim(),
        model: dto.model.trim(),
        licensePlate: dto.licensePlate.trim().toUpperCase(),
        color: dto.color.trim(),
        vehicleType: dto.vehicleType,
        seatCapacity: dto.seatCapacity,
        manufactureYear: dto.manufactureYear,
        photoFrontUrl: dto.photoFrontUrl,
        photoBackUrl: dto.photoBackUrl,
        registrationPaperUrl: dto.registrationPaperUrl,
        insurancePaperUrl: dto.insurancePaperUrl,
        insuranceExpiryDate: dto.insuranceExpiryDate
          ? new Date(dto.insuranceExpiryDate)
          : null,
        isDefault,
        isActive: true,
      },
    });

    // Tạo bản ghi xác minh xe (PENDING - Chờ duyệt)
    await this.prisma.verificationRecord.create({
      data: {
        vehicleId: vehicle.id,
        verificationType: 'VEHICLE',
        status: VerificationStatus.PENDING,
      },
    });

    return this.prisma.vehicle.findUnique({
      where: { id: vehicle.id },
      include: { verification: true },
    });
  }

  async update(id: number, driverId: number, dto: UpdateVehicleDto) {
    const vehicle = await this.findOne(id, driverId);

    if (dto.licensePlate) {
      const normalizedPlate = dto.licensePlate.trim().toUpperCase();
      if (normalizedPlate !== vehicle.licensePlate) {
        const existing = await this.prisma.vehicle.findUnique({
          where: { licensePlate: normalizedPlate },
        });
        if (existing) {
          throw new BadRequestException('Biển số xe đã tồn tại trong hệ thống');
        }
      }
    }

    if (dto.isDefault) {
      await this.prisma.vehicle.updateMany({
        where: { driverId, id: { not: id } },
        data: { isDefault: false },
      });
    }

    await this.prisma.vehicle.update({
      where: { id: vehicle.id },
      data: {
        ...(dto.brand && { brand: dto.brand.trim() }),
        ...(dto.model && { model: dto.model.trim() }),
        ...(dto.licensePlate && { licensePlate: dto.licensePlate.trim().toUpperCase() }),
        ...(dto.color && { color: dto.color.trim() }),
        ...(dto.vehicleType && { vehicleType: dto.vehicleType }),
        ...(dto.seatCapacity !== undefined && { seatCapacity: dto.seatCapacity }),
        ...(dto.manufactureYear !== undefined && { manufactureYear: dto.manufactureYear }),
        ...(dto.photoFrontUrl !== undefined && { photoFrontUrl: dto.photoFrontUrl }),
        ...(dto.photoBackUrl !== undefined && { photoBackUrl: dto.photoBackUrl }),
        ...(dto.registrationPaperUrl !== undefined && { registrationPaperUrl: dto.registrationPaperUrl }),
        ...(dto.insurancePaperUrl !== undefined && { insurancePaperUrl: dto.insurancePaperUrl }),
        ...(dto.insuranceExpiryDate !== undefined && {
          insuranceExpiryDate: dto.insuranceExpiryDate ? new Date(dto.insuranceExpiryDate) : null,
        }),
        ...(dto.isDefault !== undefined && { isDefault: dto.isDefault }),
      },
    });

    // ── SAU ĐÓ GỬI FORM THÌ VEHICLE ĐÓ CỦA DRIVER SẼ Ở TRẠNG THÁI "CHỜ DUYỆT" (PENDING) ──
    await this.prisma.verificationRecord.upsert({
      where: { vehicleId: vehicle.id },
      create: {
        vehicleId: vehicle.id,
        verificationType: 'VEHICLE',
        status: VerificationStatus.PENDING,
      },
      update: {
        status: VerificationStatus.PENDING,
        verifiedAt: null,
        rejectionReason: null,
      },
    });

    return this.prisma.vehicle.findUnique({
      where: { id: vehicle.id },
      include: { verification: true },
    });
  }

  async setDefault(id: number, driverId: number) {
    await this.findOne(id, driverId);

    await this.prisma.vehicle.updateMany({
      where: { driverId },
      data: { isDefault: false },
    });

    return this.prisma.vehicle.update({
      where: { id },
      data: { isDefault: true },
      include: { verification: true },
    });
  }

  async findAllByDriver(driverId: number) {
    return this.prisma.vehicle.findMany({
      where: { driverId, isActive: true },
      include: { verification: true },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
    });
  }

  async findOne(id: number, driverId: number) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id },
      include: { verification: true },
    });

    if (!vehicle) {
      throw new NotFoundException('Phương tiện không tồn tại');
    }

    if (vehicle.driverId !== driverId) {
      throw new ForbiddenException('Bạn không có quyền truy cập phương tiện này');
    }

    return vehicle;
  }

  async remove(id: number, driverId: number) {
    const vehicle = await this.findOne(id, driverId);

    return this.prisma.vehicle.update({
      where: { id: vehicle.id },
      data: { isActive: false, isDefault: false },
    });
  }
}
