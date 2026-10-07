/**
 * SmartRide — Forgot Password Screen (Modal)
 *
 * Present as modal (slide from bottom)
 * Form nhập phone/email → gửi link reset
 */

import { useCallback, useState } from 'react';
import { View, Text, Image, StyleSheet, Dimensions, Pressable } from 'react-native';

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
  type ForgotPasswordFormData,
} from '@/schemas/auth.schema';
import { mockForgotPassword } from '@/services/mockAuthService';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [isLoading, setIsLoading] = useState(false);
  const [isSent, setIsSent] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
    getValues,
  } = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { phoneOrEmail: '' },
  });

  const onSubmit = useCallback(async (data: ForgotPasswordFormData) => {
    setIsLoading(true);
    try {
      await mockForgotPassword(data.phoneOrEmail);
      setIsSent(true);
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: 'Lỗi',
        text2: error instanceof Error ? error.message : 'Có lỗi xảy ra',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  // ─── Success State ───
  if (isSent) {
    return (
      <View
        style={[
          styles.container,
          styles.successContainer,
          { paddingTop: insets.top + 16 },
        ]}
      >
        {/* Close button */}
        <Pressable
          onPress={() => router.back()}
          style={styles.closeButtonAbsolute}
          hitSlop={12}
        >
          <Ionicons name="close" size={24} color={Colors.neutral[600]} />
        </Pressable>

        <Animated.View entering={ZoomIn.springify()} style={styles.successIcon}>
          <Ionicons name="mail-open-outline" size={56} color={BRAND_COLOR} />
        </Animated.View>

        <Animated.Text
          entering={FadeIn.delay(300).duration(400)}
          style={styles.successTitle}
        >
          Đã gửi link đặt lại!
        </Animated.Text>

        <Animated.Text
          entering={FadeIn.delay(500).duration(400)}
          style={styles.successSubtext}
        >
          Kiểm tra{' '}
          <Text style={styles.highlight}>{getValues('phoneOrEmail')}</Text>
          {'\n'}để đặt lại mật khẩu
        </Animated.Text>

        <Animated.View
          entering={FadeIn.delay(700).duration(400)}
          style={styles.successButton}
        >
          <Button
            title="Quay lại đăng nhập"
            onPress={() => router.back()}
            size="lg"
          />
        </Animated.View>
      </View>
    );
  }

  // ─── Form State ───
  return (
    <View style={[styles.container, { paddingTop: insets.top + 16 }]}>
      {/* Close button */}
      <Animated.View entering={FadeInDown.delay(50).duration(400)}>
        <Pressable
          onPress={() => router.back()}
          style={styles.closeButton}
          hitSlop={12}
        >
          <Ionicons name="close" size={24} color={Colors.neutral[600]} />
        </Pressable>
      </Animated.View>

      {/* Header */}
      <Animated.View
        entering={FadeInDown.delay(100).duration(600).springify()}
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
          Nhập số điện thoại hoặc email đã đăng ký, chúng tôi sẽ gửi link đặt
          lại mật khẩu cho bạn.
        </Text>
      </Animated.View>

      {/* Form */}
      <Animated.View
        entering={FadeInDown.delay(200).duration(600).springify()}
        style={styles.formContainer}
      >
        <Controller
          control={control}
          name="phoneOrEmail"
          render={({ field: { onChange, value } }) => (
            <Input
              label="Số điện thoại hoặc Email"
              value={value}
              onChangeText={onChange}
              error={errors.phoneOrEmail?.message}
              leftIcon="person-outline"
              keyboardType="email-address"
              autoCapitalize="none"
              autoFocus
              returnKeyType="done"
              containerStyle={styles.inputSpacing}
            />
          )}
        />

        <Button
          title="Gửi link đặt lại"
          onPress={handleSubmit(onSubmit)}
          loading={isLoading}
          size="lg"
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.neutral[0],
    paddingHorizontal: Spacing.xl,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-end',
    marginBottom: Spacing.base,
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
    marginBottom: Spacing['2xl'],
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
    marginBottom: Spacing.base,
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
  formContainer: {
    gap: Spacing.xl,
  },
  inputSpacing: {
    marginBottom: 0,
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
  highlight: {
    fontFamily: FontFamily.semiBold,
    color: DARK_BG,
  },
  successButton: {
    width: '100%',
    marginTop: Spacing['2xl'],
  },
});
