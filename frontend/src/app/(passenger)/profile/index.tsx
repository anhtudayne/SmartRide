import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  Image,
  Modal,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import Toast from 'react-native-toast-message';
import {
  UserCircle,
  SignOut,
  Phone,
  EnvelopeSimple,
  ShieldCheck,
  SteeringWheel,
  CaretRight,
  Sparkle,
  Camera,
  PencilSimple,
  LockKey,
  Trash,
  ArrowClockwise,
  CheckCircle,
  XCircle,
  CalendarBlank,
  X,
  Car,
  Eye,
  EyeSlash,
} from 'phosphor-react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { useAuthStore } from '@/stores/useAuthStore';
import { userService, UserProfileResponse } from '@/services/userService';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout, updateUser } = useAuthStore();

  const [profileData, setProfileData] = useState<UserProfileResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  // Edit Modal State
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [editFullname, setEditFullname] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // OTP Modal State (UC 2.4.8 Luồng A1)
  const [isOtpModalVisible, setIsOtpModalVisible] = useState(false);
  const [pendingNewEmail, setPendingNewEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [otpCountdown, setOtpCountdown] = useState(60);

  // Change Password Modal State (UC 2.4.6)
  const [isChangePasswordModalVisible, setIsChangePasswordModalVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Delete Account Modal State
  const [isDeleteModalVisible, setIsDeleteModalVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  // Load Profile from API (UC 2.4.7)
  const loadProfile = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setLoadError(null);

    try {
      const data = await userService.getProfile();
      if (data) {
        setProfileData(data);
        // Đồng bộ store an toàn qua getState() để tránh re-trigger loop
        const currentUser = useAuthStore.getState().user;
        useAuthStore.getState().updateUser({
          ...(data.fullname ? { fullname: data.fullname } : {}),
          ...(data.avatarUrl ? { avatarUrl: data.avatarUrl } : {}),
          account: {
            ...currentUser?.account,
            ...(data.account || {}),
          } as any,
        });
      }
    } catch (err: any) {
      console.error('Fetch profile error:', err);
      setLoadError('Không thể tải thông tin hồ sơ. Vui lòng kiểm tra kết nối mạng và thử lại.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  // Countdown cho OTP
  useEffect(() => {
    let timer: any;
    if (isOtpModalVisible && otpCountdown > 0) {
      timer = setInterval(() => {
        setOtpCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [isOtpModalVisible, otpCountdown]);

  // Upload Avatar lên Cloudinary (UC 2.4.8)
  const handlePickAndUploadAvatar = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      // Xin quyền truy cập thư viện
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Quyền truy cập', 'Vui lòng cấp quyền truy cập thư viện ảnh để đổi ảnh đại diện.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];

      // Kiểm tra dung lượng (nếu có fileSize)
      if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024) {
        Alert.alert('Lỗi kích thước ảnh', 'Kích thước ảnh không được vượt quá 5MB.');
        return;
      }

      setIsUploadingAvatar(true);
      const uploadRes = await userService.uploadAvatar(asset.uri);

      // Cập nhật state & store
      if (profileData) {
        setProfileData({ ...profileData, avatarUrl: uploadRes.avatarUrl });
      }
      updateUser({ avatarUrl: uploadRes.avatarUrl });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({
        type: 'success',
        text1: 'Thành công',
        text2: 'Ảnh đại diện đã được cập nhật!',
      });
    } catch (error: any) {
      console.error('Upload avatar error:', error);
      Alert.alert('Lỗi tải ảnh', error.response?.data?.message || 'Không thể tải ảnh đại diện lên máy chủ.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  // Mở modal Chỉnh sửa hồ sơ
  const handleOpenEditModal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditFullname(profileData?.fullname || user?.fullname || '');
    setEditPhone(profileData?.account?.phone || user?.account?.phone || '');
    setEditEmail(profileData?.account?.email || user?.account?.email || '');
    setIsEditModalVisible(true);
  };

  // Lưu chỉnh sửa hồ sơ (UC 2.4.8)
  const handleSaveProfile = async () => {
    const trimmedName = editFullname.trim();
    const trimmedPhone = editPhone.trim();
    const trimmedEmail = editEmail.trim();

    if (!trimmedName) {
      Alert.alert('Lỗi nhập liệu', 'Vui lòng nhập họ và tên.');
      return;
    }

    if (!trimmedPhone || !/^(0|\+84)[3|5|7|8|9][0-9]{8}$/.test(trimmedPhone)) {
      Alert.alert('Lỗi nhập liệu', 'Số điện thoại không hợp lệ (10 số, bắt đầu bằng 03, 05, 07, 08, 09).');
      return;
    }

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      Alert.alert('Lỗi nhập liệu', 'Định dạng email không hợp lệ.');
      return;
    }

    try {
      setIsSavingProfile(true);
      const res = await userService.updateProfile({
        fullname: trimmedName,
        phone: trimmedPhone,
        email: trimmedEmail,
      });

      // Nếu có thay đổi Email -> Chuyển sang Luồng A1: Xác thực OTP email mới
      if (res.emailChangePending) {
        setIsEditModalVisible(false);
        setPendingNewEmail(trimmedEmail);
        setOtpCode('');
        setOtpCountdown(60);
        setIsOtpModalVisible(true);
        Toast.show({
          type: 'info',
          text1: 'Xác thực email mới',
          text2: `Mã OTP đã được gửi đến ${trimmedEmail}`,
        });
      } else {
        // Cập nhật thành công không đổi email
        setIsEditModalVisible(false);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Toast.show({
          type: 'success',
          text1: 'Thành công',
          text2: 'Thông tin hồ sơ đã được cập nhật!',
        });
        loadProfile();
      }
    } catch (err: any) {
      console.error('Save profile error:', err);
      const msg = err.response?.data?.message || 'Không thể cập nhật hồ sơ. Vui lòng thử lại!';
      Alert.alert('Lỗi cập nhật', msg);
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Xác thực OTP đổi Email (UC 2.4.8 Luồng A1)
  const handleVerifyOtp = async () => {
    if (!otpCode || otpCode.trim().length !== 6) {
      Alert.alert('Lỗi OTP', 'Vui lòng nhập đúng mã OTP gồm 6 chữ số.');
      return;
    }

    try {
      setIsVerifyingOtp(true);
      await userService.verifyChangeEmailOtp(pendingNewEmail, otpCode.trim());
      setIsOtpModalVisible(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({
        type: 'success',
        text1: 'Đổi email thành công',
        text2: `Email của bạn đã được chuyển sang ${pendingNewEmail}`,
      });
      loadProfile();
    } catch (err: any) {
      console.error('Verify OTP error:', err);
      const msg = err.response?.data?.message || 'Mã OTP không hợp lệ hoặc đã hết hạn.';
      Alert.alert('Xác thực thất bại', msg);
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  // Gửi lại mã OTP
  const handleResendOtp = async () => {
    if (otpCountdown > 0) return;
    try {
      await userService.updateProfile({ email: pendingNewEmail });
      setOtpCountdown(60);
      Toast.show({
        type: 'info',
        text1: 'Đã gửi lại OTP',
        text2: `Kiểm tra hộp thư đến của ${pendingNewEmail}`,
      });
    } catch (err: any) {
      Alert.alert('Lỗi gửi OTP', err.response?.data?.message || 'Không thể gửi lại mã OTP.');
    }
  };

  // Nút Xác minh SĐT
  const handleVerifyPhone = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Xác minh số điện thoại',
      `Số điện thoại ${displayPhone} của bạn hiện đã được liên kết với hệ thống tài khoản SmartRide.`,
      [{ text: 'Đóng', style: 'default' }],
    );
  };

  // Nút Đổi mật khẩu (UC 2.4.6)
  const handleChangePassword = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setIsChangePasswordModalVisible(true);
  };

  // Xác nhận đổi mật khẩu (UC 2.4.6)
  const handleSubmitChangePassword = async () => {
    if (!currentPassword) {
      Alert.alert('Lỗi nhập liệu', 'Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (!newPassword) {
      Alert.alert('Lỗi nhập liệu', 'Vui lòng nhập mật khẩu mới.');
      return;
    }
    // Độ mạnh mật khẩu: tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
    if (!passwordRegex.test(newPassword)) {
      Alert.alert(
        'Mật khẩu mới không hợp lệ',
        'Mật khẩu mới phải có tối thiểu 8 ký tự, bao gồm ít nhất một chữ hoa, một chữ thường và một chữ số.',
      );
      return;
    }
    if (newPassword === currentPassword) {
      Alert.alert('Lỗi nhập liệu', 'Mật khẩu mới không được trùng với mật khẩu hiện tại.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Lỗi nhập liệu', 'Xác nhận mật khẩu mới không khớp.');
      return;
    }

    try {
      setIsChangingPassword(true);
      await userService.changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });

      setIsChangePasswordModalVisible(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({
        type: 'success',
        text1: 'Đổi mật khẩu thành công',
        text2: 'Mật khẩu của bạn đã được cập nhật!',
      });
    } catch (err: any) {
      console.error('Change password error:', err);
      const status = err?.response?.status;
      const message =
        err?.response?.data?.message ||
        'Không thể đổi mật khẩu. Vui lòng thử lại!';

      // Luồng A1.c: Nếu nhập sai quá 5 lần (401), yêu cầu đăng nhập lại
      if (status === 401) {
        setIsChangePasswordModalVisible(false);
        Alert.alert(
          'Tài khoản bị khoá tạm thời',
          'Bạn đã nhập sai mật khẩu hiện tại quá 5 lần. Vui lòng đăng nhập lại.',
          [
            {
              text: 'Đăng nhập lại',
              onPress: async () => {
                await logout();
                router.replace('/(auth)/login');
              },
            },
          ],
        );
        return;
      }

      Alert.alert('Đổi mật khẩu thất bại', message);
    } finally {
      setIsChangingPassword(false);
    }
  };

  // Nút Xóa tài khoản (mở modal yêu cầu mật khẩu)
  const handleDeleteAccount = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setDeletePassword('');
    setShowDeletePassword(false);
    setIsDeleteModalVisible(true);
  };

  // Xác nhận xoá tài khoản sau khi nhập mật khẩu
  const handleSubmitDeleteAccount = async () => {
    if (!deletePassword) {
      Alert.alert('Lỗi nhập liệu', 'Vui lòng nhập mật khẩu để xác nhận xoá tài khoản.');
      return;
    }

    Alert.alert(
      'Cảnh báo lần cuối',
      'Bạn có chắc chắn 100% muốn xoá tài khoản? Mọi dữ liệu tài khoản sẽ bị vô hiệu hoá vĩnh viễn và bạn sẽ được đăng xuất ngay lập tức.',
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Xoá vĩnh viễn',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsDeletingAccount(true);
              await userService.deleteAccount({ password: deletePassword });
              setIsDeleteModalVisible(false);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Toast.show({
                type: 'success',
                text1: 'Đã xoá tài khoản',
                text2: 'Tài khoản của bạn đã được vô hiệu hoá thành công.',
              });
              await logout();
              router.replace('/(auth)/login');
            } catch (err: any) {
              console.error('Delete account error:', err);
              const msg =
                err?.response?.data?.message ||
                'Không thể xoá tài khoản. Vui lòng kiểm tra lại mật khẩu!';
              Alert.alert('Xoá tài khoản thất bại', msg);
            } finally {
              setIsDeletingAccount(false);
            }
          },
        },
      ],
    );
  };

  const handleLogout = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Đăng xuất',
      'Bạn có chắc chắn muốn đăng xuất tài khoản?',
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Đăng xuất',
          style: 'destructive',
          onPress: async () => {
            try {
              await logout();
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Toast.show({
                type: 'success',
                text1: 'Đã đăng xuất',
                text2: 'Hẹn gặp lại bạn trong chuyến đi tiếp theo!',
              });
              router.replace('/(auth)/login');
            } catch (err) {
              console.error('Logout error:', err);
              router.replace('/(auth)/login');
            }
          },
        },
      ],
    );
  };

  const handleSwitchToDriver = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Chuyển sang Tài xế',
      'Hệ thống sẽ đăng xuất tài khoản hiện tại để bạn đăng nhập vào tài khoản Tài xế đối tác.',
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Tiếp tục',
          onPress: async () => {
            await logout();
            router.replace('/(auth)/login');
          },
        },
      ],
    );
  };

  // Data mapping
  const displayName = profileData?.fullname || user?.fullname || 'Hành khách SmartRide';
  const displayPhone = profileData?.account?.phone || user?.account?.phone || 'Chưa cập nhật SĐT';
  const displayEmail = profileData?.account?.email || user?.account?.email || 'Chưa cập nhật Email';
  const displayAvatar = profileData?.avatarUrl || user?.avatarUrl;
  const initial = displayName.charAt(0).toUpperCase();

  const isEmailVerified = profileData?.account?.isEmailVerified ?? true;
  const isPhoneVerified = profileData?.account?.isPhoneVerified ?? true;
  const roleText =
    (profileData?.account?.role || user?.account?.role) === 'DRIVER'
      ? 'Tài xế đối tác'
      : (profileData?.account?.role || user?.account?.role) === 'ADMIN'
      ? 'Quản trị viên'
      : 'Hành khách SmartRide';

  const joinDate = profileData?.account?.createdAt
    ? new Date(profileData.account.createdAt).toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : 'Chưa xác định';

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Hồ sơ cá nhân</Text>
        <TouchableOpacity
          style={styles.refreshIconBtn}
          onPress={() => loadProfile(true)}
          disabled={isRefreshing}
        >
          {isRefreshing ? (
            <ActivityIndicator size="small" color="#008055" />
          ) : (
            <ArrowClockwise size={20} color={Colors.neutral[700]} weight="bold" />
          )}
        </TouchableOpacity>
      </View>

      {/* Luồng A1: Lỗi tải dữ liệu */}
      {loadError && !profileData ? (
        <View style={styles.errorContainer}>
          <XCircle size={48} color="#DC2626" weight="fill" />
          <Text style={styles.errorText}>Không thể tải thông tin, vui lòng thử lại</Text>
          <Text style={styles.errorSubText}>{loadError}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => loadProfile()}>
            <ArrowClockwise size={18} color="#FFFFFF" weight="bold" />
            <Text style={styles.retryButtonText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 100 }]}
          showsVerticalScrollIndicator={false}
        >
          {/* User Card */}
          <View style={styles.userCard}>
            <LinearGradient colors={['#E6F9F2', '#F0FBF7']} style={styles.userCardGradient}>
              <View style={styles.avatarRow}>
                {/* Avatar with Camera Overlay */}
                <View style={styles.avatarContainer}>
                  {displayAvatar ? (
                    <Image source={{ uri: displayAvatar }} style={styles.avatar} />
                  ) : (
                    <View style={styles.avatarFallback}>
                      <Text style={styles.avatarText}>{initial}</Text>
                    </View>
                  )}
                  <TouchableOpacity
                    style={styles.cameraBadge}
                    onPress={handlePickAndUploadAvatar}
                    disabled={isUploadingAvatar}
                    activeOpacity={0.8}
                  >
                    {isUploadingAvatar ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Camera size={14} color="#FFFFFF" weight="bold" />
                    )}
                  </TouchableOpacity>
                </View>

                {/* User Info */}
                <View style={styles.userInfo}>
                  <Text style={styles.userName} numberOfLines={1}>
                    {displayName}
                  </Text>
                  <View style={styles.roleBadge}>
                    <Sparkle size={12} color="#008055" weight="fill" />
                    <Text style={styles.roleText}>{roleText}</Text>
                  </View>
                  <Text style={styles.joinDateText}>Tham gia từ {joinDate}</Text>
                </View>
              </View>
            </LinearGradient>
          </View>

          {/* UC 2.4.7: Thông tin tài khoản với dấu hiệu xác minh */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Thông tin tài khoản</Text>
            <View style={styles.menuCard}>
              {/* Họ tên */}
              <View style={styles.infoRow}>
                <View style={[styles.iconBox, { backgroundColor: '#E0E7FF' }]}>
                  <UserCircle size={18} color="#4338CA" weight="bold" />
                </View>
                <View style={styles.infoContent}>
                  <Text style={styles.infoLabel}>Họ và tên</Text>
                  <Text style={styles.infoValue}>{displayName}</Text>
                </View>
              </View>

              <View style={styles.divider} />

              {/* Số điện thoại có dấu kiểm xác minh */}
              <View style={styles.infoRow}>
                <View style={[styles.iconBox, { backgroundColor: '#E6F9F2' }]}>
                  <Phone size={18} color="#008055" weight="bold" />
                </View>
                <View style={styles.infoContent}>
                  <Text style={styles.infoLabel}>Số điện thoại</Text>
                  <View style={styles.valueWithBadge}>
                    <Text style={styles.infoValue}>{displayPhone}</Text>
                    {isPhoneVerified ? (
                      <View style={styles.verifiedBadge}>
                        <CheckCircle size={14} color="#059669" weight="fill" />
                        <Text style={styles.verifiedBadgeText}>Đã xác minh</Text>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={styles.unverifiedBadge}
                        onPress={handleVerifyPhone}
                      >
                        <Text style={styles.unverifiedBadgeText}>Chưa xác minh</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </View>

              <View style={styles.divider} />

              {/* Email có dấu kiểm xác minh ✓ */}
              <View style={styles.infoRow}>
                <View style={[styles.iconBox, { backgroundColor: '#EFF6FF' }]}>
                  <EnvelopeSimple size={18} color="#2563EB" weight="bold" />
                </View>
                <View style={styles.infoContent}>
                  <Text style={styles.infoLabel}>Email</Text>
                  <View style={styles.valueWithBadge}>
                    <Text style={styles.infoValue}>{displayEmail}</Text>
                    {isEmailVerified ? (
                      <View style={styles.verifiedBadge}>
                        <CheckCircle size={14} color="#059669" weight="fill" />
                        <Text style={styles.verifiedBadgeText}>✓ Đã xác minh</Text>
                      </View>
                    ) : (
                      <View style={styles.unverifiedBadge}>
                        <Text style={styles.unverifiedBadgeText}>Chưa xác minh</Text>
                      </View>
                    )}
                  </View>
                </View>
              </View>

              <View style={styles.divider} />

              {/* Ngày tham gia */}
              <View style={styles.infoRow}>
                <View style={[styles.iconBox, { backgroundColor: '#F3E8FF' }]}>
                  <CalendarBlank size={18} color="#7E22CE" weight="bold" />
                </View>
                <View style={styles.infoContent}>
                  <Text style={styles.infoLabel}>Ngày tham gia</Text>
                  <Text style={styles.infoValue}>{joinDate}</Text>
                </View>
              </View>

              <View style={styles.divider} />

              {/* Trạng thái tài khoản */}
              <View style={styles.infoRow}>
                <View style={[styles.iconBox, { backgroundColor: '#FEF3C7' }]}>
                  <ShieldCheck size={18} color="#D97706" weight="bold" />
                </View>
                <View style={styles.infoContent}>
                  <Text style={styles.infoLabel}>Trạng thái tài khoản</Text>
                  <Text style={[styles.infoValue, { color: '#059669' }]}>
                    {profileData?.account?.status === 'ACTIVE' || user?.account?.status === 'ACTIVE'
                      ? 'Đang hoạt động (Active)'
                      : 'Chờ kích hoạt'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* UC 2.4.7 Bước 4: Nếu là Tài xế hiển thị thêm thông tin */}
          {(profileData?.driver || (user?.account?.role === 'DRIVER' && profileData?.driver)) && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Thông tin Tài xế đối tác</Text>
              <View style={styles.menuCard}>
                <View style={styles.infoRow}>
                  <View style={[styles.iconBox, { backgroundColor: '#ECFDF5' }]}>
                    <Car size={18} color="#059669" weight="bold" />
                  </View>
                  <View style={styles.infoContent}>
                    <Text style={styles.infoLabel}>Số chuyến đã hoàn thành</Text>
                    <Text style={styles.infoValue}>
                      {profileData.driver.totalTrips ?? 0} chuyến
                    </Text>
                  </View>
                </View>

                <View style={styles.divider} />

                <View style={styles.infoRow}>
                  <View style={[styles.iconBox, { backgroundColor: '#FFFBEB' }]}>
                    <Sparkle size={18} color="#D97706" weight="bold" />
                  </View>
                  <View style={styles.infoContent}>
                    <Text style={styles.infoLabel}>Chiến lược nhận chuyến</Text>
                    <Text style={styles.infoValue}>
                      {profileData.driver.acceptanceStrategy || 'Tự động nhận chuyến'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          )}

          {/* UC 2.4.7 Bước 5: Các nút hành động chính */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Cài đặt & Thao tác</Text>
            <View style={styles.menuCard}>
              {/* Nút Chỉnh sửa hồ sơ */}
              <TouchableOpacity
                style={styles.actionRow}
                onPress={handleOpenEditModal}
                activeOpacity={0.7}
              >
                <View style={styles.actionLeft}>
                  <View style={[styles.iconBox, { backgroundColor: '#E0F2FE' }]}>
                    <PencilSimple size={18} color="#0284C7" weight="bold" />
                  </View>
                  <Text style={styles.actionText}>Chỉnh sửa hồ sơ</Text>
                </View>
                <CaretRight size={18} color={Colors.neutral[400]} />
              </TouchableOpacity>

              <View style={styles.divider} />

              {/* Nút Đổi mật khẩu */}
              <TouchableOpacity
                style={styles.actionRow}
                onPress={handleChangePassword}
                activeOpacity={0.7}
              >
                <View style={styles.actionLeft}>
                  <View style={[styles.iconBox, { backgroundColor: '#FEF3C7' }]}>
                    <LockKey size={18} color="#D97706" weight="bold" />
                  </View>
                  <Text style={styles.actionText}>Đổi mật khẩu</Text>
                </View>
                <CaretRight size={18} color={Colors.neutral[400]} />
              </TouchableOpacity>

              {/* Nút Xác minh SĐT nếu chưa xác minh */}
              {!isPhoneVerified && (
                <>
                  <View style={styles.divider} />
                  <TouchableOpacity
                    style={styles.actionRow}
                    onPress={handleVerifyPhone}
                    activeOpacity={0.7}
                  >
                    <View style={styles.actionLeft}>
                      <View style={[styles.iconBox, { backgroundColor: '#DCFCE7' }]}>
                        <Phone size={18} color="#16A34A" weight="bold" />
                      </View>
                      <Text style={styles.actionText}>Xác minh số điện thoại</Text>
                    </View>
                    <CaretRight size={18} color={Colors.neutral[400]} />
                  </TouchableOpacity>
                </>
              )}

              <View style={styles.divider} />

              {/* Nút Xóa tài khoản */}
              <TouchableOpacity
                style={styles.actionRow}
                onPress={handleDeleteAccount}
                activeOpacity={0.7}
              >
                <View style={styles.actionLeft}>
                  <View style={[styles.iconBox, { backgroundColor: '#FEE2E2' }]}>
                    <Trash size={18} color="#DC2626" weight="bold" />
                  </View>
                  <Text style={[styles.actionText, { color: '#DC2626' }]}>Xoá tài khoản</Text>
                </View>
                <CaretRight size={18} color={Colors.neutral[400]} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Nút Chuyển sang Tài xế */}
          <View style={styles.section}>
            <TouchableOpacity
              style={styles.switchDriverBtn}
              onPress={handleSwitchToDriver}
              activeOpacity={0.85}
            >
              <View style={styles.switchDriverLeft}>
                <View style={styles.switchDriverIconBox}>
                  <SteeringWheel size={22} color="#FFFFFF" weight="bold" />
                </View>
                <View>
                  <Text style={styles.switchDriverTitle}>Chuyển sang Tài xế</Text>
                  <Text style={styles.switchDriverSub}>Đăng nhập tài khoản đối tác lái xe</Text>
                </View>
              </View>
              <CaretRight size={18} color="#008055" weight="bold" />
            </TouchableOpacity>
          </View>

          {/* Nút Đăng xuất */}
          <View style={styles.section}>
            <TouchableOpacity
              style={styles.logoutBtn}
              onPress={handleLogout}
              activeOpacity={0.85}
            >
              <SignOut size={20} color="#DC2626" weight="bold" />
              <Text style={styles.logoutBtnText}>Đăng xuất tài khoản</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}

      {/* MODAL CHỈNH SỬA HỒ SƠ (UC 2.4.8) */}
      <Modal
        visible={isEditModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsEditModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chỉnh sửa hồ sơ</Text>
              <TouchableOpacity
                onPress={() => setIsEditModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={20} color={Colors.neutral[600]} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
              {/* Họ tên */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Họ và tên</Text>
                <TextInput
                  style={styles.inputField}
                  value={editFullname}
                  onChangeText={setEditFullname}
                  placeholder="Nhập họ và tên"
                  placeholderTextColor={Colors.neutral[400]}
                />
              </View>

              {/* SĐT */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Số điện thoại</Text>
                <TextInput
                  style={styles.inputField}
                  value={editPhone}
                  onChangeText={setEditPhone}
                  keyboardType="phone-pad"
                  placeholder="0912345678"
                  placeholderTextColor={Colors.neutral[400]}
                />
              </View>

              {/* Email */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Địa chỉ Email</Text>
                <TextInput
                  style={styles.inputField}
                  value={editEmail}
                  onChangeText={setEditEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  placeholder="name@example.com"
                  placeholderTextColor={Colors.neutral[400]}
                />
                <Text style={styles.inputHelp}>
                  * Nếu đổi email, hệ thống sẽ gửi mã OTP xác nhận tới email mới.
                </Text>
              </View>
            </View>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsEditModalVisible(false)}
                disabled={isSavingProfile}
              >
                <Text style={styles.cancelBtnText}>Huỷ</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSaveProfile}
                disabled={isSavingProfile}
              >
                {isSavingProfile ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Lưu thay đổi</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL XÁC MINH OTP ĐỔI EMAIL (UC 2.4.8 Luồng A1) */}
      <Modal
        visible={isOtpModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setIsOtpModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Xác thực email mới</Text>
              <TouchableOpacity
                onPress={() => setIsOtpModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={20} color={Colors.neutral[600]} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
              <Text style={styles.otpDescription}>
                Mã xác thực gồm 6 chữ số đã được gửi tới email:
              </Text>
              <Text style={styles.otpEmailHighlight}>{pendingNewEmail}</Text>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Mã xác thực OTP</Text>
                <TextInput
                  style={[styles.inputField, styles.otpInput]}
                  value={otpCode}
                  onChangeText={setOtpCode}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="000000"
                  placeholderTextColor={Colors.neutral[400]}
                  textAlign="center"
                />
              </View>

              <TouchableOpacity
                style={[styles.resendBtn, otpCountdown > 0 && { opacity: 0.6 }]}
                onPress={handleResendOtp}
                disabled={otpCountdown > 0}
              >
                <Text style={styles.resendBtnText}>
                  {otpCountdown > 0
                    ? `Gửi lại mã sau ${otpCountdown}s`
                    : 'Gửi lại mã xác thực'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsOtpModalVisible(false)}
                disabled={isVerifyingOtp}
              >
                <Text style={styles.cancelBtnText}>Đóng</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleVerifyOtp}
                disabled={isVerifyingOtp}
              >
                {isVerifyingOtp ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Xác nhận</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL ĐỔI MẬT KHẨU (UC 2.4.6) */}
      <Modal
        visible={isChangePasswordModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsChangePasswordModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Đổi mật khẩu</Text>
              <TouchableOpacity
                onPress={() => setIsChangePasswordModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={20} color={Colors.neutral[600]} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
              {/* Mật khẩu hiện tại */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Mật khẩu hiện tại</Text>
                <View style={styles.passwordInputContainer}>
                  <TextInput
                    style={styles.passwordInputField}
                    value={currentPassword}
                    onChangeText={setCurrentPassword}
                    secureTextEntry={!showCurrentPassword}
                    placeholder="Nhập mật khẩu hiện tại"
                    placeholderTextColor={Colors.neutral[400]}
                  />
                  <TouchableOpacity
                    style={styles.eyeBtn}
                    onPress={() => setShowCurrentPassword(!showCurrentPassword)}
                  >
                    {showCurrentPassword ? (
                      <EyeSlash size={20} color={Colors.neutral[500]} />
                    ) : (
                      <Eye size={20} color={Colors.neutral[500]} />
                    )}
                  </TouchableOpacity>
                </View>
              </View>

              {/* Mật khẩu mới */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Mật khẩu mới</Text>
                <View style={styles.passwordInputContainer}>
                  <TextInput
                    style={styles.passwordInputField}
                    value={newPassword}
                    onChangeText={setNewPassword}
                    secureTextEntry={!showNewPassword}
                    placeholder="Tối thiểu 8 ký tự"
                    placeholderTextColor={Colors.neutral[400]}
                  />
                  <TouchableOpacity
                    style={styles.eyeBtn}
                    onPress={() => setShowNewPassword(!showNewPassword)}
                  >
                    {showNewPassword ? (
                      <EyeSlash size={20} color={Colors.neutral[500]} />
                    ) : (
                      <Eye size={20} color={Colors.neutral[500]} />
                    )}
                  </TouchableOpacity>
                </View>
                <Text style={styles.inputHelp}>
                  * Mật khẩu phải gồm ít nhất chữ hoa, chữ thường và chữ số (≥ 8 ký tự).
                </Text>
              </View>

              {/* Xác nhận mật khẩu mới */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Xác nhận mật khẩu mới</Text>
                <View style={styles.passwordInputContainer}>
                  <TextInput
                    style={styles.passwordInputField}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry={!showConfirmPassword}
                    placeholder="Nhập lại mật khẩu mới"
                    placeholderTextColor={Colors.neutral[400]}
                  />
                  <TouchableOpacity
                    style={styles.eyeBtn}
                    onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                  >
                    {showConfirmPassword ? (
                      <EyeSlash size={20} color={Colors.neutral[500]} />
                    ) : (
                      <Eye size={20} color={Colors.neutral[500]} />
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsChangePasswordModalVisible(false)}
                disabled={isChangingPassword}
              >
                <Text style={styles.cancelBtnText}>Huỷ</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSubmitChangePassword}
                disabled={isChangingPassword}
              >
                {isChangingPassword ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Lưu mật khẩu</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL XOÁ TÀI KHOẢN (YÊU CẦU MẬT KHẨU) */}
      <Modal
        visible={isDeleteModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsDeleteModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View style={styles.deleteModalHeader}>
                <View style={styles.deleteIconBox}>
                  <Trash size={20} color="#DC2626" weight="bold" />
                </View>
                <Text style={[styles.modalTitle, { color: '#DC2626' }]}>Xoá tài khoản</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsDeleteModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={20} color={Colors.neutral[600]} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
              <Text style={styles.deleteWarningText}>
                Hành động này <Text style={{ fontFamily: FontFamily.bold, color: '#DC2626' }}>không thể hoàn tác</Text>. Toàn bộ quyền truy cập và dữ liệu phiên của bạn sẽ bị vô hiệu hoá vĩnh viễn.
              </Text>
              <Text style={styles.deleteConfirmPrompt}>
                Vui lòng nhập mật khẩu tài khoản để tiếp tục xác nhận xoá:
              </Text>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Mật khẩu tài khoản</Text>
                <View style={styles.passwordInputContainer}>
                  <TextInput
                    style={styles.passwordInputField}
                    value={deletePassword}
                    onChangeText={setDeletePassword}
                    secureTextEntry={!showDeletePassword}
                    placeholder="Nhập mật khẩu để xác nhận"
                    placeholderTextColor={Colors.neutral[400]}
                  />
                  <TouchableOpacity
                    style={styles.eyeBtn}
                    onPress={() => setShowDeletePassword(!showDeletePassword)}
                  >
                    {showDeletePassword ? (
                      <EyeSlash size={20} color={Colors.neutral[500]} />
                    ) : (
                      <Eye size={20} color={Colors.neutral[500]} />
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsDeleteModalVisible(false)}
                disabled={isDeletingAccount}
              >
                <Text style={styles.cancelBtnText}>Huỷ</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: '#DC2626' }]}
                onPress={handleSubmitDeleteAccount}
                disabled={isDeletingAccount}
              >
                {isDeletingAccount ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Xác nhận xoá</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAF9',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    color: Colors.neutral[900],
  },
  refreshIconBtn: {
    padding: 6,
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  userCard: {
    borderRadius: Radius.lg,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    ...Shadows.sm,
    borderWidth: 1,
    borderColor: '#E8F5EE',
  },
  userCardGradient: {
    padding: Spacing.lg,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  avatarContainer: {
    position: 'relative',
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    borderColor: '#00B37D',
  },
  avatarFallback: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#00B37D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: FontFamily.bold,
    fontSize: 26,
    color: '#FFFFFF',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#008055',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  userInfo: {
    flex: 1,
    gap: 4,
  },
  userName: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: Colors.neutral[900],
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
  },
  roleText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#008055',
  },
  joinDateText: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  section: {
    gap: Spacing.xs,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: Colors.neutral[500],
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
    marginLeft: 4,
  },
  menuCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.sm,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    gap: Spacing.md,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoContent: {
    flex: 1,
  },
  infoLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Colors.neutral[500],
  },
  infoValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    color: Colors.neutral[800],
    marginTop: 2,
  },
  valueWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 4,
  },
  verifiedBadgeText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#059669',
  },
  unverifiedBadge: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  unverifiedBadgeText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#DC2626',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.md,
  },
  actionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  actionText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    color: Colors.neutral[800],
  },
  switchDriverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0FDF4',
    borderWidth: 1.5,
    borderColor: '#A7F3D0',
    borderRadius: Radius.lg,
    padding: Spacing.md,
    ...Shadows.sm,
  },
  switchDriverLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  switchDriverIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#00B37D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchDriverTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#008055',
  },
  switchDriverSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Colors.neutral[600],
    marginTop: 1,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FECACA',
    borderRadius: Radius.lg,
    paddingVertical: 14,
    gap: 8,
    marginTop: 4,
  },
  logoutBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#DC2626',
  },
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  errorText: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: Colors.neutral[900],
    textAlign: 'center',
  },
  errorSubText: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: Colors.neutral[600],
    textAlign: 'center',
    maxWidth: 280,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: Radius.md,
    marginTop: 8,
  },
  retryButtonText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalContent: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    ...Shadows.md,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: Colors.neutral[900],
  },
  modalBody: {
    gap: Spacing.md,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: Colors.neutral[700],
  },
  inputField: {
    height: 44,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    fontSize: 14,
    fontFamily: FontFamily.regular,
    color: Colors.neutral[900],
    backgroundColor: '#F8FAFC',
  },
  inputHelp: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: Spacing.lg,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: '#F1F5F9',
  },
  cancelBtnText: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
    color: Colors.neutral[700],
  },
  saveBtn: {
    minWidth: 100,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: BRAND_COLOR,
  },
  saveBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  otpDescription: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: Colors.neutral[600],
  },
  otpEmailHighlight: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: BRAND_COLOR,
    marginBottom: 4,
  },
  otpInput: {
    fontSize: 22,
    letterSpacing: 8,
    fontFamily: FontFamily.bold,
  },
  resendBtn: {
    alignSelf: 'center',
    padding: 6,
  },
  resendBtnText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#008055',
  },
  passwordInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: Radius.md,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
  },
  passwordInputField: {
    flex: 1,
    height: 44,
    fontSize: 14,
    fontFamily: FontFamily.regular,
    color: Colors.neutral[900],
  },
  eyeBtn: {
    padding: 6,
  },
  deleteModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  deleteIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteWarningText: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: Colors.neutral[600],
    lineHeight: 18,
  },
  deleteConfirmPrompt: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Colors.neutral[800],
    marginTop: 4,
  },
});
