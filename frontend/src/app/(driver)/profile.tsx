/**
 * SmartRide — Driver Profile Screen (Tài khoản & Phương tiện)
 *
 * Màn hình quản lý hồ sơ & cài đặt đối tác tài xế:
 * - Chỉnh sửa thông tin cá nhân: Họ tên, Giới tính, Ngày sinh, Đổi Avatar
 * - Quản lý xe: Hãng, Model, Biển số, Màu, Số chỗ, Năm SX, Tải ảnh trước/sau xe
 * - Quản lý giấy tờ: Giấy phép lái xe (GPLX), HSD, Tải ảnh 2 mặt chuẩn bảo mật PII
 * - Xem trạng thái thẩm định thực tế (ĐÃ DUYỆT, CHỜ DUYỆT, CẦN BỔ SUNG)
 * - Tự động nhận chuyến, chuông cảnh báo
 * - Chuyển sang chế độ Hành khách & Đăng xuất
 */

import React, { useState, useEffect } from 'react';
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
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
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
  PencilSimple,
  Camera,
  UploadSimple,
  X,
  Image as ImageIcon,
  Check,
  WarningCircle,
  CalendarBlank,
  User as UserIcon,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import Toast from 'react-native-toast-message';

import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  useDriverProfileQuery,
  useUpdateDriverVehicleMutation,
  useUpdateDriverDocumentMutation,
} from '@/services/driverService';
import { useUpdateProfileMutation } from '@/services/userService';
import { useUploadPublicImage, useUploadSecureDocument } from '@/services/uploadService';
import { API_CONFIG } from '@/constants/config';
import {
  getDriverVehicle,
  getDriverStats,
  type DriverVehicle,
  type DriverStats,
} from '@/services/mockDriverService';

