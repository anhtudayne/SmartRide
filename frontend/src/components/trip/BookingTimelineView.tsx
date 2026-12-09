/**
 * SmartRide — 5-Step Horizontal Trip Stepper (BookingTimelineView — Artifact 5 Upgrade)
 *
 * Hiển thị toàn bộ tiến trình chuyến đi liền mạch 5 bước:
 * 1. Đặt vé    -> Đã thanh toán & xác nhận chỗ
 * 2. Chốt giờ  -> Chốt khung giờ đón trước 24h (Freeze)
 * 3. Đang đón  -> Tài xế đã xuất phát và đang đến điểm đón (CHỈ sáng khi xe đã IN_PROGRESS!)
 * 4. Trên xe   -> Đã đón bạn lên xe và đang di chuyển về điểm trả (Giai đoạn 2)
 * 5. Hoàn tất  -> Đã trả khách an toàn tại điểm đến
 *
 * Hỗ trợ hiển thị chính xác các trạng thái ngoại lệ: PENDING (chờ thanh toán), NO_SHOW, CANCELLED.
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import {
  Check,
  Ticket,
  Clock,
  Car,
  NavigationArrow,
  FlagCheckered,
  WarningCircle,
  Prohibit,
} from 'phosphor-react-native';
import { BRAND_COLOR } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';
import type { PassengerJourneyStatus } from '@/hooks/useTripTrackingSocket';

export interface BookingTimelineViewProps {
  isFrozen: boolean;
  bookingStatus: string;
  tripStatus?: string;
  journeyStatus?: PassengerJourneyStatus;
  targetStopType?: 'PICKUP' | 'DROPOFF';
  departureTimeIso?: string;
  windowRangeStr: string;
  promisedTimeStr: string;
  defaultExpanded?: boolean;
}

type StepState = 'COMPLETED' | 'CURRENT' | 'UPCOMING' | 'WARNING' | 'ERROR';

export default function BookingTimelineView({
  isFrozen,
  bookingStatus,
  tripStatus,
  journeyStatus,
  targetStopType = 'PICKUP',
  windowRangeStr,
}: BookingTimelineViewProps) {
  const isPendingPayment = bookingStatus === 'PENDING';
  const isNoShow = bookingStatus === 'NO_SHOW';
  const isCancelled = bookingStatus === 'CANCELLED';

  const isCompleted =
    !isPendingPayment &&
    !isNoShow &&
    !isCancelled &&
    (journeyStatus === 'COMPLETED' ||
      bookingStatus === 'COMPLETED' ||
      bookingStatus === 'DROPPED_OFF' ||
      tripStatus === 'COMPLETED');

  const isOnBoard =
    !isPendingPayment &&
    !isNoShow &&
    !isCancelled &&
    !isCompleted &&
    (bookingStatus === 'PICKED_UP' ||
      bookingStatus === 'IN_TRANSIT' ||
      journeyStatus === 'IN_TRANSIT' ||
      targetStopType === 'DROPOFF');

  const isArrivedPickup =
    !isPendingPayment &&
    !isNoShow &&
    !isCancelled &&
    !isCompleted &&
    !isOnBoard &&
    journeyStatus === 'ARRIVED';

  const isEnRoutePickup =
    !isPendingPayment &&
    !isNoShow &&
    !isCancelled &&
    !isCompleted &&
    !isOnBoard &&
    (journeyStatus === 'EN_ROUTE' ||
      journeyStatus === 'APPROACHING' ||
      isArrivedPickup ||
      tripStatus === 'IN_PROGRESS');

  // Tính chỉ số bước:
  // 0: Đặt vé | 1: Chốt giờ | 2: Đang đón | 3: Trên xe | 4: Hoàn tất
  let completedUpTo = -1;
  let currentIdx = -1;
  let pillLabel = 'Bước 1/5';
  let pillTone: 'default' | 'done' | 'warn' | 'error' = 'default';

  if (isPendingPayment) {
    completedUpTo = -1;
    currentIdx = 0;
    pillLabel = 'Chờ thanh toán';
    pillTone = 'warn';
  } else if (isNoShow) {
    completedUpTo = 1;
    currentIdx = 2;
    pillLabel = 'Vắng mặt';
    pillTone = 'error';
  } else if (isCancelled) {
    completedUpTo = -1;
    currentIdx = -1;
    pillLabel = 'Đã huỷ vé';
    pillTone = 'error';
  } else if (isCompleted) {
    completedUpTo = 4;
    currentIdx = 5;
    pillLabel = 'Hoàn thành 5/5';
    pillTone = 'done';
  } else if (isOnBoard) {
    completedUpTo = 2; // Đặt vé, Chốt giờ, Đang đón đều đã xong
    currentIdx = 3; // Đang trên xe về điểm trả
    pillLabel = 'Bước 4/5';
    pillTone = 'done';
  } else if (isEnRoutePickup) {
    completedUpTo = 1; // Đặt vé, Chốt giờ xong
    currentIdx = 2; // Tài xế đang đến đón
    pillLabel = 'Bước 3/5';
    pillTone = 'default';
  } else if (isFrozen) {
    // Sửa lỗi Artifact 5 #3.6: Khi mới Freeze (chưa xuất phát), KHÔNG tô sáng "Đang đón"!
    completedUpTo = 1; // Đặt vé, Chốt giờ xong
    currentIdx = -1; // Chờ tài xế xuất phát
    pillLabel = 'Đã chốt giờ (2/5)';
    pillTone = 'done';
  } else {
    completedUpTo = 0; // Đã đặt vé, đang chờ chốt giờ T-24h
    currentIdx = 1;
    pillLabel = 'Bước 2/5';
    pillTone = 'default';
  }

  const getStepState = (idx: number): StepState => {
    if (isCancelled) return 'UPCOMING';
    if (isPendingPayment && idx === 0) return 'WARNING';
    if (isNoShow && idx === 2) return 'ERROR';
    if (idx <= completedUpTo) return 'COMPLETED';
    if (idx === currentIdx) return 'CURRENT';
    return 'UPCOMING';
  };

  const steps = [
    { id: 'booked', label: 'Đặt vé', icon: Ticket, state: getStepState(0) },
    { id: 'frozen', label: 'Chốt giờ', icon: Clock, state: getStepState(1) },
    { id: 'enroute', label: 'Đang đón', icon: Car, state: getStepState(2) },
    {
      id: 'onboard',
      label: 'Trên xe',
      icon: NavigationArrow,
      state: getStepState(3),
    },
    {
      id: 'completed',
      label: 'Hoàn tất',
      icon: FlagCheckered,
      state: getStepState(4),
    },
  ];

  const captionText = isPendingPayment
    ? 'Vé đang giữ chỗ 10 phút — vui lòng hoàn tất thanh toán VietQR để xác nhận.'
    : isNoShow
    ? 'Tài xế đã xác nhận bạn vắng mặt tại điểm đón (No-Show).'
    : isCancelled
    ? 'Vé đặt chỗ này đã được huỷ.'
    : isCompleted
    ? 'Chuyến đi đã hoàn thành an toàn. Cảm ơn bạn đã đồng hành cùng SmartRide!'
    : isOnBoard
    ? journeyStatus === 'ARRIVED'
      ? 'Xe đã đến điểm trả của bạn. Vui lòng kiểm tra hành lý trước khi xuống xe!'
      : journeyStatus === 'APPROACHING'
      ? 'Xe sắp đến điểm trả của bạn (≤ 5 phút). Vui lòng chuẩn bị hành lý!'
      : 'Bạn đã lên xe an toàn. Đang di chuyển tới điểm trả của bạn.'
    : isArrivedPickup
    ? 'Tài xế đã có mặt tại điểm đón và đang chờ bạn (tối đa 5 phút).'
    : isEnRoutePickup
    ? 'Tài xế đã xuất phát và đang di chuyển tới điểm đón.'
    : isFrozen
    ? `Đã chốt khung giờ đón ${windowRangeStr}. Chờ tài xế khởi hành.`
    : 'Khung giờ đón chính xác sẽ được chốt trước 24 giờ.';

  const dotColor =
    pillTone === 'error'
      ? '#DC2626'
      : pillTone === 'warn' || (!isFrozen && !isEnRoutePickup && !isOnBoard && !isCompleted)
      ? '#F59E0B'
      : '#059669';

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.cardTitle}>Tiến trình chuyến đi</Text>
        <View
          style={[
            styles.stepCounterPill,
            pillTone === 'done' && styles.stepCounterPillDone,
            pillTone === 'warn' && styles.stepCounterPillWarn,
            pillTone === 'error' && styles.stepCounterPillError,
          ]}
        >
          <Text
            style={[
              styles.stepCounterText,
              pillTone === 'done' && styles.stepCounterTextDone,
              pillTone === 'warn' && styles.stepCounterTextWarn,
              pillTone === 'error' && styles.stepCounterTextError,
            ]}
          >
            {pillLabel}
          </Text>
        </View>
      </View>

      {/* Hàng ngang 5 mốc tiến trình */}
      <View style={styles.stepperRow}>
        {steps.map((step, idx) => {
          const isLast = idx === steps.length - 1;
          const isDone = step.state === 'COMPLETED';
          const isCurrent = step.state === 'CURRENT';
          const isWarn = step.state === 'WARNING';
          const isErr = step.state === 'ERROR';
          const IconComp = step.icon;

          const nextDoneOrCurrent =
            !isLast &&
            (steps[idx + 1].state === 'COMPLETED' ||
              (steps[idx + 1].state === 'CURRENT' && isDone));

          return (
            <React.Fragment key={step.id}>
              <View style={styles.nodeCol}>
                <View
                  style={[
                    styles.nodeCircle,
                    isDone && styles.nodeCircleDone,
                    isCurrent && styles.nodeCircleCurrent,
                    isWarn && styles.nodeCircleWarn,
                    isErr && styles.nodeCircleError,
                    step.state === 'UPCOMING' && styles.nodeCircleUpcoming,
                  ]}
                >
                  {isDone ? (
                    <Check size={13} color="#FFFFFF" weight="bold" />
                  ) : isErr ? (
                    <Prohibit size={13} color="#DC2626" weight="bold" />
                  ) : isWarn ? (
                    <WarningCircle size={13} color="#D97706" weight="fill" />
                  ) : (
                    <IconComp
                      size={13}
                      color={isCurrent ? BRAND_COLOR : '#94A3B8'}
                      weight={isCurrent ? 'fill' : 'regular'}
                    />
                  )}
                </View>
                <Text
                  style={[
                    styles.nodeLabel,
                    isDone && styles.nodeLabelDone,
                    isCurrent && styles.nodeLabelCurrent,
                    isWarn && { color: '#B45309', fontFamily: FontFamily.bold },
                    isErr && { color: '#DC2626', fontFamily: FontFamily.bold },
                  ]}
                  numberOfLines={1}
                >
                  {step.label}
                </Text>
              </View>

              {!isLast && (
                <View
                  style={[
                    styles.connectorBar,
                    nextDoneOrCurrent && styles.connectorBarDone,
                  ]}
                />
              )}
            </React.Fragment>
          );
        })}
      </View>

      {/* 1 dòng mô tả ngắn gọn trạng thái hiện tại */}
      <View style={styles.captionBox}>
        <View style={[styles.captionDot, { backgroundColor: dotColor }]} />
        <Text style={styles.captionText}>{captionText}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  stepCounterPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  stepCounterPillDone: {
    backgroundColor: '#ECFDF5',
  },
  stepCounterPillWarn: {
    backgroundColor: '#FEF3C7',
  },
  stepCounterPillError: {
    backgroundColor: '#FEE2E2',
  },
  stepCounterText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#475569',
  },
  stepCounterTextDone: {
    color: '#059669',
  },
  stepCounterTextWarn: {
    color: '#B45309',
  },
  stepCounterTextError: {
    color: '#DC2626',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  nodeCol: {
    alignItems: 'center',
    width: 52,
    gap: 5,
  },
  nodeCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeCircleDone: {
    backgroundColor: '#059669',
  },
  nodeCircleCurrent: {
    backgroundColor: '#ECFDF5',
    borderWidth: 2,
    borderColor: BRAND_COLOR,
  },
  nodeCircleWarn: {
    backgroundColor: '#FEF3C7',
    borderWidth: 2,
    borderColor: '#F59E0B',
  },
  nodeCircleError: {
    backgroundColor: '#FEE2E2',
    borderWidth: 2,
    borderColor: '#EF4444',
  },
  nodeCircleUpcoming: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  nodeLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 10.5,
    color: '#64748B',
    textAlign: 'center',
  },
  nodeLabelDone: {
    color: '#0F172A',
    fontFamily: FontFamily.semiBold,
  },
  nodeLabelCurrent: {
    color: BRAND_COLOR,
    fontFamily: FontFamily.bold,
  },
  connectorBar: {
    flex: 1,
    height: 2.5,
    backgroundColor: '#E2E8F0',
    marginTop: 13,
    borderRadius: 2,
  },
  connectorBarDone: {
    backgroundColor: '#059669',
  },
  captionBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 12,
  },
  captionDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  captionText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#334155',
    lineHeight: 17,
  },
});
