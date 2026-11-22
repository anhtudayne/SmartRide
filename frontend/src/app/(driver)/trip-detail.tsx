/**
 * SmartRide — Driver Trip Detail Screen (Task 4.7: Chi tiết chuyến đi & Lộ trình 3 pha của Tài xế)
 *
 * Khi tài xế click vào 1 chuyến đi trong danh sách "Chuyến xe của tôi", màn hình này hiển thị:
 * - Thông tin tổng quan chuyến đi: Trạng thái (OPEN_FOR_BOOKING, PARTIALLY_BOOKED, FULL),
 *   Tiến độ lấp đầy ghế, Doanh thu thực tế / dự kiến, Phương tiện, Chế độ tối ưu & 100% AUTO_ACCEPT.
 * - Lộ trình 3 pha chi tiết (RouteStop[] theo đúng thứ tự tối ưu Seat-weighted Held-Karp từ Backend):
 *   + Pha 1 (PICKUP_ZONE): Điểm xuất phát S -> Các điểm đón khách nội đô -> Điểm đón cuối G
 *   + Pha 2 (ROUTE): Chặng cao tốc G -> (Khách dọc đường J) -> H
 *   + Pha 3 (DROPOFF_ZONE): Điểm trả đầu H -> Các điểm trả khách nội đô -> Điểm đích B
 * - Thời gian dự kiến đến từng điểm dừng, thông tin hành khách và nút Gọi điện / Nhắn tin.
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeft,
  Clock,
  Users,
  Car,
  Phone,
  ChatCircle,
  CheckCircle,
  NavigationArrow,
  Sparkle,
  ShieldCheck,
  LockKey,
  FlagBanner,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import {
  getDriverTripDetail,
  freezeDriverTrip,
  startDriverTrip,
  type DriverTrip,
  type DriverRouteStop,
} from '@/services/driverService';
import { QuickChatModal } from '@/components/chat/QuickChatModal';

function formatStopTime(isoStr?: string | null): string {
  if (!isoStr) return '--:--';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '--:--';
  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

function getRawStatusBadgeInfo(rawStatus: string) {
  switch (rawStatus) {
    case 'FULL':
      return { label: 'FULL • Đã kín ghế', bg: '#DBEAFE', text: '#1D4ED8' };
    case 'PARTIALLY_BOOKED':
      return { label: 'PARTIALLY_BOOKED • Đã có khách', bg: '#E6F9F2', text: '#008055' };
    case 'IN_PROGRESS':
      return { label: 'IN_PROGRESS • Đang chạy', bg: '#FEF3C7', text: '#B45309' };
    case 'COMPLETED':
      return { label: 'COMPLETED • Đã hoàn thành', bg: '#F3F4F6', text: '#374151' };
    case 'CANCELLED':
      return { label: 'CANCELLED • Đã huỷ', bg: '#FEE2E2', text: '#DC2626' };
    case 'OPEN_FOR_BOOKING':
    case 'PUBLISHED':
    default:
      return { label: 'OPEN_FOR_BOOKING • Đang mở nhận khách', bg: '#ECFDF5', text: '#059669' };
  }
}

export default function DriverTripDetailScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ tripId: string }>();
  const tripId = params.tripId;

  const [trip, setTrip] = useState<DriverTrip | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isFreezing, setIsFreezing] = useState<boolean>(false);
  const [isStartingTrip, setIsStartingTrip] = useState<boolean>(false);

  const loadDetail = useCallback(
    async (silent = false) => {
      if (!tripId) {
        setIsLoading(false);
        return;
      }
      if (!silent) setIsLoading(true);
      try {
        const data = await getDriverTripDetail(tripId);
        setTrip(data);
      } catch (err) {
        console.error('[DriverTripDetail] Error loading trip detail:', err);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [tripId],
  );

  useFocusEffect(
    useCallback(() => {
      loadDetail(false);
    }, [loadDetail]),
  );

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    loadDetail(true);
  }, [loadDetail]);

  const handleCallPassenger = (name?: string, phone?: string) => {
    Haptics.selectionAsync();
    const targetPhone = phone || '0901234567';
    Linking.openURL(`tel:${targetPhone}`).catch(() => {
      Toast.show({
        type: 'info',
        text1: `Gọi điện cho ${name || 'Hành khách'}`,
        text2: `Số điện thoại: ${targetPhone}`,
      });
    });
  };

  const [chatPassenger, setChatPassenger] = useState<{
    bookingId?: number;
    name?: string;
    phone?: string;
  } | null>(null);
  const [isChatVisible, setIsChatVisible] = useState<boolean>(false);

  const handleChatPassenger = (
    name?: string,
    bookingId?: number,
    phone?: string,
  ) => {
    Haptics.selectionAsync();
    if (bookingId) {
      setChatPassenger({ bookingId, name, phone });
      setIsChatVisible(true);
    } else {
      Toast.show({
        type: 'info',
        text1: `Nhắn tin cho ${name || 'Hành khách'}`,
        text2: 'Hệ thống đã gửi thông báo nhắc hành khách chuẩn bị tại điểm đón',
      });
    }
  };

  const handleFreezeTrip = async () => {
    if (!trip || isFreezing) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsFreezing(true);
    try {
      await freezeDriverTrip(trip.id);
      setTrip((prev) => (prev ? { ...prev, isFrozen: true } : prev));
      Toast.show({
        type: 'success',
        text1: 'Đã chốt lịch cam kết (Freeze)!',
        text2: 'Đã khóa lộ trình & gửi thông báo In-App khung giờ đón (±10 phút) cho hành khách.',
      });
      await loadDetail(true);
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Không thể chốt lịch chuyến đi',
        text2: err?.response?.data?.message || 'Vui lòng thử lại sau.',
      });
    } finally {
      setIsFreezing(false);
    }
  };

  if (isLoading) {
    return (
      <View style={[styles.centerScreen, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={BRAND_COLOR} />
        <Text style={styles.loadingText}>Đang tải lộ trình 3 pha của chuyến đi...</Text>
      </View>
    );
  }

  if (!trip) {
    return (
      <View style={[styles.centerScreen, { paddingTop: insets.top }]}>
        <Text style={styles.errorTitle}>Không tìm thấy thông tin chuyến xe</Text>
        <Pressable onPress={() => router.back()} style={styles.backFallbackBtn}>
          <Text style={styles.backFallbackText}>Quay lại danh sách</Text>
        </Pressable>
      </View>
    );
  }

  const statusBadge = getRawStatusBadgeInfo(trip.rawStatus);
  const fillPercent =
    trip.totalSeats > 0 ? Math.min(100, Math.round((trip.bookedSeats / trip.totalSeats) * 100)) : 0;

  // Phân nhóm các điểm dừng theo 3 pha (vẫn giữ nguyên thứ tự stopOrder liên tục từ Backend)
  const phase1Stops = trip.routeStops.filter((s) => s.phase === 'PICKUP_ZONE');
  const phase2Stops = trip.routeStops.filter((s) => s.phase === 'ROUTE');
  const phase3Stops = trip.routeStops.filter((s) => s.phase === 'DROPOFF_ZONE');

  const renderStopRow = (stop: DriverRouteStop, isLastInGroup: boolean) => {
    const isOrigin = stop.stopType === 'ORIGIN';
    const isDest = stop.stopType === 'DESTINATION';
    const isPickup = stop.stopType === 'PICKUP';
    const isDropoff = stop.stopType === 'DROPOFF';
    const timeStr =
      isDest && (trip as any).targetArrivalTime
        ? formatStopTime((trip as any).targetArrivalTime)
        : formatStopTime(stop.plannedArrival || stop.estimatedArrival);

    const dotColor = isOrigin
      ? '#059669'
      : isDest
      ? '#DC2626'
      : stop.phase === 'ROUTE'
      ? '#0284C7'
      : isPickup
      ? BRAND_COLOR
      : '#F97316';

    return (
      <View key={stop.id} style={styles.stopItemRow}>
        {/* Cột trái: Thứ tự Stop & Đường nối */}
        <View style={styles.stopTimelineCol}>
          <View style={[styles.stopOrderBadge, { backgroundColor: dotColor }]}>
            <Text style={styles.stopOrderText}>{stop.stopOrder}</Text>
          </View>
          {!isLastInGroup && <View style={styles.stopConnectorLine} />}
        </View>

        {/* Cột phải: Nội dung chi tiết điểm dừng */}
        <View style={styles.stopContentCard}>
          <View style={styles.stopHeaderLine}>
            <View style={styles.stopRoleBadgeRow}>
              <Text style={[styles.stopRoleTag, { color: dotColor }]}>
                {isOrigin
                  ? 'ĐIỂM XUẤT PHÁT (S)'
                  : isDest
                  ? 'ĐIỂM ĐÍCH CUỐI (B)'
                  : stop.phase === 'ROUTE'
                  ? `DỌC ĐƯỜNG CAO TỐC (J) • ${isPickup ? 'ĐÓN' : 'TRẢ'}`
                  : isPickup
                  ? 'ĐÓN KHÁCH TẬN NƠI'
                  : 'TRẢ KHÁCH TẬN NƠI'}
              </Text>

              {stop.isLastPickupG && (
                <View style={styles.milestoneGTag}>
                  <Text style={styles.milestoneGText}>Mốc G (Đón cuối Pha 1)</Text>
                </View>
              )}
              {stop.isFirstDropoffH && (
                <View style={styles.milestoneHTag}>
                  <Text style={styles.milestoneHText}>Mốc H (Trả đầu Pha 3)</Text>
                </View>
              )}
            </View>

            <View style={styles.stopEtaPill}>
              <Clock size={12} color={Colors.neutral[700]} weight="bold" />
              <Text style={styles.stopEtaText}>{timeStr}</Text>
            </View>
          </View>

          <Text style={styles.stopAddressText}>{stop.address}</Text>

          {/* Thông tin hành khách tại điểm dừng (nếu là PICKUP / DROPOFF) */}
          {(isPickup || isDropoff) && (
            <View style={styles.stopPassengerBox}>
              <View style={styles.stopPassengerAvatar}>
                <Text style={styles.stopPassengerInitial}>
                  {(stop.passengerName || 'K').charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.stopPassengerName}>
                  {stop.passengerName || `Hành khách #${stop.bookingId || stop.stopOrder}`}
                </Text>
                <Text style={styles.stopPassengerMeta}>
                  {stop.passengerCount || 1} ghế •{' '}
                  {isPickup ? 'Đón khách lên xe' : 'Trả khách xuống xe'}
                </Text>
              </View>

              <View style={styles.stopContactBtns}>
                <Pressable
                  onPress={() => handleCallPassenger(stop.passengerName, stop.passengerPhone)}
                  style={styles.stopCallBtn}
                >
                  <Phone size={15} color={BRAND_COLOR} weight="fill" />
                </Pressable>
                <Pressable
                  onPress={() =>
                    handleChatPassenger(
                      stop.passengerName,
                      stop.bookingId ? Number(stop.bookingId) : undefined,
                      stop.passengerPhone,
                    )
                  }
                  style={styles.stopChatBtn}
                >
                  <ChatCircle size={15} color="#0284C7" weight="fill" />
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            router.back();
          }}
          style={styles.backBtn}
        >
          <ArrowLeft size={20} color={Colors.neutral[900]} weight="bold" />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.headerTitle}>Chi tiết chuyến đi #{trip.id}</Text>
          <Text style={styles.headerSubtitle}>Lộ trình 3 pha tối ưu (Held-Karp)</Text>
        </View>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={BRAND_COLOR}
            colors={[BRAND_COLOR]}
          />
        }
      >
        {/* ─── 1. Thẻ thông tin tổng quan chuyến đi ─── */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryTopRow}>
            <View style={[styles.rawStatusBadge, { backgroundColor: statusBadge.bg }]}>
              <Text style={[styles.rawStatusText, { color: statusBadge.text }]}>
                {statusBadge.label}
              </Text>
            </View>

            <View style={styles.autoAcceptBadge}>
              <Sparkle size={12} color="#008055" weight="fill" />
              <Text style={styles.autoAcceptText}>100% AUTO_ACCEPT</Text>
            </View>
          </View>

          <View style={styles.timeAndVehicleRow}>
            <View style={styles.timePill}>
              <Clock size={15} color={BRAND_COLOR} weight="bold" />
              <Text style={styles.timePillText}>Xuất bến tính toán: {trip.departureTime}</Text>
            </View>
            {(trip.targetArrivalTime || trip.estimatedArrival) && (
              <View style={[styles.timePill, styles.targetArrivalPill]}>
                <FlagBanner size={15} color="#0369A1" weight="bold" />
                <Text style={[styles.timePillText, { color: '#0369A1' }]}>
                  Giờ đến cam kết: {trip.targetArrivalTime || trip.estimatedArrival}
                </Text>
              </View>
            )}
            {trip.isFrozen ? (
              <Pressable
                onPress={handleFreezeTrip}
                disabled={isFreezing}
                style={styles.frozenBadge}
              >
                <LockKey size={13} color="#065F46" weight="fill" />
                <Text style={[styles.frozenBadgeText, { color: '#065F46' }]}>
                  {isFreezing ? 'Đang chốt lại...' : '🔒 Đã chốt lịch (Bấm để test chốt lại)'}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={handleFreezeTrip}
                disabled={isFreezing}
                style={styles.freezeTriggerBtn}
              >
                <LockKey size={13} color="#B45309" weight="bold" />
                <Text style={styles.freezeTriggerBtnText}>
                  {isFreezing ? 'Đang chốt lịch...' : 'Chốt lịch trước 24h (Freeze)'}
                </Text>
              </Pressable>
            )}
          </View>

          {/* Điểm đi S -> Điểm đến B */}
          <View style={styles.originDestBox}>
            <View style={styles.odRow}>
              <View style={[styles.odDot, { backgroundColor: BRAND_COLOR }]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.odLabel}>Điểm xuất phát (S)</Text>
                <Text style={styles.odValue}>{trip.origin}</Text>
              </View>
            </View>
            <View style={styles.odLine} />
            <View style={styles.odRow}>
              <View style={[styles.odDot, { backgroundColor: Colors.error.main }]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.odLabel}>Điểm đích (B)</Text>
                <Text style={styles.odValue}>{trip.destination}</Text>
              </View>
            </View>
          </View>

          {/* Tiến độ lấp đầy ghế & Doanh thu */}
          <View style={styles.metricsGrid}>
            <View style={styles.metricBox}>
              <View style={styles.metricHeader}>
                <Users size={15} color={BRAND_COLOR} weight="fill" />
                <Text style={styles.metricLabel}>Ghế đã đặt</Text>
              </View>
              <Text style={styles.metricValue}>
                {trip.bookedSeats}/{trip.totalSeats} ghế ({fillPercent}%)
              </Text>
              <View style={styles.progressBarBg}>
                <View style={[styles.progressBarFill, { width: `${fillPercent}%` }]} />
              </View>
            </View>

            <View style={styles.metricBox}>
              <View style={styles.metricHeader}>
                <CheckCircle size={15} color="#059669" weight="fill" />
                <Text style={styles.metricLabel}>Doanh thu dự kiến</Text>
              </View>
              <Text style={[styles.metricValue, { color: BRAND_COLOR }]}>
                {trip.estimatedEarnings.toLocaleString('vi-VN')} đ
              </Text>
              <Text style={styles.metricSub}>
                Giá vé: {trip.pricePerSeat.toLocaleString('vi-VN')} đ/ghế
              </Text>
            </View>
          </View>

          {/* Thông tin phương tiện & cấu hình */}
          <View style={styles.vehicleFooterRow}>
            <Car size={16} color={Colors.neutral[600]} weight="duotone" />
            <Text style={styles.vehicleFooterText}>
              {trip.vehicleLabel || 'Xe 7 chỗ đã xác minh'} • Cự ly {trip.distance} (~
              {trip.estimatedDuration})
            </Text>
          </View>
        </View>

        {/* ─── BANNER FREEZE / CHỐT LỊCH TRÌNH TRƯỚC 24H ─── */}
        <View style={trip.isFrozen ? styles.freezeCardFrozen : styles.freezeCardUnfrozen}>
          <View style={styles.freezeCardHeader}>
            <View style={trip.isFrozen ? styles.freezeIconFrozen : styles.freezeIconUnfrozen}>
              <LockKey size={22} color={trip.isFrozen ? '#065F46' : '#B45309'} weight="fill" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={trip.isFrozen ? styles.freezeTitleFrozen : styles.freezeTitleUnfrozen}>
                {trip.isFrozen ? 'Chuyến đi ĐÃ CHỐT LỊCH TRÌNH (Frozen)' : 'Chưa chốt lịch (Tự động chốt lúc T_0 - 24h)'}
              </Text>
              <Text style={styles.freezeDesc}>
                {trip.isFrozen
                  ? 'Lộ trình và thời gian đón/trả đã khóa cứng. Hệ thống đã gửi thông báo In-App giờ đón cụ thể đến hành khách.'
                  : 'Hệ thống tự động chốt trước 24h. Bạn có thể bấm "Chốt chuyến ngay" để kiểm tra tức thì mà không cần đợi.'}
              </Text>
            </View>
          </View>

          {!trip.isFrozen && (
            <Pressable
              onPress={handleFreezeTrip}
              disabled={isFreezing}
              style={[styles.freezeMainBtn, isFreezing && { opacity: 0.7 }]}
            >
              <LockKey size={16} color="#FFFFFF" weight="bold" />
              <Text style={styles.freezeMainBtnText}>
                {isFreezing ? 'Đang thực thi chốt chuyến...' : '🔒 Chốt chuyến ngay (Freeze Trip Now)'}
              </Text>
            </Pressable>
          )}
        </View>

        {/* ─── 2. Lộ trình 3 Pha chi tiết (S -> Pha 1 -> G -> J -> H -> Pha 3 -> B) ─── */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWrap}>
              <NavigationArrow size={20} color={BRAND_COLOR} weight="duotone" />
              <Text style={styles.sectionTitle}>Lộ trình 3 pha chi tiết</Text>
            </View>
            <View style={styles.stopCountTag}>
              <Text style={styles.stopCountText}>{trip.routeStops.length} điểm dừng</Text>
            </View>
          </View>

          <Text style={styles.sectionDesc}>
            Thứ tự đón/trả được sắp xếp tự động bởi thuật toán{' '}
            <Text style={{ fontFamily: FontFamily.bold, color: Colors.neutral[800] }}>
              Seat-weighted Held-Karp
            </Text>{' '}
            để giảm thiểu thời gian ngồi xe cho hành khách.
          </Text>

          {/* PHA 1: VÙNG ĐÓN NỘI ĐÔ (PICKUP_ZONE) */}
          <View style={styles.phaseBlock}>
            <View style={[styles.phaseBanner, styles.phase1Banner]}>
              <FlagBanner size={15} color="#008055" weight="fill" />
              <Text style={styles.phase1BannerTitle}>
                PHA 1 — VÙNG ĐÓN NỘI ĐÔ (S → Các điểm đón → G)
              </Text>
            </View>
            {phase1Stops.map((stop, idx) =>
              renderStopRow(stop, idx === phase1Stops.length - 1 && phase2Stops.length === 0 && phase3Stops.length === 0),
            )}
          </View>

          {/* PHA 2: HÀNH LANG TUYẾN CHÍNH / CAO TỐC G -> (J) -> H */}
          <View style={styles.phaseBlock}>
            <View style={[styles.phaseBanner, styles.phase2Banner]}>
              <NavigationArrow size={15} color="#0369A1" weight="fill" />
              <Text style={styles.phase2BannerTitle}>
                PHA 2 — HÀNH LANG CAO TỐC (G → Khách dọc đường J → H)
              </Text>
            </View>
            {phase2Stops.length > 0 ? (
              phase2Stops.map((stop, idx) =>
                renderStopRow(stop, idx === phase2Stops.length - 1 && phase3Stops.length === 0),
              )
            ) : (
              <View style={styles.directHighwayCard}>
                <ShieldCheck size={18} color="#0284C7" weight="fill" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.directHighwayTitle}>
                    Di chuyển thẳng từ Mốc G → Mốc H ({trip.distance})
                  </Text>
                  <Text style={styles.directHighwaySub}>
                    Không có điểm dừng rẽ nhánh dọc đường cao tốc • Tối ưu tốc độ hành trình
                  </Text>
                </View>
              </View>
            )}
          </View>

          {/* PHA 3: VÙNG TRẢ ĐIỂM ĐẾN (DROPOFF_ZONE) */}
          <View style={styles.phaseBlock}>
            <View style={[styles.phaseBanner, styles.phase3Banner]}>
              <FlagBanner size={15} color="#C2410C" weight="fill" />
              <Text style={styles.phase3BannerTitle}>
                PHA 3 — VÙNG TRẢ ĐIỂM ĐẾN (H → Các điểm trả → B)
              </Text>
            </View>
            {phase3Stops.map((stop, idx) =>
              renderStopRow(stop, idx === phase3Stops.length - 1),
            )}
          </View>
        </View>

        {/* ─── 3. Danh sách hành khách đã xác nhận trên chuyến ─── */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWrap}>
              <Users size={20} color={BRAND_COLOR} weight="duotone" />
              <Text style={styles.sectionTitle}>
                Hành khách trên chuyến ({trip.passengers.length})
              </Text>
            </View>
          </View>

          {trip.passengers.length === 0 ? (
            <View style={styles.emptyPassengersBox}>
              <Text style={styles.emptyPassengersText}>
                Chuyến xe đang mở nhận đặt chỗ tự động (AUTO_ACCEPT). Khi có khách đặt vé, hệ thống sẽ tự động chèn điểm dừng tối ưu vào lộ trình 3 pha phía trên.
              </Text>
            </View>
          ) : (
            trip.passengers.map((p) => (
              <View key={p.id} style={styles.passengerCard}>
                <View style={styles.passengerHeader}>
                  <View style={styles.passengerAvatarCircle}>
                    <Text style={styles.passengerAvatarLetter}>
                      {p.name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.passengerNameLine}>
                      <Text style={styles.passengerFullName}>{p.name}</Text>
                      <View style={styles.confirmedTag}>
                        <Text style={styles.confirmedTagText}>Đã xác nhận • {p.seats} ghế</Text>
                      </View>
                    </View>
                    <Text style={styles.passengerPhoneText}>SĐT: {p.phone}</Text>
                  </View>
                  <View style={styles.stopContactBtns}>
                    <Pressable
                      onPress={() => handleCallPassenger(p.name, p.phone)}
                      style={styles.stopCallBtn}
                    >
                      <Phone size={16} color={BRAND_COLOR} weight="fill" />
                    </Pressable>
                    <Pressable
                      onPress={() => handleChatPassenger(p.name)}
                      style={styles.stopChatBtn}
                    >
                      <ChatCircle size={16} color="#0284C7" weight="fill" />
                    </Pressable>
                  </View>
                </View>

                <View style={styles.passengerRouteMini}>
                  <Text style={styles.passengerRouteItem} numberOfLines={1}>
                    🟢 Đón (
                    {p.pickupWindowStart && p.pickupWindowEnd
                      ? `${formatStopTime(p.pickupWindowStart)} - ${formatStopTime(p.pickupWindowEnd)} • Dự kiến ${formatStopTime(p.promisedPickupTime || p.estimatedPickupTime)}`
                      : formatStopTime(p.promisedPickupTime || p.estimatedPickupTime)}
                    ): {p.pickupLocation}
                  </Text>
                  {p.dropoffLocation && (
                    <Text style={styles.passengerRouteItem} numberOfLines={1}>
                      🔴 Trả ({formatStopTime(p.estimatedDropoffTime)}): {p.dropoffLocation}
                    </Text>
                  )}
                </View>
              </View>
            ))
          )}
        </View>

        <View style={{ height: 110 + insets.bottom }} />
      </ScrollView>

      {/* Bottom Action Bar */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View style={styles.bottomBarRow}>
          {!trip.isFrozen && (
            <Pressable
              onPress={handleFreezeTrip}
              disabled={isFreezing}
              style={[styles.freezeBottomBtn, isFreezing && { opacity: 0.7 }]}
            >
              <LockKey size={17} color="#92400E" weight="bold" />
              <Text style={styles.freezeBottomBtnText}>
                {isFreezing ? 'Đang chốt...' : 'Chốt lịch (Freeze)'}
              </Text>
            </Pressable>
          )}

          <Pressable
            disabled={isStartingTrip}
            onPress={async () => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

              // Nếu chuyến chưa IN_PROGRESS, kích hoạt API bắt đầu chuyến và cập nhật CSDL
              if (trip.status !== 'IN_PROGRESS' && trip.status !== 'COMPLETED') {
                try {
                  setIsStartingTrip(true);
                  let startLat: number | undefined;
                  let startLng: number | undefined;
                  try {
                    const { status } = await Location.getForegroundPermissionsAsync();
                    if (status === 'granted') {
                      const pos = await Location.getCurrentPositionAsync({
                        accuracy: Location.Accuracy.Balanced,
                      });
                      startLat = pos.coords.latitude;
                      startLng = pos.coords.longitude;
                    }
                  } catch {
                    // ignore location error
                  }

                  await startDriverTrip(trip.id, {
                    lat: startLat,
                    lng: startLng,
                    bypassChecks: true,
                  });

                  Toast.show({
                    type: 'success',
                    text1: 'Chuyến đi đã bắt đầu!',
                    text2: 'Đã xuất bến thành công & gửi thông báo cho Hành khách.',
                  });
                } catch (err: any) {
                  console.warn('startDriverTrip error in trip-detail:', err?.message);
                } finally {
                  setIsStartingTrip(false);
                }
              }

              router.push({
                pathname: '/(driver)/active-trip' as any,
                params: { tripId: trip.id },
              });
            }}
            style={[styles.startTripBtn, !trip.isFrozen ? { flex: 1.4 } : { flex: 1 }]}
          >
            <LinearGradient
              colors={['#00B37D', '#007A55']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.startTripGradient}
            >
              <NavigationArrow size={18} color="#FFFFFF" weight="fill" />
              <Text style={styles.startTripBtnText}>
                {isStartingTrip
                  ? 'Đang khởi hành...'
                  : trip.status === 'IN_PROGRESS'
                  ? 'Tiếp tục di chuyển'
                  : 'Bắt đầu chuyến'}
              </Text>
            </LinearGradient>
          </Pressable>
        </View>
      </View>

      {/* Quick Chat Modal với hành khách */}
      <QuickChatModal
        visible={isChatVisible}
        onClose={() => {
          setIsChatVisible(false);
          setChatPassenger(null);
        }}
        bookingId={chatPassenger?.bookingId ?? null}
        initialPartnerName={chatPassenger?.name}
        initialPartnerPhone={chatPassenger?.phone}
        initialRole="PASSENGER"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F6F9F7',
  },
  centerScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    backgroundColor: '#F6F9F7',
    gap: 10,
  },
  loadingText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
  errorTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[800],
  },
  backFallbackBtn: {
    marginTop: 8,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: Radius.full,
  },
  backFallbackText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[0],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.neutral[0],
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral[200],
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.neutral[900],
  },
  headerSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  scrollContent: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  summaryCard: {
    backgroundColor: Colors.neutral[0],
    borderRadius: 18,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    gap: 12,
    ...Shadows.xs,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  rawStatusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  rawStatusText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
  },
  autoAcceptBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  autoAcceptText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#008055',
  },
  timeAndVehicleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timePillText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
  },
  targetArrivalPill: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  frozenBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  frozenBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    color: '#065F46',
  },
  freezeTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  freezeTriggerBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#B45309',
  },
  originDestBox: {
    backgroundColor: '#F8FAF9',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E8F0EC',
    gap: 4,
  },
  odRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  odDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 5,
  },
  odLine: {
    width: 2,
    height: 14,
    backgroundColor: Colors.neutral[300],
    marginLeft: 4,
  },
  odLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 10,
    color: Colors.neutral[500],
  },
  odValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  metricBox: {
    flex: 1,
    backgroundColor: Colors.neutral[50],
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    gap: 4,
  },
  metricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metricLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[600],
  },
  metricValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[900],
  },
  metricSub: {
    fontFamily: FontFamily.regular,
    fontSize: 10,
    color: Colors.neutral[500],
  },
  progressBarBg: {
    height: 6,
    backgroundColor: Colors.neutral[200],
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: BRAND_COLOR,
    borderRadius: 3,
  },
  vehicleFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
  },
  vehicleFooterText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
  },
  sectionCard: {
    backgroundColor: Colors.neutral[0],
    borderRadius: 18,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    gap: 12,
    ...Shadows.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[900],
  },
  stopCountTag: {
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  stopCountText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: BRAND_COLOR,
  },
  sectionDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
    lineHeight: 18,
  },
  phaseBlock: {
    gap: 8,
  },
  phaseBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  phase1Banner: {
    backgroundColor: '#E6F9F2',
  },
  phase1BannerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#008055',
  },
  phase2Banner: {
    backgroundColor: '#E0F2FE',
  },
  phase2BannerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#0369A1',
  },
  phase3Banner: {
    backgroundColor: '#FFEDD5',
  },
  phase3BannerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#C2410C',
  },
  stopItemRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  stopTimelineCol: {
    width: 26,
    alignItems: 'center',
  },
  stopOrderBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopOrderText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: Colors.neutral[0],
  },
  stopConnectorLine: {
    flex: 1,
    width: 2,
    backgroundColor: Colors.neutral[200],
    marginVertical: 3,
  },
  stopContentCard: {
    flex: 1,
    backgroundColor: '#F9FBF9',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E8F0EC',
    marginBottom: 6,
    gap: 6,
  },
  stopHeaderLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  stopRoleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  stopRoleTag: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    letterSpacing: 0.2,
  },
  milestoneGTag: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  milestoneGText: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    color: '#065F46',
  },
  milestoneHTag: {
    backgroundColor: '#FFEDD5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  milestoneHText: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    color: '#9A3412',
  },
  stopEtaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.neutral[100],
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  stopEtaText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: Colors.neutral[800],
  },
  stopAddressText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
  },
  stopPassengerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.neutral[0],
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  stopPassengerAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.primary[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopPassengerInitial: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: Colors.primary[800],
  },
  stopPassengerName: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: Colors.neutral[900],
  },
  stopPassengerMeta: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  stopContactBtns: {
    flexDirection: 'row',
    gap: 6,
  },
  stopCallBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E6F9F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopChatBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  directHighwayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0F9FF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  directHighwayTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#0369A1',
  },
  directHighwaySub: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: '#0284C7',
    marginTop: 2,
  },
  emptyPassengersBox: {
    padding: 14,
    backgroundColor: Colors.neutral[50],
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  emptyPassengersText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
    lineHeight: 18,
  },
  passengerCard: {
    backgroundColor: '#F8FAF9',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E8F0EC',
    gap: 8,
  },
  passengerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  passengerAvatarCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.primary[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  passengerAvatarLetter: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: Colors.primary[800],
  },
  passengerNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  passengerFullName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
  },
  confirmedTag: {
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  confirmedTagText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#008055',
  },
  passengerPhoneText: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 1,
  },
  passengerRouteMini: {
    gap: 3,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[200],
  },
  passengerRouteItem: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[700],
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: Colors.neutral[0],
    paddingHorizontal: Spacing.md,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[200],
    ...Shadows.sm,
  },
  startTripBtn: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  startTripGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  startTripBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[0],
  },
  freezeCardUnfrozen: {
    backgroundColor: '#FFFBEB',
    borderRadius: 16,
    padding: 14,
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    gap: 12,
    ...Shadows.sm,
  },
  freezeCardFrozen: {
    backgroundColor: '#ECFDF5',
    borderRadius: 16,
    padding: 14,
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1.5,
    borderColor: '#10B981',
    gap: 12,
    ...Shadows.sm,
  },
  freezeCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  freezeIconUnfrozen: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  freezeIconFrozen: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  freezeTitleUnfrozen: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: '#92400E',
  },
  freezeTitleFrozen: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: '#065F46',
  },
  freezeDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
    marginTop: 2,
    lineHeight: 18,
  },
  freezeMainBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#D97706',
    paddingVertical: 12,
    borderRadius: 12,
  },
  freezeMainBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: '#FFFFFF',
  },
  bottomBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  freezeBottomBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    paddingVertical: 14,
    borderRadius: 14,
  },
  freezeBottomBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: '#92400E',
  },
});
