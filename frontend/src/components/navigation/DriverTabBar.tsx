/**
 * SmartRide — Fixed Bottom Navigation Bar (Driver)
 *
 * Chuẩn thiết kế mới cho phân hệ Tài xế:
 * - Cố định đáy màn hình (Fixed Bottom Bar), nền trắng tinh (#FFFFFF)
 * - Viền trên mảnh 1px (#E2E8F0)
 * - Tôn trọng SafeAreaInsets đáy
 * - Trạng thái chọn: Icon và Text chuyển sang màu Brand (#00B37D), không dùng capsule/pill lớn
 * - Trạng thái chưa chọn: Màu xám trung tính (#64748B)
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet, Image } from 'react-native';
import {
  Gauge,
  SteeringWheel,
  PlusCircle,
  Wallet,
  UserCircle,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND_COLOR } from '@/constants/colors';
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
  if (
    currentRouteName === 'publish' ||
    currentRouteName === 'active-trip' ||
    currentRouteName === 'active-trip-simulator' ||
    (currentRouteName && !VISIBLE_TABS.includes(currentRouteName))
  ) {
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
                          {(user?.fullname || 'TX').charAt(0).toUpperCase()}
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
