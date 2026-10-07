/**
 * SmartRide — Notification Store (Zustand)
 *
 * State management cho Notifications Screen + unread badge.
 */

import { create } from 'zustand';
import type { Notification } from '@/types/notification.types';
import { mockNotificationService } from '@/services/mockNotificationService';

interface NotificationState {
  // State
  notifications: Notification[];
  unreadCount: number;
  isLoading: boolean;

  // Actions
  fetchNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  fetchUnreadCount: () => Promise<void>;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  // ─── Initial State ───
  notifications: [],
  unreadCount: 0,
  isLoading: true,

  // ─── Actions ───

  /** Fetch tất cả notifications */
  fetchNotifications: async () => {
    set({ isLoading: true });
    try {
      const notifications = await mockNotificationService.getNotifications();
      const unreadCount = notifications.filter((n) => !n.isRead).length;
      set({ notifications, unreadCount, isLoading: false });
    } catch {
      set({ isLoading: false });
    }
  },

  /** Mark 1 notification as read */
  markAsRead: async (id: string) => {
    await mockNotificationService.markAsRead(id);
    const notifications = get().notifications.map((n) =>
      n.id === id ? { ...n, isRead: true } : n,
    );
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    set({ notifications, unreadCount });
  },

  /** Mark all as read */
  markAllRead: async () => {
    await mockNotificationService.markAllRead();
    const notifications = get().notifications.map((n) => ({ ...n, isRead: true }));
    set({ notifications, unreadCount: 0 });
  },

  /** Fetch unread count only (for badge) */
  fetchUnreadCount: async () => {
    const unreadCount = await mockNotificationService.getUnreadCount();
    set({ unreadCount });
  },
}));
