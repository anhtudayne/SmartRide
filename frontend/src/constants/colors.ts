/**
 * SmartRide Design System — Color Tokens
 *
 * Primary: Emerald Teal (#00B37D) — Brand color, hài hòa với animation
 * Secondary: Navy (#1A1D2E) — Dark backgrounds, text contrast
 *
 * Bảng màu lấy cảm hứng từ tông xanh ngọc lục bảo (Emerald/Teal)
 * của các Lottie animation: car_loading, Map_Route, security_shield
 */

export const Colors = {
  // ─── Primary (Emerald Teal) ───
  primary: {
    50: '#E6F9F2',
    100: '#B3EDDA',
    200: '#80E1C3',
    300: '#4DD5AB',
    400: '#26CC99',
    500: '#00B37D', // ⭐ Main brand color
    600: '#009A6B',
    700: '#008055', // Deep emerald
    800: '#006644',
    900: '#004D33',
  },

  // ─── Secondary (Navy) ───
  secondary: {
    50: '#EEEEF2',
    100: '#D0D1DA',
    200: '#A1A3B5',
    300: '#727590',
    400: '#53567A',
    500: '#343864',
    600: '#272B52',
    700: '#1F2345',
    800: '#1A1D2E', // ⭐ Dark background
    900: '#12141F',
  },

  // ─── Neutral (Grays) ───
  neutral: {
    0: '#FFFFFF',
    50: '#FAFAFA',
    100: '#F5F5F5',
    200: '#EEEEEE',
    300: '#E0E0E0',
    400: '#BDBDBD',
    500: '#9E9E9E',
    600: '#757575',
    700: '#616161',
    800: '#424242',
    900: '#212121',
  },

  // ─── Semantic ───
  success: {
    light: '#E8F5E9',
    main: '#4CAF50',
    dark: '#2E7D32',
  },
  error: {
    light: '#FFEBEE',
    main: '#F44336',
    dark: '#C62828',
  },
  warning: {
    light: '#FFF8E1',
    main: '#FF9800',
    dark: '#E65100',
  },
  info: {
    light: '#E3F2FD',
    main: '#2196F3',
    dark: '#1565C0',
  },

  // ─── Special ───
  rating: '#FFC107',
  ratingEmpty: '#E0E0E0',
  overlay: 'rgba(0,0,0,0.5)',
  overlayLight: 'rgba(0,0,0,0.3)',

  // ─── Map ───
  map: {
    route: '#00B37D',
    routeAlt: '#9E9E9E',
    pickup: '#00B37D',
    dropoff: '#F44336',
    driver: '#1A1D2E',
    meeting: '#FF9800',
    currentLocation: '#4285F4',
  },

  // ─── Skeleton ───
  skeleton: {
    base: '#E0E0E0',
    highlight: '#F5F5F5',
  },

  // ─── Status Badge Backgrounds ───
  status: {
    active: { bg: '#E8F5E9', text: '#2E7D32' },
    inProgress: { bg: '#E3F2FD', text: '#1565C0' },
    completed: { bg: '#F5F5F5', text: '#616161' },
    cancelled: { bg: '#FFEBEE', text: '#C62828' },
    pending: { bg: '#FFF8E1', text: '#E65100' },
    bestMatch: { bg: '#E6F9F2', text: '#008055' },
  },
} as const;

// Shorthand helpers
export const BRAND_COLOR = Colors.primary[500];
export const DARK_BG = Colors.secondary[800];
export const TEXT_PRIMARY = Colors.neutral[900];
export const TEXT_SECONDARY = Colors.neutral[600];
export const TEXT_DISABLED = Colors.neutral[400];
export const BACKGROUND = Colors.neutral[0];
export const BACKGROUND_SECONDARY = Colors.neutral[50];
export const BORDER_COLOR = Colors.neutral[300];
export const BORDER_LIGHT = Colors.neutral[200];
