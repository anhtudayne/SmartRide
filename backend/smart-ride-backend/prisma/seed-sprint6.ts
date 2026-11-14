// ============================================================================
// SmartRide — Sprint 6 Safe Upsert Seed Script (Requirement R2)
// Non-destructive seeding for Realtime Tracking & Dynamic ETA Testing
// ============================================================================

import 'dotenv/config';
import {
  PrismaClient,
  Role,
  VehicleType,
  TripStatus,
  BookingStatus,
  VerificationStatus,
  RequestAcceptanceStrategy,
  OptimizationMode,
  ServiceMode,
  LuggagePolicy,
  StopType,
  StopPhase,
  StopStatus,
  NotificationType,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { SYSTEM_CONFIG_SEEDS } from '../src/core-algorithm/system-config/system-config.seed.js';

const prisma = new PrismaClient();

// Google Encoded Polyline algorithm (precision 5)
function encodePolyline(points: Array<{ lat: number; lng: number }>): string {
  let prevLat = 0;
  let prevLng = 0;
  let result = '';

  const encodeSignedNumber = (num: number): string => {
    let sgnNum = num << 1;
    if (num < 0) sgnNum = ~sgnNum;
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

// Corridor trajectory along CT04 Hà Nội - Hải Phòng expressway
const TRAJECTORY_HN_HP = [
  { lat: 20.9760, lng: 105.8450 }, // 1. Bến xe Nước Ngầm, Hà Nội (ORIGIN)
  { lat: 20.9950, lng: 105.8680 }, // 2. Times City, Minh Khai, Hai Bà Trưng (PICKUP 1)
  { lat: 20.9985, lng: 105.9020 }, // 3. Nút giao Cổ Linh, Long Biên (PICKUP 2)
  { lat: 20.9850, lng: 105.9450 }, // 4. Trạm thu phí đầu tuyến Km 0 (CT04)
  { lat: 20.9200, lng: 106.0500 }, // 5. Nút giao Yên Mỹ / Văn Giang, Hưng Yên
  { lat: 20.8800, lng: 106.2800 }, // 6. Nút giao Gia Lộc, Hải Dương
  { lat: 20.8520, lng: 106.5200 }, // 7. Trạm thu phí cuối tuyến Đình Vũ
  { lat: 20.8465, lng: 106.6980 }, // 8. Vincom Plaza Lê Hồng Phong, Hải Phòng (DROPOFF 1)
  { lat: 20.8625, lng: 106.7020 }, // 9. Cảng Đình Vũ, Hải An, Hải Phòng (DROPOFF 2)
  { lat: 20.8710, lng: 106.6580 }, // 10. Bến xe Thượng Lý, Hồng Bàng, Hải Phòng (DESTINATION)
];

async function upsertUserAccount(params: {
  phone: string;
  email: string;
  fullname: string;
  role: Role;
  gender?: 'MALE' | 'FEMALE' | 'OTHER';
  passwordHash: string;
}) {
  const existingAccount = await prisma.userAccount.findUnique({
    where: { phone: params.phone },
    include: { user: true },
  });

  if (existingAccount) {
    await prisma.user.update({
      where: { id: existingAccount.userId },
      data: { fullname: params.fullname, gender: params.gender || 'MALE' },
    });
    const updated = await prisma.userAccount.update({
      where: { id: existingAccount.id },
      data: {
        email: params.email,
        passwordHash: params.passwordHash,
        role: params.role,
        status: 'ACTIVE',
      },
      include: { user: true },
    });
    return updated.user;
  }

  const created = await prisma.user.create({
    data: {
      fullname: params.fullname,
      gender: params.gender || 'MALE',
      account: {
        create: {
          phone: params.phone,
          email: params.email,
          passwordHash: params.passwordHash,
          role: params.role,
          status: 'ACTIVE',
        },
      },
    },
  });
  return created;
}

async function upsertRouteStop(params: {
  tripId: number;
  stopType: StopType;
  stopOrder: number;
  bookingId?: number | null;
  latitude: number;
  longitude: number;
  address: string;
  phase: StopPhase;
  passengerCount?: number | null;
  plannedArrival?: Date | null;
  plannedDeparture?: Date | null;
  estimatedArrival?: Date | null;
}) {
  // Deterministic stop lookup: match stopOrder for this trip first
  let existing = await prisma.routeStop.findFirst({
    where: { tripId: params.tripId, stopOrder: params.stopOrder },
  });

  // Fallback to bookingId + stopType match if not found by stopOrder
  if (!existing && params.bookingId) {
    existing = await prisma.routeStop.findFirst({
      where: {
        tripId: params.tripId,
        bookingId: params.bookingId,
        stopType: params.stopType,
      },
    });
  }

  // Fallback to stopType for terminal points (ORIGIN/DESTINATION)
  if (!existing && (params.stopType === StopType.ORIGIN || params.stopType === StopType.DESTINATION)) {
    existing = await prisma.routeStop.findFirst({
      where: { tripId: params.tripId, stopType: params.stopType },
    });
  }

  const data = {
    stopType: params.stopType,
    stopOrder: params.stopOrder,
    bookingId: params.bookingId ?? null,
    latitude: params.latitude,
    longitude: params.longitude,
    address: params.address,
    phase: params.phase,
    status: StopStatus.PENDING,
    passengerCount: params.passengerCount ?? null,
    plannedArrival: params.plannedArrival ?? null,
    plannedDeparture: params.plannedDeparture ?? null,
    estimatedArrival: params.estimatedArrival ?? null,
  };

  if (existing) {
    return prisma.routeStop.update({
      where: { id: existing.id },
      data,
    });
  }

  return prisma.routeStop.create({
    data: { tripId: params.tripId, ...data },
  });
}

export async function runSprint6Seed() {
  console.log('🚀 Bắt đầu Safe Upsert dữ liệu Sprint 6 (Requirement R2)...');
  console.log('🛡️ Đảm bảo an toàn: 100% Non-destructive Upsert, không xóa dữ liệu và không reset sequence!');

  const passwordHash = await bcrypt.hash('password123', 10);

  // 1. Safe Upsert SystemConfig
  for (const item of SYSTEM_CONFIG_SEEDS) {
    await prisma.systemConfig.upsert({
      where: { key: item.key },
      create: { key: item.key, value: item.value, type: item.type, label: item.label },
      update: { value: item.value, type: item.type, label: item.label },
    });
  }

  // 2. Safe Upsert Admin, Driver & Passengers
  await upsertUserAccount({
    phone: '0900000001',
    email: 'admin@smartride.vn',
    fullname: 'Admin Hệ Thống',
    role: Role.ADMIN,
    passwordHash,
  });

  const driverUser = await upsertUserAccount({
    phone: '0904444444',
    email: 'duc.pham@email.com',
    fullname: 'Phạm Minh Đức (Tài xế Sprint 6)',
    role: Role.DRIVER,
    passwordHash,
  });

  const passenger1 = await upsertUserAccount({
    phone: '0907111222',
    email: 'hung.pham@email.com',
    fullname: 'Phạm Văn Hùng (Hành khách 1)',
    role: Role.PASSENGER,
    passwordHash,
  });

  const passenger2 = await upsertUserAccount({
    phone: '0907222333',
    email: 'mai.nguyen@email.com',
    fullname: 'Nguyễn Thị Mai (Hành khách 2)',
    role: Role.PASSENGER,
    passwordHash,
  });

  await upsertUserAccount({
    phone: '0901234567',
    email: 'trang.dang@email.com',
    fullname: 'Đặng Thuỳ Trang (Hành khách)',
    role: Role.PASSENGER,
    passwordHash,
  });

  await upsertUserAccount({
    phone: '0901111111',
    email: 'an.nguyen@email.com',
    fullname: 'Nguyễn Văn An',
    role: Role.PASSENGER,
    passwordHash,
  });

  // 3. Driver Profile, Statistics & Wallet
  const driver = await prisma.driver.upsert({
    where: { userId: driverUser.id },
    create: { userId: driverUser.id, acceptanceStrategy: RequestAcceptanceStrategy.AUTO_ACCEPT },
    update: { acceptanceStrategy: RequestAcceptanceStrategy.AUTO_ACCEPT },
  });

  await prisma.driverStatistics.upsert({
    where: { driverId: driver.id },
    create: {
      driverId: driver.id,
      totalTrips: 150,
      totalEarnings: 45000000,
      totalPassengers: 480,
      totalDistanceKm: 28000,
      totalReviews: 110,
      completionRate: 0.98,
      cancellationCount: 2,
    },
    update: { totalTrips: 150, completionRate: 0.98 },
  });

  await prisma.driverWallet.upsert({
    where: { driverId: driver.id },
    create: { driverId: driver.id, balance: 5000000, minimumBalance: 50000 },
    update: { balance: 5000000 },
  });

  // 4. Vehicle 76A-123.45 (Toyota Innova Cross 7 chỗ)
  const vehicle = await prisma.vehicle.upsert({
    where: { licensePlate: '76A-123.45' },
    create: {
      driverId: driver.id,
      brand: 'Toyota',
      model: 'Innova Cross',
      licensePlate: '76A-123.45',
      color: 'Trắng Ngọc Trai',
      vehicleType: VehicleType.CAR_7_SEATS,
      seatCapacity: 7,
      manufactureYear: 2024,
      isDefault: true,
      isActive: true,
      photoFrontUrl: 'https://storage.smartride.vn/vehicles/innova-front.jpg',
    },
    update: {
      driverId: driver.id,
      seatCapacity: 7,
      isDefault: true,
      isActive: true,
    },
  });

  await prisma.verificationRecord.upsert({
    where: { vehicleId: vehicle.id },
    create: {
      verificationType: 'VEHICLE',
      status: VerificationStatus.APPROVED,
      vehicleId: vehicle.id,
      verifiedAt: new Date(),
    },
    update: { status: VerificationStatus.APPROVED },
  });

  // 5. OperatingRoute (Hà Nội ↔ Hải Phòng)
  const existingOpRoute = await prisma.operatingRoute.findFirst({
    where: { driverId: driver.id, routeName: 'Hà Nội ↔ Hải Phòng' },
  });
  if (!existingOpRoute) {
    await prisma.operatingRoute.create({
      data: {
        driverId: driver.id,
        routeName: 'Hà Nội ↔ Hải Phòng',
        originCity: 'Hà Nội',
        originLat: 20.9760,
        originLng: 105.8450,
        destinationCity: 'Hải Phòng',
        destinationLat: 20.8710,
        destinationLng: 106.6580,
        isActive: true,
      },
    });
  }

  // 6. Trip #1 (Hà Nội -> Hải Phòng, isFrozen: true, PARTIALLY_BOOKED)
  const now = new Date();
  const departureTime = new Date(now.getTime() + 10 * 60 * 1000); // Khởi hành sau 10 phút (nằm trong khung [T0-20m, T0])
  const estimatedArrival = new Date(departureTime.getTime() + 90 * 60 * 1000); // Hành trình 90 phút
  const polyHnHp = encodePolyline(TRAJECTORY_HN_HP);

  const tripData = {
    driverId: driver.id,
    vehicleId: vehicle.id,
    originAddress: 'Bến xe Nước Ngầm, Hoàng Mai, Hà Nội',
    originLat: 20.9760,
    originLng: 105.8450,
    destinationAddress: 'Bến xe Thượng Lý, Hồng Bàng, Hải Phòng',
    destinationLat: 20.8710,
    destinationLng: 106.6580,
    departureTime,
    estimatedArrival,
    seatsOffered: 6,
    availableSeats: 4, // 2 hành khách đã đặt 2 ghế
    pricePerSeat: 150000,
    pickupRangeKm: 8,
    pickupTimeLimitMin: 15,
    dropoffTimeLimitMin: 15,
    optimizationMode: OptimizationMode.BALANCED,
    bookingCutoffMin: 60,
    freezeBeforeMin: 120,
    isFrozen: true,
    frozenAt: now,
    startedAt: null, // Sẵn sàng để tài xế bấm "Bắt đầu chuyến"
    completedAt: null,
    status: TripStatus.PARTIALLY_BOOKED,
    allowRoutePickups: true,
    luggagePolicy: LuggagePolicy.ANY,
    exitPointLat: 20.9850,
    exitPointLng: 105.9450,
    entryPointLat: 20.8520,
    entryPointLng: 106.5200,
    driverNote: 'Cao tốc Hà Nội - Hải Phòng (CT04). Xe Innova 7 chỗ đời mới.',
  };

  let trip = await prisma.trip.findUnique({ where: { id: 1 } });
  if (trip) {
    trip = await prisma.trip.update({
      where: { id: 1 },
      data: tripData,
    });
  } else {
    try {
      trip = await prisma.trip.create({
        data: { id: 1, ...tripData },
      });
    } catch {
      trip = await prisma.trip.create({
        data: tripData,
      });
    }
  }

  // 7. RouteDetail for Trip
  await prisma.routeDetail.upsert({
    where: { tripId: trip.id },
    create: {
      tripId: trip.id,
      encodedPolyline: polyHnHp,
      highwaySegmentPolyline: toLineStringGeoJson(TRAJECTORY_HN_HP.slice(3, -2)),
      totalDistanceKm: 105.5,
      totalDurationMin: 90,
      totalDetourMin: 15,
    },
    update: {
      encodedPolyline: polyHnHp,
      highwaySegmentPolyline: toLineStringGeoJson(TRAJECTORY_HN_HP.slice(3, -2)),
      totalDistanceKm: 105.5,
      totalDurationMin: 90,
      totalDetourMin: 15,
    },
  });

  // 8. Bookings (2 Confirmed Passengers)
  let booking1 = await prisma.booking.findFirst({
    where: { tripId: trip.id, passengerId: passenger1.id },
  });
  const b1Data = {
    tripId: trip.id,
    passengerId: passenger1.id,
    passengerCount: 1,
    pickupAddress: 'Times City, 458 Minh Khai, Hai Bà Trưng, Hà Nội',
    pickupLat: 20.9950,
    pickupLng: 105.8680,
    dropoffAddress: 'Vincom Plaza Lê Hồng Phong, Ngô Quyền, Hải Phòng',
    dropoffLat: 20.8465,
    dropoffLng: 106.6980,
    pricePerSeat: 150000,
    totalPrice: 150000,
    pickupMode: ServiceMode.DOOR_TO_DOOR,
    dropoffMode: ServiceMode.DOOR_TO_DOOR,
    status: BookingStatus.CONFIRMED,
    bookedAt: now,
    estimatedPickupTime: new Date(departureTime.getTime() + 15 * 60 * 1000),
    promisedPickupTime: new Date(departureTime.getTime() + 15 * 60 * 1000),
    pickupWindowStart: new Date(departureTime.getTime() + 5 * 60 * 1000),
    pickupWindowEnd: new Date(departureTime.getTime() + 25 * 60 * 1000),
    estimatedDropoffTime: new Date(departureTime.getTime() + 80 * 60 * 1000),
  };
  booking1 = booking1
    ? await prisma.booking.update({ where: { id: booking1.id }, data: b1Data })
    : await prisma.booking.create({ data: b1Data });

  let booking2 = await prisma.booking.findFirst({
    where: { tripId: trip.id, passengerId: passenger2.id },
  });
  const b2Data = {
    tripId: trip.id,
    passengerId: passenger2.id,
    passengerCount: 1,
    pickupAddress: 'Nút giao Cổ Linh, Long Biên, Hà Nội',
    pickupLat: 20.9985,
    pickupLng: 105.9020,
    dropoffAddress: 'Cảng Đình Vũ, Hải An, Hải Phòng',
    dropoffLat: 20.8625,
    dropoffLng: 106.7020,
    pricePerSeat: 150000,
    totalPrice: 150000,
    pickupMode: ServiceMode.DOOR_TO_DOOR,
    dropoffMode: ServiceMode.DOOR_TO_DOOR,
    status: BookingStatus.CONFIRMED,
    bookedAt: now,
    estimatedPickupTime: new Date(departureTime.getTime() + 25 * 60 * 1000),
    promisedPickupTime: new Date(departureTime.getTime() + 25 * 60 * 1000),
    pickupWindowStart: new Date(departureTime.getTime() + 15 * 60 * 1000),
    pickupWindowEnd: new Date(departureTime.getTime() + 35 * 60 * 1000),
    estimatedDropoffTime: new Date(departureTime.getTime() + 90 * 60 * 1000),
  };
  booking2 = booking2
    ? await prisma.booking.update({ where: { id: booking2.id }, data: b2Data })
    : await prisma.booking.create({ data: b2Data });

  // 9. RouteStops: Exactly 6 stops along the CT04 Hà Nội - Hải Phòng corridor
  // Bảo toàn dữ liệu (Requirement R2): Cập nhật in-place theo (tripId, stopOrder) 1..6
  // Hoàn toàn KHÔNG gọi thao tác xóa (zero destructive operations) để bảo đảm tính toàn vẹn.
  await upsertRouteStop({
    tripId: trip.id,
    stopType: StopType.ORIGIN,
    stopOrder: 1,
    address: 'Bến xe Nước Ngầm, Hoàng Mai, Hà Nội',
    latitude: 20.9760,
    longitude: 105.8450,
    phase: StopPhase.PICKUP_ZONE,
    plannedDeparture: departureTime,
  });

  await upsertRouteStop({
    tripId: trip.id,
    bookingId: booking1.id,
    stopType: StopType.PICKUP,
    stopOrder: 2,
    address: 'Times City, 458 Minh Khai, Hai Bà Trưng, Hà Nội',
    latitude: 20.9950,
    longitude: 105.8680,
    phase: StopPhase.PICKUP_ZONE,
    passengerCount: 1,
    plannedArrival: booking1.promisedPickupTime,
    plannedDeparture: new Date(booking1.promisedPickupTime!.getTime() + 3 * 60 * 1000),
    estimatedArrival: booking1.estimatedPickupTime,
  });

  await upsertRouteStop({
    tripId: trip.id,
    bookingId: booking2.id,
    stopType: StopType.PICKUP,
    stopOrder: 3,
    address: 'Nút giao Cổ Linh, Long Biên, Hà Nội',
    latitude: 20.9985,
    longitude: 105.9020,
    phase: StopPhase.PICKUP_ZONE,
    passengerCount: 1,
    plannedArrival: booking2.promisedPickupTime,
    plannedDeparture: new Date(booking2.promisedPickupTime!.getTime() + 3 * 60 * 1000),
    estimatedArrival: booking2.estimatedPickupTime,
  });

  await upsertRouteStop({
    tripId: trip.id,
    bookingId: booking1.id,
    stopType: StopType.DROPOFF,
    stopOrder: 4,
    address: 'Vincom Plaza Lê Hồng Phong, Ngô Quyền, Hải Phòng',
    latitude: 20.8465,
    longitude: 106.6980,
    phase: StopPhase.DROPOFF_ZONE,
    passengerCount: 1,
    plannedArrival: booking1.estimatedDropoffTime,
    estimatedArrival: booking1.estimatedDropoffTime,
  });

  await upsertRouteStop({
    tripId: trip.id,
    bookingId: booking2.id,
    stopType: StopType.DROPOFF,
    stopOrder: 5,
    address: 'Cảng Đình Vũ, Hải An, Hải Phòng',
    latitude: 20.8625,
    longitude: 106.7020,
    phase: StopPhase.DROPOFF_ZONE,
    passengerCount: 1,
    plannedArrival: booking2.estimatedDropoffTime,
    estimatedArrival: booking2.estimatedDropoffTime,
  });

  await upsertRouteStop({
    tripId: trip.id,
    stopType: StopType.DESTINATION,
    stopOrder: 6,
    address: 'Bến xe Thượng Lý, Hồng Bàng, Hải Phòng',
    latitude: 20.8710,
    longitude: 106.6580,
    phase: StopPhase.DROPOFF_ZONE,
    plannedArrival: estimatedArrival,
  });

  // 10. PostGIS Spatial Update (Graceful fallback)
  try {
    const geoJson = toLineStringGeoJson(TRAJECTORY_HN_HP);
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
      trip.id,
    );
    console.log('🗺️ Cập nhật PostGIS geometry thành công.');
  } catch (err: any) {
    console.log(`ℹ️ PostGIS bypassed: ${err?.message}`);
  }

  // 11. Notifications (Idempotent upsert checking existence)
  const notificationsToSeed = [
    {
      userId: driverUser.id,
      notificationType: NotificationType.SYSTEM,
      title: 'Chuyến đi đã đóng sổ (Freeze)!',
      body: 'Chuyến Hà Nội → Hải Phòng đã chốt danh sách đón trả. Sẵn sàng khởi hành.',
      referenceId: trip.id,
    },
    {
      userId: passenger1.id,
      notificationType: NotificationType.BOOKING_CONFIRMED,
      title: 'Đặt chỗ thành công!',
      body: 'Tài xế Phạm Minh Đức (76A-123.45) sẽ đón bạn tại Times City.',
      referenceId: booking1.id,
    },
    {
      userId: passenger2.id,
      notificationType: NotificationType.BOOKING_CONFIRMED,
      title: 'Đặt chỗ thành công!',
      body: 'Tài xế Phạm Minh Đức (76A-123.45) sẽ đón bạn tại Nút giao Cổ Linh.',
      referenceId: booking2.id,
    },
  ];

  for (const notif of notificationsToSeed) {
    const existingNotif = await prisma.notification.findFirst({
      where: {
        userId: notif.userId,
        notificationType: notif.notificationType,
        referenceId: notif.referenceId,
      },
    });
    if (!existingNotif) {
      await prisma.notification.create({
        data: {
          ...notif,
          isRead: false,
        },
      });
    }
  }

  console.log('\n✅ SAFE SEED SPRINT 6 HOÀN TẤT!');
  console.log(`📍 Chuyến đi ID: #${trip.id} (Trạng thái: ${trip.status}, isFrozen: ${trip.isFrozen})`);
  console.log(`🚗 Phương tiện: ${vehicle.brand} ${vehicle.model} (${vehicle.licensePlate})`);
  console.log('👤 Tài xế: 0904444444 / password123 (Phạm Minh Đức)');
  console.log('👥 Hành khách 1: 0907111222 / password123 (Phạm Văn Hùng - Stop #2 Đón, #4 Trả)');
  console.log('👥 Hành khách 2: 0907222333 / password123 (Nguyễn Thị Mai - Stop #3 Đón, #5 Trả)');
  console.log('🎯 Số lượng RouteStop: Đúng 6 trạm (1 ORIGIN, 2 PICKUP, 2 DROPOFF, 1 DESTINATION)');
  return { trip, vehicle, booking1, booking2 };
}

// Allow standalone execution
if (process.argv[1]?.endsWith('seed-sprint6.ts')) {
  runSprint6Seed()
    .catch((e) => {
      console.error('❌ Safe seed failed:', e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
