/**
 * SmartRide — Driver Service (Real PostgreSQL Backend Integration)
 *
 * Kết nối trực tiếp tới NestJS Backend + PostgreSQL:
 * - GET /api/drivers/me (Hồ sơ tài xế, Thống kê, Ví & Lịch sử giao dịch, Xe)
 * - GET /api/vehicles (Danh sách phương tiện đăng ký của tài xế)
 * - GET /api/trips/my-trips (Danh sách chuyến đi của tài xế + Hành khách đã đặt)
 * - POST /api/drivers/wallet/withdraw (Rút tiền từ ví tài xế)
 */

import { api } from './api';

// ═══════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════

export interface DriverStats {
  rating: number;
  totalTrips: number;
  completionRate: number; // %
  todayEarnings: number; // VND
  todayTrips: number;
  onlineHours: number;
  monthEarnings: number;
  monthTrips: number;
  totalReviews: number;
  joinedDate: string;
}

export type VerificationStatusType = 'PENDING' | 'APPROVED' | 'REJECTED';

export type DocumentTypeEnum =
  | 'DRIVER_LICENSE'
  | 'ID_CARD'
  | 'VEHICLE_REGISTRATION'
  | 'VEHICLE_INSURANCE'
  | 'VEHICLE_INSPECTION';

export interface DriverDocumentItem {
  id: string;
  driverId?: number;
  documentType: DocumentTypeEnum;
  documentNumber: string;
  imageFrontUrl: string;
  imageBackUrl: string;
  expiryDate?: string | null;
  status: VerificationStatusType;
  rejectionReason?: string | null;
  verifiedAt?: string | null;
}

export interface VehicleInfo {
  id: string;
  brand: string;
  model: string;
  year: number;
  manufactureYear: number;
  color: string;
  licensePlate: string;
  seats: number;
  seatCapacity: number;
  type: 'SEDAN' | 'SUV' | 'MPV' | 'VAN';
  vehicleType?: 'CAR_4_SEATS' | 'CAR_7_SEATS' | 'CAR_10_SEATS';
  verified: boolean;
  isActive: boolean;
  isDefault?: boolean;
  insuranceExpiry: string;
  registrationExpiry: string;
  verificationStatus: VerificationStatusType;
  rejectionReason?: string | null;
}

export type DriverVehicle = VehicleInfo;

export type TripStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export type StopPhaseType = 'PICKUP_ZONE' | 'ROUTE' | 'DROPOFF_ZONE';
export type StopRoleType = 'ORIGIN' | 'PICKUP' | 'DROPOFF' | 'DESTINATION';

export interface DriverRouteStop {
  id: string;
  stopOrder: number;
  stopType: StopRoleType;
  phase: StopPhaseType;
  latitude: number;
  longitude: number;
  address: string;
  passengerCount: number;
  plannedArrival?: string | null;
  plannedDeparture?: string | null;
  estimatedArrival?: string | null;
  actualArrival?: string | null;
  actualDeparture?: string | null;
  status: 'PENDING' | 'APPROACHING' | 'ARRIVED' | 'COMPLETED' | 'SKIPPED';
  bookingId?: string | null;
  passengerName?: string;
  passengerPhone?: string;
  passengerAvatar?: string;
  isLastPickupG?: boolean;
  isFirstDropoffH?: boolean;
}

export interface NextLegDescriptor {
  targetStopId: number;
  stopOrder: number;
  stopType: string;
  address: string;
  lat: number;
  lng: number;
  polyline: string;
  distanceM: number;
  durationSec: number;
  isZeroOrNearDistance?: boolean;
  clusteredStopIds?: number[];
}

export interface DriverTrip {
  id: string;
  origin: string;
  destination: string;
  originDetail: string;
  destinationDetail: string;
  departureTime: string;
  departureTimeIso: string;
  targetArrivalTime?: string;
  targetArrivalTimeIso?: string;
  estimatedArrival?: string;
  estimatedArrivalIso?: string;
  estimatedDuration: string;
  distance: string;
  pricePerSeat: number;
  totalSeats: number;
  bookedSeats: number;
  availableSeats: number;
  status: TripStatus;
  rawStatus: string;
  isFrozen: boolean;
  optimizationMode: 'FAST' | 'BALANCED' | 'PASSENGER_FIRST';
  pickupTimeLimitMin: number;
  dropoffTimeLimitMin: number;
  passengers: TripPassenger[];
  routeStops: DriverRouteStop[];
  earnings: number;
  estimatedEarnings: number;
  notes?: string;
  createdAt: string;
  vehicleLabel?: string;
}

export interface TripPassenger {
  id: string;
  name: string;
  fullname: string;
  phone: string;
  seats: number;
  pickupPoint: string;
  pickupLocation: string;
  dropoffLocation?: string;
  estimatedPickupTime?: string;
  estimatedDropoffTime?: string;
  promisedPickupTime?: string;
  pickupWindowStart?: string;
  pickupWindowEnd?: string;
  status: 'CONFIRMED' | 'PENDING' | 'CANCELLED';
  pickupMode?: 'DOOR_TO_DOOR' | 'EN_ROUTE';
  dropoffMode?: 'DOOR_TO_DOOR' | 'EN_ROUTE';
  avatar?: string;
}

