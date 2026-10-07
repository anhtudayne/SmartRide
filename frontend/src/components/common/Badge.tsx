/**
 * SmartRide — Badge Component
 *
 * Status badges / tags with semantic colors
 */

import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { Colors } from '@/constants/colors';
import { FontFamily, FontSize, LineHeight } from '@/constants/typography';
import { Radius, Spacing, ComponentHeight } from '@/constants/spacing';

type BadgeVariant = 'active' | 'inProgress' | 'completed' | 'cancelled' | 'pending' | 'bestMatch';

interface BadgeProps {
  label: string;
  variant?: BadgeVariant;
  style?: ViewStyle;
}

const Badge = React.memo<BadgeProps>(({ label, variant = 'active', style }) => {
  const colorSet = Colors.status[variant];

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: colorSet.bg },
        style,
      ]}
    >
      <Text style={[styles.text, { color: colorSet.text }]}>{label}</Text>
    </View>
  );
});

Badge.displayName = 'Badge';

const styles = StyleSheet.create({
  badge: {
    height: ComponentHeight.badge,
    paddingHorizontal: 10,
    borderRadius: Radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.overline,
    lineHeight: LineHeight.overline,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});

export { Badge };
export type { BadgeProps, BadgeVariant };
