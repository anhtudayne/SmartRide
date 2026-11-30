/**
 * SmartRide — ActiveTripCard Component
 *
 * Hiển thị thẻ chuyến đi đang chạy hoặc sắp tới gần nhất của Hành khách:
 * - IN_PROGRESS: hiệu ứng nhịp thở radar xanh + nút Theo dõi trực tiếp
 * - PICKED_UP: thẻ xanh xác nhận Đã lên xe
 * - UPCOMING: hiển thị ngày giờ đi & cam kết đến đích rõ ràng (không hiện giả "Còn 120 phút")
 */

import React, { useEffect } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  CarSimple,
  ArrowRight,
  Clock,
  CheckCircle,
  CalendarBlank,
} from 'phosphor-react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  withSpring,
  Easing,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { FontFamily } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import type { ActiveTrip } from '@/types/notification.types';

interface ActiveTripCardProps {
  trip: ActiveTrip;
  onPress: () => void;
}

function formatShortVNDateTime(isoStr?: string): { date: string; time: string } | null {
  if (!isoStr) return null;
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const dd = parts.find((p) => p.type === 'day')?.value ?? '01';
    const MM = parts.find((p) => p.type === 'month')?.value ?? '01';
    const hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return { date: `${dd}/${MM}`, time: `${hh}:${mm}` };
  } catch {
    const vn = new Date(d.getTime() + 7 * 3600 * 1000);
    return {
      date: `${String(vn.getUTCDate()).padStart(2, '0')}/${String(vn.getUTCMonth() + 1).padStart(2, '0')}`,
      time: `${String(vn.getUTCHours()).padStart(2, '0')}:${String(vn.getUTCMinutes()).padStart(2, '0')}`,
    };
  }
}

