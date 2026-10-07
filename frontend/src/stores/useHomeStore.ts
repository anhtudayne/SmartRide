/**
 * SmartRide — Home Store (Zustand)
 *
 * State management cho Passenger Home Screen data.
 */

import { create } from 'zustand';
import type { PopularRoute, RecentTrip, ActiveTrip, Promotion } from '@/types/notification.types';
import { mockHomeService } from '@/services/mockHomeService';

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

export const useHomeStore = create<HomeState>((set) => ({
  // ─── Initial State ───
  popularRoutes: [],
  recentTrips: [],
  activeTrip: null,
  promotions: [],
  isLoading: true,
  isRefreshing: false,

  // ─── Actions ───

  /** Fetch tất cả data cho Home Screen */
  fetchHomeData: async () => {
    set({ isLoading: true });
    try {
      const [popularRoutes, recentTrips, activeTrip, promotions] = await Promise.all([
        mockHomeService.getPopularRoutes(),
        mockHomeService.getRecentTrips(),
        mockHomeService.getActiveTrip(),
        mockHomeService.getPromotions(),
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
        mockHomeService.getPopularRoutes(),
        mockHomeService.getRecentTrips(),
        mockHomeService.getActiveTrip(),
        mockHomeService.getPromotions(),
      ]);
      set({ popularRoutes, recentTrips, activeTrip, promotions, isRefreshing: false });
    } catch {
      set({ isRefreshing: false });
    }
  },

  /** Clear active trip (khi chuyến hoàn thành) */
  clearActiveTrip: () => set({ activeTrip: null }),
}));
