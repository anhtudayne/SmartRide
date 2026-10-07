/**
 * SmartRide — ActiveTripCard Component
 *
 * Card hiển thị chuyến đi đang hoạt động (nếu có).
 * Pulse glow effect + ETA countdown.
 */

import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { CarSimple, ArrowRight, Clock } from 'phosphor-react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import type { ActiveTrip } from '@/types/notification.types';

interface ActiveTripCardProps {
  trip: ActiveTrip;
  onPress: () => void;
}

export default function ActiveTripCard({ trip, onPress }: ActiveTripCardProps) {
  const [eta, setEta] = useState(trip.etaMinutes);
  const glowOpacity = useSharedValue(0.4);

  // Pulse glow animation
  useEffect(() => {
    glowOpacity.value = withRepeat(withTiming(1, { duration: 1500 }), -1, true);
  }, []);

  // ETA countdown
  useEffect(() => {
    const interval = setInterval(() => {
      setEta((prev) => (prev > 0 ? prev - 1 : 0));
    }, 60000); // mỗi phút
    return () => clearInterval(interval);
  }, []);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.value,
  }));

  return (
    <Animated.View entering={FadeInDown.duration(500).delay(300)} style={styles.wrapper}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.container, pressed && styles.pressed]}
      >
        {/* Glow border */}
        <Animated.View style={[styles.glowBorder, glowStyle]} />

        {/* Content */}
        <View style={styles.content}>
          <View style={styles.statusRow}>
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>
              {trip.status === 'DRIVER_ARRIVING' ? 'Tài xế đang đến đón bạn' : 'Đang di chuyển'}
            </Text>
          </View>

          <View style={styles.driverRow}>
            <CarSimple size={18} color={BRAND_COLOR} weight="fill" />
            <Text style={styles.driverInfo} numberOfLines={1}>
              {trip.driverName} • {trip.vehicleName} • {trip.licensePlate}
            </Text>
          </View>

          <View style={styles.bottomRow}>
            <View style={styles.etaRow}>
              <Clock size={16} color={BRAND_COLOR} weight="regular" />
              <Text style={styles.etaText}>
                Còn <Text style={styles.etaBold}>{eta} phút</Text>
              </Text>
            </View>
            <ArrowRight size={20} color={BRAND_COLOR} weight="bold" />
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.lg,
  },
  container: {
    borderRadius: Radius.lg,
    backgroundColor: Colors.neutral[0],
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(0, 179, 125, 0.15)',
    ...Shadows.sm,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
  glowBorder: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: BRAND_COLOR,
    borderTopLeftRadius: Radius.lg,
    borderBottomLeftRadius: Radius.lg,
  },
  content: {
    padding: Spacing.base,
    paddingLeft: Spacing.lg,
    gap: 10,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary[50], // Soft Emerald Pill Tag
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    alignSelf: 'flex-start',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: BRAND_COLOR,
  },
  statusText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: Colors.primary[800],
  },
  driverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  driverInfo: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
    flex: 1,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  etaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  etaText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
  etaBold: {
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
    fontSize: FontSize.bodyMd,
  },
});
