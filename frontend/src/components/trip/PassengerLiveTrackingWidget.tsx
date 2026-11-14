/**
 * SmartRide — Passenger Live Tracking Widget (Sprint 6 Task 6.11)
 *
 * Widget theo dõi tiến trình di chuyển của Tài xế theo thời gian thực dành cho Hành khách:
 * - Thiết kế tinh gọn KHÔNG dùng bản đồ nặng (tiết kiệm pin & RAM tối đa), tích hợp trực tiếp
 *   vào thẻ vé trên màn hình `Chuyến của tôi` (`app/(passenger)/trips/index.tsx`).
 * - Thanh tiến trình phần trăm (`ProgressBar` 0% -> 100%) hoạt hoạ mượt mà với `react-native-reanimated`
 *   kèm biểu tượng xe ô tô mini trượt theo đầu thanh và nhãn hiển thị `%`.
 * - Đếm ngược thời gian thực (Realtime Countdown ETA) có ticker 1s cục bộ, kẹp cận dưới `>= 1 phút`
 *   khi xe đang di chuyển, tuyệt đối không hiển thị số âm hoặc `NaN`.
 * - Hỗ trợ đầy đủ 5 trạng thái trực quan (bao gồm khách ở trạm sau `Downstream Passengers`):
 *   + `NOT_STARTED`: Chưa xuất phát
 *   + `EN_ROUTE`: Đang trên đường đến (nếu khách ở trạm sau: "Tài xế đang hoàn tất các điểm đón trước...")
 *   + `APPROACHING`: Đang đến gần (≤ 5 phút) — Cảnh báo vàng cam nổi bật nhắc khách bước ra cửa
 *   + `ARRIVED`: Đã đến điểm đón — Thông báo xe đang đợi tại điểm hẹn
 *   + `IN_TRANSIT`: Đã lên xe — Theo dõi tiến trình về điểm trả khách
 * - BẢO MẬT DỮ LIỆU RIÊNG TƯ TUYỆT ĐỐI: Chỉ hiển thị dữ liệu của chính hành khách hiện tại,
 *   không bao giờ chứa hoặc hiển thị tên, SĐT hay điểm đón/trả của hành khách khác cùng chuyến.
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
  NavigationArrow,
  CheckCircle,
  WarningCircle,
  WifiHigh,
  ArrowsClockwise,
  Phone,
} from 'phosphor-react-native';
import { BRAND_COLOR, Colors } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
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
  committedWindowRangeStr: string;
  promisedTimeStr: string;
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

function getJourneyBadgeConfig(
  status: PassengerJourneyStatus,
  isNextStop: boolean,
) {
  switch (status) {
    case 'ARRIVED':
      return {
        label: '✅ Tài xế đã đến điểm đón',
        bg: '#DCFCE7',
        border: '#22C55E',
        text: '#15803D',
      };
    case 'APPROACHING':
      return {
        label: '⚡ Sắp đến điểm đón (≤ 5 phút)',
        bg: '#FEF3C7',
        border: '#F59E0B',
        text: '#B45309',
      };
    case 'IN_TRANSIT':
      return {
        label: '🚗 Đang trên xe về điểm trả',
        bg: '#DBEAFE',
        border: '#3B82F6',
        text: '#1D4ED8',
      };
    case 'COMPLETED':
      return {
        label: '🎉 Đã đến nơi an toàn',
        bg: '#E6F9F2',
        border: BRAND_COLOR,
        text: '#008055',
      };
    case 'EN_ROUTE':
      return {
        label: isNextStop
          ? '🟢 Tài xế đang đến đón bạn'
          : '🕒 Đang đón khách trạm trước',
        bg: '#E6F9F2',
        border: BRAND_COLOR,
        text: '#008055',
      };
    case 'NOT_STARTED':
    default:
      return {
        label: '⏳ Chuẩn bị khởi hành',
        bg: '#F1F5F9',
        border: '#CBD5E1',
        text: '#475569',
      };
  }
}

export const PassengerLiveTrackingWidget = React.memo(
  function PassengerLiveTrackingWidget({
    tripId,
    bookingId,
    tripStatus,
    bookingStatus,
    committedWindowRangeStr,
    promisedTimeStr,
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
        duration: 650,
        easing: Easing.out(Easing.cubic),
      });
    }, [safePercent, animatedProgress]);

    const fillAnimatedStyle = useAnimatedStyle(() => ({
      width: `${animatedProgress.value}%`,
    }));

    const carThumbAnimatedStyle = useAnimatedStyle(() => ({
      left: `${Math.max(4, Math.min(94, animatedProgress.value))}%`,
    }));

    const badge = getJourneyBadgeConfig(
      tracking.journeyStatus,
      tracking.isNextStop,
    );

    // Giờ dự kiến đến thực tế dựa trên số giây đếm ngược hiện tại
    const dynamicArrivalTimeStr = formatClockHHMM(
      new Date(Date.now() + tracking.remainingSeconds * 1000),
    );

    const isEnRouteOrApproaching =
      tracking.journeyStatus === 'EN_ROUTE' ||
      tracking.journeyStatus === 'APPROACHING' ||
      tracking.journeyStatus === 'IN_TRANSIT';

    const distanceDisplay =
      tracking.distanceMeters < 1000
        ? `${Math.max(20, Math.round(tracking.distanceMeters))} m`
        : `${tracking.distanceKm.toFixed(1)} km`;

    return (
      <View
        style={[
          styles.container,
          tracking.journeyStatus === 'APPROACHING' && styles.containerApproaching,
          tracking.journeyStatus === 'ARRIVED' && styles.containerArrived,
        ]}
      >
        {/* Hàng 1: Badge trạng thái hành trình + Trạng thái đồng bộ Realtime / Dự phòng */}
        <View style={styles.topRow}>
          <View
            style={[
              styles.statusPill,
              {
                backgroundColor: badge.bg,
                borderColor: badge.border,
              },
            ]}
          >
            <Text style={[styles.statusPillText, { color: badge.text }]}>
              {badge.label}
            </Text>
          </View>

          <View style={styles.syncMetaWrap}>
            {tracking.isConnected ? (
              <View style={styles.liveTag}>
                <WifiHigh size={12} color={BRAND_COLOR} weight="bold" />
                <Text style={styles.liveTagText}>GPS Trực tiếp</Text>
              </View>
            ) : (
              <View style={styles.fallbackTag}>
                <ArrowsClockwise size={11} color="#B45309" weight="bold" />
                <Text style={styles.fallbackTagText}>
                  Cập nhật {formatClockHHMM(tracking.lastUpdatedAt)}
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Hàng 2: Số phút đếm ngược chính xác (Realtime Countdown ETA) */}
        <View style={styles.headlineBox}>
          {tracking.journeyStatus === 'ARRIVED' ? (
            <View style={styles.arrivedHighlightRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.arrivedHeadlineText}>
                  Tài xế đã đỗ tại điểm đón - Xe đang đợi bạn!
                </Text>
                <Text style={styles.arrivedSubText}>
                  Vui lòng di chuyển ra xe (thời gian chờ tối đa 5 phút)
                </Text>
              </View>
              {onCallDriver && (
                <Pressable onPress={onCallDriver} style={styles.urgentCallBtn}>
                  <Phone size={16} color="#FFFFFF" weight="fill" />
                  <Text style={styles.urgentCallText}>Gọi tài xế</Text>
                </Pressable>
              )}
            </View>
          ) : tracking.journeyStatus === 'APPROACHING' ? (
            <View style={styles.approachingBanner}>
              <WarningCircle size={20} color="#D97706" weight="fill" />
              <View style={{ flex: 1 }}>
                <Text style={styles.approachingTitle}>
                  Xe sắp đến điểm đón • Còn ~{tracking.etaMinutes} phút ({distanceDisplay})
                </Text>
                <Text style={styles.approachingSub}>
                  Vui lòng chuẩn bị hành lý và bước ra điểm đón ngay nhé!
                </Text>
              </View>
            </View>
          ) : isEnRouteOrApproaching ? (
            <View>
              <Text style={styles.countdownMainText}>
                {tracking.journeyStatus === 'IN_TRANSIT'
                  ? `Còn ${tracking.etaMinutes} phút tới điểm trả (${distanceDisplay})`
                  : `Tài xế còn cách bạn ${tracking.etaMinutes} phút (${distanceDisplay})`}
              </Text>
              <Text style={styles.countdownSubText}>
                {!tracking.isNextStop && tracking.journeyStatus === 'EN_ROUTE'
                  ? `Tài xế đang hoàn tất các điểm đón trước • Dự kiến đón bạn lúc ${dynamicArrivalTimeStr}`
                  : `Dự kiến tới lúc ${dynamicArrivalTimeStr} • Tốc độ xe: ${
                      tracking.driverLocation?.speed || 0
                    } km/h`}
              </Text>
            </View>
          ) : (
            <Text style={styles.notStartedText}>
              {tracking.statusMessage ||
                `Tài xế sẽ đón bạn trong khung giờ cam kết ${committedWindowRangeStr}`}
            </Text>
          )}
        </View>

        {/* Hàng 3: Thanh phần trăm (%) tiến trình hoạt hoạ (0% -> 100%) kèm icon Ô tô trượt */}
        <View style={styles.progressSection}>
          <View style={styles.progressHeaderRow}>
            <View style={styles.progressLabelLeft}>
              <NavigationArrow size={12} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.progressStageText}>
                {tracking.targetStopType === 'DROPOFF'
                  ? 'Hành trình về điểm trả của bạn'
                  : 'Tiến trình xe di chuyển tới điểm đón'}
              </Text>
            </View>
            <View style={styles.percentPill}>
              <Text style={styles.percentPillText}>{safePercent}%</Text>
            </View>
          </View>

          <View style={styles.progressTrackWrap}>
            <View style={styles.progressTrackBg}>
              <Animated.View style={[styles.progressFillWrap, fillAnimatedStyle]}>
                <LinearGradient
                  colors={['#00B37E', '#00D084', '#00F5A0']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            </View>

            {/* Icon Ô tô mini trượt theo đầu thanh tiến trình */}
            <Animated.View style={[styles.carThumb, carThumbAnimatedStyle]}>
              <Car size={13} color="#FFFFFF" weight="fill" />
            </Animated.View>
          </View>

          <View style={styles.progressMilestonesRow}>
            <Text style={styles.milestoneText}>
              {tracking.targetStopType === 'DROPOFF'
                ? 'Đã lên xe'
                : 'Điểm xuất phát'}
            </Text>
            <Text style={[styles.milestoneText, styles.milestoneTextRight]}>
              {tracking.targetStopType === 'DROPOFF'
                ? 'Điểm trả của bạn'
                : 'Điểm đón của bạn'}
            </Text>
          </View>
        </View>

        {/* Hàng 4: Đối chiếu Khung giờ đón cam kết (SLA mốc chuẩn khi Freeze) */}
        <View style={styles.slaFooterRow}>
          <View style={styles.slaInfoLeft}>
            <Clock size={13} color="#065F46" weight="bold" />
            <Text style={styles.slaFooterText}>
              Khung giờ cam kết (Freeze):{' '}
              <Text style={styles.slaFooterBold}>{committedWindowRangeStr}</Text>{' '}
              (Dự kiến {promisedTimeStr})
            </Text>
          </View>
        </View>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#F0FDF9',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1.5,
    borderColor: '#6EE7B7',
    marginBottom: Spacing.md,
    gap: 10,
  },
  containerApproaching: {
    backgroundColor: '#FFFBEB',
    borderColor: '#F59E0B',
  },
  containerArrived: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  statusPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
  },
  syncMetaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  liveTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  liveTagText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#065F46',
  },
  fallbackTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  fallbackTagText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    color: '#B45309',
  },
  headlineBox: {
    paddingVertical: 2,
  },
  countdownMainText: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: Colors.neutral[900],
  },
  countdownSubText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: Colors.neutral[600],
    marginTop: 3,
  },
  notStartedText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[700],
  },
  approachingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    padding: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  approachingTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#92400E',
  },
  approachingSub: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#B45309',
    marginTop: 2,
  },
  arrivedHighlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  arrivedHeadlineText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#065F46',
  },
  arrivedSubText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#047857',
    marginTop: 2,
  },
  urgentCallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  urgentCallText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#FFFFFF',
  },
  progressSection: {
    backgroundColor: '#FFFFFF',
    padding: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  progressHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  progressLabelLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  progressStageText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: Colors.neutral[700],
  },
  percentPill: {
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  percentPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: BRAND_COLOR,
  },
  progressTrackWrap: {
    height: 22,
    justifyContent: 'center',
    position: 'relative',
  },
  progressTrackBg: {
    height: 10,
    backgroundColor: '#E2E8F0',
    borderRadius: 5,
    overflow: 'hidden',
  },
  progressFillWrap: {
    height: '100%',
    borderRadius: 5,
    overflow: 'hidden',
  },
  carThumb: {
    position: 'absolute',
    top: 0,
    marginLeft: -11,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: BRAND_COLOR,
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
  progressMilestonesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  milestoneText: {
    fontFamily: FontFamily.medium,
    fontSize: 10.5,
    color: Colors.neutral[500],
  },
  milestoneTextRight: {
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[700],
  },
  slaFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16, 185, 129, 0.2)',
    gap: 8,
  },
  slaInfoLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  slaFooterText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: '#065F46',
  },
  slaFooterBold: {
    fontFamily: FontFamily.bold,
  },
});

