/**
 * SmartRide — Compact 4-Step Horizontal Trip Stepper (BookingTimelineView)
 *
 * Hiển thị tiến trình chuyến đi gọn gàng theo chiều ngang (tối đa 4 bước đến mốc Đã đón):
 * 1. Đặt vé   -> Đã xác nhận chỗ
 * 2. Chốt giờ -> Chốt khung giờ đón trước 24h
 * 3. Đang đón -> Tài xế đã xuất phát và đang đến điểm đón
 * 4. Đã đón   -> Hành khách đã lên xe an toàn (100%)
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import {
  Check,
  Ticket,
  Clock,
  Car,
  UserCheck,
} from 'phosphor-react-native';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';
import type { PassengerJourneyStatus } from '@/hooks/useTripTrackingSocket';

export interface BookingTimelineViewProps {
  isFrozen: boolean;
  bookingStatus: string;
  tripStatus?: string;
  journeyStatus?: PassengerJourneyStatus;
  departureTimeIso?: string;
  windowRangeStr: string;
  promisedTimeStr: string;
  defaultExpanded?: boolean;
}

type StepState = 'COMPLETED' | 'CURRENT' | 'UPCOMING';

export default function BookingTimelineView({
  isFrozen,
  bookingStatus,
  tripStatus,
  journeyStatus,
  windowRangeStr,
}: BookingTimelineViewProps) {
  const isCompleted =
    journeyStatus === 'COMPLETED' ||
    bookingStatus === 'COMPLETED' ||
    bookingStatus === 'DROPPED_OFF' ||
    tripStatus === 'COMPLETED';

  const isPickedUp =
    !isCompleted &&
    (journeyStatus === 'IN_TRANSIT' ||
      bookingStatus === 'PICKED_UP' ||
      bookingStatus === 'IN_TRANSIT');

  const isArrived = !isCompleted && !isPickedUp && journeyStatus === 'ARRIVED';

  const isEnRoute =
    !isCompleted &&
    !isPickedUp &&
    (journeyStatus === 'EN_ROUTE' ||
      journeyStatus === 'APPROACHING' ||
      isArrived ||
      tripStatus === 'IN_PROGRESS');

  // Bước hiện tại (0..4):
  // 0: Đặt vé (luôn xong)
  // 1: Chốt giờ (CURRENT nếu chưa freeze, COMPLETED nếu đã freeze)
  // 2: Đang đón (CURRENT khi xe đang chạy đến đón, COMPLETED khi đã đón)
  // 3: Đã đón (COMPLETED khi đã đón / hoàn thành)
  let completedUpTo = 0; // index lớn nhất đã COMPLETED
  let currentIdx = 1;

  if (isCompleted || isPickedUp) {
    completedUpTo = 3;
    currentIdx = 4; // Cả 4 bước hoàn tất
  } else if (isEnRoute) {
    completedUpTo = 1;
    currentIdx = 2;
  } else if (isFrozen) {
    completedUpTo = 1;
    currentIdx = 2;
  } else {
    completedUpTo = 0;
    currentIdx = 1;
  }

  const getStepState = (idx: number): StepState => {
    if (idx <= completedUpTo) return 'COMPLETED';
    if (idx === currentIdx) return 'CURRENT';
    return 'UPCOMING';
  };

  const steps = [
    { id: 'booked', label: 'Đặt vé', icon: Ticket, state: getStepState(0) },
    { id: 'frozen', label: 'Chốt giờ', icon: Clock, state: getStepState(1) },
    { id: 'enroute', label: 'Đang đón', icon: Car, state: getStepState(2) },
    { id: 'picked', label: 'Đã đón', icon: UserCheck, state: getStepState(3) },
  ];

  const captionText = isCompleted
    ? 'Chuyến đi đã hoàn thành an toàn.'
    : isPickedUp
    ? 'Đã đón bạn lên xe — Chúc bạn có chuyến đi thoải mái!'
    : isArrived
    ? 'Tài xế đã có mặt tại điểm đón và đang chờ bạn.'
    : isEnRoute
    ? 'Tài xế đã xuất phát và đang di chuyển tới điểm đón.'
    : isFrozen
    ? `Đã chốt khung giờ đón ${windowRangeStr}. Chờ tài xế xuất phát.`
    : 'Khung giờ đón chính xác sẽ được chốt trước 24 giờ.';

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.cardTitle}>Tiến trình đón khách</Text>
        <View
          style={[
            styles.stepCounterPill,
            (isPickedUp || isCompleted) && styles.stepCounterPillDone,
          ]}
        >
          <Text
            style={[
              styles.stepCounterText,
              (isPickedUp || isCompleted) && styles.stepCounterTextDone,
            ]}
          >
            {isPickedUp || isCompleted
              ? 'Hoàn tất đón'
              : `Bước ${Math.min(currentIdx + 1, 4)}/4`}
          </Text>
        </View>
      </View>

      {/* Hàng ngang 4 mốc tiến trình */}
      <View style={styles.stepperRow}>
        {steps.map((step, idx) => {
          const isLast = idx === steps.length - 1;
          const isDone = step.state === 'COMPLETED';
          const isCurrent = step.state === 'CURRENT';
          const IconComp = step.icon;

          // Thanh nối giữa bước idx và idx+1 sáng xanh nếu bước idx đã hoàn thành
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
                    step.state === 'UPCOMING' && styles.nodeCircleUpcoming,
                  ]}
                >
                  {isDone ? (
                    <Check size={14} color="#FFFFFF" weight="bold" />
                  ) : (
                    <IconComp
                      size={14}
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
        <View
          style={[
            styles.captionDot,
            !isFrozen && !isEnRoute && !isPickedUp && !isCompleted
              ? { backgroundColor: '#F59E0B' }
              : { backgroundColor: '#059669' },
          ]}
        />
        <Text style={styles.captionText}>{captionText}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 15,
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
  stepCounterText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#475569',
  },
  stepCounterTextDone: {
    color: '#059669',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  nodeCol: {
    alignItems: 'center',
    width: 60,
    gap: 6,
  },
  nodeCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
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
  nodeCircleUpcoming: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  nodeLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
  },
  nodeLabelDone: {
    fontFamily: FontFamily.semiBold,
    color: '#334155',
  },
  nodeLabelCurrent: {
    fontFamily: FontFamily.bold,
    color: '#047857',
  },
  connectorBar: {
    flex: 1,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    marginTop: 14,
    marginHorizontal: -4,
  },
  connectorBarDone: {
    backgroundColor: '#059669',
  },
  captionBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  captionDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  captionText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[700],
    lineHeight: 17,
  },
});
