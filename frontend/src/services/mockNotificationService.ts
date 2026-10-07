/**
 * SmartRide — Mock Notification Service
 *
 * Dữ liệu giả lập cho Notifications Screen.
 * Sẽ thay bằng API thực ở Stage 6.
 */

import type { Notification } from '@/types/notification.types';

// ─── Mock Data ───

const notifications: Notification[] = [
  {
    id: 'noti-1',
    type: 'BOOKING_CONFIRMED',
    title: 'Đặt chỗ thành công!',
    body: 'Chuyến TP.HCM → Đà Lạt ngày 12/09 đã được xác nhận. Tài xế Minh sẽ đón bạn.',
    isRead: false,
    createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    data: { tripId: '123', bookingId: '456' },
  },
  {
    id: 'noti-2',
    type: 'DRIVER_ARRIVING',
    title: 'Tài xế đang đến đón bạn',
    body: 'Tài xế Minh • Toyota Innova • 43A-12345 sẽ đến trong 12 phút.',
    isRead: false,
    createdAt: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
    data: { tripId: '123' },
  },
  {
    id: 'noti-3',
    type: 'PROMOTION',
    title: 'Ưu đãi 30% chuyến Đà Lạt',
    body: 'Giảm 30% cho lần đặt đầu tiên trên tuyến TP.HCM → Đà Lạt. Áp dụng đến 30/10.',
    isRead: false,
    createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'noti-4',
    type: 'TRIP_COMPLETED',
    title: 'Chuyến đi hoàn thành',
    body: 'Chuyến TP.HCM → Vũng Tàu đã hoàn thành. Hãy đánh giá tài xế để nhận 50 điểm thưởng!',
    isRead: true,
    createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    data: { tripId: '120', reviewable: true },
  },
  {
    id: 'noti-5',
    type: 'TRIP_REMINDER',
    title: 'Nhắc nhở chuyến đi',
    body: 'Bạn có chuyến đi TP.HCM → Cần Thơ vào ngày mai lúc 06:00. Đừng quên chuẩn bị!',
    isRead: true,
    createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    data: { tripId: '118' },
  },
  {
    id: 'noti-6',
    type: 'REVIEW_RECEIVED',
    title: 'Bạn nhận được đánh giá mới',
    body: 'Tài xế Nam đã đánh giá bạn 5 ⭐. "Hành khách lịch sự, đúng giờ!"',
    isRead: true,
    createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'noti-7',
    type: 'SYSTEM',
    title: 'Cập nhật ứng dụng',
    body: 'SmartRide phiên bản 2.0 đã sẵn sàng! Cập nhật ngay để trải nghiệm tính năng mới.',
    isRead: true,
    createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: 'noti-8',
    type: 'BOOKING_CANCELLED',
    title: 'Chuyến đi bị hủy',
    body: 'Chuyến TP.HCM → Phan Thiết ngày 20/08 đã bị hủy bởi tài xế. Bạn đã được hoàn tiền.',
    isRead: true,
    createdAt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString(),
    data: { tripId: '110', refunded: true },
  },
];

// ─── Service Functions ───

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const mockNotificationService = {
  /** Lấy danh sách thông báo */
  getNotifications: async (): Promise<Notification[]> => {
    await delay(500);
    return [...notifications];
  },

  /** Đánh dấu đã đọc */
  markAsRead: async (id: string): Promise<void> => {
    await delay(200);
    const noti = notifications.find((n) => n.id === id);
    if (noti) noti.isRead = true;
  },

  /** Đánh dấu tất cả đã đọc */
  markAllRead: async (): Promise<void> => {
    await delay(300);
    notifications.forEach((n) => (n.isRead = true));
  },

  /** Đếm số thông báo chưa đọc */
  getUnreadCount: async (): Promise<number> => {
    await delay(100);
    return notifications.filter((n) => !n.isRead).length;
  },
};
