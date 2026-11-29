/**
 * SmartRide — Payment Service (Passenger VietQR PayOS)
 *
 * Tích hợp luồng thanh toán vé xe thực tế qua PayOS VietQR:
 * - POST /payments/booking/create-payment: Tạo link thanh toán VietQR cho vé xe
 * - GET /payments/booking/status/:orderCode: Kiểm tra trạng thái thanh toán vé xe
 * - GET /payments/booking/:bookingId: Lấy thông tin thanh toán theo mã vé
 */

import { api } from './api';

export interface BookingPaymentLinkResponse {
  orderCode: number;
  bookingId: number;
  amount: number;
  description: string;
  accountNumber: string;
  accountName: string;
  bin: string;
  checkoutUrl: string;
  qrCode: string;
  qrImageUrl?: string;
  paymentLinkId: string;
  status: string;
}

export interface BookingPaymentStatusResponse {
  status: 'PENDING' | 'PAID' | 'CANCELLED' | 'EXPIRED' | string;
  isProcessed: boolean;
  orderCode: number;
  amount: number;
  bookingId?: number;
  booking?: any;
}

export const paymentService = {
  /**
   * Tạo liên kết thanh toán PayOS (VietQR) cho vé đặt chỗ
   */
  async createBookingPaymentLink(bookingId: number): Promise<BookingPaymentLinkResponse> {
    const res = await api.post<any>('/payments/booking/create-payment', { bookingId });
    return res.data?.data ?? res.data;
  },

  /**
   * Kiểm tra trạng thái thanh toán vé xe theo mã đơn PayOS
   */
  async checkBookingPaymentStatus(orderCode: number): Promise<BookingPaymentStatusResponse> {
    const res = await api.get<any>(`/payments/booking/status/${orderCode}`);
    return res.data?.data ?? res.data;
  },

  /**
   * [TEST] Xác nhận thanh toán nhanh không cần chuyển khoản thật (ghi nhận đầy đủ vào DB)
   */
  async testConfirmBookingPayment(
    orderCode: number,
    bookingId?: number,
  ): Promise<BookingPaymentStatusResponse> {
    const res = await api.post<any>('/payments/booking/test-confirm', {
      orderCode,
      bookingId,
    });
    return res.data?.data ?? res.data;
  },

  /**
   * Lấy chi tiết thông tin thanh toán của vé xe
   */
  async getBookingPaymentInfo(bookingId: number): Promise<any> {
    const res = await api.get<any>(`/payments/booking/${bookingId}`);
    return res.data?.data ?? res.data;
  },
};
