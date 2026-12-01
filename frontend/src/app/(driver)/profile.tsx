/**
 * SmartRide — Driver Profile Screen (Hồ sơ Tài xế, Phương tiện & Giấy tờ)
 *
 * Bố cục hiện đại, đa sắc hài hoà, đồng bộ toàn hệ thống SmartRide:
 * - Header Gradient Cyan -> Emerald bo góc tích hợp Avatar + nút đổi ảnh, tên gọn,
 *   nhãn Đối tác VIP, SĐT & Email xác minh cùng 2 nút tiện ích mờ kính (Sửa & Làm mới)
 * - 3 thẻ KPI Gradient đa sắc nổi gối lên đường cong Header (Đánh giá sao, Lượt đánh giá, Hoàn thành)
 * - Thẻ chuyển nhanh sang Chế độ Hành khách nổi bật (Teal -> Ocean Gradient)
 * - Bộ 2 thẻ màu Cài đặt & Bảo mật song song (Chỉnh sửa hồ sơ & Đổi mật khẩu)
 * - Thẻ Phương tiện đã đăng ký có dải đầu màu theo trạng thái kiểm duyệt, biển số đóng khung & chip thông số
 * - Danh sách Hồ sơ & Giấy tờ lái xe động 100% từ PostgreSQL kèm modal xem ảnh mặt trước/sau
 * - Giữ nguyên 100% luồng API Backend (Avatar Cloudinary, Update Profile + Email OTP,
 *   Đổi mật khẩu UC 2.4.6, Chỉnh sửa xe chuyển PENDING kiểm duyệt, Giấy tờ động, Đăng xuất)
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
  RefreshControl,
  Linking,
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
  Eye,
  EyeSlash,
  Phone,
  EnvelopeSimple,
  ArrowClockwise,
  BellRinging,
  Lightning,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { useAuthStore } from '@/stores/useAuthStore';
import { userService } from '@/services/userService';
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

const SCREEN_BG = '#F3F7F6';
const POPULAR_BRANDS = ['Toyota', 'Hyundai', 'Ford', 'Mitsubishi', 'Kia', 'VinFast', 'Honda'];
const SEAT_OPTIONS = [4, 7, 10, 16];

/** Bỏ hậu tố vai trò trong ngoặc như "(Tài xế Sprint 6)" khi hiển thị */
function sanitizeDriverName(raw?: string | null): string {
  const cleaned = (raw || '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Tài xế SmartRide';
}

export default function DriverProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout, updateUser } = useAuthStore();

  const [vehicle, setVehicle] = useState<DriverVehicle | null>(null);
  const [stats, setStats] = useState<DriverStats | null>(null);
  const [documents, setDocuments] = useState<DriverDocumentItem[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPhoneVerified, setIsPhoneVerified] = useState(true);
  const [isEmailVerified, setIsEmailVerified] = useState(true);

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

  const loadData = useCallback(async (showRefreshSpinner = false) => {
    if (showRefreshSpinner) {
      setIsRefreshing(true);
    }
    try {
      const [v, s, docs, profile] = await Promise.all([
        getDriverVehicle().catch((err) => {
          console.warn('[DriverProfile] getDriverVehicle failed:', err);
          return null;
        }),
        getDriverStats().catch((err) => {
          console.warn('[DriverProfile] getDriverStats failed:', err);
          return null;
        }),
        getDriverDocuments().catch((err) => {
          console.warn('[DriverProfile] getDriverDocuments failed:', err);
          return [] as DriverDocumentItem[];
        }),
        userService.getProfile().catch(() => null),
      ]);

      if (v) setVehicle(v);
      if (s) setStats(s);
      setDocuments(docs);

      if (profile) {
        if (profile.account) {
          setIsPhoneVerified(profile.account.isPhoneVerified ?? true);
          setIsEmailVerified(profile.account.isEmailVerified ?? true);
        }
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
    } finally {
      setIsLoadingDocs(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData(false);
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
        Alert.alert(
          'Quyền truy cập',
          'Vui lòng cấp quyền truy cập thư viện ảnh để đổi ảnh đại diện.',
        );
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
        text1: 'Cập nhật thành công',
        text2: 'Ảnh đại diện tài xế đã được cập nhật!',
      });
      loadData(false);
    } catch (error: any) {
      console.error('[DriverProfile] Upload avatar error:', error);
      Alert.alert(
        'Lỗi tải ảnh',
        error.response?.data?.message || 'Không thể tải ảnh đại diện lên máy chủ.',
      );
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
      Alert.alert(
        'Lỗi nhập liệu',
        'Số điện thoại không hợp lệ (10 số, bắt đầu bằng 03, 05, 07, 08, 09).',
      );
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
        loadData(false);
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
      loadData(false);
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

  // Open Edit Vehicle Form & Prefill
  const handleOpenEditVehicle = () => {
    if (!vehicle) {
      Toast.show({
        type: 'info',
        text1: 'Đang tải thông tin xe',
        text2: 'Vui lòng chờ hoặc kéo xuống để làm mới dữ liệu phương tiện.',
      });
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditBrand(vehicle.brand || '');
    setEditModel(vehicle.model || '');
    setEditLicensePlate(vehicle.licensePlate || '');
    setEditColor(vehicle.color || 'Trắng');
    setEditSeatCapacity(vehicle.seatCapacity || 7);
    setEditManufactureYear(String(vehicle.manufactureYear || 2024));
    setIsEditVehicleModalVisible(true);
  };

  // Submit Vehicle Edit Form (PATCH /vehicles/:id -> backend tự động chuyển PENDING)
  const handleSubmitEditVehicle = async () => {
    if (!editBrand.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập hãng xe (ví dụ: Toyota, Hyundai...)');
      return;
    }
    if (!editModel.trim()) {
      Alert.alert(
        'Thiếu thông tin',
        'Vui lòng nhập dòng xe / model (ví dụ: Innova Cross, Xpander...)',
      );
      return;
    }
    if (!editLicensePlate.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập biển số xe (ví dụ: 76A-123.45)');
      return;
    }
    const parsedYear = parseInt(editManufactureYear, 10);
    if (Number.isNaN(parsedYear) || parsedYear < 2000 || parsedYear > 2030) {
      Alert.alert('Năm sản xuất không hợp lệ', 'Vui lòng nhập năm sản xuất từ 2000 đến 2030.');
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
              let vType: 'CAR_4_SEATS' | 'CAR_7_SEATS' | 'CAR_10_SEATS' = 'CAR_7_SEATS';
              if (editSeatCapacity <= 4) vType = 'CAR_4_SEATS';
              else if (editSeatCapacity >= 10) vType = 'CAR_10_SEATS';

              const updated = await updateDriverVehicle(vehicle.id, {
                brand: editBrand.trim(),
                model: editModel.trim(),
                licensePlate: editLicensePlate.trim().toUpperCase(),
                color: editColor.trim() || 'Trắng',
                seatCapacity: editSeatCapacity,
                manufactureYear: parsedYear,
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

  const handleCallSupport = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Linking.openURL('tel:19006868').catch(() => {
      Toast.show({
        type: 'info',
        text1: 'Hotline Hỗ trợ Đối tác 24/7',
        text2: 'Tổng đài SmartRide: 1900 6868 (Miễn phí)',
      });
    });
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

  const displayName = sanitizeDriverName(user?.fullname);
  const avatarInitial = displayName.charAt(0).toUpperCase();
  const displayPhone = user?.account?.phone || 'Chưa cập nhật SĐT';
  const displayEmail = user?.account?.email || '';
  const approvedDocsCount = documents.filter((d) => d.status === 'APPROVED').length;
  const ratingText =
    stats && stats.totalReviews > 0 ? Number(stats.rating).toFixed(1) : '5.0';

  const fallbackVehicle = user?.driver?.vehicles?.[0];
  const vehicleTitle = vehicle
    ? `${vehicle.brand} ${vehicle.model}`
    : fallbackVehicle
    ? `${fallbackVehicle.brand} ${fallbackVehicle.model}`
    : 'Đang tải thông tin xe...';
  const vehicleSeats = vehicle?.seatCapacity || fallbackVehicle?.seatCapacity || 7;
  const vehicleYear = vehicle?.manufactureYear || fallbackVehicle?.manufactureYear || 2024;
  const vehicleColor = vehicle?.color || fallbackVehicle?.color || 'Trắng';
  const vehiclePlate = vehicle?.licensePlate || fallbackVehicle?.licensePlate || '---';

  const vehicleBandTheme: {
    gradient: readonly [string, string];
    label: string;
    statusType: 'APPROVED' | 'PENDING' | 'REJECTED';
  } =
    vehicle?.verificationStatus === 'PENDING'
      ? {
          gradient: ['#D97706', '#F59E0B'],
          label: 'Chờ duyệt',
          statusType: 'PENDING',
        }
      : vehicle?.verificationStatus === 'REJECTED'
      ? {
          gradient: ['#DC2626', '#EF4444'],
          label: 'Bị từ chối',
          statusType: 'REJECTED',
        }
      : {
          gradient: ['#059669', '#10B981'],
          label: 'Đã duyệt',
          statusType: 'APPROVED',
        };

  return (
    <View style={styles.container}>
      {/* ─── Header Gradient Cyan -> Emerald bo góc đồng bộ SmartRide ─── */}
      <LinearGradient
        colors={['#009EFD', '#12C9B4', '#2AF598']}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.heroHeader, { paddingTop: insets.top + 10 }]}
      >
        <View style={styles.headerOrbLarge} pointerEvents="none" />
        <View style={styles.headerOrbSmall} pointerEvents="none" />

        {/* Hàng tiêu đề & 2 nút tiện ích kính mờ */}
        <View style={styles.headerTopRow}>
          <Text style={styles.headerTitle}>Hồ sơ tài xế</Text>
          <View style={styles.headerActions}>
            <Pressable
              onPress={handleOpenEditProfile}
              style={({ pressed }) => [
                styles.headerCircleBtn,
                pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
              ]}
              accessibilityLabel="Chỉnh sửa hồ sơ"
            >
              <PencilSimple size={17} color="#FFFFFF" weight="bold" />
            </Pressable>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                loadData(true);
              }}
              disabled={isRefreshing}
              style={({ pressed }) => [
                styles.headerCircleBtn,
                pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
              ]}
              accessibilityLabel="Làm mới hồ sơ"
            >
              {isRefreshing ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <ArrowClockwise size={17} color="#FFFFFF" weight="bold" />
              )}
            </Pressable>
          </View>
        </View>

        {/* Thông tin đối tác tích hợp tự nhiên ngay trong Header */}
        <View style={styles.heroIdentityRow}>
          <Pressable
            onPress={handlePickAndUploadAvatar}
            disabled={isUploadingAvatar}
            style={({ pressed }) => [
              styles.avatarPressable,
              pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] },
            ]}
          >
            {isUploadingAvatar ? (
              <View style={[styles.avatar, styles.avatarLoading]}>
                <ActivityIndicator size="small" color="#047857" />
              </View>
            ) : user?.avatarUrl ? (
              <Image source={{ uri: user.avatarUrl }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitial}>{avatarInitial}</Text>
              </View>
            )}
            <View style={styles.cameraBadge}>
              <Camera size={13} color="#047857" weight="fill" />
            </View>
          </Pressable>

          <View style={styles.heroInfoCol}>
            <Text style={styles.driverName} numberOfLines={1}>
              {displayName}
            </Text>

            <View style={styles.badgeRow}>
              <View style={styles.vipGlassPill}>
                <Sparkle size={12} color="#FEF08A" weight="fill" />
                <Text style={styles.vipGlassText}>Đối tác VIP</Text>
              </View>
            </View>

            <View style={styles.contactInlineRow}>
              <Phone size={12} color="rgba(255,255,255,0.9)" weight="fill" />
              <Text style={styles.contactInlineText} numberOfLines={1}>
                {displayPhone}
              </Text>
              {isPhoneVerified && (
                <CheckCircle size={13} color="#FEF08A" weight="fill" />
              )}
            </View>

            {displayEmail ? (
              <View style={styles.contactInlineRow}>
                <EnvelopeSimple size={12} color="rgba(255,255,255,0.9)" weight="fill" />
                <Text style={styles.contactInlineText} numberOfLines={1}>
                  {displayEmail}
                </Text>
                {isEmailVerified && (
                  <CheckCircle size={13} color="#FEF08A" weight="fill" />
                )}
              </View>
            ) : null}
          </View>
        </View>
      </LinearGradient>

      <ScrollView
        style={styles.scrollOverlap}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 100 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => loadData(true)}
            tintColor={BRAND_COLOR}
            colors={[BRAND_COLOR]}
          />
        }
      >
        {/* ─── 1. Dải 3 thẻ KPI Gradient đa sắc nổi gối lên đường cong Header ─── */}
        <Animated.View entering={FadeInDown.duration(320)} style={styles.kpiRow}>
          {/* KPI 1: Đánh giá sao — Hổ phách */}
          <LinearGradient
            colors={['#F59E0B', '#D97706']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.kpiCard}
          >
            <View style={styles.kpiOrb} pointerEvents="none" />
            <View style={styles.kpiValueRow}>
              <Star size={15} color="#FFFFFF" weight="fill" />
              <Text style={styles.kpiValue}>{ratingText}</Text>
            </View>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              Đánh giá sao
            </Text>
          </LinearGradient>

          {/* KPI 2: Lượt đánh giá — Xanh biển */}
          <LinearGradient
            colors={['#0284C7', '#0EA5E9']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.kpiCard}
          >
            <View style={styles.kpiOrb} pointerEvents="none" />
            <Text style={styles.kpiValue}>{stats?.totalReviews ?? 0}</Text>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              Lượt đánh giá
            </Text>
          </LinearGradient>

          {/* KPI 3: Tỉ lệ hoàn thành — Ngọc lục bảo */}
          <LinearGradient
            colors={['#059669', '#10B981']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.kpiCard}
          >
            <View style={styles.kpiOrb} pointerEvents="none" />
            <Text style={styles.kpiValue}>{stats?.completionRate || 100}%</Text>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              Hoàn thành
            </Text>
          </LinearGradient>
        </Animated.View>

        {/* ─── 2. Nút chuyển nhanh sang Chế độ Hành khách (Gradient Teal -> Ocean) ─── */}
        <Animated.View entering={FadeInDown.duration(340).delay(50)}>
          <Pressable
            onPress={handleSwitchToPassenger}
            style={({ pressed }) => [
              styles.switchModeWrap,
              pressed && { opacity: 0.92, transform: [{ scale: 0.985 }] },
            ]}
          >
            <LinearGradient
              colors={['#0F766E', '#0D9488', '#0284C7']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.switchModeGradient}
            >
              <View style={styles.switchOrb} pointerEvents="none" />
              <View style={styles.switchIconGlass}>
                <ArrowsLeftRight size={20} color="#FFFFFF" weight="bold" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchModeTitle}>Chế độ Hành khách</Text>
                <Text style={styles.switchModeSub} numberOfLines={1}>
                  Chuyển sang giao diện tìm & đặt vé xe SmartRide
                </Text>
              </View>
              <View style={styles.switchArrowGlass}>
                <CaretRight size={16} color="#FFFFFF" weight="bold" />
              </View>
            </LinearGradient>
          </Pressable>
        </Animated.View>

        {/* ─── 3. Thao tác nhanh tài khoản (2 thẻ màu riêng biệt song song) ─── */}
        <Animated.View entering={FadeInDown.duration(360).delay(90)} style={styles.quickActionGrid}>
          <Pressable
            onPress={handleOpenEditProfile}
            style={({ pressed }) => [
              styles.quickActionTile,
              styles.quickActionTileSky,
              pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] },
            ]}
          >
            <View style={[styles.quickActionIconTile, { backgroundColor: '#0284C7' }]}>
              <PencilSimple size={17} color="#FFFFFF" weight="bold" />
            </View>
            <Text style={[styles.quickActionTitle, { color: '#0C4A6E' }]}>
              Chỉnh sửa hồ sơ
            </Text>
            <Text style={[styles.quickActionDesc, { color: '#0369A1' }]} numberOfLines={1}>
              Họ tên, SĐT, email
            </Text>
          </Pressable>

          <Pressable
            onPress={handleChangePassword}
            style={({ pressed }) => [
              styles.quickActionTile,
              styles.quickActionTileAmber,
              pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] },
            ]}
          >
            <View style={[styles.quickActionIconTile, { backgroundColor: '#D97706' }]}>
              <LockKey size={17} color="#FFFFFF" weight="bold" />
            </View>
            <Text style={[styles.quickActionTitle, { color: '#78350F' }]}>
              Đổi mật khẩu
            </Text>
            <Text style={[styles.quickActionDesc, { color: '#B45309' }]} numberOfLines={1}>
              Bảo mật tài khoản
            </Text>
          </Pressable>
        </Animated.View>

        {/* ─── 4. Phương tiện đã đăng ký (Dải đầu màu theo trạng thái duyệt) ─── */}
        <Animated.View entering={FadeInDown.duration(380).delay(130)} style={styles.vehicleCard}>
          <LinearGradient
            colors={vehicleBandTheme.gradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.vehicleHeaderBand}
          >
            <View style={styles.vehicleBandOrb} pointerEvents="none" />
            <View style={styles.vehicleBandLeft}>
              <View style={styles.vehicleBandIconGlass}>
                <Car size={16} color="#FFFFFF" weight="fill" />
              </View>
              <Text style={styles.vehicleBandTitle}>Phương tiện đã đăng ký</Text>
            </View>

            <View style={styles.vehicleBandStatusPill}>
              {vehicleBandTheme.statusType === 'PENDING' ? (
                <Clock size={12} color="#FFFFFF" weight="fill" />
              ) : vehicleBandTheme.statusType === 'REJECTED' ? (
                <XCircle size={12} color="#FFFFFF" weight="fill" />
              ) : (
                <CheckCircle size={12} color="#FFFFFF" weight="fill" />
              )}
              <Text style={styles.vehicleBandStatusText}>{vehicleBandTheme.label}</Text>
            </View>
          </LinearGradient>

          <View style={styles.vehicleCardBody}>
            {/* Cảnh báo chờ duyệt / từ chối */}
            {vehicle?.verificationStatus === 'PENDING' && (
              <View style={styles.vehiclePendingNotice}>
                <WarningCircle size={17} color="#D97706" weight="fill" />
                <Text style={styles.vehiclePendingNoticeText}>
                  Thông tin xe mới đã gửi và đang chờ SmartRide kiểm duyệt hồ sơ.
                </Text>
              </View>
            )}

            {vehicle?.verificationStatus === 'REJECTED' && (
              <View style={styles.vehicleRejectedNotice}>
                <XCircle size={17} color="#DC2626" weight="fill" />
                <Text style={styles.vehicleRejectedNoticeText}>
                  {vehicle.rejectionReason ||
                    'Thông tin xe chưa đạt yêu cầu. Vui lòng cập nhật lại và gửi duyệt.'}
                </Text>
              </View>
            )}

            {/* Tên xe + Biển số đóng khung */}
            <View style={styles.vehicleMainRow}>
              <Text style={styles.vehicleModelName} numberOfLines={1}>
                {vehicleTitle}
              </Text>
              <View style={styles.licensePlatePill}>
                <Text style={styles.licensePlateText}>{vehiclePlate}</Text>
              </View>
            </View>

            {/* 3 chip thông số xe đa sắc */}
            <View style={styles.vehicleSpecsRow}>
              <View style={[styles.vehicleSpecChip, { backgroundColor: '#E0F2FE' }]}>
                <Text style={[styles.vehicleSpecText, { color: '#0369A1' }]}>
                  Xe {vehicleSeats} chỗ
                </Text>
              </View>
              <View style={[styles.vehicleSpecChip, { backgroundColor: '#EEF2FF' }]}>
                <Text style={[styles.vehicleSpecText, { color: '#4338CA' }]}>
                  Năm SX {vehicleYear}
                </Text>
              </View>
              <View style={[styles.vehicleSpecChip, { backgroundColor: '#ECFDF5' }]}>
                <Text style={[styles.vehicleSpecText, { color: '#047857' }]} numberOfLines={1}>
                  {vehicleColor}
                </Text>
              </View>
            </View>

            {/* Nút chỉnh sửa xe */}
            <Pressable
              onPress={handleOpenEditVehicle}
              style={({ pressed }) => [
                styles.editVehicleBtn,
                pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] },
              ]}
            >
              <PencilSimpleLine size={16} color="#047857" weight="bold" />
              <Text style={styles.editVehicleBtnText}>Chỉnh sửa thông tin xe</Text>
            </Pressable>
          </View>
        </Animated.View>

        {/* ─── 5. Hồ sơ & Giấy tờ lái xe (100% động từ DB) ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(170)} style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleRow}>
              <LinearGradient
                colors={['#4F46E5', '#6366F1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.sectionIconTile}
              >
                <ShieldCheck size={15} color="#FFFFFF" weight="fill" />
              </LinearGradient>
              <Text style={styles.sectionTitle}>Hồ sơ & Giấy tờ</Text>
            </View>

            <View style={styles.docsCountPill}>
              <Text style={styles.docsCountText}>
                {approvedDocsCount}/{documents.length || 0} Đã duyệt
              </Text>
            </View>
          </View>

          <View style={styles.adminIntakeNoticeBox}>
            <ShieldCheck size={16} color="#047857" weight="fill" />
            <Text style={styles.adminIntakeNoticeText}>
              Giấy tờ đã xác thực tại trung tâm SmartRide. Chạm vào từng mục để xem ảnh bản số hoá.
            </Text>
          </View>

          <View style={styles.docList}>
            {isLoadingDocs && documents.length === 0 ? (
              <View style={styles.docEmptyBox}>
                <ActivityIndicator size="small" color={BRAND_COLOR} />
                <Text style={styles.docEmptyText}>Đang tải hồ sơ giấy tờ...</Text>
              </View>
            ) : documents.length > 0 ? (
              documents.map((doc) => {
                const isApproved = doc.status === 'APPROVED';
                const isPending = doc.status === 'PENDING';

                const rowTheme = isApproved
                  ? {
                      bg: '#F2FDF8',
                      border: '#BBF7D0',
                      iconBg: '#D1FAE5',
                      iconColor: '#059669',
                    }
                  : isPending
                  ? {
                      bg: '#FFFBEB',
                      border: '#FDE68A',
                      iconBg: '#FEF3C7',
                      iconColor: '#D97706',
                    }
                  : {
                      bg: '#FEF2F2',
                      border: '#FECACA',
                      iconBg: '#FEE2E2',
                      iconColor: '#DC2626',
                    };

                return (
                  <Pressable
                    key={doc.id}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSelectedDoc(doc);
                    }}
                    style={({ pressed }) => [
                      styles.docRow,
                      {
                        backgroundColor: rowTheme.bg,
                        borderColor: rowTheme.border,
                      },
                      pressed && { opacity: 0.82, transform: [{ scale: 0.99 }] },
                    ]}
                  >
                    <View style={[styles.docIconBox, { backgroundColor: rowTheme.iconBg }]}>
                      <FileText size={17} color={rowTheme.iconColor} weight="fill" />
                    </View>

                    <View style={{ flex: 1, paddingRight: 4 }}>
                      <Text style={styles.docTitle} numberOfLines={1}>
                        {getDocumentLabel(doc.documentType)}
                      </Text>
                      <Text style={styles.docSub} numberOfLines={1}>
                        Số: {doc.documentNumber} ·{' '}
                        {doc.expiryDate ? `HSD ${formatDateVN(doc.expiryDate)}` : 'Không thời hạn'}
                      </Text>
                    </View>

                    {isApproved ? (
                      <View style={styles.docBadgeApproved}>
                        <CheckCircle size={12} color="#059669" weight="fill" />
                        <Text style={styles.docBadgeTextApproved}>Đã duyệt</Text>
                      </View>
                    ) : isPending ? (
                      <View style={styles.docBadgePending}>
                        <Clock size={12} color="#D97706" weight="fill" />
                        <Text style={styles.docBadgeTextPending}>Chờ duyệt</Text>
                      </View>
                    ) : (
                      <View style={styles.docBadgeRejected}>
                        <XCircle size={12} color="#DC2626" weight="fill" />
                        <Text style={styles.docBadgeTextRejected}>Từ chối</Text>
                      </View>
                    )}

                    <CaretRight size={14} color={Colors.neutral[400]} weight="bold" />
                  </Pressable>
                );
              })
            ) : (
              <View style={styles.docEmptyBox}>
                <FileText size={22} color="#64748B" weight="duotone" />
                <Text style={styles.docEmptyText}>
                  Chưa có giấy tờ nào được lưu trữ trên hồ sơ.
                </Text>
              </View>
            )}
          </View>
        </Animated.View>

        {/* ─── 6. Cài đặt nhận chuyến ─── */}
        <Animated.View entering={FadeInDown.duration(420).delay(210)} style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleRow}>
              <LinearGradient
                colors={['#0284C7', '#0EA5E9']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.sectionIconTile}
              >
                <Gear size={15} color="#FFFFFF" weight="fill" />
              </LinearGradient>
              <Text style={styles.sectionTitle}>Cài đặt nhận chuyến</Text>
            </View>
          </View>

          <View style={styles.settingRow}>
            <View style={[styles.settingIconBox, { backgroundColor: '#ECFDF5' }]}>
              <Lightning size={16} color="#059669" weight="fill" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Tự động nhận ghép chuyến</Text>
              <Text style={styles.settingDesc}>
                Nhận ngay yêu cầu khi khách đặt trùng tuyến di chuyển
              </Text>
            </View>
            <Switch
              value={autoAccept}
              onValueChange={(val) => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setAutoAccept(val);
              }}
              trackColor={{ false: '#CBD5E1', true: '#10B981' }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.settingDivider} />

          <View style={styles.settingRow}>
            <View style={[styles.settingIconBox, { backgroundColor: '#FEF3C7' }]}>
              <BellRinging size={16} color="#D97706" weight="fill" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Chuông báo cuốc xe mới</Text>
              <Text style={styles.settingDesc}>
                Phát âm thanh rõ khi có hành khách đặt chỗ mới
              </Text>
            </View>
            <Switch
              value={soundAlerts}
              onValueChange={(val) => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setSoundAlerts(val);
              }}
              trackColor={{ false: '#CBD5E1', true: '#10B981' }}
              thumbColor="#FFFFFF"
            />
          </View>
        </Animated.View>

        {/* ─── 7. Hỗ trợ đối tác 24/7 (Thẻ Xanh lam dịu) ─── */}
        <Animated.View entering={FadeInDown.duration(440).delay(240)}>
          <Pressable
            onPress={handleCallSupport}
            style={({ pressed }) => [
              styles.supportCard,
              pressed && { opacity: 0.88, transform: [{ scale: 0.985 }] },
            ]}
          >
            <View style={styles.supportIconBox}>
              <Headset size={20} color="#FFFFFF" weight="fill" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.supportTitle}>Tổng đài hỗ trợ Tài xế 24/7</Text>
              <Text style={styles.supportSub}>Hotline: 1900 6868 · Miễn phí cuộc gọi</Text>
            </View>
            <CaretRight size={17} color="#1D4ED8" weight="bold" />
          </Pressable>
        </Animated.View>

        {/* ─── 8. Đăng xuất tài khoản ─── */}
        <Animated.View entering={FadeInDown.duration(460).delay(270)}>
          <Pressable
            onPress={handleLogout}
            style={({ pressed }) => [
              styles.logoutBtn,
              pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] },
            ]}
          >
            <SignOut size={19} color="#DC2626" weight="bold" />
            <Text style={styles.logoutBtnText}>Đăng xuất tài khoản</Text>
          </Pressable>
        </Animated.View>

        <Text style={styles.versionText}>SmartRide Driver v2.4.0 · Build 2026.10</Text>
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
            <View style={styles.modalHandle} />
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Chỉnh sửa phương tiện</Text>
                <Text style={styles.modalSubtitle}>Cập nhật thông tin xe & gửi duyệt lại</Text>
              </View>
              <Pressable
                onPress={() => !isSavingVehicle && setIsEditVehicleModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={19} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            <View style={styles.modalWarningBox}>
              <WarningCircle size={18} color="#D97706" weight="fill" />
              <Text style={styles.modalWarningText}>
                Lưu ý: Sau khi gửi form, phương tiện sẽ chuyển sang trạng thái{' '}
                <Text style={{ fontFamily: FontFamily.bold, color: '#B45309' }}>
                  &quot;Chờ duyệt&quot;
                </Text>{' '}
                để Ban Quản Trị SmartRide xác thực biển số và hồ sơ xe.
              </Text>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.formScrollContent}
            >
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
                          color={isSelected ? '#047857' : Colors.neutral[500]}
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
                style={[styles.modalSubmitBtnWrap, isSavingVehicle && { opacity: 0.7 }]}
              >
                <LinearGradient
                  colors={['#009EFD', '#00C896']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.modalSubmitGradient}
                >
                  {isSavingVehicle ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Lưu & Gửi duyệt</Text>
                  )}
                </LinearGradient>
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
            <View style={styles.modalHandle} />
            <View style={styles.modalHeaderRow}>
              <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                <Text style={styles.modalTitle}>
                  {selectedDoc ? getDocumentLabel(selectedDoc.documentType) : ''}
                </Text>
                <Text style={styles.modalSubtitle}>
                  Số hiệu:{' '}
                  <Text style={{ fontFamily: FontFamily.bold, color: Colors.neutral[900] }}>
                    {selectedDoc?.documentNumber}
                  </Text>
                </Text>
              </View>
              <Pressable onPress={() => setSelectedDoc(null)} style={styles.modalCloseBtn}>
                <X size={19} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            <View style={styles.docDetailStatusRow}>
              {selectedDoc?.status === 'APPROVED' ? (
                <View style={styles.docBadgeApprovedLarge}>
                  <CheckCircle size={16} color="#059669" weight="fill" />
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
                  <XCircle size={16} color="#DC2626" weight="fill" />
                  <Text style={styles.docBadgeTextRejectedLarge}>
                    {selectedDoc?.rejectionReason || 'Bị từ chối phê duyệt'}
                  </Text>
                </View>
              )}
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>
              <View>
                <View style={styles.photoHeaderRow}>
                  <ImageIcon size={16} color="#334155" weight="bold" />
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

              <View>
                <View style={styles.photoHeaderRow}>
                  <ImageIcon size={16} color="#334155" weight="bold" />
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

              <View style={styles.docMetaBox}>
                <View style={styles.docMetaRow}>
                  <Text style={styles.docMetaLabel}>Hạn sử dụng giấy tờ</Text>
                  <Text style={styles.docMetaValue}>
                    {selectedDoc ? formatDateVN(selectedDoc.expiryDate) : '---'}
                  </Text>
                </View>
                {selectedDoc?.verifiedAt && (
                  <View style={styles.docMetaRow}>
                    <Text style={styles.docMetaLabel}>Ngày duyệt</Text>
                    <Text style={styles.docMetaValue}>
                      {formatDateVN(selectedDoc.verifiedAt)}
                    </Text>
                  </View>
                )}
              </View>
            </ScrollView>

            <Pressable onPress={() => setSelectedDoc(null)} style={styles.docCloseFullBtnWrap}>
              <LinearGradient
                colors={['#009EFD', '#00C896']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.docCloseFullBtn}
              >
                <Text style={styles.docCloseFullBtnText}>Đóng</Text>
              </LinearGradient>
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
            <View style={styles.modalHandle} />
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Chỉnh sửa hồ sơ tài xế</Text>
                <Text style={styles.modalSubtitle}>Cập nhật thông tin cá nhân của bạn</Text>
              </View>
              <Pressable
                onPress={() => !isSavingProfile && setIsEditProfileModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={19} color={Colors.neutral[600]} weight="bold" />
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
                style={[styles.modalSubmitBtnWrap, isSavingProfile && { opacity: 0.7 }]}
              >
                <LinearGradient
                  colors={['#009EFD', '#00C896']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.modalSubmitGradient}
                >
                  {isSavingProfile ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Lưu thay đổi</Text>
                  )}
                </LinearGradient>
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
            <View style={styles.modalHandle} />
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Xác thực email mới</Text>
                <Text style={styles.modalSubtitle}>Nhập mã xác thực để kích hoạt email</Text>
              </View>
              <Pressable
                onPress={() => !isVerifyingOtp && setIsOtpModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={19} color={Colors.neutral[600]} weight="bold" />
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
                style={[styles.modalSubmitBtnWrap, isVerifyingOtp && { opacity: 0.7 }]}
              >
                <LinearGradient
                  colors={['#009EFD', '#00C896']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.modalSubmitGradient}
                >
                  {isVerifyingOtp ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Xác nhận OTP</Text>
                  )}
                </LinearGradient>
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
            <View style={styles.modalHandle} />
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Đổi mật khẩu</Text>
                <Text style={styles.modalSubtitle}>Bảo mật tài khoản tài xế</Text>
              </View>
              <Pressable
                onPress={() => !isChangingPassword && setIsChangePasswordModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={19} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.formScrollContent}
            >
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
                style={[styles.modalSubmitBtnWrap, isChangingPassword && { opacity: 0.7 }]}
              >
                <LinearGradient
                  colors={['#009EFD', '#00C896']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.modalSubmitGradient}
                >
                  {isChangingPassword ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Lưu mật khẩu</Text>
                  )}
                </LinearGradient>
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
    backgroundColor: SCREEN_BG,
  },

  // ── Header Gradient Cyan -> Emerald bo góc ──
  heroHeader: {
    paddingHorizontal: Spacing.base,
    paddingBottom: 46,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
    shadowColor: '#0077B6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 6,
  },
  headerOrbLarge: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    top: -68,
    right: -48,
  },
  headerOrbSmall: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    bottom: -36,
    left: -26,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Thông tin đối tác trong Header
  heroIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarPressable: {
    position: 'relative',
  },
  avatar: {
    width: 70,
    height: 70,
    borderRadius: 35,
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.9)',
  },
  avatarLoading: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallback: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontFamily: FontFamily.bold,
    fontSize: 28,
    color: '#FFFFFF',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: -1,
    right: -1,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 4,
    elevation: 3,
  },
  heroInfoCol: {
    flex: 1,
    gap: 4,
  },
  driverName: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  vipGlassPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  vipGlassText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  contactInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  contactInlineText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: 'rgba(255, 255, 255, 0.94)',
    flexShrink: 1,
  },

  // ── Nội dung cuộn gối lên Header ──
  scrollOverlap: {
    flex: 1,
    marginTop: -28,
  },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    gap: 14,
  },

  // ── 1. Dải 3 thẻ KPI Gradient đa sắc ──
  kpiRow: {
    flexDirection: 'row',
    gap: 9,
  },
  kpiCard: {
    flex: 1,
    borderRadius: 18,
    paddingVertical: 13,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 4,
  },
  kpiOrb: {
    position: 'absolute',
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    right: -18,
    top: -18,
  },
  kpiValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  kpiValue: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  kpiLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.92)',
  },

  // ── 2. Chế độ Hành khách (Gradient Teal -> Ocean) ──
  switchModeWrap: {
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#0F766E',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4,
  },
  switchModeGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    overflow: 'hidden',
  },
  switchOrb: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    right: -24,
    top: -36,
  },
  switchIconGlass: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  switchModeTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  switchModeSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 2,
  },
  switchArrowGlass: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── 3. Hai thẻ Thao tác nhanh đa sắc ──
  quickActionGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  quickActionTile: {
    flex: 1,
    borderRadius: 18,
    padding: 13,
    borderWidth: 1,
    gap: 6,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  quickActionTileSky: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
  },
  quickActionTileAmber: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  quickActionIconTile: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  quickActionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
  },
  quickActionDesc: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
  },

  // ── 4. Phương tiện đã đăng ký ──
  vehicleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E5EEF0',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  vehicleHeaderBand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    overflow: 'hidden',
  },
  vehicleBandOrb: {
    position: 'absolute',
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    right: -20,
    top: -30,
  },
  vehicleBandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  vehicleBandIconGlass: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehicleBandTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#FFFFFF',
  },
  vehicleBandStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  vehicleBandStatusText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#FFFFFF',
  },
  vehicleCardBody: {
    padding: 14,
    gap: 12,
  },
  vehiclePendingNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  vehiclePendingNoticeText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#92400E',
    lineHeight: 17,
  },
  vehicleRejectedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  vehicleRejectedNoticeText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#B91C1C',
    lineHeight: 17,
  },
  vehicleMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  vehicleModelName: {
    flex: 1,
    fontFamily: FontFamily.bold,
    fontSize: 16.5,
    color: '#0F172A',
  },
  licensePlatePill: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#334155',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
  },
  licensePlateText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#0F172A',
    letterSpacing: 0.7,
  },
  vehicleSpecsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  vehicleSpecChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  vehicleSpecText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
  },
  editVehicleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 13,
    paddingVertical: 11,
  },
  editVehicleBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#047857',
  },

  // ── 5 & 6. Thẻ Section chung ──
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E5EEF0',
    gap: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  sectionIconTile: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: '#0F172A',
  },
  docsCountPill: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  docsCountText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#065F46',
  },
  adminIntakeNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 13,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  adminIntakeNoticeText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#065F46',
    lineHeight: 17,
  },
  docList: {
    gap: 9,
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 11,
  },
  docIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  docTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#0F172A',
  },
  docSub: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#475569',
    marginTop: 2,
  },
  docBadgeApproved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: Radius.full,
  },
  docBadgeTextApproved: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#047857',
  },
  docBadgePending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FCD34D',
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: Radius.full,
  },
  docBadgeTextPending: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#B45309',
  },
  docBadgeRejected: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: Radius.full,
  },
  docBadgeTextRejected: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#B91C1C',
  },
  docEmptyBox: {
    paddingVertical: 18,
    alignItems: 'center',
    gap: 6,
  },
  docEmptyText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
  },

  // Cài đặt nhận chuyến
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  settingIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  settingLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  settingDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 16,
  },
  settingDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },

  // ── 7. Hỗ trợ đối tác ──
  supportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 20,
    padding: 14,
  },
  supportIconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  supportTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#1E3A8A',
  },
  supportSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#1D4ED8',
    marginTop: 2,
  },

  // ── 8. Đăng xuất ──
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 18,
    paddingVertical: 14,
  },
  logoutBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#DC2626',
  },
  versionText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 2,
  },

  // ══════════════════════════════════════════════════
  // ── MODALS (Chỉnh sửa hồ sơ, OTP, Đổi MK, Xe, Giấy tờ) ──
  // ══════════════════════════════════════════════════
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
  },
  modalSheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: Spacing.lg,
    paddingTop: 10,
    maxHeight: '90%',
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: '#0F172A',
  },
  modalSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalWarningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  modalWarningText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#92400E',
    lineHeight: 17,
  },
  formScrollContent: {
    gap: 14,
    paddingBottom: 12,
  },
  formGroup: {
    gap: 6,
  },
  formRow: {
    flexDirection: 'row',
    gap: 10,
  },
  formLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: '#1E293B',
  },
  formInput: {
    height: 46,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    fontFamily: FontFamily.medium,
    fontSize: 14,
    color: '#0F172A',
  },
  inputHelp: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  pillRow: {
    marginTop: 4,
  },
  brandPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginRight: 7,
  },
  brandPillActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  brandPillText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#475569',
  },
  brandPillTextActive: {
    fontFamily: FontFamily.bold,
    color: '#047857',
  },
  seatOptionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  seatOptionBox: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  seatOptionBoxActive: {
    borderColor: '#10B981',
    backgroundColor: '#ECFDF5',
  },
  seatOptionText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#475569',
  },
  seatOptionTextActive: {
    fontFamily: FontFamily.bold,
    color: '#047857',
  },
  modalActionRow: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  modalCancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#475569',
  },
  modalSubmitBtnWrap: {
    flex: 1.5,
    borderRadius: 14,
    overflow: 'hidden',
  },
  modalSubmitGradient: {
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#FFFFFF',
  },

  // Document Preview Modal
  docPreviewSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: Spacing.lg,
    paddingTop: 10,
    maxHeight: '88%',
  },
  docDetailStatusRow: {
    marginBottom: 14,
  },
  docBadgeApprovedLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  docBadgeTextApprovedLarge: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#047857',
    flex: 1,
  },
  docBadgePendingLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  docBadgeTextPendingLarge: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#B45309',
    flex: 1,
  },
  docBadgeRejectedLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  docBadgeTextRejectedLarge: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#B91C1C',
    flex: 1,
  },
  photoHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  photoHeaderTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#1E293B',
  },
  docPhotoBox: {
    width: '100%',
    height: 190,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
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
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#94A3B8',
  },
  docMetaBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  docMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  docMetaLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#64748B',
  },
  docMetaValue: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#0F172A',
  },
  docCloseFullBtnWrap: {
    marginTop: 14,
    borderRadius: 14,
    overflow: 'hidden',
  },
  docCloseFullBtn: {
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docCloseFullBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#FFFFFF',
  },

  // OTP & Password Inputs
  otpDescription: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: '#475569',
    textAlign: 'center',
  },
  otpEmailHighlight: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#047857',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  otpInput: {
    fontSize: 22,
    fontFamily: FontFamily.bold,
    letterSpacing: 8,
    height: 52,
  },
  resendBtn: {
    alignSelf: 'center',
    marginTop: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  resendBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#0284C7',
  },
  passwordInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    paddingLeft: 14,
    paddingRight: 8,
  },
  passwordInputField: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 14,
    color: '#0F172A',
  },
  eyeBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
