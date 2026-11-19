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
    paddingHorizontal: Spacing.base, // 16px chuẩn
    marginBottom: Spacing.base,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.card, // 12px vuông vức
    paddingTop: 12,
    paddingBottom: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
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
    borderRadius: Radius.chip, // 8px
    backgroundColor: '#E6F9F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 16,
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  bookForOtherBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.chip, // 8px
    borderWidth: 1,
    borderColor: '#B3EDDA',
  },
  bookForOtherPressed: {
    backgroundColor: '#B3EDDA',
  },
  bookForOtherText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#008055',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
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
    backgroundColor: '#F8FAF9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.chip, // 8px
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipPressed: {
    backgroundColor: '#E6F9F2',
  },
  chipText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#334155',
  },
});
