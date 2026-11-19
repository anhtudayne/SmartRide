/**
 * SmartRide — OTP Verify Screen
 *
 * Features:
 * - 6 ô input riêng biệt, auto-focus next
 * - Countdown timer (60s) cho "Gửi lại OTP"
 * - Paste support (dán 6 số)
 * - Lottie success animation khi verify thành công
 * - Back button
 * - Mock OTP: 123456
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Image,
  StyleSheet,
  Dimensions,
  Pressable,
  Keyboard,
} from 'react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  FadeInDown,
  FadeIn,
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  withSpring,
  withDelay,
  Easing,
  ZoomIn,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR, DARK_BG, TEXT_SECONDARY } from '@/constants/colors';
import { FontFamily, FontSize, LineHeight } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Button } from '@/components/common';
import { authService } from '@/services/authService';
import { useAuthStore } from '@/stores/useAuthStore';
import { APP_CONFIG } from '@/constants/config';

const OTP_LENGTH = 6;
const COUNTDOWN_SECONDS = APP_CONFIG.OTP_EXPIRY_SECONDS;


// ═══════════════════════════════════════════
// OTP SUCCESS ANIMATION (Pure Reanimated + SVG)
// ═══════════════════════════════════════════

function OtpSuccessAnimation() {
  const circleScale = useSharedValue(0);
  const checkScale = useSharedValue(0);
  const ringScale = useSharedValue(0);
  const ringOpacity = useSharedValue(0);
  const particle1 = useSharedValue(0);
  const particle2 = useSharedValue(0);

  useEffect(() => {
    // Phase 1: Green circle pops in
    circleScale.value = withSpring(1, { damping: 12, stiffness: 180 });

    // Phase 2: Checkmark bounces in
    checkScale.value = withDelay(
      200,
      withSpring(1, { damping: 8, stiffness: 200 })
    );

    // Phase 3: Ring burst
    ringScale.value = withDelay(
      350,
      withTiming(1.6, { duration: 600, easing: Easing.out(Easing.ease) })
    );
    ringOpacity.value = withDelay(
      350,
      withSequence(
        withTiming(0.8, { duration: 150 }),
        withTiming(0, { duration: 450 })
      )
    );

    // Phase 4: Particle burst
    particle1.value = withDelay(
      300,
      withTiming(1, { duration: 700, easing: Easing.out(Easing.ease) })
    );
    particle2.value = withDelay(
      400,
      withTiming(1, { duration: 700, easing: Easing.out(Easing.ease) })
    );
  }, []);

  const circleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: circleScale.value }],
  }));

  const checkStyle = useAnimatedStyle(() => ({
    transform: [{ scale: checkScale.value }],
    opacity: checkScale.value,
  }));

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: ringScale.value }],
    opacity: ringOpacity.value,
  }));

  // 6 small dots bursting outward
  const createParticleStyle = (progress: { value: number }, angle: number) =>
    useAnimatedStyle(() => {
      const distance = progress.value * 80;
      const rad = (angle * Math.PI) / 180;
      return {
        transform: [
          { translateX: Math.cos(rad) * distance },
          { translateY: Math.sin(rad) * distance },
          { scale: 1 - progress.value * 0.6 },
        ],
        opacity: 1 - progress.value,
      };
    });

  const p0 = createParticleStyle(particle1, 0);
  const p1 = createParticleStyle(particle1, 60);
  const p2 = createParticleStyle(particle1, 120);
  const p3 = createParticleStyle(particle2, 180);
  const p4 = createParticleStyle(particle2, 240);
  const p5 = createParticleStyle(particle2, 300);

  const particles = [p0, p1, p2, p3, p4, p5];
  const particleColors = [
    Colors.success.main,
    BRAND_COLOR,
    Colors.success.dark,
    BRAND_COLOR,
    Colors.success.main,
    Colors.primary[300],
  ];

  return (
    <View style={successAnimStyles.wrapper}>
      {/* Ring burst */}
      <Animated.View style={[successAnimStyles.ring, ringStyle]} />

      {/* Particles */}
      {particles.map((style, i) => (
        <Animated.View
          key={i}
          style={[
            successAnimStyles.particle,
            { backgroundColor: particleColors[i] },
            style,
          ]}
        />
      ))}

      {/* Green circle */}
      <Animated.View style={[successAnimStyles.circle, circleStyle]}>
        {/* Checkmark SVG */}
        <Animated.View style={checkStyle}>
          <Svg width={80} height={80} viewBox="0 0 80 80">
            <Path
              d="M22 42 L34 54 L58 28"
              stroke="white"
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const successAnimStyles = StyleSheet.create({
  wrapper: {
    width: 200,
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: Colors.success.main,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    shadowColor: Colors.success.main,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
  },
  ring: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 3,
    borderColor: Colors.success.main,
  },
  particle: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
  },
});

