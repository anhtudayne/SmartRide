/**
 * SmartRide — NotificationCard Component
 *
 * Card hiển thị 1 thông báo trong Notifications Screen:
 * - Nền trắng (#FFFFFF) cho cả đã đọc và chưa đọc (bỏ nền xanh toàn bộ)
 * - Chưa đọc: Tiêu đề đậm + chấm xanh ngọc lục bảo (8px) nổi bật
 * - Đã đọc: Chữ thường, nền sạch sẽ
 * - Icon hình vuông bo góc 8px (Radius.chip) với màu ngữ nghĩa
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
} from 'phosphor-react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { formatTime, formatDateTime } from '@/utils/formatters';
import type { Notification, NotificationType } from '@/types/notification.types';

// ─── Semantic icons & colors per notification type ───
const TYPE_CONFIG: Record<
  NotificationType,
  { icon: any; color: string; bg: string }
> = {
  BOOKING_CONFIRMED: {
    icon: CheckCircle,
    color: '#065F46',
    bg: '#ECFDF5',
  },
  BOOKING_CANCELLED: {
    icon: XCircle,
    color: '#991B1B',
    bg: '#FEF2F2',
  },
  TRIP_FROZEN: {
    icon: ShieldCheck,
    color: '#065F46',
    bg: '#ECFDF5',
  },
  TRIP_REMINDER: {
    icon: Bell,
    color: '#92400E',
    bg: '#FFFBEB',
  },
  DRIVER_ARRIVING: {
    icon: Car,
    color: '#008055',
    bg: '#E6F9F2',
  },
  TRIP_STARTED: {
    icon: MapTrifold,
    color: '#1E40AF',
    bg: '#EFF6FF',
  },
  TRIP_COMPLETED: {
    icon: CheckCircle,
    color: '#008055',
    bg: '#E6F9F2',
  },
  PROMOTION: {
    icon: Gift,
    color: '#92400E',
    bg: '#FFFBEB',
  },
  SYSTEM: {
    icon: Info,
    color: '#475569',
    bg: '#F1F5F9',
  },
  REVIEW_RECEIVED: {
    icon: Star,
    color: '#F59E0B',
    bg: '#FFFBEB',
  },
};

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
  const config = TYPE_CONFIG[notification.type] || TYPE_CONFIG.SYSTEM;
  const IconComponent = config.icon;
  const isUnread = !notification.isRead;

  return (
    <Animated.View entering={FadeInRight.duration(350).delay(Math.min(index * 40, 300))}>
      <Pressable
        onPress={() => onPress(notification)}
        style={({ pressed }) => [
          styles.container,
          pressed && styles.pressed,
        ]}
      >
        {/* Semantic Icon with square crisp radius */}
        <View style={[styles.iconContainer, { backgroundColor: config.bg }]}>
          <IconComponent size={20} color={config.color} weight="fill" />
        </View>

        {/* Content */}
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

          <Text style={styles.body} numberOfLines={3}>
            {notification.body}
          </Text>

          <Text style={styles.time}>{formatNotificationTime(notification.createdAt)}</Text>
        </View>
      </Pressable>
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
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.base, // 16px chuẩn
    backgroundColor: '#FFFFFF', // Nền trắng sạch
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  pressed: {
    backgroundColor: '#F8FAF9',
  },
  iconContainer: {
    width: 38,
    height: 38,
    borderRadius: Radius.chip, // 8px vuông vức
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
    marginRight: Spacing.md,
  },
  content: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 3,
  },
  title: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: FontSize.body,
    color: '#334155',
    lineHeight: 20,
  },
  titleUnread: {
    fontFamily: FontFamily.semiBold,
    color: '#0F172A',
    fontWeight: '600',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: BRAND_COLOR,
    alignSelf: 'center',
  },
  body: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: '#64748B',
    lineHeight: 18,
  },
  time: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: '#94A3B8',
    marginTop: 6,
  },
});