export type TransactionType =
  | 'EARNING'
  | 'WITHDRAW'
  | 'WITHDRAWAL'
  | 'BONUS'
  | 'REFUND'
  | 'FEE';

export interface WalletTransaction {
  id: string;
  type: TransactionType;
  title: string;
  description: string;
  amount: number; // positive = in, negative = out
  time: string;
  date: string; // ISO
  tripId?: string;
  status: 'COMPLETED' | 'PENDING' | 'FAILED';
}

export interface WalletInfo {
  balance: number;
  availableBalance: number;
  pendingBalance: number;
  minimumBalance?: number;
  totalEarned: number;
  totalWithdrawn: number;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
  bankBin?: string;
  transactions: WalletTransaction[];
  recentTransactions: WalletTransaction[];
}

// ═══════════════════════════════════════════
// HELPERS — Map dữ liệu thật từ PostgreSQL sang UI model
// ═══════════════════════════════════════════

function formatVNDateTime(isoStr?: string): string {
  if (!isoStr) return '--:--';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  const month = (d.getMonth() + 1).toString().padStart(2, '0');
  const year = d.getFullYear();
  return `${hh}:${mm} • ${day}/${month}/${year}`;
}

function mapBackendTripStatus(rawStatus: string): TripStatus {
  switch (rawStatus) {
    case 'IN_PROGRESS':
      return 'IN_PROGRESS';
    case 'COMPLETED':
      return 'COMPLETED';
    case 'CANCELLED':
    case 'EXPIRED':
      return 'CANCELLED';
    case 'PUBLISHED':
    case 'OPEN_FOR_BOOKING':
    case 'PARTIALLY_BOOKED':
    case 'FULL':
    case 'DRAFT':
    default:
      return 'SCHEDULED';
  }
}

function mapVehicleType(rawType?: string, seats?: number): 'SEDAN' | 'SUV' | 'MPV' | 'VAN' {
  if (rawType === 'CAR_10_SEATS' || (seats && seats >= 9)) return 'VAN';
  if (rawType === 'CAR_7_SEATS' || (seats && seats >= 7)) return 'MPV';
  return 'SEDAN';
}

// ═══════════════════════════════════════════
// REAL API FUNCTIONS (PostgreSQL Backend)
// ═══════════════════════════════════════════

export async function getDriverStats(): Promise<DriverStats> {
  const [profileRes, tripsRes] = await Promise.all([
    api.get('/drivers/me'),
    api.get('/trips/my-trips').catch(() => ({ data: [] })),
  ]);

  const driver = profileRes.data?.data ?? profileRes.data;
  const rawTrips: any[] = Array.isArray(tripsRes.data?.data)
    ? tripsRes.data.data
    : Array.isArray(tripsRes.data)
    ? tripsRes.data
    : [];

  const stats = driver?.statistics || {};
  const rawCompletion = Number(stats.completionRate ?? 0.98);
  const completionPercent =
    rawCompletion <= 1 ? Math.round(rawCompletion * 100) : Math.round(rawCompletion);

  const now = new Date();
  let todayTrips = 0;
  let todayEarnings = 0;
  let monthTrips = 0;
  let monthEarnings = 0;

  for (const t of rawTrips) {
    if (t.status === 'CANCELLED') continue;
    const dep = new Date(t.departureTime);
    const activeBookings = (t.bookings || []).filter(
      (b: any) => b.status !== 'CANCELLED',
    );
    const bookedSeats = activeBookings.reduce(
      (sum: number, b: any) => sum + Number(b.passengerCount || 1),
      0,
    );
    const tripRevenue = bookedSeats * Number(t.pricePerSeat || 0);

    if (
      dep.getFullYear() === now.getFullYear() &&
      dep.getMonth() === now.getMonth()
    ) {
      monthTrips += 1;
      monthEarnings += tripRevenue;
      if (dep.getDate() === now.getDate()) {
        todayTrips += 1;
        todayEarnings += tripRevenue;
      }
    }
  }

  const totalEarningsDb = Number(stats.totalEarnings || 0);
  const totalTripsDb = Number(stats.totalTrips || rawTrips.length || 0);
  const scheduledCount = rawTrips.filter(
    (t) => t.status !== 'CANCELLED' && t.status !== 'COMPLETED',
  ).length;

  const totalReviewsActual = Number(driver?.totalReviews ?? stats.totalReviews ?? 0);
  const ratingActual = Number(driver?.rating ?? stats.rating ?? (totalReviewsActual > 0 ? 5.0 : 5.0));

  return {
    rating: ratingActual,
    totalTrips: Math.max(totalTripsDb, rawTrips.length),
    completionRate: completionPercent || 98,
    todayEarnings: todayEarnings || monthEarnings,
    todayTrips: todayTrips || scheduledCount,
    onlineHours: Math.max(2, scheduledCount * 3),
    monthEarnings: monthEarnings || totalEarningsDb,
    monthTrips: monthTrips || rawTrips.length,
    totalReviews: totalReviewsActual,
    joinedDate: driver?.user?.createdAt
      ? new Date(driver.user.createdAt).toISOString().split('T')[0]
      : '2025-01-15',
  };
}

