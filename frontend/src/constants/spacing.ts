/**
 * SmartRide Design System — Spacing & Layout Tokens
 *
 * 8pt Grid System: 4, 8, 12, 16, 24, 32
 * Screen Margin: 16
 * Crisp Modern Radius: Card 12, Input 10, Button 10-12, Chip 8, BottomSheet 16
 */

// ─── Spacing Scale (8pt Grid) ───
export const Spacing = {
  /** 4px — Micro spacing, inline icon-text gap */
  xs: 4,
  /** 8px — Compact spacing, chip padding, element gap */
  sm: 8,
  /** 12px — Medium spacing, input padding, card gap */
  md: 12,
  /** 16px — Standard margin & padding (Screen margin, Card padding) */
  base: 16,
  /** 20px — Intermediate group gap */
  lg: 20,
  /** 24px — Major section gap */
  xl: 24,
  /** 32px — Large section spacing */
  '2xl': 32,
  /** 40px — Screen top/bottom padding */
  '3xl': 40,
  /** 48px — Hero spacing */
  '4xl': 48,
  /** 64px — Splash spacing */
  '5xl': 64,
} as const;

// ─── Border Radius (Crisp & Squared Design) ───
export const Radius = {
  /** 4px — Tag nhỏ */
  xs: 4,
  /** 8px — Status chip, badge, tag */
  sm: 8,
  chip: 8,
  /** 10px — Input field, secondary button */
  input: 10,
  button: 10,
  /** 12px — Standard Card, Primary Button */
  md: 12,
  card: 12,
  buttonLg: 12,
  /** 16px — Modal, Bottom Sheet top corners, large card */
  lg: 16,
  bottomSheet: 16,
  modal: 16,
  /** 20px — Hero cards */
  xl: 20,
  /** 24px — Onboarding elements */
  '2xl': 24,
  /** Avatar / Circle only (KHÔNG dùng pill cho nút bấm chính) */
  full: 9999,
  avatar: 9999,
} as const;

// ─── Icon Sizes ───
export const IconSize = {
  /** 16px — Inline small */
  xs: 16,
  /** 20px — List icons, input icons */
  sm: 20,
  /** 24px — Tab bar, navigation, action buttons */
  md: 24,
  /** 28px — Major indicators */
  lg: 28,
  /** 32px — Feature icons */
  xl: 32,
  /** 48px — Large feature icons */
  '2xl': 48,
} as const;

// ─── Component Dimensions ───
export const ComponentHeight = {
  buttonSm: 36,
  buttonMd: 44,
  buttonLg: 48, // Standard primary action button
  input: 48,
  tabBar: 60,
  badge: 24,
  avatarSm: 36,
  avatarMd: 44,
  avatarLg: 52,
  avatarXl: 64,
} as const;

// ─── Screen Layout Defaults ───
export const Layout = {
  screenPaddingH: Spacing.base, // 16px
  cardPadding: Spacing.base,     // 16px
  listGap: Spacing.md,           // 12px
  sectionGap: Spacing.xl,        // 24px
  bottomPadding: 80,             // Safe bottom space above fixed TabBar
} as const;
