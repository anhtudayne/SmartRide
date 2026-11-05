import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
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
} from 'phosphor-react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { useAuthStore } from '@/stores/useAuthStore';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout } = useAuthStore();

  const handleLogout = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Đăng xuất',
      'Bạn có chắc chắn muốn đăng xuất tài khoản Hành khách?',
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

  const displayName = user?.fullname || 'Hành khách SmartRide';
  const displayPhone = user?.account?.phone || 'Chưa cập nhật SĐT';
  const displayEmail = user?.account?.email || 'Chưa cập nhật Email';
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Tài khoản</Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* User Card */}
        <View style={styles.userCard}>
          <LinearGradient
            colors={['#E6F9F2', '#F0FBF7']}
            style={styles.userCardGradient}
          >
            <View style={styles.avatarRow}>
              {user?.avatarUrl ? (
                <Image source={{ uri: user.avatarUrl }} style={styles.avatar} />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarText}>{initial}</Text>
                </View>
              )}
              <View style={styles.userInfo}>
                <Text style={styles.userName} numberOfLines={1}>
                  {displayName}
                </Text>
                <View style={styles.roleBadge}>
                  <Sparkle size={12} color="#008055" weight="fill" />
                  <Text style={styles.roleText}>Hành khách SmartRide</Text>
                </View>
              </View>
            </View>
          </LinearGradient>
        </View>

        {/* Thông tin tài khoản */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Thông tin tài khoản</Text>
          <View style={styles.menuCard}>
            <View style={styles.infoRow}>
              <View style={[styles.iconBox, { backgroundColor: '#E6F9F2' }]}>
                <Phone size={18} color="#008055" weight="bold" />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>Số điện thoại</Text>
                <Text style={styles.infoValue}>{displayPhone}</Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.infoRow}>
              <View style={[styles.iconBox, { backgroundColor: '#EFF6FF' }]}>
                <EnvelopeSimple size={18} color="#2563EB" weight="bold" />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>Email</Text>
                <Text style={styles.infoValue}>{displayEmail}</Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.infoRow}>
              <View style={[styles.iconBox, { backgroundColor: '#FEF3C7' }]}>
                <ShieldCheck size={18} color="#D97706" weight="bold" />
              </View>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>Trạng thái</Text>
                <Text style={[styles.infoValue, { color: '#059669' }]}>Đang hoạt động (Active)</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Nút thao tác nhanh: Đổi sang Driver */}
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

        {/* Nút Đăng xuất chính */}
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAF9',
  },
  header: {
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
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: '#00B37D',
  },
  avatarFallback: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#00B37D',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#00B37D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  avatarText: {
    fontFamily: FontFamily.bold,
    fontSize: 26,
    color: '#FFFFFF',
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
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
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
    marginTop: 8,
  },
  logoutBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#DC2626',
  },
});
