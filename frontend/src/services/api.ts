/**
 * SmartRide — Axios API Client
 *
 * Cấu hình Axios với:
 * - Base URL từ env
 * - Auto-attach JWT token vào mọi request
 * - Auto-refresh token khi 401
 * - Request timeout
 */

import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { API_CONFIG } from '@/constants/config';
import { useAuthStore } from '@/stores/useAuthStore';

// ─── Tạo Axios Instance ───
export const api = axios.create({
  baseURL: API_CONFIG.BASE_URL,
  timeout: API_CONFIG.TIMEOUT,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ─── Request Interceptor: Gắn JWT token thật + In log trực quan ───
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = useAuthStore.getState().accessToken;
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (__DEV__) {
      const url = config.url || '';
      let tag = '📡 API';
      if (url.includes('/geo/autocomplete')) tag = '🔍 VietMap Autocomplete';
      else if (url.includes('/geo/place')) tag = '📍 VietMap Toạ độ';
      else if (url.includes('/geo/reverse')) tag = '🧭 VietMap Giải mã GPS';
      else if (url.includes('/trips/search')) tag = '🔎 Tìm chuyến đi (Search Trips)';
      else if (url.includes('/trips/route-options')) tag = '🛣️ Lộ trình (Route Options)';
      else if (url.includes('/trips/zone-preview')) tag = '🗺️ Vùng Isochrone (Zone Preview)';
      else if (url.includes('/auth/login')) tag = '🔐 Đăng nhập (Auth Login)';
      else if (url.includes('/auth/otp')) tag = '📱 Xác thực OTP';
      else if (url.includes('/trips') && config.method?.toUpperCase() === 'POST') tag = '🚗 Đăng chuyến đi (Create Trip)';

      const detail = config.params
        ? JSON.stringify(config.params)
        : config.data
        ? typeof config.data === 'string'
          ? config.data
          : JSON.stringify(config.data)
        : '';
      console.log(`[${tag}] ${config.method?.toUpperCase()} ${url} ${detail ? `=> ${detail}` : ''}`);
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Response Interceptor: Auto-refresh token khi 401 ───
let isRefreshing = false;
let failedQueue: Array<{
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
}> = [];

const processQueue = (error: unknown, token: string | null) => {
  failedQueue.forEach((promise) => {
    if (token) {
      promise.resolve(token);
    } else {
      promise.reject(error);
    }
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    // Nếu 401 và chưa retry
    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        // Nếu đang refresh, đưa request vào queue
        return new Promise((resolve, reject) => {
          failedQueue.push({
            resolve: (token: string) => {
              if (originalRequest.headers) {
                originalRequest.headers.Authorization = `Bearer ${token}`;
              }
              resolve(api(originalRequest));
            },
            reject,
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = useAuthStore.getState().refreshToken;

        if (!refreshToken) {
          // Không có refresh token → logout
          await useAuthStore.getState().logout();
          return Promise.reject(error);
        }

        // Gọi API refresh token
        const response = await axios.post(`${API_CONFIG.BASE_URL}/auth/refresh`, {
          refreshToken,
        });

        let payload = response.data;
        while (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
          payload = payload.data;
        }
        const newTokens = {
          accessToken: payload.accessToken,
          refreshToken: payload.refreshToken,
        };
        await useAuthStore.getState().setTokens(newTokens);
        if (payload.user) {
          useAuthStore.getState().updateUser(payload.user);
        }

        processQueue(null, newTokens.accessToken);

        // Retry request gốc với token mới
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${newTokens.accessToken}`;
        }
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        await useAuthStore.getState().logout();
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);
