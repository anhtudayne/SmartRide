/**
 * SmartRide — Facebook-Style Floating Pill Tab Bar Component
 *
 * Tab Bar phong cách Facebook:
 * - Floating Pill Container (thanh nổi bo tròn con nhộng, bóng đổ mềm)
 * - Capsule highlight dạng viên thuốc mềm màu Emerald (#E6F9F2) ôm trọn icon active
 * - Icon đậm nét cá tính (Bold / Fill)
 * - Tab Tài khoản hiển thị Avatar tròn có viền bo nét (chuẩn Facebook)
 * - Giữ lại đầy đủ nhãn: Trang chủ | Chuyến đi | Thông báo | Tài khoản
 * - Badge số thông báo chưa đọc
 * - Rung nhẹ haptic feedback khi chạm
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, Image } from 'react-native';
import { useSegments, usePathname } from 'expo-router';
import { House, Car, Bell, UserCircle } from 'phosphor-react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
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

  // Ẩn thanh Tab Bar khi vào các màn hình con trong (home): search, search-results, trip-detail, booking-confirm
  const isTripDetail = (segments as string[]).includes('trip-detail') || pathname.includes('trip-detail');
  const isSubScreen =
    isTripDetail ||
    (segments as string[]).includes('search') ||
    (segments as string[]).includes('search-results') ||
    (segments as string[]).includes('booking-confirm') ||
    pathname.includes('search') ||
    pathname.includes('booking-confirm');

  // Kiểm tra route lồng trong tab (home)
  const currentTabRoute = state.routes[state.index];
  const nestedState = currentTabRoute?.state;
  const currentNestedRouteName = nestedState?.routes?.[nestedState.index ?? 0]?.name;
  const isNestedNotIndex = currentTabRoute?.name === '(home)' && currentNestedRouteName && currentNestedRouteName !== 'index';

  // Also check standard React Navigation tabBarStyle: { display: 'none' }
  const currentRoute = state.routes[state.index];
  const isHiddenByOptions = descriptors[currentRoute?.key]?.options?.tabBarStyle?.display === 'none';

  if (isSubScreen || isNestedNotIndex || isHiddenByOptions) {
    return null;
  }

  // Lọc đúng 4 tabs chính
  const visibleRoutes = state.routes.filter((route) => VISIBLE_TABS.includes(route.name));
  const activeTabIndex = visibleRoutes.findIndex(
    (route) => route.key === state.routes[state.index]?.key,
  );

  const containerContent = (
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
            {/* ─── Facebook-Style Capsule Highlight ─── */}
            <View style={[styles.iconCapsule, isFocused && !isProfileTab && styles.iconCapsuleActive]}>
              {isProfileTab ? (
                // Profile Avatar tròn có viền giống hệt Facebook
                <View
                  style={[
                    styles.profileAvatarBorder,
                    isFocused ? styles.profileBorderActive : styles.profileBorderInactive,
                  ]}
                >
                  {user?.avatarUrl ? (
                    <Image source={{ uri: user.avatarUrl }} style={styles.profileAvatar} />
                  ) : (
                    <View style={styles.avatarFallback}>
                      <Text style={styles.avatarInitial}>
                        {(user?.fullname || 'U').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                  )}
                </View>
              ) : (
                // Các icon Home, Trips, Notifications
                <IconComponent
                  size={24}
                  color={isFocused ? BRAND_COLOR : Colors.neutral[900]}
                  weight={isFocused ? 'fill' : 'bold'}
                />
              )}

              {/* Notification Badge */}
              {showBadge && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </Text>
                </View>
              )}
            </View>

            {/* ─── Label ─── */}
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
  );

  // Đảm bảo không bị Android Navigation Bar hoặc iOS Home Indicator che khuất
  const bottomOffset = Platform.OS === 'ios' ? Math.max(insets.bottom, 12) : 12;

  return (
    <View
      style={[
        styles.outerContainer,
        {
          bottom: bottomOffset,
        },
      ]}
    >
      {Platform.OS === 'ios' ? (
        <BlurView intensity={95} tint="light" style={styles.pillContainer}>
          {containerContent}
        </BlurView>
      ) : (
        <View style={styles.pillContainer}>{containerContent}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    position: 'absolute',
    left: 16,
    right: 16,
    // Soft floating shadow
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 10,
    zIndex: 100,
  },
  pillContainer: {
    borderRadius: 36,
    overflow: 'hidden',
    backgroundColor: Platform.OS === 'ios' ? 'rgba(255, 255, 255, 0.96)' : '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  // Capsule ôm icon phong cách Facebook
  iconCapsule: {
    position: 'relative',
    minWidth: 54,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    paddingHorizontal: 12,
  },
  iconCapsuleActive: {
    backgroundColor: Colors.primary[50], // Soft Emerald (#E6F9F2)
  },
  // Profile avatar phong cách Facebook
  profileAvatarBorder: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileBorderActive: {
    borderColor: BRAND_COLOR,
  },
  profileBorderInactive: {
    borderColor: Colors.neutral[800],
  },
  profileAvatar: {
    width: '100%',
    height: '100%',
    borderRadius: 14,
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: Colors.primary[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: Colors.primary[800],
  },
  // Badge thông báo đỏ
  badge: {
    position: 'absolute',
    top: -2,
    right: 6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Colors.error.main,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: Colors.neutral[0],
  },
  badgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    color: Colors.neutral[0],
    lineHeight: 11,
  },
  // Label text
  label: {
    fontSize: 10,
    letterSpacing: -0.1,
  },
  labelActive: {
    fontFamily: FontFamily.bold,
    color: Colors.primary[800],
  },
  labelInactive: {
    fontFamily: FontFamily.medium,
    color: Colors.neutral[600],
  },
});
