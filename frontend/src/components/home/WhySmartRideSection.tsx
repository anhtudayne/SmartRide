/**
 * SmartRide — WhySmartRideSection Component
 *
 * 3 thẻ ưu điểm tinh gọn, đồng bộ tông màu thương hiệu SmartRide.
 */

import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import {
  CurrencyCircleDollar,
  ClockCountdown,
  ShieldCheck,
} from 'phosphor-react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { FontFamily } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';

const FEATURES: Array<{
  icon: typeof CurrencyCircleDollar;
  title: string;
  description: string;
  colors: [string, string];
}> = [
  {
    icon: CurrencyCircleDollar,
    title: 'Tiết kiệm đến 40%',
    description: 'Chi phí tối ưu nhờ đi chung thông minh trên các tuyến liên tỉnh',
    colors: ['#059669', '#10B981'],
  },
  {
    icon: ClockCountdown,
    title: 'Chốt giờ trước 24h',
    description: 'Cam kết đúng giờ đến đích, theo dõi xe đón trực tiếp tiện lợi',
    colors: ['#0284C7', '#38BDF8'],
  },
  {
    icon: ShieldCheck,
    title: 'Tài xế xác minh',
    description: 'Đội ngũ đối tác kiểm duyệt hồ sơ rõ ràng và đánh giá minh bạch',
    colors: ['#0F766E', '#14B8A6'],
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
            key={feature.title}
            entering={FadeInUp.duration(400).delay(index * 90 + 280)}
            style={styles.card}
          >
            <LinearGradient
              colors={feature.colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.iconBox}
            >
              <IconComponent size={22} color="#FFFFFF" weight="duotone" />
            </LinearGradient>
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
    paddingHorizontal: Spacing.base,
    gap: 11,
  },
  card: {
    width: 172,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#0F172A',
  },
  featureDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#64748B',
    lineHeight: 16.5,
  },
});
