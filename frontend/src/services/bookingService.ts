/**
 * SmartRide — Booking Service
 *
 * Wrapper service tương tác với các endpoint Đặt chỗ (/bookings):
 * - GET /api/bookings/me: Danh sách đặt chỗ của hành khách hiện tại
 * - Tìm kiếm chi tiết đặt chỗ theo bookingId
 */

import { api } from './api';

export const bookingService = {
  /**
   * Lấy danh sách đặt chỗ của hành khách hiện tại từ PostgreSQL (GET /api/bookings/me)
   */
  async getMyBookings(): Promise<any[]> {
    const res = await api.get<any>('/bookings/me');
    const data = res.data?.data ?? res.data;
    return Array.isArray(data) ? data : [];
  },

  /**
   * Lấy chi tiết đặt chỗ theo bookingId
   */
  async getBookingDetail(bookingId: number | string): Promise<any | null> {
    const bookings = await this.getMyBookings();
    return bookings.find((b: any) => String(b.id) === String(bookingId)) || null;
  },
};
