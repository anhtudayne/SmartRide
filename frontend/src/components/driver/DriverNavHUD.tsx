/**
 * SmartRide — Driver Navigation Top HUD (Sprint 6 Task 6.10 — Google Maps Highway Sign Style)
 *
 * Thiết kế theo phong cách biển báo dẫn đường Google Maps (màu xanh lục đậm #0D6847
 * nổi trên nền bản đồ sáng của VietMap):
 * - Biểu tượng mũi tên hướng đi lớn bên trái kèm khoảng cách tới điểm rẽ/trạm kế tiếp
 * - Tiêu đề lớn hiển thị hành động chặng hiện tại (Đón khách / Trả khách / Về bến đích)
 *   kèm địa chỉ đường phố chi tiết
 * - Đồng hồ tốc độ (km/h) và nút mở dẫn đường giọng nói Google Maps / Apple Maps
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import {
  ArrowUp,
  NavigationArrow,
  MapPinLine,
  WifiHigh,
  WifiSlash,
} from 'phosphor-react-native';
import { FontFamily } from '@/constants/typography';
import { Shadows } from '@/constants/shadows';
import type { DriverRouteStop } from '@/services/driverService';

interface DriverNavHUDProps {
  topInset: number;
  speedKmh: number;
  isSocketConnected: boolean;
  nextStop: DriverRouteStop | null;
  distanceToNextMeters: number;
  etaTimeStr: string;
  onPressBack: () => void;
  onPressOpenExternalMap: () => void;
}

export function formatDistanceShort(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters < 1000) {
    return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export const DriverNavHUD = React.memo(function DriverNavHUD({
  topInset,
  speedKmh,
  isSocketConnected,
  nextStop,
  distanceToNextMeters,
  onPressOpenExternalMap,
}: DriverNavHUDProps) {
  const isArrivedAtStop = nextStop?.status === 'ARRIVED';
  const isNearStop = distanceToNextMeters > 0 && distanceToNextMeters <= 200;

  const primaryInstruction = !nextStop
    ? 'Đã hoàn tất lộ trình'
    : isArrivedAtStop
    ? `Đã đến điểm hẹn: ${nextStop.passengerName || 'Trạm dừng'}`
    : nextStop.stopType === 'PICKUP'
    ? `Đi đón: ${nextStop.passengerName || 'Hành khách'} (${nextStop.passengerCount || 1} ghế)`
    : nextStop.stopType === 'DROPOFF'
    ? `Đi trả: ${nextStop.passengerName || 'Hành khách'} (${nextStop.passengerCount || 1} ghế)`
    : `Đi về đích: ${nextStop.address}`;

  const secondaryRoadText = !nextStop
    ? 'Bấm "Kết thúc chuyến" bên dưới để hoàn tất'
    : nextStop.address || 'Đang dẫn đường trên tuyến chính';

  return (
    <View
      style={[styles.floatingWrapper, { top: Math.max(topInset + 6, 14) }]}
      pointerEvents="box-none"
    >
      {/* Biển báo dẫn đường xanh lá đậm chuẩn Google Maps Navigation */}
      <View
        style={[
          styles.highwaySignCard,
          isNearStop && styles.highwaySignApproaching,
        ]}
      >
        {/* Cột trái: Mũi tên chỉ hướng + Khoảng cách */}
        <View style={styles.directionColumn}>
          <View style={styles.arrowCircle}>
            <ArrowUp size={26} color="#FFFFFF" weight="bold" />
          </View>
          <Text style={styles.distanceUnderArrow}>
            {formatDistanceShort(distanceToNextMeters)}
          </Text>
        </View>

        {/* Cột giữa: Tên điểm dừng / Tên đường lớn */}
        <View style={styles.instructionColumn}>
          <Text style={styles.primaryTitle} numberOfLines={1}>
            {primaryInstruction}
          </Text>
          <Text style={styles.secondaryAddress} numberOfLines={2}>
            {secondaryRoadText}
          </Text>
        </View>

        {/* Cột phải: Nút mở Google Maps / Apple Maps dẫn đường giọng nói */}
        <Pressable
          onPress={onPressOpenExternalMap}
          style={styles.externalNavBtn}
          hitSlop={8}
        >
          <NavigationArrow size={18} color="#0D6847" weight="fill" />
          <Text style={styles.externalNavLabel}>Bản đồ</Text>
        </Pressable>
      </View>

      {/* Hàng phụ bên dưới biển báo: Đồng hồ tốc độ tròn + Badge trạng thái trạm */}
      <View style={styles.subWidgetsRow} pointerEvents="box-none">
        {/* Speedometer tròn chuẩn Google Maps */}
        <View style={styles.speedometerCircle}>
          <Text style={styles.speedNumber}>
            {Math.max(0, Math.round(speedKmh))}
          </Text>
          <Text style={styles.speedUnit}>km/h</Text>
        </View>

        {/* Pill thông tin chặng hiện tại & kết nối */}
        {nextStop && (
          <View style={styles.legBadgePill}>
            <MapPinLine
              size={14}
              color={
                nextStop.stopType === 'PICKUP'
                  ? '#0D6847'
                  : nextStop.stopType === 'DROPOFF'
                  ? '#DC2626'
                  : '#2563EB'
              }
              weight="fill"
            />
            <Text style={styles.legBadgeText} numberOfLines={1}>
              Trạm #{nextStop.stopOrder}:{' '}
              {nextStop.stopType === 'PICKUP'
                ? 'Đón khách'
                : nextStop.stopType === 'DROPOFF'
                ? 'Trả khách'
                : 'Bến đích'}
            </Text>
            {isSocketConnected ? (
              <WifiHigh size={13} color="#059669" weight="bold" />
            ) : (
              <WifiSlash size={13} color="#D97706" weight="bold" />
            )}
          </View>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  floatingWrapper: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 40,
  },
  highwaySignCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0D6847', // Màu xanh biển báo cao tốc Google Maps
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    ...Shadows.lg,
    elevation: 12,
  },
  highwaySignApproaching: {
    backgroundColor: '#B45309', // Chuyển sang màu cam hổ phách khi xe vào bán kính < 200m
  },
  directionColumn: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 54,
  },
  arrowCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  distanceUnderArrow: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#A7F3D0',
    marginTop: 4,
  },
  instructionColumn: {
    flex: 1,
    justifyContent: 'center',
  },
  primaryTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  secondaryAddress: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 3,
    lineHeight: 18,
  },
  externalNavBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 56,
  },
  externalNavLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#0D6847',
    marginTop: 2,
  },
  subWidgetsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingHorizontal: 2,
  },
  speedometerCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
    borderColor: '#0D6847',
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.md,
    elevation: 6,
  },
  speedNumber: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: '#0F172A',
    lineHeight: 19,
  },
  speedUnit: {
    fontFamily: FontFamily.semiBold,
    fontSize: 9,
    color: '#64748B',
  },
  legBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.sm,
    elevation: 4,
  },
  legBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#1E293B',
  },
});