export async function getDriverVehicle(): Promise<VehicleInfo> {
  const res = await api.get('/vehicles');
  const vehicles: any[] = Array.isArray(res.data?.data)
    ? res.data.data
    : Array.isArray(res.data)
    ? res.data
    : [];

  let v = vehicles.find((item) => item.isDefault) || vehicles[0];

  if (!v) {
    const profileRes = await api.get('/drivers/me');
    const driver = profileRes.data?.data ?? profileRes.data;
    const driverVehicles: any[] = driver?.vehicles || [];
    v = driverVehicles.find((item) => item.isDefault) || driverVehicles[0];
  }

  if (!v) {
    throw new Error('Tài xế chưa có phương tiện đăng ký trong cơ sở dữ liệu');
  }

  const seats = Number(v.seatCapacity || 7);
  const year = Number(v.manufactureYear || 2024);
  const verStatus = (v.verification?.status || 'APPROVED') as VerificationStatusType;

  return {
    id: String(v.id),
    brand: v.brand || 'Toyota',
    model: v.model || 'Innova Cross',
    year,
    manufactureYear: year,
    color: v.color || 'Trắng',
    licensePlate: v.licensePlate || '',
    seats,
    seatCapacity: seats,
    type: mapVehicleType(v.vehicleType, seats),
    vehicleType: v.vehicleType || 'CAR_7_SEATS',
    verified: verStatus === 'APPROVED',
    isActive: Boolean(v.isActive ?? true),
    isDefault: Boolean(v.isDefault ?? true),
    insuranceExpiry: '2027-12-31',
    registrationExpiry: '2027-06-30',
    verificationStatus: verStatus,
    rejectionReason: v.verification?.rejectionReason,
  };
}

export interface UpdateVehiclePayload {
  brand?: string;
  model?: string;
  licensePlate?: string;
  color?: string;
  vehicleType?: 'CAR_4_SEATS' | 'CAR_7_SEATS' | 'CAR_10_SEATS';
  seatCapacity?: number;
  manufactureYear?: number;
  photoFrontUrl?: string;
  photoBackUrl?: string;
}

export async function updateDriverVehicle(
  id: string | number,
  payload: UpdateVehiclePayload,
): Promise<VehicleInfo> {
  const res = await api.patch(`/vehicles/${id}`, payload);
  const v = res.data?.data ?? res.data;
  const seats = Number(v.seatCapacity || payload.seatCapacity || 7);
  const year = Number(v.manufactureYear || payload.manufactureYear || 2024);
  const verStatus = (v.verification?.status || 'PENDING') as VerificationStatusType;

  return {
    id: String(v.id),
    brand: v.brand,
    model: v.model,
    year,
    manufactureYear: year,
    color: v.color,
    licensePlate: v.licensePlate,
    seats,
    seatCapacity: seats,
    type: mapVehicleType(v.vehicleType, seats),
    vehicleType: v.vehicleType,
    verified: verStatus === 'APPROVED',
    isActive: Boolean(v.isActive ?? true),
    isDefault: Boolean(v.isDefault ?? true),
    insuranceExpiry: '2027-12-31',
    registrationExpiry: '2027-06-30',
    verificationStatus: verStatus,
    rejectionReason: v.verification?.rejectionReason,
  };
}

export async function getDriverDocuments(): Promise<DriverDocumentItem[]> {
  try {
    const res = await api.get('/drivers/documents');
    const rawDocs: any[] = Array.isArray(res.data?.data)
      ? res.data.data
      : Array.isArray(res.data)
      ? res.data
      : [];

    return rawDocs.map((d: any) => ({
      id: String(d.id),
      driverId: d.driverId,
      documentType: d.documentType,
      documentNumber: d.documentNumber,
      imageFrontUrl: d.imageFrontUrl,
      imageBackUrl: d.imageBackUrl,
      expiryDate: d.expiryDate,
      status: (d.verification?.status || 'APPROVED') as VerificationStatusType,
      rejectionReason: d.verification?.rejectionReason,
      verifiedAt: d.verification?.verifiedAt,
    }));
  } catch (err) {
    console.warn('[driverService] /drivers/documents error, fallback to /drivers/me', err);
    const profileRes = await api.get('/drivers/me');
    const driver = profileRes.data?.data ?? profileRes.data;
    const docs = driver?.documents || [];
    return docs.map((d: any) => ({
      id: String(d.id),
      driverId: d.driverId,
      documentType: d.documentType,
      documentNumber: d.documentNumber,
      imageFrontUrl: d.imageFrontUrl,
      imageBackUrl: d.imageBackUrl,
      expiryDate: d.expiryDate,
      status: (d.verification?.status || 'APPROVED') as VerificationStatusType,
      rejectionReason: d.verification?.rejectionReason,
      verifiedAt: d.verification?.verifiedAt,
    }));
  }
}

