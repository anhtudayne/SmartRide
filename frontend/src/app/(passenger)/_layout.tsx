/**
 * SmartRide — Passenger Layout
 *
 * Bottom Tab navigation cho hành khách với Custom Tab Bar:
 * 🏠 Trang chủ | 🚗 Chuyến đi | 🔔 Thông báo | 👤 Tài khoản
 *
 * Sử dụng Phosphor Icons + animated indicator + haptic feedback
 */

import { Tabs, usePathname, useSegments } from 'expo-router';
import CustomTabBar from '@/components/navigation/CustomTabBar';
import { useNotificationSync } from '@/hooks/useNotificationSync';

export default function PassengerLayout() {
  useNotificationSync('PASSENGER');
  const segments = useSegments();
  const pathname = usePathname();
  const isSubScreen =
    (segments as string[]).includes('trip-detail') ||
    (segments as string[]).includes('search') ||
    (segments as string[]).includes('search-results') ||
    (segments as string[]).includes('booking-confirm') ||
    pathname.includes('trip-detail') ||
    pathname.includes('search') ||
    pathname.includes('booking-confirm');

  return (
    <Tabs
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="(home)"
        options={{
          tabBarStyle: isSubScreen ? { display: 'none' } : undefined,
        }}
      />
      <Tabs.Screen name="trips" />
      <Tabs.Screen name="notifications" />
      <Tabs.Screen name="profile" />
      <Tabs.Screen
        name="vietmap-test"
        options={{
          href: null, // Ẩn khỏi tab bar
        }}
      />
    </Tabs>
  );
}
