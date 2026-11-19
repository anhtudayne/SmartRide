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
   * Đăng nhập / Đăng ký nhanh bằng Google OAuth
   */
  async loginWithGoogle(
    token: string,
    role?: 'PASSENGER' | 'DRIVER',
  ): Promise<LoginResponse> {
    try {
      const res = await api.post<any>('/auth/google', {
        token,
        idToken: token,
        role,
      });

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
        'Đăng nhập bằng tài khoản Google thất bại.';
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
   * Đăng ký tài khoản mới (gửi OTP xác thực về Email) theo UC 2.4.1
   */
  async register(data: RegisterRequest): Promise<{ message: string; email: string }> {
    try {
      const res = await api.post<any>('/auth/register', {
        fullname: data.fullname,
        phone: data.phone,
        email: data.email,
        password: data.password,
      });

      let payload = res.data;
      while (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
        payload = payload.data;
      }

      return {
        message: payload?.message || 'Đăng ký thành công! Vui lòng kiểm tra mã OTP gửi về email.',
        email: data.email,
      };
    } catch (err: any) {
      const serverMessage =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        'Đăng ký thất bại. Vui lòng thử lại sau.';
      throw new Error(Array.isArray(serverMessage) ? serverMessage.join(', ') : String(serverMessage));
    }
  },

  /**
   * Xác thực mã OTP Email khi hoàn tất đăng ký tài khoản (UC 2.4.1)
   */
  async verifyRegistrationOtp(email: string, code: string): Promise<{ message: string }> {
    try {
      const res = await api.post<any>('/auth/register/verify-otp', {
        email: email.trim().toLowerCase(),
        code: code.trim(),
      });

      let payload = res.data;
      while (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
        payload = payload.data;
      }

      return {
        message: payload?.message || 'Xác minh tài khoản thành công!',
      };
    } catch (err: any) {
      const serverMessage =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        'Xác thực OTP thất bại.';
      throw new Error(Array.isArray(serverMessage) ? serverMessage.join(', ') : String(serverMessage));
    }
  },

  /**
   * Gửi lại mã OTP xác thực Email (UC 2.4.1 - Luồng A2/A3/A4)
   */
  async resendRegistrationOtp(email: string): Promise<{ message: string }> {
    try {
      const res = await api.post<any>('/auth/register/resend-otp', {
        email: email.trim().toLowerCase(),
      });

      let payload = res.data;
      while (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
        payload = payload.data;
      }

      return {
        message: payload?.message || 'Mã OTP mới đã được gửi tới email của bạn.',
      };
    } catch (err: any) {
      const serverMessage =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        'Không thể gửi lại mã OTP lúc này.';
      throw new Error(Array.isArray(serverMessage) ? serverMessage.join(', ') : String(serverMessage));
    }
  },

  /**
   * Gửi lại mã OTP qua SĐT (dành cho luồng đăng nhập nhanh bằng OTP)
   */
  async resendOtp(phone: string): Promise<{ message: string }> {
    const res = await this.requestOtp(phone);
    return {
      message: res.message || `Đã gửi lại mã OTP đến ${phone}`,
    };
  },

  /**
   * Quên mật khẩu — gửi mã OTP về email/SĐT
   */
  async forgotPassword(
    phoneOrEmail: string,
  ): Promise<{ message: string; email?: string; phone?: string; expiresInMinutes?: number }> {
    try {
      const res = await api.post<any>('/auth/forgot-password', {
        phoneOrEmail: phoneOrEmail.trim(),
      });

      let payload = res.data;
      while (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
        payload = payload.data;
      }

      return {
        message: payload?.message || 'Mã OTP đã được gửi đến email của bạn.',
        email: payload?.email,
        phone: payload?.phone,
        expiresInMinutes: payload?.expiresInMinutes || 10,
      };
    } catch (err: any) {
      const serverMessage =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        'Gửi mã OTP thất bại.';
      throw new Error(Array.isArray(serverMessage) ? serverMessage.join(', ') : String(serverMessage));
    }
  },

  /**
   * Đặt lại mật khẩu mới với mã OTP
   */
  async resetPassword(data: {
    phoneOrEmail: string;
    code: string;
    newPassword: string;
  }): Promise<{ message: string }> {
    try {
      const res = await api.post<any>('/auth/reset-password', {
        phoneOrEmail: data.phoneOrEmail.trim(),
        code: data.code.trim(),
        newPassword: data.newPassword,
      });

      let payload = res.data;
      while (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
        payload = payload.data;
      }

      return {
        message: payload?.message || 'Đặt lại mật khẩu thành công!',
      };
    } catch (err: any) {
      const serverMessage =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        'Đặt lại mật khẩu thất bại.';
      throw new Error(Array.isArray(serverMessage) ? serverMessage.join(', ') : String(serverMessage));
    }
  },
};
