import {
  Injectable,
  Logger,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { PayOS } from '@payos/node';
import { Redis } from 'ioredis';
import {
  TransactionType,
  PaymentStatus,
  BookingStatus,
  NotificationType,
} from '@prisma/client';

@Injectable()
export class PayosService {
  private readonly logger = new Logger(PayosService.name);
  private payos: PayOS;
  private redis: Redis;

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    const clientId = this.config.get<string>('PAYOS_CLIENT_ID');
    const apiKey = this.config.get<string>('PAYOS_API_KEY');
    const checksumKey = this.config.get<string>('PAYOS_CHECKSUM_KEY');

    this.payos = new PayOS({
      clientId: clientId || '',
      apiKey: apiKey || '',
      checksumKey: checksumKey || '',
    });

    this.redis = new Redis({
      host: this.config.get<string>('REDIS_HOST', 'localhost'),
      port: this.config.get<number>('REDIS_PORT', 6379),
      password: this.config.get<string>('REDIS_PASSWORD') || undefined,
    });
    this.redis?.on?.('error', (err) => {
      this.logger.warn(`Redis connection issue in PayosService: ${err.message}`);
    });
  }

  /**
   * Tạo link nạp tiền PayOS (VietQR) cho ví tài xế
   */
  async createDriverTopUpLink(
    userId: number,
    amount: number,
    customReturnUrl?: string,
    customCancelUrl?: string,
  ) {
    if (!amount || amount < 10000) {
      throw new BadRequestException('Số tiền nạp tối thiểu là 10.000đ');
    }

    const driver = await this.prisma.driver.findUnique({
      where: { userId },
      include: { wallet: true, user: true },
    });

    if (!driver) {
      throw new NotFoundException('Không tìm thấy thông tin tài xế');
    }

    // Đảm bảo ví tài xế tồn tại
    let wallet = driver.wallet;
    if (!wallet) {
      wallet = await this.prisma.driverWallet.create({
        data: {
          driverId: driver.id,
          balance: 0,
          minimumBalance: 50000,
        },
      });
    }

    // Sinh orderCode duy nhất (số nguyên dương <= 9007199254740991)
    const orderCode = Number(
      Date.now().toString().slice(-6) + Math.floor(Math.random() * 900 + 100).toString(),
    );

    const returnUrl =
      customReturnUrl ||
      this.config.get<string>('PAYOS_RETURN_URL') ||
      'https://smartride.vn/payment/return';
    const cancelUrl =
      customCancelUrl ||
      this.config.get<string>('PAYOS_CANCEL_URL') ||
      'https://smartride.vn/payment/cancel';

    // Description giới hạn 25 ký tự không dấu theo chuẩn PayOS
    const description = `SR ${driver.id} ${orderCode}`.slice(0, 25);

    try {
      const paymentLink = await this.payos.paymentRequests.create({
        orderCode,
        amount,
        description,
        cancelUrl,
        returnUrl,
        items: [
          {
            name: 'Nap tien vi Tai xe SmartRide',
            quantity: 1,
            price: amount,
          },
        ],
      });

      // Lưu trạng thái chờ vào Redis với TTL 24h
      try {
        await this.redis.set(
          `payos:topup:${orderCode}`,
          JSON.stringify({
            driverId: driver.id,
            walletId: wallet.id,
            amount,
            userId,
            createdAt: new Date().toISOString(),
          }),
          'EX',
          86400,
        );
      } catch (redisErr) {
        this.logger.warn(`Không thể lưu cache Redis cho orderCode ${orderCode}: ${redisErr}`);
      }

      const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?data=${encodeURIComponent(
        paymentLink.qrCode,
      )}&size=350x350`;

      return {
        orderCode: paymentLink.orderCode,
        amount: paymentLink.amount,
        description: paymentLink.description,
        accountNumber: paymentLink.accountNumber,
        accountName: paymentLink.accountName,
        bin: paymentLink.bin,
        checkoutUrl: paymentLink.checkoutUrl,
        qrCode: paymentLink.qrCode,
        qrImageUrl,
        paymentLinkId: paymentLink.paymentLinkId,
        status: paymentLink.status,
      };
    } catch (err: any) {
      this.logger.error(`Tạo payment link PayOS thất bại: ${err?.message || err}`);
      throw new BadRequestException(
        err?.message || 'Không thể tạo liên kết thanh toán PayOS. Vui lòng thử lại.',
      );
    }
  }

  /**
   * Xử lý cộng tiền khi thanh toán PayOS thành công (Đảm bảo Idempotency)
   */
  async handlePaymentSuccess(orderCode: number, amountPaid: number, reference?: string) {
    // 1. Kiểm tra Idempotency — nếu đã cộng tiền rồi thì không cộng lại
    const existingTx = await this.prisma.walletTransaction.findFirst({
      where: {
        transactionRef: String(orderCode),
      },
    });

    if (existingTx) {
      this.logger.log(`Giao dịch PayOS #${orderCode} đã được cộng tiền trước đó.`);
      const wallet = await this.prisma.driverWallet.findUnique({
        where: { id: existingTx.walletId },
      });
      return { success: true, wallet, transaction: existingTx, alreadyProcessed: true };
    }

    // 2. Tìm thông tin giao dịch từ Redis hoặc PayOS
    let driverId: number | null = null;
    let walletId: number | null = null;

    try {
      const cached = await this.redis.get(`payos:topup:${orderCode}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        driverId = parsed.driverId;
        walletId = parsed.walletId;
      }
    } catch (err) {
      this.logger.warn(`Lỗi đọc Redis cache cho orderCode ${orderCode}: ${err}`);
    }

    // Nếu không có trong Redis, tra cứu trực tiếp từ PayOS
    if (!driverId) {
      try {
        const paymentInfo: any = await this.payos.paymentRequests.get(orderCode);
        const desc = paymentInfo?.description || paymentInfo?.transactions?.[0]?.description;
        if (desc) {
          // Format description: 'SR <driverId> <orderCode>'
          const parts = desc.trim().split(' ');
          if (parts.length >= 2 && !isNaN(Number(parts[1]))) {
            driverId = Number(parts[1]);
          }
        }
      } catch (err) {
        this.logger.error(`Tra cứu PayOS payment info thất bại cho orderCode ${orderCode}: ${err}`);
      }
    }

    if (!driverId && !walletId) {
      throw new NotFoundException(`Không xác định được tài xế cho mã giao dịch #${orderCode}`);
    }

    // Tìm ví tài xế
    const wallet = walletId
      ? await this.prisma.driverWallet.findUnique({ where: { id: walletId } })
      : await this.prisma.driverWallet.findUnique({ where: { driverId: driverId! } });

    if (!wallet) {
      throw new NotFoundException(`Không tìm thấy ví cho tài xế #${driverId}`);
    }

    // 3. Thực hiện cộng tiền và ghi lịch sử trong Transaction
    const result = await this.prisma.$transaction(async (tx) => {
      const updatedWallet = await tx.driverWallet.update({
        where: { id: wallet.id },
        data: {
          balance: { increment: amountPaid },
        },
      });

      const transaction = await tx.walletTransaction.create({
        data: {
          walletId: wallet.id,
          type: TransactionType.TOP_UP,
          amount: amountPaid,
          balanceAfter: updatedWallet.balance,
          description: `Nạp tiền ví đối tác qua PayOS (VietQR) #${orderCode}`,
          transactionRef: String(orderCode),
          referenceId: orderCode,
        },
      });

      return {
        wallet: updatedWallet,
        transaction,
      };
    });

    // Xóa cache Redis
    try {
      await this.redis.del(`payos:topup:${orderCode}`);
    } catch {}

    this.logger.log(
      `✅ [PAYOS TOPUP SUCCESS] Đã nạp +${amountPaid.toLocaleString()}đ vào ví #${wallet.id} của tài xế #${driverId || wallet.driverId} (OrderCode: ${orderCode})`,
    );

    return {
      success: true,
      ...result,
      alreadyProcessed: false,
    };
  }

  /**
   * Kiểm tra trạng thái nạp tiền theo orderCode
   */
  async checkTopUpStatus(orderCode: number) {
    // 1. Kiểm tra xem DB đã có giao dịch thành công chưa
    const existingTx = await this.prisma.walletTransaction.findFirst({
      where: { transactionRef: String(orderCode) },
    });

    if (existingTx) {
      const wallet = await this.prisma.driverWallet.findUnique({
        where: { id: existingTx.walletId },
      });
      return {
        status: 'PAID',
        isProcessed: true,
        orderCode,
        amount: Number(existingTx.amount),
        walletBalance: Number(wallet?.balance || 0),
        transaction: existingTx,
      };
    }

    // 2. Tra cứu PayOS
    try {
      const paymentInfo = await this.payos.paymentRequests.get(orderCode);

      if (paymentInfo.status === 'PAID') {
        const topUpResult = await this.handlePaymentSuccess(
          orderCode,
          paymentInfo.amountPaid || paymentInfo.amount,
        );
        return {
          status: 'PAID',
          isProcessed: true,
          orderCode,
          amount: paymentInfo.amountPaid || paymentInfo.amount,
          walletBalance: Number(topUpResult.wallet?.balance || 0),
          transaction: topUpResult.transaction,
        };
      }

      return {
        status: paymentInfo.status,
        isProcessed: false,
        orderCode,
        amount: paymentInfo.amount,
        amountPaid: paymentInfo.amountPaid,
      };
    } catch (err: any) {
      this.logger.error(`Lỗi kiểm tra trạng thái PayOS orderCode #${orderCode}: ${err?.message}`);
      throw new BadRequestException('Không thể tra cứu trạng thái thanh toán từ PayOS');
    }
  }

  /**
   * Tạo link thanh toán PayOS (VietQR) cho vé đặt chỗ của hành khách
   */
  async createBookingPaymentLink(
    bookingId: number,
    passengerUserId: number,
    customReturnUrl?: string,
    customCancelUrl?: string,
  ) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        payment: true,
        trip: {
          include: {
            driver: {
              include: { user: true },
            },
          },
        },
        passenger: true,
      },
    });

    if (!booking) {
      throw new NotFoundException('Không tìm thấy thông tin đặt chỗ');
    }

    if (booking.passengerId !== passengerUserId) {
      throw new BadRequestException('Đặt chỗ này không thuộc về tài khoản của bạn');
    }

    if (booking.status === BookingStatus.CANCELLED) {
      throw new BadRequestException(
        'Đơn giữ chỗ đã bị huỷ hoặc hết thời hạn thanh toán (10 phút). Vui lòng đặt lại chuyến.',
      );
    }

    if (booking.payment?.status === PaymentStatus.COMPLETED) {
      throw new BadRequestException('Chuyến đi này đã được thanh toán thành công');
    }

    const rawAmount = Math.round(Number(booking.totalPrice));
    const amount = rawAmount < 2000 ? 2000 : rawAmount; // PayOS yêu cầu tối thiểu 2.000đ

    // Sinh orderCode duy nhất (<= 9007199254740991)
    const orderCode = Number(
      Date.now().toString().slice(-6) + Math.floor(Math.random() * 900 + 100).toString(),
    );

    const returnUrl =
      customReturnUrl ||
      this.config.get<string>('PAYOS_RETURN_URL') ||
      'https://smartride.vn/payment/return';
    const cancelUrl =
      customCancelUrl ||
      this.config.get<string>('PAYOS_CANCEL_URL') ||
      'https://smartride.vn/payment/cancel';

    // Description giới hạn 25 ký tự không dấu theo chuẩn PayOS
    const description = `SR B${booking.id} ${orderCode}`.slice(0, 25);

    try {
      const paymentLink = await this.payos.paymentRequests.create({
        orderCode,
        amount,
        description,
        cancelUrl,
        returnUrl,
        items: [
          {
            name: `Ve xe SmartRide #${booking.id}`.slice(0, 50),
            quantity: booking.passengerCount || 1,
            price: amount,
          },
        ],
      });

      // Lưu trạng thái vào Redis với TTL 24h
      try {
        await this.redis.set(
          `payos:booking:${orderCode}`,
          JSON.stringify({
            bookingId: booking.id,
            tripId: booking.tripId,
            driverId: booking.trip.driverId,
            passengerId: booking.passengerId,
            amount,
            orderCode,
            createdAt: new Date().toISOString(),
          }),
          'EX',
          86400,
        );
      } catch (redisErr) {
        this.logger.warn(`Không thể lưu cache Redis cho booking orderCode ${orderCode}: ${redisErr}`);
      }

      // Tạo hoặc cập nhật bản ghi Payment trong DB
      await this.prisma.payment.upsert({
        where: { bookingId: booking.id },
        create: {
          bookingId: booking.id,
          amount,
          status: PaymentStatus.PENDING,
        },
        update: {
          amount,
          status: PaymentStatus.PENDING,
        },
      });

      const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?data=${encodeURIComponent(
        paymentLink.qrCode,
      )}&size=350x350`;

      return {
        orderCode: paymentLink.orderCode,
        bookingId: booking.id,
        amount: paymentLink.amount,
        description: paymentLink.description,
        accountNumber: paymentLink.accountNumber,
        accountName: paymentLink.accountName,
        bin: paymentLink.bin,
        checkoutUrl: paymentLink.checkoutUrl,
        qrCode: paymentLink.qrCode,
        qrImageUrl,
        paymentLinkId: paymentLink.paymentLinkId,
        status: paymentLink.status,
      };
    } catch (err: any) {
      this.logger.error(`Tạo payment link PayOS cho booking thất bại: ${err?.message || err}`);
      throw new BadRequestException(
        err?.message || 'Không thể tạo liên kết thanh toán PayOS cho vé xe. Vui lòng thử lại.',
      );
    }
  }

  /**
   * Xử lý thanh toán vé xe thành công từ PayOS:
   * 1. Cập nhật Payment = COMPLETED
   * 2. Cập nhật Booking = CONFIRMED
   * 3. Cộng tiền vào ví tài xế
   * 4. Ghi lịch sử giao dịch WalletTransaction cho tài xế
   * 5. Gửi thông báo cho hành khách và tài xế
   */
  async handleBookingPaymentSuccess(orderCode: number, amountPaid: number, reference?: string) {
    // 1. Tìm thông tin booking từ Redis hoặc PayOS
    let bookingId: number | null = null;

    try {
      const cached = await this.redis.get(`payos:booking:${orderCode}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        bookingId = parsed.bookingId;
      }
    } catch (err) {
      this.logger.warn(`Lỗi đọc Redis cache cho booking orderCode ${orderCode}: ${err}`);
    }

    if (!bookingId) {
      try {
        const paymentInfo: any = await this.payos.paymentRequests.get(orderCode);
        const desc = paymentInfo?.description || paymentInfo?.transactions?.[0]?.description;
        if (desc) {
          // Format description: 'SR B<bookingId> <orderCode>'
          const parts = desc.trim().split(' ');
          if (parts.length >= 2 && parts[1].startsWith('B')) {
            const parsedId = Number(parts[1].slice(1));
            if (!isNaN(parsedId)) bookingId = parsedId;
          }
        }
      } catch (err) {
        this.logger.error(`Tra cứu PayOS booking info thất bại cho orderCode ${orderCode}: ${err}`);
      }
    }

    if (!bookingId) {
      throw new NotFoundException(`Không xác định được mã đặt vé cho giao dịch #${orderCode}`);
    }

    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        trip: {
          include: {
            driver: {
              include: { wallet: true, user: true },
            },
          },
        },
        passenger: true,
        payment: true,
      },
    });

    if (!booking) {
      throw new NotFoundException(`Không tìm thấy đặt vé #${bookingId}`);
    }

    // Idempotency: Nếu Payment đã COMPLETED thì bỏ qua
    if (booking.payment?.status === PaymentStatus.COMPLETED) {
      this.logger.log(`Đặt vé #${bookingId} (Giao dịch #${orderCode}) đã được xử lý thanh toán trước đó.`);
      return { success: true, booking, alreadyProcessed: true };
    }

    // Chặn xác nhận thanh toán lên booking đã bị huỷ / hết hạn giữ chỗ (ghế đã trả về chuyến)
    if (booking.status === BookingStatus.CANCELLED) {
      this.logger.warn(
        `[PAYOS BOOKING EXPIRED] Nhận thanh toán #${orderCode} cho vé #${bookingId} nhưng vé đã ở trạng thái CANCELLED.`,
      );
      throw new BadRequestException(
        'Đơn giữ chỗ đã hết hạn thanh toán hoặc đã bị huỷ. Vui lòng liên hệ hỗ trợ để được hoàn tiền nếu bạn đã chuyển khoản.',
      );
    }

    // 2. Thực hiện transaction ghi nhận thanh toán & cộng tiền vào ví tài xế
    const result = await this.prisma.$transaction(async (tx) => {
      // (a) Khóa & cập nhật trạng thái Booking một cách nguyên tử (tránh race-condition với job expire-booking)
      const confirmedGuard = await tx.booking.updateMany({
        where: {
          id: booking.id,
          status: { not: BookingStatus.CANCELLED },
        },
        data: {
          status: BookingStatus.CONFIRMED,
          bookedAt: booking.bookedAt || new Date(),
        },
      });
      if (confirmedGuard.count === 0) {
        throw new BadRequestException(
          'Đơn giữ chỗ vừa hết hạn thanh toán hoặc đã bị huỷ. Vui lòng liên hệ hỗ trợ để được hoàn tiền nếu bạn đã chuyển khoản.',
        );
      }

      const updatedBooking = await tx.booking.findUnique({
        where: { id: booking.id },
      });

      // (b) Cập nhật trạng thái Payment
      const updatedPayment = await tx.payment.upsert({
        where: { bookingId: booking.id },
        create: {
          bookingId: booking.id,
          amount: amountPaid,
          status: PaymentStatus.COMPLETED,
          paidAt: new Date(),
        },
        update: {
          amount: amountPaid,
          status: PaymentStatus.COMPLETED,
          paidAt: new Date(),
        },
      });

      // (c) Đảm bảo ví tài xế tồn tại
      let driverWallet = booking.trip.driver.wallet;
      if (!driverWallet) {
        driverWallet = await tx.driverWallet.create({
          data: {
            driverId: booking.trip.driverId,
            balance: 0,
            minimumBalance: 50000,
          },
        });
      }

      // (d) Cơ chế Tạm Giữ Tiền (Escrow):
      // Tiền thanh toán của khách được SmartRide/Admin tạm giữ an toàn trong tài khoản trung gian.
      // Tiền sẽ CHỈ được giải ngân cộng vào số dư ví tài xế khi chuyến đi được xác nhận hoàn thành!

      // (e) Gửi thông báo In-app cho 2 bên theo đúng nghiệp vụ
      await tx.notification.createMany({
        data: [
          {
            userId: booking.passengerId,
            notificationType: NotificationType.BOOKING_CONFIRMED,
            title: 'Thanh toán vé xe thành công!',
            body: `Bạn đã thanh toán thành công ${amountPaid.toLocaleString('vi-VN')}đ cho vé xe SR-${String(booking.id).padStart(4, '0')} qua PayOS VietQR. SmartRide đã bảo đảm giữ chỗ cho bạn.`,
            referenceId: booking.id,
          },
          {
            userId: booking.trip.driver.userId,
            notificationType: NotificationType.BOOKING_CONFIRMED,
            title: 'Hành khách đã thanh toán vé xe!',
            body: `Hành khách ${booking.passenger?.fullname || 'ghép chuyến'} đã thanh toán thành công ${amountPaid.toLocaleString('vi-VN')}đ cho vé SR-${String(booking.id).padStart(4, '0')}. Số tiền này được SmartRide tạm giữ an toàn và sẽ được tự động cộng vào ví của bạn ngay sau khi hoàn thành chuyến đi.`,
            referenceId: booking.id,
          },
        ],
      });

      return {
        payment: updatedPayment,
        booking: updatedBooking,
        wallet: driverWallet,
      };
    });

    // Xoá cache Redis
    try {
      await this.redis.del(`payos:booking:${orderCode}`);
    } catch {}

    this.logger.log(
      `✅ [PAYOS BOOKING SUCCESS] Đã thanh toán +${amountPaid.toLocaleString()}đ cho vé #${booking.id}. Tiền được SmartRide tạm giữ an toàn, chờ hoàn tất chuyến để giải ngân cho tài xế #${booking.trip.driverId} (OrderCode: ${orderCode})`,
    );

    return {
      success: true,
      ...result,
      alreadyProcessed: false,
    };
  }

  /**
   * Xác nhận thanh toán nhanh phục vụ kiểm thử (không cần chuyển khoản thật)
   * Tái sử dụng 100% luồng ghi nhận DB `handleBookingPaymentSuccess` như chuyển khoản VietQR thật.
   */
  async simulateTestBookingPayment(
    orderCode: number,
    bookingId?: number,
    caller?: { userId?: number; role?: string },
  ) {
    const nodeEnv = this.config.get<string>('NODE_ENV', 'development');
    const allowTestPayment =
      this.config.get<string>('ALLOW_TEST_PAYMENT', 'false') === 'true';
    if (nodeEnv === 'production' && !allowTestPayment) {
      throw new ForbiddenException(
        'Tính năng xác nhận thanh toán giả lập bị vô hiệu hoá trên môi trường production',
      );
    }

    let resolvedBookingId = bookingId ?? null;
    let amount = 0;

    try {
      const cached = await this.redis.get(`payos:booking:${orderCode}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (!resolvedBookingId && parsed.bookingId) {
          resolvedBookingId = Number(parsed.bookingId);
        }
        if (parsed.amount) {
          amount = Number(parsed.amount);
        }
      }
    } catch {
      // ignore
    }

    if (resolvedBookingId) {
      const booking = await this.prisma.booking.findUnique({
        where: { id: resolvedBookingId },
      });
      if (!booking) {
        throw new NotFoundException(`Không tìm thấy đặt vé #${resolvedBookingId}`);
      }
      if (
        caller?.userId &&
        caller.role !== 'ADMIN' &&
        booking.passengerId !== caller.userId
      ) {
        throw new ForbiddenException(
          'Bạn không có quyền xác nhận thanh toán cho vé của hành khách khác',
        );
      }
      if (!amount || amount <= 0) {
        amount = Number(booking.totalPrice || 0);
      }
      try {
        await this.redis.set(
          `payos:booking:${orderCode}`,
          JSON.stringify({ bookingId: resolvedBookingId, amount }),
          'EX',
          3600,
        );
      } catch {
        // ignore
      }
    }

    this.logger.log(
      `[TEST PAYMENT] Giả lập thanh toán thành công cho orderCode=${orderCode}, bookingId=${resolvedBookingId}, amount=${amount}`,
    );

    const res = await this.handleBookingPaymentSuccess(
      orderCode,
      amount,
      `TEST_NO_TRANSFER_${orderCode}`,
    );

    return {
      status: 'PAID',
      isProcessed: true,
      orderCode,
      amount,
      bookingId: resolvedBookingId ?? res?.booking?.id,
      booking: res?.booking,
    };
  }

  /**
   * Kiểm tra trạng thái thanh toán vé xe theo orderCode
   */
  async checkBookingPaymentStatus(orderCode: number) {
    // 1. Kiểm tra cache Redis xem bookingId là gì
    let bookingId: number | null = null;
    try {
      const cached = await this.redis.get(`payos:booking:${orderCode}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        bookingId = parsed.bookingId;
      }
    } catch {}

    // 2. Nếu có bookingId, kiểm tra xem DB đã ghi COMPLETED chưa
    if (bookingId) {
      const payment = await this.prisma.payment.findUnique({
        where: { bookingId },
        include: { booking: true },
      });
      if (payment && payment.status === PaymentStatus.COMPLETED) {
        return {
          status: 'PAID',
          isProcessed: true,
          orderCode,
          amount: Number(payment.amount),
          bookingId,
          booking: payment.booking,
        };
      }
    }

    // 3. Tra cứu trực tiếp từ PayOS
    try {
      const paymentInfo: any = await this.payos.paymentRequests.get(orderCode);

      if (paymentInfo.status === 'PAID') {
        const processResult = await this.handleBookingPaymentSuccess(
          orderCode,
          paymentInfo.amountPaid || paymentInfo.amount,
        );
        return {
          status: 'PAID',
          isProcessed: true,
          orderCode,
          amount: paymentInfo.amountPaid || paymentInfo.amount,
          bookingId: processResult.booking?.id || bookingId,
          booking: processResult.booking,
        };
      }

      return {
        status: paymentInfo.status,
        isProcessed: false,
        orderCode,
        amount: paymentInfo.amount,
        amountPaid: paymentInfo.amountPaid,
        bookingId,
      };
    } catch (err: any) {
      this.logger.error(`Lỗi kiểm tra trạng thái PayOS booking orderCode #${orderCode}: ${err?.message}`);
      throw new BadRequestException('Không thể tra cứu trạng thái thanh toán vé từ PayOS');
    }
  }

  /**
   * Lấy thông tin thanh toán của booking theo bookingId (bảo vệ quyền truy cập chỉ chủ vé / tài xế chuyến / Admin)
   */
  async getBookingPaymentInfo(
    bookingId: number,
    caller?: { userId?: number; role?: string },
  ) {
    const payment = await this.prisma.payment.findUnique({
      where: { bookingId },
      include: {
        booking: {
          include: {
            passenger: {
              select: {
                id: true,
                fullname: true,
                account: { select: { phone: true } },
              },
            },
            trip: {
              include: {
                driver: {
                  include: {
                    user: {
                      select: {
                        id: true,
                        fullname: true,
                        account: { select: { phone: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!payment) {
      return null;
    }

    if (caller?.userId && caller.role !== 'ADMIN') {
      const isPassenger = payment.booking.passengerId === caller.userId;
      const isTripDriver =
        (payment.booking as any).trip?.driver?.userId === caller.userId ||
        (payment.booking as any).trip?.driver?.user?.id === caller.userId;
      if (!isPassenger && !isTripDriver) {
        throw new ForbiddenException(
          'Bạn không có quyền xem thông tin thanh toán của đặt chỗ này',
        );
      }
    }

    return {
      paymentId: payment.id,
      bookingId: payment.bookingId,
      amount: Number(payment.amount),
      status: payment.status,
      paidAt: payment.paidAt,
      createdAt: payment.createdAt,
      booking: (payment as any).booking,
    };
  }

  /**
   * Xác thực và xử lý Webhook từ PayOS
   */
  async handleWebhook(webhookBody: any) {
    try {
      const verifiedData = await this.payos.webhooks.verify(webhookBody);
      this.logger.log(`🔔 [PAYOS WEBHOOK] Nhận thông báo giao dịch #${verifiedData.orderCode}`);

      if (verifiedData.code === '00') {
        const orderCode = verifiedData.orderCode;

        // Kiểm tra xem là thanh toán đặt vé hay nạp ví tài xế
        let isBooking = false;
        try {
          const bookingCache = await this.redis.get(`payos:booking:${orderCode}`);
          if (bookingCache) isBooking = true;
        } catch {}

        if (!isBooking) {
          const desc = verifiedData.description || '';
          if (desc.startsWith('SR B')) {
            isBooking = true;
          }
        }

        if (isBooking) {
          await this.handleBookingPaymentSuccess(
            orderCode,
            verifiedData.amount,
            verifiedData.reference,
          );
        } else {
          await this.handlePaymentSuccess(
            orderCode,
            verifiedData.amount,
            verifiedData.reference,
          );
        }
      }

      return { success: true };
    } catch (err: any) {
      this.logger.error(`Xác thực Webhook PayOS thất bại: ${err?.message}`);
      throw new BadRequestException('Chữ ký webhook PayOS không hợp lệ');
    }
  }
}
