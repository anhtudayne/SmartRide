/**
 * SmartRide — Notification Service (Real PostgreSQL Backend Integration)
 *
 * Kết nối trực tiếp tới NestJS Backend:
 * - GET /api/notifications
 * - GET /api/notifications/unread-count
 * - PATCH /api/notifications/:id/read
 * - PATCH /api/notifications/read-all
 */

import { api } from './api';
import type { Notification, NotificationType } from '@/types/notification.types';

function mapNotificationType(rawType?: string): NotificationType {
  switch (rawType) {
    case 'BOOKING_CONFIRMED':
    case 'RIDE_REQUEST_MATCH':
      return 'BOOKING_CONFIRMED';
    case 'TRIP_CANCELLED':
      return 'BOOKING_CANCELLED';
    case 'TRIP_FROZEN':
      return 'TRIP_REMINDER';
    case 'DRIVER_ARRIVING':
      return 'DRIVER_ARRIVING';
    case 'TRIP_STARTED':
      return 'TRIP_STARTED';
    case 'REVIEW_REMINDER':
      return 'TRIP_COMPLETED';
    case 'SYSTEM':
    default:
      return 'SYSTEM';
  }
}

export const notificationService = {
  /** Lấy danh sách thông báo thực tế từ PostgreSQL */
  getNotifications: async (): Promise<Notification[]> => {
    const res = await api.get('/notifications');
    const rawList: any[] = Array.isArray(res.data?.data)
      ? res.data.data
      : Array.isArray(res.data)
      ? res.data
      : [];

    return rawList.map((n: any) => ({
      id: String(n.id),
      type: mapNotificationType(n.notificationType || n.type),
      title: n.title || 'Thông báo từ SmartRide',
      body: n.body || '',
      data: n.referenceId ? { referenceId: n.referenceId } : undefined,
      isRead: Boolean(n.isRead),
      createdAt: n.createdAt || new Date().toISOString(),
    }));
  },

  /** Đánh dấu 1 thông báo đã đọc trên PostgreSQL */
  markAsRead: async (id: string): Promise<void> => {
    await api.patch(`/notifications/${id}/read`);
  },

  /** Đánh dấu tất cả đã đọc trên PostgreSQL */
  markAllRead: async (): Promise<void> => {
    await api.patch('/notifications/read-all');
  },

  /** Đếm số thông báo chưa đọc từ PostgreSQL */
  getUnreadCount: async (): Promise<number> => {
    try {
      const res = await api.get('/notifications/unread-count');
      const count = res.data?.data ?? res.data;
      return typeof count === 'number' ? count : Number(count?.count || 0);
    } catch {
      return 0;
    }
  },
};
