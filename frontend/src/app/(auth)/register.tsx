/**
 * SmartRide — Register Screen
 *
 * Features:
 * - 5 input fields + checkbox Terms
 * - Form validation (RHF + Zod)
 * - Staggered enter animations
 * - Navigate to OTP after success
 * - Back button to Login
 */

import { useCallback, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Switch,
} from 'react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR, DARK_BG, TEXT_SECONDARY } from '@/constants/colors';
import { FontFamily, FontSize, LineHeight } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { Button, Input } from '@/components/common';
import { registerSchema, type RegisterFormData } from '@/schemas/auth.schema';
import { authService } from '@/services/authService';

export default function RegisterScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [isLoading, setIsLoading] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullname: '',
      phone: '',
      email: '',
      password: '',
      confirmPassword: '',
      acceptTerms: false,
    },
  });

  const onSubmit = useCallback(async (data: RegisterFormData) => {
    setIsLoading(true);
    try {
      const result = await authService.register({
        fullname: data.fullname,
        phone: data.phone,
        email: data.email,
        password: data.password,
      });

      Toast.show({
        type: 'success',
        text1: 'Đăng ký thành công!',
        text2: result.message,
      });

      // Navigate đến OTP verify với email và phone
      router.push({
        pathname: '/(auth)/otp-verify',
        params: {
          email: data.email,
          phone: data.phone,
          mode: 'register',
        },
      });
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Đăng ký thất bại',
        text2: error instanceof Error ? error.message : 'Có lỗi xảy ra',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ─── Back Button ─── */}
        <Animated.View entering={FadeInDown.delay(50).duration(400)}>
          <Pressable onPress={() => router.back()} style={styles.backButton} hitSlop={12}>
            <Ionicons name="arrow-back" size={24} color={DARK_BG} />
          </Pressable>
        </Animated.View>

        {/* ─── Logo ─── */}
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

        {/* ─── Header ─── */}
        <Animated.View
          entering={FadeInDown.delay(100).duration(600).springify()}
          style={styles.headerContainer}
        >
          <Text style={styles.title}>Tạo tài khoản</Text>
          <Text style={styles.subtitle}>
            Đăng ký để bắt đầu đi chung xe cùng SmartRide
          </Text>
        </Animated.View>

        {/* ─── Form Fields ─── */}
        <Animated.View
          entering={FadeInDown.delay(200).duration(600).springify()}
          style={styles.formContainer}
        >
          <Controller
            control={control}
            name="fullname"
            render={({ field: { onChange, value } }) => (
              <Input
                label="Họ và tên"
                value={value}
                onChangeText={onChange}
                error={errors.fullname?.message}
                leftIcon="person-outline"
                autoCapitalize="words"
                returnKeyType="next"
                containerStyle={styles.inputSpacing}
              />
            )}
          />

          <Controller
            control={control}
            name="phone"
            render={({ field: { onChange, value } }) => (
              <Input
                label="Số điện thoại"
                value={value}
                onChangeText={onChange}
                error={errors.phone?.message}
                leftIcon="call-outline"
                keyboardType="phone-pad"
                returnKeyType="next"
                containerStyle={styles.inputSpacing}
              />
            )}
          />

          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, value } }) => (
              <Input
                label="Email"
                value={value}
                onChangeText={onChange}
                error={errors.email?.message}
                leftIcon="mail-outline"
                keyboardType="email-address"
                autoCapitalize="none"
                returnKeyType="next"
                containerStyle={styles.inputSpacing}
              />
            )}
          />

          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, value } }) => (
              <Input
                label="Mật khẩu"
                value={value}
                onChangeText={onChange}
                error={errors.password?.message}
                secureTextEntry
                leftIcon="lock-closed-outline"
                returnKeyType="next"
                containerStyle={styles.inputSpacing}
              />
            )}
          />

          <Controller
            control={control}
            name="confirmPassword"
            render={({ field: { onChange, value } }) => (
              <Input
                label="Xác nhận mật khẩu"
                value={value}
                onChangeText={onChange}
                error={errors.confirmPassword?.message}
                secureTextEntry
                leftIcon="shield-checkmark-outline"
                returnKeyType="done"
                containerStyle={styles.inputSpacing}
              />
            )}
          />
        </Animated.View>

        {/* ─── Terms Checkbox ─── */}
        <Animated.View
          entering={FadeInDown.delay(300).duration(600).springify()}
        >
          <Controller
            control={control}
            name="acceptTerms"
            render={({ field: { onChange, value } }) => (
              <View>
                <Pressable
                  style={styles.termsRow}
                  onPress={() => onChange(!value)}
                >
                  <View
                    style={[
                      styles.checkbox,
                      value && styles.checkboxChecked,
                      errors.acceptTerms && styles.checkboxError,
                    ]}
                  >
                    {value && (
                      <Ionicons name="checkmark" size={14} color={DARK_BG} />
                    )}
                  </View>
                  <Text style={styles.termsText}>
                    Tôi đồng ý với{' '}
                    <Text style={styles.termsLink}>Điều khoản sử dụng</Text>
                    {' '}và{' '}
                    <Text style={styles.termsLink}>Chính sách bảo mật</Text>
                  </Text>
                </Pressable>
                {errors.acceptTerms && (
                  <Text style={styles.termsError}>
                    {errors.acceptTerms.message}
                  </Text>
                )}
              </View>
            )}
          />
        </Animated.View>

        {/* ─── Register Button ─── */}
        <Animated.View
          entering={FadeInDown.delay(400).duration(600).springify()}
          style={styles.buttonContainer}
        >
          <Button
            title="Đăng ký"
            onPress={handleSubmit(onSubmit)}
            loading={isLoading}
            size="lg"
          />
        </Animated.View>

        {/* ─── Login link ─── */}
        <Animated.View
          entering={FadeInDown.delay(500).duration(600).springify()}
          style={styles.loginContainer}
        >
          <Text style={styles.loginText}>Đã có tài khoản? </Text>
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <Text style={styles.loginLink}>Đăng nhập</Text>
          </Pressable>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: Colors.neutral[0],
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: Spacing.base, // 16px chuẩn
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.base,
  },
  headerContainer: {
    marginBottom: Spacing.xl,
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
    color: TEXT_SECONDARY,
    marginTop: Spacing.xs,
  },
  formContainer: {
    marginBottom: Spacing.base,
  },
  inputSpacing: {
    marginBottom: Spacing.base,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginBottom: Spacing.base,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: Colors.neutral[300],
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: BRAND_COLOR,
    borderColor: BRAND_COLOR,
  },
  checkboxError: {
    borderColor: Colors.error.main,
  },
  termsText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    lineHeight: LineHeight.bodyMd,
    color: Colors.neutral[700],
  },
  termsLink: {
    fontFamily: FontFamily.medium,
    color: BRAND_COLOR,
  },
  termsError: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.error.main,
    marginTop: -8,
    marginBottom: Spacing.sm,
    paddingLeft: 30,
  },
  buttonContainer: {
    marginBottom: Spacing.xl,
  },
  loginContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: TEXT_SECONDARY,
  },
  loginLink: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: BRAND_COLOR,
  },
});
