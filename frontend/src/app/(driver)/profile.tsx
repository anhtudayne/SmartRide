/**
 * SmartRide — Driver Profile Screen (Tài khoản & Phương tiện)
 *
 * Màn hình quản lý hồ sơ & cài đặt dành cho Tài xế đối tác:
 * - Khớp nghiệp vụ Class Diagram:
 *   + Driver: rating, totalTrips, acceptance_strategy
 *   + Vehicle: brand, model, license_plate, color, seat_capacity, manufacture_year, is_active
 *   + DriverDocument & VerificationRecord: GPLX B2, Đăng ký xe, Đăng kiểm, Bảo hiểm (Trạng thái APPROVED)
 * - Chuyển đổi nhanh sang chế độ Hành khách (Passenger Mode)
 * - Cài đặt ứng dụng: Bản đồ điều hướng, nhận thông báo cuốc
 * - Hỗ trợ đối tác & Đăng xuất
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  Image,
  Switch,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useFocusEffect } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  Car,
  ShieldCheck,
  Star,
  IdentificationBadge,
  FileText,
  ArrowsLeftRight,
  Headset,
  SignOut,
  CaretRight,
  MapPin,
  Bell,
  Gear,
  CheckCircle,
  Clock,
  Sparkle,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  getDriverVehicle,
  getDriverStats,
  type DriverVehicle,
  type DriverStats,
} from '@/services/driverService';

export default function DriverProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout } = useAuthStore();

  const [vehicle, setVehicle] = useState<DriverVehicle | null>(null);
  const [stats, setStats] = useState<DriverStats | null>(null);
  const [autoAccept, setAutoAccept] = useState(true);
  const [soundAlerts, setSoundAlerts] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [v, s] = await Promise.all([getDriverVehicle(), getDriverStats()]);
      setVehicle(v);
      setStats(s);
    } catch (err) {
      console.error('[DriverProfile] Error loading data:', err);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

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
        {/* ─── Driver Profile Card ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(50)} style={styles.profileCard}>
          <View style={styles.profileHeaderRow}>
            {/* Avatar */}
            <View style={styles.avatarWrapper}>
              {user?.avatarUrl ? (
                <Image source={{ uri: user.avatarUrl }} style={styles.avatar} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Text style={styles.avatarInitial}>
                    {(user?.fullname || 'TX').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={styles.verifiedCheckBadge}>
                <CheckCircle size={16} color={BRAND_COLOR} weight="fill" />
              </View>
            </View>

            {/* Info */}
            <View style={styles.profileTextInfo}>
              <View style={styles.nameRow}>
                <Text style={styles.driverName}>{user?.fullname || 'Nguyễn Văn Tài'}</Text>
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
            <View style={styles.statusChip}>
              <View style={styles.statusDot} />
              <Text style={styles.statusChipText}>Đang hoạt động</Text>
            </View>
          </View>

          <View style={styles.vehicleDetailsBox}>
            <View style={styles.vehicleMainRow}>
              <View>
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
          </View>
        </Animated.View>

        {/* ─── Driver Documents & Verification (Class Diagram: DriverDocument) ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(200)} style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleRow}>
              <ShieldCheck size={20} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.sectionTitle}>Hồ sơ & Giấy tờ lái xe</Text>
            </View>
            <Text style={styles.verifiedAllTag}>4/4 Đã duyệt ✓</Text>
          </View>

          <View style={styles.docList}>
            {[
              {
                title: 'Giấy phép lái xe (GPLX B2)',
                sub: 'Số: 790182948210 • HSD: 12/2028',
                status: 'APPROVED',
              },
              {
                title: 'Đăng ký xe (Cà vẹt)',
                sub: `Biển số: ${vehicle?.licensePlate || user?.driver?.vehicles?.[0]?.licensePlate || '76A-123.45'} • Chính chủ`,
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
                <View style={styles.docBadge}>
                  <Text style={styles.docBadgeText}>Đã xác minh</Text>
                </View>
              </View>
            ))}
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
    borderRadius: Radius.lg, // 16px natural radius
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
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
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
  verifiedAllTag: {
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
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  docBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: BRAND_COLOR,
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
});
