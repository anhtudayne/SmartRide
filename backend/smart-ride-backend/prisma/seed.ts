// ============================================================================
// SmartRide — Seed Script (GĐ1 Tối ưu ghép chuyến — Dữ liệu chuẩn PostgreSQL + PostGIS)
// Tạo dữ liệu thật đồng bộ cho Development/Demo:
// - SystemConfig (20+ tham số thuật toán)
// - 3 Drivers + 3 Vehicles khớp 100% + Ví & Lịch sử giao dịch thật
// - 10 Passengers
// - 6 Trips (với Encoded Polyline chuẩn Google/VietMap & PostGIS Geography)
// - Bookings, RouteStops & Notifications thật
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
  TransactionType,
  NotificationType,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { SYSTEM_CONFIG_SEEDS } from '../src/core-algorithm/system-config/system-config.seed.js';

const prisma = new PrismaClient();

/**
 * Mã hoá danh sách toạ độ {lat, lng} thành chuỗi Google Encoded Polyline (precision 5)
 * Tương thích 100% với RouteCalculatorService.decodePolyline() và VietMap SDK
 */
function encodePolyline(points: Array<{ lat: number; lng: number }>): string {
  let prevLat = 0;
  let prevLng = 0;
  let result = '';

  const encodeSignedNumber = (num: number): string => {
    let sgnNum = num << 1;
    if (num < 0) {
      sgnNum = ~sgnNum;
    }
    let encoded = '';
    while (sgnNum >= 0x20) {
      encoded += String.fromCharCode((0x20 | (sgnNum & 0x1f)) + 63);
      sgnNum >>= 5;
    }
    encoded += String.fromCharCode(sgnNum + 63);
    return encoded;
  };

  for (const pt of points) {
    const latE5 = Math.round(pt.lat * 1e5);
    const lngE5 = Math.round(pt.lng * 1e5);
    result += encodeSignedNumber(latE5 - prevLat);
    result += encodeSignedNumber(lngE5 - prevLng);
    prevLat = latE5;
    prevLng = lngE5;
  }

  return result;
}

function toLineStringGeoJson(points: Array<{ lat: number; lng: number }>): string {
  return JSON.stringify({
    type: 'LineString',
    coordinates: points.map((p) => [p.lng, p.lat]),
  });
}

// Quỹ đạo thực tế dọc theo cao tốc / quốc lộ cho các tuyến mẫu
const TRAJECTORY_QN_DN = [
  { lat: 15.1205, lng: 108.7924 }, // TP. Quảng Ngãi
  { lat: 15.1500, lng: 108.7900 }, // Sơn Tịnh
  { lat: 15.1850, lng: 108.8200 }, // Nút giao cao tốc Bắc Quảng Ngãi
  { lat: 15.3200, lng: 108.6900 }, // Bình Sơn / Chu Lai
  { lat: 15.5650, lng: 108.4850 }, // Tam Kỳ (Quảng Nam)
  { lat: 15.7700, lng: 108.3500 }, // Thăng Bình
  { lat: 15.8800, lng: 108.2500 }, // Điện Bàn
  { lat: 15.9800, lng: 108.1900 }, // Nút giao Túy Loan / Cẩm Lệ
  { lat: 16.0544, lng: 108.1722 }, // Bến xe Trung tâm Đà Nẵng
];

const TRAJECTORY_DN_QN = [...TRAJECTORY_QN_DN].reverse();

const TRAJECTORY_HCM_DL = [
  { lat: 10.8765, lng: 106.8234 }, // Bến xe Miền Đông mới (TP. Thủ Đức)
  { lat: 10.9500, lng: 107.0100 }, // Cao tốc Long Thành - Dầu Giây
  { lat: 11.1200, lng: 107.2800 }, // Định Quán
  { lat: 11.2700, lng: 107.4300 }, // Tân Phú
  { lat: 11.4500, lng: 107.6200 }, // Đạ Huoai / Đèo Bảo Lộc
  { lat: 11.5480, lng: 107.8070 }, // TP. Bảo Lộc
  { lat: 11.6600, lng: 108.0700 }, // Di Linh
  { lat: 11.7400, lng: 108.2900 }, // Đức Trọng (Liên Khương)
  { lat: 11.8900, lng: 108.4100 }, // Đèo Prenn
  { lat: 11.9431, lng: 108.4377 }, // Chợ Đà Lạt
];

