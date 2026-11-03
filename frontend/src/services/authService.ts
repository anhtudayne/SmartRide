/**
 * SmartRide — Authentication Service & TanStack Query Hooks
 *
 * Giao tiếp API thực tế với Backend NestJS:
 * - Đăng nhập tài khoản & mật khẩu (POST /auth/login)
 * - Đăng nhập Google (POST /auth/google)
 * - Xác thực OTP SĐT (POST /auth/otp/request, POST /auth/otp/verify)
 */

import { useMutation } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/useAuthStore';
import Toast from 'react-native-toast-message';

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: number;
    phone: string;
    email?: string;
    fullname: string;
    avatarUrl?: string;
    role: 'PASSENGER' | 'DRIVER' | 'ADMIN';
  };
}

export interface LoginParams {
  identifier: string; // phone or email
  password: string;
}

export interface GoogleAuthParams {
  idToken: string;
}

export interface RequestOtpParams {
  phone: string;
}

export interface VerifyOtpParams {
  phone: string;
  code: string;
  fullname?: string;
  role?: 'PASSENGER' | 'DRIVER';
}

// ─── API Calls ───

export async function loginApi(params: LoginParams): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/auth/login', params);
  return response.data;
}

export async function googleLoginApi(params: GoogleAuthParams): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/auth/google', params);
  return response.data;
}

export async function requestOtpApi(params: RequestOtpParams): Promise<{ message: string; expiresInMinutes: number }> {
  const response = await api.post('/auth/otp/request', params);
  return response.data;
}

export async function verifyOtpApi(params: VerifyOtpParams): Promise<AuthResponse> {
  const response = await api.post<AuthResponse>('/auth/otp/verify', params);
  return response.data;
}

import { API_CONFIG } from '@/constants/config';

export function extractAuthErrorMessage(error: any): string {
  // 1. Phản hồi cụ thể từ backend NestJS
  if (error?.response?.data?.message) {
    const rawMsg = error.response.data.message;
    if (Array.isArray(rawMsg)) {
      return rawMsg.join(', ');
    }
    return String(rawMsg);
  }

  // 2. HTTP Status Codes
  if (error?.response?.status) {
    const status = error.response.status;
    if (status === 401) {
      return 'Thông tin đăng nhập hoặc mật khẩu không chính xác.';
    }
    if (status === 403) {
      return 'Tài khoản chưa được kích hoạt hoặc đã bị tạm khóa.';
    }
    if (status === 404) {
      return 'Không tìm thấy tài khoản người dùng trên hệ thống.';
    }
    if (status === 429) {
      return 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng chờ 15 phút.';
    }
    if (status >= 500) {
      return `Máy chủ gặp sự cố nội bộ (${status}). Vui lòng thử lại sau.`;
    }
    return `Lỗi máy chủ (${status}). Vui lòng thử lại.`;
  }

  // 3. Lỗi mạng khi gọi Axios đến backend (Network Error, Timeout, sai IP máy chủ)
  if (error?.code === 'ECONNABORTED' || error?.message?.includes('timeout')) {
    return 'Hết thời gian chờ phản hồi từ máy chủ (Timeout). Vui lòng thử lại.';
  }
  if (error?.isAxiosError && (error?.message === 'Network Error' || !error?.response)) {
    return `Không thể kết nối đến máy chủ (${API_CONFIG.BASE_URL}). Vui lòng kiểm tra điện thoại đã kết nối chung Wi-Fi với máy tính chưa.`;
  }

  return error?.message || 'Đăng nhập không thành công. Vui lòng thử lại.';
}

// ─── TanStack Query Hooks ───

/**
 * Hook Mutation đăng nhập bằng Email/SĐT + Mật khẩu
 */
export function useLoginMutation() {
  const { setAuth } = useAuthStore();

  return useMutation({
    mutationFn: (params: LoginParams) => loginApi(params),
    onSuccess: async (data) => {
      await setAuth(
        {
          id: data.user.id,
          fullname: data.user.fullname,
          avatarUrl: data.user.avatarUrl || null,
          dateOfBirth: null,
          gender: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          account: {
            id: data.user.id,
            userId: data.user.id,
            phone: data.user.phone,
            email: data.user.email || '',
            role: data.user.role,
            status: 'ACTIVE',
            lastLoginAt: null,
            createdAt: new Date().toISOString(),
          },
        },
        {
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
        },
      );
    },
    onError: (error: any) => {
      const message = extractAuthErrorMessage(error);
      Toast.show({
        type: 'error',
        text1: 'Đăng nhập thất bại',
        text2: message,
        visibilityTime: 5000,
      });
    },
  });
}

/**
 * Hook Mutation đăng nhập Google
 */
export function useGoogleLoginMutation() {
  const { setAuth } = useAuthStore();

  return useMutation({
    mutationFn: (params: GoogleAuthParams) => googleLoginApi(params),
    onSuccess: async (data) => {
      await setAuth(
        {
          id: data.user.id,
          fullname: data.user.fullname,
          avatarUrl: data.user.avatarUrl || null,
          dateOfBirth: null,
          gender: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          account: {
            id: data.user.id,
            userId: data.user.id,
            phone: data.user.phone,
            email: data.user.email || '',
            role: data.user.role,
            status: 'ACTIVE',
            lastLoginAt: null,
            createdAt: new Date().toISOString(),
          },
        },
        {
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
        },
      );

    },
    onError: (error: any) => {
      const message =
        error.response?.data?.message || 'Đăng nhập Google không thành công.';
      Toast.show({
        type: 'error',
        text1: 'Lỗi Google Sign-In',
        text2: Array.isArray(message) ? message[0] : message,
      });
    },
  });
}
