import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateVehicleDto } from './dto/create-vehicle.dto.js';

@Injectable()
export class VehiclesService {
  constructor(private prisma: PrismaService) {}

  async create(driverId: number, dto: CreateVehicleDto) {
    // Check duplicate license plate
    const existing = await this.prisma.vehicle.findUnique({
      where: { licensePlate: dto.licensePlate },
    });
    if (existing) {
      throw new BadRequestException('Biển số xe đã tồn tại trong hệ thống');
    }

    return this.prisma.vehicle.create({
      data: {
        driverId,
        brand: dto.brand,
        model: dto.model,
        licensePlate: dto.licensePlate,
        color: dto.color,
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
        isDefault: dto.isDefault || false,
      },
    });
  }

  async findAllByDriver(driverId: number) {
    return this.prisma.vehicle.findMany({
      where: { driverId, isActive: true },
      orderBy: { isDefault: 'desc' },
    });
  }

  async findOne(id: number, driverId: number) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id },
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
      data: { isActive: false },
    });
  }
}
