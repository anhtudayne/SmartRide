/**
 * SmartRide — Passenger Profile Screen
 *
 * Màn hình quản lý hồ sơ & cài đặt dành cho Hành khách:
 * - Hiển thị Avatar, Họ tên, SĐT, Email
 * - Cho phép chọn ảnh từ thư viện và tải lên qua useUploadPublicImage
 * - Cập nhật thông tin cá nhân (Họ tên, Giới tính, Ngày sinh) qua useUpdateProfileMutation
 * - Chuyển sang chế độ Đối tác Tài xế (nếu tài khoản có role DRIVER)
 * - Đăng xuất an toàn khỏi hệ thống
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import {
  User as UserIcon,
  Phone,
  Envelope,
  Calendar,
  Camera,
  ArrowsLeftRight,
  ClockCounterClockwise,
  SignOut,
  CaretRight,
  ShieldCheck,
  Check,
} from 'phosphor-react-native';
import { Colors, BRAND_COLOR, DARK_BG, TEXT_SECONDARY } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { ScreenWrapper, Button, Input } from '@/components/common';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUserProfileQuery, useUpdateProfileMutation } from '@/services/userService';
import { useUploadPublicImage } from '@/services/uploadService';
import { API_CONFIG } from '@/constants/config';
import { Image } from 'expo-image';

export default function PassengerProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { logout, role } = useAuthStore();

  const { data: profile, isLoading } = useUserProfileQuery();
  const updateMutation = useUpdateProfileMutation();
  const uploadMutation = useUploadPublicImage();

  // Form state
  const [fullname, setFullname] = useState('');
  const [gender, setGender] = useState<'MALE' | 'FEMALE' | 'OTHER'>('MALE');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullname(profile.fullname || '');
      setGender(profile.gender || 'MALE');
      setDateOfBirth(
        profile.dateOfBirth
          ? new Date(profile.dateOfBirth).toISOString().slice(0, 10)
          : '',
      );
    }
  }, [profile]);

  // Chọn ảnh avatar từ thư viện
  const handlePickAvatar = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const permissionResult =
      await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permissionResult.granted) {
      Alert.alert(
        'Yêu cầu quyền truy cập',
        'Vui lòng cấp quyền truy cập thư viện ảnh để thay đổi ảnh đại diện.',
      );
      return;
    }

    const pickerResult = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!pickerResult.canceled && pickerResult.assets[0]) {
      const asset = pickerResult.assets[0];
      try {
        const uploadRes = await uploadMutation.mutateAsync({
          uri: asset.uri,
          type: asset.mimeType,
          name: asset.fileName || 'avatar.jpg',
        });

        // Cập nhật avatarUrl vào profile
        await updateMutation.mutateAsync({
          avatarUrl: uploadRes.url,
        });
      } catch (err) {
        console.error('Lỗi tải avatar:', err);
      }
    }
  };

  // Lưu thông tin chỉnh sửa
  const handleSaveProfile = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await updateMutation.mutateAsync({
      fullname,
      gender,
      dateOfBirth: dateOfBirth || undefined,
    });
    setIsEditing(false);
  };

  const handleLogout = () => {
    Alert.alert('Đăng xuất', 'Bạn có chắc chắn muốn đăng xuất khỏi tài khoản?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đăng xuất',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  if (isLoading) {
    return (
      <ScreenWrapper>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={BRAND_COLOR} />
          <Text style={styles.loadingText}>Đang tải thông tin hồ sơ...</Text>
        </View>
      </ScreenWrapper>
    );
  }

  const backendHost = API_CONFIG.BASE_URL.replace(/\/api\/?$/, '');
  const avatarDisplayUrl = profile?.avatarUrl
    ? profile.avatarUrl.startsWith('http')
      ? profile.avatarUrl
      : `${backendHost}${profile.avatarUrl}`
    : null;

  return (
    <ScreenWrapper>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: insets.bottom + 90 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ─── Profile Header ─── */}
        <View style={styles.headerCard}>
          <View style={styles.avatarWrapper}>
            {avatarDisplayUrl ? (
              <Image source={{ uri: avatarDisplayUrl }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarFallback}>
                <UserIcon size={44} color="#94A3B8" weight="bold" />
              </View>
            )}

            <Pressable
              style={styles.cameraButton}
              onPress={handlePickAvatar}
              disabled={uploadMutation.isPending}
            >
              {uploadMutation.isPending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Camera size={16} color="#fff" weight="bold" />
              )}
            </Pressable>
          </View>

          <Text style={styles.userName}>{profile?.fullname || 'Hành khách'}</Text>
          <Text style={styles.userPhone}>{profile?.account?.phone || ''}</Text>

          <View style={styles.roleBadge}>
            <ShieldCheck size={14} color={BRAND_COLOR} weight="bold" />
            <Text style={styles.roleBadgeText}>Hành khách SmartRide</Text>
          </View>
        </View>

        {/* ─── Thông tin cá nhân ─── */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Thông tin cá nhân</Text>
            {!isEditing ? (
              <Pressable onPress={() => setIsEditing(true)}>
                <Text style={styles.editActionText}>Chỉnh sửa</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => setIsEditing(false)}>
                <Text style={styles.cancelActionText}>Hủy</Text>
              </Pressable>
            )}
          </View>

          {!isEditing ? (
            <View style={styles.infoList}>
              <View style={styles.infoRow}>
                <UserIcon size={18} color={Colors.neutral[500]} />
                <Text style={styles.infoLabel}>Họ và tên</Text>
                <Text style={styles.infoValue}>{profile?.fullname || 'Chưa cập nhật'}</Text>
              </View>

              <View style={styles.infoRow}>
                <Phone size={18} color={Colors.neutral[500]} />
                <Text style={styles.infoLabel}>Số điện thoại</Text>
                <Text style={styles.infoValue}>{profile?.account?.phone || 'Chưa cập nhật'}</Text>
              </View>

              <View style={styles.infoRow}>
                <Envelope size={18} color={Colors.neutral[500]} />
                <Text style={styles.infoLabel}>Email</Text>
                <Text style={styles.infoValue}>{profile?.account?.email || 'Chưa cập nhật'}</Text>
              </View>

              <View style={styles.infoRow}>
                <Calendar size={18} color={Colors.neutral[500]} />
                <Text style={styles.infoLabel}>Giới tính</Text>
                <Text style={styles.infoValue}>
                  {profile?.gender === 'MALE' ? 'Nam' : profile?.gender === 'FEMALE' ? 'Nữ' : 'Khác'}
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.editForm}>
              <Input
                label="Họ và tên"
                value={fullname}
                onChangeText={setFullname}
                placeholder="Nhập họ và tên của bạn"
              />

              <View style={styles.genderSelectGroup}>
                <Text style={styles.inputLabel}>Giới tính</Text>
                <View style={styles.genderButtonsRow}>
                  {(['MALE', 'FEMALE', 'OTHER'] as const).map((g) => (
                    <Pressable
                      key={g}
                      style={[styles.genderButton, gender === g && styles.genderButtonActive]}
                      onPress={() => setGender(g)}
                    >
                      <Text
                        style={[
                          styles.genderButtonText,
                          gender === g && styles.genderButtonTextActive,
                        ]}
                      >
                        {g === 'MALE' ? 'Nam' : g === 'FEMALE' ? 'Nữ' : 'Khác'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <Input
                label="Ngày sinh (YYYY-MM-DD)"
                value={dateOfBirth}
                onChangeText={setDateOfBirth}
                placeholder="Ví dụ: 2000-01-15"
              />

              <Button
                title={updateMutation.isPending ? 'Đang lưu...' : 'Lưu thay đổi'}
                onPress={handleSaveProfile}
                disabled={updateMutation.isPending}
                size="md"
              />
            </View>
          )}
        </View>

        {/* ─── Menu Tiện ích ─── */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Hoạt động & Tài khoản</Text>

          <Pressable
            style={styles.menuRow}
            onPress={() => router.push('/(passenger)/trips')}
          >
            <View style={styles.menuIconBox}>
              <ClockCounterClockwise size={20} color={BRAND_COLOR} weight="bold" />
            </View>
            <Text style={styles.menuTitle}>Lịch sử chuyến đi của tôi</Text>
            <CaretRight size={18} color={Colors.neutral[400]} />
          </Pressable>

          {/* Chuyển chế độ sang Tài xế (nếu có tài khoản Driver) */}
          {role === 'DRIVER' && (
            <Pressable
              style={styles.menuRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                router.replace('/(driver)');
              }}
            >
              <View style={[styles.menuIconBox, { backgroundColor: '#F0FDF4' }]}>
                <ArrowsLeftRight size={20} color="#16A34A" weight="bold" />
              </View>
              <Text style={styles.menuTitle}>Chuyển sang Chế độ Tài xế</Text>
              <CaretRight size={18} color={Colors.neutral[400]} />
            </Pressable>
          )}
        </View>

        {/* ─── Nút Đăng xuất ─── */}
        <Pressable style={styles.logoutButton} onPress={handleLogout}>
          <SignOut size={20} color={Colors.error.main} weight="bold" />
          <Text style={styles.logoutText}>Đăng xuất khỏi tài khoản</Text>
        </Pressable>

      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.base,
    gap: Spacing.lg,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[600],
  },
  headerCard: {
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    ...Shadows.sm,
  },
  avatarWrapper: {
    position: 'relative',
    marginBottom: Spacing.md,
  },
  avatarImage: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: Colors.neutral[100],
  },
  avatarFallback: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraButton: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: BRAND_COLOR,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  userName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    color: DARK_BG,
    marginBottom: 2,
  },
  userPhone: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: TEXT_SECONDARY,
    marginBottom: Spacing.sm,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  roleBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#065F46',
  },
  sectionCard: {
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    ...Shadows.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: DARK_BG,
  },
  editActionText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: BRAND_COLOR,
  },
  cancelActionText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[500],
  },
  infoList: {
    gap: Spacing.md,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  infoLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[500],
    width: 100,
  },
  infoValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: DARK_BG,
    flex: 1,
    textAlign: 'right',
  },
  editForm: {
    gap: Spacing.md,
  },
  inputLabel: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[700],
    marginBottom: 6,
  },
  genderSelectGroup: {
    marginBottom: Spacing.xs,
  },
  genderButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  genderButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
  },
  genderButtonActive: {
    backgroundColor: BRAND_COLOR,
  },
  genderButtonText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[700],
  },
  genderButtonTextActive: {
    color: '#fff',
    fontFamily: FontFamily.bold,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral[100],
    gap: 12,
  },
  menuIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: DARK_BG,
    flex: 1,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    paddingVertical: 14,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: '#FEE2E2',
  },
  logoutText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: Colors.error.main,
  },

});
