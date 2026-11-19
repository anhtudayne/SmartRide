/**
 * SmartRide Design System — Color Tokens
 *
 * Primary: Emerald Teal (#00B37D) — Brand color
 * Secondary: Navy (#1A1D2E) — Dark elements
 * Background: Mint Tint (#F8FAF9) — Crisp, light, modern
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

  // ─── Neutral (Grays / Slates) ───
  neutral: {
    0: '#FFFFFF',
    50: '#F8FAF9', // Off-white / mint tint
    100: '#F1F5F9',
    200: '#E2E8F0',
    300: '#CBD5E1',
    400: '#94A3B8',
    500: '#64748B',
    600: '#475569',
    700: '#334155',
    800: '#1E293B',
    900: '#0F172A',
  },

  // ─── Semantic ───
  success: {
    light: '#ECFDF5',
    main: '#10B981',
    dark: '#065F46',
  },
  error: {
    light: '#FEF2F2',
    main: '#EF4444',
    dark: '#991B1B',
  },
  warning: {
    light: '#FFFBEB',
    main: '#F59E0B',
    dark: '#92400E',
  },
  info: {
    light: '#EFF6FF',
    main: '#3B82F6',
    dark: '#1E40AF',
  },

  // ─── Special ───
  rating: '#F59E0B',
  ratingEmpty: '#CBD5E1',
  overlay: 'rgba(15, 23, 42, 0.45)',
  overlayLight: 'rgba(15, 23, 42, 0.2)',

  // ─── Emerald Dark Gradient (cho Card Ví đối tác) ───
  partnerCardGradient: ['#064E3B', '#047857'] as const,

  // ─── Map ───
  map: {
    route: '#00B37D',
    routeAlt: '#94A3B8',
    pickup: '#00B37D',
    dropoff: '#EF4444',
    driver: '#0F172A',
    meeting: '#F59E0B',
    currentLocation: '#3B82F6',
  },

  // ─── Skeleton ───
  skeleton: {
    base: '#E2E8F0',
    highlight: '#F1F5F9',
  },

  // ─── Status Badge Backgrounds ───
  status: {
    active: { bg: '#ECFDF5', text: '#065F46' },
    inProgress: { bg: '#EFF6FF', text: '#1E40AF' },
    completed: { bg: '#F1F5F9', text: '#475569' },
    cancelled: { bg: '#FEF2F2', text: '#991B1B' },
    pending: { bg: '#FFFBEB', text: '#92400E' },
    bestMatch: { bg: '#E6F9F2', text: '#008055' },
  },
} as const;

// ─── Design System Shorthand Tokens (Single Source of Truth) ───
export const BRAND_COLOR = Colors.primary[500]; // #00B37D
export const BRAND_DARK = Colors.primary[700];  // #008055
export const BRAND_SOFT = Colors.primary[50];   // #E6F9F2
export const DARK_BG = Colors.secondary[800];   // #1A1D2E

export const TEXT_PRIMARY = Colors.neutral[900];   // #0F172A
export const TEXT_SECONDARY = Colors.neutral[500]; // #64748B
export const TEXT_DISABLED = Colors.neutral[400];  // #94A3B8

export const BACKGROUND = Colors.neutral[50];     // #F8FAF9 (nền mint rất nhẹ)
export const SURFACE = Colors.neutral[0];         // #FFFFFF (nền card/sheet)
export const BACKGROUND_SECONDARY = '#F1F5F9';
export const BORDER_COLOR = Colors.neutral[200];  // #E2E8F0 (viền 1px chuẩn)
export const BORDER_LIGHT = Colors.neutral[100];  // #F1F5F9
