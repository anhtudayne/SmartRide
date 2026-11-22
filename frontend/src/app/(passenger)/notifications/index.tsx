/**
 * SmartRide — Notifications Screen
 *
 * Danh sách thông báo chuyên nghiệp:
 * - Nền trắng sạch, phân nhóm: Hôm nay / Hôm qua / Trước đó
 * - Header cố định với nút Đọc tất cả
 * - Chấm unread màu xanh ngọc lục bảo
 * - Bottom padding chuẩn tránh bị TabBar che khuất
 */

import React, { useCallback, useMemo } from 'react';
import { View, Text, SectionList, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { CheckCircle } from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import LottieView from 'lottie-react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useChatStore } from '@/stores/useChatStore';
import NotificationCard from '@/components/notifications/NotificationCard';
import { getDateGroup } from '@/utils/formatters';
import type { Notification } from '@/types/notification.types';

interface NotificationSection {
  title: string;
  data: Notification[];
}

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    notifications,
    unreadCount,
    isLoading,
    fetchNotifications,
    markAsRead,
    markAllRead,
  } = useNotificationStore();

  useFocusEffect(
    useCallback(() => {
      fetchNotifications();
    }, [fetchNotifications]),
  );

  const handleNotificationPress = useCallback(
    async (notification: Notification) => {
      Haptics.selectionAsync();
      if (!notification.isRead) {
        await markAsRead(notification.id);
      }
      if (
        notification.title?.includes('Tin nhắn') ||
        notification.title?.includes('💬')
      ) {
        const refBookingId =
          notification.data?.referenceId || (notification as any).referenceId;
        if (refBookingId) {
          useChatStore.getState().openChat({
            bookingId: Number(refBookingId),
            initialRole: 'DRIVER',
          });
          return;
        }
      }
      if (
        notification.type === 'TRIP_STARTED' ||
        notification.type === 'DRIVER_ARRIVING'
      ) {
        const refTripId =
          notification.data?.tripId || notification.data?.referenceId;
        router.push({
          pathname: '/(passenger)/trips/live-tracking' as any,
          params: refTripId ? { tripId: String(refTripId) } : undefined,
        });
      } else if (
        notification.type === 'TRIP_FROZEN' ||
        notification.type === 'BOOKING_CONFIRMED' ||
        notification.type === 'TRIP_REMINDER'
      ) {
        router.push('/(passenger)/trips' as any);
      }
    },
    [markAsRead, router],
  );

  const handleMarkAllRead = useCallback(() => {
    markAllRead();
  }, [markAllRead]);

  // Nhóm danh sách thông báo theo ngày (Hôm nay / Hôm qua / Trước đó)
  const sections = useMemo<NotificationSection[]>(() => {
    if (!notifications || notifications.length === 0) return [];

    const todayList: Notification[] = [];
    const yesterdayList: Notification[] = [];
    const earlierList: Notification[] = [];

    notifications.forEach((item) => {
      const grp = getDateGroup(item.createdAt);
      if (grp === 'Hôm nay') todayList.push(item);
      else if (grp === 'Hôm qua') yesterdayList.push(item);
      else earlierList.push(item);
    });

    const result: NotificationSection[] = [];
    if (todayList.length > 0) result.push({ title: 'Hôm nay', data: todayList });
    if (yesterdayList.length > 0) result.push({ title: 'Hôm qua', data: yesterdayList });
    if (earlierList.length > 0) result.push({ title: 'Trước đó', data: earlierList });

    return result;
  }, [notifications]);

  const renderItem = useCallback(
    ({ item, index }: { item: Notification; index: number }) => (
      <NotificationCard
        notification={item}
        index={index}
        onPress={handleNotificationPress}
      />
    ),
    [handleNotificationPress],
  );

  const renderSectionHeader = ({ section: { title } }: { section: { title: string } }) => (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );

  const keyExtractor = useCallback((item: Notification) => item.id, []);

  const renderEmpty = () => (
    <Animated.View entering={FadeIn.duration(500)} style={styles.emptyContainer}>
      <LottieView
        source={require('@/assets/lottie/empty_notification.json')}
        autoPlay
        loop
        style={styles.emptyLottie}
      />
      <Text style={styles.emptyTitle}>Chưa có thông báo nào</Text>
      <Text style={styles.emptySubtitle}>
        Bạn sẽ nhận thông báo khi có cập nhật{'\n'}về chuyến đi và khuyến mãi
      </Text>
    </Animated.View>
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* ─── Header ─── */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Thông báo</Text>
        {unreadCount > 0 && (
          <Pressable
            onPress={handleMarkAllRead}
            style={({ pressed }) => [
              styles.markAllButton,
              pressed && styles.markAllPressed,
            ]}
            hitSlop={8}
          >
            <CheckCircle size={15} color={BRAND_COLOR} weight="fill" />
            <Text style={styles.markAllText}>Đọc tất cả</Text>
          </Pressable>
        )}
      </View>

      {/* ─── Grouped Notification List ─── */}
      <SectionList
        sections={sections}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        keyExtractor={keyExtractor}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listContent,
          notifications.length === 0 && styles.listEmpty,
        ]}
        ListEmptyComponent={!isLoading ? renderEmpty : null}
        refreshControl={
          <RefreshControl
            refreshing={isLoading}
            onRefresh={fetchNotifications}
            tintColor={BRAND_COLOR}
            colors={[BRAND_COLOR]}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.title,
    color: '#0F172A',
  },
  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#E6F9F2',
  },
  markAllPressed: {
    backgroundColor: '#B3EDDA',
  },
  markAllText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: '#008055',
  },
  sectionHeader: {
    backgroundColor: '#F8FAF9',
    paddingHorizontal: Spacing.base,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sectionTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  listContent: {
    paddingBottom: 32, // Khoảng đệm an toàn trên tab bar cố định
  },
  listEmpty: {
    flex: 1,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    gap: Spacing.md,
    paddingTop: 60,
  },
  emptyLottie: {
    width: 180,
    height: 180,
  },
  emptyTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.subtitle,
    color: '#334155',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.body,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 22,
  },
});
