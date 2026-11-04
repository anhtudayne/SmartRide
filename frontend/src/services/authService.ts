/**
 * SmartRide — Auth Service
 *
 * Giao tiếp với backend API xác thực:
 * - Login (SĐT/Email + Mật khẩu, hỗ trợ Dev Login)
 * - Request OTP
 * - Verify OTP
 * - Refresh Token
 */

import { api } from './api';
import type { AuthUser, AuthTokens, LoginResponse, RegisterRequest } from '@/types/user.types';

let pendingRegistration: RegisterRequest | null = null;

export interface LoginParams {
  phoneOrEmail: string;
  password?: string;
  role?: 'PASSENGER' | 'DRIVER' | 'ADMIN';
}

export const authService = {
  /**
   * Đăng nhập người dùng bằng SĐT/Email và Mật khẩu (Dữ liệu thật từ Backend PostgreSQL)
   */
  async login(
    phoneOrEmail: string,
    password = 'password123',
    role?: 'PASSENGER' | 'DRIVER',
  ): Promise<LoginResponse> {
    try {
      const res = await api.post<any>('/auth/login', {
        phoneOrEmail: phoneOrEmail.trim(),
        password,
        role,
      });

      // Unwrap nested data nếu backend qua TransformInterceptor
      let payload = res.data;
      while (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
        payload = payload.data;
      }

      if (payload?.accessToken && payload?.user) {
        const tokens: AuthTokens = {
          accessToken: payload.accessToken,
          refreshToken: payload.refreshToken,
        };
        const user: AuthUser = payload.user;
        return { user, tokens };
      }

      throw new Error('Không nhận được dữ liệu xác thực từ máy chủ');
    } catch (err: any) {
      const serverMessage =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        'Đăng nhập thất bại. Vui lòng kiểm tra kết nối tới máy chủ.';
      throw new Error(Array.isArray(serverMessage) ? serverMessage.join(', ') : String(serverMessage));
    }
  },

  /**
   * Yêu cầu gửi mã OTP
   */
  async requestOtp(phone: string): Promise<{ message: string; expiresInMinutes: number }> {
    const res = await api.post<any>('/auth/otp/request', { phone });
    return res.data?.data ?? res.data;
  },

  /**
   * Xác thực mã OTP
   */
  async verifyOtp(params: {
    phone: string;
    code: string;
    fullname?: string;
    role?: 'PASSENGER' | 'DRIVER';
  }): Promise<LoginResponse> {
    const res = await api.post<any>('/auth/otp/verify', params);
    let payload = res.data;
    while (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
      payload = payload.data;
    }
    return {
      tokens: { accessToken: payload.accessToken, refreshToken: payload.refreshToken },
      user: payload.user,
    };
  },

  /**
   * Làm mới Access Token
   */
  async refreshToken(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
    const res = await api.post<any>('/auth/refresh', { refreshToken });
    let payload = res.data;
    while (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
      payload = payload.data;
    }
    return {
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
    };
  },

  /**
   * Đăng ký tài khoản mới (gửi OTP xác thực)
   */
  async register(data: RegisterRequest): Promise<{ message: string }> {
    pendingRegistration = data;
    const res = await this.requestOtp(data.phone);
    return {
      message: res.message || `Mã OTP đã được gửi đến số ${data.phone}`,
    };
  },

  /**
   * Xác thực mã OTP khi đăng ký / đăng nhập
   */
  async verifyRegistrationOtp(phone: string, otp: string): Promise<LoginResponse> {
    return this.verifyOtp({
      phone,
      code: otp,
      fullname: pendingRegistration?.fullname || 'Khách hàng SmartRide',
      role: 'PASSENGER',
    });
  },

  /**
   * Gửi lại mã OTP
   */
  async resendOtp(phone: string): Promise<{ message: string }> {
    const res = await this.requestOtp(phone);
    return {
      message: res.message || `Đã gửi lại mã OTP đến ${phone}`,
    };
  },

  /**
   * Quên mật khẩu
   */
  async forgotPassword(phoneOrEmail: string): Promise<{ message: string }> {
    if (/^0\d{9}$/.test(phoneOrEmail.trim())) {
      await this.requestOtp(phoneOrEmail.trim());
    }
    return {
      message: `Hướng dẫn đặt lại mật khẩu đã được gửi tới ${phoneOrEmail}`,
    };
  },
};
