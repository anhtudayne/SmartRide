import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { NotificationType } from '@prisma/client';

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * Lấy lịch sử tin nhắn của một Booking
   */
  async getMessages(bookingId: number, currentUserId: number) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        passenger: {
          select: {
            id: true,
            fullname: true,
            avatarUrl: true,
            account: { select: { phone: true } },
          },
        },
        trip: {
          include: {
            vehicle: true,
            driver: {
              include: {
                user: {
                  select: {
                    id: true,
                    fullname: true,
                    avatarUrl: true,
                    account: { select: { phone: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!booking) {
      throw new NotFoundException('Không tìm thấy thông tin đặt chỗ');
    }

    const driverUserId = booking.trip.driver.user.id;
    const passengerUserId = booking.passengerId;

    if (currentUserId !== driverUserId && currentUserId !== passengerUserId) {
      throw new ForbiddenException('Bạn không thuộc chuyến đi này để xem tin nhắn');
    }

    // Đánh dấu các tin nhắn gửi tới currentUserId là đã đọc
    await this.prisma.chatMessage.updateMany({
      where: {
        bookingId,
        receiverId: currentUserId,
        isRead: false,
      },
      data: { isRead: true },
    });

    const messages = await this.prisma.chatMessage.findMany({
      where: { bookingId },
      orderBy: { sentAt: 'asc' },
      select: {
        id: true,
        bookingId: true,
        senderId: true,
        receiverId: true,
        content: true,
        isRead: true,
        sentAt: true,
      },
    });

    const isCurrentDriver = currentUserId === driverUserId;
    const partnerUser = isCurrentDriver ? booking.passenger : booking.trip.driver.user;

    return {
      bookingId,
      tripId: booking.tripId,
      partner: {
        id: partnerUser.id,
        name: partnerUser.fullname,
        avatarUrl: partnerUser.avatarUrl,
        phone: partnerUser.account?.phone,
        role: isCurrentDriver ? 'PASSENGER' : 'DRIVER',
        vehicleLabel: isCurrentDriver
          ? undefined
          : `${booking.trip.vehicle.brand} ${booking.trip.vehicle.model} • ${booking.trip.vehicle.licensePlate}`,
      },
      messages,
    };
  }

  /**
   * Gửi tin nhắn mới trong booking
   */
  async sendMessage(bookingId: number, senderUserId: number, content: string) {
    const trimmedContent = content?.trim();
    if (!trimmedContent) {
      throw new BadRequestException('Nội dung tin nhắn không được để trống');
    }

    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        trip: {
          include: {
            driver: {
              include: {
                user: { select: { id: true } },
              },
            },
          },
        },
      },
    });

    if (!booking) {
      throw new NotFoundException('Không tìm thấy thông tin đặt chỗ');
    }

    const driverUserId = booking.trip.driver.user.id;
    const passengerUserId = booking.passengerId;

    let receiverUserId: number;
    if (senderUserId === passengerUserId) {
      receiverUserId = driverUserId;
    } else if (senderUserId === driverUserId) {
      receiverUserId = passengerUserId;
    } else {
      throw new ForbiddenException('Bạn không thuộc chuyến đi này để gửi tin nhắn');
    }

    const message = await this.prisma.chatMessage.create({
      data: {
        bookingId,
        senderId: senderUserId,
        receiverId: receiverUserId,
        content: trimmedContent,
      },
      select: {
        id: true,
        bookingId: true,
        senderId: true,
        receiverId: true,
        content: true,
        isRead: true,
        sentAt: true,
      },
    });

    // Tạo thông báo đẩy In-app cho người nhận tin nhắn
    try {
      const senderUser = await this.prisma.user.findUnique({
        where: { id: senderUserId },
        select: { fullname: true },
      });
      const senderName =
        senderUser?.fullname || (senderUserId === driverUserId ? 'Tài xế' : 'Hành khách');
      const snippet =
        trimmedContent.length > 80 ? trimmedContent.slice(0, 80) + '...' : trimmedContent;

      await this.notificationsService.create(
        receiverUserId,
        NotificationType.SYSTEM,
        `💬 Tin nhắn mới từ ${senderName}`,
        snippet,
        bookingId,
      );
    } catch {
      // Bỏ qua lỗi tạo thông báo để không ảnh hưởng luồng gửi tin nhắn chính
    }

    return message;
  }
}
