/**
 * SmartRide — Home Service (Real PostgreSQL Backend Integration)
 *
 * Kết nối trực tiếp tới NestJS Backend + PostgreSQL:
 * - GET /api/trips/popular-routes (Tuyến phổ biến tổng hợp từ các chuyến đang mở trong DB)
 * - GET /api/bookings/me (Lịch sử chuyến đi gần đây & Chuyến đang hoạt động của hành khách)
 */

import { api } from './api';
import type {
  PopularRoute,
  RecentTrip,
  ActiveTrip,
  Promotion,
} from '@/types/notification.types';

function extractCityName(address?: string): string {
  if (!address) return 'Chưa rõ';
  const parts = address.split(',').map((s) => s.trim()).filter(Boolean);
  return parts[parts.length - 1] || address;
}

export const homeService = {
  /** Lấy các tuyến phổ biến thực tế từ bảng trips trong PostgreSQL */
  getPopularRoutes: async (): Promise<PopularRoute[]> => {
    try {
      const res = await api.get('/trips/popular-routes');
      const rawRoutes: any[] = Array.isArray(res.data?.data)
        ? res.data.data
        : Array.isArray(res.data)
        ? res.data
        : [];

      return rawRoutes.map((r: any, idx: number) => ({
        id: String(r.id || `pr-${idx}`),
        origin: r.origin || 'Quảng Ngãi',
        destination: r.destination || 'Đà Nẵng',
        minPrice: Number(r.priceFrom || r.minPrice || 160000),
        tripCount: Number(r.tripCount || 1),
        emoji:
          r.imageHint === 'mountain'
            ? '🏔️'
            : r.imageHint === 'beach'
            ? '🏖️'
            : '🛣️',
      }));
    } catch {
      return [];
    }
  },

  /** Lấy các chuyến đi gần đây thực tế của hành khách từ GET /api/bookings/me */
  getRecentTrips: async (): Promise<RecentTrip[]> => {
    try {
      const res = await api.get('/bookings/me');
      const bookings: any[] = Array.isArray(res.data?.data)
        ? res.data.data
        : Array.isArray(res.data)
        ? res.data
        : [];

      return bookings.slice(0, 6).map((b: any) => ({
        id: String(b.id),
        destination: extractCityName(b.dropoffAddress || b.trip?.destinationAddress),
        price: Number(b.totalPrice || b.pricePerSeat || 160000),
        date: b.bookedAt || b.trip?.departureTime || new Date().toISOString(),
      }));
    } catch {
      return [];
    }
  },

  /** Lấy chuyến đang diễn ra (nếu hành khách có booking CONFIRMED/PICKED_UP/IN_TRANSIT) */
  getActiveTrip: async (): Promise<ActiveTrip | null> => {
    try {
      const res = await api.get('/bookings/me');
      const bookings: any[] = Array.isArray(res.data?.data)
        ? res.data.data
        : Array.isArray(res.data)
        ? res.data
        : [];

      const active = bookings.find(
        (b: any) =>
          (b.status === 'CONFIRMED' ||
            b.status === 'PICKED_UP' ||
            b.status === 'IN_TRANSIT') &&
          b.trip?.status !== 'COMPLETED' &&
          b.trip?.status !== 'CANCELLED',
      );

      if (!active) return null;

      const driverName = active.trip?.driver?.user?.fullname || 'Tài xế SmartRide';
      const vehicle = active.trip?.vehicle;
      const vehicleName = vehicle
        ? `${vehicle.brand} ${vehicle.model}`
        : 'Toyota Innova Cross';
      const licensePlate = vehicle?.licensePlate || '76A-123.45';

      const depMs = new Date(
        active.estimatedPickupTime || active.trip?.departureTime || Date.now(),
      ).getTime();
      const diffMin = Math.max(5, Math.round((depMs - Date.now()) / 60000));

      return {
        id: String(active.id),
        driverName,
        driverAvatar: active.trip?.driver?.user?.avatarUrl || undefined,
        vehicleName,
        licensePlate,
        etaMinutes: Math.min(diffMin, 120),
        origin: active.pickupAddress || active.trip?.originAddress || '',
        destination: active.dropoffAddress || active.trip?.destinationAddress || '',
        status:
          active.trip?.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'DRIVER_ARRIVING',
      };
    } catch {
      return null;
    }
  },

  /** Lấy danh sách ưu đãi hệ thống */
  getPromotions: async (): Promise<Promotion[]> => {
    return [
      {
        id: 'promo-1',
        title: 'Đi chung tiết kiệm 40% chi phí',
        description: 'Tối ưu lộ trình ghép chuyến thông minh trên trục cao tốc Đà Nẵng - Quảng Ngãi',
        discountPercent: 40,
        route: 'Quảng Ngãi ↔ Đà Nẵng',
        validUntil: '2026-12-31',
        gradient: ['#1D6B4F', '#0B4635'],
      },
      {
        id: 'promo-2',
        title: 'Cam kết chốt giờ đón trước 2 tiếng',
        description: 'Xác nhận ngay lập tức (Instant Booking) cùng đội ngũ tài xế đã xác minh',
        validUntil: '2026-12-31',
        gradient: ['#1A3C6E', '#0F2547'],
      },
    ];
  },
};
