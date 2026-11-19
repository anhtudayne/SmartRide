/**
 * SmartRide — PopularRouteCard Component
 *
 * Card tuyến đường phổ biến với gradient overlay.
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { MapPin, CaretRight, RoadHorizon } from 'phosphor-react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { formatCurrency } from '@/utils/formatters';
import type { PopularRoute } from '@/types/notification.types';

interface PopularRouteCardProps {
  route: PopularRoute;
  index: number;
  onPress?: (route: PopularRoute) => void;
}

export default function PopularRouteCard({ route, index, onPress }: PopularRouteCardProps) {
  return (
    <Animated.View
      entering={FadeInUp.duration(500).delay(index * 100 + 300)}
      style={styles.wrapper}
    >
      <Pressable
        onPress={() => onPress?.(route)}
        style={({ pressed }) => [styles.container, pressed && styles.pressed]}
      >
        <LinearGradient
          colors={[Colors.secondary[800], Colors.secondary[600]]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.gradient}
        >
          {/* Emoji decoration */}
          <Text style={styles.emoji}>{route.emoji}</Text>

          {/* Route info */}
          <View style={styles.routeInfo}>
            <View style={styles.routeRow}>
              <MapPin size={18} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.routeText}>
                {route.origin}
                <Text style={styles.arrow}> → </Text>
                {route.destination}
              </Text>
            </View>

            <View style={styles.metaRow}>
              <Text style={styles.price}>
                Từ {formatCurrency(route.minPrice)}
              </Text>
              <View style={styles.dividerDot} />
              <View style={styles.tripCountRow}>
                <RoadHorizon size={14} color={Colors.neutral[400]} weight="regular" />
                <Text style={styles.tripCount}>{route.tripCount} chuyến</Text>
              </View>
            </View>
          </View>

          {/* Arrow */}
          <CaretRight size={20} color={Colors.neutral[400]} weight="bold" />
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: Spacing.base, // 16px chuẩn
    marginBottom: Spacing.md,
  },
  container: {
    borderRadius: Radius.card, // 12px
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    ...Shadows.subtle,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.95,
  },
  gradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.base,
    gap: Spacing.md,
    minHeight: 88,
  },
  emoji: {
    fontSize: 32,
    width: 48,
    textAlign: 'center',
  },
  routeInfo: {
    flex: 1,
    gap: 6,
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  routeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[0],
    flex: 1,
  },
  arrow: {
    color: BRAND_COLOR,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 26,
  },
  price: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: BRAND_COLOR,
  },
  dividerDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: Colors.neutral[500],
  },
  tripCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tripCount: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[400],
  },
});
