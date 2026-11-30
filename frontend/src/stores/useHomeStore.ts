/**
 * SmartRide — Home Store (Zustand)
 *
 * State management cho Passenger Home Screen data.
 */

import { create } from 'zustand';
import type { PopularRoute, RecentTrip, ActiveTrip, Promotion } from '@/types/notification.types';
import { homeService } from '@/services/homeService';

interface HomeState {
  // State
  popularRoutes: PopularRoute[];
  recentTrips: RecentTrip[];
  activeTrip: ActiveTrip | null;
  promotions: Promotion[];
  isLoading: boolean;
  isRefreshing: boolean;

  // Actions
  fetchHomeData: () => Promise<void>;
  refreshHomeData: () => Promise<void>;
  clearActiveTrip: () => void;
}

export const useHomeStore = create<HomeState>((set, get) => ({
  // ─── Initial State ───
  popularRoutes: [],
  recentTrips: [],
  activeTrip: null,
  promotions: [],
  isLoading: true,
  isRefreshing: false,

  // ─── Actions ───

  /** Fetch tất cả data cho Home Screen (không flash loading toàn màn hình khi đã có cache) */
  fetchHomeData: async () => {
    const state = get();
    const hasCachedData =
      state.promotions.length > 0 ||
      state.popularRoutes.length > 0 ||
      state.recentTrips.length > 0;
    if (!hasCachedData) {
      set({ isLoading: true });
    }
    try {
      const [popularRoutes, recentTrips, activeTrip, promotions] = await Promise.all([
        homeService.getPopularRoutes(),
        homeService.getRecentTrips(),
        homeService.getActiveTrip(),
        homeService.getPromotions(),
      ]);
      set({ popularRoutes, recentTrips, activeTrip, promotions, isLoading: false });
    } catch {
      set({ isLoading: false });
    }
  },

  /** Pull-to-Refresh */
  refreshHomeData: async () => {
    set({ isRefreshing: true });
    try {
      const [popularRoutes, recentTrips, activeTrip, promotions] = await Promise.all([
        homeService.getPopularRoutes(),
        homeService.getRecentTrips(),
        homeService.getActiveTrip(),
        homeService.getPromotions(),
      ]);
      set({ popularRoutes, recentTrips, activeTrip, promotions, isRefreshing: false });
    } catch {
      set({ isRefreshing: false });
    }
  },

  /** Clear active trip (khi chuyến hoàn thành) */
  clearActiveTrip: () => set({ activeTrip: null }),
}));
