/**
 * SmartRide — useNotificationSync Hook (Sprint 5 — Task 5.6e)
 *
 * Đồng bộ In-App Notification toàn cục cho cả Hành khách và Tài xế:
 * - Polling định kỳ mỗi 15 giây khi ứng dụng ở trạng thái active (AppState === 'active')
 * - Tự động cập nhật danh sách thông báo & badge số lượng chưa đọc trên CustomTabBar
 * - Cơ chế chống lặp Toast bằng `lastNotifiedId`: chỉ hiển thị Toast In-App 1 lần duy nhất
 *   khi phát hiện thông báo chưa đọc mới (như TRIP_FROZEN khi chốt lịch T-2h).
 */

import { useEffect, useRef, useCallback } from 'react';
import { AppState } from 'react-native';
import { useRouter } from 'expo-router';
import Toast from 'react-native-toast-message';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useChatStore } from '@/stores/useChatStore';
import { notificationService } from '@/services/notificationService';

// Lưu vết ID thông báo mới nhất đã hiển thị Toast theo từng userId (chống lặp Toast và hỗ trợ đổi tài khoản test)
const lastNotifiedIdByUser: Record<string, string> = {};
const realtimeNotificationListeners = new Set<(notif: any) => void>();

export function onRealtimeNotificationReceived(
  listener: (notif: any) => void,
): () => void {
  realtimeNotificationListeners.add(listener);
  return () => {
    realtimeNotificationListeners.delete(listener);
  };
}

export function useNotificationSync(
  role: 'PASSENGER' | 'DRIVER' = 'PASSENGER',
  onNewNotification?: (notif: any) => void,
) {
  const router = useRouter();
  const accessToken = useAuthStore((s) => s.accessToken);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const syncNotifications = useCallback(async () => {
    if (!accessToken) return;

    try {
      const list = await notificationService.getNotifications();
      const unreadCount = list.filter((n) => !n.isRead).length;

      useNotificationStore.setState({
        notifications: list,
        unreadCount,
        isLoading: false,
      });

      const userKey = String(currentUserId || role);
      const newestUnread = list.find((n) => !n.isRead);
      const prevNotifiedId = lastNotifiedIdByUser[userKey] ?? null;

      if (newestUnread && newestUnread.id !== prevNotifiedId) {
        const prevNumeric = prevNotifiedId ? Number(prevNotifiedId) : 0;
        const currNumeric = Number(newestUnread.id);

        if (Number.isNaN(currNumeric) || currNumeric > prevNumeric) {
          lastNotifiedIdByUser[userKey] = newestUnread.id;

          onNewNotification?.(newestUnread);
          for (const listener of realtimeNotificationListeners) {
            try {
              listener(newestUnread);
            } catch {
              // ignore
            }
          }

          const isChatMessage =
            newestUnread.title?.includes('Tin nhắn') ||
            newestUnread.title?.includes('💬');

          Toast.show({
            type:
              isChatMessage
                ? 'info'
                : newestUnread.type === 'TRIP_FROZEN' ||
                  newestUnread.type === 'TRIP_STARTED'
                ? 'success'
                : 'info',
            text1: newestUnread.title,
            text2: newestUnread.body,
            visibilityTime: 6500,
            onPress: () => {
              Toast.hide();
              const bookingRefId =
                (newestUnread as any).referenceId ||
                (newestUnread as any).data?.referenceId;

              if (isChatMessage && bookingRefId) {
                useChatStore.getState().openChat({
                  bookingId: Number(bookingRefId),
                  initialRole: role === 'DRIVER' ? 'PASSENGER' : 'DRIVER',
                });
                return;
              }

              if (role === 'DRIVER') {
                const targetTripId = (newestUnread as any).tripId || (newestUnread as any).data?.tripId;
                if (targetTripId) {
                  router.push(`/(driver)/trip-detail?tripId=${targetTripId}` as any);
                } else {
                  router.push('/(driver)/trips' as any);
                }
              } else {
                router.push('/(passenger)/notifications' as any);
              }
            },
          });
        }
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời trong lúc polling ngầm
    }
  }, [accessToken, currentUserId, role, router, onNewNotification]);

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    syncNotifications();

    timerRef.current = setInterval(() => {
      if (AppState.currentState === 'active') {
        syncNotifications();
      }
    }, 6000);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        syncNotifications();
      }
    });

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      appStateSub.remove();
    };
  }, [accessToken, syncNotifications]);
}

