/**
 * SmartRide — Forgot Password Screen (Modal)
 *
 * Present as modal (slide from bottom)
 * Luồng đặt lại mật khẩu bằng mã OTP gửi về Email/SĐT:
 * 1. Nhập Email/SĐT -> Nhận mã OTP
 * 2. Nhập mã OTP + Mật khẩu mới + Xác nhận mật khẩu mới
 * 3. Hoàn tất -> Đăng nhập lại
 */

import { useCallback, useState, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  Dimensions,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Animated, { FadeInDown, FadeIn, ZoomIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR, DARK_BG, TEXT_SECONDARY } from '@/constants/colors';
import { FontFamily, FontSize, LineHeight } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Button, Input } from '@/components/common';
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  type ForgotPasswordFormData,
  type ResetPasswordFormData,
} from '@/schemas/auth.schema';
import { authService } from '@/services/authService';

type Step = 'REQUEST_OTP' | 'VERIFY_OTP' | 'SUCCESS';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>('REQUEST_OTP');
  const [isLoading, setIsLoading] = useState(false);
  const [targetAccount, setTargetAccount] = useState('');
  const [countdown, setCountdown] = useState(60);
  const [canResend, setCanResend] = useState(false);

  // Form 1: Yêu cầu gửi OTP
  const {
    control: requestControl,
    handleSubmit: handleRequestSubmit,
    formState: { errors: requestErrors },
    getValues: getRequestValues,
  } = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { phoneOrEmail: '' },
  });

  // Form 2: Xác nhận OTP & Đặt mật khẩu mới
  const {
    control: resetControl,
    handleSubmit: handleResetSubmit,
    formState: { errors: resetErrors },
    reset: resetResetForm,
  } = useForm<ResetPasswordFormData>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { code: '', newPassword: '', confirmPassword: '' },
  });

  // Countdown timer cho nút gửi lại OTP
  useEffect(() => {
    if (step !== 'VERIFY_OTP') return;

    if (countdown <= 0) {
      setCanResend(true);
      return;
    }

    const timer = setInterval(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [step, countdown]);

  // Xử lý gửi OTP
  const onRequestOtp = useCallback(async (data: ForgotPasswordFormData) => {
    setIsLoading(true);
    try {
      const res = await authService.forgotPassword(data.phoneOrEmail);
      setTargetAccount(res.email || data.phoneOrEmail);
      setStep('VERIFY_OTP');
      setCountdown(60);
      setCanResend(false);

      Toast.show({
        type: 'success',
        text1: 'Đã gửi mã OTP!',
        text2: res.message || 'Vui lòng kiểm tra email của bạn.',
      });
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Yêu cầu thất bại',
        text2: error instanceof Error ? error.message : 'Có lỗi xảy ra',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Xử lý gửi lại OTP
  const onResendOtp = useCallback(async () => {
    if (!canResend) return;
    setIsLoading(true);
    try {
      const input = targetAccount || getRequestValues('phoneOrEmail');
      const res = await authService.forgotPassword(input);
      setCountdown(60);
      setCanResend(false);

      Toast.show({
        type: 'success',
        text1: 'Đã gửi lại OTP!',
        text2: res.message || 'Mã OTP mới đã được gửi.',
      });
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Gửi lại thất bại',
        text2: error instanceof Error ? error.message : 'Có lỗi xảy ra',
      });
    } finally {
      setIsLoading(false);
    }
  }, [canResend, targetAccount, getRequestValues]);

  // Xử lý xác thực OTP và đổi mật khẩu mới
  const onResetPassword = useCallback(
    async (data: ResetPasswordFormData) => {
      setIsLoading(true);
      try {
        const phoneOrEmail = targetAccount || getRequestValues('phoneOrEmail');
        const res = await authService.resetPassword({
          phoneOrEmail,
          code: data.code,
          newPassword: data.newPassword,
        });

        setStep('SUCCESS');
        Toast.show({
          type: 'success',
          text1: 'Thành công!',
          text2: res.message || 'Mật khẩu đã được cập nhật.',
        });
      } catch (error) {
        Toast.show({
          type: 'error',
          text1: 'Đặt lại mật khẩu thất bại',
          text2: error instanceof Error ? error.message : 'Mã OTP không đúng hoặc có lỗi',
        });
      } finally {
        setIsLoading(false);
      }
    },
    [targetAccount, getRequestValues]
  );

  // ═══════════════════════════════════════════
  // 3. STEP: SUCCESS
  // ═══════════════════════════════════════════
  if (step === 'SUCCESS') {
    return (
      <View
        style={[
          styles.container,
          styles.successContainer,
          { paddingTop: insets.top + 16 },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={styles.closeButtonAbsolute}
          hitSlop={12}
        >
          <Ionicons name="close" size={24} color={Colors.neutral[600]} />
        </Pressable>

        <Animated.View entering={ZoomIn.springify()} style={styles.successIcon}>
          <Ionicons name="checkmark-circle-outline" size={64} color={BRAND_COLOR} />
        </Animated.View>

        <Animated.Text
          entering={FadeIn.delay(200).duration(400)}
          style={styles.successTitle}
        >
          Đặt lại mật khẩu thành công!
        </Animated.Text>

        <Animated.Text
          entering={FadeIn.delay(350).duration(400)}
          style={styles.successSubtext}
        >
          Mật khẩu tài khoản của bạn đã được cập nhật.{'\n'}
          Bạn có thể đăng nhập ngay bằng mật khẩu mới.
        </Animated.Text>

        <Animated.View
          entering={FadeIn.delay(500).duration(400)}
          style={styles.successButton}
        >
          <Button
            title="Đăng nhập ngay"
            onPress={() => router.back()}
            size="lg"
          />
        </Animated.View>
      </View>
    );
  }

  // ═══════════════════════════════════════════
  // 1 & 2. STEPS: REQUEST_OTP / VERIFY_OTP
  // ═══════════════════════════════════════════
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: Colors.neutral[0] }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContainer,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Top actions bar */}
        <View style={styles.topBar}>
          {step === 'VERIFY_OTP' ? (
            <Pressable
              onPress={() => {
                setStep('REQUEST_OTP');
                resetResetForm();
              }}
              style={styles.backButton}
              hitSlop={12}
            >
              <Ionicons name="arrow-back" size={22} color={DARK_BG} />
              <Text style={styles.backButtonText}>Quay lại</Text>
            </Pressable>
          ) : (
            <View />
          )}

          <Pressable
            onPress={() => router.back()}
            style={styles.closeButton}
            hitSlop={12}
          >
            <Ionicons name="close" size={24} color={Colors.neutral[600]} />
          </Pressable>
        </View>

        {/* ── BƯỚC 1: NHẬP EMAIL/SĐT ĐỂ GỬI MÃ OTP ── */}
        {step === 'REQUEST_OTP' && (
          <View>
            <Animated.View
              entering={FadeInDown.delay(100).duration(500).springify()}
              style={styles.headerContainer}
            >
              <View style={styles.logoContainer}>
                <Image
                  source={require('@/assets/images/main_logo.png')}
                  style={styles.logo}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.iconCircle}>
                <Ionicons name="key-outline" size={32} color={BRAND_COLOR} />
              </View>
              <Text style={styles.title}>Quên mật khẩu?</Text>
              <Text style={styles.subtitle}>
                Nhập số điện thoại hoặc email đã đăng ký. Chúng tôi sẽ gửi mã OTP
                xác thực gồm 6 chữ số để bạn đặt lại mật khẩu mới.
              </Text>
            </Animated.View>

            <Animated.View
              entering={FadeInDown.delay(200).duration(500).springify()}
              style={styles.formContainer}
            >
              <Controller
                control={requestControl}
                name="phoneOrEmail"
                render={({ field: { onChange, value } }) => (
                  <Input
                    label="Số điện thoại hoặc Email"
                    value={value}
                    onChangeText={onChange}
                    error={requestErrors.phoneOrEmail?.message}
                    leftIcon="mail-outline"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoFocus
                    returnKeyType="done"
                    containerStyle={styles.inputSpacing}
                  />
                )}
              />

              <Button
                title="Gửi mã OTP"
                onPress={handleRequestSubmit(onRequestOtp)}
                loading={isLoading}
                size="lg"
              />
            </Animated.View>
          </View>
        )}

        {/* ── BƯỚC 2: NHẬP MÃ OTP VÀ THIẾT LẬP MẬT KHẨU MỚI ── */}
        {step === 'VERIFY_OTP' && (
          <View>
            <Animated.View
              entering={FadeInDown.delay(100).duration(500).springify()}
              style={styles.headerContainer}
            >
              <View style={styles.iconCircle}>
                <Ionicons name="shield-checkmark-outline" size={32} color={BRAND_COLOR} />
              </View>
              <Text style={styles.title}>Đặt lại mật khẩu</Text>
              <Text style={styles.subtitle}>
                Mã OTP xác thực đã được gửi đến:{'\n'}
                <Text style={styles.highlight}>{targetAccount}</Text>
              </Text>
            </Animated.View>

            <Animated.View
              entering={FadeInDown.delay(200).duration(500).springify()}
              style={styles.formContainer}
            >
              <Controller
                control={resetControl}
                name="code"
                render={({ field: { onChange, value } }) => (
                  <Input
                    label="Mã OTP (6 chữ số)"
                    value={value}
                    onChangeText={onChange}
                    error={resetErrors.code?.message}
                    leftIcon="keypad-outline"
                    keyboardType="number-pad"
                    maxLength={6}
                    autoFocus
                    containerStyle={styles.inputSpacing}
                  />
                )}
              />

              <Controller
                control={resetControl}
                name="newPassword"
                render={({ field: { onChange, value } }) => (
                  <View>
                    <Input
                      label="Mật khẩu mới"
                      value={value}
                      onChangeText={onChange}
                      error={resetErrors.newPassword?.message}
                      leftIcon="lock-closed-outline"
                      secureTextEntry
                      containerStyle={styles.inputSpacing}
                    />
                    {!resetErrors.newPassword && (
                      <Text style={styles.passwordHint}>
                        Tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và số
                      </Text>
                    )}
                  </View>
                )}
              />

              <Controller
                control={resetControl}
                name="confirmPassword"
                render={({ field: { onChange, value } }) => (
                  <Input
                    label="Xác nhận mật khẩu mới"
                    value={value}
                    onChangeText={onChange}
                    error={resetErrors.confirmPassword?.message}
                    leftIcon="lock-closed-outline"
                    secureTextEntry
                    containerStyle={styles.inputSpacing}
                  />
                )}
              />

              {/* Nút gửi lại OTP */}
              <View style={styles.resendRow}>
                {canResend ? (
                  <Pressable onPress={onResendOtp} disabled={isLoading}>
                    <Text style={styles.resendActionText}>Gửi lại mã OTP</Text>
                  </Pressable>
                ) : (
                  <Text style={styles.resendCountdownText}>
                    Gửi lại mã sau 0:{countdown < 10 ? `0${countdown}` : countdown}
                  </Text>
                )}
              </View>

              <Button
                title="Xác nhận đổi mật khẩu"
                onPress={handleResetSubmit(onResetPassword)}
                loading={isLoading}
                size="lg"
              />
            </Animated.View>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: Spacing.base, // 16px chuẩn
  },
  scrollContainer: {
    paddingHorizontal: Spacing.base, // 16px chuẩn
    flexGrow: 1,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.base,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  backButtonText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: DARK_BG,
    marginLeft: Spacing.xs,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonAbsolute: {
    position: 'absolute',
    top: 60,
    right: Spacing.xl,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  headerContainer: {
    marginBottom: Spacing.xl,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Colors.primary[50],
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.base,
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  logo: {
    width: SCREEN_WIDTH * 0.45,
    height: SCREEN_WIDTH * 0.18,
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
  formContainer: {
    gap: Spacing.lg,
  },
  inputSpacing: {
    marginBottom: 0,
  },
  passwordHint: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: TEXT_SECONDARY,
    marginTop: 6,
    paddingHorizontal: Spacing.xs,
  },
  resendRow: {
    alignItems: 'center',
    marginVertical: Spacing.xs,
  },
  resendCountdownText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: TEXT_SECONDARY,
  },
  resendActionText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: BRAND_COLOR,
  },
  highlight: {
    fontFamily: FontFamily.semiBold,
    color: DARK_BG,
  },
  // Success state
  successContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  successIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: Colors.primary[50],
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xl,
  },
  successTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h2,
    color: DARK_BG,
    textAlign: 'center',
  },
  successSubtext: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyLg,
    color: TEXT_SECONDARY,
    textAlign: 'center',
    marginTop: Spacing.sm,
    lineHeight: 24,
  },
  successButton: {
    width: '100%',
    marginTop: Spacing['2xl'],
  },
});
