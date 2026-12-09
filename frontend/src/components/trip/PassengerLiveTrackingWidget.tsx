/**
 * SmartRide — Passenger Live Tracking Widget (Artifact 5 — 2 Giai Đoạn Liền Mạch)
 *
 * Theo dõi chuyến đi theo thời gian thực qua 2 giai đoạn liền mạch (Privacy-First, không nhúng Map):
 * - Trạng thái ngoại lệ (`PENDING` chờ thanh toán / `NO_SHOW` / `CANCELLED`): hiện thẻ rõ ràng, không đếm ngược giả
 * - Banner cảnh báo trễ giờ thật (`delayNotice`) khi Tài xế báo trễ từ màn hình Driver
 * - Giai đoạn 1 (`targetStopType = 'PICKUP'`):
 *   + Chưa xuất phát (`NOT_STARTED`): khung giờ đón cam kết / dự kiến
 *   + Đang đón (`EN_ROUTE` / `APPROACHING`): đếm ngược phút + khoảng cách + thanh 0% -> 100% (Điểm đón = 100%)
 *   + Tới điểm hẹn (`ARRIVED`): đạt 100% + nút Gọi ngay
 *   + Hỗ trợ Trạm Xăng dọc tuyến (`pickupMeetingPoint.isEnRoute`): hiện rõ tên điểm hẹn + nút "Chỉ đường ra Trạm xăng"
 * - Giai đoạn 2 (`targetStopType = 'DROPOFF'` sau khi `PICKED_UP` / `IN_TRANSIT`):
 *   + Đang trên xe (`IN_TRANSIT` / `APPROACHING`): tiếp tục hiển thị ETA + khoảng cách + thanh 0% -> 100% (Điểm trả = 100%)
 *   + Cảnh báo `APPROACHING` trước 5 phút chuẩn bị hành lý (nhấn mạnh Trạm xăng nếu trả dọc tuyến!)
 *   + Đã đến điểm trả (`ARRIVED`) / Hoàn thành (`COMPLETED`): 100%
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
  NavigationArrow,
  Prohibit,
} from 'phosphor-react-native';
import { BRAND_COLOR } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';
import {
  useTripTrackingSocket,
  clampSafeProgressPercent,
  type PassengerJourneyStatus,
} from '@/hooks/useTripTrackingSocket';
import {
  formatVNClockHHMM,
  formatHoldRemainingLabel,
} from '@/utils/enRouteHelper';
import { promptExternalNavigation } from '@/utils/navigationLauncher';

export interface MeetingPointSummary {
  cleanAddress: string;
  isEnRoute: boolean;
  isGasStation: boolean;
  walkNote?: string;
  lat?: number | null;
  lng?: number | null;
}

interface PassengerLiveTrackingWidgetProps {
  tripId: number | string;
  bookingId: number | string;
  tripStatus?: string;
  bookingStatus?: string;
  bookingCreatedAt?: string | null;
  isFrozen?: boolean;
  committedWindowRangeStr: string;
  promisedTimeStr: string;
  targetArrivalStr?: string;
  driverPhone?: string;
  pickupMeetingPoint?: MeetingPointSummary;
  dropoffMeetingPoint?: MeetingPointSummary;
  onCallDriver?: () => void;
  onStatusChanged?: () => void;
  externalTracking?: ReturnType<typeof useTripTrackingSocket>;
}

function getHeaderBadge(
  status: PassengerJourneyStatus,
  targetStopType: 'PICKUP' | 'DROPOFF',
  isNextStop: boolean,
  isFrozen: boolean,
) {
  const isDropoffStage = targetStopType === 'DROPOFF';

  switch (status) {
    case 'COMPLETED':
      return {
        label: 'Hoàn thành',
        bg: '#F1F5F9',
        text: '#334155',
        dot: '#64748B',
      };
    case 'ARRIVED':
      return isDropoffStage
        ? {
            label: 'Đã đến điểm trả',
            bg: '#DCFCE7',
            text: '#15803D',
            dot: '#16A34A',
          }
        : {
            label: 'Xe đã đến điểm đón',
            bg: '#DCFCE7',
            text: '#15803D',
            dot: '#16A34A',
          };
    case 'APPROACHING':
      return isDropoffStage
        ? {
            label: 'Sắp đến điểm trả',
            bg: '#FEF3C7',
            text: '#B45309',
            dot: '#F59E0B',
          }
        : {
            label: 'Sắp đến điểm đón',
            bg: '#FEF3C7',
            text: '#B45309',
            dot: '#F59E0B',
          };
    case 'IN_TRANSIT':
      return {
        label: 'Đang trên xe về điểm trả',
        bg: '#E0F2FE',
        text: '#0369A1',
        dot: '#0284C7',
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
    bookingCreatedAt,
    isFrozen = false,
    committedWindowRangeStr,
    promisedTimeStr,
    targetArrivalStr,
    pickupMeetingPoint,
    dropoffMeetingPoint,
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

    // ── Trạng thái ngoại lệ: PENDING (Chờ thanh toán), NO_SHOW, CANCELLED ──
    if (bookingStatus === 'PENDING') {
      const holdLabel = formatHoldRemainingLabel(bookingCreatedAt, 10);
      return (
        <View style={[styles.card, styles.cardApproaching]}>
          <View style={styles.topRow}>
            <View style={[styles.statusPill, { backgroundColor: '#FEF3C7' }]}>
              <View style={[styles.statusDot, { backgroundColor: '#F59E0B' }]} />
              <Text style={[styles.statusPillText, { color: '#B45309' }]}>
                Chờ thanh toán • {holdLabel}
              </Text>
            </View>
          </View>
          <View style={styles.boardedHero}>
            <View style={[styles.boardedIconWrap, { backgroundColor: '#F59E0B' }]}>
              <Clock size={26} color="#FFFFFF" weight="fill" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.boardedTitle}>Chưa hoàn tất thanh toán vé</Text>
              <Text style={styles.boardedSub}>
                Chỗ của bạn đang được giữ tạm thời trong 10 phút. Theo dõi trực tiếp sẽ tự động kích hoạt ngay sau khi thanh toán thành công.
              </Text>
            </View>
          </View>
        </View>
      );
    }

    if (bookingStatus === 'NO_SHOW') {
      return (
        <View style={[styles.card, styles.cardError]}>
          <View style={styles.topRow}>
            <View style={[styles.statusPill, { backgroundColor: '#FEE2E2' }]}>
              <View style={[styles.statusDot, { backgroundColor: '#DC2626' }]} />
              <Text style={[styles.statusPillText, { color: '#DC2626' }]}>
                Vắng mặt tại điểm đón (No-Show)
              </Text>
            </View>
          </View>
          <View style={styles.boardedHero}>
            <View style={[styles.boardedIconWrap, { backgroundColor: '#DC2626' }]}>
              <Prohibit size={26} color="#FFFFFF" weight="bold" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.boardedTitle, { color: '#991B1B' }]}>
                Bạn đã lỡ chuyến xe này
              </Text>
              <Text style={styles.boardedSub}>
                Tài xế đã xác nhận bạn không có mặt tại điểm đón. Theo chính sách SmartRide, vé No-Show không được hoàn tiền.
              </Text>
            </View>
          </View>
        </View>
      );
    }

    if (bookingStatus === 'CANCELLED') {
      return (
        <View style={[styles.card, styles.cardMuted]}>
          <View style={styles.topRow}>
            <View style={[styles.statusPill, { backgroundColor: '#F1F5F9' }]}>
              <View style={[styles.statusDot, { backgroundColor: '#64748B' }]} />
              <Text style={[styles.statusPillText, { color: '#475569' }]}>
                Vé đã huỷ
              </Text>
            </View>
          </View>
          <View style={styles.boardedHero}>
            <View style={[styles.boardedIconWrap, { backgroundColor: '#64748B' }]}>
              <Prohibit size={24} color="#FFFFFF" weight="bold" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.boardedTitle}>Đặt chỗ đã bị huỷ</Text>
              <Text style={styles.boardedSub}>
                Vé này không còn hoạt động trên chuyến xe. Bạn có thể tìm và đặt chuyến khác bất cứ lúc nào.
              </Text>
            </View>
          </View>
        </View>
      );
    }

    const isDropoffStage = tracking.targetStopType === 'DROPOFF';
    const isCompleted = tracking.journeyStatus === 'COMPLETED';
    const isArrived = tracking.journeyStatus === 'ARRIVED';
    const isApproaching = tracking.journeyStatus === 'APPROACHING';
    const isInTransit = tracking.journeyStatus === 'IN_TRANSIT';
    const isEnRoute = tracking.journeyStatus === 'EN_ROUTE';
    const isNotStarted = tracking.journeyStatus === 'NOT_STARTED';

    const badge = getHeaderBadge(
      tracking.journeyStatus,
      tracking.targetStopType,
      tracking.isNextStop,
      isFrozen,
    );

    // Luôn dùng giờ Việt Nam (Asia/Ho_Chi_Minh) tránh lệch múi giờ thiết bị
    const dynamicEtaClockStr = formatVNClockHHMM(
      new Date(Date.now() + tracking.remainingSeconds * 1000),
    );

    const distanceDisplay =
      tracking.distanceMeters < 1000
        ? `${Math.max(20, Math.round(tracking.distanceMeters))} m`
        : `${tracking.distanceKm.toFixed(1)} km`;

    // Tọa độ Trạm xăng điểm hẹn đón để khách bấm chỉ đường nhanh (khi đón dọc tuyến)
    const pickupLat =
      tracking.myPickupStop?.lat ?? pickupMeetingPoint?.lat ?? undefined;
    const pickupLng =
      tracking.myPickupStop?.lng ?? pickupMeetingPoint?.lng ?? undefined;
    const canGuideToPickupMeeting =
      !isDropoffStage &&
      Boolean(pickupMeetingPoint?.isEnRoute) &&
      Number.isFinite(pickupLat) &&
      Number.isFinite(pickupLng);

    const handleOpenPickupDirections = () => {
      if (!canGuideToPickupMeeting || pickupLat == null || pickupLng == null) return;
      promptExternalNavigation({
        lat: Number(pickupLat),
        lng: Number(pickupLng),
        label: pickupMeetingPoint?.cleanAddress || 'Điểm hẹn Trạm xăng',
      });
    };

    // ── Trạng thái hoàn thành chuyến đi (100%) ──
    if (isCompleted) {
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
              <FlagCheckered size={26} color="#FFFFFF" weight="fill" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.boardedTitle}>Chuyến đi đã hoàn thành</Text>
              <Text style={styles.boardedSub}>
                Cảm ơn bạn đã đồng hành cùng SmartRide. Đừng quên để lại đánh giá cho tài xế nhé!
              </Text>
            </View>
          </View>
        </View>
      );
    }

    const activeMeetingPoint = isDropoffStage
      ? dropoffMeetingPoint
      : pickupMeetingPoint;

    return (
      <View
        style={[
          styles.card,
          isApproaching && styles.cardApproaching,
          isArrived && styles.cardArrived,
          isDropoffStage && !isApproaching && !isArrived && styles.cardOnBoard,
        ]}
      >
        {/* Hàng 1: Nhãn trạng thái + Chip Trực tiếp (chỉ hiện khi xe đang hoạt động) */}
        <View style={styles.topRow}>
          <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
            <View style={[styles.statusDot, { backgroundColor: badge.dot }]} />
            <Text style={[styles.statusPillText, { color: badge.text }]}>
              {badge.label}
            </Text>
          </View>

          {!isNotStarted && (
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
                  : formatVNClockHHMM(tracking.lastUpdatedAt)}
              </Text>
            </View>
          )}
        </View>

        {/* Banner báo trễ giờ thật từ Tài xế (Artifact 4 & 5) */}
        {tracking.delayNotice && (
          <View style={styles.delayBanner}>
            <Clock size={16} color="#B45309" weight="fill" />
            <View style={{ flex: 1 }}>
              <Text style={styles.delayBannerTitle}>
                Tài xế báo trễ +{tracking.delayNotice.delayMinutes} phút
              </Text>
              {tracking.delayNotice.reason ? (
                <Text style={styles.delayBannerSub}>
                  {tracking.delayNotice.reason}
                </Text>
              ) : null}
            </View>
          </View>
        )}

        {/* Hàng 2: Nội dung trọng tâm theo Giai đoạn 1 (Đón) hoặc Giai đoạn 2 (Đang trên xe về điểm trả) */}
        {isArrived ? (
          <View style={styles.arrivedRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroHeadline}>
                {isDropoffStage
                  ? 'Đã đến điểm trả của bạn!'
                  : 'Tài xế đã đến điểm đón'}
              </Text>
              <Text style={styles.heroSub}>
                {isDropoffStage
                  ? activeMeetingPoint?.isEnRoute
                    ? `Điểm trả dọc tuyến: ${activeMeetingPoint.cleanAddress}. Vui lòng kiểm tra hành lý!`
                    : 'Vui lòng kiểm tra kỹ hành lý cá nhân trước khi rời xe.'
                  : activeMeetingPoint?.isEnRoute
                  ? `Xe đang chờ tại ${activeMeetingPoint.cleanAddress} (chờ tối đa 5 phút)`
                  : 'Xe đang chờ bạn tại điểm hẹn (chờ tối đa 5 phút)'}
              </Text>
            </View>
            {!isDropoffStage && onCallDriver && (
              <Pressable onPress={onCallDriver} style={styles.quickCallBtn}>
                <Phone size={15} color="#FFFFFF" weight="fill" />
                <Text style={styles.quickCallText}>Gọi ngay</Text>
              </Pressable>
            )}
          </View>
        ) : isApproaching ? (
          <View style={styles.approachingBox}>
            <WarningCircle size={22} color="#D97706" weight="fill" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.approachingTitle}>
                {isDropoffStage
                  ? `Còn ~${tracking.etaMinutes} phút tới điểm trả (${distanceDisplay})`
                  : `Còn ~${tracking.etaMinutes} phút nữa đến đón (${distanceDisplay})`}
              </Text>
              <Text style={styles.approachingSub}>
                {isDropoffStage
                  ? activeMeetingPoint?.isEnRoute
                    ? `⛽ Chuẩn bị hành lý xuống tại: ${activeMeetingPoint.cleanAddress}`
                    : 'Vui lòng chuẩn bị sẵn sàng hành lý để xuống xe'
                  : activeMeetingPoint?.isEnRoute
                  ? `⛽ Vui lòng có mặt tại: ${activeMeetingPoint.cleanAddress}`
                  : 'Vui lòng chuẩn bị sẵn sàng tại điểm đón'}
              </Text>
            </View>
          </View>
        ) : isInTransit ? (
          <View style={styles.enRouteHero}>
            <View style={styles.etaMainRow}>
              <Text style={[styles.etaBigNumber, { color: '#0369A1' }]}>
                Còn ~{tracking.etaMinutes} phút
              </Text>
              {tracking.distanceMeters > 0 && (
                <Text style={[styles.etaDistanceBadge, { color: '#0369A1', backgroundColor: '#E0F2FE' }]}>
                  {distanceDisplay}
                </Text>
              )}
            </View>
            <Text style={styles.heroSub}>
              {tracking.remainingSeconds > 0
                ? `Dự kiến tới điểm trả lúc ~${dynamicEtaClockStr}`
                : 'Bạn đã lên xe an toàn — đang di chuyển tới điểm trả'}
            </Text>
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
                ? `Dự kiến đón bạn lúc ~${dynamicEtaClockStr}`
                : `Tài xế đang đón khách trước • Dự kiến đón bạn ~${dynamicEtaClockStr}`}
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

        {/* Nút 1 chạm "Chỉ đường ra Trạm xăng / Điểm hẹn" cho khách Đón dọc tuyến (EN_ROUTE) */}
        {canGuideToPickupMeeting && (
          <Pressable
            onPress={handleOpenPickupDirections}
            style={styles.enRouteGuideBtn}
          >
            <NavigationArrow size={15} color="#0284C7" weight="fill" />
            <Text style={styles.enRouteGuideText} numberOfLines={1}>
              {pickupMeetingPoint?.isGasStation
                ? 'Chỉ đường ra Trạm xăng đón xe'
                : 'Chỉ đường ra điểm hẹn dọc tuyến'}
            </Text>
          </Pressable>
        )}

        {/* Hàng 3: Thanh tiến trình 2 giai đoạn (GĐ1: Xuất phát -> Điểm đón | GĐ2: Đã đón -> Điểm trả) */}
        <View style={[styles.progressBox, isNotStarted && { opacity: 0.72 }]}>
          <View style={styles.progressTopRow}>
            <View style={styles.progressTitleWrap}>
              <MapPin
                size={13}
                color={isDropoffStage ? '#0284C7' : BRAND_COLOR}
                weight="fill"
              />
              <Text style={styles.progressTitle}>
                {isNotStarted
                  ? 'Chờ tài xế khởi hành'
                  : isDropoffStage
                  ? 'Hành trình về điểm trả của bạn'
                  : 'Hành trình đến điểm đón của bạn'}
              </Text>
            </View>
            <Text
              style={[
                styles.percentText,
                isDropoffStage && { color: '#0284C7' },
              ]}
            >
              {safePercent}%
            </Text>
          </View>

          <View style={styles.trackWrap}>
            <View style={styles.trackBg}>
              <Animated.View style={[styles.trackFill, fillAnimatedStyle]}>
                <LinearGradient
                  colors={
                    isDropoffStage
                      ? ['#0084D6', '#0EA5E9', '#00C896']
                      : ['#009EFD', '#00C896', '#2AF598']
                  }
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            </View>

            <Animated.View
              style={[
                styles.carMarker,
                isDropoffStage && { backgroundColor: '#0284C7' },
                carThumbAnimatedStyle,
              ]}
            >
              <Car size={12} color="#FFFFFF" weight="fill" />
            </Animated.View>
          </View>

          <View style={styles.trackEndpoints}>
            <Text style={styles.endpointLabel}>
              {isDropoffStage ? 'Đã đón lên xe' : 'Xuất phát'}
            </Text>
            <Text style={styles.endpointLabelEnd}>
              {isDropoffStage ? 'Điểm trả (100%)' : 'Điểm đón (100%)'}
            </Text>
          </View>
        </View>

        {/* Hàng 4: Nhắc khung giờ đón đã hẹn (GĐ1) HOẶC giờ cam kết đến đích (GĐ2) */}
        {!isNotStarted && (
          <View style={styles.footerInfoRow}>
            <Clock size={13} color="#475569" weight="bold" />
            {isDropoffStage ? (
              <Text style={styles.footerInfoText}>
                Cam kết đến đích lúc:{' '}
                <Text style={styles.footerInfoBold}>
                  {targetArrivalStr && targetArrivalStr !== '--:--'
                    ? targetArrivalStr
                    : 'Đang cập nhật'}
                </Text>
              </Text>
            ) : (
              <Text style={styles.footerInfoText}>
                Khung giờ đón đã hẹn:{' '}
                <Text style={styles.footerInfoBold}>
                  {committedWindowRangeStr}
                </Text>
              </Text>
            )}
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
  cardOnBoard: {
    borderColor: '#BAE6FD',
    backgroundColor: '#F8FCFF',
  },
  cardBoarded: {
    borderColor: '#6EE7B7',
    backgroundColor: '#F2FCF7',
  },
  cardError: {
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  cardMuted: {
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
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
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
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
  delayBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  delayBannerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#92400E',
  },
  delayBannerSub: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#B45309',
    marginTop: 1,
  },
  percentDoneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  percentDoneText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#059669',
  },
  boardedHero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
    fontSize: 16,
    color: '#0F172A',
  },
  boardedSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 18,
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
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  quickCallText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#FFFFFF',
  },
  approachingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF3C7',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FCD34D',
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
    lineHeight: 17,
  },
  enRouteHero: {
    gap: 4,
  },
  etaMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  etaBigNumber: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: '#059669',
    letterSpacing: -0.4,
  },
  etaDistanceBadge: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#047857',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  notStartedHero: {
    gap: 4,
  },
  heroHeadline: {
    fontFamily: FontFamily.bold,
    fontSize: 16.5,
    color: '#0F172A',
  },
  heroSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 18,
  },
  enRouteGuideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  enRouteGuideText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#0284C7',
  },
  progressBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  progressTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  progressTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: '#1E293B',
  },
  percentText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#059669',
  },
  trackWrap: {
    height: 22,
    justifyContent: 'center',
    position: 'relative',
  },
  trackBg: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: 4,
    overflow: 'hidden',
  },
  carMarker: {
    position: 'absolute',
    marginLeft: -11,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    elevation: 4,
  },
  trackEndpoints: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  endpointLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#64748B',
  },
  endpointLabelEnd: {
    fontFamily: FontFamily.bold,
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
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#475569',
  },
  footerInfoBold: {
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
});
