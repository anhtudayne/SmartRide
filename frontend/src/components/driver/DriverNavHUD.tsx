/**
 * SmartRide — Driver Navigation Top HUD (Artifact 4 UI/UX Refactor)
 *
 * Đồng bộ hoàn toàn hệ màu SmartRide Gradient (Cyan `#0084D6` → Teal `#00A896` → Emerald `#059669`):
 * - Nút Quay lại (`←`) mờ kính gọn gàng bên trái (thay cho nút đỏ "Thoát" gây hiểu nhầm ở Bottom Sheet)
 * - Đổi sang Gradient Cam ấm khi sắp tới (`APPROACHING` / <= 200m), Ngọc sáng khi `ARRIVED`
 * - Hiển thị số thứ tự trạm THỰC (`Trạm 2/4`, sửa triệt để lỗi `Trạm #10: Bến đích`)
 * - Làm sạch tên hành khách (`sanitizePersonName`) & địa chỉ Trạm xăng dọc tuyến (`parseEnRouteAddress`), không lặp địa chỉ
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeft,
  ArrowUp,
  NavigationArrow,
  MapPinLine,
  WifiHigh,
  WifiSlash,
} from 'phosphor-react-native';
import { FontFamily } from '@/constants/typography';
import { Shadows } from '@/constants/shadows';
import type { DriverRouteStop } from '@/services/driverService';
import {
  parseEnRouteAddress,
  sanitizePersonName,
} from '@/utils/enRouteHelper';

interface DriverNavHUDProps {
  topInset: number;
  extraTopOffset?: number;
  speedKmh: number;
  isSocketConnected: boolean;
  nextStop: DriverRouteStop | null;
  currentStopNumber?: number;
  totalStopsCount?: number;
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
  extraTopOffset = 0,
  speedKmh,
  isSocketConnected,
  nextStop,
  currentStopNumber,
  totalStopsCount,
  distanceToNextMeters,
  onPressBack,
  onPressOpenExternalMap,
}: DriverNavHUDProps) {
  const isArrivedAtStop = nextStop?.status === 'ARRIVED';
  const isApproachingStop =
    nextStop?.status === 'APPROACHING' ||
    (distanceToNextMeters > 0 && distanceToNextMeters <= 200);
  const isEnRoutePhase = nextStop?.phase === 'ROUTE';

  const parsedAddr = nextStop
    ? parseEnRouteAddress(nextStop.address, {
        mode: isEnRoutePhase ? 'EN_ROUTE' : 'DOOR_TO_DOOR',
        forDriver: true,
      })
    : null;

  const cleanPassengerName = nextStop
    ? sanitizePersonName(nextStop.passengerName, 'Hành khách')
    : '';

  const primaryInstruction = !nextStop
    ? 'Đã hoàn tất lộ trình'
    : isArrivedAtStop
    ? nextStop.stopType === 'DESTINATION'
      ? 'Đã tới bến đích'
      : `Đã đến điểm hẹn: ${cleanPassengerName}`
    : nextStop.stopType === 'PICKUP'
    ? `${isEnRoutePhase ? 'Đón dọc tuyến' : 'Đi đón'}: ${cleanPassengerName} (${nextStop.passengerCount || 1} ghế)`
    : nextStop.stopType === 'DROPOFF'
    ? `${isEnRoutePhase ? 'Trả dọc tuyến' : 'Đi trả'}: ${cleanPassengerName} (${nextStop.passengerCount || 1} ghế)`
    : 'Đi về bến đích';

  const secondaryRoadText = !nextStop
    ? 'Bấm "Kết thúc chuyến" bên dưới để nhận doanh thu vào ví'
    : parsedAddr?.isGasStation
    ? `⛽ ${parsedAddr.cleanAddress}`
    : parsedAddr?.cleanAddress || 'Đang dẫn đường trên tuyến chính';

  const gradientColors: [string, string, ...string[]] = isArrivedAtStop
    ? ['#059669', '#10B981']
    : isApproachingStop
    ? ['#D97706', '#F59E0B']
    : ['#0084D6', '#00A896', '#059669'];

  const accentIconColor = isArrivedAtStop
    ? '#059669'
    : isApproachingStop
    ? '#B45309'
    : '#0084D6';

  const displayStopNum =
    currentStopNumber && currentStopNumber > 0
      ? currentStopNumber
      : nextStop?.stopOrder ?? 1;
  const displayTotalStops =
    totalStopsCount && totalStopsCount > 0 ? totalStopsCount : undefined;

  const legRoleColor = !nextStop
    ? '#059669'
    : nextStop.phase === 'ROUTE'
    ? '#0284C7'
    : nextStop.stopType === 'PICKUP'
    ? '#059669'
    : nextStop.stopType === 'DROPOFF'
    ? '#EA580C'
    : '#4F46E5';

  const legRoleLabel = !nextStop
    ? 'Hoàn tất'
    : nextStop.stopType === 'PICKUP'
    ? nextStop.phase === 'ROUTE'
      ? 'Đón dọc tuyến'
      : 'Đón khách'
    : nextStop.stopType === 'DROPOFF'
    ? nextStop.phase === 'ROUTE'
      ? 'Trả dọc tuyến'
      : 'Trả khách'
    : 'Bến đích';

  return (
    <View
      style={[
        styles.floatingWrapper,
        { top: Math.max(topInset + 8, 14) + extraTopOffset },
      ]}
      pointerEvents="box-none"
    >
      {/* Biển báo dẫn đường gọn gàng kiểu Grab/Be đồng bộ Gradient SmartRide Cyan -> Emerald */}
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.highwaySignCard}
      >
        {/* Nút Quay lại gọn gàng bên trái */}
        <Pressable
          onPress={onPressBack}
          style={styles.backGlassBtn}
          hitSlop={8}
        >
          <ArrowLeft size={17} color="#FFFFFF" weight="bold" />
        </Pressable>

        {/* Mũi tên chỉ hướng + Khoảng cách */}
        <View style={styles.directionColumn}>
          <View style={styles.arrowCircle}>
            <ArrowUp size={17} color="#FFFFFF" weight="bold" />
          </View>
          <Text style={styles.distanceUnderArrow}>
            {formatDistanceShort(distanceToNextMeters)}
          </Text>
        </View>

        {/* Thông tin chặng & địa chỉ sạch (gọn 1 dòng để nhường diện tích cho bản đồ) */}
        <View style={styles.instructionColumn}>
          <Text style={styles.primaryTitle} numberOfLines={1}>
            {primaryInstruction}
          </Text>
          <Text style={styles.secondaryAddress} numberOfLines={1}>
            {secondaryRoadText}
          </Text>
        </View>

        {/* Nút mở Google Maps / Apple Maps dẫn đường giọng nói */}
        <Pressable
          onPress={onPressOpenExternalMap}
          style={styles.externalNavBtn}
          hitSlop={8}
        >
          <NavigationArrow size={15} color={accentIconColor} weight="fill" />
          <Text style={[styles.externalNavLabel, { color: accentIconColor }]}>
            Bản đồ
          </Text>
        </Pressable>
      </LinearGradient>

      {/* Pill gọn góc phải hiển thị số trạm thực & trạng thái mạng (tốc độ đã dời xuống góc dưới trái cho thoáng bản đồ) */}
      {nextStop && (
        <View style={styles.subWidgetsRow} pointerEvents="box-none">
          <View style={styles.legBadgePill}>
            <MapPinLine size={13} color={legRoleColor} weight="fill" />
            <Text style={styles.legBadgeText} numberOfLines={1}>
              {displayTotalStops
                ? `Trạm ${displayStopNum}/${displayTotalStops}`
                : `Trạm #${displayStopNum}`}
              {' · '}
              {legRoleLabel}
            </Text>
            <View style={styles.connDivider} />
            {isSocketConnected ? (
              <View style={styles.liveChipInline}>
                <WifiHigh size={12} color="#059669" weight="bold" />
              </View>
            ) : (
              <View style={styles.liveChipInline}>
                <WifiSlash size={12} color="#D97706" weight="bold" />
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  floatingWrapper: {
    position: 'absolute',
    left: 10,
    right: 10,
    zIndex: 40,
  },
  highwaySignCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 9,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    ...Shadows.lg,
    elevation: 12,
  },
  backGlassBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  directionColumn: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 42,
  },
  arrowCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  distanceUnderArrow: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#ECFDF5',
    marginTop: 2,
  },
  instructionColumn: {
    flex: 1,
    justifyContent: 'center',
  },
  primaryTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  secondaryAddress: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.92)',
    marginTop: 1,
    lineHeight: 15,
  },
  externalNavBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 46,
  },
  externalNavLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 9.5,
    marginTop: 1,
  },
  subWidgetsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 6,
    paddingHorizontal: 2,
  },
  legBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.sm,
    elevation: 4,
  },
  legBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#0F172A',
  },
  connDivider: {
    width: 1,
    height: 11,
    backgroundColor: '#E2E8F0',
  },
  liveChipInline: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
