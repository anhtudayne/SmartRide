/**
 * SmartRide — App Configuration Constants
 *
 * Các hằng số cấu hình cho toàn bộ app
 */

import Constants from 'expo-constants';

// ─── Dev Mode ───
/** Khi true: onboarding luôn hiển thị, login không ghi nhớ */
export const IS_DEV_MODE = process.env.EXPO_PUBLIC_DEV_MODE === 'true';

const IPV4_REGEX = /^\d{1,3}(?:\.\d{1,3}){3}$/;

// Tự động phát hiện IP của máy tính chạy Metro để máy thật/simulator kết nối đúng
function resolveApiBaseUrl(): string {
  const metroHost = Constants.expoConfig?.hostUri?.split(':')[0];
  const envUrl = process.env.EXPO_PUBLIC_API_URL;

  if (__DEV__ && metroHost) {
    if (envUrl) {
      // Nếu envUrl có IP LAN cũ (bất kỳ dải IPv4 nào: 192.168.x.x, 10.x.x.x, 172.x.x.x, 21.x.x.x...)
      // khác với IP hiện tại của Metro, tự động sửa sang IP mới của Metro
      try {
        const parsed = new URL(envUrl);
        if (
          parsed.hostname === 'localhost' ||
          parsed.hostname === '127.0.0.1' ||
          (IPV4_REGEX.test(parsed.hostname) && parsed.hostname !== metroHost)
        ) {
          return `${parsed.protocol}//${metroHost}:${parsed.port || '3000'}${parsed.pathname}`;
        }
      } catch {
        // ignore
      }
      return envUrl;
    }
    return `http://${metroHost}:3000/api`;
  }

  return envUrl || 'http://localhost:3000/api';
}

function resolveWsUrl(): string {
  const metroHost = Constants.expoConfig?.hostUri?.split(':')[0];
  const envUrl = process.env.EXPO_PUBLIC_WS_URL;

  if (__DEV__ && metroHost) {
    if (envUrl) {
      try {
        const parsed = new URL(envUrl);
        if (
          parsed.hostname === 'localhost' ||
          parsed.hostname === '127.0.0.1' ||
          (IPV4_REGEX.test(parsed.hostname) && parsed.hostname !== metroHost)
        ) {
          return `${parsed.protocol}//${metroHost}:${parsed.port || '3000'}`;
        }
      } catch {
        // ignore
      }
      return envUrl;
    }
    return `http://${metroHost}:3000`;
  }

  return envUrl || 'http://localhost:3000';
}

// ─── API Configuration ───
export const API_CONFIG = {
  /** Base URL cho REST API — tự động nhận diện IP máy tính */
  BASE_URL: resolveApiBaseUrl(),

  /** WebSocket URL — tự động nhận diện IP máy tính */
  WS_URL: resolveWsUrl(),

  /** Request timeout (ms) — đủ thời gian chờ Render Staging khởi động lại khi ở trạng thái ngủ */
  TIMEOUT: 60000,

  /** Số lần retry khi request fail */
  MAX_RETRIES: 3,
} as const;

// ─── Google Maps ───
export const MAPS_CONFIG = {
  /** Google Maps API Key — nạp từ biến môi trường EXPO_PUBLIC_GOOGLE_MAPS_API_KEY */
  API_KEY: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '',

  /** Default region (TP. Hồ Chí Minh) */
  DEFAULT_REGION: {
    latitude: 10.7769,
    longitude: 106.7009,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  },

  /** Default zoom level */
  DEFAULT_ZOOM: 14,
} as const;

// ─── VietMap ───
export const VIETMAP_CONFIG = {
  /** Tilemap Key — hiển thị bản đồ (nạp từ EXPO_PUBLIC_VIETMAP_TILEMAP_KEY trong .env) */
  TILEMAP_KEY: process.env.EXPO_PUBLIC_VIETMAP_TILEMAP_KEY || '',

  /** Default Key — REST API (nạp từ EXPO_PUBLIC_VIETMAP_API_KEY trong .env) */
  API_KEY: process.env.EXPO_PUBLIC_VIETMAP_API_KEY || '',

  /** Style URL chuẩn chính thức theo Document của VietMap (Vector Street Map tm) */
  get STYLE_URL() {
    return `https://maps.vietmap.vn/maps/styles/tm/style.json?apikey=${this.TILEMAP_KEY}`;
  },

  /** Default center (TP. Hồ Chí Minh) — [lng, lat] format cho MapLibre */
  DEFAULT_CENTER: [106.7009, 10.7769] as [number, number],

  /** Default zoom */
  DEFAULT_ZOOM: 13,
} as const;

// ─── Storage Keys ───
export const STORAGE_KEYS = {
  ACCESS_TOKEN: 'smartride_access_token',
  REFRESH_TOKEN: 'smartride_refresh_token',
  USER_ID: 'smartride_user_id',
  USER_DATA: 'smartride_user_data',
  IS_ONBOARDED: 'smartride_is_onboarded',
  THEME: 'smartride_theme',
  RECENT_SEARCHES: 'smartride_recent_searches',
  DRAFT_TRIP: 'smartride_draft_trip',
} as const;

// ─── App Constants ───
export const APP_CONFIG = {
  APP_NAME: 'SmartRide',
  TAGLINE: 'Đi chung xe thông minh',
  VERSION: '1.0.0',

  /** Số kết quả tìm kiếm tối đa hiển thị */
  MAX_SEARCH_RESULTS: 6,

  /** Khoảng cách GPS update (ms) */
  LOCATION_UPDATE_INTERVAL: 3000,

  /** Thời gian OTP hết hạn (seconds) */
  OTP_EXPIRY_SECONDS: 60,

  /** Số sao đánh giá tối đa */
  MAX_RATING: 5,

  /** Số tuyến hoạt động tối đa cho driver */
  MAX_OPERATING_ROUTES: 3,

  /** Số hành khách tối đa có thể đặt */
  MAX_PASSENGER_COUNT: 10,
} as const;

// ─── Query Keys (TanStack Query) ───
export const QUERY_KEYS = {
  trips: {
    all: ['trips'] as const,
    search: (filters: Record<string, unknown>) => ['trips', 'search', filters] as const,
    detail: (id: number) => ['trips', id] as const,
    myTrips: (role: 'passenger' | 'driver') => ['trips', 'my', role] as const,
  },
  bookings: {
    all: ['bookings'] as const,
    detail: (id: number) => ['bookings', id] as const,
    active: ['bookings', 'active'] as const,
  },
  user: {
    profile: ['user', 'profile'] as const,
    notifications: ['user', 'notifications'] as const,
  },
  reviews: {
    byDriver: (driverId: number) => ['reviews', 'driver', driverId] as const,
  },
  driver: {
    statistics: ['driver', 'statistics'] as const,
    wallet: ['driver', 'wallet'] as const,
    walletTransactions: ['driver', 'wallet', 'transactions'] as const,
    vehicles: ['driver', 'vehicles'] as const,
  },
} as const;
