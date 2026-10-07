/**
 * SmartRide Design System — Typography Tokens
 *
 * Font: Inter (Google Font) — modern, dễ đọc trên mobile, hỗ trợ tiếng Việt
 * Scale: 10 size levels từ overline (10px) đến display (32px)
 */

import { TextStyle } from 'react-native';

// ─── Font Family ───
export const FontFamily = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

// ─── Font Size Scale ───
export const FontSize = {
  display: 32,
  h1: 28,
  h2: 24,
  h3: 20,
  h4: 18,
  bodyLg: 16,
  bodyMd: 14,
  bodySm: 12,
  caption: 11,
  overline: 10,

  // Convenience aliases
  xs: 12,
  sm: 14,
  base: 16,
  lg: 18,
  xl: 20,
  '2xl': 24,
  '3xl': 28,
  '4xl': 32,
} as const;

// ─── Line Height Scale ───
export const LineHeight = {
  display: 40,
  h1: 36,
  h2: 32,
  h3: 28,
  h4: 24,
  bodyLg: 24,
  bodyMd: 20,
  bodySm: 16,
  caption: 14,
  overline: 14,
} as const;

// ─── Pre-built Typography Styles ───
export const Typography: Record<string, TextStyle> = {
  display: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.display,
    lineHeight: LineHeight.display,
  },
  h1: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h1,
    lineHeight: LineHeight.h1,
  },
  h2: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.h2,
    lineHeight: LineHeight.h2,
  },
  h3: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.h3,
    lineHeight: LineHeight.h3,
  },
  h4: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.h4,
    lineHeight: LineHeight.h4,
  },
  bodyLg: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyLg,
    lineHeight: LineHeight.bodyLg,
  },
  bodyMd: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    lineHeight: LineHeight.bodyMd,
  },
  bodySm: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    lineHeight: LineHeight.bodySm,
  },
  label: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    lineHeight: LineHeight.bodyMd,
  },
  button: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyLg,
    lineHeight: LineHeight.bodyLg,
  },
  caption: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    lineHeight: LineHeight.caption,
  },
  overline: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.overline,
    lineHeight: LineHeight.overline,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
} as const;
