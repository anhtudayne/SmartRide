import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { PayOS } from '@payos/node';
import { Redis } from 'ioredis';
import { TransactionType } from '@prisma/client';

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
   * Xác thực và xử lý Webhook từ PayOS
   */
  async handleWebhook(webhookBody: any) {
    try {
      const verifiedData = await this.payos.webhooks.verify(webhookBody);
      this.logger.log(`🔔 [PAYOS WEBHOOK] Nhận thông báo giao dịch #${verifiedData.orderCode}`);

      if (verifiedData.code === '00') {
        await this.handlePaymentSuccess(
          verifiedData.orderCode,
          verifiedData.amount,
          verifiedData.reference,
        );
      }

      return { success: true };
    } catch (err: any) {
      this.logger.error(`Xác thực Webhook PayOS thất bại: ${err?.message}`);
      throw new BadRequestException('Chữ ký webhook PayOS không hợp lệ');
    }
  }
}