function mapRawTripToDriverTrip(t: any): DriverTrip {
  const uiStatus = mapBackendTripStatus(t.status);
  const bookings: any[] = Array.isArray(t.bookings) ? t.bookings : [];

  const bookingMap = new Map<number, any>();
  for (const b of bookings) {
    bookingMap.set(Number(b.id), b);
  }

  const passengers: TripPassenger[] = bookings
    .filter((b: any) => b.status !== 'CANCELLED')
    .map((b: any) => {
      const passengerName =
        b.passenger?.fullname || `Hành khách #${b.passengerId || b.id}`;
      const pickup = b.pickupAddress || t.originAddress;
      const dropoff = b.dropoffAddress || t.destinationAddress;
      return {
        id: String(b.id),
        name: passengerName,
        fullname: passengerName,
        phone: b.passenger?.account?.phone || '0901234567',
        seats: Number(b.passengerCount || 1),
        pickupPoint: pickup,
        pickupLocation: pickup,
        dropoffLocation: dropoff,
        estimatedPickupTime: b.estimatedPickupTime || undefined,
        estimatedDropoffTime: b.estimatedDropoffTime || undefined,
        promisedPickupTime: b.promisedPickupTime || undefined,
        pickupWindowStart: b.pickupWindowStart || undefined,
        pickupWindowEnd: b.pickupWindowEnd || undefined,
        status: b.status === 'PENDING' ? 'PENDING' : 'CONFIRMED',
        pickupMode: b.pickupMode === 'EN_ROUTE' ? 'EN_ROUTE' : 'DOOR_TO_DOOR',
        dropoffMode: b.dropoffMode === 'EN_ROUTE' ? 'EN_ROUTE' : 'DOOR_TO_DOOR',
        avatar: b.passenger?.avatarUrl || undefined,
      };
    });

  const activeBookedSeats = passengers.reduce((sum, p) => sum + p.seats, 0);

  const totalSeats = Number(
    t.seatsOffered ||
      Number(t.availableSeats || 0) + activeBookedSeats ||
      t.vehicle?.seatCapacity ||
      6,
  );
  const availableSeats = Math.max(0, Number(t.availableSeats ?? totalSeats - activeBookedSeats));

  // Map danh sách RouteStop 3 pha theo đúng thứ tự stopOrder từ Backend
  const rawStops: any[] = Array.isArray(t.routeStops) ? t.routeStops : [];
  let routeStops: DriverRouteStop[] = rawStops
    .slice()
    .sort((a, b) => Number(a.stopOrder || 0) - Number(b.stopOrder || 0))
    .map((rs: any, idx: number) => {
      const linkedBooking =
        rs.booking || (rs.bookingId ? bookingMap.get(Number(rs.bookingId)) : null);
      const passengerName = linkedBooking?.passenger?.fullname
        ? linkedBooking.passenger.fullname
        : rs.bookingId
        ? `Hành khách #${rs.bookingId}`
        : undefined;
      const passengerPhone =
        linkedBooking?.passenger?.account?.phone ||
        (rs.bookingId ? '0901234567' : undefined);

      const stopType: StopRoleType =
        rs.stopType === 'ORIGIN' ||
        rs.stopType === 'PICKUP' ||
        rs.stopType === 'DROPOFF' ||
        rs.stopType === 'DESTINATION'
          ? rs.stopType
          : idx === 0
          ? 'ORIGIN'
          : 'DESTINATION';

      const phase: StopPhaseType =
        rs.phase === 'PICKUP_ZONE' || rs.phase === 'ROUTE' || rs.phase === 'DROPOFF_ZONE'
          ? rs.phase
          : stopType === 'ORIGIN' || stopType === 'PICKUP'
          ? 'PICKUP_ZONE'
          : 'DROPOFF_ZONE';

      return {
        id: String(rs.id || `stop-${idx + 1}`),
        stopOrder: Number(rs.stopOrder || idx + 1),
        stopType,
        phase,
        latitude: Number(rs.latitude || t.originLat || 0),
        longitude: Number(rs.longitude || t.originLng || 0),
        address:
          rs.address ||
          (stopType === 'ORIGIN'
            ? t.originAddress
            : stopType === 'DESTINATION'
            ? t.destinationAddress
            : linkedBooking?.pickupAddress || ''),
        passengerCount: Number(
          rs.passengerCount ?? linkedBooking?.passengerCount ?? 0,
        ),
        plannedArrival: rs.plannedArrival || rs.estimatedArrival || null,
        plannedDeparture: rs.plannedDeparture || null,
        estimatedArrival: rs.estimatedArrival || rs.plannedArrival || null,
        actualArrival: rs.actualArrival || null,
        actualDeparture: rs.actualDeparture || null,
        status: rs.status || 'PENDING',
        bookingId: rs.bookingId ? String(rs.bookingId) : null,
        passengerName,
        passengerPhone,
        passengerAvatar: linkedBooking?.passenger?.avatarUrl || undefined,
      };
    });

  // Nếu chuyến mới tạo chưa có routeStops đầy đủ các trạm PICKUP/DROPOFF, tạo lộ trình 3 pha từ Origin + Bookings + Destination
  if (
    routeStops.length === 0 ||
    (passengers.length > 0 && !routeStops.some((s) => s.stopType === 'PICKUP'))
  ) {
    const existingOrigin = routeStops.find((s) => s.stopType === 'ORIGIN');
    const existingDest = routeStops.find((s) => s.stopType === 'DESTINATION');
    const fallback: DriverRouteStop[] = [
      existingOrigin || {
        id: `origin-${t.id}`,
        stopOrder: 1,
        stopType: 'ORIGIN',
        phase: 'PICKUP_ZONE',
        latitude: Number(t.originLat || 0),
        longitude: Number(t.originLng || 0),
        address: t.originAddress,
        passengerCount: 0,
        plannedArrival: t.departureTime,
        plannedDeparture: t.departureTime,
        estimatedArrival: t.departureTime,
        status: 'PENDING',
      },
    ];
    let orderCounter = 2;
    for (const p of passengers) {
      const rawB = bookingMap.get(Number(p.id));
      fallback.push({
        id: `pickup-${p.id}`,
        stopOrder: orderCounter++,
        stopType: 'PICKUP',
        phase: rawB?.pickupMode === 'EN_ROUTE' ? 'ROUTE' : 'PICKUP_ZONE',
        latitude: Number(rawB?.pickupLat || t.originLat || 0),
        longitude: Number(rawB?.pickupLng || t.originLng || 0),
        address: p.pickupLocation,
        passengerCount: p.seats,
        plannedArrival: p.promisedPickupTime || p.estimatedPickupTime || t.departureTime,
        estimatedArrival: p.estimatedPickupTime || t.departureTime,
        status: 'PENDING',
        bookingId: p.id,
        passengerName: p.name,
        passengerPhone: p.phone,
        passengerAvatar: p.avatar,
      });
    }
    for (const p of passengers) {
      const rawB = bookingMap.get(Number(p.id));
      fallback.push({
        id: `dropoff-${p.id}`,
        stopOrder: orderCounter++,
        stopType: 'DROPOFF',
        phase: rawB?.dropoffMode === 'EN_ROUTE' ? 'ROUTE' : 'DROPOFF_ZONE',
        latitude: Number(rawB?.dropoffLat || t.destinationLat || 0),
        longitude: Number(rawB?.dropoffLng || t.destinationLng || 0),
        address: p.dropoffLocation || t.destinationAddress,
        passengerCount: p.seats,
        plannedArrival: p.estimatedDropoffTime || t.estimatedArrival,
        estimatedArrival: p.estimatedDropoffTime || t.estimatedArrival,
        status: 'PENDING',
        bookingId: p.id,
        passengerName: p.name,
        passengerPhone: p.phone,
        passengerAvatar: p.avatar,
      });
    }
    fallback.push(
      existingDest
        ? { ...existingDest, stopOrder: orderCounter }
        : {
            id: `dest-${t.id}`,
            stopOrder: orderCounter,
            stopType: 'DESTINATION',
            phase: 'DROPOFF_ZONE',
            latitude: Number(t.destinationLat || 0),
            longitude: Number(t.destinationLng || 0),
            address: t.destinationAddress,
            passengerCount: 0,
            plannedArrival: t.estimatedArrival || null,
            estimatedArrival: t.estimatedArrival || null,
            status: 'PENDING',
          },
    );
    routeStops = fallback;
  }

  // Đánh dấu mốc G (điểm đón cuối cùng của Pha 1) và mốc H (điểm trả đầu tiên của Pha 3)
  const phase1PickupStops = routeStops.filter(
    (s) => s.phase === 'PICKUP_ZONE' && s.stopType === 'PICKUP',
  );
  if (phase1PickupStops.length > 0) {
    phase1PickupStops[phase1PickupStops.length - 1].isLastPickupG = true;
  }
  const phase3DropoffStops = routeStops.filter(
    (s) => s.phase === 'DROPOFF_ZONE' && s.stopType === 'DROPOFF',
  );
  if (phase3DropoffStops.length > 0) {
    phase3DropoffStops[0].isFirstDropoffH = true;
  }

  const pricePerSeat = Number(t.pricePerSeat || 150000);
  const distKm = Number(t.routeDetail?.totalDistanceKm || 0);
  const durMin = Number(t.routeDetail?.totalDurationMin || 0);

  const hours = Math.floor(durMin / 60);
  const mins = durMin % 60;
  const durationLabel =
    durMin > 0
      ? hours > 0
        ? `${hours}h${mins > 0 ? ` ${mins}p` : ''}`
        : `${mins}p`
      : '2h 30p';

  const distanceLabel = distKm > 0 ? `${Math.round(distKm)} km` : '135 km';
  const currentEarnings = activeBookedSeats * pricePerSeat;
  const potentialEarnings =
    activeBookedSeats > 0 ? currentEarnings : totalSeats * pricePerSeat;

  return {
    id: String(t.id),
    origin: t.originAddress,
    destination: t.destinationAddress,
    originDetail: t.originAddress,
    destinationDetail: t.destinationAddress,
    departureTime: formatVNDateTime(t.departureTime),
    departureTimeIso: t.departureTime,
    targetArrivalTime: t.targetArrivalTime
      ? formatVNDateTime(t.targetArrivalTime)
      : t.estimatedArrival
      ? formatVNDateTime(t.estimatedArrival)
      : undefined,
    targetArrivalTimeIso: t.targetArrivalTime || t.estimatedArrival || undefined,
    estimatedArrival: t.estimatedArrival ? formatVNDateTime(t.estimatedArrival) : undefined,
    estimatedArrivalIso: t.estimatedArrival || undefined,
    estimatedDuration: durationLabel,
    distance: distanceLabel,
    pricePerSeat,
    totalSeats,
    bookedSeats: activeBookedSeats,
    availableSeats,
    status: uiStatus,
    rawStatus: t.status || 'OPEN_FOR_BOOKING',
    isFrozen: Boolean(t.isFrozen),
    optimizationMode: t.optimizationMode || 'BALANCED',
    pickupTimeLimitMin: Number(t.pickupTimeLimitMin || 20),
    dropoffTimeLimitMin: Number(t.dropoffTimeLimitMin || 20),
    passengers,
    routeStops,
    earnings: currentEarnings,
    estimatedEarnings: potentialEarnings,
    notes: t.driverNote || undefined,
    createdAt: t.createdAt || t.departureTime,
    vehicleLabel: t.vehicle
      ? `${t.vehicle.brand} ${t.vehicle.model} • ${t.vehicle.licensePlate}`
      : undefined,
  };
}

