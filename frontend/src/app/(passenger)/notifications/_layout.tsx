import { Stack } from 'expo-router';
import { Colors } from '@/constants/colors';

export default function NotificationsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.neutral[0] } }}>
      <Stack.Screen name="index" />
    </Stack>
  );
}
