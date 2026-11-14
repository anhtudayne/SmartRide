/**
 * SmartRide — NotificationCard Component
 *
 * Card hiển thị 1 thông báo trong Notifications Screen.
 * - Unread: bg primary.50 + border-left Emerald
 * - Read: bg white, no border accent
 * - Icon tương ứng theo type (Phosphor Icons)
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import {
  CheckCircle,
  MapTrifold,
  Gift,
  Warning,
  Bell,
  Car,
  Star,
  Gear,
  XCircle,
  ShieldCheck,
} from 'phosphor-react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import type { Notification, NotificationType } from '@/types/notification.types';

// ─── Icon + Color mapping per notification type ───
const TYPE_CONFIG: Record<
  NotificationType,
  { icon: any; color: string; bg: string }
> = {
  BOOKING_CONFIRMED: {
    icon: CheckCircle,
    color: Colors.success.dark,
    bg: Colors.success.light,
  },
  BOOKING_CANCELLED: {
    icon: XCircle,
    color: Colors.error.dark,
    bg: Colors.error.light,
  },
  TRIP_FROZEN: {
    icon: ShieldCheck,
    color: Colors.success.dark,
    bg: Colors.success.light,
  },
  TRIP_REMINDER: {
    icon: Bell,
    color: Colors.warning.dark,
    bg: Colors.warning.light,
  },
  DRIVER_ARRIVING: {
    icon: Car,
    color: Colors.primary[700],
    bg: Colors.primary[50],
  },
  TRIP_STARTED: {
    icon: MapTrifold,
    color: Colors.info.dark,
    bg: Colors.info.light,
  },
  TRIP_COMPLETED: {
    icon: CheckCircle,
    color: Colors.primary[600],
    bg: Colors.primary[50],
  },
  PROMOTION: {
    icon: Gift,
    color: Colors.warning.dark,
    bg: Colors.warning.light,
  },
  SYSTEM: {
    icon: Gear,
    color: Colors.neutral[600],
    bg: Colors.neutral[100],
  },
  REVIEW_RECEIVED: {
    icon: Star,
    color: Colors.rating,
    bg: '#FFF8E1',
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

  return (
    <Animated.View entering={FadeInRight.duration(400).delay(index * 60)}>
      <Pressable
        onPress={() => onPress(notification)}
        style={({ pressed }) => [
          styles.container,
          !notification.isRead && styles.unread,
          pressed && styles.pressed,
        ]}
      >
        {/* Unread accent bar */}
        {!notification.isRead && <View style={styles.unreadBar} />}

        {/* Icon */}
        <View style={[styles.iconContainer, { backgroundColor: config.bg }]}>
          <IconComponent size={22} color={config.color} weight="fill" />
        </View>

        {/* Content */}
        <View style={styles.content}>
          <Text
            style={[styles.title, !notification.isRead && styles.titleUnread]}
            numberOfLines={1}
          >
            {notification.title}
          </Text>
          <Text style={styles.body} numberOfLines={3}>
            {notification.body}
          </Text>
          <Text style={styles.time}>{formatTimeAgo(notification.createdAt)}</Text>
        </View>

        {/* Unread dot */}
        {!notification.isRead && <View style={styles.unreadDot} />}
      </Pressable>
    </Animated.View>
  );
}

// ─── Helpers ───

function formatTimeAgo(dateString: string): string {
  const now = Date.now();
  const date = new Date(dateString).getTime();
  const diff = now - date;

  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  if (hours < 24) return `${hours} giờ trước`;
  if (days < 7) return `${days} ngày trước`;
  return new Date(dateString).toLocaleDateString('vi-VN');
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    paddingLeft: Spacing.xl,
    gap: Spacing.md,
    backgroundColor: Colors.neutral[0],
    position: 'relative',
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral[100],
  },
  unread: {
    backgroundColor: Colors.primary[50],
  },
  pressed: {
    backgroundColor: Colors.neutral[100],
  },
  unreadBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: BRAND_COLOR,
  },
  iconContainer: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  content: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[800],
  },
  titleUnread: {
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[900],
  },
  body: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
    lineHeight: 18,
  },
  time: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[400],
    marginTop: 2,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: BRAND_COLOR,
    marginTop: 8,
  },
});
