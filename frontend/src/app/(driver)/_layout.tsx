/**
 * SmartRide — Driver Layout
 *
 * Bottom Tab Navigation cho Tài xế đối tác với DriverTabBar tùy chỉnh:
 * 📊 Hoạt động | 🚗 Chuyến xe | ➕ Đăng chuyến | 💰 Thu nhập | 👤 Tài khoản
 */

import { Tabs } from 'expo-router';
import DriverTabBar from '@/components/navigation/DriverTabBar';

export default function DriverLayout() {
  return (
    <Tabs
      tabBar={(props) => <DriverTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="trips" />
      <Tabs.Screen name="publish" />
      <Tabs.Screen name="wallet" />
      <Tabs.Screen name="profile" />
      <Tabs.Screen name="active-trip" options={{ href: null }} />
    </Tabs>
  );
}