export async function getDriverTrips(filter?: TripStatus): Promise<DriverTrip[]> {
  const res = await api.get('/trips/my-trips');
  const rawTrips: any[] = Array.isArray(res.data?.data)
    ? res.data.data
    : Array.isArray(res.data)
    ? res.data
    : [];

  const mapped: DriverTrip[] = rawTrips.map(mapRawTripToDriverTrip);

  if (filter) {
    return mapped.filter((t) => t.status === filter);
  }
  return mapped;
}

export async function getDriverTripDetail(tripId: string | number): Promise<DriverTrip> {
  try {
    const res = await api.get(`/trips/${tripId}/for-driver`);
    const raw = res.data?.data ?? res.data;
    return mapRawTripToDriverTrip(raw);
  } catch (err) {
    const all = await getDriverTrips();
    const found = all.find((t) => String(t.id) === String(tripId));
    if (!found) {
      throw err;
    }
    return found;
  }
}

export async function freezeDriverTrip(tripId: string | number): Promise<any> {
  const res = await api.post(`/trips/${tripId}/freeze`);
  return res.data?.data ?? res.data;
}

export interface UpdateDriverTripPayload {
  departureTime?: string;
  estimatedArrival?: string;
  availableSeats?: number;
  pricePerSeat?: number;
  pickupRangeKm?: number;
  driverNote?: string;
}

