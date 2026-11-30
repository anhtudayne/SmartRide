/**
 * SmartRide — Modern PopularRouteCard Component
 *
 * Thẻ tuyến phổ biến nền sáng hiện đại, hài hoà với ngôn ngữ thiết kế SmartRide:
 * - Biểu tượng địa danh vector sắc nét trên nền gradient bo góc (thay emoji và thẻ đen nặng nề cũ)
 * - Hiển thị rõ điểm đi -> điểm đến, giá khởi điểm nổi bật và số chuyến đang mở
 * - Hiệu ứng spring mượt khi nhấn
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Mountains,
  SunHorizon,
  Buildings,
  ArrowRight,
  Car,
} from 'phosphor-react-native';
import Animated, {
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { FontFamily } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { formatCurrency } from '@/utils/formatters';
import type { PopularRoute } from '@/types/notification.types';

interface PopularRouteCardProps {
  route: PopularRoute;
  index: number;
  onPress?: (route: PopularRoute) => void;
}

function getRouteTheme(route: PopularRoute): {
  colors: [string, string];
  Icon: typeof Mountains;
} {
  const hint = route.imageHint;
  if (hint === 'mountain' || route.emoji === '🏔️') {
    return { colors: ['#059669', '#14B8A6'], Icon: Mountains };
  }
  if (hint === 'beach' || route.emoji === '🏖️') {
    return { colors: ['#0284C7', '#38BDF8'], Icon: SunHorizon };
  }
  return { colors: ['#0F766E', '#0EA5A4'], Icon: Buildings };
}

export default function PopularRouteCard({
  route,
  index,
  onPress,
}: PopularRouteCardProps) {
  const scale = useSharedValue(1);
  const { colors, Icon } = getRouteTheme(route);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      entering={FadeInUp.duration(400).delay(Math.min(index, 5) * 70 + 180)}
      style={styles.wrapper}
    >
      <Animated.View style={animStyle}>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            onPress?.(route);
          }}
          onPressIn={() => {
            scale.value = withSpring(0.98, { damping: 16 });
          }}
          onPressOut={() => {
            scale.value = withSpring(1, { damping: 16 });
          }}
          style={styles.card}
        >
          {/* Biểu tượng tuyến gradient bo góc */}
          <LinearGradient
            colors={colors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iconBox}
          >
            <Icon size={24} color="#FFFFFF" weight="duotone" />
          </LinearGradient>

          {/* Thông tin tuyến */}
          <View style={styles.infoCol}>
            <View style={styles.routeTitleRow}>
              <Text style={styles.cityText} numberOfLines={1}>
                {route.origin}
              </Text>
              <ArrowRight size={13} color="#059669" weight="bold" />
              <Text style={styles.cityText} numberOfLines={1}>
                {route.destination}
              </Text>
            </View>

            <View style={styles.metaRow}>
              <View style={styles.priceBadge}>
                <Text style={styles.priceText}>
                  Từ {formatCurrency(route.minPrice)}
                </Text>
              </View>

              <View style={styles.tripCountWrap}>
                <Car size={12} color="#64748B" weight="duotone" />
                <Text style={styles.tripCountText}>
                  {route.tripCount} chuyến
                </Text>
              </View>
            </View>
          </View>

          {/* Nút mũi tên tròn nhẹ */}
          <View style={styles.chevronCircle}>
            <ArrowRight size={15} color="#047857" weight="bold" />
          </View>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: Spacing.base,
    marginBottom: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  routeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  cityText: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#0F172A',
    flexShrink: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  priceBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  priceText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#059669',
  },
  tripCountWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tripCountText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#64748B',
  },
  chevronCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
