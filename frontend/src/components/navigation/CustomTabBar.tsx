/**
 * SmartRide — Fixed Bottom Navigation Bar (Passenger)
 *
 * Chuẩn thiết kế mới:
 * - Cố định đáy màn hình (Fixed Bottom Bar), nền trắng tinh (#FFFFFF)
 * - Viền trên mảnh 1px (#E2E8F0)
 * - Tôn trọng SafeAreaInsets đáy
 * - Trạng thái chọn: Icon và Text chuyển sang màu Brand (#00B37D), không dùng capsule/pill lớn
 * - Trạng thái chưa chọn: Màu xám trung tính (#64748B)
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet, Image } from 'react-native';
import { useSegments, usePathname } from 'expo-router';
import { House, Car, Bell, UserCircle } from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND_COLOR } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useAuthStore } from '@/stores/useAuthStore';

export interface TabRoute {
  key: string;
  name: string;
  params?: Record<string, any>;
  state?: any;
}

export interface CustomTabBarProps {
  state: {
    routes: TabRoute[];
    index: number;
    [key: string]: any;
  };
  descriptors: Record<string, any>;
  navigation: {
    emit: (event: any) => any;
    navigate: (options: any) => void;
    [key: string]: any;
  };
  insets?: any;
}

const TAB_CONFIGS = {
  '(home)': { icon: House, label: 'Trang chủ' },
  trips: { icon: Car, label: 'Chuyến đi' },
  notifications: { icon: Bell, label: 'Thông báo' },
  profile: { icon: UserCircle, label: 'Tài khoản' },
} as Record<string, { icon: any; label: string }>;

const VISIBLE_TABS = ['(home)', 'trips', 'notifications', 'profile'];

export default function CustomTabBar({ state, descriptors, navigation }: CustomTabBarProps) {
  const insets = useSafeAreaInsets();
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const user = useAuthStore((s) => s.user);
  const segments = useSegments();
  const pathname = usePathname();

  // Ẩn thanh Tab Bar khi vào các màn hình con
  const isTripDetail = (segments as string[]).includes('trip-detail') || pathname.includes('trip-detail');
  const isSubScreen =
    isTripDetail ||
    (segments as string[]).includes('search') ||
    (segments as string[]).includes('search-results') ||
    (segments as string[]).includes('booking-confirm') ||
    pathname.includes('search') ||
    pathname.includes('booking-confirm');

  const currentTabRoute = state.routes[state.index];
  const nestedState = currentTabRoute?.state;
  const currentNestedRouteName = nestedState?.routes?.[nestedState.index ?? 0]?.name;
  const isNestedNotIndex =
    currentTabRoute?.name === '(home)' && currentNestedRouteName && currentNestedRouteName !== 'index';

  const isHiddenByOptions = descriptors[currentTabRoute?.key]?.options?.tabBarStyle?.display === 'none';

  if (isSubScreen || isNestedNotIndex || isHiddenByOptions) {
    return null;
  }

  const visibleRoutes = state.routes.filter((route) => VISIBLE_TABS.includes(route.name));
  const activeTabIndex = visibleRoutes.findIndex(
    (route) => route.key === state.routes[state.index]?.key,
  );

  return (
    <View
      style={[
        styles.fixedBar,
        {
          paddingBottom: Math.max(insets.bottom, 8),
        },
      ]}
    >
      <View style={styles.tabRow}>
        {visibleRoutes.map((route, index) => {
          const isFocused = activeTabIndex === index;
          const config = TAB_CONFIGS[route.name];

          if (!config) return null;

          const IconComponent = config.icon;
          const isNotificationTab = route.name === 'notifications';
          const isProfileTab = route.name === 'profile';
          const showBadge = isNotificationTab && unreadCount > 0;

          const handlePress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              navigation.navigate(route.name);
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={handlePress}
              style={styles.tabButton}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={config.label}
            >
              <View style={styles.iconContainer}>
                {isProfileTab ? (
                  <View
                    style={[
                      styles.avatarBorder,
                      isFocused && styles.avatarBorderActive,
                    ]}
                  >
                    {user?.avatarUrl ? (
                      <Image source={{ uri: user.avatarUrl }} style={styles.avatarImage} />
                    ) : (
                      <View style={styles.avatarFallback}>
                        <Text style={styles.avatarInitial}>
                          {(user?.fullname || 'U').charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                  </View>
                ) : (
                  <IconComponent
                    size={22}
                    color={isFocused ? BRAND_COLOR : '#64748B'}
                    weight={isFocused ? 'fill' : 'regular'}
                  />
                )}

                {showBadge && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </Text>
                  </View>
                )}
              </View>

              <Text
                style={[
                  styles.label,
                  isFocused ? styles.labelActive : styles.labelInactive,
                ]}
                numberOfLines={1}
              >
                {config.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fixedBar: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 8,
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    height: 48,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  iconContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    height: 24,
    width: 32,
  },
  avatarBorder: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    overflow: 'hidden',
  },
  avatarBorderActive: {
    borderColor: BRAND_COLOR,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: '#E6F9F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#008055',
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -6,
    backgroundColor: '#EF4444',
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontFamily: FontFamily.bold,
    lineHeight: 12,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
  },
  labelActive: {
    fontFamily: FontFamily.semiBold,
    color: BRAND_COLOR,
    fontWeight: '600',
  },
  labelInactive: {
    fontFamily: FontFamily.regular,
    color: '#64748B',
    fontWeight: '400',
  },
});
