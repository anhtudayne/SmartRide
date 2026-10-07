/**
 * SmartRide — Auth Store (Zustand)
 *
 * Quản lý trạng thái xác thực: user, tokens, role
 * Persist tokens vào SecureStore (mã hóa)
 *
 * DEV_MODE behavior:
 * - loadStoredAuth không khôi phục session → luôn phải đăng nhập lại
 */

import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { STORAGE_KEYS, IS_DEV_MODE } from '@/constants/config';
import type { AuthUser, AuthTokens, Role } from '@/types/user.types';

interface AuthState {
  // State
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  role: Role | null;

  // Actions
  setAuth: (user: AuthUser, tokens: AuthTokens) => Promise<void>;
  logout: () => Promise<void>;
  setLoading: (loading: boolean) => void;
  loadStoredAuth: () => Promise<boolean>;
  updateUser: (user: Partial<AuthUser>) => void;
  setTokens: (tokens: AuthTokens) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  // ─── Initial State ───
  user: null,
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isLoading: true,
  role: null,

  // ─── Actions ───

  /** Đăng nhập: lưu user + tokens */
  setAuth: async (user, tokens) => {
    // Lưu tokens vào SecureStore (mã hóa)
    await SecureStore.setItemAsync(STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken);
    await SecureStore.setItemAsync(STORAGE_KEYS.REFRESH_TOKEN, tokens.refreshToken);
    await SecureStore.setItemAsync(STORAGE_KEYS.USER_ID, String(user.id));

    set({
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      isAuthenticated: true,
      isLoading: false,
      role: user.account.role,
    });
  },

  /** Đăng xuất: xóa tokens + reset state */
  logout: async () => {
    await SecureStore.deleteItemAsync(STORAGE_KEYS.ACCESS_TOKEN);
    await SecureStore.deleteItemAsync(STORAGE_KEYS.REFRESH_TOKEN);
    await SecureStore.deleteItemAsync(STORAGE_KEYS.USER_ID);

    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
      role: null,
    });
  },

  /** Set loading state */
  setLoading: (loading) => set({ isLoading: loading }),

  /** Khôi phục auth từ SecureStore khi mở app */
  loadStoredAuth: async () => {
    try {
      if (IS_DEV_MODE) {
        // Dev mode: xóa token cũ → buộc đăng nhập lại
        await SecureStore.deleteItemAsync(STORAGE_KEYS.ACCESS_TOKEN);
        await SecureStore.deleteItemAsync(STORAGE_KEYS.REFRESH_TOKEN);
        await SecureStore.deleteItemAsync(STORAGE_KEYS.USER_ID);
        set({ isLoading: false });
        return false;
      }

      const accessToken = await SecureStore.getItemAsync(STORAGE_KEYS.ACCESS_TOKEN);
      const refreshToken = await SecureStore.getItemAsync(STORAGE_KEYS.REFRESH_TOKEN);

      if (accessToken && refreshToken) {
        set({
          accessToken,
          refreshToken,
          isAuthenticated: true,
          isLoading: false,
        });
        return true;
      }

      set({ isLoading: false });
      return false;
    } catch {
      set({ isLoading: false });
      return false;
    }
  },

  /** Cập nhật thông tin user (partial update) */
  updateUser: (partialUser) => {
    const currentUser = get().user;
    if (currentUser) {
      set({ user: { ...currentUser, ...partialUser } });
    }
  },

  /** Cập nhật tokens (khi refresh token) */
  setTokens: async (tokens) => {
    await SecureStore.setItemAsync(STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken);
    await SecureStore.setItemAsync(STORAGE_KEYS.REFRESH_TOKEN, tokens.refreshToken);

    set({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
  },
}));
