/**
 * SmartRide — Driver Profile Screen (Tài khoản & Phương tiện & Hồ sơ Giấy tờ động)
 *
 * Màn hình quản lý hồ sơ & cài đặt dành cho Tài xế đối tác:
 * - Khớp nghiệp vụ Class Diagram:
 *   + Driver: rating, totalTrips, acceptance_strategy
 *   + Vehicle: brand, model, license_plate, color, seat_capacity, manufacture_year, is_active, verification
 *   + DriverDocument & VerificationRecord: 100% dữ liệu động từ PostgreSQL
 * - Cho phép chỉnh sửa thông tin phương tiện (Vehicle Form):
 *   + Sau khi gửi form, Vehicle lập tức chuyển sang trạng thái "CHỜ DUYỆT" (PENDING)
 * - Hiển thị động 100% danh sách Giấy tờ lái xe từ DB kèm xem ảnh chụp mặt trước/sau
 * - Chuyển đổi nhanh sang chế độ Hành khách (Passenger Mode)
 * - Hỗ trợ đối tác & Đăng xuất
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  Image,
  Switch,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useFocusEffect } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as ImagePicker from 'expo-image-picker';
import {
  Car,
  ShieldCheck,
  Star,
  FileText,
  ArrowsLeftRight,
  Headset,
  SignOut,
  CaretRight,
  Gear,
  CheckCircle,
  Clock,
  Sparkle,
  PencilSimpleLine,
  PencilSimple,
  X,
  XCircle,
  WarningCircle,
  Image as ImageIcon,
  Camera,
  LockKey,
  Trash,
  Eye,
  EyeSlash,
  Phone,
  EnvelopeSimple,
  UserCircle,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { useAuthStore } from '@/stores/useAuthStore';
import { userService, type UserProfileResponse } from '@/services/userService';
import {
  getDriverVehicle,
  getDriverStats,
  getDriverDocuments,
  updateDriverVehicle,
  type DriverVehicle,
  type DriverStats,
  type DriverDocumentItem,
  type DocumentTypeEnum,
} from '@/services/driverService';

const POPULAR_BRANDS = ['Toyota', 'Hyundai', 'Ford', 'Mitsubishi', 'Kia', 'VinFast', 'Honda'];
const SEAT_OPTIONS = [4, 7, 10, 16];

export default function DriverProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout, updateUser } = useAuthStore();

  const [vehicle, setVehicle] = useState<DriverVehicle | null>(null);
  const [stats, setStats] = useState<DriverStats | null>(null);
  const [documents, setDocuments] = useState<DriverDocumentItem[]>([]);
  const [autoAccept, setAutoAccept] = useState(true);
  const [soundAlerts, setSoundAlerts] = useState(true);

  // Avatar uploading state
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  // Edit Profile Modal State
  const [isEditProfileModalVisible, setIsEditProfileModalVisible] = useState(false);
  const [editFullname, setEditFullname] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Email OTP Modal State (UC 2.4.8 Luồng A1)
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

  // Edit Vehicle Modal State
  const [isEditVehicleModalVisible, setIsEditVehicleModalVisible] = useState(false);
  const [editBrand, setEditBrand] = useState('');
  const [editModel, setEditModel] = useState('');
  const [editLicensePlate, setEditLicensePlate] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editSeatCapacity, setEditSeatCapacity] = useState(7);
  const [editManufactureYear, setEditManufactureYear] = useState('2024');
  const [isSavingVehicle, setIsSavingVehicle] = useState(false);

  // Document Detail Preview Modal State
  const [selectedDoc, setSelectedDoc] = useState<DriverDocumentItem | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [v, s, docs, profile] = await Promise.all([
        getDriverVehicle(),
        getDriverStats(),
        getDriverDocuments(),
        userService.getProfile().catch(() => null),
      ]);
      setVehicle(v);
      setStats(s);
      setDocuments(docs);

      if (profile) {
        const currentUser = useAuthStore.getState().user;
        useAuthStore.getState().updateUser({
          ...(profile.fullname ? { fullname: profile.fullname } : {}),
          ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
          account: {
            ...currentUser?.account,
            ...(profile.account || {}),
          } as any,
        });
      }
    } catch (err) {
      console.error('[DriverProfile] Error loading data:', err);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  // Countdown timer cho OTP đổi Email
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
      if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024) {
        Alert.alert('Lỗi kích thước ảnh', 'Kích thước ảnh không được vượt quá 5MB.');
        return;
      }

      setIsUploadingAvatar(true);
      const uploadRes = await userService.uploadAvatar(asset.uri);
      updateUser({ avatarUrl: uploadRes.avatarUrl });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({
        type: 'success',
        text1: 'Thành công',
        text2: 'Ảnh đại diện tài xế đã được cập nhật!',
      });
      loadData();
    } catch (error: any) {
      console.error('[DriverProfile] Upload avatar error:', error);
      Alert.alert('Lỗi tải ảnh', error.response?.data?.message || 'Không thể tải ảnh đại diện lên máy chủ.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  // Mở modal Chỉnh sửa thông tin tài khoản
  const handleOpenEditProfile = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditFullname(user?.fullname || '');
    setEditPhone(user?.account?.phone || '');
    setEditEmail(user?.account?.email || '');
    setIsEditProfileModalVisible(true);
  };

  // Lưu chỉnh sửa hồ sơ tài xế (UC 2.4.8)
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

      if (res.emailChangePending) {
        setIsEditProfileModalVisible(false);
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
        setIsEditProfileModalVisible(false);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Toast.show({
          type: 'success',
          text1: 'Thành công',
          text2: 'Thông tin hồ sơ đã được cập nhật!',
        });
        loadData();
      }
    } catch (err: any) {
      console.error('[DriverProfile] Save profile error:', err);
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
        text2: `Email đã được cập nhật thành ${pendingNewEmail}`,
      });
      loadData();
    } catch (err: any) {
      console.error('[DriverProfile] Verify OTP error:', err);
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
        text2: `Vui lòng kiểm tra hộp thư đến của ${pendingNewEmail}`,
      });
    } catch (err: any) {
      Alert.alert('Lỗi gửi OTP', err.response?.data?.message || 'Không thể gửi lại mã OTP.');
    }
  };

  // Mở modal Đổi mật khẩu (UC 2.4.6)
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
        text2: 'Mật khẩu tài xế đã được cập nhật an toàn!',
      });
    } catch (err: any) {
      console.error('[DriverProfile] Change password error:', err);
      const status = err?.response?.status;
      const message = err?.response?.data?.message || 'Không thể đổi mật khẩu. Vui lòng thử lại!';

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
                router.replace('/(auth)/login' as any);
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

  // Mở modal Xoá tài khoản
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
      'Bạn có chắc chắn muốn xoá tài khoản? Tài khoản và quyền đối tác tài xế của bạn sẽ bị vô hiệu hoá vĩnh viễn và bạn sẽ được đăng xuất ngay lập tức.',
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
                text2: 'Tài khoản tài xế đã được vô hiệu hoá thành công.',
              });
              await logout();
              router.replace('/(auth)/login' as any);
            } catch (err: any) {
              console.error('[DriverProfile] Delete account error:', err);
              const msg = err?.response?.data?.message || 'Không thể xoá tài khoản. Vui lòng kiểm tra lại mật khẩu!';
              Alert.alert('Xoá tài khoản thất bại', msg);
            } finally {
              setIsDeletingAccount(false);
            }
          },
        },
      ],
    );
  };

  // Open Edit Vehicle Form & Prefill
  const handleOpenEditVehicle = () => {
    if (!vehicle) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditBrand(vehicle.brand || '');
    setEditModel(vehicle.model || '');
    setEditLicensePlate(vehicle.licensePlate || '');
    setEditColor(vehicle.color || 'Trắng');
    setEditSeatCapacity(vehicle.seatCapacity || 7);
    setEditManufactureYear(String(vehicle.manufactureYear || 2024));
    setIsEditVehicleModalVisible(true);
  };

  // Submit Vehicle Edit Form
  const handleSubmitEditVehicle = async () => {
    if (!editBrand.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập hãng xe (ví dụ: Toyota, Hyundai...)');
      return;
    }
    if (!editModel.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập dòng xe / model (ví dụ: Innova Cross, Xpander...)');
      return;
    }
    if (!editLicensePlate.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập biển số xe (ví dụ: 76A-123.45)');
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    Alert.alert(
      'Xác nhận gửi thông tin xe',
      'Sau khi gửi, thông tin xe sẽ chuyển sang trạng thái "Chờ duyệt" để Ban Quản Trị SmartRide kiểm duyệt hồ sơ. Bạn có muốn tiếp tục?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Gửi kiểm duyệt',
          style: 'default',
          onPress: async () => {
            if (!vehicle) return;
            try {
              setIsSavingVehicle(true);
              const yearNum = parseInt(editManufactureYear, 10) || 2024;
              let vType: 'CAR_4_SEATS' | 'CAR_7_SEATS' | 'CAR_10_SEATS' = 'CAR_7_SEATS';
              if (editSeatCapacity <= 4) vType = 'CAR_4_SEATS';
              else if (editSeatCapacity >= 10) vType = 'CAR_10_SEATS';

              const updated = await updateDriverVehicle(vehicle.id, {
                brand: editBrand.trim(),
                model: editModel.trim(),
                licensePlate: editLicensePlate.trim().toUpperCase(),
                color: editColor.trim() || 'Trắng',
                seatCapacity: editSeatCapacity,
                manufactureYear: yearNum,
                vehicleType: vType,
              });

              setVehicle(updated);
              setIsEditVehicleModalVisible(false);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Toast.show({
                type: 'success',
                text1: 'Đã gửi thông tin xe thành công',
                text2: 'Phương tiện của bạn đã chuyển sang trạng thái "Chờ duyệt".',
              });
            } catch (err: any) {
              console.error('[DriverProfile] Update vehicle failed:', err);
              Alert.alert(
                'Lỗi cập nhật',
                err.response?.data?.message || err.message || 'Không thể lưu thông tin xe',
              );
            } finally {
              setIsSavingVehicle(false);
            }
          },
        },
      ],
    );
  };

  const handleSwitchToPassenger = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Chuyển sang chế độ Hành khách',
      'Bạn có muốn chuyển sang giao diện đặt xe & tìm chuyến cho Hành khách không?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Chuyển đổi',
          style: 'default',
          onPress: () => {
            router.replace('/(passenger)/(home)' as any);
          },
        },
      ],
    );
  };

  const handleLogout = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert('Đăng xuất tài khoản', 'Bạn có chắc chắn muốn đăng xuất khỏi SmartRide Đối tác?', [
      { text: 'Ở lại', style: 'cancel' },
      {
        text: 'Đăng xuất',
        style: 'destructive',
        onPress: async () => {
          await logout();
          Toast.show({
            type: 'info',
            text1: 'Đã đăng xuất',
            text2: 'Hẹn gặp lại bạn trên những nẻo đường cùng SmartRide!',
          });
          router.replace('/(auth)/login' as any);
        },
      },
    ]);
  };

  // Helper format Document Type to Vietnamese label
  const getDocumentLabel = (type: DocumentTypeEnum): string => {
    switch (type) {
      case 'DRIVER_LICENSE':
        return 'Giấy phép lái xe (GPLX)';
      case 'VEHICLE_REGISTRATION':
        return 'Đăng ký xe (Cà vẹt)';
      case 'VEHICLE_INSURANCE':
        return 'Bảo hiểm dân sự bắt buộc';
      case 'VEHICLE_INSPECTION':
        return 'Giấy chứng nhận đăng kiểm';
      case 'ID_CARD':
        return 'Căn cước công dân (CCCD)';
      default:
        return 'Hồ sơ pháp lý';
    }
  };

  // Helper format Date
  const formatDateVN = (dateStr?: string | null): string => {
    if (!dateStr) return 'Không thời hạn';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const day = d.getDate().toString().padStart(2, '0');
      const month = (d.getMonth() + 1).toString().padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return dateStr;
    }
  };

  const approvedDocsCount = documents.filter((d) => d.status === 'APPROVED').length;

  return (
    <View style={styles.container}>
      {/* ─── Ambient Aura Gradient Header ─── */}
      <LinearGradient
        colors={['#E6F9F2', '#F0FBF7', '#F8FAF9']}
        style={[styles.headerGradient, { paddingTop: Math.max(insets.top, 16) }]}
      >
        <View style={styles.headerContent}>
          <View>
            <Text style={styles.headerTitle}>Hồ sơ tài xế</Text>
            <Text style={styles.headerSubtitle}>Thông tin đối tác, xe & giấy tờ lái xe</Text>
          </View>
          <View style={styles.partnerBadge}>
            <Sparkle size={14} color={BRAND_COLOR} weight="fill" />
            <Text style={styles.partnerBadgeText}>VIP Partner</Text>
          </View>
        </View>
      </LinearGradient>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ─── Driver Profile Card ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(50)} style={styles.profileCard}>
          <View style={styles.profileHeaderRow}>
            {/* Avatar with Camera Button */}
            <View style={styles.avatarWrapper}>
              <Pressable
                onPress={handlePickAndUploadAvatar}
                disabled={isUploadingAvatar}
                style={({ pressed }) => [
                  styles.avatarPressable,
                  pressed && { opacity: 0.8 },
                ]}
              >
                {isUploadingAvatar ? (
                  <View style={[styles.avatar, styles.avatarLoading]}>
                    <ActivityIndicator size="small" color={BRAND_COLOR} />
                  </View>
                ) : user?.avatarUrl ? (
                  <Image source={{ uri: user.avatarUrl }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Text style={styles.avatarInitial}>
                      {(user?.fullname || 'TX').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={styles.cameraBadge}>
                  <Camera size={13} color="#FFFFFF" weight="fill" />
                </View>
              </Pressable>
            </View>

            {/* Info */}
            <View style={styles.profileTextInfo}>
              <View style={styles.nameRow}>
                <Text style={styles.driverName}>{user?.fullname || 'Tài xế SmartRide'}</Text>
              </View>
              <View style={styles.metaRowInfo}>
                <Phone size={13} color={Colors.neutral[500]} weight="bold" />
                <Text style={styles.driverPhone}>{user?.account?.phone || '0904444444'}</Text>
                <CheckCircle size={14} color="#10B981" weight="fill" />
              </View>
              {user?.account?.email ? (
                <View style={styles.metaRowInfo}>
                  <EnvelopeSimple size={13} color={Colors.neutral[500]} weight="bold" />
                  <Text style={styles.driverEmail} numberOfLines={2}>
                    {user.account.email}
                  </Text>
                  <CheckCircle size={14} color="#10B981" weight="fill" />
                </View>
              ) : null}
            </View>
          </View>

          {/* 3 KPI Metrics Cân đối */}
          <View style={styles.kpiContainer}>
            <View style={styles.kpiCol}>
              <View style={styles.kpiValueRow}>
                <Star size={14} color="#F59E0B" weight="fill" />
                <Text style={styles.kpiValue}>{stats?.rating || 5.0}</Text>
              </View>
              <Text style={styles.kpiLabel}>Đánh giá sao</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiCol}>
              <Text style={styles.kpiValue}>{stats?.totalReviews || 0}</Text>
              <Text style={styles.kpiLabel}>Lượt đánh giá</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiCol}>
              <Text style={styles.kpiValue}>{stats?.completionRate || 100}%</Text>
              <Text style={styles.kpiLabel}>Hoàn thành</Text>
            </View>
          </View>
        </Animated.View>

        {/* ─── Cài đặt & Thao tác tài khoản (UC 2.4.6, UC 2.4.8, Xoá TK) ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(80)} style={styles.sectionCard}>
          <Text style={styles.cardHeaderTitle}>CÀI ĐẶT & THAO TÁC</Text>

          {/* Chỉnh sửa hồ sơ */}
          <Pressable
            style={({ pressed }) => [styles.actionRow, pressed && styles.actionRowPressed]}
            onPress={handleOpenEditProfile}
          >
            <View style={[styles.actionIconBox, { backgroundColor: '#E0F2FE' }]}>
              <PencilSimple size={18} color="#0284C7" weight="bold" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.actionTitle}>Chỉnh sửa hồ sơ</Text>
              <Text style={styles.actionDesc}>Cập nhật họ tên, số điện thoại, email</Text>
            </View>
            <CaretRight size={16} color={Colors.neutral[400]} />
          </Pressable>

          <View style={styles.actionDivider} />

          {/* Đổi mật khẩu */}
          <Pressable
            style={({ pressed }) => [styles.actionRow, pressed && styles.actionRowPressed]}
            onPress={handleChangePassword}
          >
            <View style={[styles.actionIconBox, { backgroundColor: '#FEF3C7' }]}>
              <LockKey size={18} color="#D97706" weight="bold" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.actionTitle}>Đổi mật khẩu</Text>
              <Text style={styles.actionDesc}>Bảo mật tài khoản với mật khẩu mới</Text>
            </View>
            <CaretRight size={16} color={Colors.neutral[400]} />
          </Pressable>
        </Animated.View>

        {/* ─── Switch Mode Button (Passenger / Driver) ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(100)}>
          <Pressable onPress={handleSwitchToPassenger} style={styles.switchModeCard}>
            <View style={styles.switchIconBox}>
              <ArrowsLeftRight size={22} color={BRAND_COLOR} weight="bold" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchModeTitle}>Chế độ Hành khách</Text>
              <Text style={styles.switchModeSub}>
                Chuyển sang giao diện tìm & đặt vé xe SmartRide
              </Text>
            </View>
            <CaretRight size={18} color={BRAND_COLOR} weight="bold" />
          </Pressable>
        </Animated.View>

        {/* ─── Registered Vehicle (Class Diagram: Vehicle) ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(150)} style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleRow}>
              <Car size={20} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.sectionTitle}>Phương tiện đã đăng ký</Text>
            </View>

            {/* Status Chip */}
            {vehicle?.verificationStatus === 'PENDING' ? (
              <View style={styles.statusChipPending}>
                <Clock size={12} color="#D97706" weight="bold" />
                <Text style={styles.statusChipTextPending}>Chờ duyệt</Text>
              </View>
            ) : vehicle?.verificationStatus === 'REJECTED' ? (
              <View style={styles.statusChipRejected}>
                <XCircle size={12} color={Colors.error.main} weight="bold" />
                <Text style={styles.statusChipTextRejected}>Bị từ chối</Text>
              </View>
            ) : (
              <View style={styles.statusChip}>
                <View style={styles.statusDot} />
                <Text style={styles.statusChipText}>Đã duyệt</Text>
              </View>
            )}
          </View>

          {/* Pending Notice Banner if Vehicle was updated */}
          {vehicle?.verificationStatus === 'PENDING' && (
            <View style={styles.vehiclePendingNotice}>
              <WarningCircle size={18} color="#D97706" weight="fill" />
              <Text style={styles.vehiclePendingNoticeText}>
                Thông tin xe đã được cập nhật và đang chờ Ban Quản Trị SmartRide kiểm duyệt hồ sơ.
              </Text>
            </View>
          )}

          <View style={styles.vehicleDetailsBox}>
            <View style={styles.vehicleMainRow}>
              <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                <Text style={styles.vehicleModelName}>
                  {vehicle
                    ? `${vehicle.brand} ${vehicle.model}`
                    : user?.driver?.vehicles?.[0]
                    ? `${user.driver.vehicles[0].brand} ${user.driver.vehicles[0].model}`
                    : 'Đang tải xe...'}
                </Text>
                <Text style={styles.vehicleTypeTag}>
                  Xe {vehicle?.seatCapacity || user?.driver?.vehicles?.[0]?.seatCapacity || 7} chỗ • Năm SX: {vehicle?.manufactureYear || user?.driver?.vehicles?.[0]?.manufactureYear || 2024} • {vehicle?.color || user?.driver?.vehicles?.[0]?.color || 'Trắng'}
                </Text>
              </View>
              {/* License Plate Display */}
              <View style={styles.licensePlatePill}>
                <Text style={styles.licensePlateText}>
                  {vehicle?.licensePlate || user?.driver?.vehicles?.[0]?.licensePlate || '---'}
                </Text>
              </View>
            </View>

            {/* Action Row: Edit Vehicle Button */}
            <View style={styles.vehicleActionDivider} />
            <Pressable
              onPress={handleOpenEditVehicle}
              style={({ pressed }) => [
                styles.editVehicleBtn,
                pressed && { opacity: 0.8, backgroundColor: Colors.primary[100] },
              ]}
            >
              <PencilSimpleLine size={16} color={BRAND_COLOR} weight="bold" />
              <Text style={styles.editVehicleBtnText}>Chỉnh sửa thông tin xe</Text>
            </Pressable>
          </View>
        </Animated.View>

        {/* ─── Driver Documents & Verification (Class Diagram: DriverDocument) 100% Dynamic ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(200)} style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleRow}>
              <ShieldCheck size={20} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.sectionTitle}>Hồ sơ & Giấy tờ lái xe</Text>
            </View>
            <Text style={styles.verifiedAllTag}>
              {approvedDocsCount}/{documents.length || 4} Đã duyệt ✓
            </Text>
          </View>

          {/* Admin Intake Notice */}
          <View style={styles.adminIntakeNoticeBox}>
            <ShieldCheck size={18} color={BRAND_COLOR} weight="fill" />
            <Text style={styles.adminIntakeNoticeText}>
              Giấy tờ pháp lý lái xe được tiếp nhận và xác thực trực tiếp tại trung tâm SmartRide bởi Quản trị viên. Ứng dụng hiển thị bản số hoá đã được lưu trữ.
            </Text>
          </View>

          <View style={styles.docList}>
            {documents.length > 0 ? (
              documents.map((doc) => {
                const isApproved = doc.status === 'APPROVED';
                const isPending = doc.status === 'PENDING';

                return (
                  <Pressable
                    key={doc.id}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSelectedDoc(doc);
                    }}
                    style={({ pressed }) => [styles.docRow, pressed && { opacity: 0.75 }]}
                  >
                    <View
                      style={[
                        styles.docIconBox,
                        isApproved && { backgroundColor: Colors.primary[50] },
                        isPending && { backgroundColor: '#FEF3C7' },
                      ]}
                    >
                      <FileText
                        size={18}
                        color={isApproved ? BRAND_COLOR : isPending ? '#D97706' : Colors.neutral[700]}
                        weight="bold"
                      />
                    </View>

                    <View style={{ flex: 1, paddingRight: 6 }}>
                      <Text style={styles.docTitle} numberOfLines={1}>
                        {getDocumentLabel(doc.documentType)}
                      </Text>
                      <Text style={styles.docSub} numberOfLines={1}>
                        Số: {doc.documentNumber} • {doc.expiryDate ? `HSD: ${formatDateVN(doc.expiryDate)}` : 'Không thời hạn'}
                      </Text>
                    </View>

                    {isApproved ? (
                      <View style={styles.docBadgeApproved}>
                        <CheckCircle size={12} color={BRAND_COLOR} weight="fill" />
                        <Text style={styles.docBadgeTextApproved}>Đã duyệt</Text>
                      </View>
                    ) : isPending ? (
                      <View style={styles.docBadgePending}>
                        <Clock size={12} color="#D97706" weight="fill" />
                        <Text style={styles.docBadgeTextPending}>Chờ duyệt</Text>
                      </View>
                    ) : (
                      <View style={styles.docBadgeRejected}>
                        <XCircle size={12} color={Colors.error.main} weight="fill" />
                        <Text style={styles.docBadgeTextRejected}>Từ chối</Text>
                      </View>
                    )}

                    <CaretRight size={14} color={Colors.neutral[400]} />
                  </Pressable>
                );
              })
            ) : (
              <View style={{ paddingVertical: 12, alignItems: 'center' }}>
                <ActivityIndicator size="small" color={BRAND_COLOR} />
                <Text style={{ fontSize: 12, color: Colors.neutral[500], marginTop: 6 }}>
                  Đang tải hồ sơ giấy tờ từ máy chủ...
                </Text>
              </View>
            )}
          </View>
        </Animated.View>

        {/* ─── Driver Preferences & Settings ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(250)} style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleRow}>
              <Gear size={20} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.sectionTitle}>Cài đặt nhận chuyến</Text>
            </View>
          </View>

          {/* Auto Accept Switch */}
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Tự động nhận ghép chuyến</Text>
              <Text style={styles.settingDesc}>
                Nhận ngay yêu cầu khi khách đặt trùng lộ trình di chuyển
              </Text>
            </View>
            <Switch
              value={autoAccept}
              onValueChange={(val) => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setAutoAccept(val);
              }}
              trackColor={{ false: Colors.neutral[300], true: BRAND_COLOR }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.settingDivider} />

          {/* Sound Alerts Switch */}
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Chuông báo cuốc xe mới</Text>
              <Text style={styles.settingDesc}>
                Phát âm thanh thông báo lớn khi có khách gửi yêu cầu đặt chỗ
              </Text>
            </View>
            <Switch
              value={soundAlerts}
              onValueChange={(val) => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setSoundAlerts(val);
              }}
              trackColor={{ false: Colors.neutral[300], true: BRAND_COLOR }}
              thumbColor="#FFFFFF"
            />
          </View>
        </Animated.View>

        {/* ─── Driver Support ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(300)}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              Toast.show({
                type: 'info',
                text1: 'Hotline Hỗ trợ Đối tác 24/7',
                text2: 'Đang kết nối tổng đài SmartRide: 1900 6868',
              });
            }}
            style={styles.supportCard}
          >
            <View style={styles.supportIconBox}>
              <Headset size={22} color="#2563EB" weight="fill" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.supportTitle}>Tổng đài hỗ trợ Tài xế 24/7</Text>
              <Text style={styles.supportSub}>Hotline: 1900 6868 (Miễn phí cuộc gọi)</Text>
            </View>
            <CaretRight size={18} color={Colors.neutral[400]} />
          </Pressable>
        </Animated.View>

        {/* ─── Vùng Nguy Hiểm (Danger Zone: Xoá tài khoản tách riêng) ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(320)} style={styles.dangerZoneCard}>
          <Text style={styles.dangerCardTitle}>VÙNG NGUY HIỂM</Text>
          <Pressable
            style={({ pressed }) => [styles.actionRow, pressed && styles.actionRowPressed]}
            onPress={handleDeleteAccount}
          >
            <View style={[styles.actionIconBox, { backgroundColor: '#FEE2E2' }]}>
              <Trash size={18} color={Colors.error.main} weight="bold" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.actionTitle, { color: Colors.error.main }]}>Xoá tài khoản</Text>
              <Text style={styles.actionDesc}>Vô hiệu hoá tài khoản tài xế vĩnh viễn</Text>
            </View>
            <CaretRight size={16} color={Colors.error.main} />
          </Pressable>
        </Animated.View>

        {/* ─── Logout Button ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(350)}>
          <Pressable onPress={handleLogout} style={styles.logoutBtn}>
            <SignOut size={20} color={Colors.error.main} weight="bold" />
            <Text style={styles.logoutBtnText}>Đăng xuất tài khoản</Text>
          </Pressable>
        </Animated.View>

        {/* App Version */}
        <Text style={styles.versionText}>SmartRide Driver v2.4.0 • Build 2026.10</Text>
      </ScrollView>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ─── MODAL: CHỈNH SỬA THÔNG TIN PHƯƠNG TIỆN (VEHICLE FORM) ─── */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <Modal
        visible={isEditVehicleModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => !isSavingVehicle && setIsEditVehicleModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalBackdrop}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => !isSavingVehicle && setIsEditVehicleModalVisible(false)}
            />
          </View>

          <View style={[styles.modalSheetContainer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            {/* Modal Header */}
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Chỉnh sửa phương tiện</Text>
                <Text style={styles.modalSubtitle}>Cập nhật thông tin xe & gửi duyệt lại</Text>
              </View>
              <Pressable
                onPress={() => !isSavingVehicle && setIsEditVehicleModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            {/* Warning Box Requirement */}
            <View style={styles.modalWarningBox}>
              <WarningCircle size={18} color="#D97706" weight="fill" />
              <Text style={styles.modalWarningText}>
                Lưu ý: Sau khi gửi form, phương tiện sẽ chuyển sang trạng thái{' '}
                <Text style={{ fontFamily: FontFamily.bold, color: '#B45309' }}>"Chờ duyệt"</Text> để
                Ban Quản Trị SmartRide xác thực biển số và hồ sơ xe.
              </Text>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.formScrollContent}
            >
              {/* Field: Hãng xe */}
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>
                  Hãng xe <Text style={{ color: Colors.error.main }}>*</Text>
                </Text>
                <TextInput
                  value={editBrand}
                  onChangeText={setEditBrand}
                  placeholder="Ví dụ: Toyota, Hyundai, Ford..."
                  placeholderTextColor={Colors.neutral[400]}
                  style={styles.formInput}
                />
                {/* Popular Brand Pills */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillRow}>
                  {POPULAR_BRANDS.map((b) => (
                    <Pressable
                      key={b}
                      onPress={() => setEditBrand(b)}
                      style={[styles.brandPill, editBrand === b && styles.brandPillActive]}
                    >
                      <Text
                        style={[
                          styles.brandPillText,
                          editBrand === b && styles.brandPillTextActive,
                        ]}
                      >
                        {b}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>

              {/* Field: Dòng xe / Model */}
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>
                  Dòng xe / Model <Text style={{ color: Colors.error.main }}>*</Text>
                </Text>
                <TextInput
                  value={editModel}
                  onChangeText={setEditModel}
                  placeholder="Ví dụ: Innova Cross, Xpander, SantaFe..."
                  placeholderTextColor={Colors.neutral[400]}
                  style={styles.formInput}
                />
              </View>

              {/* Field: Biển số xe */}
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>
                  Biển số xe <Text style={{ color: Colors.error.main }}>*</Text>
                </Text>
                <TextInput
                  value={editLicensePlate}
                  onChangeText={(val) => setEditLicensePlate(val.toUpperCase())}
                  placeholder="Ví dụ: 76A-123.45"
                  placeholderTextColor={Colors.neutral[400]}
                  autoCapitalize="characters"
                  style={[styles.formInput, { letterSpacing: 1, fontFamily: FontFamily.bold }]}
                />
              </View>

              {/* Field: Màu sắc xe & Năm sản xuất (2 cột) */}
              <View style={styles.formRow}>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <Text style={styles.formLabel}>Màu sắc</Text>
                  <TextInput
                    value={editColor}
                    onChangeText={setEditColor}
                    placeholder="Trắng, Đen, Bạc..."
                    placeholderTextColor={Colors.neutral[400]}
                    style={styles.formInput}
                  />
                </View>

                <View style={[styles.formGroup, { flex: 1 }]}>
                  <Text style={styles.formLabel}>Năm sản xuất</Text>
                  <TextInput
                    value={editManufactureYear}
                    onChangeText={setEditManufactureYear}
                    placeholder="2024"
                    keyboardType="number-pad"
                    maxLength={4}
                    placeholderTextColor={Colors.neutral[400]}
                    style={styles.formInput}
                  />
                </View>
              </View>

              {/* Field: Số chỗ ngồi */}
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Số chỗ ngồi đăng ký</Text>
                <View style={styles.seatOptionsRow}>
                  {SEAT_OPTIONS.map((seats) => {
                    const isSelected = editSeatCapacity === seats;
                    return (
                      <Pressable
                        key={seats}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setEditSeatCapacity(seats);
                        }}
                        style={[styles.seatOptionBox, isSelected && styles.seatOptionBoxActive]}
                      >
                        <Car
                          size={18}
                          color={isSelected ? BRAND_COLOR : Colors.neutral[500]}
                          weight={isSelected ? 'fill' : 'regular'}
                        />
                        <Text
                          style={[
                            styles.seatOptionText,
                            isSelected && styles.seatOptionTextActive,
                          ]}
                        >
                          {seats} chỗ
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </ScrollView>

            {/* Modal Actions */}
            <View style={styles.modalActionRow}>
              <Pressable
                onPress={() => !isSavingVehicle && setIsEditVehicleModalVisible(false)}
                disabled={isSavingVehicle}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelBtnText}>Hủy bỏ</Text>
              </Pressable>

              <Pressable
                onPress={handleSubmitEditVehicle}
                disabled={isSavingVehicle}
                style={[styles.modalSubmitBtn, isSavingVehicle && { opacity: 0.7 }]}
              >
                {isSavingVehicle ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSubmitBtnText}>Lưu & Gửi kiểm duyệt</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ─── MODAL: XEM CHI TIẾT & ẢNH GIẤY TỜ LÁI XE (DOCUMENT PREVIEW) ─── */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <Modal
        visible={selectedDoc !== null}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setSelectedDoc(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => setSelectedDoc(null)} />

          <View style={[styles.docPreviewSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            {/* Header */}
            <View style={styles.modalHeaderRow}>
              <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                <Text style={styles.modalTitle}>
                  {selectedDoc ? getDocumentLabel(selectedDoc.documentType) : ''}
                </Text>
                <Text style={styles.modalSubtitle}>
                  Số hiệu: <Text style={{ fontFamily: FontFamily.bold, color: Colors.neutral[900] }}>{selectedDoc?.documentNumber}</Text>
                </Text>
              </View>
              <Pressable onPress={() => setSelectedDoc(null)} style={styles.modalCloseBtn}>
                <X size={20} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            {/* Document Status Tag */}
            <View style={styles.docDetailStatusRow}>
              {selectedDoc?.status === 'APPROVED' ? (
                <View style={styles.docBadgeApprovedLarge}>
                  <CheckCircle size={16} color={BRAND_COLOR} weight="fill" />
                  <Text style={styles.docBadgeTextApprovedLarge}>
                    Đã được Quản trị viên duyệt xác thực
                  </Text>
                </View>
              ) : selectedDoc?.status === 'PENDING' ? (
                <View style={styles.docBadgePendingLarge}>
                  <Clock size={16} color="#D97706" weight="fill" />
                  <Text style={styles.docBadgeTextPendingLarge}>Đang chờ duyệt</Text>
                </View>
              ) : (
                <View style={styles.docBadgeRejectedLarge}>
                  <XCircle size={16} color={Colors.error.main} weight="fill" />
                  <Text style={styles.docBadgeTextRejectedLarge}>Bị từ chối phê duyệt</Text>
                </View>
              )}
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>
              {/* Photo Front */}
              <View>
                <View style={styles.photoHeaderRow}>
                  <ImageIcon size={16} color={Colors.neutral[700]} weight="bold" />
                  <Text style={styles.photoHeaderTitle}>Ảnh chụp mặt trước</Text>
                </View>
                <View style={styles.docPhotoBox}>
                  {selectedDoc?.imageFrontUrl ? (
                    <Image
                      source={{ uri: selectedDoc.imageFrontUrl }}
                      style={styles.docImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.noPhotoBox}>
                      <Text style={styles.noPhotoText}>Chưa có ảnh mặt trước</Text>
                    </View>
                  )}
                </View>
              </View>

              {/* Photo Back */}
              <View>
                <View style={styles.photoHeaderRow}>
                  <ImageIcon size={16} color={Colors.neutral[700]} weight="bold" />
                  <Text style={styles.photoHeaderTitle}>Ảnh chụp mặt sau</Text>
                </View>
                <View style={styles.docPhotoBox}>
                  {selectedDoc?.imageBackUrl ? (
                    <Image
                      source={{ uri: selectedDoc.imageBackUrl }}
                      style={styles.docImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.noPhotoBox}>
                      <Text style={styles.noPhotoText}>Chưa có ảnh mặt sau</Text>
                    </View>
                  )}
                </View>
              </View>

              {/* Extra Info */}
              <View style={styles.docMetaBox}>
                <View style={styles.docMetaRow}>
                  <Text style={styles.docMetaLabel}>Hạn sử dụng giấy tờ:</Text>
                  <Text style={styles.docMetaValue}>
                    {selectedDoc ? formatDateVN(selectedDoc.expiryDate) : '---'}
                  </Text>
                </View>
                {selectedDoc?.verifiedAt && (
                  <View style={styles.docMetaRow}>
                    <Text style={styles.docMetaLabel}>Ngày duyệt:</Text>
                    <Text style={styles.docMetaValue}>
                      {formatDateVN(selectedDoc.verifiedAt)}
                    </Text>
                  </View>
                )}
              </View>
            </ScrollView>

            <Pressable onPress={() => setSelectedDoc(null)} style={styles.docCloseFullBtn}>
              <Text style={styles.docCloseFullBtnText}>Đóng</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ─── MODAL: CHỈNH SỬA HỒ SƠ TÀI XẾ (UC 2.4.8) ─── */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <Modal
        visible={isEditProfileModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => !isSavingProfile && setIsEditProfileModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalBackdrop}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => !isSavingProfile && setIsEditProfileModalVisible(false)}
            />
          </View>

          <View style={[styles.modalSheetContainer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Chỉnh sửa hồ sơ tài xế</Text>
                <Text style={styles.modalSubtitle}>Cập nhật thông tin cá nhân của bạn</Text>
              </View>
              <Pressable
                onPress={() => !isSavingProfile && setIsEditProfileModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.formScrollContent}
            >
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>
                  Họ và tên <Text style={{ color: Colors.error.main }}>*</Text>
                </Text>
                <TextInput
                  value={editFullname}
                  onChangeText={setEditFullname}
                  placeholder="Nhập họ và tên"
                  placeholderTextColor={Colors.neutral[400]}
                  style={styles.formInput}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>
                  Số điện thoại <Text style={{ color: Colors.error.main }}>*</Text>
                </Text>
                <TextInput
                  value={editPhone}
                  onChangeText={setEditPhone}
                  keyboardType="phone-pad"
                  placeholder="0912345678"
                  placeholderTextColor={Colors.neutral[400]}
                  style={styles.formInput}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>
                  Địa chỉ Email <Text style={{ color: Colors.error.main }}>*</Text>
                </Text>
                <TextInput
                  value={editEmail}
                  onChangeText={setEditEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  placeholder="name@example.com"
                  placeholderTextColor={Colors.neutral[400]}
                  style={styles.formInput}
                />
                <Text style={styles.inputHelp}>
                  * Nếu đổi email, hệ thống sẽ gửi mã OTP xác nhận tới email mới.
                </Text>
              </View>
            </ScrollView>

            <View style={styles.modalActionRow}>
              <Pressable
                onPress={() => !isSavingProfile && setIsEditProfileModalVisible(false)}
                disabled={isSavingProfile}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelBtnText}>Hủy bỏ</Text>
              </Pressable>

              <Pressable
                onPress={handleSaveProfile}
                disabled={isSavingProfile}
                style={[styles.modalSubmitBtn, isSavingProfile && { opacity: 0.7 }]}
              >
                {isSavingProfile ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSubmitBtnText}>Lưu thay đổi</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ─── MODAL: XÁC THỰC OTP ĐỔI EMAIL (UC 2.4.8 LUỒNG A1) ─── */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <Modal
        visible={isOtpModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => !isVerifyingOtp && setIsOtpModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalBackdrop}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => !isVerifyingOtp && setIsOtpModalVisible(false)}
            />
          </View>

          <View style={[styles.modalSheetContainer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Xác thực email mới</Text>
                <Text style={styles.modalSubtitle}>Nhập mã xác thực để kích hoạt email</Text>
              </View>
              <Pressable
                onPress={() => !isVerifyingOtp && setIsOtpModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            <View style={{ paddingVertical: 12 }}>
              <Text style={styles.otpDescription}>
                Mã xác thực 6 chữ số đã được gửi tới email:
              </Text>
              <Text style={styles.otpEmailHighlight}>{pendingNewEmail}</Text>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Mã xác thực OTP</Text>
                <TextInput
                  value={otpCode}
                  onChangeText={setOtpCode}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="000000"
                  placeholderTextColor={Colors.neutral[400]}
                  textAlign="center"
                  style={[styles.formInput, styles.otpInput]}
                />
              </View>

              <Pressable
                onPress={handleResendOtp}
                disabled={otpCountdown > 0}
                style={[styles.resendBtn, otpCountdown > 0 && { opacity: 0.6 }]}
              >
                <Text style={styles.resendBtnText}>
                  {otpCountdown > 0
                    ? `Gửi lại mã sau ${otpCountdown}s`
                    : 'Gửi lại mã xác thực'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.modalActionRow}>
              <Pressable
                onPress={() => !isVerifyingOtp && setIsOtpModalVisible(false)}
                disabled={isVerifyingOtp}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelBtnText}>Đóng</Text>
              </Pressable>

              <Pressable
                onPress={handleVerifyOtp}
                disabled={isVerifyingOtp}
                style={[styles.modalSubmitBtn, isVerifyingOtp && { opacity: 0.7 }]}
              >
                {isVerifyingOtp ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSubmitBtnText}>Xác nhận OTP</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ─── MODAL: ĐỔI MẬT KHẨU (UC 2.4.6) ─── */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <Modal
        visible={isChangePasswordModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => !isChangingPassword && setIsChangePasswordModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalBackdrop}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => !isChangingPassword && setIsChangePasswordModalVisible(false)}
            />
          </View>

          <View style={[styles.modalSheetContainer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Đổi mật khẩu</Text>
                <Text style={styles.modalSubtitle}>Bảo mật tài khoản tài xế</Text>
              </View>
              <Pressable
                onPress={() => !isChangingPassword && setIsChangePasswordModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.formScrollContent}
            >
              {/* Mật khẩu hiện tại */}
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>
                  Mật khẩu hiện tại <Text style={{ color: Colors.error.main }}>*</Text>
                </Text>
                <View style={styles.passwordInputContainer}>
                  <TextInput
                    style={styles.passwordInputField}
                    value={currentPassword}
                    onChangeText={setCurrentPassword}
                    secureTextEntry={!showCurrentPassword}
                    placeholder="Nhập mật khẩu hiện tại"
                    placeholderTextColor={Colors.neutral[400]}
                  />
                  <Pressable
                    style={styles.eyeBtn}
                    onPress={() => setShowCurrentPassword(!showCurrentPassword)}
                  >
                    {showCurrentPassword ? (
                      <EyeSlash size={18} color={Colors.neutral[500]} />
                    ) : (
                      <Eye size={18} color={Colors.neutral[500]} />
                    )}
                  </Pressable>
                </View>
              </View>

              {/* Mật khẩu mới */}
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>
                  Mật khẩu mới <Text style={{ color: Colors.error.main }}>*</Text>
                </Text>
                <View style={styles.passwordInputContainer}>
                  <TextInput
                    style={styles.passwordInputField}
                    value={newPassword}
                    onChangeText={setNewPassword}
                    secureTextEntry={!showNewPassword}
                    placeholder="Tối thiểu 8 ký tự"
                    placeholderTextColor={Colors.neutral[400]}
                  />
                  <Pressable
                    style={styles.eyeBtn}
                    onPress={() => setShowNewPassword(!showNewPassword)}
                  >
                    {showNewPassword ? (
                      <EyeSlash size={18} color={Colors.neutral[500]} />
                    ) : (
                      <Eye size={18} color={Colors.neutral[500]} />
                    )}
                  </Pressable>
                </View>
                <Text style={styles.inputHelp}>
                  * Gồm tối thiểu 8 ký tự, có chữ hoa, chữ thường và chữ số.
                </Text>
              </View>

              {/* Xác nhận mật khẩu mới */}
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>
                  Xác nhận mật khẩu mới <Text style={{ color: Colors.error.main }}>*</Text>
                </Text>
                <View style={styles.passwordInputContainer}>
                  <TextInput
                    style={styles.passwordInputField}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry={!showConfirmPassword}
                    placeholder="Nhập lại mật khẩu mới"
                    placeholderTextColor={Colors.neutral[400]}
                  />
                  <Pressable
                    style={styles.eyeBtn}
                    onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                  >
                    {showConfirmPassword ? (
                      <EyeSlash size={18} color={Colors.neutral[500]} />
                    ) : (
                      <Eye size={18} color={Colors.neutral[500]} />
                    )}
                  </Pressable>
                </View>
              </View>
            </ScrollView>

            <View style={styles.modalActionRow}>
              <Pressable
                onPress={() => !isChangingPassword && setIsChangePasswordModalVisible(false)}
                disabled={isChangingPassword}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelBtnText}>Hủy bỏ</Text>
              </Pressable>

              <Pressable
                onPress={handleSubmitChangePassword}
                disabled={isChangingPassword}
                style={[styles.modalSubmitBtn, isChangingPassword && { opacity: 0.7 }]}
              >
                {isChangingPassword ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSubmitBtnText}>Lưu mật khẩu</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ─── MODAL: XOÁ TÀI KHOẢN (YÊU CẦU MẬT KHẨU) ─── */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <Modal
        visible={isDeleteModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => !isDeletingAccount && setIsDeleteModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalBackdrop}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => !isDeletingAccount && setIsDeleteModalVisible(false)}
            />
          </View>

          <View style={[styles.modalSheetContainer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.modalHeaderRow}>
              <View style={styles.deleteModalHeader}>
                <View style={styles.deleteIconBox}>
                  <Trash size={18} color={Colors.error.main} weight="bold" />
                </View>
                <Text style={[styles.modalTitle, { color: Colors.error.main }]}>Xoá tài khoản</Text>
              </View>
              <Pressable
                onPress={() => !isDeletingAccount && setIsDeleteModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            <View style={{ paddingVertical: 12 }}>
              <Text style={styles.deleteWarningText}>
                Hành động này <Text style={{ fontFamily: FontFamily.bold, color: Colors.error.main }}>không thể hoàn tác</Text>. Quyền đối tác tài xế và toàn bộ thông tin tài khoản của bạn sẽ bị vô hiệu hoá vĩnh viễn.
              </Text>
              <Text style={styles.deleteConfirmPrompt}>
                Vui lòng nhập mật khẩu tài khoản để tiếp tục xác nhận xoá:
              </Text>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>
                  Mật khẩu tài khoản <Text style={{ color: Colors.error.main }}>*</Text>
                </Text>
                <View style={styles.passwordInputContainer}>
                  <TextInput
                    style={styles.passwordInputField}
                    value={deletePassword}
                    onChangeText={setDeletePassword}
                    secureTextEntry={!showDeletePassword}
                    placeholder="Nhập mật khẩu để xác nhận"
                    placeholderTextColor={Colors.neutral[400]}
                  />
                  <Pressable
                    style={styles.eyeBtn}
                    onPress={() => setShowDeletePassword(!showDeletePassword)}
                  >
                    {showDeletePassword ? (
                      <EyeSlash size={18} color={Colors.neutral[500]} />
                    ) : (
                      <Eye size={18} color={Colors.neutral[500]} />
                    )}
                  </Pressable>
                </View>
              </View>
            </View>

            <View style={styles.modalActionRow}>
              <Pressable
                onPress={() => !isDeletingAccount && setIsDeleteModalVisible(false)}
                disabled={isDeletingAccount}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelBtnText}>Huỷ</Text>
              </Pressable>

              <Pressable
                onPress={handleSubmitDeleteAccount}
                disabled={isDeletingAccount}
                style={[styles.modalSubmitBtn, { backgroundColor: Colors.error.main }, isDeletingAccount && { opacity: 0.7 }]}
              >
                {isDeletingAccount ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSubmitBtnText}>Xác nhận xoá</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAF9',
  },
  headerGradient: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.base,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize['2xl'],
    color: Colors.neutral[900],
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.sm,
    color: Colors.neutral[600],
    marginTop: 2,
  },
  partnerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.primary[100],
  },
  partnerBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.primary[700],
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    gap: Spacing.base,
  },
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.sm,
  },
  profileHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  avatarWrapper: {
    position: 'relative',
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: BRAND_COLOR,
  },
  avatarPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Colors.primary[100],
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: BRAND_COLOR,
  },
  avatarInitial: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize['2xl'],
    color: Colors.primary[800],
  },
  verifiedCheckBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
  },
  profileTextInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  driverName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.lg,
    color: Colors.neutral[900],
  },
  driverPhone: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  driverEmail: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
    flexShrink: 1,
  },
  metaRowInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  kpiContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAF9',
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: Spacing.md,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  kpiCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  kpiValue: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#0F172A',
  },
  kpiLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  kpiDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#CBD5E1',
  },
  dangerZoneCard: {
    backgroundColor: '#FEF2F2',
    borderRadius: Radius.card,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  dangerCardTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#DC2626',
    letterSpacing: 0.5,
    marginBottom: Spacing.sm,
  },
  switchModeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.primary[50],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1.5,
    borderColor: Colors.primary[200],
  },
  switchIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.sm,
  },
  switchModeTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.primary[900],
  },
  switchModeSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.primary[700],
    marginTop: 2,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
    gap: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    flexShrink: 1,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.base,
    color: Colors.neutral[900],
    flexShrink: 1,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
    flexShrink: 0,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: BRAND_COLOR,
  },
  statusChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: BRAND_COLOR,
  },
  statusChipPending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: '#FDE68A',
    flexShrink: 0,
  },
  statusChipTextPending: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#B45309',
  },
  statusChipRejected: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: '#FECACA',
    flexShrink: 0,
  },
  statusChipTextRejected: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: Colors.error.main,
  },
  vehiclePendingNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderRadius: Radius.md,
    padding: 10,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: Spacing.sm,
  },
  vehiclePendingNoticeText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: '#92400E',
    lineHeight: 16,
  },
  verifiedAllTag: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: BRAND_COLOR,
    flexShrink: 0,
  },
  vehicleDetailsBox: {
    backgroundColor: Colors.neutral[50],
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  vehicleMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  vehicleModelName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  vehicleTypeTag: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 4,
  },
  licensePlatePill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: Colors.neutral[800],
    borderRadius: Radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  licensePlateText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.neutral[900],
    letterSpacing: 1,
  },
  vehicleActionDivider: {
    height: 1,
    backgroundColor: Colors.neutral[200],
    marginVertical: Spacing.sm,
  },
  editVehicleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.primary[50],
    borderRadius: Radius.sm,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Colors.primary[200],
  },
  editVehicleBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: BRAND_COLOR,
  },
  docList: {
    gap: Spacing.xs,
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral[100],
  },
  docIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  docTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[900],
  },
  docSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  docBadgeApproved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
    flexShrink: 0,
  },
  docBadgeTextApproved: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: BRAND_COLOR,
  },
  docBadgePending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
    flexShrink: 0,
  },
  docBadgeTextPending: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#B45309',
  },
  docBadgeRejected: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
    flexShrink: 0,
  },
  docBadgeTextRejected: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: Colors.error.main,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  settingLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  settingDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 2,
    paddingRight: Spacing.sm,
  },
  settingDivider: {
    height: 1,
    backgroundColor: Colors.neutral[100],
    marginVertical: Spacing.sm,
  },
  supportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.sm,
  },
  supportIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  supportTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  supportSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    ...Shadows.sm,
  },
  logoutBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.error.main,
  },
  versionText: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[400],
    textAlign: 'center',
    marginTop: Spacing.sm,
  },

  // ── Modal Styles ──
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  modalSheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.lg,
    ...Shadows.lg,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: Spacing.sm,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.lg,
    color: Colors.neutral[900],
  },
  modalSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderRadius: Radius.md,
    padding: 10,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginVertical: Spacing.sm,
  },
  modalWarningText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: '#92400E',
    lineHeight: 16,
  },
  formScrollContent: {
    paddingVertical: Spacing.sm,
    gap: 12,
  },
  formGroup: {
    gap: 4,
  },
  formRow: {
    flexDirection: 'row',
    gap: 12,
  },
  formLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  formInput: {
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: FontFamily.medium,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  pillRow: {
    marginTop: 4,
  },
  brandPill: {
    backgroundColor: Colors.neutral[100],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    marginRight: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  brandPillActive: {
    backgroundColor: Colors.primary[50],
    borderColor: BRAND_COLOR,
  },
  brandPillText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[700],
  },
  brandPillTextActive: {
    color: BRAND_COLOR,
    fontFamily: FontFamily.bold,
  },
  seatOptionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  seatOptionBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    borderRadius: Radius.md,
    paddingVertical: 10,
  },
  seatOptionBoxActive: {
    backgroundColor: Colors.primary[50],
    borderColor: BRAND_COLOR,
  },
  seatOptionText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  seatOptionTextActive: {
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
  },
  modalActionRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: Spacing.md,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.sm,
    color: Colors.neutral[700],
  },
  modalSubmitBtn: {
    flex: 2,
    paddingVertical: 13,
    borderRadius: Radius.md,
    backgroundColor: BRAND_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },

  // ── Document Preview Sheet ──
  docPreviewSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.lg,
    ...Shadows.lg,
  },
  docDetailStatusRow: {
    marginVertical: 10,
  },
  docBadgeApprovedLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.primary[200],
  },
  docBadgeTextApprovedLarge: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: BRAND_COLOR,
  },
  docBadgePendingLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  docBadgeTextPendingLarge: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: '#B45309',
  },
  docBadgeRejectedLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  docBadgeTextRejectedLarge: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.error.main,
  },
  photoHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  photoHeaderTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[800],
  },
  docPhotoBox: {
    width: '100%',
    height: 180,
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral[100],
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  docImage: {
    width: '100%',
    height: '100%',
  },
  noPhotoBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noPhotoText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[400],
  },
  docMetaBox: {
    backgroundColor: Colors.neutral[50],
    borderRadius: Radius.md,
    padding: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  docMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  docMetaLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
  },
  docMetaValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[900],
  },
  docCloseFullBtn: {
    backgroundColor: Colors.neutral[100],
    borderRadius: Radius.md,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  docCloseFullBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.sm,
    color: Colors.neutral[700],
  },

  // ── Extra Profile & Account Actions Styles ──
  avatarPressable: {
    position: 'relative',
  },
  avatarLoading: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary[50],
  },
  cameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: BRAND_COLOR,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  verifiedMiniTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
    flexShrink: 0,
  },
  verifiedMiniTagText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    color: BRAND_COLOR,
  },
  cardHeaderTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    letterSpacing: 0.5,
    marginBottom: Spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: 10,
  },
  actionRowPressed: {
    opacity: 0.7,
  },
  actionIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.sm,
    color: Colors.neutral[800],
  },
  actionDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  actionDivider: {
    height: 1,
    backgroundColor: Colors.neutral[100],
    marginVertical: 2,
  },
  adminIntakeNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.primary[50],
    borderRadius: Radius.md,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.primary[200],
    marginBottom: Spacing.sm,
  },
  adminIntakeNoticeText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.primary[800],
    lineHeight: 16,
  },
  inputHelp: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 4,
    fontStyle: 'italic',
  },
  otpDescription: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
    marginBottom: 4,
  },
  otpEmailHighlight: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: BRAND_COLOR,
    marginBottom: 12,
  },
  otpInput: {
    letterSpacing: 6,
    fontSize: FontSize.lg,
    fontFamily: FontFamily.bold,
  },
  resendBtn: {
    alignSelf: 'center',
    paddingVertical: 8,
    marginTop: 4,
  },
  resendBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: BRAND_COLOR,
  },
  passwordInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    borderRadius: Radius.md,
  },
  passwordInputField: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: FontFamily.medium,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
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
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
    lineHeight: 18,
    marginBottom: 8,
  },
  deleteConfirmPrompt: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[800],
    marginBottom: 12,
  },
});
