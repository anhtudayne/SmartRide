import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationType } from '@prisma/client';

@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Tạo thông báo in-app
   */
  async create(
    userId: number,
    type: NotificationType,
    title: string,
    body: string,
    referenceId?: number,
  ) {
    return this.prisma.notification.create({
      data: {
        userId,
        notificationType: type,
        title,
        body,
        referenceId,
      },
    });
  }

  /**
   * Lấy danh sách thông báo của user
   */
  async findByUser(userId: number, limit = 50) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  /**
   * Đánh dấu đã đọc
   */
  async markAsRead(notificationId: number, userId: number) {
    return this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { isRead: true },
    });
  }

  /**
   * Đánh dấu tất cả đã đọc
   */
  async markAllAsRead(userId: number) {
    return this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
  }

  /**
   * Đếm thông báo chưa đọc
   */
  async countUnread(userId: number) {
    return this.prisma.notification.count({
      where: { userId, isRead: false },
    });
  }
}
