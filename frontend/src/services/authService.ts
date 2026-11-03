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
import { mockLogin } from './mockAuthService';
import type { AuthUser, AuthTokens, LoginResponse } from '@/types/user.types';

export interface LoginParams {
  phoneOrEmail: string;
  password?: string;
  role?: 'PASSENGER' | 'DRIVER' | 'ADMIN';
}

export const authService = {
  /**
   * Đăng nhập người dùng bằng SĐT/Email và Mật khẩu
   */
  async login(
    phoneOrEmail: string,
    password = 'password123',
    role: 'PASSENGER' | 'DRIVER' = 'PASSENGER',
  ): Promise<LoginResponse> {
    try {
      const res = await api.post<any>('/auth/login', {
        phoneOrEmail,
        password,
        role,
      });

      // Unwrap nested data nếu backend qua TransformInterceptor
      let payload = res.data;
      while (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
        payload = payload.data;
      }

      if (payload?.accessToken) {
        const tokens: AuthTokens = {
          accessToken: payload.accessToken,
          refreshToken: payload.refreshToken,
        };
        const user: AuthUser = payload.user;
        return { user, tokens };
      }

      throw new Error('Không nhận được access token từ máy chủ');
    } catch (err: any) {
      console.warn('⚠️ Real Auth Login API failed, fallback to mockLogin:', err?.message || err);
      // Fallback mockLogin nếu offline
      return await mockLogin(phoneOrEmail, password, role);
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
};
