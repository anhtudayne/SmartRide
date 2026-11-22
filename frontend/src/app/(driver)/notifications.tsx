/**
 * SmartRide — Driver Notifications Screen
 *
 * Màn hình danh sách thông báo dành riêng cho Tài xế:
 * - Xem toàn bộ thông báo hệ thống, thông báo chuyến xe và tin nhắn từ khách hàng
 * - Nút bấm trực tiếp để mở phòng chat với khách
 * - Chấm unread và nút "Đánh dấu tất cả đã đọc"
 */

import React, { useCallback, useMemo } from 'react';
import { View, Text, SectionList, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { CaretLeft, CheckCircle } from 'phosphor-react-native';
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

export default function DriverNotificationsScreen() {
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

      // Nếu là tin nhắn từ hành khách -> Mở ngay phòng chat
      if (
        notification.title?.includes('Tin nhắn') ||
        notification.title?.includes('💬')
      ) {
        const refBookingId =
          notification.data?.referenceId || (notification as any).referenceId;
        if (refBookingId) {
          useChatStore.getState().openChat({
            bookingId: Number(refBookingId),
            initialRole: 'PASSENGER',
          });
          return;
        }
      }

      // Nếu là thông báo chuyến đi
      const refTripId =
        notification.data?.tripId ||
        notification.data?.referenceId ||
        (notification as any).tripId;
      if (refTripId) {
        router.push(`/(driver)/trip-detail?tripId=${refTripId}` as any);
      } else {
        router.push('/(driver)/trips' as any);
      }
    },
    [markAsRead, router],
  );

  const handleMarkAllRead = useCallback(() => {
    markAllRead();
  }, [markAllRead]);

  // Phân nhóm theo ngày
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
      <Text style={styles.sectionHeaderText}>{title}</Text>
    </View>
  );

  const renderEmpty = () => {
    if (isLoading) return null;
    return (
      <View style={styles.emptyContainer}>
        <LottieView
          source={require('@/assets/lottie/empty_notification.json')}
          autoPlay
          loop
          style={styles.emptyAnimation}
        />
        <Text style={styles.emptyTitle}>Chưa có thông báo nào</Text>
        <Text style={styles.emptySubtitle}>
          Các cập nhật về cuốc xe, xác nhận đón khách và tin nhắn từ hành khách sẽ xuất hiện ở đây
        </Text>
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable
            onPress={() => router.back()}
            style={styles.backButton}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <CaretLeft size={24} color="#0F172A" weight="bold" />
          </Pressable>
          <Text style={styles.headerTitle}>Thông báo</Text>
          {unreadCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
            </View>
          )}
        </View>

        {unreadCount > 0 && (
          <Pressable
            onPress={handleMarkAllRead}
            style={styles.markAllButton}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <CheckCircle size={16} color={BRAND_COLOR} weight="bold" />
            <Text style={styles.markAllText}>Đã đọc tất cả</Text>
          </Pressable>
        )}
      </View>

      {/* Danh sách thông báo */}
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        ListEmptyComponent={renderEmpty}
        contentContainerStyle={[
          styles.listContent,
          sections.length === 0 && styles.listContentEmpty,
          { paddingBottom: insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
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
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    color: '#0F172A',
  },
  badge: {
    backgroundColor: '#EF4444',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#ECFDF5',
  },
  markAllText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: BRAND_COLOR,
  },
  sectionHeader: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 16,
    paddingBottom: 8,
  },
  sectionHeaderText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.caption,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  listContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 8,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    paddingBottom: 80,
  },
  emptyAnimation: {
    width: 160,
    height: 160,
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: '#1E293B',
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
});
