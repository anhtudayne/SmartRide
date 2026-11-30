/**
 * SmartRide — Modern NotificationCard Component
 *
 * Thẻ thông báo bo góc hiện đại, sạch sẽ và giàu ngữ nghĩa:
 * - Tách thẻ nổi tinh tế trên nền porcelain `#F3F7F6`
 * - Tự nhận diện ngữ nghĩa cho cả loại `SYSTEM` (đón khách, đến nơi, thanh toán, tin nhắn...)
 * - Phân biệt rõ trạng thái chưa đọc (viền nhấn xanh ngọc nhẹ + chấm unread + tiêu đề đậm)
 *   và đã đọc (nhẹ nhàng, không rối mắt)
 * - Hiệu ứng nhấn spring mượt mà
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import {
  CheckCircle,
  MapTrifold,
  Gift,
  Bell,
  Car,
  Star,
  XCircle,
  ShieldCheck,
  Info,
  UserCheck,
  FlagCheckered,
  ChatCircleDots,
  Wallet,
  Clock,
} from 'phosphor-react-native';
import Animated, {
  FadeInDown,
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { FontFamily } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { formatTime, formatDateTime } from '@/utils/formatters';
import type {
  Notification,
  NotificationType,
} from '@/types/notification.types';

interface IconTheme {
  icon: any;
  color: string;
  bg: string;
  tag: string;
}

const TYPE_CONFIG: Record<string, IconTheme> = {
  BOOKING_CONFIRMED: {
    icon: CheckCircle,
    color: '#059669',
    bg: '#ECFDF5',
    tag: 'Đặt vé',
  },
  BOOKING_CANCELLED: {
    icon: XCircle,
    color: '#DC2626',
    bg: '#FEF2F2',
    tag: 'Huỷ vé',
  },
  BOOKING_REFUND: {
    icon: Wallet,
    color: '#0284C7',
    bg: '#F0F9FF',
    tag: 'Hoàn tiền',
  },
  TRIP_FROZEN: {
    icon: ShieldCheck,
    color: '#047857',
    bg: '#ECFDF5',
    tag: 'Chốt lịch',
  },
  TRIP_REMINDER: {
    icon: Bell,
    color: '#D97706',
    bg: '#FFFBEB',
    tag: 'Nhắc lịch',
  },
  DRIVER_ARRIVING: {
    icon: Car,
    color: '#059669',
    bg: '#ECFDF5',
    tag: 'Đón khách',
  },
  TRIP_STARTED: {
    icon: MapTrifold,
    color: '#0284C7',
    bg: '#F0F9FF',
    tag: 'Xuất phát',
  },
  TRIP_COMPLETED: {
    icon: FlagCheckered,
    color: '#059669',
    bg: '#ECFDF5',
    tag: 'Hoàn thành',
  },
  PROMOTION: {
    icon: Gift,
    color: '#D97706',
    bg: '#FFFBEB',
    tag: 'Ưu đãi',
  },
  REVIEW_RECEIVED: {
    icon: Star,
    color: '#D97706',
    bg: '#FFFBEB',
    tag: 'Đánh giá',
  },
  REVIEW_REMINDER: {
    icon: Star,
    color: '#D97706',
    bg: '#FFFBEB',
    tag: 'Đánh giá',
  },
  SYSTEM: {
    icon: Info,
    color: '#475569',
    bg: '#F1F5F9',
    tag: 'Hệ thống',
  },
};

function resolveSemanticTheme(notification: Notification): IconTheme {
  const titleLower = (notification.title || '').toLowerCase();
  const type = notification.type as NotificationType;

  if (titleLower.includes('tin nhắn') || titleLower.includes('💬')) {
    return {
      icon: ChatCircleDots,
      color: '#0284C7',
      bg: '#F0F9FF',
      tag: 'Tin nhắn',
    };
  }
  if (titleLower.includes('hoàn tiền')) {
    return TYPE_CONFIG.BOOKING_REFUND;
  }
  if (titleLower.includes('thanh toán')) {
    return {
      icon: CheckCircle,
      color: '#059669',
      bg: '#ECFDF5',
      tag: 'Thanh toán',
    };
  }

  if (type && type !== 'SYSTEM' && TYPE_CONFIG[type]) {
    return TYPE_CONFIG[type];
  }

  if (titleLower.includes('đón khách') || titleLower.includes('lên xe')) {
    return {
      icon: UserCheck,
      color: '#059669',
      bg: '#ECFDF5',
      tag: 'Đã đón',
    };
  }
  if (titleLower.includes('đến điểm đón')) {
    return {
      icon: Car,
      color: '#059669',
      bg: '#ECFDF5',
      tag: 'Điểm đón',
    };
  }
  if (titleLower.includes('đến nơi') || titleLower.includes('hoàn tất')) {
    return {
      icon: FlagCheckered,
      color: '#059669',
      bg: '#ECFDF5',
      tag: 'Hoàn thành',
    };
  }
  if (titleLower.includes('huỷ') || titleLower.includes('vắng mặt')) {
    return TYPE_CONFIG.BOOKING_CANCELLED;
  }

  return TYPE_CONFIG.SYSTEM;
}

interface NotificationCardProps {
  notification: Notification;
  index: number;
  onPress: (notification: Notification) => void;
}

export default function NotificationCard({
  notification,
  index,
  onPress,
}: NotificationCardProps) {
  const scale = useSharedValue(1);
  const config = resolveSemanticTheme(notification);
  const IconComponent = config.icon;
  const isUnread = !notification.isRead;

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      entering={FadeInDown.duration(340).delay(Math.min(index * 45, 260))}
      style={styles.outerWrap}
    >
      <Animated.View style={animStyle}>
        <Pressable
          onPress={() => onPress(notification)}
          onPressIn={() => {
            scale.value = withSpring(0.985, { damping: 16 });
          }}
          onPressOut={() => {
            scale.value = withSpring(1, { damping: 16 });
          }}
          style={[
            styles.card,
            isUnread ? styles.cardUnread : styles.cardRead,
          ]}
        >
          {/* Thanh nhấn mảnh bên trái cho thông báo chưa đọc */}
          {isUnread && <View style={styles.unreadAccentBar} />}

          {/* Biểu tượng ngữ nghĩa bo góc */}
          <View
            style={[
              styles.iconContainer,
              { backgroundColor: config.bg },
              !isUnread && { opacity: 0.78 },
            ]}
          >
            <IconComponent size={20} color={config.color} weight="duotone" />
          </View>

          {/* Nội dung thông báo */}
          <View style={styles.content}>
            <View style={styles.headerRow}>
              <Text
                style={[styles.title, isUnread && styles.titleUnread]}
                numberOfLines={2}
              >
                {notification.title}
              </Text>
              {isUnread && <View style={styles.unreadDot} />}
            </View>

            <Text
              style={[styles.body, !isUnread && styles.bodyRead]}
              numberOfLines={3}
            >
              {notification.body}
            </Text>

            <View style={styles.metaRow}>
              <View style={styles.tagPill}>
                <Text style={styles.tagText}>{config.tag}</Text>
              </View>
              <View style={styles.timeWrap}>
                <Clock size={11} color="#94A3B8" weight="bold" />
                <Text style={styles.time}>
                  {formatNotificationTime(notification.createdAt)}
                </Text>
              </View>
            </View>
          </View>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

function formatNotificationTime(dateString: string): string {
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();

    if (isToday) {
      return `Hôm nay, ${formatTime(d)}`;
    }
    return formatDateTime(d);
  } catch {
    return dateString;
  }
}

const styles = StyleSheet.create({
  outerWrap: {
    paddingHorizontal: Spacing.base,
    marginBottom: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 13,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  cardUnread: {
    borderColor: '#A7F3D0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardRead: {
    borderColor: '#E2E8F0',
    backgroundColor: '#FCFDFD',
  },
  unreadAccentBar: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 3.5,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: '#059669',
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    marginRight: 12,
    flexShrink: 0,
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  title: {
    flex: 1,
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    color: '#475569',
    lineHeight: 19,
  },
  titleUnread: {
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#059669',
    marginTop: 5,
    flexShrink: 0,
  },
  body: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 18,
  },
  bodyRead: {
    color: '#64748B',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 8,
  },
  tagPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  tagText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10.5,
    color: '#475569',
  },
  timeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  time: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#94A3B8',
  },
});
