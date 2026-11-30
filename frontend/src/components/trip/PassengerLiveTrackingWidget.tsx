/**
 * SmartRide — Passenger Live Tracking Widget
 *
 * Theo dõi tiến trình xe đến đón Hành khách theo thời gian thực:
 * - Lấy Điểm đón của Hành khách làm mốc 100%
 * - Khi Tài xế chưa xuất phát (`NOT_STARTED`): hiển thị rõ khung giờ đón (cam kết hoặc dự kiến trước 24h)
 * - Khi Tài xế bắt đầu chuyến (`EN_ROUTE` / `APPROACHING`): hiển thị đếm ngược phút + khoảng cách + thanh 0% -> 100%
 * - Khi Tài xế tới điểm hẹn (`ARRIVED`): đạt 100% + nút gọi nhanh
 * - Khi Tài xế xác nhận đã đón (`IN_TRANSIT` / `PICKED_UP`): hiển thị gọn trạng thái "Đã đón bạn lên xe" (100%)
 *   kèm giờ cam kết đến đích, không hiển thị các thông số di chuyển thừa phía sau.
 */

import React, { useEffect } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import {
  Car,
  Clock,
  CheckCircle,
  WarningCircle,
  Phone,
  FlagCheckered,
  MapPin,
} from 'phosphor-react-native';
import { BRAND_COLOR, Colors } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';
import { Radius } from '@/constants/spacing';
import {
  useTripTrackingSocket,
  clampSafeProgressPercent,
  type PassengerJourneyStatus,
} from '@/hooks/useTripTrackingSocket';

interface PassengerLiveTrackingWidgetProps {
  tripId: number | string;
  bookingId: number | string;
  tripStatus?: string;
  bookingStatus?: string;
  isFrozen?: boolean;
  committedWindowRangeStr: string;
  promisedTimeStr: string;
  targetArrivalStr?: string;
  driverPhone?: string;
  onCallDriver?: () => void;
  onStatusChanged?: () => void;
  externalTracking?: ReturnType<typeof useTripTrackingSocket>;
}

