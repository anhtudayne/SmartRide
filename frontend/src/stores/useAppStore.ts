/**
 * SmartRide — App Store (Zustand)
 *
 * Trạng thái toàn app: theme, onboarding, network
 *
 * DEV_MODE behavior:
 * - isOnboarded luôn false → luôn hiển thị onboarding
 * - setOnboarded không lưu → mỗi lần mở app đều thấy onboarding
 */

import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS, IS_DEV_MODE } from '@/constants/config';

interface AppState {
  // State
  isOnboarded: boolean;
  theme: 'light' | 'dark';
  isNetworkConnected: boolean;

  // Actions
  setOnboarded: () => Promise<void>;
  checkOnboarded: () => Promise<boolean>;
  setTheme: (theme: 'light' | 'dark') => Promise<void>;
  setNetworkStatus: (connected: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
  // ─── Initial State ───
  isOnboarded: false,
  theme: 'light',
  isNetworkConnected: true,

  // ─── Actions ───

  /** Đánh dấu đã xem onboarding */
  setOnboarded: async () => {
    if (IS_DEV_MODE) {
      // Dev mode: không lưu, giữ false → luôn show onboarding
      return;
    }
    await AsyncStorage.setItem(STORAGE_KEYS.IS_ONBOARDED, 'true');
    set({ isOnboarded: true });
  },

  /** Kiểm tra đã xem onboarding chưa */
  checkOnboarded: async () => {
    if (IS_DEV_MODE) {
      // Dev mode: luôn false
      set({ isOnboarded: false });
      return false;
    }
    const value = await AsyncStorage.getItem(STORAGE_KEYS.IS_ONBOARDED);
    const isOnboarded = value === 'true';
    set({ isOnboarded });
    return isOnboarded;
  },

  /** Đổi theme */
  setTheme: async (theme) => {
    await AsyncStorage.setItem(STORAGE_KEYS.THEME, theme);
    set({ theme });
  },

  /** Cập nhật network status */
  setNetworkStatus: (connected) => set({ isNetworkConnected: connected }),
}));
