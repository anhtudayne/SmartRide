/**
 * SmartRide Design System — Spacing & Layout Tokens
 *
 * Base unit: 4px — tất cả spacing là bội số của 4
 */

// ─── Spacing Scale ───
export const Spacing = {
  /** 4px — Icon-text gap, inline elements */
  xs: 4,
  /** 8px — Padding chip, gap icon-label */
  sm: 8,
  /** 12px — Input padding, component internal */
  md: 12,
  /** 16px — Standard spacing, card padding, section gap */
  base: 16,
  /** 20px — Group gap */
  lg: 20,
  /** 24px — Screen horizontal padding */
  xl: 24,
  /** 32px — Section gap large */
  '2xl': 32,
  /** 40px — Screen top/bottom padding */
  '3xl': 40,
  /** 48px — Hero section spacing */
  '4xl': 48,
  /** 64px — Splash screen spacing */
  '5xl': 64,
} as const;

// ─── Border Radius ───
export const Radius = {
  /** 4px — Chip, tag, small badge */
  xs: 4,
  /** 8px — Input fields, small cards */
  sm: 8,
  /** 12px — Cards, buttons */
  md: 12,
  /** 16px — Large cards, modals */
  lg: 16,
  /** 20px — Bottom sheet top corners */
  xl: 20,
  /** 24px — Large modals, onboarding cards */
  '2xl': 24,
  /** 9999px — Avatar, FAB, pill buttons, badges */
  full: 9999,
} as const;

// ─── Icon Sizes ───
export const IconSize = {
  /** 16px — Inline icons */
  xs: 16,
  /** 20px — List item icons, form icons */
  sm: 20,
  /** 24px — Tab bar, navigation, actions */
  md: 24,
  /** 32px — Feature icons */
  lg: 32,
  /** 48px — Large feature icons */
  xl: 48,
  /** 64px — Illustration icons */
  '2xl': 64,
} as const;

// ─── Component Heights ───
export const ComponentHeight = {
  /** 36px — Small button */
  buttonSm: 36,
  /** 48px — Medium button */
  buttonMd: 48,
  /** 56px — Large button, input field */
  buttonLg: 56,
  /** 56px — Input field height */
  input: 56,
  /** 60px — Bottom tab bar (+ safe area) */
  tabBar: 60,
  /** 24px — Status badge */
  badge: 24,
  /** 40px — Avatar small */
  avatarSm: 40,
  /** 48px — Avatar medium */
  avatarMd: 48,
  /** 56px — Avatar large */
  avatarLg: 56,
  /** 64px — Avatar extra large */
  avatarXl: 64,
} as const;

// ─── Screen Layout ───
export const Layout = {
  /** Horizontal padding cho mọi screen */
  screenPaddingH: Spacing.xl, // 24px
  /** Top padding cho screen content */
  screenPaddingTop: Spacing['3xl'], // 40px
  /** Gap giữa các items trong list */
  listGap: Spacing.base, // 16px
  /** Gap giữa các sections */
  sectionGap: Spacing['2xl'], // 32px
  /** Card padding */
  cardPadding: Spacing.base, // 16px
  /** Card internal gap */
  cardGap: Spacing.md, // 12px
} as const;
