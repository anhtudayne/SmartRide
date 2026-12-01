/**
 * SmartRide — Driver Dashboard (Tab Hoạt động)
 *
 * Bố cục hiện đại, đa sắc hài hoà, khoa học cho Tài xế:
 * 1. Header Gradient Cyan -> Emerald bo góc (Avatar, Tên gọn, Dòng xe + Biển số, Thông báo & Đăng xuất)
 * 2. Thanh trạng thái Trực tuyến / Ngoại tuyến nổi gối lên đường cong Header (hiệu ứng radar xanh)
 * 3. Lưới KPI 2×2 đa sắc (4 thẻ màu riêng biệt: Ngọc lục bảo, Xanh biển, Hổ phách, Tím chàm)
 * 4. Thẻ Chuyến đang chạy / Sắp chạy nổi bật với dải màu trạng thái, tuyến gọn & nút Bắt đầu ngay
 * 5. Lối tắt nhanh 2 thẻ phối màu riêng biệt (Đăng chuyến mới & Ví thu nhập)
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  Switch,
  Image,
  Alert,
  RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  FadeInDown,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSpring,
  Easing,
} from 'react-native-reanimated';
import {
  Wallet,
  Car,
  Star,
  Clock,
  Users,
  PlusCircle,
  NavigationArrow,
  SignOut,
  Bell,
  ArrowRight,
  LockKey,
  CalendarBlank,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { useAuthStore } from '@/stores/useAuthStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import {
  getDriverStats,
  getDriverVehicle,
  getDriverTrips,
  type DriverStats,
  type DriverVehicle,
  type DriverTrip,
} from '@/services/driverService';

const SCREEN_BG = '#F3F7F6';

function sanitizeDriverName(raw?: string | null): string {
  const cleaned = (raw || '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Tài xế SmartRide';
}

function formatShortArrival(trip: DriverTrip): string {
  const iso = trip.targetArrivalTimeIso || trip.estimatedArrivalIso || trip.departureTimeIso;
  if (iso) {
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) {
      try {
        const parts = new Intl.DateTimeFormat('vi-VN', {
          timeZone: 'Asia/Ho_Chi_Minh',
          hour: '2-digit',
          minute: '2-digit',
          day: '2-digit',
          month: '2-digit',
          hour12: false,
        }).formatToParts(d);
        const hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
        const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
        const dd = parts.find((p) => p.type === 'day')?.value ?? '01';
        const MM = parts.find((p) => p.type === 'month')?.value ?? '01';
        return `${hh}:${mm} • ${dd}/${MM}`;
      } catch {
        // fallback below
      }
    }
  }
  return trip.departureTime || '--:--';
}

export default function DriverDashboardScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const { unreadCount, fetchUnreadCount } = useNotificationStore();

  const [isOnline, setIsOnline] = useState(true);
  const [stats, setStats] = useState<DriverStats | null>(null);
  const [vehicle, setVehicle] = useState<DriverVehicle | null>(null);
  const [featuredTrip, setFeaturedTrip] = useState<DriverTrip | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Hiệu ứng nhịp thở cho chấm Trực tuyến
  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(0.7);
  const startBtnScale = useSharedValue(1);

  useEffect(() => {
    if (!isOnline) {
      pulseScale.value = 1;
      pulseOpacity.value = 0;
      return;
    }
    pulseScale.value = withRepeat(
      withTiming(1.9, { duration: 1500, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
    pulseOpacity.value = withRepeat(
      withTiming(0, { duration: 1500, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
  }, [isOnline, pulseScale, pulseOpacity]);

  const pulseRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
    opacity: pulseOpacity.value,
  }));

  const startBtnAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: startBtnScale.value }],
  }));

  const loadData = useCallback(async () => {
    try {
      const [s, v, trips] = await Promise.all([
        getDriverStats(),
        getDriverVehicle(),
        getDriverTrips(),
      ]);
      setStats(s);
      setVehicle(v);
      // Ưu tiên chuyến đang chạy (IN_PROGRESS), sau đó tới chuyến sắp chạy (SCHEDULED)
      const nextTrip =
        trips.find((t) => t.status === 'IN_PROGRESS') ||
        trips.find((t) => t.status === 'SCHEDULED') ||
        null;
      setFeaturedTrip(nextTrip);
    } catch (err) {
      console.error('[DriverDashboard] Error loading data:', err);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
      fetchUnreadCount();
    }, [loadData, fetchUnreadCount]),
  );

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    loadData();
    fetchUnreadCount();
  }, [loadData, fetchUnreadCount]);

  const handleLogout = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Đăng xuất',
      'Bạn có chắc chắn muốn đăng xuất tài khoản Tài xế?',
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Đăng xuất',
          style: 'destructive',
          onPress: async () => {
            await logout();
            router.replace('/(auth)/login');
          },
        },
      ],
    );
  };

  const toggleOnline = (value: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsOnline(value);
    Toast.show({
      type: value ? 'success' : 'info',
      text1: value ? 'Đã chuyển sang Trực tuyến' : 'Đã chuyển sang Ngoại tuyến',
      text2: value
        ? 'Sẵn sàng đón nhận thông báo đặt chỗ mới'
        : 'Tạm dừng nhận thông báo chuyến mới',
    });
  };

  const driverName = sanitizeDriverName(user?.fullname);
  const avatarInitial = driverName.charAt(0).toUpperCase();
  const activeVehicle = vehicle || user?.driver?.vehicles?.[0];
  const vehicleModel = activeVehicle
    ? `${activeVehicle.brand} ${activeVehicle.model}`.trim()
    : 'Đang cập nhật xe';
  const licensePlate = activeVehicle?.licensePlate || '';

  const isFeaturedRunning = featuredTrip?.status === 'IN_PROGRESS';
  const fillPercent =
    featuredTrip && featuredTrip.totalSeats > 0
      ? Math.min(
          100,
          Math.round((featuredTrip.bookedSeats / featuredTrip.totalSeats) * 100),
        )
      : 0;

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 98 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={BRAND_COLOR}
            colors={[BRAND_COLOR]}
          />
        }
      >
        {/* ─── 1. Header Gradient Cyan -> Emerald bo góc đồng bộ ─── */}
        <LinearGradient
          colors={['#009EFD', '#12C9B4', '#2AF598']}
          locations={[0, 0.55, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.headerGradient,
            { paddingTop: insets.top + Spacing.sm },
          ]}
        >
          <View style={styles.orbTopRight} pointerEvents="none" />
          <View style={styles.orbBottomLeft} pointerEvents="none" />

          <View style={styles.headerTopRow}>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                router.push('/(driver)/profile' as any);
              }}
              style={styles.driverProfileLeft}
            >
              <View style={styles.avatarWrap}>
                {user?.avatarUrl ? (
                  <Image source={{ uri: user.avatarUrl }} style={styles.avatarImg} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitial}>{avatarInitial}</Text>
                  </View>
                )}
                <View
                  style={[
                    styles.avatarStatusDot,
                    { backgroundColor: isOnline ? '#22C55E' : '#94A3B8' },
                  ]}
                />
              </View>

              <View style={styles.driverMetaCol}>
                <Text style={styles.roleTagText}>Tài xế đối tác</Text>
                <Text style={styles.driverName} numberOfLines={1}>
                  {driverName}
                </Text>
                <View style={styles.vehicleRow}>
                  <Text style={styles.vehicleModelText} numberOfLines={1}>
                    {vehicleModel}
                  </Text>
                  {licensePlate ? (
                    <View style={styles.headerPlatePill}>
                      <Text style={styles.headerPlateText}>{licensePlate}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>

            <View style={styles.headerActions}>
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push('/(driver)/notifications' as any);
                }}
                style={styles.headerCircleBtn}
                hitSlop={8}
                accessibilityLabel="Thông báo"
              >
                <Bell size={20} color="#FFFFFF" weight="bold" />
                {unreadCount > 0 && (
                  <View style={styles.notifBadge}>
                    <Text style={styles.notifBadgeText}>
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </Text>
                  </View>
                )}
              </Pressable>

              <Pressable
                onPress={handleLogout}
                style={styles.headerCircleBtn}
                hitSlop={8}
                accessibilityLabel="Đăng xuất"
              >
                <SignOut size={19} color="#FFFFFF" weight="bold" />
              </Pressable>
            </View>
          </View>
        </LinearGradient>

        {/* ─── 2. Thanh Trực tuyến / Ngoại tuyến nổi gối lên Header ─── */}
        <Animated.View
          entering={FadeInDown.duration(380).delay(60)}
          style={styles.onlineCardWrap}
        >
          <View
            style={[
              styles.onlineCard,
              isOnline ? styles.onlineCardActive : styles.onlineCardOffline,
            ]}
          >
            <View style={styles.onlineLeft}>
              <View style={styles.radarWrap}>
                {isOnline && (
                  <Animated.View style={[styles.radarRing, pulseRingStyle]} />
                )}
                <View
                  style={[
                    styles.radarCore,
                    { backgroundColor: isOnline ? '#10B981' : '#94A3B8' },
                  ]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.onlineTitle,
                    !isOnline && { color: '#475569' },
                  ]}
                >
                  {isOnline ? 'Đang trực tuyến' : 'Đang ngoại tuyến'}
                </Text>
                <Text style={styles.onlineSub} numberOfLines={1}>
                  {isOnline
                    ? 'Sẵn sàng nhận khách trên các chuyến mở bán'
                    : 'Bật trực tuyến để nhận thông báo đặt chỗ'}
                </Text>
              </View>
            </View>

            <Switch
              value={isOnline}
              onValueChange={toggleOnline}
              trackColor={{ false: '#CBD5E1', true: '#6EE7B7' }}
              thumbColor={isOnline ? '#059669' : '#FFFFFF'}
              style={styles.switch}
            />
          </View>
        </Animated.View>

        <View style={styles.bodyContainer}>
          {/* ─── 3. Lưới KPI 2×2 Đa sắc (Mỗi thẻ một sắc độ riêng) ─── */}
          {stats && (
            <Animated.View
              entering={FadeInDown.duration(420).delay(120)}
              style={styles.section}
            >
              <Text style={styles.sectionTitle}>Hiệu suất hôm nay</Text>

              <View style={styles.kpiGrid}>
                {/* Thẻ 1: Thu nhập — Xanh Ngọc Lục Bảo */}
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push('/(driver)/wallet' as any);
                  }}
                  style={({ pressed }) => [
                    styles.kpiCardWrap,
                    pressed && { transform: [{ scale: 0.97 }] },
                  ]}
                >
                  <LinearGradient
                    colors={['#059669', '#10B981']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.kpiGradient}
                  >
                    <View style={styles.kpiDecorOrb} pointerEvents="none" />
                    <View style={styles.kpiIconPill}>
                      <Wallet size={19} color="#FFFFFF" weight="duotone" />
                    </View>
                    <Text style={styles.kpiLabel}>Thu nhập hôm nay</Text>
                    <Text style={styles.kpiValue} numberOfLines={1}>
                      {stats.todayEarnings.toLocaleString('vi-VN')}đ
                    </Text>
                  </LinearGradient>
                </Pressable>

                {/* Thẻ 2: Số chuyến — Xanh Đại Dương */}
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push('/(driver)/trips' as any);
                  }}
                  style={({ pressed }) => [
                    styles.kpiCardWrap,
                    pressed && { transform: [{ scale: 0.97 }] },
                  ]}
                >
                  <LinearGradient
                    colors={['#0284C7', '#38BDF8']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.kpiGradient}
                  >
                    <View style={styles.kpiDecorOrb} pointerEvents="none" />
                    <View style={styles.kpiIconPill}>
                      <Car size={19} color="#FFFFFF" weight="duotone" />
                    </View>
                    <Text style={styles.kpiLabel}>Số chuyến xe</Text>
                    <Text style={styles.kpiValue}>
                      {stats.todayTrips} chuyến
                    </Text>
                  </LinearGradient>
                </Pressable>

                {/* Thẻ 3: Đánh giá — Hổ Phách Nắng Ấm */}
                <View style={styles.kpiCardWrap}>
                  <LinearGradient
                    colors={['#D97706', '#F59E0B']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.kpiGradient}
                  >
                    <View style={styles.kpiDecorOrb} pointerEvents="none" />
                    <View style={styles.kpiIconPill}>
                      <Star size={19} color="#FFFFFF" weight="fill" />
                    </View>
                    <Text style={styles.kpiLabel}>Đánh giá tài xế</Text>
                    <Text style={styles.kpiValue}>
                      {stats.totalReviews > 0
                        ? Number(stats.rating).toFixed(1)
                        : '5.0'}{' '}
                      ★
                    </Text>
                  </LinearGradient>
                </View>

                {/* Thẻ 4: Giờ hoạt động — Tím Chàm Hiện Đại */}
                <View style={styles.kpiCardWrap}>
                  <LinearGradient
                    colors={['#4F46E5', '#818CF8']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.kpiGradient}
                  >
                    <View style={styles.kpiDecorOrb} pointerEvents="none" />
                    <View style={styles.kpiIconPill}>
                      <Clock size={19} color="#FFFFFF" weight="duotone" />
                    </View>
                    <Text style={styles.kpiLabel}>Giờ hoạt động</Text>
                    <Text style={styles.kpiValue}>{stats.onlineHours} giờ</Text>
                  </LinearGradient>
                </View>
              </View>
            </Animated.View>
          )}

          {/* ─── 4. Chuyến xe sắp chạy / Đang chạy ─── */}
          <Animated.View
            entering={FadeInDown.duration(420).delay(200)}
            style={styles.section}
          >
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>
                {isFeaturedRunning ? 'Chuyến xe đang chạy' : 'Chuyến xe sắp tới'}
              </Text>
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push('/(driver)/trips' as any);
                }}
                style={styles.sectionActionPill}
              >
                <Text style={styles.sectionActionText}>Tất cả</Text>
                <ArrowRight size={13} color="#047857" weight="bold" />
              </Pressable>
            </View>

            {featuredTrip ? (
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push({
                    pathname: '/(driver)/trip-detail' as any,
                    params: { tripId: featuredTrip.id },
                  });
                }}
                style={styles.tripCard}
              >
                {/* Dải đầu thẻ màu nổi bật phân biệt trạng thái */}
                <LinearGradient
                  colors={
                    isFeaturedRunning
                      ? ['#009EFD', '#00C896']
                      : featuredTrip.isFrozen
                      ? ['#0F766E', '#14B8A6']
                      : ['#0369A1', '#0EA5E9']
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.tripCardBand}
                >
                  <View style={styles.tripBandLeft}>
                    {featuredTrip.isFrozen ? (
                      <LockKey size={14} color="#FFFFFF" weight="fill" />
                    ) : (
                      <CalendarBlank size={14} color="#FFFFFF" weight="bold" />
                    )}
                    <Text style={styles.tripBandTime}>
                      {isFeaturedRunning
                        ? 'Đang di chuyển'
                        : `Đến ${formatShortArrival(featuredTrip)}`}
                    </Text>
                  </View>

                  <View style={styles.tripBandSeatsPill}>
                    <Users size={12} color="#FFFFFF" weight="fill" />
                    <Text style={styles.tripBandSeatsText}>
                      {featuredTrip.bookedSeats}/{featuredTrip.totalSeats} ghế (
                      {fillPercent}%)
                    </Text>
                  </View>
                </LinearGradient>

                {/* Nội dung lộ trình & nút bắt đầu */}
                <View style={styles.tripCardBody}>
                  <View style={styles.routeCol}>
                    <View style={styles.routeItem}>
                      <View style={styles.routeRail}>
                        <View style={styles.dotOrigin} />
                        <View style={styles.routeConnector} />
                      </View>
                      <View style={styles.routeTextCol}>
                        <Text style={styles.routeCaption}>XUẤT PHÁT</Text>
                        <Text style={styles.routeText} numberOfLines={1}>
                          {featuredTrip.origin}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.routeItem}>
                      <View style={styles.routeRail}>
                        <View style={styles.dotDest} />
                      </View>
                      <View style={[styles.routeTextCol, { paddingBottom: 0 }]}>
                        <Text style={styles.routeCaption}>ĐIỂM ĐẾN</Text>
                        <Text style={styles.routeText} numberOfLines={1}>
                          {featuredTrip.destination}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.tripFooter}>
                    <View>
                      <Text style={styles.estLabel}>Doanh thu dự kiến</Text>
                      <Text style={styles.estEarnings}>
                        {featuredTrip.estimatedEarnings.toLocaleString('vi-VN')}đ
                      </Text>
                    </View>

                    <Animated.View style={startBtnAnimStyle}>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
                          router.push({
                            pathname: '/(driver)/active-trip' as any,
                            params: { tripId: featuredTrip.id },
                          });
                        }}
                        onPressIn={() => {
                          startBtnScale.value = withSpring(0.95, { damping: 16 });
                        }}
                        onPressOut={() => {
                          startBtnScale.value = withSpring(1, { damping: 16 });
                        }}
                      >
                        <LinearGradient
                          colors={['#009EFD', '#00C896']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={styles.startTripBtn}
                        >
                          <NavigationArrow
                            size={15}
                            color="#FFFFFF"
                            weight="fill"
                          />
                          <Text style={styles.startTripText}>
                            {isFeaturedRunning ? 'Tiếp tục chạy' : 'Bắt đầu chạy'}
                          </Text>
                        </LinearGradient>
                      </Pressable>
                    </Animated.View>
                  </View>
                </View>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push('/(driver)/publish' as any);
                }}
                style={styles.emptyTripCard}
              >
                <View style={styles.emptyTripIcon}>
                  <Car size={22} color="#059669" weight="duotone" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.emptyTripTitle}>
                    Chưa có chuyến xe sắp tới
                  </Text>
                  <Text style={styles.emptyTripSub}>
                    Đăng chuyến liên tỉnh mới để đón khách ngay
                  </Text>
                </View>
                <ArrowRight size={18} color="#059669" weight="bold" />
              </Pressable>
            )}
          </Animated.View>

          {/* ─── 5. Lối tắt nhanh (2 thẻ phối màu tươi tắn riêng biệt) ─── */}
          <Animated.View
            entering={FadeInDown.duration(420).delay(280)}
            style={styles.section}
          >
            <Text style={styles.sectionTitle}>Lối tắt nhanh</Text>

            <View style={styles.quickGrid}>
              {/* Thẻ Đăng chuyến — Tông Ngọc Lục Bảo dịu sáng */}
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push('/(driver)/publish' as any);
                }}
                style={({ pressed }) => [
                  styles.quickCardWrap,
                  pressed && { transform: [{ scale: 0.97 }] },
                ]}
              >
                <LinearGradient
                  colors={['#ECFDF5', '#D1FAE5']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.quickCard, styles.quickCardEmerald]}
                >
                  <View style={styles.quickCardTop}>
                    <LinearGradient
                      colors={['#059669', '#10B981']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.quickIconBox}
                    >
                      <PlusCircle size={22} color="#FFFFFF" weight="bold" />
                    </LinearGradient>
                    <ArrowRight size={15} color="#047857" weight="bold" />
                  </View>
                  <Text style={styles.quickTitleEmerald}>Đăng chuyến mới</Text>
                  <Text style={styles.quickDescEmerald}>
                    Mở lịch xe liên tỉnh
                  </Text>
                </LinearGradient>
              </Pressable>

              {/* Thẻ Ví & Thu nhập — Tông Hổ Phách ấm áp */}
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push('/(driver)/wallet' as any);
                }}
                style={({ pressed }) => [
                  styles.quickCardWrap,
                  pressed && { transform: [{ scale: 0.97 }] },
                ]}
              >
                <LinearGradient
                  colors={['#FFFBEB', '#FEF3C7']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.quickCard, styles.quickCardAmber]}
                >
                  <View style={styles.quickCardTop}>
                    <LinearGradient
                      colors={['#D97706', '#F59E0B']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.quickIconBox}
                    >
                      <Wallet size={22} color="#FFFFFF" weight="duotone" />
                    </LinearGradient>
                    <ArrowRight size={15} color="#B45309" weight="bold" />
                  </View>
                  <Text style={styles.quickTitleAmber}>Ví & Thu nhập</Text>
                  <Text style={styles.quickDescAmber}>Rút tiền & đối soát</Text>
                </LinearGradient>
              </Pressable>
            </View>
          </Animated.View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: SCREEN_BG,
  },
  scrollContent: {
    flexGrow: 1,
  },

  /* ─── Header Gradient đồng bộ ─── */
  headerGradient: {
    paddingHorizontal: Spacing.base,
    paddingBottom: 46,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#005F73',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 6,
  },
  orbTopRight: {
    position: 'absolute',
    top: -36,
    right: -24,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  orbBottomLeft: {
    position: 'absolute',
    bottom: -46,
    left: -28,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 4,
  },
  driverProfileLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
    minWidth: 0,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarImg: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.92)',
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  avatarFallback: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: '#FFFFFF',
  },
  avatarStatusDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  driverMetaCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  roleTagText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  driverName: {
    fontFamily: FontFamily.bold,
    fontSize: 18.5,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  vehicleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  vehicleModelText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.92)',
    flexShrink: 1,
  },
  headerPlatePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.36)',
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 6,
    flexShrink: 0,
  },
  headerPlateText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notifBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    backgroundColor: '#EF4444',
    borderRadius: 10,
    minWidth: 19,
    height: 19,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  notifBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontFamily: FontFamily.bold,
    lineHeight: 11,
  },

  /* ─── Floating Online Toggle Card ─── */
  onlineCardWrap: {
    paddingHorizontal: Spacing.base,
    marginTop: -28,
    marginBottom: 18,
    zIndex: 10,
  },
  onlineCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
    gap: 10,
  },
  onlineCardActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#A7F3D0',
  },
  onlineCardOffline: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
  },
  onlineLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 11,
  },
  radarWrap: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarRing: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#10B981',
  },
  radarCore: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  onlineTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#065F46',
  },
  onlineSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  switch: {
    transform: [{ scaleX: 0.9 }, { scaleY: 0.9 }],
  },

  bodyContainer: {
    paddingHorizontal: Spacing.base,
  },
  section: {
    marginBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 11,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16.5,
    color: '#0F172A',
    letterSpacing: -0.2,
    marginBottom: 10,
  },
  sectionActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    marginBottom: 10,
  },
  sectionActionText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#047857',
  },

  /* ─── Multi-Color 2x2 KPI Bento Grid ─── */
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 11,
  },
  kpiCardWrap: {
    width: '48.4%',
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4,
  },
  kpiGradient: {
    padding: 14,
    minHeight: 112,
    justifyContent: 'space-between',
    position: 'relative',
    overflow: 'hidden',
  },
  kpiDecorOrb: {
    position: 'absolute',
    right: -20,
    top: -22,
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  kpiIconPill: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  kpiLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.92)',
  },
  kpiValue: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
    color: '#FFFFFF',
    marginTop: 2,
    letterSpacing: -0.3,
  },

  /* ─── Featured Trip Card ─── */
  tripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
  },
  tripCardBand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  tripBandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  tripBandTime: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#FFFFFF',
  },
  tripBandSeatsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: Radius.full,
  },
  tripBandSeatsText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  tripCardBody: {
    padding: 14,
    gap: 12,
  },
  routeCol: {
    gap: 2,
  },
  routeItem: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  routeRail: {
    width: 14,
    alignItems: 'center',
    paddingTop: 5,
  },
  dotOrigin: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#059669',
    borderWidth: 2,
    borderColor: '#D1FAE5',
  },
  routeConnector: {
    width: 1.5,
    flex: 1,
    minHeight: 18,
    backgroundColor: '#CBD5E1',
    marginVertical: 3,
  },
  dotDest: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
    borderWidth: 2,
    borderColor: '#FEE2E2',
  },
  routeTextCol: {
    flex: 1,
    paddingBottom: 8,
  },
  routeCaption: {
    fontFamily: FontFamily.bold,
    fontSize: 9.5,
    color: '#94A3B8',
    letterSpacing: 0.4,
  },
  routeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: '#0F172A',
    marginTop: 1,
  },
  tripFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 10,
  },
  estLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#64748B',
  },
  estEarnings: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: '#059669',
  },
  startTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radius.full,
  },
  startTripText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  emptyTripCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 16,
    padding: 14,
  },
  emptyTripIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTripTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#065F46',
  },
  emptyTripSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#047857',
    marginTop: 1,
  },

  /* ─── Multi-Color Quick Actions ─── */
  quickGrid: {
    flexDirection: 'row',
    gap: 11,
  },
  quickCardWrap: {
    flex: 1,
  },
  quickCard: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    gap: 5,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  quickCardEmerald: {
    borderColor: '#A7F3D0',
  },
  quickCardAmber: {
    borderColor: '#FDE68A',
  },
  quickCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  quickIconBox: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTitleEmerald: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#065F46',
  },
  quickDescEmerald: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#047857',
  },
  quickTitleAmber: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#78350F',
  },
  quickDescAmber: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#B45309',
  },
});
