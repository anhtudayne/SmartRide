/**
 * SmartRide — Splash Screen
 *
 * Hiển thị khi mở app:
 * 1. Phase 1: Chạy Lottie splash animation (~2s)
 * 2. Phase 2: Hiện main_logo.png với hiệu ứng phóng to dần
 * 3. Song song: load auth từ SecureStore
 * 4. Animation xong → navigate:
 *    - Đã login → Home
 *    - Chưa onboard → Onboarding
 *    - Đã onboard → Login
 */

import { useEffect, useState, useCallback } from 'react';
import { View, Image, StyleSheet, Dimensions } from 'react-native';
import { useRouter } from 'expo-router';
import LottieView from 'lottie-react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  Easing,
  runOnJS,
} from 'react-native-reanimated';
import { useAuthStore } from '@/stores/useAuthStore';
import { useAppStore } from '@/stores/useAppStore';
import { Colors } from '@/constants/colors';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function SplashScreen() {
  const router = useRouter();
  const [isReady, setIsReady] = useState(false);
  const [phase, setPhase] = useState<'lottie' | 'logo'>('lottie');

  const { loadStoredAuth } = useAuthStore();
  const { checkOnboarded } = useAppStore();

  // Logo animation values
  const logoScale = useSharedValue(0.3);
  const logoOpacity = useSharedValue(0);
  const containerOpacity = useSharedValue(1);

  // Load stored auth + onboarding status
  useEffect(() => {
    async function prepare() {
      await Promise.all([loadStoredAuth(), checkOnboarded()]);
      setIsReady(true);
    }
    prepare();
  }, []);

  // Navigate — đọc state mới nhất lúc navigate
  const handleNavigate = useCallback(() => {
    const { isAuthenticated: authed, role } = useAuthStore.getState();
    const { isOnboarded: onboarded } = useAppStore.getState();

    if (authed) {
      if (role === 'DRIVER') {
        router.replace('/(driver)');
      } else {
        router.replace('/(passenger)/(home)');
      }
    } else if (onboarded) {
      router.replace('/(auth)/login');
    } else {
      router.replace('/(auth)/onboarding');
    }
  }, []);

  const tryNavigate = useCallback(() => {
    if (!isReady) {
      setTimeout(tryNavigate, 300);
      return;
    }
    handleNavigate();
  }, [isReady, handleNavigate]);

  // Phase 2: Logo zoom-in animation → then fade out → navigate
  const startLogoPhase = useCallback(() => {
    setPhase('logo');

    // Logo zooms from 0.3 → 1.0 (phóng to dần đến kích thước mặc định)
    logoOpacity.value = withTiming(1, { duration: 300, easing: Easing.out(Easing.ease) });
    logoScale.value = withTiming(1, { duration: 800, easing: Easing.out(Easing.back(1.1)) });

    // After logo is shown ~1.2s → fade out → navigate
    containerOpacity.value = withDelay(
      1200,
      withTiming(0, { duration: 400, easing: Easing.in(Easing.ease) }, () => {
        runOnJS(tryNavigate)();
      })
    );
  }, [tryNavigate]);

  // Phase 1: Lottie animation finished
  const onLottieFinish = useCallback(() => {
    startLogoPhase();
  }, [startLogoPhase]);

  const logoAnimStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }],
  }));

  const fadeStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
  }));

  return (
    <Animated.View style={[styles.container, fadeStyle]}>
      {phase === 'lottie' ? (
        <LottieView
          source={require('@/assets/lottie/splash.json')}
          autoPlay
          loop={false}
          speed={1.2}
          onAnimationFinish={onLottieFinish}
          style={styles.lottie}
          resizeMode="contain"
        />
      ) : (
        <Animated.View style={[styles.logoWrapper, logoAnimStyle]}>
          <Image
            source={require('@/assets/images/main_logo.png')}
            style={styles.logo}
            resizeMode="contain"
          />
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.neutral[0],
    alignItems: 'center',
    justifyContent: 'center',
  },
  lottie: {
    width: SCREEN_WIDTH * 0.6,
    height: SCREEN_WIDTH * 0.6,
  },
  logoWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: SCREEN_WIDTH * 0.7,
    height: SCREEN_WIDTH * 0.35,
  },
});
