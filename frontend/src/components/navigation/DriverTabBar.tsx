/**
 * SmartRide — Fixed Bottom Navigation Bar (Driver)
 */

import React from 'react';
import {
  Gauge,
  SteeringWheel,
  PlusCircle,
  Wallet,
  UserCircle,
} from 'phosphor-react-native';
import BaseBottomTabBar, {
  type TabBarNavigationProps,
  type TabConfigItem,
  type TabRoute,
} from './BaseBottomTabBar';

export type { TabRoute };
export type DriverTabBarProps = TabBarNavigationProps;

const DRIVER_TABS: Record<string, TabConfigItem> = {
  index: { icon: Gauge, label: 'Hoạt động' },
  trips: { icon: SteeringWheel, label: 'Chuyến xe' },
  publish: { icon: PlusCircle, label: 'Đăng chuyến' },
  wallet: { icon: Wallet, label: 'Thu nhập' },
  profile: { icon: UserCircle, label: 'Tài khoản' },
};

const VISIBLE_TABS = ['index', 'trips', 'publish', 'wallet', 'profile'];
const HIDDEN_DRIVER_ROUTES = new Set(['publish', 'active-trip', 'active-trip-simulator']);

export default function DriverTabBar(props: DriverTabBarProps) {
  const { state } = props;
  const currentRouteName = state.routes[state.index]?.name;

  if (
    (currentRouteName && HIDDEN_DRIVER_ROUTES.has(currentRouteName)) ||
    (currentRouteName && !VISIBLE_TABS.includes(currentRouteName))
  ) {
    return null;
  }

  return (
    <BaseBottomTabBar
      {...props}
      tabConfigs={DRIVER_TABS}
      visibleTabs={VISIBLE_TABS}
      fallbackInitial="TX"
    />
  );
}
