/**
 * SmartRide — Passenger Notifications Screen
 *
 * Trung tâm thông báo đồng bộ giao diện toàn hệ thống SmartRide:
 * - Header Gradient Cyan -> Emerald bo góc, hiển thị số thông báo chưa đọc & nút "Đọc tất cả"
 * - Bộ lọc nhanh Tất cả / Chưa đọc tích hợp gọn trong Header
 * - Danh sách thông báo dạng thẻ nổi phân nhóm theo ngày (Hôm nay / Hôm qua / Trước đó)
 * - Khoảng đệm đáy an toàn tránh bị Bottom Tab Bar che khuất
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  SectionList,
  Pressable,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Checks, BellSlash } from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import LottieView from 'lottie-react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useChatStore } from '@/stores/useChatStore';
import NotificationCard from '@/components/notifications/NotificationCard';
import { getDateGroup } from '@/utils/formatters';
import type { Notification } from '@/types/notification.types';

const SCREEN_BG = '#F3F7F6';

type NotificationFilter = 'ALL' | 'UNREAD';

interface NotificationSection {
  title: string;
  data: Notification[];
}

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [filter, setFilter] = useState<NotificationFilter>('ALL');
  const [isRefreshing, setIsRefreshing] = useState(false);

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

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await fetchNotifications();
    } finally {
      setIsRefreshing(false);
    }
  }, [fetchNotifications]);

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
        notification.type === 'TRIP_REMINDER' ||
        notification.type === 'TRIP_COMPLETED' ||
        notification.type === 'REVIEW_REMINDER'
      ) {
        router.push('/(passenger)/trips' as any);
      }
    },
    [markAsRead, router],
  );

  const handleMarkAllRead = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    markAllRead();
  }, [markAllRead]);

  const displayedNotifications = useMemo(() => {
    if (filter === 'UNREAD') {
      return notifications.filter((n) => !n.isRead);
    }
    return notifications;
  }, [notifications, filter]);

  // Nhóm danh sách thông báo theo ngày (Hôm nay / Hôm qua / Trước đó)
  const sections = useMemo<NotificationSection[]>(() => {
    if (!displayedNotifications || displayedNotifications.length === 0) {
      return [];
    }

    const todayList: Notification[] = [];
    const yesterdayList: Notification[] = [];
    const earlierList: Notification[] = [];

    displayedNotifications.forEach((item) => {
      const grp = getDateGroup(item.createdAt);
      if (grp === 'Hôm nay') todayList.push(item);
      else if (grp === 'Hôm qua') yesterdayList.push(item);
      else earlierList.push(item);
    });

    const result: NotificationSection[] = [];
    if (todayList.length > 0) result.push({ title: 'Hôm nay', data: todayList });
    if (yesterdayList.length > 0)
      result.push({ title: 'Hôm qua', data: yesterdayList });
    if (earlierList.length > 0)
      result.push({ title: 'Trước đó', data: earlierList });

    return result;
  }, [displayedNotifications]);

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

  const renderSectionHeader = ({
    section: { title, data },
  }: {
    section: NotificationSection;
  }) => (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionCountBadge}>
        <Text style={styles.sectionCountText}>{data.length}</Text>
      </View>
    </View>
  );

  const keyExtractor = useCallback((item: Notification) => item.id, []);

  const renderEmpty = () => {
    if (filter === 'UNREAD' && notifications.length > 0) {
      return (
        <Animated.View entering={FadeIn.duration(350)} style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <BellSlash size={36} color="#059669" weight="duotone" />
          </View>
          <Text style={styles.emptyTitle}>Bạn đã đọc hết thông báo</Text>
          <Text style={styles.emptySubtitle}>
            Không còn thông báo chưa đọc nào. Bạn có thể chuyển sang tab Tất cả
            để xem lại lịch sử thông báo.
          </Text>
        </Animated.View>
      );
    }

    return (
      <Animated.View entering={FadeIn.duration(400)} style={styles.emptyContainer}>
        <LottieView
          source={require('@/assets/lottie/empty_notification.json')}
          autoPlay
          loop
          style={styles.emptyLottie}
        />
        <Text style={styles.emptyTitle}>Chưa có thông báo nào</Text>
        <Text style={styles.emptySubtitle}>
          Mọi cập nhật về vé đặt chỗ, chốt lịch đón xe và hành trình sẽ hiển thị
          tại đây.
        </Text>
      </Animated.View>
    );
  };

  return (
    <View style={styles.screen}>
      {/* ─── Header Gradient bo góc đồng bộ SmartRide ─── */}
      <LinearGradient
        colors={['#009EFD', '#12C9B4', '#2AF598']}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.headerGradient,
          { paddingTop: insets.top + Spacing.sm },
        ]}
      >
        <View style={styles.headerOrbTopRight} pointerEvents="none" />

        <View style={styles.headerTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Thông báo</Text>
            <Text style={styles.headerSub}>
              {unreadCount > 0
                ? `Bạn có ${unreadCount} thông báo chưa đọc`
                : 'Tất cả thông báo đã được cập nhật'}
            </Text>
          </View>

          {unreadCount > 0 && (
            <Pressable
              onPress={handleMarkAllRead}
              style={({ pressed }) => [
                styles.markAllButton,
                pressed && styles.markAllPressed,
              ]}
              hitSlop={8}
            >
              <Checks size={15} color="#065F46" weight="bold" />
              <Text style={styles.markAllText}>Đọc tất cả</Text>
            </Pressable>
          )}
        </View>

        {/* Bộ lọc Tất cả / Chưa đọc đồng bộ dạng segmented bar */}
        <View style={styles.filterBar}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              setFilter('ALL');
            }}
            style={[styles.filterTab, filter === 'ALL' && styles.filterTabActive]}
          >
            <Text
              style={[
                styles.filterText,
                filter === 'ALL' && styles.filterTextActive,
              ]}
            >
              Tất cả ({notifications.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              setFilter('UNREAD');
            }}
            style={[
              styles.filterTab,
              filter === 'UNREAD' && styles.filterTabActive,
            ]}
          >
            <Text
              style={[
                styles.filterText,
                filter === 'UNREAD' && styles.filterTextActive,
              ]}
            >
              Chưa đọc ({unreadCount})
            </Text>
          </Pressable>
        </View>
      </LinearGradient>

      {/* ─── Danh sách thông báo phân nhóm theo ngày ─── */}
      <SectionList
        sections={sections}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        keyExtractor={keyExtractor}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + 100 },
          sections.length === 0 && styles.listEmpty,
        ]}
        ListEmptyComponent={!isLoading ? renderEmpty : null}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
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
    backgroundColor: SCREEN_BG,
  },
  headerGradient: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 16,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#005F73',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 6,
  },
  headerOrbTopRight: {
    position: 'absolute',
    top: -30,
    right: -24,
    width: 136,
    height: 136,
    borderRadius: 68,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  headerSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 2,
  },
  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: Radius.full,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  markAllPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.97 }],
  },
  markAllText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#065F46',
  },
  filterBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 14,
    padding: 4,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 10,
  },
  filterTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  filterText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.94)',
  },
  filterTextActive: {
    fontFamily: FontFamily.bold,
    color: '#065F46',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: Spacing.base,
    paddingTop: 16,
    paddingBottom: 8,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sectionCountBadge: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: Radius.full,
  },
  sectionCountText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#475569',
  },
  listContent: {
    paddingTop: 2,
  },
  listEmpty: {
    flex: 1,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    gap: 10,
    paddingTop: 48,
  },
  emptyIconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyLottie: {
    width: 170,
    height: 170,
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.subtitle,
    color: '#0F172A',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
});
