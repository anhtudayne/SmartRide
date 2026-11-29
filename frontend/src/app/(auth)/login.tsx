/**
 * SmartRide — Login Screen
 *
 * Hỗ trợ đăng nhập cho cả Hành khách (Passenger) và Tài xế đối tác (Driver)
 * với thanh chuyển đổi vai trò (Role Switcher) trực quan, đẹp mắt.
 */

import { useCallback, useState, useEffect } from 'react';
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
import { User, SteeringWheel, Lightning } from 'phosphor-react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { Colors, BRAND_COLOR, DARK_BG, TEXT_SECONDARY } from '@/constants/colors';
import { FontFamily, FontSize, LineHeight } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Button, Input, Divider } from '@/components/common';
import { loginSchema, type LoginFormData } from '@/schemas/auth.schema';
import { authService } from '@/services/authService';
import { useAuthStore } from '@/stores/useAuthStore';

WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { setAuth } = useAuthStore();
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [selectedRole, setSelectedRole] = useState<'PASSENGER' | 'DRIVER'>('PASSENGER');

  const [googleRequest, googleResponse, promptGoogleAsync] = Google.useIdTokenAuthRequest({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    selectAccount: true,
  });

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
    getValues,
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
    const currentInput = getValues('phoneOrEmail')?.trim();
    // Nếu đang điền sẵn SĐT mẫu của vai trò kia thì tự động đổi theo tab mới
    if (role === 'DRIVER' && currentInput === '0901234567') {
      setValue('phoneOrEmail', '0904444444', { shouldValidate: true });
    } else if (role === 'PASSENGER' && currentInput === '0904444444') {
      setValue('phoneOrEmail', '0901234567', { shouldValidate: true });
    }
  };

  // Quick fill sample credentials for convenient testing
  const handleQuickFill = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (selectedRole === 'DRIVER') {
      setValue('phoneOrEmail', '0904444444', { shouldValidate: true });
      setValue('password', 'password123', { shouldValidate: true });
    } else {
      setValue('phoneOrEmail', '0901234567', { shouldValidate: true });
      setValue('password', 'password123', { shouldValidate: true });
    }
  };

  // Submit handler
  const onSubmit = useCallback(
    async (data: LoginFormData) => {
      setIsLoading(true);
      try {
        const trimmedInput = data.phoneOrEmail.trim();
        const response = await authService.login(trimmedInput, data.password, selectedRole);
        const actualRole = response.user.account.role;

        await setAuth(response.user, response.tokens);

        Toast.show({
          type: 'success',
          text1: actualRole === 'DRIVER' ? 'Chào mừng Tài xế đối tác!' : 'Đăng nhập thành công!',
          text2: `Xin chào, ${response.user.fullname}`,
          visibilityTime: 2000,
        });

        if (actualRole === 'DRIVER') {
          router.replace('/(driver)');
        } else {
          router.replace('/(passenger)/(home)');
        }
      } catch (error) {
        triggerShake();
        Toast.show({
          type: 'error',
          text1: 'Đăng nhập thất bại',
          text2: error instanceof Error ? error.message : 'Có lỗi xảy ra',
        });
      } finally {
        setIsLoading(false);
      }
    },
    [selectedRole, setAuth, router]
  );

  const handleGoogleSuccess = useCallback(
    async (token: string) => {
      setIsGoogleLoading(true);
      try {
        const response = await authService.loginWithGoogle(token, selectedRole);
        const actualRole = response.user.account.role;

        await setAuth(response.user, response.tokens);

        Toast.show({
          type: 'success',
          text1: actualRole === 'DRIVER' ? 'Chào mừng Tài xế đối tác!' : 'Đăng nhập Google thành công!',
          text2: `Xin chào, ${response.user.fullname}`,
          visibilityTime: 2000,
        });

        if (actualRole === 'DRIVER') {
          router.replace('/(driver)');
        } else {
          router.replace('/(passenger)/(home)');
        }
      } catch (error) {
        triggerShake();
        Toast.show({
          type: 'error',
          text1: 'Đăng nhập Google thất bại',
          text2: error instanceof Error ? error.message : 'Có lỗi xảy ra khi xác thực Google',
        });
      } finally {
        setIsGoogleLoading(false);
      }
    },
    [selectedRole, setAuth, router]
  );

  useEffect(() => {
    if (googleResponse?.type === 'success') {
      const token =
        googleResponse.params?.id_token ||
        googleResponse.params?.access_token ||
        (googleResponse as any).authentication?.idToken ||
        (googleResponse as any).authentication?.accessToken;

      if (token) {
        handleGoogleSuccess(token);
      }
    } else if (googleResponse?.type === 'error') {
      Toast.show({
        type: 'error',
        text1: 'Xác thực Google không thành công',
        text2: googleResponse.error?.message || 'Vui lòng thử lại',
      });
    }
  }, [googleResponse, handleGoogleSuccess]);

  // Cấu hình Native Google Sign-In nếu native module RNGoogleSignin có trong binary
  useEffect(() => {
    if (!NativeModules.RNGoogleSignin) return;

    import('@react-native-google-signin/google-signin')
      .then(({ GoogleSignin }) => {
        GoogleSignin.configure({
          webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
          iosClientId:
            process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ||
            process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
          offlineAccess: true,
        });
      })
      .catch(() => {});
  }, []);

  const onGoogleLogin = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // 1. Nếu app đã được build với native module RNGoogleSignin
    if (NativeModules.RNGoogleSignin) {
      try {
        setIsGoogleLoading(true);
        const { GoogleSignin, statusCodes } = await import('@react-native-google-signin/google-signin');
        await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

        // Xóa trạng thái đăng nhập Google cũ để luôn hiện hộp thoại chọn tài khoản mỗi lần bấm
        try {
          await GoogleSignin.signOut();
        } catch {
          // ignore
        }

        const response = await GoogleSignin.signIn();
        const idToken = response.data?.idToken || (response as any).idToken;

        if (idToken) {
          await handleGoogleSuccess(idToken);
          return;
        }
      } catch (nativeErr: any) {
        if (
          nativeErr?.code === '12' ||
          nativeErr?.code === 'SIGN_IN_CANCELLED' ||
          nativeErr?.message?.includes?.('CANCELLED')
        ) {
          return;
        }
        if (
          nativeErr?.code === '10' ||
          nativeErr?.code === 'IN_PROGRESS' ||
          nativeErr?.message?.includes?.('IN_PROGRESS')
        ) {
          return;
        }
        Toast.show({
          type: 'error',
          text1: 'Đăng nhập Google thất bại',
          text2: nativeErr?.message || 'Có lỗi xảy ra khi xác thực Google',
        });
        return;
      } finally {
        setIsGoogleLoading(false);
      }
    }

    // 2. Nếu app trên điện thoại là bản build cũ chưa có RNGoogleSignin:
    Toast.show({
      type: 'info',
      text1: 'Cần cập nhật ứng dụng trên điện thoại',
      text2: 'Vui lòng chạy lệnh "npx expo run:android" trong terminal để cập nhật bản build mới.',
      visibilityTime: 4000,
    });
  };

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

        {/* ─── Quick Fill Demo Button (Chỉ hiện trong môi trường Development/Debug) ─── */}
        {__DEV__ && (
          <Animated.View
            entering={FadeInDown.delay(280).duration(500)}
            style={styles.quickFillContainer}
          >
            <Pressable onPress={handleQuickFill} style={styles.quickFillButton}>
              <Lightning size={14} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.quickFillText}>
                [DEV] Điền nhanh {selectedRole === 'DRIVER' ? 'Tài xế mẫu' : 'Khách mẫu'}
              </Text>
            </Pressable>
          </Animated.View>
        )}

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
                  onChangeText={onChange}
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
                  onChangeText={onChange}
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

          {/* Submit button */}
          <Button
            title={selectedRole === 'DRIVER' ? 'Đăng nhập Tài xế' : 'Đăng nhập'}
            onPress={handleSubmit(onSubmit)}
            loading={isLoading}
            size="lg"
          />
        </Animated.View>

        {/* ─── Divider ─── */}
        <View style={styles.dividerContainer}>
          <Divider text="hoặc tiếp tục với" />
        </View>

        {/* ─── Social login ─── */}
        <Animated.View
          entering={FadeInUp.delay(500).duration(600).springify()}
          style={styles.socialContainer}
        >
          <Button
            title="Tiếp tục với Google"
            variant="outline"
            size="lg"
            loading={isGoogleLoading}
            disabled={isLoading || isGoogleLoading}
            icon={<Ionicons name="logo-google" size={20} color="#EA4335" style={styles.googleIcon} />}
            onPress={onGoogleLogin}
          />
        </Animated.View>

        {/* ─── Register link ─── */}
        <Animated.View
          entering={FadeInUp.delay(600).duration(600).springify()}
          style={styles.registerContainer}
        >
          <Text style={styles.registerText}>
            {selectedRole === 'DRIVER'
              ? 'Chưa đăng ký đối tác? '
              : 'Chưa có tài khoản? '}
          </Text>
          <Pressable onPress={() => router.push('/(auth)/register')} hitSlop={8}>
            <Text style={styles.registerLink}>
              {selectedRole === 'DRIVER' ? 'Đăng ký Tài xế ngay' : 'Đăng ký ngay'}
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
    paddingHorizontal: Spacing.base, // 16px chuẩn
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
  // Role Switcher Tab (Segmented Control vuông vức)
  roleContainer: {
    marginBottom: Spacing.base,
  },
  roleTabWrapper: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: Radius.input, // 10px
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 3,
    gap: 4,
  },
  roleTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: Radius.chip, // 8px
    gap: 6,
  },
  roleTabActive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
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
  googleIcon: {
    marginRight: 8,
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
});
