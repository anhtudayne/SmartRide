/**
 * SmartRide — Driver Notifications Screen
 *
 * Màn hình thông báo Tài xế đồng bộ Header Gradient & bộ lọc Tất cả / Chưa đọc:
 * - Header Gradient Cyan -> Emerald bo góc, nút quay lại và "Đọc tất cả"
 * - Danh sách thẻ thông báo nổi phân nhóm theo ngày (Hôm nay / Hôm qua / Trước đó)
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
import { ArrowLeft, Checks, BellSlash } from 'phosphor-react-native';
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

export default function DriverNotificationsScreen() {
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
            initialRole: 'PASSENGER',
          });
          return;
        }
      }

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
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    markAllRead();
  }, [markAllRead]);

  const displayedNotifications = useMemo(() => {
    if (filter === 'UNREAD') {
      return notifications.filter((n) => !n.isRead);
    }
    return notifications;
  }, [notifications, filter]);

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
      <Text style={styles.sectionHeaderText}>{title}</Text>
      <View style={styles.sectionCountBadge}>
        <Text style={styles.sectionCountText}>{data.length}</Text>
      </View>
    </View>
  );

  const renderEmpty = () => {
    if (isLoading) return null;
    if (filter === 'UNREAD' && notifications.length > 0) {
      return (
        <Animated.View entering={FadeIn.duration(350)} style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <BellSlash size={36} color="#059669" weight="duotone" />
          </View>
          <Text style={styles.emptyTitle}>Bạn đã đọc hết thông báo</Text>
          <Text style={styles.emptySubtitle}>
            Chuyển sang mục Tất cả để xem lại lịch sử thông báo chuyến đi.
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
          style={styles.emptyAnimation}
        />
        <Text style={styles.emptyTitle}>Chưa có thông báo nào</Text>
        <Text style={styles.emptySubtitle}>
          Các cập nhật về chuyến xe, chốt lịch và tin nhắn từ hành khách sẽ hiển
          thị tại đây.
        </Text>
      </Animated.View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header Gradient bo góc đồng bộ */}
      <LinearGradient
        colors={['#009EFD', '#12C9B4', '#2AF598']}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.headerGradient, { paddingTop: insets.top + Spacing.xs }]}
      >
        <View style={styles.headerOrbTopRight} pointerEvents="none" />

        <View style={styles.headerTopRow}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              router.back();
            }}
            style={styles.backButton}
            hitSlop={8}
          >
            <ArrowLeft size={20} color="#FFFFFF" weight="bold" />
          </Pressable>

          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={styles.headerTitle}>Thông báo</Text>
            <Text style={styles.headerSub}>
              {unreadCount > 0
                ? `${unreadCount} thông báo chưa đọc`
                : 'Tất cả đã được cập nhật'}
            </Text>
          </View>

          {unreadCount > 0 && (
            <Pressable
              onPress={handleMarkAllRead}
              style={({ pressed }) => [
                styles.markAllButton,
                pressed && { opacity: 0.9 },
              ]}
              hitSlop={8}
            >
              <Checks size={15} color="#065F46" weight="bold" />
              <Text style={styles.markAllText}>Đọc tất cả</Text>
            </Pressable>
          )}
        </View>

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

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        ListEmptyComponent={renderEmpty}
        contentContainerStyle={[
          styles.listContent,
          sections.length === 0 && styles.listContentEmpty,
          { paddingBottom: insets.bottom + 36 },
        ]}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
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
  container: {
    flex: 1,
    backgroundColor: SCREEN_BG,
  },
  headerGradient: {
    paddingHorizontal: Spacing.base,
    paddingBottom: 15,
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
    marginBottom: 13,
    paddingTop: 4,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: '#FFFFFF',
  },
  headerSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 1,
  },
  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: Radius.full,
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
  listContent: {
    paddingTop: 2,
  },
  listContentEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: Spacing.base,
    paddingTop: 16,
    paddingBottom: 8,
  },
  sectionHeaderText: {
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
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    paddingVertical: 48,
    gap: 10,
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
  emptyAnimation: {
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