const TRAJECTORY_DL_HCM = [...TRAJECTORY_HCM_DL].reverse();

const TRAJECTORY_HCM_VT = [
  { lat: 10.8012, lng: 106.7100 }, // Ngã tư Hàng Xanh, Bình Thạnh
  { lat: 10.7880, lng: 106.7500 }, // Nút giao An Phú (Mai Chí Thọ)
  { lat: 10.7600, lng: 106.9500 }, // Long Thành
  { lat: 10.6500, lng: 107.0200 }, // Phú Mỹ (QL51)
  { lat: 10.5000, lng: 107.1600 }, // TP. Bà Rịa
  { lat: 10.4200, lng: 107.1200 }, // Cửa Lấp
  { lat: 10.3460, lng: 107.0843 }, // Bãi Sau, TP. Vũng Tàu
];

async function main() {
  console.log('🌱 Bắt đầu seed dữ liệu SmartRide GĐ1 (PostgreSQL + PostGIS)...\n');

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

  // Reset toàn bộ sequence auto-increment của PostgreSQL về 1 để ID luôn cố định (driver1 = 1, vehicle1 = 1...)
  await prisma.$executeRawUnsafe(`
    DO $$ DECLARE
      r RECORD;
    BEGIN
      FOR r IN (SELECT sequencename FROM pg_sequences WHERE schemaname = 'public') LOOP
        EXECUTE 'ALTER SEQUENCE public.' || quote_ident(r.sequencename) || ' RESTART WITH 1';
      END LOOP;
    END $$;
  `);

  console.log('🧹 Đã xoá dữ liệu cũ và reset sequence ID về 1\n');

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

  // 5. 3 TÀI XẾ + 3 XE ĐÃ XÁC MINH + LỊCH SỬ VÍ THẬT
  // ── Driver 1: Phạm Minh Đức (0904444444) -> Toyota Innova Cross (76A-123.45, 7 chỗ)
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
      wallet: {
        create: {
          balance: 3500000,
          transactions: {
            create: [
              {
                type: TransactionType.TOP_UP,
                amount: 640000,
                balanceAfter: 5564000,
                description: 'Thu nhập chuyến Quảng Ngãi → Đà Nẵng (4 hành khách)',
                transactionRef: 'EARN-001',
              },
              {
                type: TransactionType.PLATFORM_FEE,
                amount: -64000,
                balanceAfter: 5500000,
                description: 'Phí nền tảng SmartRide (10%)',
                transactionRef: 'FEE-001',
              },
              {
                type: TransactionType.TOP_UP,
                amount: 480000,
                balanceAfter: 5980000,
                description: 'Thu nhập chuyến Đà Nẵng → Quảng Ngãi (3 hành khách)',
                transactionRef: 'EARN-002',
              },
              {
                type: TransactionType.PLATFORM_FEE,
                amount: -2000000,
                balanceAfter: 3500000,
                description: 'Rút tiền về Vietcombank ****6789 (PHAM MINH DUC)',
                transactionRef: 'WD-001',
              },
            ],
          },
        },
      },
      documents: {
        create: [
          {
            documentType: DocumentType.DRIVER_LICENSE,
            documentNumber: '790182948210',
            imageFrontUrl: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1557804506-669a67965ba0?w=800&auto=format&fit=crop&q=80',
            expiryDate: new Date('2028-12-31'),
          },
          {
            documentType: DocumentType.VEHICLE_REGISTRATION,
            documentNumber: 'DK-76A-123.45',
            imageFrontUrl: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=800&auto=format&fit=crop&q=80',
            expiryDate: null,
          },
          {
            documentType: DocumentType.VEHICLE_INSURANCE,
            documentNumber: 'PVI-99281726',
            imageFrontUrl: 'https://images.unsplash.com/photo-1450133064473-71024230f91b?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=800&auto=format&fit=crop&q=80',
            expiryDate: new Date('2027-09-30'),
          },
          {
            documentType: DocumentType.VEHICLE_INSPECTION,
            documentNumber: 'KD-8839201',
            imageFrontUrl: 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1486006920555-c77dce18193b?w=800&auto=format&fit=crop&q=80',
            expiryDate: new Date('2026-06-30'),
          },
        ],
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

  for (const doc of driver1.documents) {
    await prisma.verificationRecord.create({
      data: {
        verificationType: 'DOCUMENT',
        status: VerificationStatus.APPROVED,
        documentId: doc.id,
        adminId: adminUser.admin!.id,
        verifiedAt: new Date(),
      },
    });
  }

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

  await prisma.verificationRecord.create({
    data: {
      verificationType: 'VEHICLE',
      status: VerificationStatus.APPROVED,
      vehicleId: vehicle1.id,
      adminId: adminUser.admin!.id,
      verifiedAt: new Date(),
    },
  });

  // ── Driver 2: Võ Thị Hạnh (0905555555) -> Ford Transit Limousine (51B-678.90, 10 chỗ)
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
      acceptanceStrategy: RequestAcceptanceStrategy.AUTO_ACCEPT,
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
      wallet: {
        create: {
          balance: 2200000,
          transactions: {
            create: [
              {
                type: TransactionType.TOP_UP,
                amount: 1400000,
                balanceAfter: 2340000,
                description: 'Thu nhập chuyến TP.HCM → Đà Lạt (5 hành khách)',
                transactionRef: 'EARN-003',
              },
              {
                type: TransactionType.PLATFORM_FEE,
                amount: -140000,
                balanceAfter: 2200000,
                description: 'Phí nền tảng SmartRide (10%)',
                transactionRef: 'FEE-003',
              },
            ],
          },
        },
      },
      documents: {
        create: [
          {
            documentType: DocumentType.DRIVER_LICENSE,
            documentNumber: 'D-987654321',
            imageFrontUrl: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1557804506-669a67965ba0?w=800&auto=format&fit=crop&q=80',
            expiryDate: new Date('2029-06-30'),
          },
          {
            documentType: DocumentType.VEHICLE_REGISTRATION,
            documentNumber: 'DK-51B-678.90',
            imageFrontUrl: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=800&auto=format&fit=crop&q=80',
            expiryDate: null,
          },
          {
            documentType: DocumentType.VEHICLE_INSURANCE,
            documentNumber: 'BV-77182930',
            imageFrontUrl: 'https://images.unsplash.com/photo-1450133064473-71024230f91b?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=800&auto=format&fit=crop&q=80',
            expiryDate: new Date('2028-04-15'),
          },
          {
            documentType: DocumentType.VEHICLE_INSPECTION,
            documentNumber: 'DK-5510294',
            imageFrontUrl: 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1486006920555-c77dce18193b?w=800&auto=format&fit=crop&q=80',
            expiryDate: new Date('2027-02-28'),
          },
        ],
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

  for (const doc of driver2.documents) {
    await prisma.verificationRecord.create({
      data: {
        verificationType: 'DOCUMENT',
        status: VerificationStatus.APPROVED,
        documentId: doc.id,
        adminId: adminUser.admin!.id,
        verifiedAt: new Date(),
      },
    });
  }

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

  await prisma.verificationRecord.create({
    data: {
      verificationType: 'VEHICLE',
      status: VerificationStatus.APPROVED,
      vehicleId: vehicle2.id,
      adminId: adminUser.admin!.id,
      verifiedAt: new Date(),
    },
  });

  // ── Driver 3: Đặng Quốc Tuấn (0906666666) -> Toyota Vios G (59A-999.88, 4 chỗ)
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
      wallet: {
        create: {
          balance: 1500000,
          transactions: {
            create: [
              {
                type: TransactionType.TOP_UP,
                amount: 450000,
                balanceAfter: 1500000,
                description: 'Thu nhập chuyến TP.HCM → Vũng Tàu (3 hành khách)',
                transactionRef: 'EARN-004',
              },
            ],
          },
        },
      },
      documents: {
        create: [
          {
            documentType: DocumentType.DRIVER_LICENSE,
            documentNumber: 'B2-555666777',
            imageFrontUrl: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1557804506-669a67965ba0?w=800&auto=format&fit=crop&q=80',
            expiryDate: new Date('2030-01-15'),
          },
          {
            documentType: DocumentType.VEHICLE_REGISTRATION,
            documentNumber: 'DK-59A-999.88',
            imageFrontUrl: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=800&auto=format&fit=crop&q=80',
            expiryDate: null,
          },
          {
            documentType: DocumentType.VEHICLE_INSURANCE,
            documentNumber: 'MIC-11223344',
            imageFrontUrl: 'https://images.unsplash.com/photo-1450133064473-71024230f91b?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=800&auto=format&fit=crop&q=80',
            expiryDate: new Date('2028-11-20'),
          },
          {
            documentType: DocumentType.VEHICLE_INSPECTION,
            documentNumber: 'KD-9988776',
            imageFrontUrl: 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?w=800&auto=format&fit=crop&q=80',
            imageBackUrl: 'https://images.unsplash.com/photo-1486006920555-c77dce18193b?w=800&auto=format&fit=crop&q=80',
            expiryDate: new Date('2027-05-10'),
          },
        ],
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

  for (const doc of driver3.documents) {
    await prisma.verificationRecord.create({
      data: {
        verificationType: 'DOCUMENT',
        status: VerificationStatus.APPROVED,
        documentId: doc.id,
        adminId: adminUser.admin!.id,
        verifiedAt: new Date(),
      },
    });
  }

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

  await prisma.verificationRecord.create({
    data: {
      verificationType: 'VEHICLE',
      status: VerificationStatus.APPROVED,
      vehicleId: vehicle3.id,
      adminId: adminUser.admin!.id,
      verifiedAt: new Date(),
    },
  });

  console.log(`✅ 3 Tài xế & 3 Xe đã được xác minh thành công!`);

  // 6. CÁC CHUYẾN ĐI THẬT VỚI ENCODED POLYLINE HỢP LỆ VÀ TOẠ ĐỘ THẬT
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(7, 30, 0, 0);

  const dayAfter = new Date();
  dayAfter.setDate(dayAfter.getDate() + 2);
  dayAfter.setHours(8, 0, 0, 0);

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(8, 0, 0, 0);

  const polyQnDn = encodePolyline(TRAJECTORY_QN_DN);
  const polyDnQn = encodePolyline(TRAJECTORY_DN_QN);
  const polyHcmDl = encodePolyline(TRAJECTORY_HCM_DL);
  const polyDlHcm = encodePolyline(TRAJECTORY_DL_HCM);
  const polyHcmVt = encodePolyline(TRAJECTORY_HCM_VT);

  // ── Trip 1: Quảng Ngãi → Đà Nẵng (Tài xế Đức - Toyota Innova Cross 76A-123.45)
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
      isFrozen: true,
      frozenAt: new Date(),
      status: TripStatus.PARTIALLY_BOOKED,
      driverNote: 'Đi cao tốc Đà Nẵng - Quảng Ngãi, đón tận nơi TP. Quảng Ngãi, Sơn Tịnh, Tư Nghĩa.',
      routeDetail: {
        create: {
          encodedPolyline: polyQnDn,
          highwaySegmentPolyline: toLineStringGeoJson(TRAJECTORY_QN_DN.slice(2, -1)),
          totalDistanceKm: 135.5,
          totalDurationMin: 145,
          totalDetourMin: 18,
        },
      },
    },
  });

  // ── Trip 2: Đà Nẵng → Quảng Ngãi (Tài xế Đức - chuyến về buổi chiều)
  const trip2Depart = new Date(tomorrow);
  trip2Depart.setHours(15, 0, 0, 0);

  const trip2 = await prisma.trip.create({
    data: {
      driverId: driver1.id,
      vehicleId: vehicle1.id,
      originAddress: 'Sân bay Quốc tế Đà Nẵng, Hải Châu, Đà Nẵng',
      originLat: 16.0538,
      originLng: 108.1994,
      destinationAddress: 'Quảng trường TP. Quảng Ngãi, Phạm Văn Đồng, Quảng Ngãi',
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
          encodedPolyline: polyDnQn,
          highwaySegmentPolyline: toLineStringGeoJson(TRAJECTORY_DN_QN.slice(1, -2)),
          totalDistanceKm: 136.0,
          totalDurationMin: 140,
        },
      },
    },
  });

  // ── Trip 3: TP.HCM → Đà Lạt (Tài xế Hạnh - Ford Transit Limousine 51B-678.90)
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
      departureTime: tomorrow,
      estimatedArrival: new Date(tomorrow.getTime() + 6.5 * 3600 * 1000),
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
          encodedPolyline: polyHcmDl,
          highwaySegmentPolyline: toLineStringGeoJson(TRAJECTORY_HCM_DL.slice(1, -1)),
          totalDistanceKm: 305.0,
          totalDurationMin: 390,
        },
      },
    },
  });

  // ── Trip 4: Đà Lạt → TP.HCM (Tài xế Hạnh)
  const trip4Depart = new Date(dayAfter);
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
      exitPointLat: 11.8900,
      exitPointLng: 108.4100,
      entryPointLat: 10.9500,
      entryPointLng: 107.0100,
      allowRoutePickups: true,
      luggagePolicy: LuggagePolicy.ANY,
      status: TripStatus.OPEN_FOR_BOOKING,
      driverNote: 'Đón trung tâm Đà Lạt, trả sân bay Tân Sơn Nhất.',
      routeDetail: {
        create: {
          encodedPolyline: polyDlHcm,
          highwaySegmentPolyline: toLineStringGeoJson(TRAJECTORY_DL_HCM.slice(1, -1)),
          totalDistanceKm: 310.0,
          totalDurationMin: 395,
        },
      },
    },
  });

  // ── Trip 5: TP.HCM → Vũng Tàu (Tài xế Tuấn - Toyota Vios G 59A-999.88)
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
      exitPointLat: 10.7880,
      exitPointLng: 106.7500,
      entryPointLat: 10.4200,
      entryPointLng: 107.1200,
      allowRoutePickups: true,
      luggagePolicy: LuggagePolicy.SMALL_ONLY,
      status: TripStatus.OPEN_FOR_BOOKING,
      driverNote: 'Xe 4 chỗ đời mới, chạy cao tốc Long Thành - Dầu Giây ra QL51.',
      routeDetail: {
        create: {
          encodedPolyline: polyHcmVt,
          highwaySegmentPolyline: toLineStringGeoJson(TRAJECTORY_HCM_VT.slice(1, -1)),
          totalDistanceKm: 98.0,
          totalDurationMin: 120,
        },
      },
    },
  });

  // ── Trip 6: Chuyến đã hoàn thành hôm qua của Tài xế Đức (để lịch sử chuyến đi thật 100%)
  const trip6 = await prisma.trip.create({
    data: {
      driverId: driver1.id,
      vehicleId: vehicle1.id,
      originAddress: 'Bến xe Quảng Ngãi, 26 Bà Triệu, TP. Quảng Ngãi',
      originLat: 15.1205,
      originLng: 108.7924,
      destinationAddress: 'Bến xe Trung tâm Đà Nẵng, Tôn Đức Thắng, Liên Chiểu',
      destinationLat: 16.0544,
      destinationLng: 108.1722,
      departureTime: yesterday,
      estimatedArrival: new Date(yesterday.getTime() + 2.5 * 3600 * 1000),
      seatsOffered: 6,
      availableSeats: 2,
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
      status: TripStatus.COMPLETED,
      driverNote: 'Chuyến sáng đi Đà Nẵng cao tốc.',
      routeDetail: {
        create: {
          encodedPolyline: polyQnDn,
          highwaySegmentPolyline: toLineStringGeoJson(TRAJECTORY_QN_DN.slice(2, -1)),
          totalDistanceKm: 135.5,
          totalDurationMin: 145,
          totalDetourMin: 12,
        },
      },
    },
  });

  // Tạo RouteStop gốc (ORIGIN + DESTINATION) cho tất cả các chuyến
  for (const t of [trip1, trip2, trip3, trip4, trip5, trip6]) {
    await prisma.routeStop.createMany({
      data: [
        {
          tripId: t.id,
          stopType: StopType.ORIGIN,
          stopOrder: 1,
          latitude: t.originLat,
          longitude: t.originLng,
          address: t.originAddress,
          phase: StopPhase.PICKUP_ZONE,
          plannedDeparture: t.departureTime,
        },
        {
          tripId: t.id,
          stopType: StopType.DESTINATION,
          stopOrder: 10,
          latitude: t.destinationLat,
          longitude: t.destinationLng,
          address: t.destinationAddress,
          phase: StopPhase.DROPOFF_ZONE,
          plannedArrival: t.estimatedArrival,
        },
      ],
    });
  }

  console.log(`✅ 6 Chuyến thật đã được tạo với Encoded Polyline chuẩn`);

  // 7. BOOKINGS THẬT CHO TRIP 1, TRIP 3 & TRIP 6
  const booking1 = await prisma.booking.create({
    data: {
      tripId: trip1.id,
      passengerId: passengers[4].id, // Phạm Văn Hùng (0907111222)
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
      promisedPickupTime: new Date(tomorrow.getTime() + 15 * 60 * 1000),
      pickupWindowStart: new Date(tomorrow.getTime() + 5 * 60 * 1000),
      pickupWindowEnd: new Date(tomorrow.getTime() + 25 * 60 * 1000),
      status: BookingStatus.CONFIRMED,
      bookedAt: new Date(),
    },
  });

  const booking2 = await prisma.booking.create({
    data: {
      tripId: trip1.id,
      passengerId: passengers[5].id, // Nguyễn Thị Mai (0907222333)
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
      promisedPickupTime: new Date(tomorrow.getTime() + 25 * 60 * 1000),
      pickupWindowStart: new Date(tomorrow.getTime() + 15 * 60 * 1000),
      pickupWindowEnd: new Date(tomorrow.getTime() + 35 * 60 * 1000),
      status: BookingStatus.CONFIRMED,
      bookedAt: new Date(),
    },
  });

  // Booking đã hoàn thành hôm qua cho Đặng Thuỳ Trang (0901234567) trên Trip 6
  const booking3 = await prisma.booking.create({
    data: {
      tripId: trip6.id,
      passengerId: passengers[3].id, // Đặng Thuỳ Trang (0901234567)
      passengerCount: 2,
      pickupAddress: 'Vincom Plaza Quảng Ngãi, Lê Thánh Tôn, TP. Quảng Ngãi',
      pickupLat: 15.1225,
      pickupLng: 108.7980,
      dropoffAddress: 'Cầu Rồng, Hải Châu, Đà Nẵng',
      dropoffLat: 16.0612,
      dropoffLng: 108.2215,
      pricePerSeat: 160000,
      totalPrice: 320000,
      pickupMode: ServiceMode.DOOR_TO_DOOR,
      dropoffMode: ServiceMode.DOOR_TO_DOOR,
      estimatedPickupTime: new Date(yesterday.getTime() + 15 * 60 * 1000),
      estimatedDropoffTime: new Date(yesterday.getTime() + 135 * 60 * 1000),
      status: BookingStatus.COMPLETED,
      bookedAt: new Date(yesterday.getTime() - 12 * 3600 * 1000),
    },
  });

  // Booking sắp tới cho Nguyễn Văn An (0901111111) trên Trip 3 (TP.HCM -> Đà Lạt)
  const booking4 = await prisma.booking.create({
    data: {
      tripId: trip3.id,
      passengerId: passengers[0].id, // Nguyễn Văn An (0901111111)
      passengerCount: 1,
      pickupAddress: 'Ngã tư Thủ Đức, TP. Thủ Đức, TP.HCM',
      pickupLat: 10.8505,
      pickupLng: 106.7719,
      dropoffAddress: 'Chợ Đà Lạt, Nguyễn Thị Minh Khai, TP. Đà Lạt',
      dropoffLat: 11.9431,
      dropoffLng: 108.4377,
      pricePerSeat: 280000,
      totalPrice: 280000,
      pickupMode: ServiceMode.DOOR_TO_DOOR,
      dropoffMode: ServiceMode.DOOR_TO_DOOR,
      estimatedPickupTime: new Date(tomorrow.getTime() + 20 * 60 * 1000),
      estimatedDropoffTime: new Date(tomorrow.getTime() + 380 * 60 * 1000),
      status: BookingStatus.CONFIRMED,
      bookedAt: new Date(),
    },
  });

  // 7b. Tạo đầy đủ các điểm dừng PICKUP & DROPOFF (RouteStop 3 pha) cho Trip 1 và Trip 3
  await prisma.routeStop.createMany({
    data: [
      // Trip 1: Đón khách 1 (Phạm Văn Hùng)
      {
        tripId: trip1.id,
        bookingId: booking1.id,
        stopType: StopType.PICKUP,
        stopOrder: 2,
        latitude: booking1.pickupLat,
        longitude: booking1.pickupLng,
        address: booking1.pickupAddress,
        phase: StopPhase.PICKUP_ZONE,
        passengerCount: booking1.passengerCount,
        plannedArrival: booking1.promisedPickupTime,
        plannedDeparture: new Date(booking1.promisedPickupTime.getTime() + 3 * 60 * 1000),
        estimatedArrival: booking1.estimatedPickupTime,
      },
      // Trip 1: Đón khách 2 (Nguyễn Thị Mai)
      {
        tripId: trip1.id,
        bookingId: booking2.id,
        stopType: StopType.PICKUP,
        stopOrder: 3,
        latitude: booking2.pickupLat,
        longitude: booking2.pickupLng,
        address: booking2.pickupAddress,
        phase: StopPhase.PICKUP_ZONE,
        passengerCount: booking2.passengerCount,
        plannedArrival: booking2.promisedPickupTime,
        plannedDeparture: new Date(booking2.promisedPickupTime.getTime() + 3 * 60 * 1000),
        estimatedArrival: booking2.estimatedPickupTime,
      },
      // Trip 1: Trả khách 1 (Phạm Văn Hùng)
      {
        tripId: trip1.id,
        bookingId: booking1.id,
        stopType: StopType.DROPOFF,
        stopOrder: 4,
        latitude: booking1.dropoffLat,
        longitude: booking1.dropoffLng,
        address: booking1.dropoffAddress,
        phase: StopPhase.DROPOFF_ZONE,
        passengerCount: booking1.passengerCount,
        plannedArrival: booking1.estimatedDropoffTime,
        estimatedArrival: booking1.estimatedDropoffTime,
      },
      // Trip 1: Trả khách 2 (Nguyễn Thị Mai)
      {
        tripId: trip1.id,
        bookingId: booking2.id,
        stopType: StopType.DROPOFF,
        stopOrder: 5,
        latitude: booking2.dropoffLat,
        longitude: booking2.dropoffLng,
        address: booking2.dropoffAddress,
        phase: StopPhase.DROPOFF_ZONE,
        passengerCount: booking2.passengerCount,
        plannedArrival: booking2.estimatedDropoffTime,
        estimatedArrival: booking2.estimatedDropoffTime,
      },
      // Trip 3: Đón khách Nguyễn Văn An
      {
        tripId: trip3.id,
        bookingId: booking4.id,
        stopType: StopType.PICKUP,
        stopOrder: 2,
        latitude: booking4.pickupLat,
        longitude: booking4.pickupLng,
        address: booking4.pickupAddress,
        phase: StopPhase.PICKUP_ZONE,
        passengerCount: booking4.passengerCount,
        plannedArrival: booking4.estimatedPickupTime,
        plannedDeparture: new Date(tomorrow.getTime() + 23 * 60 * 1000),
        estimatedArrival: booking4.estimatedPickupTime,
      },
      // Trip 3: Trả khách Nguyễn Văn An
      {
        tripId: trip3.id,
        bookingId: booking4.id,
        stopType: StopType.DROPOFF,
        stopOrder: 3,
        latitude: booking4.dropoffLat,
        longitude: booking4.dropoffLng,
        address: booking4.dropoffAddress,
        phase: StopPhase.DROPOFF_ZONE,
        passengerCount: booking4.passengerCount,
        plannedArrival: booking4.estimatedDropoffTime,
        estimatedArrival: booking4.estimatedDropoffTime,
      },
    ],
  });

  // Cập nhật stopOrder chuẩn cho DESTINATION để đảm bảo chuỗi 1..N liên tục (Trip 1 có 6 stops, Trip 3 có 4 stops)
  await prisma.routeStop.updateMany({
    where: { tripId: trip1.id, stopType: StopType.DESTINATION },
    data: { stopOrder: 6 },
  });
  await prisma.routeStop.updateMany({
    where: { tripId: trip3.id, stopType: StopType.DESTINATION },
    data: { stopOrder: 4 },
  });

  // 8b. TẠO LỊCH SỬ VỊ TRÍ GPS MẪU (LocationHistory) CHO CHUYẾN HOÀN THÀNH (TRIP 6 - Sprint 6)
  await prisma.locationHistory.createMany({
    data: TRAJECTORY_QN_DN.map((pt, idx) => ({
      tripId: trip6.id,
      latitude: pt.lat,
      longitude: pt.lng,
      speed: idx === 0 || idx === TRAJECTORY_QN_DN.length - 1 ? 0 : 75,
      heading: 340,
      recordedAt: new Date(yesterday.getTime() + idx * 10 * 60 * 1000),
    })),
  });

  // 9. TẠO THÔNG BÁO THẬT (Notifications) CHO TÀI XẾ & HÀNH KHÁCH
  await prisma.notification.createMany({
    data: [
      {
        userId: driver1User.id,
        notificationType: NotificationType.BOOKING_CONFIRMED,
        title: 'Hành khách mới đặt chỗ!',
        body: 'Phạm Văn Hùng và Nguyễn Thị Mai đã đặt 2 ghế trên chuyến Quảng Ngãi → Đà Nẵng.',
        referenceId: trip1.id,
        isRead: false,
      },
      {
        userId: driver1User.id,
        notificationType: NotificationType.SYSTEM,
        title: 'Hồ sơ tài xế & phương tiện đã xác minh',
        body: 'Xe Toyota Innova Cross (76A-123.45) của bạn đã được duyệt và sẵn sàng nhận khách.',
        referenceId: vehicle1.id,
        isRead: true,
      },
      {
        userId: passengers[3].id, // Đặng Thuỳ Trang (0901234567)
        notificationType: NotificationType.REVIEW_REMINDER,
        title: 'Chuyến đi đã hoàn thành',
        body: 'Cảm ơn bạn đã đồng hành cùng tài xế Phạm Minh Đức (Toyota Innova Cross • 76A-123.45) trên tuyến Quảng Ngãi → Đà Nẵng.',
        referenceId: booking3.id,
        isRead: false,
      },
      {
        userId: passengers[0].id, // Nguyễn Văn An (0901111111)
        notificationType: NotificationType.BOOKING_CONFIRMED,
        title: 'Đặt chỗ thành công!',
        body: 'Tài xế Võ Thị Hạnh (Ford Transit Limousine • 51B-678.90) sẽ đón bạn trên chuyến TP.HCM → Đà Lạt.',
        referenceId: booking4.id,
        isRead: false,
      },
    ],
  });

  // 10. Cập nhật dữ liệu không gian PostGIS (LineString đa điểm thực tế & Polygon vùng đón/trả)
  try {
    console.log('🗺️ Cập nhật PostGIS geography đa điểm cho 6 tuyến đường...');
    const tripTrajectories: Array<{ id: number; points: Array<{ lat: number; lng: number }> }> = [
      { id: trip1.id, points: TRAJECTORY_QN_DN },
      { id: trip2.id, points: TRAJECTORY_DN_QN },
      { id: trip3.id, points: TRAJECTORY_HCM_DL },
      { id: trip4.id, points: TRAJECTORY_DL_HCM },
      { id: trip5.id, points: TRAJECTORY_HCM_VT },
      { id: trip6.id, points: TRAJECTORY_QN_DN },
    ];

    for (const item of tripTrajectories) {
      const geoJson = toLineStringGeoJson(item.points);
      await prisma.$executeRawUnsafe(
        `
        UPDATE trips
        SET
          route_line = ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)::geography,
          pickup_zone = ST_Buffer(ST_SetSRID(ST_MakePoint(origin_lng, origin_lat), 4326)::geography, 12000)::geography,
          dropoff_zone = ST_Buffer(ST_SetSRID(ST_MakePoint(destination_lng, destination_lat), 4326)::geography, 12000)::geography
        WHERE trip_id = $2;
        `,
        geoJson,
        item.id,
      );
    }
    console.log('✅ Đã cập nhật xong dữ liệu PostGIS geography chuẩn!');
  } catch (err: any) {
    console.log(`ℹ️ Bỏ qua PostGIS geography: ${err.message}`);
  }

  console.log('\n🎉 SEED DỮ LIỆU GĐ1 HOÀN TẤT THÀNH CÔNG!\n');
  console.log('📋 Danh sách tài khoản thực tế trong PostgreSQL:');
  console.log('  Admin:       0900000001 / password123 (Admin Hệ Thống)');
  console.log('  Tài xế 1:    0904444444 / password123 (Phạm Minh Đức - Toyota Innova Cross 76A-123.45 - 7 chỗ)');
  console.log('  Tài xế 2:    0905555555 / password123 (Võ Thị Hạnh - Ford Transit Limousine 51B-678.90 - 10 chỗ)');
  console.log('  Tài xế 3:    0906666666 / password123 (Đặng Quốc Tuấn - Toyota Vios G 59A-999.88 - 4 chỗ)');
  console.log('  Hành khách:  0901234567 / password123 (Đặng Thuỳ Trang)');
  console.log('  Hành khách:  0901111111 / password123 (Nguyễn Văn An)');
  console.log('  Hành khách:  0907111222 / password123 (Phạm Văn Hùng - Sơn Tịnh)');
  console.log('  Hành khách:  0907222333 / password123 (Nguyễn Thị Mai - Tư Nghĩa)');
}

main()
  .catch((e) => {
    console.error('❌ Seed thất bại:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