function formatClockHHMM(date: Date): string {
  const hh = date.getHours().toString().padStart(2, '0');
  const mm = date.getMinutes().toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

function getHeaderBadge(
  status: PassengerJourneyStatus,
  isNextStop: boolean,
  isFrozen: boolean,
) {
  switch (status) {
    case 'COMPLETED':
      return {
        label: 'Hoàn thành',
        bg: '#F1F5F9',
        text: '#334155',
        dot: '#64748B',
      };
    case 'IN_TRANSIT':
      return {
        label: 'Đã đón bạn',
        bg: '#DCFCE7',
        text: '#15803D',
        dot: '#16A34A',
      };
    case 'ARRIVED':
      return {
        label: 'Xe đã đến điểm đón',
        bg: '#DCFCE7',
        text: '#15803D',
        dot: '#16A34A',
      };
    case 'APPROACHING':
      return {
        label: 'Sắp đến điểm đón',
        bg: '#FEF3C7',
        text: '#B45309',
        dot: '#F59E0B',
      };
    case 'EN_ROUTE':
      return {
        label: isNextStop ? 'Xe đang đến đón bạn' : 'Đang đón khách trạm trước',
        bg: '#ECFDF5',
        text: '#047857',
        dot: '#059669',
      };
    case 'NOT_STARTED':
    default:
      return isFrozen
        ? {
            label: 'Đã chốt giờ đón',
            bg: '#ECFDF5',
            text: '#047857',
            dot: '#059669',
          }
        : {
            label: 'Chờ chốt lịch',
            bg: '#FFFBEB',
            text: '#B45309',
            dot: '#F59E0B',
          };
  }
}

export const PassengerLiveTrackingWidget = React.memo(
  function PassengerLiveTrackingWidget({
    tripId,
    bookingId,
    tripStatus,
    bookingStatus,
    isFrozen = false,
    committedWindowRangeStr,
    promisedTimeStr,
    targetArrivalStr,
    onCallDriver,
    onStatusChanged,
    externalTracking,
  }: PassengerLiveTrackingWidgetProps) {
    const internalTracking = useTripTrackingSocket({
      tripId,
      bookingId,
      tripStatus,
      bookingStatus,
      enabled: !externalTracking,
      onImportantStatusChange: onStatusChanged,
    });
    const tracking = externalTracking ?? internalTracking;

    const safePercent = clampSafeProgressPercent(
      tracking.progressPercent,
      tracking.journeyStatus,
    );

    const animatedProgress = useSharedValue(safePercent);

    useEffect(() => {
      animatedProgress.value = withTiming(safePercent, {
        duration: 600,
        easing: Easing.out(Easing.cubic),
      });
    }, [safePercent, animatedProgress]);

    const fillAnimatedStyle = useAnimatedStyle(() => ({
      width: `${animatedProgress.value}%`,
    }));

    const carThumbAnimatedStyle = useAnimatedStyle(() => ({
      left: `${Math.max(4, Math.min(95, animatedProgress.value))}%`,
    }));

    const badge = getHeaderBadge(
      tracking.journeyStatus,
      tracking.isNextStop,
      isFrozen,
    );

    const isPickedUp = tracking.journeyStatus === 'IN_TRANSIT';
    const isCompleted = tracking.journeyStatus === 'COMPLETED';
    const isArrived = tracking.journeyStatus === 'ARRIVED';
    const isApproaching = tracking.journeyStatus === 'APPROACHING';
    const isEnRoute = tracking.journeyStatus === 'EN_ROUTE';

    const dynamicPickupClockStr = formatClockHHMM(
      new Date(Date.now() + tracking.remainingSeconds * 1000),
    );

    const distanceDisplay =
      tracking.distanceMeters < 1000
        ? `${Math.max(20, Math.round(tracking.distanceMeters))} m`
        : `${tracking.distanceKm.toFixed(1)} km`;

    // ── Trạng thái đã đón hành khách lên xe (100%) hoặc hoàn thành ──
    if (isPickedUp || isCompleted) {
      return (
        <View style={[styles.card, styles.cardBoarded]}>
          <View style={styles.topRow}>
            <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
              <View style={[styles.statusDot, { backgroundColor: badge.dot }]} />
              <Text style={[styles.statusPillText, { color: badge.text }]}>
                {badge.label}
              </Text>
            </View>
            <View style={styles.percentDoneBadge}>
              <CheckCircle size={13} color="#059669" weight="fill" />
              <Text style={styles.percentDoneText}>100%</Text>
            </View>
          </View>

          <View style={styles.boardedHero}>
            <View style={styles.boardedIconWrap}>
              {isCompleted ? (
                <FlagCheckered size={26} color="#FFFFFF" weight="fill" />
              ) : (
                <CheckCircle size={28} color="#FFFFFF" weight="fill" />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.boardedTitle}>
                {isCompleted
                  ? 'Chuyến đi đã hoàn thành'
                  : 'Đã đón bạn lên xe'}
              </Text>
              <Text style={styles.boardedSub}>
                {isCompleted
                  ? 'Cảm ơn bạn đã đồng hành cùng SmartRide.'
                  : 'Bạn đã lên xe an toàn. Xe đang di chuyển đến điểm trả của bạn.'}
              </Text>
            </View>
          </View>

          {targetArrivalStr && targetArrivalStr !== '--:--' && !isCompleted && (
            <View style={styles.arrivalCommitRow}>
              <Clock size={14} color="#047857" weight="bold" />
              <Text style={styles.arrivalCommitText}>
                Cam kết đến đích lúc{' '}
                <Text style={styles.arrivalCommitBold}>{targetArrivalStr}</Text>
              </Text>
            </View>
          )}
        </View>
      );
    }

    return (
      <View
        style={[
          styles.card,
          isApproaching && styles.cardApproaching,
          isArrived && styles.cardArrived,
        ]}
      >
        {/* Hàng 1: Nhãn trạng thái + Trạng thái kết nối gọn */}
        <View style={styles.topRow}>
          <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
            <View style={[styles.statusDot, { backgroundColor: badge.dot }]} />
            <Text style={[styles.statusPillText, { color: badge.text }]}>
              {badge.label}
            </Text>
          </View>

          {(isEnRoute || isApproaching || isArrived) && (
            <View style={styles.liveChip}>
              <View
                style={[
                  styles.livePulseDot,
                  !tracking.isConnected && { backgroundColor: '#F59E0B' },
                ]}
              />
              <Text style={styles.liveChipText}>
                {tracking.isConnected
                  ? 'Trực tiếp'
                  : formatClockHHMM(tracking.lastUpdatedAt)}
              </Text>
            </View>
          )}
        </View>

        {/* Hàng 2: Thông tin trọng tâm (Còn bao lâu đón bạn / Khung giờ đón) */}
        {isArrived ? (
          <View style={styles.arrivedRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroHeadline}>Tài xế đã đến điểm đón</Text>
              <Text style={styles.heroSub}>
                Xe đang chờ bạn tại điểm hẹn (chờ tối đa 5 phút)
              </Text>
            </View>
            {onCallDriver && (
              <Pressable onPress={onCallDriver} style={styles.quickCallBtn}>
                <Phone size={15} color="#FFFFFF" weight="fill" />
                <Text style={styles.quickCallText}>Gọi ngay</Text>
              </Pressable>
            )}
          </View>
        ) : isApproaching ? (
          <View style={styles.approachingBox}>
            <WarningCircle size={22} color="#D97706" weight="fill" />
            <View style={{ flex: 1 }}>
              <Text style={styles.approachingTitle}>
                Còn ~{tracking.etaMinutes} phút nữa đến đón ({distanceDisplay})
              </Text>
              <Text style={styles.approachingSub}>
                Vui lòng chuẩn bị sẵn sàng tại điểm đón
              </Text>
            </View>
          </View>
        ) : isEnRoute ? (
          <View style={styles.enRouteHero}>
            <View style={styles.etaMainRow}>
              <Text style={styles.etaBigNumber}>
                Còn {tracking.etaMinutes} phút
              </Text>
              <Text style={styles.etaDistanceBadge}>{distanceDisplay}</Text>
            </View>
            <Text style={styles.heroSub}>
              {tracking.isNextStop
                ? `Dự kiến đón bạn lúc ~${dynamicPickupClockStr}`
                : `Tài xế đang đón khách trước • Dự kiến đón bạn ~${dynamicPickupClockStr}`}
            </Text>
          </View>
        ) : (
          <View style={styles.notStartedHero}>
            <Text style={styles.heroHeadline}>
              {isFrozen
                ? `Khung đón: ${committedWindowRangeStr}`
                : `Đón dự kiến: ~${committedWindowRangeStr}`}
            </Text>
            <Text style={styles.heroSub}>
              {isFrozen
                ? `Dự kiến đón lúc ${promisedTimeStr}${
                    targetArrivalStr && targetArrivalStr !== '--:--'
                      ? ` • Cam kết đến đích ${targetArrivalStr}`
                      : ''
                  }`
                : 'Giờ đón chính xác sẽ được thông báo trước 24 giờ'}
            </Text>
          </View>
        )}

        {/* Hàng 3: Thanh tiến trình đến Điểm đón hành khách (= 100%) */}
        <View style={styles.progressBox}>
          <View style={styles.progressTopRow}>
            <View style={styles.progressTitleWrap}>
              <MapPin size={13} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.progressTitle}>
                Hành trình đến điểm đón của bạn
              </Text>
            </View>
            <Text style={styles.percentText}>{safePercent}%</Text>
          </View>

          <View style={styles.trackWrap}>
            <View style={styles.trackBg}>
              <Animated.View style={[styles.trackFill, fillAnimatedStyle]}>
                <LinearGradient
                  colors={['#009EFD', '#00C896', '#2AF598']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            </View>

            <Animated.View style={[styles.carMarker, carThumbAnimatedStyle]}>
              <Car size={12} color="#FFFFFF" weight="fill" />
            </Animated.View>
          </View>

          <View style={styles.trackEndpoints}>
            <Text style={styles.endpointLabel}>Xuất phát</Text>
            <Text style={styles.endpointLabelEnd}>Điểm đón (100%)</Text>
          </View>
        </View>

        {/* Hàng 4: Nhắc gọn khung giờ đón cam kết khi xe đang di chuyển */}
        {(isEnRoute || isApproaching || isArrived) && (
          <View style={styles.footerInfoRow}>
            <Clock size={13} color="#475569" weight="bold" />
            <Text style={styles.footerInfoText}>
              Khung giờ đón đã hẹn:{' '}
              <Text style={styles.footerInfoBold}>
                {committedWindowRangeStr}
              </Text>
            </Text>
          </View>
        )}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  cardApproaching: {
    borderColor: '#FCD34D',
    backgroundColor: '#FFFDF7',
  },
  cardArrived: {
    borderColor: '#6EE7B7',
    backgroundColor: '#F5FDF9',
  },
  cardBoarded: {
    borderColor: '#6EE7B7',
    backgroundColor: '#F2FCF7',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
  },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  livePulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  liveChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#475569',
  },
  percentDoneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  percentDoneText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#047857',
  },
  boardedHero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 2,
  },
  boardedIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardedTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: '#065F46',
  },
  boardedSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#047857',
    marginTop: 2,
    lineHeight: 18,
  },
  arrivalCommitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  arrivalCommitText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#065F46',
  },
  arrivalCommitBold: {
    fontFamily: FontFamily.bold,
    color: '#059669',
  },
  enRouteHero: {
    gap: 3,
  },
  etaMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  etaBigNumber: {
    fontFamily: FontFamily.bold,
    fontSize: 23,
    color: '#0F172A',
    letterSpacing: -0.4,
  },
  etaDistanceBadge: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#047857',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
  },
  notStartedHero: {
    gap: 3,
  },
  heroHeadline: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: '#0F172A',
  },
  heroSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: Colors.neutral[600],
    lineHeight: 18,
  },
  approachingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF3C7',
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  approachingTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#92400E',
  },
  approachingSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#B45309',
    marginTop: 2,
  },
  arrivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  quickCallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#059669',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: Radius.full,
  },
  quickCallText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  progressBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  progressTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  progressTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#334155',
  },
  percentText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#047857',
  },
  trackWrap: {
    height: 22,
    justifyContent: 'center',
    position: 'relative',
  },
  trackBg: {
    height: 9,
    backgroundColor: '#E2E8F0',
    borderRadius: 5,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: 5,
    overflow: 'hidden',
  },
  carMarker: {
    position: 'absolute',
    top: 0,
    marginLeft: -11,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#00897B',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 3,
  },
  trackEndpoints: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  endpointLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#64748B',
  },
  endpointLabelEnd: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#0F172A',
  },
  footerInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 2,
  },
  footerInfoText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#475569',
  },
  footerInfoBold: {
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
});
