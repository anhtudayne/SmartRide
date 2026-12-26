/**
 * SmartRide — Shared Fixed Bottom Navigation Bar
 *
 * Dùng chung cho cả phân hệ Hành khách (CustomTabBar) và Tài xế (DriverTabBar).
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet, Image } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND_COLOR } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';
import { useAuthStore } from '@/stores/useAuthStore';

export interface TabRoute {
  key: string;
  name: string;
  params?: Record<string, any>;
  state?: any;
}

export interface TabBarNavigationProps {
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

export interface TabConfigItem {
  icon: any;
  label: string;
}

export interface BaseBottomTabBarProps extends TabBarNavigationProps {
  tabConfigs: Record<string, TabConfigItem>;
  visibleTabs: string[];
  fallbackInitial: string;
  notificationTabName?: string;
  unreadCount?: number;
}

export default function BaseBottomTabBar({
  state,
  navigation,
  tabConfigs,
  visibleTabs,
  fallbackInitial,
  notificationTabName,
  unreadCount = 0,
}: Readonly<BaseBottomTabBarProps>) {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);

  const visibleRoutes = state.routes.filter((route) => visibleTabs.includes(route.name));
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
          const config = tabConfigs[route.name];

          if (!config) return null;

          const IconComponent = config.icon;
          const isProfileTab = route.name === 'profile';
          const showBadge =
            Boolean(notificationTabName) &&
            route.name === notificationTabName &&
            unreadCount > 0;

          const handlePress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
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
                          {(user?.fullname || fallbackInitial).charAt(0).toUpperCase()}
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