export default function DriverProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, updateUser, logout } = useAuthStore();

  // Queries & Mutations
  const { data: realDriverProfile, refetch: refetchProfile } = useDriverProfileQuery();
  const updateProfileMutation = useUpdateProfileMutation();
  const updateVehicleMutation = useUpdateDriverVehicleMutation();
  const updateDocumentMutation = useUpdateDriverDocumentMutation();
  const uploadPublicMutation = useUploadPublicImage();
  const uploadSecureMutation = useUploadSecureDocument();

  // Settings State
  const [autoAccept, setAutoAccept] = useState(true);
  const [soundAlerts, setSoundAlerts] = useState(true);

  // Modals Visibility
  const [isEditProfileVisible, setIsEditProfileVisible] = useState(false);
  const [isEditVehicleVisible, setIsEditVehicleVisible] = useState(false);
  const [isEditDocVisible, setIsEditDocVisible] = useState(false);

  // Uploading state indicator
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  // Form State: Thông tin cá nhân
  const [fullname, setFullname] = useState(user?.fullname || '');
  const [gender, setGender] = useState<'MALE' | 'FEMALE' | 'OTHER'>(
    (user?.gender as 'MALE' | 'FEMALE' | 'OTHER') || 'MALE'
  );
  const [dateOfBirth, setDateOfBirth] = useState(
    user?.dateOfBirth ? user.dateOfBirth.substring(0, 10) : '1990-01-01'
  );

  // Form State: Phương tiện xe
  const primaryVehicle = realDriverProfile?.vehicles?.[0];
  const [brand, setBrand] = useState(primaryVehicle?.brand || 'Toyota');
  const [model, setModel] = useState(primaryVehicle?.model || 'Innova Cross');
  const [licensePlate, setLicensePlate] = useState(primaryVehicle?.licensePlate || '43A-123.45');
  const [color, setColor] = useState(primaryVehicle?.color || 'Trắng ngọc trai');
  const [seatCapacity, setSeatCapacity] = useState(String(primaryVehicle?.seatCapacity || 7));
  const [manufactureYear, setManufactureYear] = useState(String(primaryVehicle?.manufactureYear || 2023));
  const [photoFrontUrl, setPhotoFrontUrl] = useState<string | null>(primaryVehicle?.photoFrontUrl || null);
  const [photoBackUrl, setPhotoBackUrl] = useState<string | null>(primaryVehicle?.photoBackUrl || null);

  // Form State: Giấy tờ GPLX
  const gplxDoc = realDriverProfile?.documents?.find((d) => d.documentType === 'DRIVER_LICENSE');
  const [gplxNumber, setGplxNumber] = useState(gplxDoc?.documentNumber || '790182948210');
  const [gplxExpiry, setGplxExpiry] = useState(
    gplxDoc?.expiryDate ? gplxDoc.expiryDate.substring(0, 10) : '2028-12-31'
  );
  const [gplxFrontUrl, setGplxFrontUrl] = useState<string | null>(gplxDoc?.imageFrontUrl || null);
  const [gplxBackUrl, setGplxBackUrl] = useState<string | null>(gplxDoc?.imageBackUrl || null);

  // Stats fallback
  const [stats, setStats] = useState<DriverStats | null>(null);

  // Synchronize when data loads
  useEffect(() => {
    if (user) {
      setFullname(user.fullname || '');
      if (user.gender) setGender(user.gender as 'MALE' | 'FEMALE' | 'OTHER');
      if (user.dateOfBirth) setDateOfBirth(user.dateOfBirth.substring(0, 10));
    }
  }, [user]);

  useEffect(() => {
    if (realDriverProfile) {
      if (realDriverProfile.vehicles && realDriverProfile.vehicles.length > 0) {
        const v = realDriverProfile.vehicles[0];
        setBrand(v.brand);
        setModel(v.model);
        setLicensePlate(v.licensePlate);
        setColor(v.color);
        setSeatCapacity(String(v.seatCapacity));
        setManufactureYear(String(v.manufactureYear));
        setPhotoFrontUrl(v.photoFrontUrl || null);
        setPhotoBackUrl(v.photoBackUrl || null);
      }
      const doc = realDriverProfile.documents?.find((d) => d.documentType === 'DRIVER_LICENSE');
      if (doc) {
        setGplxNumber(doc.documentNumber);
        if (doc.expiryDate) setGplxExpiry(doc.expiryDate.substring(0, 10));
        setGplxFrontUrl(doc.imageFrontUrl || null);
        setGplxBackUrl(doc.imageBackUrl || null);
      }
      if (realDriverProfile.statistics) {
        setStats({
          todayEarnings: Number(realDriverProfile.statistics.totalEarnings || 0),
          todayTrips: realDriverProfile.statistics.totalTrips,
          rating: 4.95,
          completionRate: realDriverProfile.statistics.completionRate,
          onlineHours: 5.0,
        });
      }
    } else {
      getDriverStats().then(setStats);
    }
  }, [realDriverProfile]);

  // Helper convert media URL
  const getMediaUrl = (url?: string | null) => {
    if (!url) return null;
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('file://')) {
      return url;
    }
    const baseUrl = API_CONFIG.BASE_URL.replace(/\/api\/?$/, '');
    return `${baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
  };

  // Helper chọn ảnh và upload
  const pickAndUpload = async (
    field: 'avatar' | 'vehicleFront' | 'vehicleBack' | 'gplxFront' | 'gplxBack',
    aspect: [number, number] = [4, 3]
  ) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert('Tải ảnh lên', 'Chọn nguồn tải hình ảnh:', [
      {
        text: 'Chụp ảnh mới',
        onPress: async () => {
          const { status } = await ImagePicker.requestCameraPermissionsAsync();
          if (status !== 'granted') {
            Alert.alert('Quyền máy ảnh', 'Vui lòng cho phép quyền máy ảnh để chụp hình.');
            return;
          }
          const res = await ImagePicker.launchCameraAsync({
            allowsEditing: true,
            aspect,
            quality: 0.8,
          });
          if (!res.canceled && res.assets?.[0]?.uri) {
            handleUploadUri(field, res.assets[0].uri);
          }
        },
      },
      {
        text: 'Chọn từ thư viện',
        onPress: async () => {
          const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (status !== 'granted') {
            Alert.alert('Quyền thư viện ảnh', 'Vui lòng cho phép quyền truy cập thư viện ảnh.');
            return;
          }
          const res = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect,
            quality: 0.8,
          });
          if (!res.canceled && res.assets?.[0]?.uri) {
            handleUploadUri(field, res.assets[0].uri);
          }
        },
      },
      { text: 'Hủy', style: 'cancel' },
    ]);
  };

  const handleUploadUri = async (
    field: 'avatar' | 'vehicleFront' | 'vehicleBack' | 'gplxFront' | 'gplxBack',
    uri: string
  ) => {
    setUploadingField(field);
    try {
      if (field === 'avatar') {
        const res = await uploadPublicMutation.mutateAsync({ uri });
        await updateProfileMutation.mutateAsync({ avatarUrl: res.url });
        updateUser({ avatarUrl: res.url });
        Toast.show({
          type: 'success',
          text1: 'Đổi ảnh đại diện thành công',
          text2: 'Ảnh đại diện của bạn đã được cập nhật!',
        });
      } else if (field === 'vehicleFront') {
        const res = await uploadPublicMutation.mutateAsync({ uri });
        setPhotoFrontUrl(res.url);
        if (primaryVehicle?.id) {
          await updateVehicleMutation.mutateAsync({
            vehicleId: primaryVehicle.id,
            photoFrontUrl: res.url,
          });
        }
        Toast.show({
          type: 'success',
          text1: 'Đã tải ảnh mặt trước xe',
          text2: 'Hình ảnh đã lưu trữ vào hồ sơ phương tiện',
        });
      } else if (field === 'vehicleBack') {
        const res = await uploadPublicMutation.mutateAsync({ uri });
        setPhotoBackUrl(res.url);
        if (primaryVehicle?.id) {
          await updateVehicleMutation.mutateAsync({
            vehicleId: primaryVehicle.id,
            photoBackUrl: res.url,
          });
        }
        Toast.show({
          type: 'success',
          text1: 'Đã tải ảnh mặt sau xe',
          text2: 'Hình ảnh đã lưu trữ vào hồ sơ phương tiện',
        });
      } else if (field === 'gplxFront') {
        const res = await uploadSecureMutation.mutateAsync({ uri });
        setGplxFrontUrl(res.url);
        Toast.show({
          type: 'success',
          text1: 'Đã tải ảnh mặt trước GPLX',
          text2: 'Ảnh được lưu trữ mã hóa PII bảo mật an toàn',
        });
      } else if (field === 'gplxBack') {
        const res = await uploadSecureMutation.mutateAsync({ uri });
        setGplxBackUrl(res.url);
        Toast.show({
          type: 'success',
          text1: 'Đã tải ảnh mặt sau GPLX',
          text2: 'Ảnh được lưu trữ mã hóa PII bảo mật an toàn',
        });
      }
    } catch (err) {
      console.error('Lỗi khi tải ảnh:', err);
    } finally {
      setUploadingField(null);
    }
  };

  // Submit Profile Changes
  const handleSaveProfile = async () => {
    if (!fullname.trim()) {
      Alert.alert('Thông báo', 'Họ và tên không được để trống.');
      return;
    }
    try {
      await updateProfileMutation.mutateAsync({
        fullname: fullname.trim(),
        gender,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth).toISOString() : undefined,
      });
      updateUser({
        fullname: fullname.trim(),
        gender,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth).toISOString() : undefined,
      });
      setIsEditProfileVisible(false);
      Toast.show({
        type: 'success',
        text1: 'Cập nhật thành công',
        text2: 'Thông tin cá nhân đã được lưu!',
      });
    } catch (error: any) {
      Alert.alert('Lỗi', error?.response?.data?.message || 'Không thể lưu thông tin');
    }
  };

  // Submit Vehicle Changes
  const handleSaveVehicle = async () => {
    if (!brand.trim() || !model.trim() || !licensePlate.trim()) {
      Alert.alert('Thông báo', 'Vui lòng nhập đầy đủ Hãng xe, Dòng xe và Biển số.');
      return;
    }
    try {
      await updateVehicleMutation.mutateAsync({
        vehicleId: primaryVehicle?.id || 0,
        brand: brand.trim(),
        model: model.trim(),
        licensePlate: licensePlate.trim().toUpperCase(),
        color: color.trim(),
        seatCapacity: Number(seatCapacity) || 4,
        manufactureYear: Number(manufactureYear) || 2023,
        photoFrontUrl: photoFrontUrl || undefined,
        photoBackUrl: photoBackUrl || undefined,
      });
      setIsEditVehicleVisible(false);
      refetchProfile();
    } catch (error: any) {
      Alert.alert('Lỗi', error?.response?.data?.message || 'Không thể cập nhật xe');
    }
  };

  // Submit GPLX Document Changes
  const handleSaveDocument = async () => {
    if (!gplxNumber.trim()) {
      Alert.alert('Thông báo', 'Vui lòng nhập số Giấy phép lái xe.');
      return;
    }
    try {
      await updateDocumentMutation.mutateAsync({
        documentType: 'DRIVER_LICENSE',
        documentNumber: gplxNumber.trim(),
        expiryDate: gplxExpiry ? new Date(gplxExpiry).toISOString() : undefined,
        imageFrontUrl: gplxFrontUrl || undefined,
        imageBackUrl: gplxBackUrl || undefined,
      });
      setIsEditDocVisible(false);
      refetchProfile();
    } catch (error: any) {
      Alert.alert('Lỗi', error?.response?.data?.message || 'Không thể cập nhật GPLX');
    }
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
      ]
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

  // Status GPLX
  const gplxVerificationStatus = gplxDoc?.verification?.status || 'APPROVED';

  return (
    <View style={styles.container}>
      {/* ─── Header ─── */}
      <LinearGradient
        colors={['#E6F9F2', '#F0FBF7', '#F8FAF9']}
        style={[styles.headerGradient, { paddingTop: Math.max(insets.top, 16) }]}
      >
        <View style={styles.headerContent}>
          <View>
            <Text style={styles.headerTitle}>Hồ sơ tài xế</Text>
            <Text style={styles.headerSubtitle}>Thông tin đối tác & xe đăng ký</Text>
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
        {/* ─── Thẻ 1: Thông tin cá nhân ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(50)} style={styles.profileCard}>
          <View style={styles.profileHeaderRow}>
            {/* Avatar & Nút đổi ảnh */}
            <View style={styles.avatarWrapper}>
              {user?.avatarUrl ? (
                <Image
                  source={{ uri: getMediaUrl(user.avatarUrl)! }}
                  style={styles.avatar}
                />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Text style={styles.avatarInitial}>
                    {(user?.fullname || 'TX').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              {uploadingField === 'avatar' ? (
                <View style={styles.avatarLoadingOverlay}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                </View>
              ) : (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => pickAndUpload('avatar', [1, 1])}
                  style={styles.avatarEditBadge}
                >
                  <Camera size={13} color="#FFFFFF" weight="bold" />
                </TouchableOpacity>
              )}
            </View>

            {/* Thông tin Text */}
            <View style={styles.profileTextInfo}>
              <View style={styles.nameRow}>
                <Text style={styles.driverName}>{user?.fullname || 'Nguyễn Văn Tài'}</Text>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => setIsEditProfileVisible(true)}
                  style={styles.editIconBtn}
                >
                  <PencilSimple size={15} color={BRAND_COLOR} weight="bold" />
                  <Text style={styles.editIconText}>Sửa</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.driverPhone}>{user?.account?.phone || '0987 654 321'}</Text>
              <View style={styles.ratingBadgeRow}>
                <View style={styles.ratingPill}>
                  <Star size={13} color="#F59E0B" weight="fill" />
                  <Text style={styles.ratingScore}>{stats?.rating || 4.95}</Text>
                </View>
                <Text style={styles.ratingCount}>• 128 đánh giá</Text>
                <Text style={styles.completionBadge}>• Hoàn thành {stats?.completionRate || 98.5}%</Text>
              </View>
            </View>
          </View>
        </Animated.View>

        {/* ─── Switch Chế độ Hành khách ─── */}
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

        {/* ─── Thẻ 2: Phương tiện & Hình ảnh xe ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(150)} style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleRow}>
              <Car size={20} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.sectionTitle}>Phương tiện đã đăng ký</Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setIsEditVehicleVisible(true)}
              style={styles.sectionActionBtn}
            >
              <PencilSimple size={14} color={BRAND_COLOR} weight="bold" />
              <Text style={styles.sectionActionBtnText}>Sửa xe & ảnh</Text>
            </TouchableOpacity>
          </View>

          {/* Chi tiết thông số xe */}
          <View style={styles.vehicleDetailsBox}>
            <View style={styles.vehicleMainRow}>
              <View style={{ flex: 1, paddingRight: Spacing.sm }}>
                <Text style={styles.vehicleModelName}>
                  {brand} {model}
                </Text>
                <Text style={styles.vehicleTypeTag}>
                  Xe {seatCapacity} chỗ • Năm SX: {manufactureYear} • {color}
                </Text>
              </View>
              <View style={styles.licensePlatePill}>
                <Text style={styles.licensePlateText}>{licensePlate}</Text>
              </View>
            </View>

            {/* Khung ảnh phương tiện (Mặt trước + Mặt sau) */}
            <View style={styles.vehiclePhotosContainer}>
              <Text style={styles.vehiclePhotosLabel}>Hình ảnh phương tiện ngoại quan:</Text>
              <View style={styles.vehiclePhotosGrid}>
                {/* Ảnh mặt trước */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => pickAndUpload('vehicleFront')}
                  style={styles.photoBox}
                >
                  {photoFrontUrl ? (
                    <Image source={{ uri: getMediaUrl(photoFrontUrl)! }} style={styles.photoImg} />
                  ) : (
                    <View style={styles.emptyPhotoBox}>
                      <Camera size={22} color={Colors.neutral[400]} />
                      <Text style={styles.emptyPhotoText}>Ảnh mặt trước</Text>
                    </View>
                  )}
                  {uploadingField === 'vehicleFront' && (
                    <View style={styles.photoLoadingOverlay}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    </View>
                  )}
                  <View style={styles.photoTag}>
                    <Text style={styles.photoTagText}>Mặt trước</Text>
                  </View>
                </TouchableOpacity>

                {/* Ảnh mặt sau */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => pickAndUpload('vehicleBack')}
                  style={styles.photoBox}
                >
                  {photoBackUrl ? (
                    <Image source={{ uri: getMediaUrl(photoBackUrl)! }} style={styles.photoImg} />
                  ) : (
                    <View style={styles.emptyPhotoBox}>
                      <Camera size={22} color={Colors.neutral[400]} />
                      <Text style={styles.emptyPhotoText}>Ảnh sau / thân xe</Text>
                    </View>
                  )}
                  {uploadingField === 'vehicleBack' && (
                    <View style={styles.photoLoadingOverlay}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    </View>
                  )}
                  <View style={styles.photoTag}>
                    <Text style={styles.photoTagText}>Mặt sau</Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Animated.View>

        {/* ─── Thẻ 3: Hồ sơ & Giấy tờ lái xe (GPLX) ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(200)} style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleRow}>
              <ShieldCheck size={20} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.sectionTitle}>Hồ sơ & Giấy tờ lái xe</Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setIsEditDocVisible(true)}
              style={styles.sectionActionBtn}
            >
              <UploadSimple size={14} color={BRAND_COLOR} weight="bold" />
              <Text style={styles.sectionActionBtnText}>Cập nhật GPLX</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.docList}>
            {/* Giấy phép lái xe (GPLX) thực tế */}
            <View style={styles.docRow}>
              <View style={styles.docIconBox}>
                <FileText size={18} color={Colors.neutral[700]} weight="bold" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.docTitle}>Giấy phép lái xe (GPLX)</Text>
                <Text style={styles.docSub}>
                  Số: {gplxNumber} • HSD: {gplxExpiry}
                </Text>
              </View>
              <View
                style={[
                  styles.docBadge,
                  gplxVerificationStatus === 'APPROVED' && styles.docBadgeApproved,
                  gplxVerificationStatus === 'PENDING' && styles.docBadgePending,
                  gplxVerificationStatus === 'REJECTED' && styles.docBadgeRejected,
                ]}
              >
                <Text
                  style={[
                    styles.docBadgeText,
                    gplxVerificationStatus === 'APPROVED' && styles.docBadgeTextApproved,
                    gplxVerificationStatus === 'PENDING' && styles.docBadgeTextPending,
                    gplxVerificationStatus === 'REJECTED' && styles.docBadgeTextRejected,
                  ]}
                >
                  {gplxVerificationStatus === 'APPROVED'
                    ? 'Đã xác minh'
                    : gplxVerificationStatus === 'PENDING'
                    ? 'Chờ duyệt'
                    : 'Cần nộp lại'}
                </Text>
              </View>
            </View>

            {/* Thumbnail preview ảnh GPLX nếu có */}
            {(gplxFrontUrl || gplxBackUrl) && (
              <View style={styles.docPhotosRow}>
                {gplxFrontUrl && (
                  <View style={styles.docThumbItem}>
                    <Image source={{ uri: getMediaUrl(gplxFrontUrl)! }} style={styles.docThumbImg} />
                    <Text style={styles.docThumbLabel}>GPLX Mặt trước</Text>
                  </View>
                )}
                {gplxBackUrl && (
                  <View style={styles.docThumbItem}>
                    <Image source={{ uri: getMediaUrl(gplxBackUrl)! }} style={styles.docThumbImg} />
                    <Text style={styles.docThumbLabel}>GPLX Mặt sau</Text>
                  </View>
                )}
              </View>
            )}

            {/* Các giấy tờ khác theo quy định */}
            {[
              {
                title: 'Đăng ký xe (Cà vẹt)',
                sub: `Biển số: ${licensePlate} • Chính chủ`,
                status: 'APPROVED',
              },
              {
                title: 'Bảo hiểm dân sự bắt buộc',
                sub: 'Bảo hiểm PVI • HSD: 09/2027',
                status: 'APPROVED',
              },
              {
                title: 'Giấy chứng nhận đăng kiểm',
                sub: 'Kinh doanh vận tải • HSD: 06/2026',
                status: 'APPROVED',
              },
            ].map((doc, idx) => (
              <View key={idx} style={styles.docRow}>
                <View style={styles.docIconBox}>
                  <FileText size={18} color={Colors.neutral[700]} weight="bold" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.docTitle}>{doc.title}</Text>
                  <Text style={styles.docSub}>{doc.sub}</Text>
                </View>
                <View style={[styles.docBadge, styles.docBadgeApproved]}>
                  <Text style={[styles.docBadgeText, styles.docBadgeTextApproved]}>Đã xác minh</Text>
                </View>
              </View>
            ))}
          </View>
        </Animated.View>

        {/* ─── Cài đặt nhận chuyến ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(250)} style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleRow}>
              <Gear size={20} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.sectionTitle}>Cài đặt nhận chuyến</Text>
            </View>
          </View>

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

        {/* ─── Hỗ trợ 24/7 ─── */}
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

        {/* ─── Nút Đăng xuất ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(350)}>
          <Pressable onPress={handleLogout} style={styles.logoutBtn}>
            <SignOut size={20} color={Colors.error.main} weight="bold" />
            <Text style={styles.logoutBtnText}>Đăng xuất tài khoản</Text>
          </Pressable>
        </Animated.View>

        <Text style={styles.versionText}>SmartRide Driver v2.4.0 • Build 2026.10</Text>
      </ScrollView>

      {/* ══════════════════════════════════════════════════════════════
          MODAL 1: CHỈNH SỬA THÔNG TIN CÁ NHÂN
          ══════════════════════════════════════════════════════════════ */}
      <Modal
        visible={isEditProfileVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsEditProfileVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chỉnh sửa thông tin cá nhân</Text>
              <TouchableOpacity
                onPress={() => setIsEditProfileVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={styles.modalBody}>
              {/* Họ và tên */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Họ và tên *</Text>
                <TextInput
                  value={fullname}
                  onChangeText={setFullname}
                  placeholder="Nhập họ và tên của bạn"
                  style={styles.textInput}
                />
              </View>

              {/* Giới tính */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Giới tính</Text>
                <View style={styles.genderRow}>
                  {[
                    { label: 'Nam', value: 'MALE' },
                    { label: 'Nữ', value: 'FEMALE' },
                    { label: 'Khác', value: 'OTHER' },
                  ].map((g) => (
                    <TouchableOpacity
                      key={g.value}
                      activeOpacity={0.8}
                      onPress={() => setGender(g.value as any)}
                      style={[
                        styles.genderChip,
                        gender === g.value && styles.genderChipSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.genderChipText,
                          gender === g.value && styles.genderChipTextSelected,
                        ]}
                      >
                        {g.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Ngày sinh */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Ngày sinh (YYYY-MM-DD)</Text>
                <TextInput
                  value={dateOfBirth}
                  onChangeText={setDateOfBirth}
                  placeholder="Ví dụ: 1990-05-20"
                  style={styles.textInput}
                />
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                onPress={() => setIsEditProfileVisible(false)}
                style={styles.cancelBtn}
              >
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSaveProfile}
                disabled={updateProfileMutation.isPending}
                style={[styles.saveBtn, updateProfileMutation.isPending && styles.btnDisabled]}
              >
                {updateProfileMutation.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Lưu thay đổi</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ══════════════════════════════════════════════════════════════
          MODAL 2: CHỈNH SỬA PHƯƠNG TIỆN & TẢI ẢNH XE
          ══════════════════════════════════════════════════════════════ */}
      <Modal
        visible={isEditVehicleVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsEditVehicleVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Cập nhật Phương tiện & Ảnh xe</Text>
              <TouchableOpacity
                onPress={() => setIsEditVehicleVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={styles.modalBody}>
              {/* Hãng xe & Dòng xe */}
              <View style={styles.formRow}>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Hãng xe *</Text>
                  <TextInput
                    value={brand}
                    onChangeText={setBrand}
                    placeholder="VD: Toyota"
                    style={styles.textInput}
                  />
                </View>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Dòng xe (Model) *</Text>
                  <TextInput
                    value={model}
                    onChangeText={setModel}
                    placeholder="VD: Innova Cross"
                    style={styles.textInput}
                  />
                </View>
              </View>

              {/* Biển số xe & Màu xe */}
              <View style={styles.formRow}>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Biển số xe *</Text>
                  <TextInput
                    value={licensePlate}
                    onChangeText={setLicensePlate}
                    placeholder="VD: 43A-123.45"
                    autoCapitalize="characters"
                    style={[styles.textInput, { fontFamily: FontFamily.bold }]}
                  />
                </View>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Màu sắc</Text>
                  <TextInput
                    value={color}
                    onChangeText={setColor}
                    placeholder="VD: Trắng"
                    style={styles.textInput}
                  />
                </View>
              </View>

              {/* Số chỗ & Năm sản xuất */}
              <View style={styles.formRow}>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Số chỗ ngồi</Text>
                  <TextInput
                    value={seatCapacity}
                    onChangeText={setSeatCapacity}
                    placeholder="4 hoặc 7"
                    keyboardType="number-pad"
                    style={styles.textInput}
                  />
                </View>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Năm sản xuất</Text>
                  <TextInput
                    value={manufactureYear}
                    onChangeText={setManufactureYear}
                    placeholder="VD: 2023"
                    keyboardType="number-pad"
                    style={styles.textInput}
                  />
                </View>
              </View>

              {/* Tải ảnh xe */}
              <Text style={[styles.inputLabel, { marginTop: Spacing.sm }]}>
                Hình ảnh chụp thực tế của xe:
              </Text>
              <View style={styles.modalPhotosGrid}>
                {/* Ảnh mặt trước */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => pickAndUpload('vehicleFront')}
                  style={styles.modalPhotoBox}
                >
                  {photoFrontUrl ? (
                    <Image source={{ uri: getMediaUrl(photoFrontUrl)! }} style={styles.modalPhotoImg} />
                  ) : (
                    <View style={styles.modalPhotoPlaceholder}>
                      <Camera size={26} color={BRAND_COLOR} />
                      <Text style={styles.modalPhotoPlaceholderText}>Tải ảnh mặt trước</Text>
                    </View>
                  )}
                  {uploadingField === 'vehicleFront' && (
                    <View style={styles.photoLoadingOverlay}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    </View>
                  )}
                  <View style={styles.photoTag}>
                    <Text style={styles.photoTagText}>Ảnh trước xe</Text>
                  </View>
                </TouchableOpacity>

                {/* Ảnh mặt sau */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => pickAndUpload('vehicleBack')}
                  style={styles.modalPhotoBox}
                >
                  {photoBackUrl ? (
                    <Image source={{ uri: getMediaUrl(photoBackUrl)! }} style={styles.modalPhotoImg} />
                  ) : (
                    <View style={styles.modalPhotoPlaceholder}>
                      <Camera size={26} color={BRAND_COLOR} />
                      <Text style={styles.modalPhotoPlaceholderText}>Tải ảnh sau/thân xe</Text>
                    </View>
                  )}
                  {uploadingField === 'vehicleBack' && (
                    <View style={styles.photoLoadingOverlay}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    </View>
                  )}
                  <View style={styles.photoTag}>
                    <Text style={styles.photoTagText}>Ảnh sau xe</Text>
                  </View>
                </TouchableOpacity>
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                onPress={() => setIsEditVehicleVisible(false)}
                style={styles.cancelBtn}
              >
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSaveVehicle}
                disabled={updateVehicleMutation.isPending}
                style={[styles.saveBtn, updateVehicleMutation.isPending && styles.btnDisabled]}
              >
                {updateVehicleMutation.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Lưu phương tiện</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ══════════════════════════════════════════════════════════════
          MODAL 3: CẬP NHẬT GIẤY PHÉP LÁI XE (GPLX) & BẢO MẬT PII
          ══════════════════════════════════════════════════════════════ */}
      <Modal
        visible={isEditDocVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsEditDocVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Cập nhật Giấy phép lái xe</Text>
                <Text style={styles.modalSubTitle}>Bảo mật PII & Thẩm định bởi Admin</Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsEditDocVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={styles.modalBody}>
              {/* Notice PII Security */}
              <View style={styles.piiNoticeBox}>
                <ShieldCheck size={20} color={BRAND_COLOR} weight="fill" />
                <Text style={styles.piiNoticeText}>
                  Hình ảnh GPLX được lưu trữ an toàn trong kho dữ liệu bảo mật, chỉ Quản trị viên
                  SmartRide được cấp quyền xem xét hồ sơ duyệt đối tác.
                </Text>
              </View>

              {/* Số GPLX */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Số Giấy phép lái xe (GPLX) *</Text>
                <TextInput
                  value={gplxNumber}
                  onChangeText={setGplxNumber}
                  placeholder="VD: 790182948210"
                  keyboardType="number-pad"
                  style={[styles.textInput, { fontFamily: FontFamily.bold }]}
                />
              </View>

              {/* Hạn sử dụng */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Ngày hết hạn (YYYY-MM-DD)</Text>
                <TextInput
                  value={gplxExpiry}
                  onChangeText={setGplxExpiry}
                  placeholder="VD: 2028-12-31"
                  style={styles.textInput}
                />
              </View>

              {/* Upload 2 mặt GPLX */}
              <Text style={[styles.inputLabel, { marginTop: Spacing.sm }]}>
                Chụp hoặc tải ảnh 2 mặt GPLX rõ nét:
              </Text>
              <View style={styles.modalPhotosGrid}>
                {/* Mặt trước GPLX */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => pickAndUpload('gplxFront')}
                  style={styles.modalPhotoBox}
                >
                  {gplxFrontUrl ? (
                    <Image source={{ uri: getMediaUrl(gplxFrontUrl)! }} style={styles.modalPhotoImg} />
                  ) : (
                    <View style={styles.modalPhotoPlaceholder}>
                      <UploadSimple size={26} color={BRAND_COLOR} />
                      <Text style={styles.modalPhotoPlaceholderText}>Tải mặt trước GPLX</Text>
                    </View>
                  )}
                  {uploadingField === 'gplxFront' && (
                    <View style={styles.photoLoadingOverlay}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    </View>
                  )}
                  <View style={styles.photoTag}>
                    <Text style={styles.photoTagText}>Mặt trước</Text>
                  </View>
                </TouchableOpacity>

                {/* Mặt sau GPLX */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => pickAndUpload('gplxBack')}
                  style={styles.modalPhotoBox}
                >
                  {gplxBackUrl ? (
                    <Image source={{ uri: getMediaUrl(gplxBackUrl)! }} style={styles.modalPhotoImg} />
                  ) : (
                    <View style={styles.modalPhotoPlaceholder}>
                      <UploadSimple size={26} color={BRAND_COLOR} />
                      <Text style={styles.modalPhotoPlaceholderText}>Tải mặt sau GPLX</Text>
                    </View>
                  )}
                  {uploadingField === 'gplxBack' && (
                    <View style={styles.photoLoadingOverlay}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    </View>
                  )}
                  <View style={styles.photoTag}>
                    <Text style={styles.photoTagText}>Mặt sau</Text>
                  </View>
                </TouchableOpacity>
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                onPress={() => setIsEditDocVisible(false)}
                style={styles.cancelBtn}
              >
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSaveDocument}
                disabled={updateDocumentMutation.isPending}
                style={[
                  styles.saveBtn,
                  updateDocumentMutation.isPending && styles.btnDisabled,
                ]}
              >
                {updateDocumentMutation.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Gửi thẩm định</Text>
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
  avatarEditBadge: {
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
  avatarLoadingOverlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileTextInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  driverName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.lg,
    color: Colors.neutral[900],
  },
  editIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  editIconText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: BRAND_COLOR,
  },
  driverPhone: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  ratingBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  ratingScore: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#B45309',
  },
  ratingCount: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  completionBadge: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: BRAND_COLOR,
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
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.base,
    color: Colors.neutral[900],
  },
  sectionActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  sectionActionBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: BRAND_COLOR,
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
  vehiclePhotosContainer: {
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[200],
  },
  vehiclePhotosLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
    marginBottom: Spacing.xs,
  },
  vehiclePhotosGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  photoBox: {
    flex: 1,
    height: 90,
    borderRadius: Radius.md,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: Colors.neutral[200],
    position: 'relative',
  },
  photoImg: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  emptyPhotoBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: Colors.neutral[300],
    borderRadius: Radius.md,
  },
  emptyPhotoText: {
    fontFamily: FontFamily.medium,
    fontSize: 10,
    color: Colors.neutral[500],
  },
  photoLoadingOverlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoTag: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  photoTagText: {
    fontFamily: FontFamily.medium,
    fontSize: 9,
    color: '#FFFFFF',
  },
  docList: {
    gap: Spacing.sm,
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: 6,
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
  docBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  docBadgeApproved: {
    backgroundColor: Colors.primary[50],
  },
  docBadgePending: {
    backgroundColor: '#FEF3C7',
  },
  docBadgeRejected: {
    backgroundColor: '#FEE2E2',
  },
  docBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
  },
  docBadgeTextApproved: {
    color: BRAND_COLOR,
  },
  docBadgeTextPending: {
    color: '#B45309',
  },
  docBadgeTextRejected: {
    color: Colors.error.main,
  },
  docPhotosRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingLeft: 48,
    paddingVertical: 4,
  },
  docThumbItem: {
    alignItems: 'center',
    gap: 4,
  },
  docThumbImg: {
    width: 72,
    height: 48,
    borderRadius: Radius.xs,
    borderWidth: 1,
    borderColor: Colors.neutral[300],
    backgroundColor: Colors.neutral[100],
  },
  docThumbLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 9,
    color: Colors.neutral[600],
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

  // ─── Modal Styles ───
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    maxHeight: '88%',
    paddingBottom: 24,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.base,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral[100],
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.lg,
    color: Colors.neutral[900],
  },
  modalSubTitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  modalCloseBtn: {
    padding: 6,
    borderRadius: Radius.full,
    backgroundColor: Colors.neutral[100],
  },
  modalBody: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
  },
  inputGroup: {
    marginBottom: Spacing.md,
  },
  inputLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
    marginBottom: 6,
  },
  textInput: {
    height: 46,
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[300],
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontFamily: FontFamily.regular,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  formRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  genderRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  genderChip: {
    flex: 1,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral[100],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  genderChipSelected: {
    backgroundColor: Colors.primary[50],
    borderColor: BRAND_COLOR,
  },
  genderChipText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
  },
  genderChipTextSelected: {
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
  },
  modalPhotosGrid: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: 4,
  },
  modalPhotoBox: {
    flex: 1,
    height: 110,
    borderRadius: Radius.md,
    overflow: 'hidden',
    backgroundColor: Colors.neutral[50],
    borderWidth: 1.5,
    borderColor: Colors.neutral[300],
    position: 'relative',
  },
  modalPhotoImg: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  modalPhotoPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  modalPhotoPlaceholderText: {
    fontFamily: FontFamily.medium,
    fontSize: 10,
    color: Colors.neutral[600],
    textAlign: 'center',
  },
  piiNoticeBox: {
    flexDirection: 'row',
    gap: Spacing.sm,
    backgroundColor: Colors.primary[50],
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.primary[100],
  },
  piiNoticeText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.primary[900],
    lineHeight: 18,
  },
  modalFooter: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
  },
  cancelBtn: {
    flex: 1,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral[100],
  },
  cancelBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.sm,
    color: Colors.neutral[700],
  },
  saveBtn: {
    flex: 2,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
    backgroundColor: BRAND_COLOR,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
});
