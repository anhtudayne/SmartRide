/**
 * SmartRide — Home Service (Real PostgreSQL Backend Integration)
 *
 * Kết nối trực tiếp tới NestJS Backend + PostgreSQL:
 * - GET /api/trips/popular-routes (Tuyến phổ biến tổng hợp từ các chuyến đang mở trong DB)
 * - GET /api/bookings/me (Lịch sử chuyến đi gần đây & Chuyến đang hoạt động của hành khách)
 */

import { api } from './api';
import { parseEnRouteAddress } from '@/utils/enRouteHelper';
import type {
  PopularRoute,
  RecentTrip,
  ActiveTrip,
  Promotion,
} from '@/types/notification.types';

export function cleanCityLabel(raw?: string): string {
  if (!raw) return 'Chưa rõ';
  const stripped = parseEnRouteAddress(raw).cleanAddress;
  const parts = stripped
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  let city = parts[parts.length - 1] || stripped;

  const lower = city.toLowerCase();
  if (
    lower.includes('hồ chí minh') ||
    lower === 'tp.hcm' ||
    lower === 'tp. hcm' ||
    lower === 'hcm'
  ) {
    return 'TP. HCM';
  }
  if (lower.includes('bà rịa') && lower.includes('vũng tàu')) {
    return 'Bà Rịa - Vũng Tàu';
  }
  city = city
    .replace(/^(Thành\s*[Pp]hố|Tỉnh|TP\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return city || raw.trim();
}

function normalizeCityKey(label: string): string {
  return label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function inferImageHint(
  dest: string,
  hint?: string,
): 'mountain' | 'beach' | 'city' {
  const lower = dest.toLowerCase();
  if (
    hint === 'mountain' ||
    lower.includes('đà lạt') ||
    lower.includes('sapa') ||
    lower.includes('bảo lộc') ||
    lower.includes('buôn ma thuột')
  ) {
    return 'mountain';
  }
  if (
    hint === 'beach' ||
    lower.includes('vũng tàu') ||
    lower.includes('đà nẵng') ||
    lower.includes('nha trang') ||
    lower.includes('phan thiết') ||
    lower.includes('quy nhơn') ||
    lower.includes('phú quốc')
  ) {
    return 'beach';
  }
  return 'city';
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

      const dedup = new Map<string, PopularRoute>();

      rawRoutes.forEach((r: any, idx: number) => {
        const origin = cleanCityLabel(r.origin || 'Quảng Ngãi');
        const destination = cleanCityLabel(r.destination || 'Đà Nẵng');
        const originKey = normalizeCityKey(origin);
        const destKey = normalizeCityKey(destination);

        // Loại bỏ các tuyến trùng cùng 1 tỉnh/thành (ví dụ: TP. HCM -> TP. HCM)
        if (!originKey || !destKey || originKey === destKey) {
          return;
        }

        const routeKey = `${originKey}->${destKey}`;
        const minPrice = Number(r.priceFrom || r.minPrice || 160000);
        const tripCount = Number(r.tripCount || 1);
        const imageHint = inferImageHint(destination, r.imageHint);

        const existing = dedup.get(routeKey);
        if (existing) {
          existing.tripCount += tripCount;
          existing.minPrice = Math.min(existing.minPrice, minPrice);
        } else {
          dedup.set(routeKey, {
            id: String(r.id || `pr-${idx}`),
            origin,
            destination,
            minPrice,
            tripCount,
            imageHint,
            emoji:
              imageHint === 'mountain'
                ? '🏔️'
                : imageHint === 'beach'
                ? '🏖️'
                : '🛣️',
          });
        }
      });

      return Array.from(dedup.values()).sort(
        (a, b) => b.tripCount - a.tripCount,
      );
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

      return bookings.slice(0, 6).map((b: any) => {
        const rawDest = b.dropoffAddress || b.trip?.destinationAddress || '';
        const rawOrigin = b.pickupAddress || b.trip?.originAddress || '';
        return {
          id: String(b.id),
          destination: cleanCityLabel(rawDest),
          rawDestination: rawDest,
          origin: cleanCityLabel(rawOrigin),
          price: Number(b.totalPrice || b.pricePerSeat || 160000),
          date:
            b.trip?.targetArrivalTime ||
            b.promisedPickupTime ||
            b.trip?.departureTime ||
            b.bookedAt ||
            new Date().toISOString(),
          status: b.status,
        };
      });
    } catch {
      return [];
    }
  },

  /** Lấy chuyến đang diễn ra hoặc sắp tới gần nhất của hành khách */
  getActiveTrip: async (): Promise<ActiveTrip | null> => {
    try {
      const res = await api.get('/bookings/me');
      const bookings: any[] = Array.isArray(res.data?.data)
        ? res.data.data
        : Array.isArray(res.data)
        ? res.data
        : [];

      const candidates = bookings.filter(
        (b: any) =>
          (b.status === 'CONFIRMED' ||
            b.status === 'PICKED_UP' ||
            b.status === 'IN_TRANSIT') &&
          b.trip?.status !== 'COMPLETED' &&
          b.trip?.status !== 'CANCELLED',
      );

      if (candidates.length === 0) return null;

      // Ưu tiên chuyến đang chạy thực tế (`IN_PROGRESS` / `PICKED_UP`) trước chuyến sắp tới
      const active =
        candidates.find(
          (b: any) =>
            b.trip?.status === 'IN_PROGRESS' ||
            b.status === 'PICKED_UP' ||
            b.status === 'IN_TRANSIT',
        ) || candidates[0];

      const rawDriverName =
        active.trip?.driver?.user?.fullname || 'Tài xế SmartRide';
      const driverName = rawDriverName.replace(/\s*\([^)]*\)\s*/g, '').trim() || rawDriverName;
      const vehicle = active.trip?.vehicle;
      const vehicleName = vehicle
        ? `${vehicle.brand} ${vehicle.model}`.trim()
        : 'Xe hợp đồng';
      const licensePlate = vehicle?.licensePlate || 'Đang cập nhật';

      const isPickedUp =
        active.status === 'PICKED_UP' || active.status === 'IN_TRANSIT';
      const isInProgress = active.trip?.status === 'IN_PROGRESS';
      const isFrozen = Boolean(
        active.trip?.isFrozen || active.promisedPickupTime,
      );

      const pickupIso =
        active.promisedPickupTime ||
        active.estimatedPickupTime ||
        active.trip?.departureTime;
      const targetArrivalIso =
        active.trip?.targetArrivalTime ||
        active.estimatedDropoffTime ||
        active.trip?.estimatedArrival;

      const depMs = pickupIso ? new Date(pickupIso).getTime() : Date.now();
      const diffMin = Math.max(1, Math.round((depMs - Date.now()) / 60000));

      return {
        id: String(active.id),
        tripId: String(active.trip?.id || active.tripId || ''),
        driverName,
        driverAvatar: active.trip?.driver?.user?.avatarUrl || undefined,
        vehicleName,
        licensePlate,
        etaMinutes: isInProgress ? Math.min(diffMin, 90) : diffMin,
        origin: cleanCityLabel(
          active.pickupAddress || active.trip?.originAddress,
        ),
        destination: cleanCityLabel(
          active.dropoffAddress || active.trip?.destinationAddress,
        ),
        isFrozen,
        isPickedUp,
        departureTimeIso: pickupIso || undefined,
        targetArrivalTimeIso: targetArrivalIso || undefined,
        status: isPickedUp
          ? 'PICKED_UP'
          : isInProgress
          ? 'IN_PROGRESS'
          : 'UPCOMING',
      };
    } catch {
      return null;
    }
  },

  /** Lấy danh sách banner ưu đãi & tiện ích hệ thống */
  getPromotions: async (): Promise<Promotion[]> => {
    return [
      {
        id: 'promo-1',
        badge: 'TIẾT KIỆM -40%',
        iconType: 'discount',
        title: 'Đi chung liên tỉnh\ntiết kiệm đến 40%',
        description:
          'Chia sẻ chi phí cùng hành khách cùng tuyến, đón trả tận nơi tiện lợi',
        discountPercent: 40,
        ctaText: 'Tìm chuyến ngay',
        validUntil: '31/12/2026',
        gradient: ['#00897B', '#00C896'],
      },
      {
        id: 'promo-2',
        badge: 'CAM KẾT GIỜ ĐẾN',
        iconType: 'clock',
        title: 'Chốt giờ đón chuẩn\ntrước 24 giờ khởi hành',
        description:
          'Xác nhận vé tức thì, theo dõi xe đón trực tiếp cùng tài xế đã xác minh',
        ctaText: 'Đặt vé ngay',
        validUntil: '31/12/2026',
        gradient: ['#0369A1', '#0EA5E9'],
      },
      {
        id: 'promo-3',
        badge: 'TIỆN ÍCH GIA ĐÌNH',
        iconType: 'users',
        title: 'Đặt hộ người thân\nan tâm từng chặng đường',
        description:
          'Đặt chỗ nhanh cho người thân và theo dõi thời gian xe đón trực tiếp',
        ctaText: 'Đặt hộ ngay',
        validUntil: '31/12/2026',
        gradient: ['#EA580C', '#F59E0B'],
      },
    ];
  },
};
