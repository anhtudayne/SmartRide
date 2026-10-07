/**
 * SmartRide — SearchBarButton Component (Harmonized Brand Style)
 *
 * Thanh tìm kiếm & chọn điểm đến phong cách Be nhưng màu sắc trung hòa,
 * đồng bộ hoàn toàn với Brand Emerald Teal (#00B37D) của toàn app:
 * - Card bo góc nhẹ nhàng, bóng mờ tinh tế
 * - Hàng trên:
 *   + Icon Pin xanh Emerald (#00B37D) trên nền tròn dịu mắt (#E6F9F2)
 *   + Tiêu đề "Bạn muốn đi tới đâu?" (nét rõ, hiện đại)
 *   + Nút capsule "Đặt hộ" (icon Users + text xanh ngọc hài hòa)
 * - Đường kẻ phân cách mỏng nhẹ
 * - Hàng dưới:
 *   + Dãy chips điểm đến nhanh cuộn ngang với nền neutral nhẹ, icon pin xanh ngọc
 */

import React from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { MapPin, Users } from 'phosphor-react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import * as Haptics from 'expo-haptics';

const QUICK_DESTINATIONS = [
  'Vinhomes Central Park',
  'Nhà Thờ Đức Bà',
  'Sân bay Tân Sơn Nhất',
  'Landmark 81',
  'Bến xe Miền Đông',
];

interface SearchBarButtonProps {
  onPress: () => void;
  onBookForOtherPress?: () => void;
  onQuickDestinationPress?: (destination: string) => void;
}

export default function SearchBarButton({
  onPress,
  onBookForOtherPress,
  onQuickDestinationPress,
}: SearchBarButtonProps) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    scale.value = withSpring(0.98, { damping: 15 });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 15 });
  };

  const handleMainPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  const handleBookForOther = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (onBookForOtherPress) {
      onBookForOtherPress();
    } else {
      onPress();
    }
  };

  const handleDestinationSelect = (dest: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (onQuickDestinationPress) {
      onQuickDestinationPress(dest);
    } else {
      onPress();
    }
  };

  return (
    <Animated.View entering={FadeInDown.duration(400).delay(200)} style={styles.wrapper}>
      <Animated.View style={[styles.card, animatedStyle]}>
        {/* ─── Hàng trên: Input & Nút "Đặt hộ" ─── */}
        <View style={styles.topRow}>
          {/* Ô bấm tìm kiếm */}
          <Pressable
            onPress={handleMainPress}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            style={styles.searchTarget}
          >
            <View style={styles.pinWrapper}>
              <MapPin size={18} color={BRAND_COLOR} weight="fill" />
            </View>
            <Text style={styles.titleText}>Bạn muốn đi tới đâu?</Text>
          </Pressable>

          {/* Nút "Đặt hộ" capsule đồng bộ tông Emerald */}
          <Pressable
            onPress={handleBookForOther}
            style={({ pressed }) => [
              styles.bookForOtherBtn,
              pressed && styles.bookForOtherPressed,
            ]}
            hitSlop={6}
          >
            <Users size={16} color={BRAND_COLOR} weight="fill" />
            <Text style={styles.bookForOtherText}>Đặt hộ</Text>
          </Pressable>
        </View>

        {/* ─── Đường kẻ phân cách ─── */}
        <View style={styles.divider} />

        {/* ─── Hàng dưới: Quick Destination Chips trung hòa ─── */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}
        >
          {QUICK_DESTINATIONS.map((dest, index) => (
            <Pressable
              key={index}
              onPress={() => handleDestinationSelect(dest)}
              style={({ pressed }) => [
                styles.chip,
                pressed && styles.chipPressed,
              ]}
            >
              <MapPin size={13} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.chipText} numberOfLines={1}>
                {dest}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.lg,
  },
  card: {
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    paddingTop: 14,
    paddingBottom: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Colors.neutral[200], // Viền mỏng nhẹ thanh lịch
    // Đổ bóng cực nhẹ, đè êm ái trên nền không bị nổi cộm cao
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
    overflow: 'hidden',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  searchTarget: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 2,
  },
  pinWrapper: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.primary[50], // Soft Emerald (#E6F9F2)
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 16,
    color: Colors.neutral[900],
    letterSpacing: -0.2,
  },
  bookForOtherBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.primary[50], // Soft Emerald
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.primary[100],
  },
  bookForOtherPressed: {
    backgroundColor: Colors.primary[100],
    transform: [{ scale: 0.96 }],
  },
  bookForOtherText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Colors.primary[700],
  },
  divider: {
    height: 1,
    backgroundColor: Colors.neutral[100],
    marginTop: 10,
    marginBottom: 10,
  },
  chipsScroll: {
    gap: 8,
    paddingRight: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.neutral[100], // Soft neutral
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  chipPressed: {
    backgroundColor: Colors.neutral[200],
    transform: [{ scale: 0.96 }],
  },
  chipText: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: Colors.neutral[800],
  },
});
