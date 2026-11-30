/**
 * SmartRide — SectionHeader Component
 *
 * Tiêu đề từng khu vực trên Trang Chủ (căn lề 16px đồng nhất).
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { ArrowRight } from 'phosphor-react-native';
import { FontFamily } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  actionText?: string;
  onAction?: () => void;
}

export default function SectionHeader({
  title,
  subtitle,
  actionText,
  onAction,
}: SectionHeaderProps) {
  return (
    <View style={styles.container}>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>

      {actionText && onAction ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [
            styles.action,
            pressed && styles.actionPressed,
          ]}
          hitSlop={8}
        >
          <Text style={styles.actionText}>{actionText}</Text>
          <ArrowRight size={13} color="#047857" weight="bold" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    marginBottom: 11,
    gap: 8,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  actionPressed: {
    backgroundColor: '#D1FAE5',
  },
  actionText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#047857',
  },
});