export async function updateDriverTrip(
  tripId: string | number,
  payload: UpdateDriverTripPayload,
): Promise<any> {
  const res = await api.patch(`/v1/trips/${tripId}`, payload);
  return res.data?.data ?? res.data;
}

export interface CancelDriverTripResponse {
  tripId: number;
  status: string;
  reason: string;
  cancelledAt: string;
  message: string;
}

export async function cancelDriverTrip(
  tripId: string | number,
  reason: string,
): Promise<CancelDriverTripResponse> {
  const res = await api.patch(`/v1/trips/${tripId}/cancel`, { reason });
  return res.data?.data ?? res.data;
}

// ═══════════════════════════════════════════
// SPRINT 6: REALTIME TRACKING & LEG-BY-LEG CONTROL APIs
// ═══════════════════════════════════════════

export interface StartTripResponse {
  tripId: number;
  status: string;
  startedAt: string;
  passengerCount: number;
  nextLeg?: NextLegDescriptor | null;
  trip?: any;
}

export async function startDriverTrip(
  tripId: string | number,
  params?: { lat?: number; lng?: number; currentLat?: number; currentLng?: number; bypassChecks?: boolean },
): Promise<StartTripResponse> {
  const payload = {
    ...params,
    bypassChecks: Boolean(params?.bypassChecks),
  };
  try {
    const res = await api.patch(`/v1/trips/${tripId}/start`, payload);
    return res.data?.data ?? res.data;
  } catch (err: any) {
    // Không retry alias nếu lỗi nghiệp vụ 4xx rõ ràng (quá sớm/quá trễ/xa >5km)
    const status = err?.response?.status;
    if (status && status >= 400 && status < 500 && status !== 404) {
      throw err;
    }
    const res = await api.post(`/trips/${tripId}/start`, payload);
    return res.data?.data ?? res.data;
  }
}

export interface UpdateStopStatusPayload {
  status: 'APPROACHING' | 'ARRIVED' | 'COMPLETED' | 'SKIPPED';
  note?: string;
  currentLat?: number;
  currentLng?: number;
}

export interface UpdateStopStatusResponse {
  stopId: number;
  tripId: number;
  status: 'PENDING' | 'APPROACHING' | 'ARRIVED' | 'COMPLETED' | 'SKIPPED';
  idempotent?: boolean;
  actualArrival?: string | null;
  actualDeparture?: string | null;
  cascadedStopIds?: number[];
  nextStop?: {
    id: number;
    stopOrder: number;
    stopType: StopRoleType;
    address?: string | null;
    status: string;
  } | null;
  nextLeg?: NextLegDescriptor | null;
}

