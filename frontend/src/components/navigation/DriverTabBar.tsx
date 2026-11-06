/**
 * SmartRide — Driver Custom Tab Bar Component
 *
 * Đồng bộ chuẩn phong cách Facebook Floating Pill như của Passenger:
 * - Floating Pill Container bo tròn 36px, bóng mờ thanh lịch
 * - Capsule highlight dạng viên thuốc mềm màu Emerald (#E6F9F2) ôm trọn icon active
 * - Phosphor Icons cao cấp chuyên dụng cho Tài xế:
 *   + Hoạt động (Dashboard): Gauge
 *   + Chuyến xe (Trips): SteeringWheel
 *   + Đăng chuyến (Publish): PlusCircle
 *   + Thu nhập (Wallet): Wallet
 *   + Tài khoản (Profile): Avatar tròn có viền
 * - Haptic feedback khi chạm
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, Image } from 'react-native';
import {
  Gauge,
  SteeringWheel,
  PlusCircle,
  Wallet,
  UserCircle,
} from 'phosphor-react-native';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';
import { useAuthStore } from '@/stores/useAuthStore';

export interface TabRoute {
  key: string;
  name: string;
  params?: Record<string, any>;
}

export interface DriverTabBarProps {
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

const DRIVER_TABS = {
  index: { icon: Gauge, label: 'Hoạt động' },
  trips: { icon: SteeringWheel, label: 'Chuyến xe' },
  publish: { icon: PlusCircle, label: 'Đăng chuyến' },
  wallet: { icon: Wallet, label: 'Thu nhập' },
  profile: { icon: UserCircle, label: 'Tài khoản' },
} as Record<string, { icon: any; label: string }>;

const VISIBLE_TABS = ['index', 'trips', 'publish', 'wallet', 'profile'];

export default function DriverTabBar({ state, descriptors, navigation }: DriverTabBarProps) {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const currentRouteName = state.routes[state.index]?.name;
  // Ẩn Tab Bar khi đang ở màn hình Đăng chuyến hoặc Đang chạy chuyến để lộ toàn bộ nút bấm
  if (currentRouteName === 'publish' || currentRouteName === 'active-trip' || (currentRouteName && !VISIBLE_TABS.includes(currentRouteName))) {
    return null;
  }

  const visibleRoutes = state.routes.filter((route) => VISIBLE_TABS.includes(route.name));
  const activeTabIndex = visibleRoutes.findIndex(
    (route) => route.key === state.routes[state.index]?.key,
  );

  const containerContent = (
    <View style={styles.tabRow}>
      {visibleRoutes.map((route, index) => {
        const isFocused = activeTabIndex === index;
        const config = DRIVER_TABS[route.name];

        if (!config) return null;

        const IconComponent = config.icon;
        const isProfileTab = route.name === 'profile';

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
                        {(user?.fullname || 'TX').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                  )}
                </View>
              ) : (
                <IconComponent
                  size={24}
                  color={isFocused ? BRAND_COLOR : Colors.neutral[900]}
                  weight={isFocused ? 'fill' : 'bold'}
                />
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
    left: 14,
    right: 14,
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
    paddingHorizontal: 4,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  iconCapsule: {
    position: 'relative',
    minWidth: 50,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    paddingHorizontal: 10,
  },
  iconCapsuleActive: {
    backgroundColor: Colors.primary[50], // Soft Emerald (#E6F9F2)
  },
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
