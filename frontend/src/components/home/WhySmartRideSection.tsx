/**
 * SmartRide — WhySmartRideSection Component
 *
 * 3 feature cards: Tiết kiệm, Nhanh chóng, An toàn.
 */

import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { CurrencyCircleDollar, Lightning, ShieldCheck } from 'phosphor-react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';

const FEATURES = [
  {
    icon: CurrencyCircleDollar,
    title: 'Tiết kiệm',
    description: 'Chi phí thấp hơn 40% so với xe khách truyền thống',
    color: Colors.primary[500],
    bg: Colors.primary[50],
  },
  {
    icon: Lightning,
    title: 'Nhanh chóng',
    description: 'Ghép chuyến tự động, đặt xe chỉ trong 30 giây',
    color: Colors.warning.dark,
    bg: Colors.warning.light,
  },
  {
    icon: ShieldCheck,
    title: 'An toàn',
    description: 'Xác minh tài xế, theo dõi GPS, chia sẻ hành trình',
    color: Colors.info.dark,
    bg: Colors.info.light,
  },
];

export default function WhySmartRideSection() {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.scrollContent}
    >
      {FEATURES.map((feature, index) => {
        const IconComponent = feature.icon;
        return (
          <Animated.View
            key={index}
            entering={FadeInUp.duration(500).delay(index * 120 + 500)}
            style={styles.card}
          >
            <View style={[styles.iconContainer, { backgroundColor: feature.bg }]}>
              <IconComponent size={28} color={feature.color} weight="duotone" />
            </View>
            <Text style={styles.featureTitle}>{feature.title}</Text>
            <Text style={styles.featureDesc}>{feature.description}</Text>
          </Animated.View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    gap: Spacing.md,
  },
  card: {
    width: 160,
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    gap: Spacing.sm,
    ...Shadows.sm,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[900],
  },
  featureDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
    lineHeight: 16,
  },
});
