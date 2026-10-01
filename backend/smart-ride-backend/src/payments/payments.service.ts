import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { BookingStatus, PaymentStatus } from '@prisma/client';

/**
 * Interface trừu tượng cho payment provider
 */
export interface PaymentProvider {
  processPayment(amount: number, bookingId: number): Promise<{ success: boolean; transactionRef?: string }>;
}

/**
 * Mock payment provider — trả SUCCESS sau 1-2s delay giả lập
 */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  private readonly logger = new Logger(MockPaymentProvider.name);

  async processPayment(amount: number, bookingId: number) {
    this.logger.log(
      `💳 [MOCK PAYMENT] Processing ${amount} VND for booking #${bookingId}`,
    );

    // Giả lập delay 1-2 giây
    await new Promise((resolve) =>
      setTimeout(resolve, 1000 + Math.random() * 1000),
    );

    this.logger.log(
      `✅ [MOCK PAYMENT] Payment successful for booking #${bookingId}`,
    );

    return {
      success: true,
      transactionRef: `MOCK-${Date.now()}-${bookingId}`,
    };
  }
}

@Injectable()
export class PaymentsService {
  private readonly paymentProvider: PaymentProvider;

  constructor(private prisma: PrismaService) {
    this.paymentProvider = new MockPaymentProvider();
  }

  /**
   * UC-05: Thanh toán booking
   */
  async pay(bookingId: number, passengerId: number) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { payment: true },
    });

    if (!booking) {
      throw new NotFoundException('Booking không tồn tại');
    }

    if (booking.passengerId !== passengerId) {
      throw new BadRequestException('Booking không thuộc về bạn');
    }

    if (booking.status !== BookingStatus.PENDING && booking.status !== BookingStatus.CONFIRMED) {
      throw new BadRequestException(
        'Chỉ có thể thanh toán booking đang chờ hoặc đã xác nhận',
      );
    }

    if (booking.payment?.status === PaymentStatus.COMPLETED) {
      throw new BadRequestException('Booking đã được thanh toán');
    }

    // Process payment via mock provider
    const result = await this.paymentProvider.processPayment(
      Number(booking.totalPrice),
      bookingId,
    );

    if (result.success) {
      // Create or update payment record
      const payment = await this.prisma.payment.upsert({
        where: { bookingId },
        create: {
          bookingId,
          amount: booking.totalPrice,
          status: PaymentStatus.COMPLETED,
          paidAt: new Date(),
        },
        update: {
          status: PaymentStatus.COMPLETED,
          paidAt: new Date(),
        },
      });

      // Confirm booking if in PENDING
      if (booking.status === BookingStatus.PENDING) {
        await this.prisma.booking.update({
          where: { id: bookingId },
          data: {
            status: BookingStatus.CONFIRMED,
            bookedAt: new Date(),
          },
        });
      }

      return {
        message: 'Thanh toán thành công',
        payment,
      };
    }

    throw new BadRequestException('Thanh toán thất bại');
  }

  /**
   * Lấy thông tin thanh toán
   */
  async findByBooking(bookingId: number) {
    return this.prisma.payment.findUnique({
      where: { bookingId },
    });
  }
}
