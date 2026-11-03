// ============================================================================
// SmartRide — Seed Script (GĐ1 Tối ưu ghép chuyến)
// Tạo dữ liệu mẫu cho development/demo: SystemConfig, 3 Drivers, 10 Passengers, 5 Trips
// ============================================================================

import {
  PrismaClient,
  Role,
  VehicleType,
  TripStatus,
  BookingStatus,
  DocumentType,
  VerificationStatus,
  RequestAcceptanceStrategy,
  OptimizationMode,
  ServiceMode,
  LuggagePolicy,
  StopType,
  StopPhase,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { SYSTEM_CONFIG_SEEDS } from '../src/core-algorithm/system-config/system-config.seed.js';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Bắt đầu seed dữ liệu SmartRide GĐ1...\n');

  // 1. Clean up existing data (theo thứ tự quan hệ khoá ngoại)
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
  await prisma.systemConfig.deleteMany();

  console.log('🧹 Đã xoá dữ liệu cũ\n');

  // 2. Seed SystemConfig (20+ tham số thuật toán)
  console.log('⚙️ Đang nạp cấu hình hệ thống (SystemConfig)...');
  for (const item of SYSTEM_CONFIG_SEEDS) {
    await prisma.systemConfig.upsert({
      where: { key: item.key },
      create: {
        key: item.key,
        value: item.value,
        type: item.type,
        label: item.label,
      },
      update: {
        value: item.value,
        type: item.type,
        label: item.label,
      },
    });
  }
  console.log(`✅ Đã nạp ${SYSTEM_CONFIG_SEEDS.length} tham số thuật toán tối ưu\n`);

  const passwordHash = await bcrypt.hash('password123', 10);

  // 3. ADMIN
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
          department: 'Operations & Dispatch',
        },
      },
    },
    include: { account: true, admin: true },
  });
  console.log(`✅ Admin: ${adminUser.fullname} (${adminUser.account?.phone})`);

  // 4. 10 HÀNH KHÁCH MẪU (khu vực Quảng Ngãi, Đà Nẵng, TP.HCM)
  const passengerData = [
    { fullname: 'Nguyễn Văn An', phone: '0901111111', email: 'an.nguyen@email.com', gender: 'MALE' as const },
    { fullname: 'Trần Thị Bích', phone: '0902222222', email: 'bich.tran@email.com', gender: 'FEMALE' as const },
    { fullname: 'Lê Hoàng Cường', phone: '0903333333', email: 'cuong.le@email.com', gender: 'MALE' as const },
    { fullname: 'Đặng Thuỳ Trang', phone: '0901234567', email: 'trang.dang@email.com', gender: 'FEMALE' as const },
    { fullname: 'Phạm Văn Hùng (Sơn Tịnh)', phone: '0907111222', email: 'hung.pham@email.com', gender: 'MALE' as const },
    { fullname: 'Nguyễn Thị Mai (Tư Nghĩa)', phone: '0907222333', email: 'mai.nguyen@email.com', gender: 'FEMALE' as const },
    { fullname: 'Hoàng Đức Anh (Bình Sơn)', phone: '0907333444', email: 'anh.hoang@email.com', gender: 'MALE' as const },
    { fullname: 'Lê Thị Thuý (Nghĩa Hành)', phone: '0907444555', email: 'thuy.le@email.com', gender: 'FEMALE' as const },
    { fullname: 'Phan Thanh Bình (Ngũ Hành Sơn)', phone: '0907555666', email: 'binh.phan@email.com', gender: 'MALE' as const },
    { fullname: 'Võ Minh Trí (Cẩm Lệ)', phone: '0907666777', email: 'tri.vo@email.com', gender: 'MALE' as const },
  ];

  const passengers = [];
  for (const p of passengerData) {
    const user = await prisma.user.create({
      data: {
        fullname: p.fullname,
        gender: p.gender,
        account: {
          create: {
            phone: p.phone,
            email: p.email,
            passwordHash,
            role: Role.PASSENGER,
          },
        },
      },
      include: { account: true },
    });
    passengers.push(user);
  }
  console.log(`✅ Đã tạo ${passengers.length} hành khách mẫu`);

  // 5. 3 TÀI XẾ + 3 XE ĐÃ XÁC MINH
  const driver1User = await prisma.user.create({
    data: {
      fullname: 'Phạm Minh Đức',
      gender: 'MALE',
      account: {
        create: {
          phone: '0904444444',
          email: 'duc.pham@email.com',
          passwordHash,
          role: Role.DRIVER,
        },
      },
    },
  });

  const driver1 = await prisma.driver.create({
    data: {
      userId: driver1User.id,
      acceptanceStrategy: RequestAcceptanceStrategy.AUTO_ACCEPT,
      statistics: {
        create: {
          totalTrips: 120,
          totalEarnings: 45000000,
          totalPassengers: 480,
          totalDistanceKm: 25000,
          totalReviews: 98,
          completionRate: 0.98,
          cancellationCount: 2,
        },
      },
      wallet: { create: { balance: 3500000 } },
      documents: {
        create: {
          documentType: DocumentType.DRIVER_LICENSE,
          documentNumber: 'B2-123456789',
          imageFrontUrl: 'https://storage.smartride.vn/docs/duc-front.jpg',
          imageBackUrl: 'https://storage.smartride.vn/docs/duc-back.jpg',
          expiryDate: new Date('2028-12-31'),
        },
      },
      operatingRoutes: {
        create: {
          routeName: 'Quảng Ngãi ↔ Đà Nẵng',
          originCity: 'Quảng Ngãi',
          originLat: 15.1205,
          originLng: 108.7924,
          destinationCity: 'Đà Nẵng',
          destinationLat: 16.0544,
          destinationLng: 108.2022,
        },
      },
    },
    include: { documents: true },
  });

  await prisma.verificationRecord.create({
    data: {
      verificationType: 'DOCUMENT',
      status: VerificationStatus.APPROVED,
      documentId: driver1.documents[0].id,
      adminId: adminUser.admin!.id,
      verifiedAt: new Date(),
    },
  });

  const vehicle1 = await prisma.vehicle.create({
    data: {
      driverId: driver1.id,
      brand: 'Toyota',
      model: 'Innova Cross',
      licensePlate: '76A-123.45',
      color: 'Trắng Ngọc Trai',
      vehicleType: VehicleType.CAR_7_SEATS,
      seatCapacity: 7,
      manufactureYear: 2024,
      isDefault: true,
      photoFrontUrl: 'https://storage.smartride.vn/vehicles/innova-front.jpg',
    },
  });

  const driver2User = await prisma.user.create({
    data: {
      fullname: 'Võ Thị Hạnh',
      gender: 'FEMALE',
      account: {
        create: {
          phone: '0905555555',
          email: 'hanh.vo@email.com',
          passwordHash,
          role: Role.DRIVER,
        },
      },
    },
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
          completionRate: 0.95,
          cancellationCount: 4,
        },
      },
      wallet: { create: { balance: 2200000 } },
      documents: {
        create: {
          documentType: DocumentType.DRIVER_LICENSE,
          documentNumber: 'D-987654321',
          imageFrontUrl: 'https://storage.smartride.vn/docs/hanh-front.jpg',
          imageBackUrl: 'https://storage.smartride.vn/docs/hanh-back.jpg',
          expiryDate: new Date('2029-06-30'),
        },
      },
      operatingRoutes: {
        create: {
          routeName: 'TP.HCM ↔ Đà Lạt',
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

  await prisma.verificationRecord.create({
    data: {
      verificationType: 'DOCUMENT',
      status: VerificationStatus.APPROVED,
      documentId: driver2.documents[0].id,
      adminId: adminUser.admin!.id,
      verifiedAt: new Date(),
    },
  });

  const vehicle2 = await prisma.vehicle.create({
    data: {
      driverId: driver2.id,
      brand: 'Ford',
      model: 'Transit Limousine',
      licensePlate: '51B-678.90',
      color: 'Bạc Titan',
      vehicleType: VehicleType.CAR_10_SEATS,
      seatCapacity: 10,
      manufactureYear: 2023,
      isDefault: true,
      photoFrontUrl: 'https://storage.smartride.vn/vehicles/transit-front.jpg',
    },
  });

  const driver3User = await prisma.user.create({
    data: {
      fullname: 'Đặng Quốc Tuấn',
      gender: 'MALE',
      account: {
        create: {
          phone: '0906666666',
          email: 'tuan.dang@email.com',
          passwordHash,
          role: Role.DRIVER,
        },
      },
    },
  });

  const driver3 = await prisma.driver.create({
    data: {
      userId: driver3User.id,
      acceptanceStrategy: RequestAcceptanceStrategy.AUTO_ACCEPT,
      statistics: {
        create: {
          totalTrips: 60,
          totalEarnings: 19000000,
          totalPassengers: 180,
          totalDistanceKm: 9500,
          totalReviews: 54,
          completionRate: 0.97,
          cancellationCount: 1,
        },
      },
      wallet: { create: { balance: 1500000 } },
      documents: {
        create: {
          documentType: DocumentType.DRIVER_LICENSE,
          documentNumber: 'B2-555666777',
          imageFrontUrl: 'https://storage.smartride.vn/docs/tuan-front.jpg',
          imageBackUrl: 'https://storage.smartride.vn/docs/tuan-back.jpg',
          expiryDate: new Date('2030-01-15'),
        },
      },
      operatingRoutes: {
        create: {
          routeName: 'TP.HCM ↔ Vũng Tàu',
          originCity: 'TP.HCM',
          originLat: 10.8012,
          originLng: 106.7100,
          destinationCity: 'Vũng Tàu',
          destinationLat: 10.3460,
          destinationLng: 107.0843,
        },
      },
    },
    include: { documents: true },
  });

  await prisma.verificationRecord.create({
    data: {
      verificationType: 'DOCUMENT',
      status: VerificationStatus.APPROVED,
      documentId: driver3.documents[0].id,
      adminId: adminUser.admin!.id,
      verifiedAt: new Date(),
    },
  });

  const vehicle3 = await prisma.vehicle.create({
    data: {
      driverId: driver3.id,
      brand: 'Toyota',
      model: 'Vios G',
      licensePlate: '59A-999.88',
      color: 'Đỏ Ruby',
      vehicleType: VehicleType.CAR_4_SEATS,
      seatCapacity: 4,
      manufactureYear: 2023,
      isDefault: true,
      photoFrontUrl: 'https://storage.smartride.vn/vehicles/vios-front.jpg',
    },
  });

  console.log(`✅ 3 Tài xế & 3 Xe đã được xác minh thành công!`);

  // 6. 5 CHUYẾN MẪU VỚI THAM SỐ GĐ1 VÀ TOẠ ĐỘ THẬT
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(7, 30, 0, 0);

  const dayAfter = new Date();
  dayAfter.setDate(dayAfter.getDate() + 2);
  dayAfter.setHours(8, 0, 0, 0);

  // ── Trip 1: Quảng Ngãi → Đà Nẵng (Tài xế Đức)
  const trip1 = await prisma.trip.create({
    data: {
      driverId: driver1.id,
      vehicleId: vehicle1.id,
      originAddress: 'Bến xe Quảng Ngãi, 26 Bà Triệu, TP. Quảng Ngãi',
      originLat: 15.1205,
      originLng: 108.7924,
      destinationAddress: 'Bến xe Trung tâm Đà Nẵng, Tôn Đức Thắng, Liên Chiểu',
      destinationLat: 16.0544,
      destinationLng: 108.1722,
      departureTime: tomorrow,
      estimatedArrival: new Date(tomorrow.getTime() + 2.5 * 3600 * 1000),
      seatsOffered: 6,
      availableSeats: 4,
      pricePerSeat: 160000,
      pickupRangeKm: 8,
      pickupTimeLimitMin: 15,
      dropoffTimeLimitMin: 15,
      optimizationMode: OptimizationMode.BALANCED,
      bookingCutoffMin: 60,
      freezeBeforeMin: 60,
      exitPointLat: 15.1850,
      exitPointLng: 108.8200,
      entryPointLat: 15.9800,
      entryPointLng: 108.1900,
      allowRoutePickups: true,
      luggagePolicy: LuggagePolicy.ANY,
      status: TripStatus.OPEN_FOR_BOOKING,
      driverNote: 'Đi cao tốc Đà Nẵng - Quảng Ngãi, đón tận nơi TP. Quảng Ngãi, Sơn Tịnh, Tư Nghĩa.',
      routeDetail: {
        create: {
          encodedPolyline: 'u~`gAk{jiSh...encodedPolyline_QN_DN...',
          totalDistanceKm: 135.5,
          totalDurationMin: 145,
          totalDetourMin: 18,
        },
      },
    },
  });

  // Gốc 2 RouteStop cho Trip 1
  await prisma.routeStop.createMany({
    data: [
      {
        tripId: trip1.id,
        stopType: StopType.ORIGIN,
        stopOrder: 1,
        latitude: 15.1205,
        longitude: 108.7924,
        address: 'Bến xe Quảng Ngãi',
        phase: StopPhase.PICKUP_ZONE,
        plannedDeparture: tomorrow,
      },
      {
        tripId: trip1.id,
        stopType: StopType.DESTINATION,
        stopOrder: 2,
        latitude: 16.0544,
        longitude: 108.1722,
        address: 'Bến xe Trung tâm Đà Nẵng',
        phase: StopPhase.DROPOFF_ZONE,
        plannedArrival: new Date(tomorrow.getTime() + 2.5 * 3600 * 1000),
      },
    ],
  });

  // ── Trip 2: Đà Nẵng → Quảng Ngãi (Tài xế Đức - chuyến về buổi chiều)
  const trip2Depart = new Date(tomorrow);
  trip2Depart.setHours(15, 0, 0, 0);

  const trip2 = await prisma.trip.create({
    data: {
      driverId: driver1.id,
      vehicleId: vehicle1.id,
      originAddress: 'Sân bay Quốc tế Đà Nẵng, Hải Châu',
      originLat: 16.0538,
      originLng: 108.1994,
      destinationAddress: 'Quảng trường TP. Quảng Ngãi, Phạm Văn Đồng',
      destinationLat: 15.1189,
      destinationLng: 108.7989,
      departureTime: trip2Depart,
      estimatedArrival: new Date(trip2Depart.getTime() + 2.5 * 3600 * 1000),
      seatsOffered: 6,
      availableSeats: 6,
      pricePerSeat: 160000,
      pickupRangeKm: 7,
      pickupTimeLimitMin: 15,
      dropoffTimeLimitMin: 15,
      optimizationMode: OptimizationMode.BALANCED,
      bookingCutoffMin: 60,
      freezeBeforeMin: 60,
      exitPointLat: 15.9800,
      exitPointLng: 108.1900,
      entryPointLat: 15.1850,
      entryPointLng: 108.8200,
      allowRoutePickups: true,
      luggagePolicy: LuggagePolicy.ANY,
      status: TripStatus.OPEN_FOR_BOOKING,
      driverNote: 'Đón tại sân bay Đà Nẵng hoặc quận Hải Châu, trả tận nơi TP. Quảng Ngãi.',
      routeDetail: {
        create: {
          encodedPolyline: 'w~`gAm~iiSh...encodedPolyline_DN_QN...',
          totalDistanceKm: 136.0,
          totalDurationMin: 140,
        },
      },
    },
  });

  // ── Trip 3: TP.HCM → Đà Lạt (Tài xế Hạnh)
  const trip3 = await prisma.trip.create({
    data: {
      driverId: driver2.id,
      vehicleId: vehicle2.id,
      originAddress: 'Bến xe Miền Đông mới, TP. Thủ Đức, TP.HCM',
      originLat: 10.8765,
      originLng: 106.8234,
      destinationAddress: 'Chợ Đà Lạt, Nguyễn Thị Minh Khai, TP. Đà Lạt',
      destinationLat: 11.9431,
      destinationLng: 108.4377,
      departureTime: dayAfter,
      estimatedArrival: new Date(dayAfter.getTime() + 6.5 * 3600 * 1000),
      seatsOffered: 9,
      availableSeats: 8,
      pricePerSeat: 280000,
      pickupRangeKm: 12,
      pickupTimeLimitMin: 20,
      dropoffTimeLimitMin: 15,
      optimizationMode: OptimizationMode.PASSENGER_FIRST,
      bookingCutoffMin: 90,
      freezeBeforeMin: 60,
      exitPointLat: 10.9500,
      exitPointLng: 107.0100,
      entryPointLat: 11.8900,
      entryPointLng: 108.4100,
      allowRoutePickups: true,
      luggagePolicy: LuggagePolicy.ANY,
      status: TripStatus.OPEN_FOR_BOOKING,
      driverNote: 'Xe Limousine ghế ngả massage, có cổng sạc, nước suối.',
      routeDetail: {
        create: {
          encodedPolyline: '_{zgAevsiS...encodedPolyline_HCM_DL...',
          totalDistanceKm: 305.0,
          totalDurationMin: 390,
        },
      },
    },
  });

  // ── Trip 4: Đà Lạt → TP.HCM (Tài xế Hạnh)
  const trip4Depart = new Date(dayAfter);
  trip4Depart.setDate(trip4Depart.getDate() + 1);
  trip4Depart.setHours(13, 0, 0, 0);

  const trip4 = await prisma.trip.create({
    data: {
      driverId: driver2.id,
      vehicleId: vehicle2.id,
      originAddress: 'Quảng trường Lâm Viên, TP. Đà Lạt',
      originLat: 11.9388,
      originLng: 108.4445,
      destinationAddress: 'Sân bay Tân Sơn Nhất, Tân Bình, TP.HCM',
      destinationLat: 10.8185,
      destinationLng: 106.6588,
      departureTime: trip4Depart,
      estimatedArrival: new Date(trip4Depart.getTime() + 6.5 * 3600 * 1000),
      seatsOffered: 9,
      availableSeats: 9,
      pricePerSeat: 280000,
      pickupRangeKm: 10,
      pickupTimeLimitMin: 15,
      dropoffTimeLimitMin: 20,
      optimizationMode: OptimizationMode.BALANCED,
      bookingCutoffMin: 90,
      freezeBeforeMin: 60,
      allowRoutePickups: true,
      luggagePolicy: LuggagePolicy.ANY,
      status: TripStatus.OPEN_FOR_BOOKING,
      driverNote: 'Đón trung tâm Đà Lạt, trả sân bay Tân Sơn Nhất.',
      routeDetail: {
        create: {
          encodedPolyline: 'u{zgA_vsiS...encodedPolyline_DL_HCM...',
          totalDistanceKm: 310.0,
          totalDurationMin: 395,
        },
      },
    },
  });

  // ── Trip 5: TP.HCM → Vũng Tàu (Tài xế Tuấn)
  const trip5 = await prisma.trip.create({
    data: {
      driverId: driver3.id,
      vehicleId: vehicle3.id,
      originAddress: 'Ngã tư Hàng Xanh, Bình Thạnh, TP.HCM',
      originLat: 10.8012,
      originLng: 106.7100,
      destinationAddress: 'Bãi Sau, TP. Vũng Tàu',
      destinationLat: 10.3460,
      destinationLng: 107.0843,
      departureTime: tomorrow,
      estimatedArrival: new Date(tomorrow.getTime() + 2 * 3600 * 1000),
      seatsOffered: 3,
      availableSeats: 3,
      pricePerSeat: 150000,
      pickupRangeKm: 5,
      pickupTimeLimitMin: 10,
      dropoffTimeLimitMin: 10,
      optimizationMode: OptimizationMode.FAST,
      bookingCutoffMin: 30,
      freezeBeforeMin: 60,
      exitPointLat: 10.8200,
      exitPointLng: 106.7900,
      entryPointLat: 10.4200,
      entryPointLng: 107.1200,
      allowRoutePickups: true,
      luggagePolicy: LuggagePolicy.SMALL_ONLY,
      status: TripStatus.OPEN_FOR_BOOKING,
      driverNote: 'Xe 4 chỗ đời mới, chạy cao tốc Long Thành - Dầu Giây ra QL51.',
      routeDetail: {
        create: {
          encodedPolyline: '_{zgAevsiS...encodedPolyline_HCM_VT...',
          totalDistanceKm: 98.0,
          totalDurationMin: 120,
        },
      },
    },
  });

  console.log(`✅ 5 Chuyến mẫu đã được tạo:`);
  console.log(`   #${trip1.id} Quảng Ngãi → Đà Nẵng (7 chỗ)`);
  console.log(`   #${trip2.id} Đà Nẵng → Quảng Ngãi (7 chỗ)`);
  console.log(`   #${trip3.id} TP.HCM → Đà Lạt (Limousine)`);
  console.log(`   #${trip4.id} Đà Lạt → TP.HCM (Limousine)`);
  console.log(`   #${trip5.id} TP.HCM → Vũng Tàu (4 chỗ)`);

  // 7. BOOKINGS MẪU CHO TRIP 1 (Hành khách Sơn Tịnh & Tư Nghĩa)
  const booking1 = await prisma.booking.create({
    data: {
      tripId: trip1.id,
      passengerId: passengers[4].id, // Phạm Văn Hùng
      passengerCount: 1,
      pickupAddress: 'Thị trấn Sơn Tịnh, Quảng Ngãi',
      pickupLat: 15.1500,
      pickupLng: 108.7900,
      dropoffAddress: 'Cầu Rồng, Hải Châu, Đà Nẵng',
      dropoffLat: 16.0612,
      dropoffLng: 108.2215,
      pricePerSeat: 160000,
      totalPrice: 160000,
      pickupMode: ServiceMode.DOOR_TO_DOOR,
      dropoffMode: ServiceMode.DOOR_TO_DOOR,
      estimatedPickupTime: new Date(tomorrow.getTime() + 15 * 60 * 1000),
      estimatedDropoffTime: new Date(tomorrow.getTime() + 130 * 60 * 1000),
      pickupWindowStart: new Date(tomorrow.getTime() + 5 * 60 * 1000),
      pickupWindowEnd: new Date(tomorrow.getTime() + 30 * 60 * 1000),
      status: BookingStatus.CONFIRMED,
      bookedAt: new Date(),
    },
  });

  const booking2 = await prisma.booking.create({
    data: {
      tripId: trip1.id,
      passengerId: passengers[5].id, // Nguyễn Thị Mai
      passengerCount: 1,
      pickupAddress: 'La Hà, Tư Nghĩa, Quảng Ngãi',
      pickupLat: 15.0800,
      pickupLng: 108.7800,
      dropoffAddress: 'Đại học Bách Khoa Đà Nẵng, Liên Chiểu',
      dropoffLat: 16.0740,
      dropoffLng: 108.1500,
      pricePerSeat: 160000,
      totalPrice: 160000,
      pickupMode: ServiceMode.DOOR_TO_DOOR,
      dropoffMode: ServiceMode.DOOR_TO_DOOR,
      estimatedPickupTime: new Date(tomorrow.getTime() + 25 * 60 * 1000),
      estimatedDropoffTime: new Date(tomorrow.getTime() + 140 * 60 * 1000),
      pickupWindowStart: new Date(tomorrow.getTime() + 15 * 60 * 1000),
      pickupWindowEnd: new Date(tomorrow.getTime() + 40 * 60 * 1000),
      status: BookingStatus.CONFIRMED,
      bookedAt: new Date(),
    },
  });

  console.log(`✅ 2 Bookings mẫu cho chuyến #${trip1.id}: #${booking1.id} (Sơn Tịnh), #${booking2.id} (Tư Nghĩa)`);

  // 8. TẠO CÁC ĐIỂM DỪNG (RouteStop) CHO TRIP 1
  await prisma.routeStop.createMany({
    data: [
      {
        tripId: trip1.id,
        bookingId: booking1.id,
        stopType: StopType.PICKUP,
        stopOrder: 2,
        latitude: 15.1500,
        longitude: 108.7900,
        address: 'Thị trấn Sơn Tịnh, Quảng Ngãi',
        phase: StopPhase.PICKUP_ZONE,
        passengerCount: 1,
        plannedArrival: new Date(tomorrow.getTime() + 15 * 60 * 1000),
        plannedDeparture: new Date(tomorrow.getTime() + 18 * 60 * 1000),
      },
      {
        tripId: trip1.id,
        bookingId: booking2.id,
        stopType: StopType.PICKUP,
        stopOrder: 3,
        latitude: 15.0800,
        longitude: 108.7800,
        address: 'La Hà, Tư Nghĩa, Quảng Ngãi',
        phase: StopPhase.PICKUP_ZONE,
        passengerCount: 1,
        plannedArrival: new Date(tomorrow.getTime() + 25 * 60 * 1000),
        plannedDeparture: new Date(tomorrow.getTime() + 28 * 60 * 1000),
      },
      {
        tripId: trip1.id,
        bookingId: booking1.id,
        stopType: StopType.DROPOFF,
        stopOrder: 4,
        latitude: 16.0612,
        longitude: 108.2215,
        address: 'Cầu Rồng, Hải Châu, Đà Nẵng',
        phase: StopPhase.DROPOFF_ZONE,
        passengerCount: 1,
        plannedArrival: new Date(tomorrow.getTime() + 130 * 60 * 1000),
      },
      {
        tripId: trip1.id,
        bookingId: booking2.id,
        stopType: StopType.DROPOFF,
        stopOrder: 5,
        latitude: 16.0740,
        longitude: 108.1500,
        address: 'Đại học Bách Khoa Đà Nẵng',
        phase: StopPhase.DROPOFF_ZONE,
        passengerCount: 1,
        plannedArrival: new Date(tomorrow.getTime() + 140 * 60 * 1000),
      },
    ],
  });

  console.log('✅ Đã tạo các RouteStops tối ưu cho chuyến #1');

  // 9. Cập nhật dữ liệu không gian PostGIS (nếu DB hỗ trợ extension PostGIS)
  try {
    console.log('🗺️ Cập nhật PostGIS geography cho các tuyến đường...');
    // Tạo LineString đơn giản từ Origin đến Destination cho 5 chuyến
    await prisma.$executeRawUnsafe(`
      UPDATE trips
      SET route_line = ST_SetSRID(ST_MakeLine(
        ST_MakePoint(origin_lng, origin_lat),
        ST_MakePoint(destination_lng, destination_lat)
      ), 4326)::geography
      WHERE route_line IS NULL;
    `);

    // Tạo Polygon vùng đón và vùng trả xấp xỉ (~10km buffer)
    await prisma.$executeRawUnsafe(`
      UPDATE trips
      SET 
        pickup_zone = ST_Buffer(ST_SetSRID(ST_MakePoint(origin_lng, origin_lat), 4326)::geography, 10000)::geography,
        dropoff_zone = ST_Buffer(ST_SetSRID(ST_MakePoint(destination_lng, destination_lat), 4326)::geography, 10000)::geography
      WHERE pickup_zone IS NULL OR dropoff_zone IS NULL;
    `);
    console.log('✅ Đã cập nhật xong dữ liệu PostGIS geography!');
  } catch (err: any) {
    console.log(`ℹ️ Bỏ qua PostGIS geography (chưa kết nối DB có PostGIS): ${err.message}`);
  }

  console.log('\n🎉 SEED DỮ LIỆU GĐ1 HOÀN TẤT THÀNH CÔNG!\n');
  console.log('📋 Danh sách tài khoản demo:');
  console.log('  Admin:       0900000001 (Admin Hệ Thống)');
  console.log('  Tài xế 1:    0904444444 (Phạm Minh Đức - Innova 7 chỗ - Tuyến Quảng Ngãi ↔ Đà Nẵng)');
  console.log('  Tài xế 2:    0905555555 (Võ Thị Hạnh - Transit 10 chỗ - Tuyến TP.HCM ↔ Đà Lạt)');
  console.log('  Tài xế 3:    0906666666 (Đặng Quốc Tuấn - Vios 4 chỗ - Tuyến TP.HCM ↔ Vũng Tàu)');
  console.log('  Khách 1:     0901111111 (Nguyễn Văn An)');
  console.log('  Khách 2:     0902222222 (Trần Thị Bích)');
  console.log('  Khách 5:     0907111222 (Phạm Văn Hùng - Sơn Tịnh)');
  console.log('  Khách 6:     0907222333 (Nguyễn Thị Mai - Tư Nghĩa)');
}

main()
  .catch((e) => {
    console.error('❌ Seed thất bại:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
