/**
 * SmartRide — Driver Dashboard (Hoạt động)
 *
 * Màn hình chính của Tài xế:
 * - Header: Avatar + Tên + Biển số xe + Nút gạt Trực tuyến/Ngoại tuyến (Online Toggle)
 * - Thống kê nhanh trong ngày (Thu nhập, Số chuyến, Đánh giá ⭐, Giờ online)
 * - Chuyến xe sắp khởi hành (Upcoming Scheduled Trip)
 * - Yêu cầu đặt xe mới (Incoming Ride Requests)
 * - Lối tắt nhanh
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  Switch,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeInRight } from 'react-native-reanimated';
import {
  CurrencyCircleDollar,
  Car,
  Star,
  Clock,
  MapPin,
  Users,
  CheckCircle,
  XCircle,
  PlusCircle,
  NavigationArrow,
  ShieldCheck,
  CaretRight,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  getDriverStats,
  getDriverVehicle,
  getDriverTrips,
  getIncomingRequests,
  type DriverStats,
  type DriverVehicle,
  type DriverTrip,
  type RideRequestItem,
} from '@/services/mockDriverService';

export default function DriverDashboardScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);

  const [isOnline, setIsOnline] = useState(true);
  const [stats, setStats] = useState<DriverStats | null>(null);
  const [vehicle, setVehicle] = useState<DriverVehicle | null>(null);
  const [upcomingTrip, setUpcomingTrip] = useState<DriverTrip | null>(null);
  const [incomingRequests, setIncomingRequests] = useState<RideRequestItem[]>([]);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const [s, v, trips, reqs] = await Promise.all([
      getDriverStats(),
      getDriverVehicle(),
      getDriverTrips(),
      getIncomingRequests(),
    ]);
    setStats(s);
    setVehicle(v);
    setUpcomingTrip(trips.find((t) => t.status === 'SCHEDULED') || null);
    setIncomingRequests(reqs);
  };

  const toggleOnline = (value: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsOnline(value);
    Toast.show({
      type: value ? 'success' : 'info',
      text1: value ? 'Bạn đang Trực tuyến 🟢' : 'Bạn đã chuyển Ngoại tuyến ⚪',
      text2: value
        ? 'Hệ thống đang tìm kiếm các yêu cầu ghép chuyến phù hợp'
        : 'Tạm dừng nhận thông báo cuốc xe mới',
    });
  };

  const handleAcceptRequest = (reqId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIncomingRequests((prev) => prev.filter((r) => r.id !== reqId));
    Toast.show({
      type: 'success',
      text1: 'Đã nhận yêu cầu ghép xe!',
      text2: 'Đã thêm hành khách vào danh sách đón chuyến',
    });
  };

  const handleRejectRequest = (reqId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIncomingRequests((prev) => prev.filter((r) => r.id !== reqId));
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* ─── Ambient Top Aura ─── */}
      <LinearGradient
        colors={['rgba(0, 179, 125, 0.16)', 'rgba(0, 179, 125, 0.03)', 'transparent']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.ambientAura}
        pointerEvents="none"
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* ─── Header: Tài xế Info & Online Switch ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(100)} style={styles.headerCard}>
          <View style={styles.driverInfoRow}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>
                {(user?.fullname || 'TX').charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={styles.driverNameCol}>
              <Text style={styles.driverName}>{user?.fullname || 'Trần Văn Tài Xế'}</Text>
              <Text style={styles.vehicleText}>
                {vehicle ? `${vehicle.model} • ${vehicle.licensePlate}` : '43A-12345'}
              </Text>
            </View>
          </View>

          {/* Online Toggle Switch */}
          <View style={[styles.onlinePill, isOnline ? styles.onlineActive : styles.offlineActive]}>
            <View style={[styles.statusDot, isOnline ? styles.dotGreen : styles.dotGray]} />
            <Text style={[styles.onlineStatusText, isOnline ? styles.textGreen : styles.textGray]}>
              {isOnline ? 'Trực tuyến' : 'Ngoại tuyến'}
            </Text>
            <Switch
              value={isOnline}
              onValueChange={toggleOnline}
              trackColor={{ false: '#E2E8F0', true: Colors.primary[200] }}
              thumbColor={isOnline ? BRAND_COLOR : '#94A3B8'}
              style={styles.switch}
            />
          </View>
        </Animated.View>

        {/* ─── Thống kê nhanh trong ngày ─── */}
        {stats && (
          <Animated.View entering={FadeInDown.duration(400).delay(200)} style={styles.statsGrid}>
            <View style={styles.statCard}>
              <View style={[styles.statIconWrapper, { backgroundColor: Colors.primary[50] }]}>
                <CurrencyCircleDollar size={20} color={BRAND_COLOR} weight="fill" />
              </View>
              <Text style={styles.statLabel}>Thu nhập hôm nay</Text>
              <Text style={styles.statValue}>
                {stats.todayEarnings.toLocaleString('vi-VN')}đ
              </Text>
            </View>

            <View style={styles.statCard}>
              <View style={[styles.statIconWrapper, { backgroundColor: '#F0F9FF' }]}>
                <Car size={20} color="#0284C7" weight="fill" />
              </View>
              <Text style={styles.statLabel}>Số cuốc xe</Text>
              <Text style={styles.statValue}>{stats.todayTrips} chuyến</Text>
            </View>

            <View style={styles.statCard}>
              <View style={[styles.statIconWrapper, { backgroundColor: '#FFFBEB' }]}>
                <Star size={20} color="#F59E0B" weight="fill" />
              </View>
              <Text style={styles.statLabel}>Đánh giá sao</Text>
              <Text style={styles.statValue}>{stats.rating} ★</Text>
            </View>

            <View style={styles.statCard}>
              <View style={[styles.statIconWrapper, { backgroundColor: '#F8FAFC' }]}>
                <Clock size={20} color={Colors.neutral[700]} weight="fill" />
              </View>
              <Text style={styles.statLabel}>Giờ online</Text>
              <Text style={styles.statValue}>{stats.onlineHours} giờ</Text>
            </View>
          </Animated.View>
        )}

        {/* ─── Chuyến xe sắp khởi hành ─── */}
        {upcomingTrip && (
          <Animated.View entering={FadeInDown.duration(400).delay(300)} style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Chuyến xe sắp chạy</Text>
              <Pressable onPress={() => router.push('/(driver)/trips' as any)}>
                <Text style={styles.sectionAction}>Chi tiết →</Text>
              </Pressable>
            </View>

            <View style={styles.upcomingCard}>
              <View style={styles.tripBadgeRow}>
                <View style={styles.timeBadge}>
                  <Clock size={14} color={BRAND_COLOR} weight="bold" />
                  <Text style={styles.timeText}>{upcomingTrip.departureTime}</Text>
                </View>
                <View style={styles.seatsBadge}>
                  <Users size={14} color={Colors.primary[700]} weight="fill" />
                  <Text style={styles.seatsText}>
                    {upcomingTrip.bookedSeats}/{upcomingTrip.totalSeats} ghế
                  </Text>
                </View>
              </View>

              <View style={styles.routeCol}>
                <View style={styles.routeItem}>
                  <View style={[styles.routeDot, { backgroundColor: BRAND_COLOR }]} />
                  <Text style={styles.routeText} numberOfLines={1}>{upcomingTrip.origin}</Text>
                </View>
                <View style={styles.routeLine} />
                <View style={styles.routeItem}>
                  <View style={[styles.routeDot, { backgroundColor: Colors.error.main }]} />
                  <Text style={styles.routeText} numberOfLines={1}>{upcomingTrip.destination}</Text>
                </View>
              </View>

              <View style={styles.tripFooter}>
                <View>
                  <Text style={styles.estLabel}>Doanh thu ước tính</Text>
                  <Text style={styles.estEarnings}>
                    {upcomingTrip.estimatedEarnings.toLocaleString('vi-VN')}đ
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
                    Toast.show({
                      type: 'success',
                      text1: 'Bắt đầu hành trình! 🚗💨',
                      text2: 'Kích hoạt định vị GPS và chế độ đón/trả khách',
                    });
                    router.push('/(driver)/active-trip' as any);
                  }}
                  style={styles.startTripBtn}
                >
                  <NavigationArrow size={16} color={Colors.neutral[0]} weight="bold" />
                  <Text style={styles.startTripText}>Bắt đầu chạy</Text>
                </Pressable>
              </View>
            </View>
          </Animated.View>
        )}

        {/* ─── Yêu cầu ghép xe mới (Incoming Ride Requests) ─── */}
        {incomingRequests.length > 0 && isOnline && (
          <Animated.View entering={FadeInDown.duration(400).delay(400)} style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.titleWithBadge}>
                <Text style={styles.sectionTitle}>Yêu cầu ghép xe mới</Text>
                <View style={styles.counterBadge}>
                  <Text style={styles.counterText}>{incomingRequests.length}</Text>
                </View>
              </View>
            </View>

            {incomingRequests.map((req) => (
              <View key={req.id} style={styles.requestCard}>
                <View style={styles.reqTopRow}>
                  <View style={styles.passengerInfo}>
                    <Text style={styles.passengerName}>{req.passengerName}</Text>
                    <Text style={styles.passengerRating}>★ {req.passengerRating}</Text>
                  </View>
                  <Text style={styles.reqOffer}>
                    +{req.priceOffer.toLocaleString('vi-VN')}đ
                  </Text>
                </View>

                <View style={styles.reqRoute}>
                  <Text style={styles.reqRouteText} numberOfLines={1}>
                    📍 {req.origin} ➔ {req.destination}
                  </Text>
                  <Text style={styles.reqMeta}>
                    {req.seats} ghế • {req.departureTime}
                  </Text>
                </View>

                <View style={styles.reqActionRow}>
                  <Pressable
                    onPress={() => handleRejectRequest(req.id)}
                    style={styles.rejectBtn}
                  >
                    <XCircle size={18} color={Colors.neutral[500]} />
                    <Text style={styles.rejectText}>Bỏ qua</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleAcceptRequest(req.id)}
                    style={styles.acceptBtn}
                  >
                    <CheckCircle size={18} color={Colors.neutral[0]} weight="fill" />
                    <Text style={styles.acceptText}>Nhận cuốc xe</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </Animated.View>
        )}

        {/* ─── Lối tắt nhanh (Quick Actions) ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(500)} style={styles.section}>
          <Text style={styles.sectionTitle}>Lối tắt nhanh</Text>
          <View style={styles.quickGrid}>
            <Pressable
              onPress={() => router.push('/(driver)/publish' as any)}
              style={styles.quickActionCard}
            >
              <View style={[styles.quickIconCircle, { backgroundColor: Colors.primary[50] }]}>
                <PlusCircle size={24} color={BRAND_COLOR} weight="duotone" />
              </View>
              <Text style={styles.quickActionTitle}>Đăng chuyến mới</Text>
              <Text style={styles.quickActionDesc}>Mở chuyến xe liên tỉnh</Text>
            </Pressable>

            <Pressable
              onPress={() => router.push('/(driver)/wallet' as any)}
              style={styles.quickActionCard}
            >
              <View style={[styles.quickIconCircle, { backgroundColor: '#FFFBEB' }]}>
                <CurrencyCircleDollar size={24} color="#F59E0B" weight="duotone" />
              </View>
              <Text style={styles.quickActionTitle}>Ví & Thu nhập</Text>
              <Text style={styles.quickActionDesc}>Rút tiền, xem báo cáo</Text>
            </Pressable>
          </View>
        </Animated.View>

        {/* Bottom padding avoiding floating pill tab bar */}
        <View style={styles.bottomPadding} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAF9',
  },
  ambientAura: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 300,
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
  },
  // Header Card
  headerCard: {
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    marginBottom: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.xs,
  },
  driverInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.primary[100],
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.neutral[0],
    ...Shadows.xs,
  },
  avatarText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.primary[800],
  },
  driverNameCol: {
    flex: 1,
    gap: 2,
  },
  driverName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[900],
  },
  vehicleText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[500],
  },
  onlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  onlineActive: {
    backgroundColor: Colors.primary[50],
    borderColor: Colors.primary[100],
  },
  offlineActive: {
    backgroundColor: Colors.neutral[100],
    borderColor: Colors.neutral[200],
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotGreen: {
    backgroundColor: BRAND_COLOR,
  },
  dotGray: {
    backgroundColor: '#94A3B8',
  },
  onlineStatusText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    flex: 1,
    marginLeft: 8,
  },
  textGreen: {
    color: Colors.primary[800],
  },
  textGray: {
    color: Colors.neutral[600],
  },
  switch: {
    transform: [{ scaleX: 0.85 }, { scaleY: 0.85 }],
  },
  // Stats Grid
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: Spacing.lg,
  },
  statCard: {
    flex: 1,
    minWidth: '47%',
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    gap: 4,
    ...Shadows.xs,
  },
  statIconWrapper: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  statLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  statValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[900],
  },
  // Section layout
  section: {
    marginBottom: Spacing.lg,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[900],
  },
  sectionAction: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: BRAND_COLOR,
  },
  titleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  counterBadge: {
    backgroundColor: Colors.error.main,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  counterText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: Colors.neutral[0],
  },
  // Upcoming Trip Card
  upcomingCard: {
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    gap: 12,
    ...Shadows.xs,
  },
  tripBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  timeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: Colors.primary[800],
  },
  seatsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.neutral[100],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  seatsText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: Colors.neutral[700],
  },
  routeCol: {
    paddingLeft: 4,
    gap: 6,
  },
  routeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  routeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  routeLine: {
    width: 2,
    height: 12,
    backgroundColor: Colors.neutral[300],
    marginLeft: 3,
  },
  routeText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
    flex: 1,
  },
  tripFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
  },
  estLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  estEarnings: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: BRAND_COLOR,
  },
  startTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  startTripText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[0],
  },
  // Request Card
  requestCard: {
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    marginBottom: Spacing.sm,
    gap: 8,
    ...Shadows.xs,
  },
  reqTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  passengerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  passengerName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[900],
  },
  passengerRating: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: '#F59E0B',
  },
  reqOffer: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: BRAND_COLOR,
  },
  reqRoute: {
    gap: 2,
  },
  reqRouteText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
  },
  reqMeta: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  reqActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  rejectBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.neutral[100],
    paddingVertical: 9,
    borderRadius: Radius.full,
  },
  rejectText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[700],
  },
  acceptBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: BRAND_COLOR,
    paddingVertical: 9,
    borderRadius: Radius.full,
  },
  acceptText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[0],
  },
  // Quick Actions Grid
  quickGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  quickActionCard: {
    flex: 1,
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    gap: 4,
    ...Shadows.xs,
  },
  quickIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  quickActionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[900],
  },
  quickActionDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  bottomPadding: {
    height: 96,
  },
});
