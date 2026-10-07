/**
 * SmartRide — Mock Driver Service
 *
 * Dữ liệu giả lập cho Driver Module khớp với class diagram:
 * - Driver statistics (thu nhập, chuyến đi, rating)
 * - Vehicle information (phương tiện của tài xế)
 * - Driver trips (chuyến xe đã tạo, sắp chạy, đang chạy)
 * - Incoming ride requests (yêu cầu đặt xe từ hành khách)
 * - Wallet & transactions (ví tài xế, thu nhập)
 */

export interface DriverStats {
  todayEarnings: number;
  todayTrips: number;
  rating: number;
  completionRate: number;
  onlineHours: number;
}

export interface DriverVehicle {
  brand: string;
  model: string;
  licensePlate: string;
  color: string;
  seatCapacity: number;
  vehicleType: 'CAR_4_SEATS' | 'CAR_7_SEATS' | 'VAN_16_SEATS';
}

export interface DriverTrip {
  id: string;
  origin: string;
  destination: string;
  departureTime: string;
  totalSeats: number;
  bookedSeats: number;
  pricePerSeat: number;
  estimatedEarnings: number;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  passengers: Array<{
    id: string;
    name: string;
    phone: string;
    seats: number;
    pickupLocation: string;
    dropoffLocation: string;
  }>;
}

export interface RideRequestItem {
  id: string;
  passengerName: string;
  passengerAvatar?: string;
  passengerRating: number;
  origin: string;
  destination: string;
  seats: number;
  priceOffer: number;
  departureTime: string;
  distanceKm: number;
}

export interface WalletInfo {
  availableBalance: number;
  pendingBalance: number;
  totalWithdrawn: number;
  recentTransactions: Array<{
    id: string;
    title: string;
    amount: number;
    type: 'TRIP_EARNING' | 'WITHDRAW' | 'BONUS';
    time: string;
  }>;
}

// ─── Mock Data ───

const mockStats: DriverStats = {
  todayEarnings: 850000,
  todayTrips: 3,
  rating: 4.95,
  completionRate: 98.5,
  onlineHours: 5.2,
};

const mockVehicle: DriverVehicle = {
  brand: 'Toyota',
  model: 'Innova Cross',
  licensePlate: '43A-12345',
  color: 'Trắng ngọc trai',
  seatCapacity: 7,
  vehicleType: 'CAR_7_SEATS',
};

const mockDriverTrips: DriverTrip[] = [
  {
    id: 'dtrip-1',
    origin: 'Bến xe Miền Đông, TP.HCM',
    destination: 'Bến xe Liên tỉnh Đà Lạt',
    departureTime: '18:30 Hôm nay',
    totalSeats: 6,
    bookedSeats: 4,
    pricePerSeat: 220000,
    estimatedEarnings: 880000,
    status: 'SCHEDULED',
    passengers: [
      {
        id: 'p-1',
        name: 'Hoàng Yến',
        phone: '0901234567',
        seats: 2,
        pickupLocation: 'Vinhomes Central Park, Bình Thạnh',
        dropoffLocation: 'Chợ Đà Lạt, Lâm Đồng',
      },
      {
        id: 'p-2',
        name: 'Minh Tuấn',
        phone: '0907654321',
        seats: 2,
        pickupLocation: 'Suối Tiên, TP. Thủ Đức',
        dropoffLocation: 'Hồ Tuyền Lâm, Đà Lạt',
      },
    ],
  },
  {
    id: 'dtrip-2',
    origin: 'TP.HCM',
    destination: 'Vũng Tàu',
    departureTime: '07:00 Ngày mai',
    totalSeats: 6,
    bookedSeats: 6,
    pricePerSeat: 150000,
    estimatedEarnings: 900000,
    status: 'SCHEDULED',
    passengers: [],
  },
  {
    id: 'dtrip-3',
    origin: 'Đà Lạt',
    destination: 'TP.HCM',
    departureTime: '13:00 Hôm qua',
    totalSeats: 6,
    bookedSeats: 5,
    pricePerSeat: 220000,
    estimatedEarnings: 1100000,
    status: 'COMPLETED',
    passengers: [],
  },
];

const mockIncomingRequests: RideRequestItem[] = [
  {
    id: 'req-1',
    passengerName: 'Nguyễn Thu Trang',
    passengerRating: 4.9,
    origin: 'Quận 1, TP.HCM',
    destination: 'Bảo Lộc, Lâm Đồng',
    seats: 2,
    priceOffer: 450000,
    departureTime: '19:00 Hôm nay',
    distanceKm: 185,
  },
  {
    id: 'req-2',
    passengerName: 'Lê Anh Đức',
    passengerRating: 4.8,
    origin: 'Bình Thạnh, TP.HCM',
    destination: 'Đà Lạt',
    seats: 1,
    priceOffer: 250000,
    departureTime: '18:30 Hôm nay',
    distanceKm: 300,
  },
];

const mockWallet: WalletInfo = {
  availableBalance: 3450000,
  pendingBalance: 880000,
  totalWithdrawn: 12500000,
  recentTransactions: [
    {
      id: 'tx-1',
      title: 'Cuốc xe #SR-8821 (TP.HCM → Đà Lạt)',
      amount: 880000,
      type: 'TRIP_EARNING',
      time: '14:20 Hôm nay',
    },
    {
      id: 'tx-2',
      title: 'Thưởng nóng hoàn thành 3 cuốc/ngày',
      amount: 100000,
      type: 'BONUS',
      time: '12:00 Hôm nay',
    },
    {
      id: 'tx-3',
      title: 'Rút tiền về Vietcombank (*4821)',
      amount: -2000000,
      type: 'WITHDRAW',
      time: '09:30 Hôm qua',
    },
  ],
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function getDriverStats(): Promise<DriverStats> {
  await delay(300);
  return mockStats;
}

export async function getDriverVehicle(): Promise<DriverVehicle> {
  await delay(200);
  return mockVehicle;
}

export async function getDriverTrips(): Promise<DriverTrip[]> {
  await delay(400);
  return mockDriverTrips;
}

export async function getIncomingRequests(): Promise<RideRequestItem[]> {
  await delay(300);
  return mockIncomingRequests;
}

export async function getDriverWallet(): Promise<WalletInfo> {
  await delay(300);
  return mockWallet;
}
