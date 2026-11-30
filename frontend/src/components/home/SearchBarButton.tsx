/**
 * SmartRide — Floating SearchBarButton Component
 *
 * Thẻ tìm kiếm nổi gối nhẹ lên đường cong của Header Gradient:
 * - Ô tìm kiếm chính với biểu tượng gradient & hiệu ứng spring khi nhấn
 * - Nút "Đặt hộ" tiện lợi bên phải
 * - Dãy chip gợi ý điểm đến nhanh cuộn ngang hiện đại
 */

import React from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MagnifyingGlass, MapPin, Users } from 'phosphor-react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { FontFamily } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';

const QUICK_DESTINATIONS = [
  'TP. Vũng Tàu',
  'TP. Đà Lạt',
  'Sân bay Tân Sơn Nhất',
  'TP. Phan Thiết',
  'TP. Cần Thơ',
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
    scale.value = withSpring(0.985, { damping: 16, stiffness: 260 });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 16, stiffness: 260 });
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
    <Animated.View
      entering={FadeInDown.duration(420).delay(80)}
      style={styles.wrapper}
    >
      <Animated.View style={[styles.card, animatedStyle]}>
        {/* Hàng trên: Ô bấm tìm kiếm + Nút Đặt hộ */}
        <View style={styles.topRow}>
          <Pressable
            onPress={handleMainPress}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            style={styles.searchTarget}
          >
            <LinearGradient
              colors={['#009EFD', '#00C896']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.searchIconBadge}
            >
              <MagnifyingGlass size={19} color="#FFFFFF" weight="bold" />
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text style={styles.titleText}>Bạn muốn đi tới đâu?</Text>
              <Text style={styles.subText} numberOfLines={1}>
                Tìm chuyến ghép liên tỉnh đón tận nơi
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={handleBookForOther}
            style={({ pressed }) => [
              styles.bookForOtherBtn,
              pressed && styles.bookForOtherPressed,
            ]}
            hitSlop={6}
          >
            <Users size={15} color="#047857" weight="fill" />
            <Text style={styles.bookForOtherText}>Đặt hộ</Text>
          </Pressable>
        </View>

        <View style={styles.divider} />

        {/* Hàng dưới: Điểm đến gợi ý nhanh */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}
        >
          {QUICK_DESTINATIONS.map((dest) => (
            <Pressable
              key={dest}
              onPress={() => handleDestinationSelect(dest)}
              style={({ pressed }) => [
                styles.chip,
                pressed && styles.chipPressed,
              ]}
            >
              <MapPin size={12} color="#059669" weight="fill" />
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
    paddingHorizontal: Spacing.base,
    marginTop: -38,
    marginBottom: 18,
    zIndex: 10,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingTop: 14,
    paddingBottom: 13,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 18,
    elevation: 6,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  searchTarget: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  searchIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleText: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  subText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  bookForOtherBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  bookForOtherPressed: {
    backgroundColor: '#D1FAE5',
    transform: [{ scale: 0.96 }],
  },
  bookForOtherText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#047857',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 11,
  },
  chipsScroll: {
    gap: 8,
    paddingRight: 4,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipPressed: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    transform: [{ scale: 0.97 }],
  },
  chipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#334155',
  },
});
