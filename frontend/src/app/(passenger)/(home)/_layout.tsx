/**
 * SmartRide — Home Stack Layout
 *
 * Stack navigation trong tab Home:
 * Home → Search → Map Confirm → Trip Detail → Booking Confirm
 */

import { Stack } from 'expo-router';
import { Colors } from '@/constants/colors';

export default function HomeLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Colors.neutral[0] },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="search" />
      <Stack.Screen name="search-results" />
      <Stack.Screen name="trip-detail" />
      <Stack.Screen name="booking-confirm" />
    </Stack>
  );
}
