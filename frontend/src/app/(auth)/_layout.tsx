/**
 * SmartRide — Auth Layout
 *
 * Stack navigation cho auth flow:
 * Onboarding → Login → Register → OTP → Forgot Password
 * (Splash animation sẽ nằm trong Onboarding screen)
 */

import { Stack } from 'expo-router';
import { Colors } from '@/constants/colors';

export default function AuthLayout() {
  return (
    <Stack
      initialRouteName="onboarding"
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Colors.neutral[0] },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen
        name="onboarding"
        options={{
          animation: 'fade',
        }}
      />
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
      <Stack.Screen name="otp-verify" />
      <Stack.Screen
        name="forgot-password"
        options={{
          presentation: 'modal',
          animation: 'slide_from_bottom',
        }}
      />
      <Stack.Screen
        name="splash"
        options={{
          animation: 'none',
        }}
      />
    </Stack>
  );
}