export default function OtpVerifyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { phone, email, mode } = useLocalSearchParams<{ phone?: string; email?: string; mode?: string }>();
  const isRegisterMode = mode === 'register' || Boolean(email);
  const targetRecipient = email || phone || 'Email của bạn';
  const { setAuth } = useAuthStore();

  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [countdown, setCountdown] = useState<number>(COUNTDOWN_SECONDS);
  const [canResend, setCanResend] = useState(false);

  const inputRefs = useRef<(TextInput | null)[]>([]);

  // Shake animation
  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  // Countdown timer
  useEffect(() => {
    if (countdown <= 0) {
      setCanResend(true);
      return;
    }

    const timer = setInterval(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [countdown]);

  // Auto-focus first input
  useEffect(() => {
    setTimeout(() => inputRefs.current[0]?.focus(), 300);
  }, []);

  // Handle OTP input change
  const handleChange = useCallback(
    (text: string, index: number) => {
      // Handle paste (6 digits at once)
      if (text.length > 1) {
        const digits = text.replace(/\D/g, '').split('').slice(0, OTP_LENGTH);
        const newOtp = [...otp];
        digits.forEach((digit, i) => {
          if (index + i < OTP_LENGTH) {
            newOtp[index + i] = digit;
          }
        });
        setOtp(newOtp);

        // Focus last filled or next empty
        const nextIndex = Math.min(index + digits.length, OTP_LENGTH - 1);
        inputRefs.current[nextIndex]?.focus();

        // Auto-submit if all filled
        if (newOtp.every((d) => d !== '')) {
          handleVerify(newOtp.join(''));
        }
        return;
      }

      // Single digit
      const newOtp = [...otp];
      newOtp[index] = text.replace(/\D/g, '');
      setOtp(newOtp);

      if (text && index < OTP_LENGTH - 1) {
        inputRefs.current[index + 1]?.focus();
      }

      // Auto-submit
      if (text && index === OTP_LENGTH - 1 && newOtp.every((d) => d !== '')) {
        handleVerify(newOtp.join(''));
      }
    },
    [otp]
  );

  // Handle backspace
  const handleKeyPress = useCallback(
    (key: string, index: number) => {
      if (key === 'Backspace' && !otp[index] && index > 0) {
        inputRefs.current[index - 1]?.focus();
        const newOtp = [...otp];
        newOtp[index - 1] = '';
        setOtp(newOtp);
      }
    },
    [otp]
  );

  // Verify OTP
  const handleVerify = useCallback(
    async (code: string) => {
      Keyboard.dismiss();
      setIsLoading(true);

      try {
        if (isRegisterMode && email) {
          // Xác thực OTP theo UC 2.4.1 (Đăng ký tài khoản)
          const response = await authService.verifyRegistrationOtp(email, code);

          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setIsSuccess(true);

          Toast.show({
            type: 'success',
            text1: 'Xác minh thành công!',
            text2: response.message,
          });

          // Chuyển hướng sang màn hình Đăng nhập theo bước 10 của Use Case 2.4.1
          setTimeout(() => {
            router.replace('/(auth)/login');
          }, 2000);
        } else {
          // Đăng nhập nhanh bằng SĐT (Phone Login)
          const response = await authService.verifyOtp({
            phone: phone || '',
            code,
            role: 'PASSENGER',
          });

          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setIsSuccess(true);

          setTimeout(async () => {
            await setAuth(response.user, response.tokens);
            router.replace('/(passenger)/(home)');
          }, 2000);
        }
      } catch (error: any) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);

        // Shake + clear OTP
        shakeX.value = withSequence(
          withTiming(-12, { duration: 50 }),
          withTiming(12, { duration: 50 }),
          withTiming(-12, { duration: 50 }),
          withTiming(12, { duration: 50 }),
          withTiming(0, { duration: 50 })
        );

        setOtp(Array(OTP_LENGTH).fill(''));
        setTimeout(() => inputRefs.current[0]?.focus(), 100);

        Toast.show({
          type: 'error',
          text1: 'Xác thực không thành công',
          text2: error?.message || 'Mã OTP không đúng hoặc đã hết hạn',
        });
      } finally {
        setIsLoading(false);
      }
    },
    [isRegisterMode, email, phone]
  );

  // Resend OTP
  const handleResend = useCallback(async () => {
    if (!canResend) return;

    try {
      if (isRegisterMode && email) {
        const res = await authService.resendRegistrationOtp(email);
        Toast.show({
          type: 'success',
          text1: 'Đã gửi lại mã OTP',
          text2: res.message,
        });
      } else {
        await authService.resendOtp(phone || '');
        Toast.show({
          type: 'success',
          text1: 'Đã gửi lại mã OTP',
          text2: `Mã mới đã gửi đến ${phone}`,
        });
      }

      setCountdown(COUNTDOWN_SECONDS);
      setCanResend(false);
      setOtp(Array(OTP_LENGTH).fill(''));
      inputRefs.current[0]?.focus();
    } catch (error: any) {
      Toast.show({
        type: 'error',
        text1: 'Không thể gửi lại OTP',
        text2: error?.message || 'Vui lòng thử lại sau',
      });
    }
  }, [canResend, isRegisterMode, email, phone]);

  // Format countdown
  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // ─── SUCCESS STATE ───
  if (isSuccess) {
    return (
      <View style={[styles.container, styles.successContainer, { paddingTop: insets.top }]}>
        <OtpSuccessAnimation />
        <Animated.Text
          entering={FadeIn.delay(500).duration(400)}
          style={styles.successText}
        >
          Xác thực thành công!
        </Animated.Text>
        <Animated.Text
          entering={FadeIn.delay(700).duration(400)}
          style={styles.successSubtext}
        >
          Đang chuyển hướng...
        </Animated.Text>
      </View>
    );
  }

  // ─── MAIN OTP SCREEN ───
  return (
    <View style={[styles.container, { paddingTop: insets.top + 16 }]}>
      {/* Back */}
      <Animated.View entering={FadeInDown.delay(50).duration(400)}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backButton}
          hitSlop={12}
        >
          <Ionicons name="arrow-back" size={24} color={DARK_BG} />
        </Pressable>
      </Animated.View>

      {/* Logo */}
      <Animated.View
        entering={FadeInDown.delay(80).duration(400)}
        style={styles.logoContainer}
      >
        <Image
          source={require('@/assets/images/main_logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />
      </Animated.View>

      {/* Header */}
      <Animated.View
        entering={FadeInDown.delay(100).duration(600).springify()}
        style={styles.headerContainer}
      >
        <Text style={styles.title}>Nhập mã xác thực</Text>
        <Text style={styles.subtitle}>
          Mã OTP 6 chữ số đã gửi đến{'\n'}
          <Text style={styles.phoneHighlight}>{targetRecipient}</Text>
        </Text>
      </Animated.View>

      {/* OTP Inputs */}
      <Animated.View
        entering={FadeInDown.delay(200).duration(600).springify()}
      >
        <Animated.View style={[styles.otpContainer, shakeStyle]}>
          {Array.from({ length: OTP_LENGTH }).map((_, index) => (
            <TextInput
              key={index}
              ref={(ref) => { inputRefs.current[index] = ref; }}
              style={[
                styles.otpInput,
                otp[index] ? styles.otpInputFilled : null,
              ]}
              value={otp[index]}
              onChangeText={(text) => handleChange(text, index)}
              onKeyPress={({ nativeEvent }) =>
                handleKeyPress(nativeEvent.key, index)
              }
              keyboardType="number-pad"
              maxLength={index === 0 ? OTP_LENGTH : 1}
              selectTextOnFocus
              selectionColor={BRAND_COLOR}
              editable={!isLoading}
            />
          ))}
        </Animated.View>
      </Animated.View>

      {/* Countdown / Resend */}
      <Animated.View
        entering={FadeInDown.delay(300).duration(600).springify()}
        style={styles.resendContainer}
      >
        {canResend ? (
          <Pressable onPress={handleResend}>
            <Text style={styles.resendActive}>Gửi lại mã OTP</Text>
          </Pressable>
        ) : (
          <Text style={styles.resendDisabled}>
            Gửi lại sau{' '}
            <Text style={styles.countdownText}>{formatTime(countdown)}</Text>
          </Text>
        )}
      </Animated.View>

      {/* Verify Button */}
      <Animated.View
        entering={FadeInDown.delay(400).duration(600).springify()}
        style={styles.buttonContainer}
      >
        <Button
          title="Xác nhận"
          onPress={() => handleVerify(otp.join(''))}
          loading={isLoading}
          disabled={otp.some((d) => d === '')}
          size="lg"
        />
      </Animated.View>

      {/* Hint (Chỉ hiện trong môi trường Development) */}
      {__DEV__ && (
        <Animated.View
          entering={FadeInDown.delay(500).duration(600).springify()}
          style={styles.hintContainer}
        >
          <Ionicons name="information-circle-outline" size={16} color={Colors.neutral[400]} />
          <Text style={styles.hintText}>[DEV] Gợi ý: Mã OTP test là 123456</Text>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: Spacing.base, // 16px chuẩn
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: Radius.chip, // 8px gọn gàng
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.base,
  },
  headerContainer: {
    marginBottom: Spacing['3xl'],
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  logo: {
    width: SCREEN_WIDTH * 0.45,
    height: SCREEN_WIDTH * 0.22,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h1,
    lineHeight: LineHeight.h1,
    color: DARK_BG,
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyLg,
    lineHeight: 24,
    color: TEXT_SECONDARY,
    marginTop: Spacing.sm,
  },
  phoneHighlight: {
    fontFamily: FontFamily.semiBold,
    color: DARK_BG,
  },
  otpContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: Spacing['2xl'],
  },
  otpInput: {
    flex: 1,
    height: 52,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: Radius.input, // 10px vuông vức
    textAlign: 'center',
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: DARK_BG,
    backgroundColor: '#F8FAF9',
  },
  otpInputFilled: {
    borderColor: BRAND_COLOR,
    backgroundColor: '#E6F9F2',
  },
  resendContainer: {
    alignItems: 'center',
    marginBottom: Spacing['2xl'],
  },
  resendActive: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: BRAND_COLOR,
  },
  resendDisabled: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[500],
  },
  countdownText: {
    fontFamily: FontFamily.semiBold,
    color: DARK_BG,
  },
  buttonContainer: {
    marginBottom: Spacing.xl,
  },
  hintContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  hintText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[400],
  },
  // Success state
  successContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  successText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h2,
    color: Colors.success.dark,
    marginTop: Spacing.base,
  },
  successSubtext: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: TEXT_SECONDARY,
    marginTop: Spacing.sm,
  },
});
