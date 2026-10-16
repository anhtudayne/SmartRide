// ============================================================================
// SmartRide — Seed Script
// Tạo dữ liệu mẫu cho development/demo
// ============================================================================

import { PrismaClient, Role, VehicleType, TripStatus, BookingStatus, DocumentType, VerificationStatus, RequestAcceptanceStrategy } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Bắt đầu seed dữ liệu...\n');

  // Clean up existing data (in reverse dependency order)
  await prisma.chatMessage.deleteMany();
  await prisma.review.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.routeStop.deleteMany();
  await prisma.locationHistory.deleteMany();
  await prisma.routeDetail.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.rideRequest.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.verificationRecord.deleteMany();
  await prisma.driverDocument.deleteMany();
  await prisma.operatingRoute.deleteMany();
  await prisma.walletTransaction.deleteMany();
  await prisma.driverWallet.deleteMany();
  await prisma.driverStatistics.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.driver.deleteMany();
  await prisma.admin.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.userAccount.deleteMany();
  await prisma.user.deleteMany();

  console.log('🧹 Đã xoá dữ liệu cũ\n');

  const passwordHash = await bcrypt.hash('Password123!', 10);

  // ── ADMIN ──────────────────────────────────────────────────────────────
  const adminUser = await prisma.user.create({
    data: {
      fullname: 'Admin Hệ Thống',
      gender: 'MALE',
      account: {
        create: {
          phone: '0900000001',
          email: 'admin@smartride.vn',
          passwordHash,
          role: Role.ADMIN,
        },
      },
      admin: {
        create: {
          department: 'Operations',
        },
      },
    },
    include: { account: true, admin: true },
  });
  console.log(`✅ Admin: ${adminUser.fullname} (${adminUser.account?.phone})`);

  // ── PASSENGERS ─────────────────────────────────────────────────────────
  const passenger1 = await prisma.user.create({
    data: {
      fullname: 'Nguyễn Văn An',
      gender: 'MALE',
      dateOfBirth: new Date('1995-03-15'),
      account: {
        create: {
          phone: '0901111111',
          email: 'an.nguyen@email.com',
          passwordHash,
          role: Role.PASSENGER,
        },
      },
    },
    include: { account: true },
  });

  const passenger2 = await prisma.user.create({
    data: {
      fullname: 'Trần Thị Bích',
      gender: 'FEMALE',
      dateOfBirth: new Date('1998-07-22'),
      account: {
        create: {
          phone: '0902222222',
          email: 'bich.tran@email.com',
          passwordHash,
          role: Role.PASSENGER,
        },
      },
    },
    include: { account: true },
  });

  const passenger3 = await prisma.user.create({
    data: {
      fullname: 'Lê Hoàng Cường',
      gender: 'MALE',
      dateOfBirth: new Date('1992-11-08'),
      account: {
        create: {
          phone: '0903333333',
          email: 'cuong.le@email.com',
          passwordHash,
          role: Role.PASSENGER,
        },
      },
    },
    include: { account: true },
  });

  console.log(`✅ Passengers: ${passenger1.fullname}, ${passenger2.fullname}, ${passenger3.fullname}`);

  // ── DRIVERS (đã duyệt) ────────────────────────────────────────────────
  const driver1User = await prisma.user.create({
    data: {
      fullname: 'Phạm Minh Đức',
      gender: 'MALE',
      dateOfBirth: new Date('1988-05-20'),
      account: {
        create: {
          phone: '0904444444',
          email: 'duc.pham@email.com',
          passwordHash,
          role: Role.DRIVER,
        },
      },
    },
    include: { account: true },
  });

  const driver1 = await prisma.driver.create({
    data: {
      userId: driver1User.id,
      acceptanceStrategy: RequestAcceptanceStrategy.AUTO_ACCEPT,
      statistics: {
        create: {
          totalTrips: 150,
          totalEarnings: 45000000,
          totalPassengers: 520,
          totalDistanceKm: 25000,
          totalReviews: 98,
          completionRate: 0.96,
          cancellationCount: 6,
        },
      },
      wallet: {
        create: {
          balance: 2500000,
        },
      },
      documents: {
        create: {
          documentType: DocumentType.DRIVER_LICENSE,
          documentNumber: 'B2-123456789',
          imageFrontUrl: 'https://storage.smartride.vn/docs/duc-front.jpg',
          imageBackUrl: 'https://storage.smartride.vn/docs/duc-back.jpg',
          expiryDate: new Date('2030-12-31'),
        },
      },
      operatingRoutes: {
        create: [
          {
            routeName: 'TP.HCM — Đà Lạt',
            originCity: 'TP.HCM',
            originLat: 10.8231,
            originLng: 106.6297,
            destinationCity: 'Đà Lạt',
            destinationLat: 11.9465,
            destinationLng: 108.4419,
          },
          {
            routeName: 'TP.HCM — Vũng Tàu',
            originCity: 'TP.HCM',
            originLat: 10.8231,
            originLng: 106.6297,
            destinationCity: 'Vũng Tàu',
            destinationLat: 10.3460,
            destinationLng: 107.0843,
          },
        ],
      },
    },
    include: { documents: true },
  });

  // Approve driver 1 documents
  await prisma.verificationRecord.create({
    data: {
      verificationType: 'DOCUMENT',
      status: VerificationStatus.APPROVED,
      documentId: driver1.documents[0].id,
      adminId: adminUser.admin!.id,
      verifiedAt: new Date(),
    },
  });

  const driver2User = await prisma.user.create({
    data: {
      fullname: 'Võ Thị Hạnh',
      gender: 'FEMALE',
      dateOfBirth: new Date('1990-09-14'),
      account: {
        create: {
          phone: '0905555555',
          email: 'hanh.vo@email.com',
          passwordHash,
          role: Role.DRIVER,
        },
      },
    },
    include: { account: true },
  });

  const driver2 = await prisma.driver.create({
    data: {
      userId: driver2User.id,
      acceptanceStrategy: RequestAcceptanceStrategy.DRIVER_APPROVAL,
      statistics: {
        create: {
          totalTrips: 85,
          totalEarnings: 28000000,
          totalPassengers: 310,
          totalDistanceKm: 18000,
          totalReviews: 72,
          completionRate: 0.93,
          cancellationCount: 7,
        },
      },
      wallet: {
        create: {
          balance: 1800000,
        },
      },
      documents: {
        create: {
          documentType: DocumentType.DRIVER_LICENSE,
          documentNumber: 'B2-987654321',
          imageFrontUrl: 'https://storage.smartride.vn/docs/hanh-front.jpg',
          imageBackUrl: 'https://storage.smartride.vn/docs/hanh-back.jpg',
          expiryDate: new Date('2029-06-30'),
        },
      },
      operatingRoutes: {
        create: {
          routeName: 'TP.HCM — Đà Lạt',
          originCity: 'TP.HCM',
          originLat: 10.8231,
          originLng: 106.6297,
          destinationCity: 'Đà Lạt',
          destinationLat: 11.9465,
          destinationLng: 108.4419,
        },
      },
    },
    include: { documents: true },
  });

  // Approve driver 2
  await prisma.verificationRecord.create({
    data: {
      verificationType: 'DOCUMENT',
      status: VerificationStatus.APPROVED,
      documentId: driver2.documents[0].id,
      adminId: adminUser.admin!.id,
      verifiedAt: new Date(),
    },
  });

  console.log(`✅ Drivers (approved): ${driver1User.fullname}, ${driver2User.fullname}`);

  // ── VEHICLES ───────────────────────────────────────────────────────────
  const vehicle1 = await prisma.vehicle.create({
    data: {
      driverId: driver1.id,
      brand: 'Toyota',
      model: 'Innova',
      licensePlate: '59A-12345',
      color: 'Trắng',
      vehicleType: VehicleType.CAR_7_SEATS,
      seatCapacity: 7,
      manufactureYear: 2023,
      isDefault: true,
      photoFrontUrl: 'https://storage.smartride.vn/vehicles/innova-front.jpg',
    },
  });

  const vehicle2 = await prisma.vehicle.create({
    data: {
      driverId: driver2.id,
      brand: 'Ford',
      model: 'Transit',
      licensePlate: '51B-67890',
      color: 'Bạc',
      vehicleType: VehicleType.CAR_10_SEATS,
      seatCapacity: 10,
      manufactureYear: 2022,
      isDefault: true,
      photoFrontUrl: 'https://storage.smartride.vn/vehicles/transit-front.jpg',
    },
  });

  console.log(`✅ Vehicles: ${vehicle1.brand} ${vehicle1.model}, ${vehicle2.brand} ${vehicle2.model}`);

  // ── TRIPS (TP.HCM ↔ Đà Lạt, TP.HCM ↔ Vũng Tàu) ─────────────────────
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(6, 0, 0, 0);

  const dayAfter = new Date();
  dayAfter.setDate(dayAfter.getDate() + 2);
  dayAfter.setHours(7, 0, 0, 0);

  const trip1 = await prisma.trip.create({
    data: {
      driverId: driver1.id,
      vehicleId: vehicle1.id,
      originAddress: 'Bến xe Miền Đông, Quận Bình Thạnh, TP.HCM',
      originLat: 10.8148,
      originLng: 106.7114,
      destinationAddress: 'Bến xe Đà Lạt, TP. Đà Lạt, Lâm Đồng',
      destinationLat: 11.9465,
      destinationLng: 108.4419,
      departureTime: tomorrow,
      estimatedArrival: new Date(tomorrow.getTime() + 7 * 60 * 60 * 1000),
      availableSeats: 5,
      pricePerSeat: 250000,
      pickupRangeKm: 5,
      status: TripStatus.PUBLISHED,
      driverNote: 'Xe có WiFi, nước uống miễn phí. Đón tại bến xe hoặc dọc đường.',
    },
  });

  const trip2 = await prisma.trip.create({
    data: {
      driverId: driver1.id,
      vehicleId: vehicle1.id,
      originAddress: 'Bến xe Miền Đông, TP.HCM',
      originLat: 10.8148,
      originLng: 106.7114,
      destinationAddress: 'Bãi Sau, Vũng Tàu',
      destinationLat: 10.3460,
      destinationLng: 107.0843,
      departureTime: dayAfter,
      estimatedArrival: new Date(dayAfter.getTime() + 2.5 * 60 * 60 * 1000),
      availableSeats: 5,
      pricePerSeat: 150000,
      pickupRangeKm: 3,
      status: TripStatus.PUBLISHED,
      driverNote: 'Chạy đường cao tốc, 2.5 tiếng tới nơi.',
    },
  });

  const trip3 = await prisma.trip.create({
    data: {
      driverId: driver2.id,
      vehicleId: vehicle2.id,
      originAddress: 'Ngã tư Hàng Xanh, Bình Thạnh, TP.HCM',
      originLat: 10.8012,
      originLng: 106.7100,
      destinationAddress: 'Chợ Đà Lạt, TP. Đà Lạt',
      destinationLat: 11.9431,
      destinationLng: 108.4377,
      departureTime: tomorrow,
      estimatedArrival: new Date(tomorrow.getTime() + 8 * 60 * 60 * 1000),
      availableSeats: 8,
      pricePerSeat: 220000,
      pickupRangeKm: 10,
      status: TripStatus.OPEN_FOR_BOOKING,
      driverNote: 'Xe 10 chỗ rộng rãi, có điều hoà. Nhận đón trong bán kính 10km.',
    },
  });

  console.log(`✅ Trips: #${trip1.id} HCMC→ĐàLạt, #${trip2.id} HCMC→VũngTàu, #${trip3.id} HCMC→ĐàLạt`);

  // ── BOOKINGS (mẫu) ────────────────────────────────────────────────────
  const booking1 = await prisma.booking.create({
    data: {
      tripId: trip1.id,
      passengerId: passenger1.id,
      passengerCount: 2,
      pickupAddress: 'Bến xe Miền Đông',
      pickupLat: 10.8148,
      pickupLng: 106.7114,
      dropoffAddress: 'Bến xe Đà Lạt',
      dropoffLat: 11.9465,
      dropoffLng: 108.4419,
      totalPrice: 500000,
      status: BookingStatus.CONFIRMED,
      bookedAt: new Date(),
    },
  });

  const booking2 = await prisma.booking.create({
    data: {
      tripId: trip1.id,
      passengerId: passenger2.id,
      passengerCount: 1,
      pickupAddress: 'Ngã tư Bình Phước, Thủ Đức',
      pickupLat: 10.8765,
      pickupLng: 106.7234,
      dropoffAddress: 'Khu Hoà Bình, Đà Lạt',
      dropoffLat: 11.9412,
      dropoffLng: 108.4356,
      totalPrice: 250000,
      status: BookingStatus.CONFIRMED,
      bookedAt: new Date(),
    },
  });

  console.log(`✅ Bookings: #${booking1.id} (An, 2 ghế), #${booking2.id} (Bích, 1 ghế)`);

  // ── RIDE REQUESTS (chưa matching) ──────────────────────────────────────
  const rideRequest = await prisma.rideRequest.create({
    data: {
      passengerId: passenger3.id,
      requestType: 'SHARED',
      originAddress: 'Quận 7, TP.HCM',
      originLat: 10.7340,
      originLng: 106.7220,
      destinationAddress: 'Bảo Lộc, Lâm Đồng',
      destinationLat: 11.5475,
      destinationLng: 107.8061,
      preferredDate: tomorrow,
      passengerCount: 3,
      priceRangeMin: 150000,
      priceRangeMax: 300000,
      status: 'OPEN',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });

  console.log(`✅ Ride Request: #${rideRequest.id} (Cường, Q7→Bảo Lộc, 3 khách)`);

  // ── PAYMENTS ───────────────────────────────────────────────────────────
  await prisma.payment.create({
    data: {
      bookingId: booking1.id,
      amount: 500000,
      status: 'COMPLETED',
      paidAt: new Date(),
    },
  });

  await prisma.payment.create({
    data: {
      bookingId: booking2.id,
      amount: 250000,
      status: 'COMPLETED',
      paidAt: new Date(),
    },
  });

  console.log('✅ Payments created');

  // ── NOTIFICATIONS (mẫu) ───────────────────────────────────────────────
  await prisma.notification.createMany({
    data: [
      {
        userId: passenger1.id,
        notificationType: 'BOOKING_CONFIRMED',
        title: 'Đặt chỗ thành công!',
        body: `Bạn đã đặt 2 ghế trên chuyến TP.HCM → Đà Lạt ngày ${tomorrow.toLocaleDateString('vi-VN')}`,
        referenceId: booking1.id,
      },
      {
        userId: driver1User.id,
        notificationType: 'RIDE_REQUEST_MATCH',
        title: 'Khách mới đặt chỗ',
        body: `Nguyễn Văn An đã đặt 2 ghế trên chuyến #${trip1.id}`,
        referenceId: trip1.id,
      },
    ],
  });

  console.log('✅ Notifications created');

  console.log('\n🎉 Seed hoàn tất!\n');
  console.log('📋 Tài khoản demo:');
  console.log('  Admin:      0900000001');
  console.log('  Passenger1: 0901111111 (Nguyễn Văn An)');
  console.log('  Passenger2: 0902222222 (Trần Thị Bích)');
  console.log('  Passenger3: 0903333333 (Lê Hoàng Cường)');
  console.log('  Driver1:    0904444444 (Phạm Minh Đức - AUTO_ACCEPT)');
  console.log('  Driver2:    0905555555 (Võ Thị Hạnh - DRIVER_APPROVAL)');
  console.log('\n  Đăng nhập bằng OTP → log OTP ra console');
}

main()
  .catch((e) => {
    console.error('❌ Seed thất bại:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
