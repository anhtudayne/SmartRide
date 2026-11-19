/**
 * SmartRide Design System — Typography Tokens
 *
 * Font: Inter
 * Fixed Scale:
 * - Display:  28px / 700 / lh 36
 * - Title:    20px / 600 / lh 28
 * - Subtitle: 16px / 600 / lh 24
 * - Body:     14px / 400 / lh 20
 * - Button:   15px / 600 / lh 22
 * - Caption:  12px / 400 / lh 16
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
  display: 28,
  title: 20,
  subtitle: 16,
  body: 14,
  button: 15,
  caption: 12,

  // Backward compatibility aliases
  h1: 28,
  h2: 24,
  h3: 20,
  h4: 18,
  bodyLg: 16,
  bodyMd: 14,
  bodySm: 12,
  overline: 10,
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
  display: 36,
  title: 28,
  subtitle: 24,
  body: 20,
  button: 22,
  caption: 16,

  // Backward compatibility aliases
  h1: 36,
  h2: 32,
  h3: 28,
  h4: 24,
  bodyLg: 24,
  bodyMd: 20,
  bodySm: 16,
  overline: 14,
} as const;

// ─── Pre-built Typography Styles (Design Tokens) ───
export const Typography: Record<string, TextStyle> = {
  display: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.display,
    lineHeight: LineHeight.display,
  },
  title: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.title,
    lineHeight: LineHeight.title,
  },
  subtitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.subtitle,
    lineHeight: LineHeight.subtitle,
  },
  body: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.body,
    lineHeight: LineHeight.body,
  },
  bodyMedium: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.body,
    lineHeight: LineHeight.body,
  },
  button: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.button,
    lineHeight: LineHeight.button,
  },
  caption: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    lineHeight: LineHeight.caption,
  },
  captionMedium: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    lineHeight: LineHeight.caption,
  },

  // Backward compatibility
  h1: {
    fontFamily: FontFamily.bold,
    fontSize: 28,
    lineHeight: 36,
  },
  h2: {
    fontFamily: FontFamily.semiBold,
    fontSize: 24,
    lineHeight: 32,
  },
  h3: {
    fontFamily: FontFamily.semiBold,
    fontSize: 20,
    lineHeight: 28,
  },
  h4: {
    fontFamily: FontFamily.semiBold,
    fontSize: 18,
    lineHeight: 24,
  },
  bodyLg: {
    fontFamily: FontFamily.regular,
    fontSize: 16,
    lineHeight: 24,
  },
  bodyMd: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  bodySm: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  label: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
    lineHeight: 20,
  },
};
