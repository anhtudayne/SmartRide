/**
 * SmartRide — Notifications Screen (Stage 3A)
 *
 * Danh sách thông báo với:
 * - FlatList optimized
 * - Mark as read (tap)
 * - Mark all read (header button)
 * - Empty state (Lottie animation)
 * - Stagger entrance animation
 */

import React, { useEffect, useCallback } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { CheckCircle } from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import LottieView from 'lottie-react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { useNotificationStore } from '@/stores/useNotificationStore';
import NotificationCard from '@/components/notifications/NotificationCard';
import type { Notification } from '@/types/notification.types';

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
            <CheckCircle size={16} color={BRAND_COLOR} weight="fill" />
            <Text style={styles.markAllText}>Đọc tất cả</Text>
          </Pressable>
        )}
      </View>

      {/* ─── Notification List ─── */}
      <FlatList
        data={notifications}
        renderItem={renderItem}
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
    backgroundColor: Colors.neutral[0],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral[100],
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    color: Colors.neutral[900],
  },
  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: Colors.primary[50],
  },
  markAllPressed: {
    backgroundColor: Colors.primary[100],
  },
  markAllText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: BRAND_COLOR,
  },
  listContent: {
    paddingBottom: 100, // Tab bar
  },
  listEmpty: {
    flex: 1,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing['2xl'],
    gap: Spacing.md,
  },
  emptyLottie: {
    width: 200,
    height: 200,
  },
  emptyTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.h4,
    color: Colors.neutral[700],
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[500],
    textAlign: 'center',
    lineHeight: 22,
  },
});
