/**
 * SmartRide — Fixed Bottom Navigation Bar (Passenger)
 */

import React from 'react';
import { useSegments, usePathname } from 'expo-router';
import { House, Car, Bell, UserCircle } from 'phosphor-react-native';
import { useNotificationStore } from '@/stores/useNotificationStore';
import BaseBottomTabBar, {
  type TabBarNavigationProps,
  type TabConfigItem,
  type TabRoute,
} from './BaseBottomTabBar';

export type { TabRoute };
export type CustomTabBarProps = TabBarNavigationProps;

const TAB_CONFIGS: Record<string, TabConfigItem> = {
  '(home)': { icon: House, label: 'Trang chủ' },
  trips: { icon: Car, label: 'Chuyến đi' },
  notifications: { icon: Bell, label: 'Thông báo' },
  profile: { icon: UserCircle, label: 'Tài khoản' },
};

const VISIBLE_TABS = ['(home)', 'trips', 'notifications', 'profile'];

export default function CustomTabBar(props: CustomTabBarProps) {
  const { state, descriptors } = props;
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const segments = useSegments() as string[];
  const pathname = usePathname();

  const isTripDetail = segments.includes('trip-detail') || pathname.includes('trip-detail');
  const isSubScreen =
    isTripDetail ||
    segments.includes('search') ||
    segments.includes('search-results') ||
    segments.includes('booking-confirm') ||
    pathname.includes('search') ||
    pathname.includes('booking-confirm');

  const currentTabRoute = state.routes[state.index];
  const nestedState = currentTabRoute?.state;
  const currentNestedRouteName = nestedState?.routes?.[nestedState.index ?? 0]?.name;
  const isNestedNotIndex =
    currentTabRoute?.name === '(home)' &&
    Boolean(currentNestedRouteName) &&
    currentNestedRouteName !== 'index';

  const isHiddenByOptions =
    descriptors[currentTabRoute?.key]?.options?.tabBarStyle?.display === 'none';

  if (isSubScreen || isNestedNotIndex || isHiddenByOptions) {
    return null;
  }

  return (
    <BaseBottomTabBar
      {...props}
      tabConfigs={TAB_CONFIGS}
      visibleTabs={VISIBLE_TABS}
      fallbackInitial="U"
      notificationTabName="notifications"
      unreadCount={unreadCount}
    />
  );
}
