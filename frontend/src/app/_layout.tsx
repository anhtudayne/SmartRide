/**
 * SmartRide — Root Layout
 *
 * Entry point cho Expo Router:
 * - Load fonts (Inter)
 * - Setup providers (QueryClient, GestureHandler, SafeArea)
 * - Auth guard logic
 * - Toast messages
 */

import { useEffect, useCallback, useState } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { Slot, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { useAuthStore } from '@/stores/useAuthStore';
import { useAppStore } from '@/stores/useAppStore';
import { useChatStore } from '@/stores/useChatStore';
import { QuickChatModal } from '@/components/chat/QuickChatModal';
import { Colors } from '@/constants/colors';

// Giữ splash screen cho đến khi fonts load xong
SplashScreen.preventAutoHideAsync();

// ─── Query Client ───
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 phút
      retry: 2,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 1,
    },
  },
});

// ─── Auth Guard ───
function useProtectedRoute() {
  const segments = useSegments();
  const router = useRouter();
  const { isAuthenticated, isLoading, role } = useAuthStore();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';

    if (!isAuthenticated && !inAuthGroup) {
      // Chưa đăng nhập hoặc token hết hạn → chuyển về màn hình Login
      router.replace('/(auth)/login');
    } else if (isAuthenticated && inAuthGroup) {
      if (role === 'DRIVER') {
        router.replace('/(driver)');
      } else {
        router.replace('/(passenger)/(home)');
      }
    }
  }, [isAuthenticated, isLoading, role, segments]);
}

// ─── Root Layout ───
export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  const [appReady, setAppReady] = useState(false);
  const { loadStoredAuth } = useAuthStore();
  const { checkOnboarded } = useAppStore();

  // Load auth + onboarding state khi mở app
  useEffect(() => {
    async function prepare() {
      try {
        await Promise.all([loadStoredAuth(), checkOnboarded()]);
      } catch (e) {
        console.warn('Error loading stored state:', e);
      } finally {
        setAppReady(true);
      }
    }
    prepare();
  }, []);

  // Ẩn splash screen khi fonts + app đã sẵn sàng
  useEffect(() => {
    if ((fontsLoaded || fontError) && appReady) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError, appReady]);

  useProtectedRoute();

  if (!fontsLoaded || !appReady) {
    return null;
  }

  return (
    <GestureHandlerRootView style={styles.container}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <RootLayoutContent />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootLayoutContent() {
  const insets = useSafeAreaInsets();
  const {
    isOpen,
    bookingId,
    partnerName,
    partnerPhone,
    initialRole,
    vehicleLabel,
    closeChat,
  } = useChatStore();

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.mainContent}>
        <Slot />
      </View>
      {/* Vùng đệm thanh điều hướng Android: Ngăn không cho màn hình ứng dụng tràn xuống dưới 3 phím điều hướng hệ thống (giống Facebook) */}
      {Platform.OS === 'android' && insets.bottom > 0 && (
        <View style={[styles.androidBottomBar, { height: insets.bottom }]} />
      )}
      <QuickChatModal
        visible={isOpen}
        onClose={closeChat}
        bookingId={bookingId}
        initialPartnerName={partnerName}
        initialPartnerPhone={partnerPhone}
        initialRole={initialRole}
        vehicleLabel={vehicleLabel}
      />
      <Toast />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.neutral[0],
  },
  mainContent: {
    flex: 1,
  },
  androidBottomBar: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
  },
});
