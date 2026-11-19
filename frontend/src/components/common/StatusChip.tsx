/**
 * SmartRide — StatusChip Component
 *
 * Chuẩn hoá chip trạng thái:
 * - Biến thể: success | warning | danger | info | neutral
 * - Chiều cao 24-28dp, chữ 12dp, bo góc 8dp (Radius.chip)
 * - Tông màu pastel nhẹ cho nền + màu đậm cho chữ/icon
 */

import React from 'react';
import { View, Text, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { Colors } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Radius, Spacing } from '@/constants/spacing';

export type ChipVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface StatusChipProps {
  label: string;
  variant?: ChipVariant;
  icon?: React.ReactNode;
  size?: 'sm' | 'md';
  style?: ViewStyle;
}

const variantStyles: Record<ChipVariant, { bg: string; text: string; border: string }> = {
  success: {
    bg: '#ECFDF5',
    text: '#065F46',
    border: '#A7F3D0',
  },
  warning: {
    bg: '#FFFBEB',
    text: '#92400E',
    border: '#FDE68A',
  },
  danger: {
    bg: '#FEF2F2',
    text: '#991B1B',
    border: '#FECACA',
  },
  info: {
    bg: '#EFF6FF',
    text: '#1E40AF',
    border: '#BFDBFE',
  },
  neutral: {
    bg: '#F1F5F9',
    text: '#475569',
    border: '#E2E8F0',
  },
};

export const StatusChip = React.memo<StatusChipProps>(({
  label,
  variant = 'neutral',
  icon,
  size = 'md',
  style,
}) => {
  const v = variantStyles[variant] || variantStyles.neutral;
  const isSm = size === 'sm';

  return (
    <View
      style={[
        styles.chip,
        {
          backgroundColor: v.bg,
          borderColor: v.border,
          height: isSm ? 24 : 28,
          paddingHorizontal: isSm ? Spacing.sm : Spacing.md,
        },
        style,
      ]}
    >
      {icon && <View style={styles.icon}>{icon}</View>}
      <Text style={[styles.text, { color: v.text, fontSize: isSm ? 11 : 12 }]}>{label}</Text>
    </View>
  );
});

StatusChip.displayName = 'StatusChip';

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.chip, // 8px
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  icon: {
    marginRight: 4,
  },
  text: {
    fontFamily: FontFamily.medium,
    fontWeight: '500',
  },
});