export default function ActiveTripCard({ trip, onPress }: ActiveTripCardProps) {
  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(0.75);
  const pressScale = useSharedValue(1);

  const isLiveEnRoute =
    trip.status === 'IN_PROGRESS' || trip.status === 'DRIVER_ARRIVING';
  const isPickedUp = trip.status === 'PICKED_UP' || trip.isPickedUp;

  useEffect(() => {
    if (!isLiveEnRoute) return;
    pulseScale.value = withRepeat(
      withTiming(1.9, { duration: 1400, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
    pulseOpacity.value = withRepeat(
      withTiming(0, { duration: 1400, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
  }, [isLiveEnRoute, pulseScale, pulseOpacity]);

  const pulseRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
    opacity: pulseOpacity.value,
  }));

  const cardScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const arrivalInfo = formatShortVNDateTime(
    trip.targetArrivalTimeIso || trip.departureTimeIso,
  );

  const badgeText = isPickedUp
    ? 'Đã lên xe'
    : isLiveEnRoute
    ? 'Xe đang đến đón bạn'
    : trip.isFrozen
    ? 'Đã chốt giờ đón'
    : 'Chuyến đi sắp tới';

  const ctaLabel = isLiveEnRoute
    ? 'Theo dõi trực tiếp'
    : isPickedUp
    ? 'Xem hành trình'
    : 'Xem vé';

  return (
    <Animated.View
      entering={FadeInDown.duration(440).delay(140)}
      style={styles.wrapper}
    >
      <Animated.View style={cardScaleStyle}>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            onPress();
          }}
          onPressIn={() => {
            pressScale.value = withSpring(0.98, { damping: 16 });
          }}
          onPressOut={() => {
            pressScale.value = withSpring(1, { damping: 16 });
          }}
          style={[
            styles.card,
            isLiveEnRoute && styles.cardLive,
            isPickedUp && styles.cardPickedUp,
          ]}
        >
          {/* Thanh nhấn gradient mảnh phía trên thẻ */}
          <LinearGradient
            colors={
              isPickedUp
                ? ['#059669', '#10B981']
                : isLiveEnRoute
                ? ['#009EFD', '#2AF598']
                : ['#0284C7', '#14B8A6']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.topAccentBar}
          />

          <View style={styles.body}>
            {/* Hàng 1: Trạng thái + Biển số xe */}
            <View style={styles.headerRow}>
              <View
                style={[
                  styles.statusBadge,
                  isLiveEnRoute
                    ? styles.statusBadgeLive
                    : isPickedUp
                    ? styles.statusBadgePicked
                    : styles.statusBadgeUpcoming,
                ]}
              >
                {isLiveEnRoute ? (
                  <View style={styles.radarWrap}>
                    <Animated.View style={[styles.radarRing, pulseRingStyle]} />
                    <View style={styles.radarCore} />
                  </View>
                ) : isPickedUp ? (
                  <CheckCircle size={13} color="#059669" weight="fill" />
                ) : (
                  <CalendarBlank size={13} color="#0284C7" weight="fill" />
                )}
                <Text
                  style={[
                    styles.statusText,
                    !isLiveEnRoute && !isPickedUp && { color: '#0369A1' },
                  ]}
                >
                  {badgeText}
                </Text>
              </View>

              <View style={styles.plateChip}>
                <Text style={styles.plateText}>{trip.licensePlate}</Text>
              </View>
            </View>

            {/* Hàng 2: Tuyến đường & Tài xế */}
            <View style={styles.mainInfo}>
              {trip.origin && trip.destination ? (
                <Text style={styles.routeTitle} numberOfLines={1}>
                  {trip.origin} → {trip.destination}
                </Text>
              ) : null}

              <View style={styles.driverRow}>
                <CarSimple size={15} color="#64748B" weight="duotone" />
                <Text style={styles.driverText} numberOfLines={1}>
                  {trip.driverName} • {trip.vehicleName}
                </Text>
              </View>
            </View>

            {/* Hàng 3: Thời gian / CTA */}
            <View style={styles.footerRow}>
              <View style={styles.timeRow}>
                <Clock size={14} color="#047857" weight="bold" />
                <Text style={styles.timeText} numberOfLines={1}>
                  {isLiveEnRoute
                    ? 'Nhấn để xem vị trí xe đón'
                    : isPickedUp
                    ? arrivalInfo
                      ? `Cam kết đến đích ${arrivalInfo.time}`
                      : 'Xe đang di chuyển đến đích'
                    : arrivalInfo
                    ? `${arrivalInfo.date} • Đến đích ${arrivalInfo.time}`
                    : 'Đã xác nhận giữ chỗ'}
                </Text>
              </View>

              <View
                style={[
                  styles.ctaPill,
                  isLiveEnRoute && styles.ctaPillLive,
                ]}
              >
                <Text
                  style={[
                    styles.ctaText,
                    isLiveEnRoute && styles.ctaTextLive,
                  ]}
                >
                  {ctaLabel}
                </Text>
                <ArrowRight
                  size={13}
                  color={isLiveEnRoute ? '#FFFFFF' : '#047857'}
                  weight="bold"
                />
              </View>
            </View>
          </View>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: Spacing.base,
    marginBottom: 18,
  },
  card: {
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 12,
    elevation: 3,
  },
  cardLive: {
    borderColor: '#6EE7B7',
  },
  cardPickedUp: {
    borderColor: '#A7F3D0',
  },
  topAccentBar: {
    height: 4,
    width: '100%',
  },
  body: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 13,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  statusBadgeLive: {
    backgroundColor: '#ECFDF5',
  },
  statusBadgePicked: {
    backgroundColor: '#DCFCE7',
  },
  statusBadgeUpcoming: {
    backgroundColor: '#F0F9FF',
  },
  radarWrap: {
    width: 12,
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarRing: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
  },
  radarCore: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#059669',
  },
  statusText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#047857',
  },
  plateChip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.2,
    borderColor: '#334155',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  plateText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#0F172A',
    letterSpacing: 0.3,
  },
  mainInfo: {
    gap: 4,
  },
  routeTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  driverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  driverText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#64748B',
    flex: 1,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  timeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#334155',
    flexShrink: 1,
  },
  ctaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    flexShrink: 0,
  },
  ctaPillLive: {
    backgroundColor: '#059669',
  },
  ctaText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#047857',
  },
  ctaTextLive: {
    color: '#FFFFFF',
  },
});
