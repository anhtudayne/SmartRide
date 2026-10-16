/**
 * SmartRide — App Configuration Constants
 *
 * Các hằng số cấu hình cho toàn bộ app
 */

// ─── Dev Mode ───
/** Khi true: onboarding luôn hiển thị, login không ghi nhớ */
export const IS_DEV_MODE = process.env.EXPO_PUBLIC_DEV_MODE === 'true';

// ─── API Configuration ───
export const API_CONFIG = {
  /** Base URL cho REST API — thay bằng URL thực khi kết nối backend */
  BASE_URL: process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api',

  /** WebSocket URL — thay bằng URL thực khi kết nối backend */
  WS_URL: process.env.EXPO_PUBLIC_WS_URL || 'http://localhost:3000',

  /** Request timeout (ms) */
  TIMEOUT: 15000,

  /** Số lần retry khi request fail */
  MAX_RETRIES: 3,
} as const;

// ─── Google Maps ───
export const MAPS_CONFIG = {
  /** Google Maps API Key — BẠN ĐIỀN VÀO ĐÂY */
  API_KEY: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || 'YOUR_GOOGLE_MAPS_API_KEY_HERE',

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

// ─── Google Sign-In ───
export const GOOGLE_SIGNIN_CONFIG = {
  /** Web Client ID — backend dùng để verify idToken */
  WEB_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
    '925885993806-8cf478cjvud3kqa52hkglhturt3kv5e8.apps.googleusercontent.com',

  /** Android Client ID */
  ANDROID_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
    '925885993806-urq8calurv5t2772qaqecudgjk53p6tr.apps.googleusercontent.com',

  /** iOS Client ID */
  IOS_CLIENT_ID:
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ||
    '925885993806-48hpohvbtquahil0kf8g394safehpne6.apps.googleusercontent.com',
} as const;


// ─── VietMap ───
export const VIETMAP_CONFIG = {
  /** Tilemap Key — hiển thị bản đồ (map tiles, styles) */
  TILEMAP_KEY: process.env.EXPO_PUBLIC_VIETMAP_TILEMAP_KEY || '',

  /** Default Key — REST API (Search, Geocoding, Routing, Matrix...) */
  API_KEY: process.env.EXPO_PUBLIC_VIETMAP_API_KEY || '',

  /** Style URL (sử dụng Tilemap Key) */
  get STYLE_URL() {
    return `https://maps.vietmap.vn/api/maps/light/styles.json?apikey=${this.TILEMAP_KEY}`;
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
  rideRequests: {
    all: ['ride-requests'] as const,
    myRequests: ['ride-requests', 'my'] as const,
  },
  driver: {
    statistics: ['driver', 'statistics'] as const,
    wallet: ['driver', 'wallet'] as const,
    walletTransactions: ['driver', 'wallet', 'transactions'] as const,
    vehicles: ['driver', 'vehicles'] as const,
  },
} as const;