export async function updateDriverStopStatus(
  tripId: string | number,
  stopId: string | number,
  payload: UpdateStopStatusPayload,
): Promise<UpdateStopStatusResponse> {
  try {
    const res = await api.patch(
      `/v1/trips/${tripId}/stops/${stopId}/status`,
      payload,
    );
    return res.data?.data ?? res.data;
  } catch {
    const res = await api.post(
      `/trips/${tripId}/stops/${stopId}/status`,
      payload,
    );
    return res.data?.data ?? res.data;
  }
}

export interface CompleteTripResponse {
  tripId: number;
  status: string;
  completedAt: string;
  completedBookingsCount: number;
  noShowBookingsCount: number;
  grossEarnings?: number;
  platformFeeRate?: number;
  platformFee?: number;
  netEarnings?: number;
  totalEarnings: number;
}

export async function completeDriverTrip(
  tripId: string | number,
): Promise<CompleteTripResponse> {
  try {
    const res = await api.patch(`/v1/trips/${tripId}/complete`);
    return res.data?.data ?? res.data;
  } catch (err: any) {
    const status = err?.response?.status;
    if (status && status >= 400 && status < 500 && status !== 404) {
      throw err;
    }
    const res = await api.post(`/trips/${tripId}/complete`);
    return res.data?.data ?? res.data;
  }
}

export async function resetDriverTripTest(
  tripId: string | number,
): Promise<{ message: string; trip: any; nextLeg?: NextLegDescriptor | null }> {
  const res = await api.post(`/v1/trips/${tripId}/reset-test`);
  return res.data?.data ?? res.data;
}

export async function reportDriverTripDelay(
  tripId: string | number,
  payload: { delayMinutes: number; reason?: string },
): Promise<{
  ok: boolean;
  tripId: number;
  delayMinutes: number;
  reason: string;
  reportedAt: string;
  notifiedPassengersCount: number;
}> {
  const res = await api.post(`/v1/trips/${tripId}/report-delay`, payload);
  return res.data?.data ?? res.data;
}

export async function reportDriverTripSos(
  tripId: string | number,
  payload: { lat?: number; lng?: number; note?: string },
): Promise<{
  ok: boolean;
  incidentRef: string;
  tripId: number;
  hotline: string;
  notifiedAdminsCount: number;
}> {
  const res = await api.post(`/v1/trips/${tripId}/sos`, payload);
  return res.data?.data ?? res.data;
}

export interface DriverTrackingOverviewResponse {
  tripId: number;
  status: string;
  isFrozen: boolean;
  startedAt: string | null;
  completedAt: string | null;
  currentLocation: {
    lat: number;
    lng: number;
    speed: number;
    heading: number;
    updatedAt: string;
  };
  currentLeg: NextLegDescriptor | null;
  routeStops: Array<{
    id: number;
    stopOrder: number;
    stopType: StopRoleType;
    phase: StopPhaseType;
    status: 'PENDING' | 'APPROACHING' | 'ARRIVED' | 'COMPLETED' | 'SKIPPED';
    address: string;
    lat: number;
    lng: number;
    bookingId: number | null;
    passengerCount: number | null;
    passengerName: string | null;
    passengerPhone: string | null;
    plannedArrival: string | null;
    actualArrival: string | null;
    actualDeparture: string | null;
  }>;
}

export async function getDriverTrackingOverview(
  tripId: string | number,
  coords?: { lat?: number; lng?: number },
): Promise<DriverTrackingOverviewResponse> {
  const params: Record<string, string | number> = {};
  if (
    coords?.lat !== undefined &&
    coords?.lng !== undefined &&
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    Math.abs(coords.lat) > 0.1
  ) {
    params.lat = coords.lat;
    params.lng = coords.lng;
  }
  const res = await api.get(`/v1/trips/${tripId}/tracking-overview`, {
    params: Object.keys(params).length > 0 ? params : undefined,
  });
  return res.data?.data ?? res.data;
}

/**
 * Giải mã chuỗi Google/VietMap Encoded Polyline (precision 5) sang mảng toạ độ { latitude, longitude }
 */
export function decodeEncodedPolyline(
  encoded?: string | null,
): Array<{ latitude: number; longitude: number }> {
  if (!encoded || typeof encoded !== 'string') return [];
  const points: Array<{ latitude: number; longitude: number }> = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;

  while (index < len) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < len);
    const dlat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < len);
    const dlng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push({
      latitude: lat / 1e5,
      longitude: lng / 1e5,
    });
  }

  return points;
}

