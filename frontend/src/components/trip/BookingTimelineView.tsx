/**
 * SmartRide — BookingTimelineView Component (Sprint 5 — Task 5.7)
 *
 * Hiển thị tiến trình trực quan 7 mốc của một đặt chỗ:
 * 1. Đặt chỗ thành công (Xác nhận tức thì AUTO_ACCEPT)
 * 2. Tối ưu ghép chuyến ngầm (Sắp xếp lộ trình đón/trả tiện nhất)
 * 3. Chốt lịch cam kết (Freeze T-2h): Khung giờ đón cam kết ±10 phút được khóa cố định
 * 4. Nhắc nhở chuẩn bị (T-30p): Chuẩn bị tại điểm đón đã hẹn
 * 5. Bắt đầu hành trình: Xe xuất phát đón khách
 * 6. Đón bạn tận nơi: Lên xe theo khung giờ cam kết
 * 7. Đến nơi an toàn & Hoàn thành chuyến đi
 *
 * - Mốc đã qua: màu xanh Emerald kèm dấu tick
 * - Mốc hiện tại: viền sáng Emerald nổi bật
 * - Mốc tương lai: màu xám trung tính
 */

import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import {
  CheckCircle,
  LockKey,
  BellRinging,
  Car,
  MapPin,
  FlagCheckered,
  Sparkle,
  CaretDown,
  CaretUp,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';

export interface BookingTimelineViewProps {
  isFrozen: boolean;
  bookingStatus: string;
  tripStatus?: string;
  departureTimeIso?: string;
  windowRangeStr: string;
  promisedTimeStr: string;
  defaultExpanded?: boolean;
}

type StepState = 'COMPLETED' | 'CURRENT' | 'UPCOMING';

interface TimelineMilestone {
  id: string;
  title: string;
  subtitle: string;
  icon: any;
  state: StepState;
}

export default function BookingTimelineView({
  isFrozen,
  bookingStatus,
  tripStatus,
  departureTimeIso,
  windowRangeStr,
  promisedTimeStr,
  defaultExpanded = false,
}: BookingTimelineViewProps) {
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);

  const isCompleted =
    bookingStatus === 'COMPLETED' ||
    bookingStatus === 'DROPPED_OFF' ||
    tripStatus === 'COMPLETED';
  const isPickedUp = bookingStatus === 'PICKED_UP' || bookingStatus === 'IN_TRANSIT';
  const isInProgress = tripStatus === 'IN_PROGRESS' || isPickedUp;

  const minutesUntilDeparture = departureTimeIso
    ? (new Date(departureTimeIso).getTime() - Date.now()) / 60000
    : 999;
  const isWithin30Min = isFrozen && minutesUntilDeparture <= 30 && minutesUntilDeparture > -60;

  // Xác định chỉ số mốc hiện tại (0..6)
  let currentStepIdx = 2; // Mặc định sau khi đặt xong (đã qua bước 0 & 1, đang chờ Freeze ở bước 2)
  if (isCompleted) {
    currentStepIdx = 7; // Tất cả hoàn thành
  } else if (isPickedUp) {
    currentStepIdx = 6; // Đã lên xe, đang tiến tới hoàn thành
  } else if (isInProgress) {
    currentStepIdx = 5; // Xe đã bắt đầu chạy, đang đến đón
  } else if (isWithin30Min) {
    currentStepIdx = 4; // Đã nhắc nhở T-30p, chuẩn bị xe xuất phát
  } else if (isFrozen) {
    currentStepIdx = 3; // Đã chốt lịch Freeze T-2h, đang ở giai đoạn chuẩn bị đón
  }

  const getStepState = (index: number): StepState => {
    if (index < currentStepIdx) return 'COMPLETED';
    if (index === currentStepIdx) return 'CURRENT';
    return 'UPCOMING';
  };

  const milestones: TimelineMilestone[] = [
    {
      id: 'booked',
      title: 'Đặt chỗ thành công (AUTO_ACCEPT)',
      subtitle: 'Xác nhận vé tức thì, giữ ghế an toàn trên chuyến',
      icon: CheckCircle,
      state: getStepState(0),
    },
    {
      id: 'optimized',
      title: 'Tối ưu ghép chuyến ngầm',
      subtitle: 'Sắp xếp thứ tự đón/trả 3 pha tiện lợi nhất',
      icon: Sparkle,
      state: getStepState(1),
    },
    {
      id: 'frozen',
      title: 'Chốt lịch cam kết (Freeze T-2h)',
      subtitle: isFrozen
        ? `Đã khóa khung giờ đón cam kết (±10p): ${windowRangeStr} (Dự kiến ${promisedTimeStr})`
        : 'Khóa lộ trình & chốt khung giờ đón ±10 phút trước khởi hành 2 tiếng',
      icon: LockKey,
      state: getStepState(2),
    },
    {
      id: 'remind',
      title: 'Nhắc nhở chuẩn bị (T-30p)',
      subtitle: 'Gửi thông báo nhắc chuẩn bị tại điểm đón đã hẹn',
      icon: BellRinging,
      state: getStepState(3),
    },
    {
      id: 'started',
      title: 'Bắt đầu hành trình',
      subtitle: isInProgress
        ? 'Tài xế đang di chuyển thực tế và phát tín hiệu GPS trực tiếp'
        : 'Tài xế xuất phát di chuyển theo lộ trình 3 pha đã khóa',
      icon: Car,
      state: getStepState(4),
    },
    {
      id: 'pickup',
      title: 'Đón bạn tận nơi',
      subtitle: isPickedUp
        ? 'Bạn đã lên xe an toàn • Đang trên hành trình về điểm trả'
        : `Lên xe trong khung giờ cam kết ${windowRangeStr}`,
      icon: MapPin,
      state: getStepState(5),
    },
    {
      id: 'completed',
      title: 'Đến nơi an toàn & Hoàn thành',
      subtitle: 'Trả khách tận nơi và kết thúc chuyến đi',
      icon: FlagCheckered,
      state: getStepState(6),
    },
  ];

  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => {
          Haptics.selectionAsync();
          setExpanded((prev) => !prev);
        }}
        style={styles.headerToggle}
      >
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.statusDot,
              isFrozen ? styles.statusDotFrozen : styles.statusDotPending,
            ]}
          />
          <Text style={styles.headerTitle}>
            Tiến trình chuyến đi:{' '}
            <Text style={styles.headerCurrentLabel}>
              {isCompleted
                ? 'Đã hoàn thành'
                : isPickedUp
                ? 'Đang trên xe về điểm trả'
                : isInProgress
                ? 'Tài xế đang trên đường đón bạn'
                : isFrozen
                ? 'Đã chốt lịch cam kết (±10p)'
                : 'Đang tối ưu lộ trình (Chờ Freeze T-2h)'}
            </Text>
          </Text>
        </View>
        <View style={styles.toggleIconWrap}>
          <Text style={styles.toggleText}>{expanded ? 'Thu gọn' : 'Chi tiết'}</Text>
          {expanded ? (
            <CaretUp size={14} color={BRAND_COLOR} weight="bold" />
          ) : (
            <CaretDown size={14} color={BRAND_COLOR} weight="bold" />
          )}
        </View>
      </Pressable>

      {expanded && (
        <View style={styles.timelineList}>
          {milestones.map((m, idx) => {
            const isLast = idx === milestones.length - 1;
            const isDone = m.state === 'COMPLETED';
            const isCurrent = m.state === 'CURRENT';
            const IconComp = m.icon;

            return (
              <View key={m.id} style={styles.stepRow}>
                <View style={styles.indicatorCol}>
                  <View
                    style={[
                      styles.circle,
                      isDone && styles.circleCompleted,
                      isCurrent && styles.circleCurrent,
                      m.state === 'UPCOMING' && styles.circleUpcoming,
                    ]}
                  >
                    {isDone ? (
                      <CheckCircle size={15} color="#FFFFFF" weight="fill" />
                    ) : (
                      <IconComp
                        size={14}
                        color={isCurrent ? BRAND_COLOR : Colors.neutral[400]}
                        weight={isCurrent ? 'fill' : 'regular'}
                      />
                    )}
                  </View>
                  {!isLast && (
                    <View
                      style={[
                        styles.connectorLine,
                        isDone ? styles.connectorCompleted : styles.connectorUpcoming,
                      ]}
                    />
                  )}
                </View>

                <View style={[styles.stepContent, !isLast && styles.stepContentSpaced]}>
                  <View style={styles.stepTitleRow}>
                    <Text
                      style={[
                        styles.stepTitle,
                        isDone && styles.stepTitleCompleted,
                        isCurrent && styles.stepTitleCurrent,
                        m.state === 'UPCOMING' && styles.stepTitleUpcoming,
                      ]}
                    >
                      {m.title}
                    </Text>
                    {isCurrent && (
                      <View style={styles.currentBadge}>
                        <Text style={styles.currentBadgeText}>Hiện tại</Text>
                      </View>
                    )}
                  </View>
                  <Text
                    style={[
                      styles.stepSub,
                      isCurrent && styles.stepSubCurrent,
                    ]}
                  >
                    {m.subtitle}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#F8FAF9',
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#E5EFEA',
    overflow: 'hidden',
  },
  headerToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusDotFrozen: {
    backgroundColor: '#00B37D',
  },
  statusDotPending: {
    backgroundColor: '#F59E0B',
  },
  headerTitle: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[700],
    flex: 1,
  },
  headerCurrentLabel: {
    fontFamily: FontFamily.bold,
    color: Colors.neutral[900],
  },
  toggleIconWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  toggleText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: BRAND_COLOR,
  },
  timelineList: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#EBF2EE',
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  indicatorCol: {
    alignItems: 'center',
    width: 24,
  },
  circle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleCompleted: {
    backgroundColor: '#00B37D',
  },
  circleCurrent: {
    backgroundColor: '#E6F9F2',
    borderWidth: 2,
    borderColor: '#00B37D',
  },
  circleUpcoming: {
    backgroundColor: Colors.neutral[100],
    borderWidth: 1,
    borderColor: Colors.neutral[300],
  },
  connectorLine: {
    width: 2,
    flex: 1,
    minHeight: 16,
    marginVertical: 2,
  },
  connectorCompleted: {
    backgroundColor: '#00B37D',
  },
  connectorUpcoming: {
    backgroundColor: Colors.neutral[200],
  },
  stepContent: {
    flex: 1,
    paddingTop: 2,
  },
  stepContentSpaced: {
    paddingBottom: 10,
  },
  stepTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  stepTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    flex: 1,
  },
  stepTitleCompleted: {
    color: Colors.neutral[900],
  },
  stepTitleCurrent: {
    fontFamily: FontFamily.bold,
    color: '#008055',
  },
  stepTitleUpcoming: {
    color: Colors.neutral[500],
  },
  currentBadge: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  currentBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    color: '#065F46',
  },
  stepSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  stepSubCurrent: {
    color: '#047857',
    fontFamily: FontFamily.medium,
  },
});

