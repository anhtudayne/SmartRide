/**
 * SmartRide — Mock Home Service
 *
 * Dữ liệu giả lập cho Passenger Home Screen.
 * Sẽ thay bằng API thực ở Stage 6.
 */

import type { PopularRoute, RecentTrip, ActiveTrip, Promotion } from '@/types/notification.types';

// ─── Mock Data ───

const popularRoutes: PopularRoute[] = [
  { id: '1', origin: 'TP.HCM', destination: 'Đà Lạt', minPrice: 200000, tripCount: 147, emoji: '🏔️' },
  { id: '2', origin: 'TP.HCM', destination: 'Vũng Tàu', minPrice: 150000, tripCount: 89, emoji: '🏖️' },
  { id: '3', origin: 'TP.HCM', destination: 'Cần Thơ', minPrice: 180000, tripCount: 64, emoji: '🌾' },
  { id: '4', origin: 'TP.HCM', destination: 'Nha Trang', minPrice: 350000, tripCount: 52, emoji: '🌊' },
  { id: '5', origin: 'TP.HCM', destination: 'Phan Thiết', minPrice: 180000, tripCount: 43, emoji: '🏜️' },
];

const recentTrips: RecentTrip[] = [
  { id: '1', destination: 'Đà Lạt', price: 280000, date: '12/09' },
  { id: '2', destination: 'Vũng Tàu', price: 150000, date: '08/09' },
  { id: '3', destination: 'Cần Thơ', price: 180000, date: '01/09' },
  { id: '4', destination: 'Nha Trang', price: 380000, date: '25/08' },
];

const activeTrip: ActiveTrip | null = {
  id: 'active-1',
  driverName: 'Minh',
  vehicleName: 'Toyota Innova',
  licensePlate: '43A-12345',
  etaMinutes: 12,
  origin: 'TP. Hồ Chí Minh',
  destination: 'Đà Lạt',
  status: 'DRIVER_ARRIVING',
};

const promotions: Promotion[] = [
  {
    id: 'promo-1',
    title: 'Giảm 30% chuyến Đà Lạt',
    description: 'Áp dụng cho lần đặt đầu tiên',
    discountPercent: 30,
    route: 'TP.HCM → Đà Lạt',
    validUntil: '30/10/2026',
    gradient: ['#00B37D', '#008055'],
  },
  {
    id: 'promo-2',
    title: 'Tuyến mới: Nha Trang',
    description: 'Thêm 52 chuyến mỗi ngày',
    route: 'TP.HCM → Nha Trang',
    validUntil: '15/11/2026',
    gradient: ['#1565C0', '#0D47A1'],
  },
  {
    id: 'promo-3',
    title: 'Deal cuối tuần',
    description: 'Giảm 20% mọi chuyến T7-CN',
    discountPercent: 20,
    validUntil: '31/12/2026',
    gradient: ['#E65100', '#BF360C'],
  },
];

// ─── Service Functions ───

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const mockHomeService = {
  /** Lấy tuyến đường phổ biến */
  getPopularRoutes: async (): Promise<PopularRoute[]> => {
    await delay(600);
    return popularRoutes;
  },

  /** Lấy chuyến đi gần đây của user */
  getRecentTrips: async (): Promise<RecentTrip[]> => {
    await delay(400);
    return recentTrips;
  },

  /** Lấy chuyến đi đang hoạt động (nếu có) */
  getActiveTrip: async (): Promise<ActiveTrip | null> => {
    await delay(300);
    // Trả null để ẩn Active Trip Card (đổi thành activeTrip để hiện)
    return activeTrip;
  },

  /** Lấy danh sách khuyến mãi */
  getPromotions: async (): Promise<Promotion[]> => {
    await delay(500);
    return promotions;
  },
};