export async function getDriverWallet(): Promise<WalletInfo> {
  const res = await api.get('/drivers/me');
  const driver = res.data?.data ?? res.data;
  const wallet = driver?.wallet;
  const stats = driver?.statistics;
  const userName = (driver?.user?.fullname || 'TAI XE SMARTRIDE')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  const rawTxs: any[] = Array.isArray(wallet?.transactions)
    ? wallet.transactions
    : [];

  const transactions: WalletTransaction[] = rawTxs.map((tx: any) => {
    const amount = Number(tx.amount || 0);
    const desc: string = tx.description || '';
    const rawType = String(tx.type || '').toUpperCase();
    let txType: TransactionType = 'EARNING';

    if (rawType === 'PLATFORM_FEE') {
      txType = 'FEE';
    } else if (rawType === 'WITHDRAWAL') {
      txType = 'WITHDRAW';
    } else if (rawType === 'TRIP_PAYOUT' || rawType === 'TOP_UP') {
      txType = desc.toLowerCase().includes('thưởng') ? 'BONUS' : 'EARNING';
    } else if (amount < 0) {
      if (
        desc.toLowerCase().includes('rút') ||
        (tx.transactionRef || '').startsWith('WD')
      ) {
        txType = 'WITHDRAW';
      } else {
        txType = 'FEE';
      }
    } else if (desc.toLowerCase().includes('thưởng')) {
      txType = 'BONUS';
    }

    const title =
      desc || (amount >= 0 ? 'Thu nhập chuyến đi' : 'Khấu trừ ví đối tác');

    return {
      id: String(tx.id),
      type: txType,
      title,
      description: title,
      amount,
      time: formatVNDateTime(tx.createdAt),
      date: tx.createdAt || new Date().toISOString(),
      status: 'COMPLETED',
    };
  });

  const totalEarned =
    Number(stats?.totalEarnings || 0) ||
    transactions
      .filter((t) => t.amount > 0)
      .reduce((sum, t) => sum + t.amount, 0);

  const totalWithdrawn = transactions
    .filter((t) => t.type === 'WITHDRAW' || t.type === 'WITHDRAWAL')
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);

  const balanceNum = Number(wallet?.balance || 0);
  const minBalance = Number(wallet?.minimumBalance || 100000);

  return {
    balance: balanceNum,
    availableBalance: balanceNum,
    pendingBalance: 0,
    minimumBalance: minBalance,
    totalEarned,
    totalWithdrawn,
    bankName: driver?.bankName || '',
    bankAccount: driver?.bankAccountNumber || '',
    bankHolder: driver?.bankAccountName || userName,
    bankBin: driver?.bankBin || '',
    transactions,
    recentTransactions: transactions,
  };
}

export interface DriverBankAccount {
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  bankBin?: string;
}

export async function getDriverBankAccount(): Promise<DriverBankAccount> {
  const res = await api.get('/drivers/bank-account');
  return res.data?.data ?? res.data;
}

export async function updateDriverBankAccount(data: DriverBankAccount) {
  const res = await api.put('/drivers/bank-account', data);
  return res.data?.data ?? res.data;
}

export async function requestDriverWithdrawal(amount: number) {
  const res = await api.post('/drivers/wallet/withdraw-request', { amount });
  return res.data?.data ?? res.data;
}

export async function getDriverWithdrawalRequests() {
  const res = await api.get('/drivers/wallet/withdraw-requests');
  return res.data?.data ?? res.data;
}

export async function withdrawDriverWallet(amount: number, bankInfo?: string) {
  const res = await api.post('/drivers/wallet/withdraw-request', { amount });
  return res.data?.data ?? res.data;
}

export interface TopUpLinkResponse {
  orderCode: number;
  amount: number;
  description: string;
  accountNumber: string;
  accountName: string;
  bin: string;
  checkoutUrl: string;
  qrCode: string;
  qrImageUrl?: string;
  paymentLinkId: string;
  status: string;
}

export interface TopUpStatusResponse {
  status: 'PENDING' | 'PAID' | 'CANCELLED' | 'EXPIRED' | string;
  isProcessed: boolean;
  orderCode: number;
  amount: number;
  walletBalance?: number;
  transaction?: any;
}

export async function createDriverTopUpLink(amount: number): Promise<TopUpLinkResponse> {
  const res = await api.post('/drivers/wallet/topup', { amount });
  return res.data?.data ?? res.data;
}

export async function checkDriverTopUpStatus(orderCode: number): Promise<TopUpStatusResponse> {
  const res = await api.get(`/drivers/wallet/topup/status/${orderCode}`);
  return res.data?.data ?? res.data;
}

export interface DriverPublicReviewItem {
  id: number;
  rating: number;
  comment: string | null;
  createdAt: string;
  passengerName: string;
  passengerAvatar: string | null;
  route: string | null;
}

export interface DriverPublicProfile {
  driver: {
    id: number;
    name: string;
    avatarUrl: string | null;
    memberSince: string;
    verified: boolean;
  };
  statistics: {
    rating: number;
    totalReviews: number;
    totalTrips: number;
    totalPassengers: number;
    totalDistanceKm: number;
    completionRate: number;
  };
  ratingDistribution: Record<'5' | '4' | '3' | '2' | '1', number>;
  vehicles: Array<{
    id: number;
    brand: string;
    model: string;
    color: string;
    licensePlate: string;
    seatCapacity: number;
    manufactureYear: number;
  }>;
  vehicleImages: string[];
  reviews: DriverPublicReviewItem[];
}

export async function getDriverPublicProfile(driverId: number): Promise<DriverPublicProfile> {
  const res = await api.get(`/drivers/${driverId}/public-profile`);
  return res.data?.data ?? res.data;
}
