/**
 * SmartRide — Driver Trip Detail Screen (Chi tiết chuyến đi — Tài xế)
 *
 * Bố cục hiện đại, rõ ràng, không dùng thuật ngữ kỹ thuật nội bộ:
 * - Tổng quan chuyến: Ngày giờ đến, Giờ bắt đầu, Điểm xuất phát -> Điểm đến,
 *   Ghế đã đặt, Doanh thu dự kiến, Phương tiện & quãng đường.
 * - Dải trạng thái chốt lịch gọn 1 dòng (loại bỏ các khung Freeze trùng lặp).
 * - Lộ trình đón & trả khách theo thứ tự dừng thực tế kèm liên hệ nhanh hành khách.
 * - Danh sách hành khách đã đặt chỗ trên chuyến.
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
  CurrencyCircleDollar,
  NavigationArrow,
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

function formatCleanDateTime(isoStr?: string | null, preformatted?: string | null): string {
  if (isoStr) {
    const d = new Date(isoStr);
    if (!isNaN(d.getTime())) {
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${hh}:${mm} · ${dd}/${mo}/${yyyy}`;
    }
  }
  if (preformatted && preformatted !== '--:--') {
    return preformatted.replace(' • ', ' · ');
  }
  return '—';
}

function getStatusBadgeInfo(rawStatus: string) {
  switch (rawStatus) {
    case 'FULL':
      return { label: 'Đã kín ghế', bg: '#DBEAFE', text: '#1D4ED8' };
    case 'PARTIALLY_BOOKED':
      return { label: 'Đã có khách', bg: '#FEF3C7', text: '#B45309' };
    case 'IN_PROGRESS':
      return { label: 'Đang chạy', bg: '#DBEAFE', text: '#1D4ED8' };
    case 'COMPLETED':
      return { label: 'Hoàn thành', bg: '#F3F4F6', text: '#374151' };
    case 'CANCELLED':
      return { label: 'Đã huỷ', bg: '#FEE2E2', text: '#DC2626' };
    case 'OPEN_FOR_BOOKING':
    case 'PUBLISHED':
    default:
      return { label: 'Đang mở đặt chỗ', bg: '#ECFDF5', text: '#059669' };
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

  const [chatPassenger, setChatPassenger] = useState<{
    bookingId?: number;
    name?: string;
    phone?: string;
  } | null>(null);
  const [isChatVisible, setIsChatVisible] = useState<boolean>(false);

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
        text2: 'Không tìm thấy mã đặt chỗ để mở khung chat.',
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
        text1: 'Đã chốt lịch chuyến đi!',
        text2: 'Đã khoá lịch trình và gửi giờ đón cụ thể đến hành khách.',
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
        <Text style={styles.loadingText}>Đang tải thông tin chuyến đi...</Text>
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

  const statusBadge = getStatusBadgeInfo(trip.rawStatus);
  const fillPercent =
    trip.totalSeats > 0 ? Math.min(100, Math.round((trip.bookedSeats / trip.totalSeats) * 100)) : 0;
  const hasConfirmedStart =
    trip.isFrozen || trip.status === 'IN_PROGRESS' || trip.status === 'COMPLETED';
  const startDisplay = hasConfirmedStart
    ? formatCleanDateTime(trip.departureTimeIso, trip.departureTime)
    : 'Chờ chốt lịch';
  const arrivalDisplay = formatCleanDateTime(
    trip.targetArrivalTimeIso || trip.estimatedArrivalIso,
    trip.targetArrivalTime || trip.estimatedArrival,
  );
  const isFinished = trip.status === 'COMPLETED' || trip.status === 'CANCELLED';

  // Nhóm điểm dừng theo khu vực đón -> dọc tuyến -> trả khách
  const phase1Stops = trip.routeStops.filter((s) => s.phase === 'PICKUP_ZONE');
  const phase2Stops = trip.routeStops.filter((s) => s.phase === 'ROUTE');
  const phase3Stops = trip.routeStops.filter((s) => s.phase === 'DROPOFF_ZONE');

  const renderStopRow = (stop: DriverRouteStop, isLastInTimeline: boolean) => {
    const isOrigin = stop.stopType === 'ORIGIN';
    const isDest = stop.stopType === 'DESTINATION';
    const isPickup = stop.stopType === 'PICKUP';
    const isDropoff = stop.stopType === 'DROPOFF';

    const timeStr = isDest
      ? formatStopTime(
          trip.targetArrivalTimeIso ||
            trip.estimatedArrivalIso ||
            stop.plannedArrival ||
            stop.estimatedArrival,
        )
      : formatStopTime(stop.plannedArrival || stop.estimatedArrival);

    const dotColor = isOrigin
      ? '#059669'
      : isDest
      ? '#DC2626'
      : stop.phase === 'ROUTE'
      ? '#0284C7'
      : isPickup
      ? BRAND_COLOR
      : '#EA580C';

    const roleLabel = isOrigin
      ? 'Điểm xuất phát'
      : isDest
      ? 'Điểm đến'
      : stop.phase === 'ROUTE'
      ? isPickup
        ? 'Đón dọc tuyến'
        : 'Trả dọc tuyến'
      : isPickup
      ? 'Đón khách'
      : 'Trả khách';

    return (
      <View key={stop.id} style={styles.stopItemRow}>
        {/* Cột trái: Số thứ tự & Đường nối */}
        <View style={styles.stopTimelineCol}>
          <View style={[styles.stopOrderBadge, { backgroundColor: dotColor }]}>
            <Text style={styles.stopOrderText}>{stop.stopOrder}</Text>
          </View>
          {!isLastInTimeline && <View style={styles.stopConnectorLine} />}
        </View>

        {/* Cột phải: Thẻ thông tin điểm dừng gọn gàng */}
        <View style={styles.stopContentCard}>
          <View style={styles.stopHeaderLine}>
            <Text style={[styles.stopRoleTag, { color: dotColor }]}>{roleLabel}</Text>
            <View style={styles.stopEtaPill}>
              <Clock size={11} color={Colors.neutral[600]} weight="bold" />
              <Text style={styles.stopEtaText}>{timeStr}</Text>
            </View>
          </View>

          <Text style={styles.stopAddressText}>{stop.address}</Text>

          {(isPickup || isDropoff) && (
            <View style={styles.stopPassengerBox}>
              <View style={styles.stopPassengerAvatar}>
                <Text style={styles.stopPassengerInitial}>
                  {(stop.passengerName || 'K').charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.stopPassengerName} numberOfLines={1}>
                  {stop.passengerName || `Hành khách #${stop.bookingId || stop.stopOrder}`}
                </Text>
                <Text style={styles.stopPassengerMeta}>
                  {stop.passengerCount || 1} ghế · {isPickup ? 'Lên xe' : 'Xuống xe'}
                </Text>
              </View>

              <View style={styles.stopContactBtns}>
                <Pressable
                  onPress={() => handleCallPassenger(stop.passengerName, stop.passengerPhone)}
                  style={styles.stopCallBtn}
                  hitSlop={4}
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
                  hitSlop={4}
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
      {/* ── Header gọn sạch ── */}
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
        <Text style={styles.headerTitle} numberOfLines={1}>
          Chuyến đi #{trip.id}
        </Text>
        <View style={[styles.headerStatusPill, { backgroundColor: statusBadge.bg }]}>
          <Text style={[styles.headerStatusText, { color: statusBadge.text }]}>
            {statusBadge.label}
          </Text>
        </View>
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
        {/* ─── 1. Thẻ tổng quan chuyến đi ─── */}
        <View style={styles.summaryCard}>
          {/* Thời gian 2 cột cân đối */}
          <View style={styles.timeGrid}>
            <View style={styles.timeBox}>
              <View style={styles.timeBoxHeader}>
                <FlagBanner size={13} color={BRAND_COLOR} weight="fill" />
                <Text style={styles.timeBoxLabel}>Ngày giờ đến</Text>
              </View>
              <Text style={styles.timeBoxValuePrimary}>{arrivalDisplay}</Text>
            </View>

            <View style={styles.timeBoxDivider} />

            <View style={styles.timeBox}>
              <View style={styles.timeBoxHeader}>
                <Clock size={13} color={Colors.neutral[500]} weight="bold" />
                <Text style={styles.timeBoxLabel}>Giờ bắt đầu</Text>
              </View>
              <Text
                style={
                  hasConfirmedStart ? styles.timeBoxValue : styles.timeBoxValuePending
                }
              >
                {startDisplay}
              </Text>
            </View>
          </View>

          {/* Điểm xuất phát -> Điểm đến */}
          <View style={styles.originDestBox}>
            <View style={styles.odTimelineCol}>
              <View style={[styles.odDot, { backgroundColor: BRAND_COLOR }]} />
              <View style={styles.odLine} />
              <View style={[styles.odDot, { backgroundColor: Colors.error.main }]} />
            </View>
            <View style={styles.odAddrCol}>
              <View style={styles.odItem}>
                <Text style={styles.odLabel}>Điểm xuất phát</Text>
                <Text style={styles.odValue}>{trip.origin}</Text>
              </View>
              <View style={styles.odItem}>
                <Text style={styles.odLabel}>Điểm đến</Text>
                <Text style={styles.odValue}>{trip.destination}</Text>
              </View>
            </View>
          </View>

          {/* Tiến độ lấp đầy ghế & Doanh thu dự kiến */}
          <View style={styles.metricsGrid}>
            <View style={styles.metricBox}>
              <View style={styles.metricHeader}>
                <Users size={14} color={BRAND_COLOR} weight="fill" />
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
                <CurrencyCircleDollar size={14} color={BRAND_COLOR} weight="fill" />
                <Text style={styles.metricLabel}>Doanh thu dự kiến</Text>
              </View>
              <Text style={[styles.metricValue, { color: BRAND_COLOR }]}>
                {trip.estimatedEarnings.toLocaleString('vi-VN')}đ
              </Text>
              <Text style={styles.metricSub}>
                {trip.pricePerSeat.toLocaleString('vi-VN')}đ/ghế
              </Text>
            </View>
          </View>

          {/* Phương tiện & Cự ly */}
          <View style={styles.vehicleFooterRow}>
            <Car size={15} color={Colors.neutral[600]} weight="duotone" />
            <Text style={styles.vehicleFooterText} numberOfLines={1}>
              {trip.vehicleLabel || 'Xe đã xác minh'} · {trip.distance} (~{trip.estimatedDuration})
            </Text>
          </View>
        </View>

        {/* ─── Dải trạng thái chốt lịch gọn 1 dòng ─── */}
        {!isFinished && (
          <View
            style={
              trip.isFrozen ? styles.statusStripFrozen : styles.statusStripPending
            }
          >
            {trip.isFrozen ? (
              <ShieldCheck size={17} color="#059669" weight="fill" />
            ) : (
              <LockKey size={17} color="#B45309" weight="fill" />
            )}
            <Text
              style={
                trip.isFrozen
                  ? styles.statusStripTextFrozen
                  : styles.statusStripTextPending
              }
            >
              {trip.isFrozen
                ? 'Đã chốt lịch trình · Giờ đón cụ thể đã gửi đến hành khách.'
                : 'Chưa chốt lịch · Tự động chốt trước 24h hoặc bấm "Chốt chuyến" bên dưới.'}
            </Text>
          </View>
        )}

        {/* ─── 2. Lộ trình đón & trả khách ─── */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWrap}>
              <NavigationArrow size={18} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.sectionTitle}>Lộ trình đón & trả</Text>
            </View>
            <View style={styles.stopCountTag}>
              <Text style={styles.stopCountText}>{trip.routeStops.length} điểm dừng</Text>
            </View>
          </View>

          {/* Khu vực đón khách */}
          {phase1Stops.length > 0 && (
            <View style={styles.phaseBlock}>
              <View style={styles.phaseHeaderRow}>
                <View style={[styles.phaseDot, { backgroundColor: BRAND_COLOR }]} />
                <Text style={styles.phaseLabel}>Khu vực đón khách</Text>
              </View>
              {phase1Stops.map((stop, idx) =>
                renderStopRow(
                  stop,
                  idx === phase1Stops.length - 1 &&
                    phase2Stops.length === 0 &&
                    phase3Stops.length === 0,
                ),
              )}
            </View>
          )}

          {/* Dọc tuyến chính */}
          {phase2Stops.length > 0 ? (
            <View style={styles.phaseBlock}>
              <View style={styles.phaseHeaderRow}>
                <View style={[styles.phaseDot, { backgroundColor: '#0284C7' }]} />
                <Text style={styles.phaseLabel}>Dọc tuyến chính</Text>
              </View>
              {phase2Stops.map((stop, idx) =>
                renderStopRow(stop, idx === phase2Stops.length - 1 && phase3Stops.length === 0),
              )}
            </View>
          ) : (
            phase1Stops.length > 0 &&
            phase3Stops.length > 0 && (
              <View style={styles.mainRoutePill}>
                <NavigationArrow size={13} color="#0284C7" weight="fill" />
                <Text style={styles.mainRoutePillText}>
                  Chặng chính · {trip.distance} (~{trip.estimatedDuration})
                </Text>
              </View>
            )
          )}

          {/* Khu vực trả khách */}
          {phase3Stops.length > 0 && (
            <View style={[styles.phaseBlock, { marginBottom: 0 }]}>
              <View style={styles.phaseHeaderRow}>
                <View style={[styles.phaseDot, { backgroundColor: '#EA580C' }]} />
                <Text style={styles.phaseLabel}>Khu vực trả khách</Text>
              </View>
              {phase3Stops.map((stop, idx) =>
                renderStopRow(stop, idx === phase3Stops.length - 1),
              )}
            </View>
          )}
        </View>

        {/* ─── 3. Hành khách trên chuyến ─── */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWrap}>
              <Users size={18} color={BRAND_COLOR} weight="fill" />
              <Text style={styles.sectionTitle}>
                Hành khách ({trip.passengers.length})
              </Text>
            </View>
            <Text style={styles.seatsSummaryCaption}>
              Còn trống {trip.availableSeats} ghế
            </Text>
          </View>

          {trip.passengers.length === 0 ? (
            <View style={styles.emptyPassengersBox}>
              <Text style={styles.emptyPassengersText}>
                Chưa có hành khách đặt chỗ. Các điểm đón/trả sẽ tự động cập nhật khi có khách đặt vé.
              </Text>
            </View>
          ) : (
            <View style={styles.passengersList}>
              {trip.passengers.map((p) => {
                const pickupTimeLabel =
                  p.pickupWindowStart && p.pickupWindowEnd
                    ? `${formatStopTime(p.pickupWindowStart)}–${formatStopTime(p.pickupWindowEnd)}`
                    : formatStopTime(p.promisedPickupTime || p.estimatedPickupTime);

                return (
                  <View key={p.id} style={styles.passengerCard}>
                    <View style={styles.passengerHeader}>
                      <View style={styles.passengerAvatarCircle}>
                        <Text style={styles.passengerAvatarLetter}>
                          {p.name.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.passengerNameLine}>
                          <Text style={styles.passengerFullName} numberOfLines={1}>
                            {p.name}
                          </Text>
                          <View style={styles.seatCountTag}>
                            <Text style={styles.seatCountTagText}>{p.seats} ghế</Text>
                          </View>
                        </View>
                        <Text style={styles.passengerPhoneText}>{p.phone}</Text>
                      </View>
                      <View style={styles.stopContactBtns}>
                        <Pressable
                          onPress={() => handleCallPassenger(p.name, p.phone)}
                          style={styles.stopCallBtn}
                          hitSlop={4}
                        >
                          <Phone size={15} color={BRAND_COLOR} weight="fill" />
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            handleChatPassenger(p.name, Number(p.id), p.phone)
                          }
                          style={styles.stopChatBtn}
                          hitSlop={4}
                        >
                          <ChatCircle size={15} color="#0284C7" weight="fill" />
                        </Pressable>
                      </View>
                    </View>

                    <View style={styles.passengerRouteMini}>
                      <View style={styles.passengerStopRow}>
                        <View style={[styles.miniDot, { backgroundColor: BRAND_COLOR }]} />
                        <Text style={styles.passengerRouteItem} numberOfLines={1}>
                          Đón ({pickupTimeLabel}): {p.pickupLocation}
                        </Text>
                      </View>
                      {p.dropoffLocation && (
                        <View style={styles.passengerStopRow}>
                          <View
                            style={[styles.miniDot, { backgroundColor: Colors.error.main }]}
                          />
                          <Text style={styles.passengerRouteItem} numberOfLines={1}>
                            Trả ({formatStopTime(p.estimatedDropoffTime)}): {p.dropoffLocation}
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        <View style={{ height: isFinished ? 40 : 100 + insets.bottom }} />
      </ScrollView>

      {/* ── Bottom Action Bar ── */}
      {!isFinished && (
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={styles.bottomBarRow}>
            {!trip.isFrozen && trip.status === 'SCHEDULED' && (
              <Pressable
                onPress={handleFreezeTrip}
                disabled={isFreezing}
                style={[styles.freezeBottomBtn, isFreezing && { opacity: 0.65 }]}
              >
                <LockKey size={16} color="#92400E" weight="bold" />
                <Text style={styles.freezeBottomBtnText}>
                  {isFreezing ? 'Đang chốt...' : 'Chốt chuyến'}
                </Text>
              </Pressable>
            )}

            <Pressable
              disabled={isStartingTrip}
              onPress={async () => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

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
                      text2: 'Đã thông báo khởi hành đến hành khách.',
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
              style={[
                styles.startTripBtn,
                !trip.isFrozen && trip.status === 'SCHEDULED'
                  ? { flex: 1.45 }
                  : { flex: 1 },
              ]}
            >
              <LinearGradient
                colors={['#00B37D', '#008A60']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.startTripGradient}
              >
                <NavigationArrow size={17} color="#FFFFFF" weight="fill" />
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
      )}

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
    backgroundColor: '#F8FAF9',
  },
  centerScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    backgroundColor: '#F8FAF9',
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
    color: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EEF2F6',
    gap: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[900],
  },
  headerStatusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  headerStatusText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
  },
  scrollContent: {
    padding: Spacing.base,
    gap: 14,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
    ...Shadows.xs,
  },
  timeGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  timeBox: {
    flex: 1,
    gap: 3,
  },
  timeBoxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  timeBoxLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  timeBoxValuePrimary: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: BRAND_COLOR,
  },
  timeBoxValue: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: Colors.neutral[900],
  },
  timeBoxValuePending: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: Colors.neutral[500],
  },
  timeBoxDivider: {
    width: 1,
    height: 30,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 12,
  },
  originDestBox: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 2,
  },
  odTimelineCol: {
    alignItems: 'center',
    width: 12,
    paddingTop: 5,
    paddingBottom: 5,
  },
  odDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  odLine: {
    width: 1.5,
    flex: 1,
    minHeight: 24,
    backgroundColor: Colors.neutral[300],
    marginVertical: 4,
  },
  odAddrCol: {
    flex: 1,
    gap: 12,
  },
  odItem: {
    gap: 2,
  },
  odLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  odValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
    lineHeight: 19,
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  metricBox: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: Radius.md,
    padding: 11,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    gap: 4,
  },
  metricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metricLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: Colors.neutral[500],
  },
  metricValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[900],
  },
  metricSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  progressBarBg: {
    height: 5,
    backgroundColor: Colors.neutral[200],
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 4,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: BRAND_COLOR,
    borderRadius: 3,
  },
  vehicleFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
  },
  vehicleFooterText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: Colors.neutral[600],
  },
  statusStripPending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: Radius.md,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  statusStripFrozen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: Radius.md,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  statusStripTextPending: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#92400E',
    lineHeight: 17,
  },
  statusStripTextFrozen: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#166534',
    lineHeight: 17,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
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
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: BRAND_COLOR,
  },
  seatsSummaryCaption: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[500],
  },
  phaseBlock: {
    marginBottom: 12,
  },
  phaseHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 10,
  },
  phaseDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  phaseLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Colors.neutral[600],
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  mainRoutePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radius.full,
    marginBottom: 14,
    marginLeft: 32,
  },
  mainRoutePillText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#0369A1',
  },
  stopItemRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  stopTimelineCol: {
    alignItems: 'center',
    width: 22,
  },
  stopOrderBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopOrderText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  stopConnectorLine: {
    width: 2,
    flex: 1,
    minHeight: 16,
    backgroundColor: '#E2E8F0',
    marginVertical: 3,
  },
  stopContentCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: Radius.md,
    padding: 11,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    marginBottom: 10,
    gap: 6,
  },
  stopHeaderLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stopRoleTag: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
  },
  stopEtaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stopEtaText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: Colors.neutral[800],
  },
  stopAddressText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
    lineHeight: 19,
  },
  stopPassengerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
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
    fontSize: 12.5,
    color: BRAND_COLOR,
  },
  stopPassengerName: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Colors.neutral[900],
  },
  stopPassengerMeta: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: Colors.neutral[500],
  },
  stopContactBtns: {
    flexDirection: 'row',
    gap: 7,
  },
  stopCallBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#ECFDF5',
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
  emptyPassengersBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: Radius.md,
    padding: 14,
  },
  emptyPassengersText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[500],
    lineHeight: 19,
  },
  passengersList: {
    gap: 10,
  },
  passengerCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: Radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    gap: 10,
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
    fontSize: 14,
    color: BRAND_COLOR,
  },
  passengerNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  passengerFullName: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
    flexShrink: 1,
  },
  seatCountTag: {
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  seatCountTagText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#059669',
  },
  passengerPhoneText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  passengerRouteMini: {
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  passengerStopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  miniDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  passengerRouteItem: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Colors.neutral[700],
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EEF2F6',
    paddingHorizontal: Spacing.base,
    paddingTop: 12,
    ...Shadows.md,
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
    height: 48,
    borderRadius: Radius.md,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  freezeBottomBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: '#92400E',
  },
  startTripBtn: {
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  startTripGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: Radius.md,
  },
  startTripBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: '#FFFFFF',
  },
});
