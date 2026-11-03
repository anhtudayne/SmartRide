/**
 * SmartRide — Login Screen
 *
 * Hỗ trợ đăng nhập cho cả Hành khách (Passenger) và Tài xế đối tác (Driver)
 * với thanh chuyển đổi vai trò (Role Switcher) trực quan, đẹp mắt.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  NativeModules,
  Pressable,
  ScrollView,
} from 'react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Animated, {
  FadeInDown,
  FadeInUp,
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Toast from 'react-native-toast-message';
import { User, SteeringWheel, Lightning, WarningCircle, X } from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';

import { Colors, BRAND_COLOR, DARK_BG, TEXT_SECONDARY } from '@/constants/colors';
import { FontFamily, FontSize, LineHeight } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Button, Input, Divider } from '@/components/common';
import { loginSchema, type LoginFormData } from '@/schemas/auth.schema';
import { useLoginMutation, useGoogleLoginMutation, extractAuthErrorMessage } from '@/services/authService';
import { useAuthStore } from '@/stores/useAuthStore';
import { GOOGLE_SIGNIN_CONFIG } from '@/constants/config';


export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { setAuth } = useAuthStore();
  const [isLoading, setIsLoading] = useState(false);
  const [selectedRole, setSelectedRole] = useState<'PASSENGER' | 'DRIVER'>('PASSENGER');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Shake animation for error
  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const triggerShake = () => {
    shakeX.value = withSequence(
      withTiming(-10, { duration: 50 }),
      withTiming(10, { duration: 50 }),
      withTiming(-10, { duration: 50 }),
      withTiming(10, { duration: 50 }),
      withTiming(0, { duration: 50 })
    );
  };

  // Form setup
  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      phoneOrEmail: '',
      password: '',
    },
  });

  const handleRoleSelect = (role: 'PASSENGER' | 'DRIVER') => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedRole(role);
    setErrorMessage(null);
  };

  // Quick fill sample credentials for convenient testing
  const handleQuickFill = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setErrorMessage(null);
    if (selectedRole === 'DRIVER') {
      setValue('phoneOrEmail', '0904444444', { shouldValidate: true });
      setValue('password', 'Password123!', { shouldValidate: true });
    } else {
      setValue('phoneOrEmail', '0901111111', { shouldValidate: true });
      setValue('password', 'Password123!', { shouldValidate: true });
    }
  };

  const loginMutation = useLoginMutation();
  const googleLoginMutation = useGoogleLoginMutation();
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  // Kiểm tra xem native module Google Sign-In có sẵn không
  // (chỉ có trong Development Build / production build, KHÔNG có trong Expo Go)
  const isGoogleSignInAvailable = !!NativeModules.RNGoogleSignin;

  // Cấu hình Google Sign-In khi component mount (chỉ khi native module có sẵn)
  useEffect(() => {
    if (!isGoogleSignInAvailable) return;

    // Lazy import để tránh crash trong Expo Go
    import('@react-native-google-signin/google-signin').then(({ GoogleSignin }) => {
      GoogleSignin.configure({
        webClientId: GOOGLE_SIGNIN_CONFIG.WEB_CLIENT_ID,
        iosClientId: GOOGLE_SIGNIN_CONFIG.IOS_CLIENT_ID,
        offlineAccess: false,
      });
    }).catch(() => {
      // Module không tải được — im lặng
    });
  }, [isGoogleSignInAvailable]);

  // Google Sign-In handler
  const handleGoogleSignIn = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    // Expo Go fallback: hướng dẫn dùng Development Build
    if (!isGoogleSignInAvailable) {
      Toast.show({
        type: 'info',
        text1: '⚙️ Yêu cầu Development Build',
        text2: 'Google Sign-In cần native build. Chạy: npx expo run:android',
        visibilityTime: 4000,
      });
      return;
    }

    setIsGoogleLoading(true);
    setErrorMessage(null);

    try {
      const { GoogleSignin, statusCodes } = await import('@react-native-google-signin/google-signin');

      if (Platform.OS === 'android') {
        await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      }
      const userInfo = await GoogleSignin.signIn();
      console.log('[Google Sign-In] User info result:', JSON.stringify(userInfo));

      // Lấy idToken từ kết quả đăng nhập (hỗ trợ cả các phiên bản SDK khác nhau)
      const idToken = userInfo?.data?.idToken || (userInfo as any)?.idToken;
      if (!idToken) {
        throw new Error('Google Sign-In không trả về idToken. Vui lòng kiểm tra Web Client ID.');
      }

      // Gửi idToken lên backend để xác thực
      const response = await googleLoginMutation.mutateAsync({ idToken });

      Toast.show({
        type: 'success',
        text1: 'Đăng nhập Google thành công!',
        text2: `Xin chào, ${response.user.fullname}`,
        visibilityTime: 2000,
      });

      router.replace('/(passenger)/(home)');
    } catch (error: any) {
      console.error('[Google Sign-In Error]:', error);

      // Import statusCodes để check error codes
      let SIGN_IN_CANCELLED = '12';
      let IN_PROGRESS = '10';
      let PLAY_SERVICES_NOT_AVAILABLE = '15';
      try {
        const { statusCodes } = await import('@react-native-google-signin/google-signin');
        SIGN_IN_CANCELLED = statusCodes.SIGN_IN_CANCELLED;
        IN_PROGRESS = statusCodes.IN_PROGRESS;
        PLAY_SERVICES_NOT_AVAILABLE = statusCodes.PLAY_SERVICES_NOT_AVAILABLE;
      } catch { /* ignore */ }

      if (error.code === SIGN_IN_CANCELLED || error.code === '13') {
        // Người dùng huỷ → không show lỗi
        return;
      } else if (error.code === IN_PROGRESS) {
        Toast.show({
          type: 'info',
          text1: 'Đang xử lý',
          text2: 'Quá trình đăng nhập Google đang diễn ra...',
        });
      } else if (error.code === PLAY_SERVICES_NOT_AVAILABLE) {
        Toast.show({
          type: 'error',
          text1: 'Google Play Services không khả dụng',
          text2: 'Vui lòng cập nhật Google Play Services và thử lại.',
        });
      } else if (error.code === 'DEVELOPER_ERROR' || error.code === '10' || error.code === 10) {
        triggerShake();
        setErrorMessage('Lỗi cấu hình Google (DEVELOPER_ERROR: 10): Mã SHA-1 hoặc Web Client ID trong Google Cloud Console chưa khớp.');
      } else {
        const msg = extractAuthErrorMessage(error);
        triggerShake();
        setErrorMessage(msg);
      }
    } finally {
      setIsGoogleLoading(false);
    }
  }, [googleLoginMutation, router, isGoogleSignInAvailable]);

  // Submit handler
  const onSubmit = useCallback(
    async (data: LoginFormData) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const response = await loginMutation.mutateAsync({
          identifier: data.phoneOrEmail,
          password: data.password,
        });

        Toast.show({
          type: 'success',
          text1: response.user.role === 'DRIVER' ? 'Chào mừng Tài xế đối tác!' : 'Đăng nhập thành công!',
          text2: `Xin chào, ${response.user.fullname}`,
          visibilityTime: 2000,
        });

        if (response.user.role === 'DRIVER') {
          router.replace('/(driver)');
        } else {
          router.replace('/(passenger)/(home)');
        }
      } catch (error: any) {
        triggerShake();
        const msg = extractAuthErrorMessage(error);
        setErrorMessage(msg);
      } finally {
        setIsLoading(false);
      }
    },
    [loginMutation, router]
  );


  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + 30, paddingBottom: insets.bottom + 20 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ─── Logo & Tagline ─── */}
        <Animated.View
          entering={FadeInDown.delay(100).duration(600).springify()}
          style={styles.logoContainer}
        >
          <Image
            source={require('@/assets/images/main_logo.png')}
            style={styles.logo}
            resizeMode="contain"
          />
        </Animated.View>

        {/* ─── Welcome text ─── */}
        <Animated.View
          entering={FadeInDown.delay(200).duration(600).springify()}
          style={styles.welcomeContainer}
        >
          <Text style={styles.welcomeTitle}>
            {selectedRole === 'DRIVER' ? 'Đối tác Tài xế' : 'Chào mừng trở lại!'}
          </Text>
          <Text style={styles.welcomeSubtitle}>
            {selectedRole === 'DRIVER'
              ? 'Đăng nhập để nhận cuốc xe và quản lý hành trình'
              : 'Đăng nhập để tiếp tục hành trình tiện lợi'}
          </Text>
        </Animated.View>

        {/* ─── Role Switcher Tab (Hành khách vs Tài xế) ─── */}
        <Animated.View
          entering={FadeInDown.delay(250).duration(600).springify()}
          style={styles.roleContainer}
        >
          <View style={styles.roleTabWrapper}>
            <Pressable
              onPress={() => handleRoleSelect('PASSENGER')}
              style={[
                styles.roleTab,
                selectedRole === 'PASSENGER' && styles.roleTabActive,
              ]}
            >
              <User
                size={18}
                color={selectedRole === 'PASSENGER' ? BRAND_COLOR : Colors.neutral[500]}
                weight={selectedRole === 'PASSENGER' ? 'fill' : 'bold'}
              />
              <Text
                style={[
                  styles.roleTabText,
                  selectedRole === 'PASSENGER' && styles.roleTabTextActive,
                ]}
              >
                Hành khách
              </Text>
            </Pressable>

            <Pressable
              onPress={() => handleRoleSelect('DRIVER')}
              style={[
                styles.roleTab,
                selectedRole === 'DRIVER' && styles.roleTabActive,
              ]}
            >
              <SteeringWheel
                size={18}
                color={selectedRole === 'DRIVER' ? BRAND_COLOR : Colors.neutral[500]}
                weight={selectedRole === 'DRIVER' ? 'fill' : 'bold'}
              />
              <Text
                style={[
                  styles.roleTabText,
                  selectedRole === 'DRIVER' && styles.roleTabTextActive,
                ]}
              >
                Tài xế đối tác
              </Text>
            </Pressable>
          </View>
        </Animated.View>

        {/* ─── Quick Fill Demo Button ─── */}
        <Animated.View
          entering={FadeInDown.delay(280).duration(500)}
          style={styles.quickFillContainer}
        >
          <Pressable onPress={handleQuickFill} style={styles.quickFillButton}>
            <Lightning size={14} color={BRAND_COLOR} weight="fill" />
            <Text style={styles.quickFillText}>
              Điền nhanh tài khoản {selectedRole === 'DRIVER' ? 'Tài xế mẫu' : 'Khách mẫu'}
            </Text>
          </Pressable>
        </Animated.View>

        {/* ─── Form ─── */}
        <Animated.View
          entering={FadeInDown.delay(300).duration(600).springify()}
          style={styles.formContainer}
        >
          <Animated.View style={shakeStyle}>
            <Controller
              control={control}
              name="phoneOrEmail"
              render={({ field: { onChange, value } }) => (
                <Input
                  label="Số điện thoại hoặc Email"
                  value={value}
                  onChangeText={(text) => {
                    onChange(text);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  error={errors.phoneOrEmail?.message}
                  leftIcon="call-outline"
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
                  onChangeText={(text) => {
                    onChange(text);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  error={errors.password?.message}
                  secureTextEntry
                  leftIcon="lock-closed-outline"
                  returnKeyType="done"
                  containerStyle={styles.inputSpacing}
                />
              )}
            />
          </Animated.View>

          {/* Forgot password */}
          <View style={styles.forgotRow}>
            <View />
            <Pressable
              onPress={() => router.push('/(auth)/forgot-password')}
              hitSlop={8}
            >
              <Text style={styles.forgotText}>Quên mật khẩu?</Text>
            </Pressable>
          </View>

          {/* Error Alert Banner */}
          {errorMessage ? (
            <Animated.View entering={FadeInDown.duration(250)} style={styles.errorAlert}>
              <WarningCircle size={20} color="#DC2626" weight="fill" />
              <View style={styles.errorAlertContent}>
                <Text style={styles.errorAlertTitle}>Đăng nhập thất bại</Text>
                <Text style={styles.errorAlertText}>{errorMessage}</Text>
              </View>
              <Pressable onPress={() => setErrorMessage(null)} hitSlop={10}>
                <X size={16} color="#DC2626" weight="bold" />
              </Pressable>
            </Animated.View>
          ) : null}

          {/* Submit button */}
          <Button
            title={selectedRole === 'DRIVER' ? 'Đăng nhập Tài xế' : 'Đăng nhập'}
            onPress={handleSubmit(onSubmit)}
            loading={isLoading}
            size="lg"
          />
        </Animated.View>

        {/* ─── Social login (Chỉ dành cho Hành khách) ─── */}
        {selectedRole === 'PASSENGER' ? (
          <>
            <View style={styles.dividerContainer}>
              <Divider text="hoặc tiếp tục với" />
            </View>

            <Animated.View
              entering={FadeInUp.delay(500).duration(600).springify()}
              style={styles.socialContainer}
            >
              <Button
                title="Tiếp tục với Google"
                variant="outline"
                size="lg"
                loading={isGoogleLoading}
                onPress={handleGoogleSignIn}
              />
            </Animated.View>
          </>
        ) : (
          <View style={styles.driverNoteContainer}>
            <Text style={styles.driverNoteText}>
              ℹ️ Tài khoản Tài xế do Quản trị viên cấp sau khi hồ sơ ứng tuyển được phê duyệt.
            </Text>
          </View>
        )}

        {/* ─── Register link ─── */}
        <Animated.View
          entering={FadeInUp.delay(600).duration(600).springify()}
          style={styles.registerContainer}
        >
          <Text style={styles.registerText}>
            {selectedRole === 'DRIVER'
              ? 'Chưa nộp hồ sơ đối tác? '
              : 'Chưa có tài khoản? '}
          </Text>
          <Pressable onPress={() => router.push('/(auth)/register')} hitSlop={8}>
            <Text style={styles.registerLink}>
              {selectedRole === 'DRIVER' ? 'Nộp hồ sơ Tài xế ngay' : 'Đăng ký ngay'}
            </Text>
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
    paddingHorizontal: Spacing.xl,
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  logo: {
    width: SCREEN_WIDTH * 0.55,
    height: SCREEN_WIDTH * 0.26,
  },
  welcomeContainer: {
    marginBottom: Spacing.base,
  },
  welcomeTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h1,
    lineHeight: LineHeight.h1,
    color: DARK_BG,
  },
  welcomeSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: TEXT_SECONDARY,
    marginTop: Spacing.xs,
  },
  // Role Switcher Tab
  roleContainer: {
    marginBottom: Spacing.md,
  },
  roleTabWrapper: {
    flexDirection: 'row',
    backgroundColor: Colors.neutral[100],
    borderRadius: Radius.lg,
    padding: 4,
    gap: 4,
  },
  roleTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: Radius.md,
    gap: 8,
  },
  roleTabActive: {
    backgroundColor: Colors.neutral[0],
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  roleTabText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[600],
  },
  roleTabTextActive: {
    fontFamily: FontFamily.semiBold,
    color: BRAND_COLOR,
  },
  // Quick fill button
  quickFillContainer: {
    alignItems: 'center',
    marginBottom: Spacing.base,
  },
  quickFillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.primary[200],
  },
  quickFillText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.primary[800],
  },
  formContainer: {
    gap: 0,
  },
  inputSpacing: {
    marginBottom: Spacing.base,
  },
  forgotRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  forgotText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: BRAND_COLOR,
  },
  dividerContainer: {
    marginVertical: Spacing.lg,
  },
  socialContainer: {
    gap: Spacing.md,
  },
  registerContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.xl,
    paddingBottom: Spacing.lg,
  },
  registerText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: TEXT_SECONDARY,
  },
  registerLink: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: BRAND_COLOR,
  },
  driverNoteContainer: {
    backgroundColor: Colors.neutral[50],
    padding: Spacing.md,
    borderRadius: Radius.md,
    marginVertical: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  driverNoteText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
    textAlign: 'center',
    lineHeight: 18,
  },
  errorAlert: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.base,
    gap: Spacing.sm,
  },
  errorAlertContent: {
    flex: 1,
  },
  errorAlertTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: '#991B1B',
    marginBottom: 2,
  },
  errorAlertText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: '#B91C1C',
    lineHeight: 18,
  },
});

