/**
 * SmartRide — Driver Trip Detail Screen (Chi tiết chuyến đi — Tài xế)
 *
 * Bố cục hiện đại, đa sắc khoa học, đồng bộ bộ nhận diện SmartRide:
 * - Header Gradient Cyan -> Emerald bo góc + nút quay lại mờ kính + trạng thái nổi bật
 * - Thẻ tổng quan gối lên đường cong Header với 2 thẻ KPI Gradient (Xanh biển & Ngọc lục bảo),
 *   lịch trình nhuộm màu và thẻ biển số xe rõ ràng
 * - Dải trạng thái chốt lịch trình gọn gàng, dễ nhận biết
 * - Lộ trình đón & trả phân màu theo 3 chặng (Đón khách: Xanh ngọc, Dọc tuyến: Xanh biển,
 *   Trả khách/Đích: Cam san hô - Đỏ) kèm tách gọn khoảng cách khách tự di chuyển
 * - Thẻ hành khách gọn tên, hiện đủ thông tin đón/trả và liên hệ nhanh Gọi / Nhắn tin
 */

import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Alert,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  FadeInDown,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated';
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
  MapPin,
  Flask,
  PencilSimple,
  XCircle,
  X,
  LockSimple,
  WarningCircle,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import {
  getDriverTripDetail,
  freezeDriverTrip,
  startDriverTrip,
  updateDriverTrip,
  cancelDriverTrip,
  type DriverTrip,
  type DriverRouteStop,
} from '@/services/driverService';
import { QuickChatModal } from '@/components/chat/QuickChatModal';
import { parseEnRouteAddress } from '@/utils/enRouteHelper';

const SCREEN_BG = '#F3F7F6';

const PASSENGER_AVATAR_PALETTES = [
  { bg: '#D1FAE5', text: '#047857', border: '#A7F3D0' },
  { bg: '#E0F2FE', text: '#0369A1', border: '#BAE6FD' },
  { bg: '#E0E7FF', text: '#4338CA', border: '#C7D2FE' },
  { bg: '#FEF3C7', text: '#B45309', border: '#FDE68A' },
];

/** Bỏ hậu tố vai trò kỹ thuật trong ngoặc như "(Hành khách)" để tên luôn gọn gàng */
function sanitizePersonName(raw?: string | null, fallback = 'Hành khách'): string {
  const cleaned = (raw || '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

/** Tách nhãn phương tiện "Toyota Innova Cross • 76A-123.45" thành tên xe + biển số */
function splitVehicleLabel(label?: string | null): { model: string; plate?: string } {
  const raw = (label || '').trim();
  if (!raw) return { model: 'Xe đã xác minh' };
  const parts = raw
    .split(/[•·]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return { model: parts[0], plate: parts.slice(1).join(' · ') };
  }
  return { model: raw };
}

/**
 * Chuẩn hoá địa chỉ điểm dừng dọc tuyến (dùng chung `parseEnRouteAddress`):
 * Tách sạch cả định dạng Trạm Xăng mới "(Đón/Trả dọc tuyến • khách tự di chuyển ~1.2km)"
 * lẫn định dạng cũ "(Khách tự di chuyển ~4644m)" thành chip gọn và giữ lại địa chỉ sạch.
 */
function parseStopAddress(
  raw?: string | null,
  mode?: 'DOOR_TO_DOOR' | 'EN_ROUTE',
): { cleanAddress: string; walkNote?: string; isEnRoute: boolean; isGasStation: boolean } {
  const parsed = parseEnRouteAddress(raw, { mode, forDriver: true });
  return {
    cleanAddress: parsed.cleanAddress,
    walkNote: parsed.walkNote,
    isEnRoute: parsed.isEnRoute,
    isGasStation: parsed.isGasStation,
  };
}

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
      return {
        label: 'Đã kín ghế',
        bg: '#EEF2FF',
        text: '#4338CA',
        dot: '#4F46E5',
        isLive: false,
      };
    case 'PARTIALLY_BOOKED':
      return {
        label: 'Đã có khách',
        bg: '#FEF3C7',
        text: '#92400E',
        dot: '#D97706',
        isLive: false,
      };
    case 'IN_PROGRESS':
      return {
        label: 'Đang chạy',
        bg: '#FFFFFF',
        text: '#0369A1',
        dot: '#00B37D',
        isLive: true,
      };
    case 'COMPLETED':
      return {
        label: 'Hoàn thành',
        bg: '#F1F5F9',
        text: '#334155',
        dot: '#64748B',
        isLive: false,
      };
    case 'CANCELLED':
      return {
        label: 'Đã huỷ',
        bg: '#FEE2E2',
        text: '#B91C1C',
        dot: '#DC2626',
        isLive: false,
      };
    case 'OPEN_FOR_BOOKING':
    case 'PUBLISHED':
    default:
      return {
        label: 'Đang mở đặt chỗ',
        bg: '#FFFFFF',
        text: '#047857',
        dot: '#10B981',
        isLive: false,
      };
  }
}

const CANCEL_REASON_PRESETS = [
  'Thay đổi lịch trình cá nhân',
  'Xe gặp sự cố kỹ thuật cần bảo dưỡng',
  'Điều kiện thời tiết không thuận lợi',
  'Lý do sức khỏe đột xuất',
];

const DEPARTURE_OFFSET_BOOKED = [-15, -10, -5, 0, 5, 10, 15];
const DEPARTURE_OFFSET_EMPTY = [-60, -30, -15, 0, 15, 30, 60];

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

  // Edit Trip Modal state (UC-DRI-05)
  const [isEditModalVisible, setIsEditModalVisible] = useState<boolean>(false);
  const [editPrice, setEditPrice] = useState<string>('');
  const [editSeats, setEditSeats] = useState<string>('');
  const [editNote, setEditNote] = useState<string>('');
  const [editDepartureOffsetMin, setEditDepartureOffsetMin] = useState<number>(0);
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  // Cancel Trip Modal state (UC-DRI-06)
  const [isCancelModalVisible, setIsCancelModalVisible] = useState<boolean>(false);
  const [cancelReason, setCancelReason] = useState<string>('');
  const [isCancellingTrip, setIsCancellingTrip] = useState<boolean>(false);

  const [chatPassenger, setChatPassenger] = useState<{
    bookingId?: number;
    name?: string;
    phone?: string;
  } | null>(null);
  const [isChatVisible, setIsChatVisible] = useState<boolean>(false);

  const livePulse = useSharedValue(1);
  useEffect(() => {
    livePulse.value = withRepeat(
      withTiming(0.3, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [livePulse]);

  const liveDotAnimStyle = useAnimatedStyle(() => ({
    opacity: livePulse.value,
  }));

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
    const cleanName = sanitizePersonName(name);
    const targetPhone = phone || '0901234567';
    Linking.openURL(`tel:${targetPhone}`).catch(() => {
      Toast.show({
        type: 'info',
        text1: `Gọi điện cho ${cleanName}`,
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
    const cleanName = sanitizePersonName(name);
    if (bookingId) {
      setChatPassenger({ bookingId, name: cleanName, phone });
      setIsChatVisible(true);
    } else {
      Toast.show({
        type: 'info',
        text1: `Nhắn tin cho ${cleanName}`,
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

  const handleOpenEditModal = () => {
    if (!trip) return;
    Haptics.selectionAsync();
    if (trip.isFrozen) {
      Alert.alert(
        'Chuyến đã chốt lịch trình',
        'Chuyến xe đã chốt lịch trình (Freeze T-24h), không thể chỉnh sửa thông tin chuyến.',
      );
      return;
    }
    setEditPrice(String(Math.round(trip.pricePerSeat)));
    setEditSeats(String(trip.availableSeats));
    setEditNote(trip.notes || '');
    setEditDepartureOffsetMin(0);
    setIsEditModalVisible(true);
  };

  const handleSaveEditTrip = async () => {
    if (!trip || isSavingEdit) return;
    const hasPassengers = trip.bookedSeats > 0 || trip.passengers.length > 0;
    const parsedSeats = Number.parseInt(editSeats, 10);
    const parsedPrice = Number.parseInt(editPrice.replace(/\D/g, ''), 10);

    if (!Number.isFinite(parsedSeats) || parsedSeats < 1 || parsedSeats > 15) {
      Alert.alert('Số ghế không hợp lệ', 'Số ghế trống phải từ 1 đến 15 ghế.');
      return;
    }
    if (hasPassengers && parsedSeats < trip.availableSeats) {
      Alert.alert(
        'Không thể giảm số ghế',
        'Khi đã có hành khách đặt chỗ, bạn chỉ có thể giữ nguyên hoặc tăng thêm số ghế trống.',
      );
      return;
    }
    if (!hasPassengers && (!Number.isFinite(parsedPrice) || parsedPrice < 10000)) {
      Alert.alert('Giá vé không hợp lệ', 'Vui lòng nhập giá vé tối thiểu 10.000đ/ghế.');
      return;
    }

    const payload: {
      availableSeats?: number;
      pricePerSeat?: number;
      departureTime?: string;
      driverNote?: string;
    } = {
      driverNote: editNote.trim(),
    };

    if (parsedSeats !== trip.availableSeats) {
      payload.availableSeats = parsedSeats;
    }
    if (!hasPassengers && parsedPrice !== Math.round(trip.pricePerSeat)) {
      payload.pricePerSeat = parsedPrice;
    }
    if (editDepartureOffsetMin !== 0 && trip.departureTimeIso) {
      const baseMs = new Date(trip.departureTimeIso).getTime();
      const nextDep = new Date(baseMs + editDepartureOffsetMin * 60 * 1000);
      if (nextDep.getTime() <= Date.now()) {
        Alert.alert('Giờ khởi hành không hợp lệ', 'Thời gian khởi hành mới phải ở tương lai.');
        return;
      }
      payload.departureTime = nextDep.toISOString();
    }

    setIsSavingEdit(true);
    try {
      await updateDriverTrip(trip.id, payload);
      setIsEditModalVisible(false);
      Toast.show({
        type: 'success',
        text1: 'Cập nhật chuyến đi thành công!',
        text2: hasPassengers
          ? 'Đã lưu thông tin và gửi thông báo tới hành khách.'
          : 'Thông tin chuyến xe đã được cập nhật.',
      });
      await loadDetail(true);
    } catch (err: any) {
      const serverMsg =
        err?.response?.data?.message || 'Không thể cập nhật chuyến đi. Vui lòng thử lại.';
      Alert.alert('Không thể cập nhật chuyến', String(serverMsg));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleOpenCancelModal = () => {
    if (!trip) return;
    Haptics.selectionAsync();
    const hasPassengers = trip.bookedSeats > 0 || trip.passengers.length > 0;
    if (hasPassengers) {
      Alert.alert(
        'Không thể hủy chuyến',
        'Chuyến xe đã có hành khách đặt chỗ. Nhằm đảm bảo cam kết dịch vụ, bạn không thể tự hủy chuyến khi đã có khách. Vui lòng liên hệ bộ phận hỗ trợ nếu gặp sự cố bất khả kháng.',
      );
      return;
    }
    setCancelReason('');
    setIsCancelModalVisible(true);
  };

  const handleConfirmCancelTrip = async () => {
    if (!trip || isCancellingTrip) return;
    const trimmedReason = cancelReason.trim();
    if (!trimmedReason) {
      Alert.alert('Thiếu lý do hủy', 'Vui lòng chọn hoặc nhập lý do hủy chuyến.');
      return;
    }

    setIsCancellingTrip(true);
    try {
      await cancelDriverTrip(trip.id, trimmedReason);
      setIsCancelModalVisible(false);
      Toast.show({
        type: 'success',
        text1: 'Đã hủy chuyến đi',
        text2: 'Chuyến xe đã chuyển sang trạng thái đã hủy và ẩn khỏi tìm kiếm.',
      });
      await loadDetail(true);
    } catch (err: any) {
      const serverMsg =
        err?.response?.data?.message || 'Không thể hủy chuyến đi. Vui lòng thử lại.';
      Alert.alert('Không thể hủy chuyến', String(serverMsg));
    } finally {
      setIsCancellingTrip(false);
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
    : 'Chờ chốt 24h';
  const arrivalDisplay = formatCleanDateTime(
    trip.targetArrivalTimeIso || trip.estimatedArrivalIso,
    trip.targetArrivalTime || trip.estimatedArrival,
  );
  const isFinished = trip.status === 'COMPLETED' || trip.status === 'CANCELLED';
  const vehicleInfo = splitVehicleLabel(trip.vehicleLabel);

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

    // Bảng màu riêng theo vai trò & chặng dừng
    const stopTheme = isOrigin
      ? {
          accent: '#059669',
          cardBg: '#F0FDF7',
          cardBorder: '#A7F3D0',
          tagBg: '#D1FAE5',
          tagText: '#065F46',
          label: 'Điểm xuất phát',
        }
      : isDest
      ? {
          accent: '#DC2626',
          cardBg: '#FEF2F2',
          cardBorder: '#FECACA',
          tagBg: '#FEE2E2',
          tagText: '#B91C1C',
          label: 'Điểm đến',
        }
      : stop.phase === 'ROUTE'
      ? {
          accent: '#0284C7',
          cardBg: '#F0F9FF',
          cardBorder: '#BAE6FD',
          tagBg: '#E0F2FE',
          tagText: '#0369A1',
          label: isPickup ? 'Đón dọc tuyến' : 'Trả dọc tuyến',
        }
      : isPickup
      ? {
          accent: '#0D9488',
          cardBg: '#F0FDFA',
          cardBorder: '#99F6E4',
          tagBg: '#CCFBF1',
          tagText: '#115E59',
          label: 'Đón khách',
        }
      : {
          accent: '#EA580C',
          cardBg: '#FFF7ED',
          cardBorder: '#FED7AA',
          tagBg: '#FFEDD5',
          tagText: '#C2410C',
          label: 'Trả khách',
        };

    const parsedAddr = parseStopAddress(
      stop.address,
      stop.phase === 'ROUTE' ? 'EN_ROUTE' : 'DOOR_TO_DOOR',
    );
    const stopRoleLabel =
      stop.phase === 'ROUTE' && parsedAddr.isGasStation
        ? isPickup
          ? '⛽ Đón trạm xăng dọc tuyến'
          : '⛽ Trả trạm xăng dọc tuyến'
        : stopTheme.label;
    const cleanPassengerName = sanitizePersonName(
      stop.passengerName,
      `Hành khách #${stop.bookingId || stop.stopOrder}`,
    );

    return (
      <View key={stop.id} style={styles.stopItemRow}>
        {/* Cột trái: Số thứ tự & Đường nối */}
        <View style={styles.stopTimelineCol}>
          <View style={[styles.stopOrderBadge, { backgroundColor: stopTheme.accent }]}>
            <Text style={styles.stopOrderText}>{stop.stopOrder}</Text>
          </View>
          {!isLastInTimeline && (
            <View
              style={[
                styles.stopConnectorLine,
                { backgroundColor: stopTheme.cardBorder },
              ]}
            />
          )}
        </View>

        {/* Cột phải: Thẻ thông tin điểm dừng có sắc thái riêng theo chặng */}
        <View
          style={[
            styles.stopContentCard,
            {
              backgroundColor: stopTheme.cardBg,
              borderColor: stopTheme.cardBorder,
            },
          ]}
        >
          <View style={styles.stopHeaderLine}>
            <View style={[styles.stopRolePill, { backgroundColor: stopTheme.tagBg }]}>
              <Text style={[styles.stopRoleTag, { color: stopTheme.tagText }]}>
                {stopRoleLabel}
              </Text>
            </View>
            <View style={styles.stopEtaPill}>
              <Clock size={11} color={stopTheme.accent} weight="bold" />
              <Text style={styles.stopEtaText}>{timeStr}</Text>
            </View>
          </View>

          <Text style={styles.stopAddressText}>{parsedAddr.cleanAddress}</Text>

          {parsedAddr.walkNote && (
            <View style={styles.walkNotePill}>
              <MapPin size={12} color="#0369A1" weight="fill" />
              <Text style={styles.walkNoteText}>{parsedAddr.walkNote}</Text>
            </View>
          )}

          {(isPickup || isDropoff) && (
            <View style={styles.stopPassengerBox}>
              <View
                style={[
                  styles.stopPassengerAvatar,
                  { backgroundColor: stopTheme.tagBg },
                ]}
              >
                <Text
                  style={[
                    styles.stopPassengerInitial,
                    { color: stopTheme.tagText },
                  ]}
                >
                  {cleanPassengerName.charAt(0).toUpperCase()}
                </Text>
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.stopPassengerName} numberOfLines={1}>
                  {cleanPassengerName}
                </Text>
                <Text style={styles.stopPassengerMeta}>
                  {stop.passengerCount || 1} ghế · {isPickup ? 'Lên xe' : 'Xuống xe'}
                </Text>
              </View>

              <View style={styles.stopContactBtns}>
                <Pressable
                  onPress={() => handleCallPassenger(cleanPassengerName, stop.passengerPhone)}
                  style={({ pressed }) => [
                    styles.stopCallBtn,
                    pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
                  ]}
                  hitSlop={4}
                >
                  <Phone size={15} color="#059669" weight="fill" />
                </Pressable>
                <Pressable
                  onPress={() =>
                    handleChatPassenger(
                      cleanPassengerName,
                      stop.bookingId ? Number(stop.bookingId) : undefined,
                      stop.passengerPhone,
                    )
                  }
                  style={({ pressed }) => [
                    styles.stopChatBtn,
                    pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
                  ]}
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
    <View style={styles.screen}>
      {/* ── Header Gradient Cyan -> Emerald bo góc đồng bộ SmartRide ── */}
      <LinearGradient
        colors={['#009EFD', '#12C9B4', '#2AF598']}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.heroHeader, { paddingTop: insets.top + 10 }]}
      >
        <View style={styles.headerOrbLarge} pointerEvents="none" />
        <View style={styles.headerOrbSmall} pointerEvents="none" />

        <View style={styles.headerRow}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              router.back();
            }}
            style={({ pressed }) => [
              styles.backBtn,
              pressed && { opacity: 0.8, transform: [{ scale: 0.94 }] },
            ]}
          >
            <ArrowLeft size={20} color="#FFFFFF" weight="bold" />
          </Pressable>

          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Chuyến đi #{trip.id}
            </Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {trip.distance} · ~{trip.estimatedDuration} · {trip.routeStops.length} điểm dừng
            </Text>
          </View>

          <View style={[styles.headerStatusPill, { backgroundColor: statusBadge.bg }]}>
            {statusBadge.isLive ? (
              <Animated.View
                style={[
                  styles.headerStatusDot,
                  { backgroundColor: statusBadge.dot },
                  liveDotAnimStyle,
                ]}
              />
            ) : (
              <View
                style={[
                  styles.headerStatusDot,
                  { backgroundColor: statusBadge.dot },
                ]}
              />
            )}
            <Text style={[styles.headerStatusText, { color: statusBadge.text }]}>
              {statusBadge.label}
            </Text>
          </View>
        </View>
      </LinearGradient>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        style={styles.scrollViewOverlap}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={BRAND_COLOR}
            colors={[BRAND_COLOR]}
          />
        }
      >
        {/* ─── 1. Thẻ tổng quan chuyến đi nổi gối lên Header ─── */}
        <Animated.View entering={FadeInDown.duration(320)} style={styles.summaryCard}>
          {/* Khối thời gian 2 cột nhuộm màu dịu mắt */}
          <LinearGradient
            colors={['#ECFDF5', '#F0F9FF']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.timeGrid}
          >
            <View style={styles.timeBox}>
              <View style={styles.timeBoxHeader}>
                <FlagBanner size={13} color="#059669" weight="fill" />
                <Text style={[styles.timeBoxLabel, { color: '#047857' }]}>
                  Ngày giờ đến
                </Text>
              </View>
              <Text style={styles.timeBoxValuePrimary} numberOfLines={1}>
                {arrivalDisplay}
              </Text>
            </View>

            <View style={styles.timeBoxDivider} />

            <View style={styles.timeBox}>
              <View style={styles.timeBoxHeader}>
                <Clock size={13} color="#0284C7" weight="bold" />
                <Text style={[styles.timeBoxLabel, { color: '#0369A1' }]}>
                  Giờ bắt đầu
                </Text>
              </View>
              {hasConfirmedStart ? (
                <Text style={styles.timeBoxValue} numberOfLines={1}>
                  {startDisplay}
                </Text>
              ) : (
                <View style={styles.pendingStartBadge}>
                  <Text style={styles.pendingStartBadgeText}>{startDisplay}</Text>
                </View>
              )}
            </View>
          </LinearGradient>

          {/* Điểm xuất phát -> Điểm đến */}
          <View style={styles.originDestBox}>
            <View style={styles.odTimelineCol}>
              <View style={[styles.odDotOuter, { backgroundColor: '#D1FAE5' }]}>
                <View style={[styles.odDotInner, { backgroundColor: '#059669' }]} />
              </View>
              <View style={styles.odLine} />
              <View style={[styles.odDotOuter, { backgroundColor: '#FEE2E2' }]}>
                <View style={[styles.odDotInner, { backgroundColor: '#EF4444' }]} />
              </View>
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

          {/* 2 Thẻ KPI Gradient đa sắc (Xanh biển & Ngọc lục bảo) */}
          <View style={styles.metricsGrid}>
            {/* KPI 1: Ghế đã đặt — Ocean Blue Gradient */}
            <LinearGradient
              colors={['#0284C7', '#0EA5E9']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.kpiCard}
            >
              <View style={styles.kpiOrb} pointerEvents="none" />
              <View style={styles.kpiTopRow}>
                <View style={styles.kpiIconGlass}>
                  <Users size={14} color="#FFFFFF" weight="fill" />
                </View>
                <View style={styles.kpiPercentPill}>
                  <Text style={styles.kpiPercentText}>{fillPercent}%</Text>
                </View>
              </View>
              <Text style={styles.kpiLabel}>Ghế đã đặt</Text>
              <Text style={styles.kpiValue} numberOfLines={1}>
                {trip.bookedSeats}/{trip.totalSeats} ghế
              </Text>
              <View style={styles.kpiProgressBg}>
                <View style={[styles.kpiProgressFill, { width: `${fillPercent}%` }]} />
              </View>
            </LinearGradient>

            {/* KPI 2: Doanh thu dự kiến — Emerald Gradient */}
            <LinearGradient
              colors={['#059669', '#10B981']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.kpiCard}
            >
              <View style={styles.kpiOrb} pointerEvents="none" />
              <View style={styles.kpiTopRow}>
                <View style={styles.kpiIconGlass}>
                  <CurrencyCircleDollar size={15} color="#FFFFFF" weight="fill" />
                </View>
              </View>
              <Text style={styles.kpiLabel}>Doanh thu dự kiến</Text>
              <Text style={styles.kpiValue} numberOfLines={1}>
                {trip.estimatedEarnings.toLocaleString('vi-VN')}đ
              </Text>
              <Text style={styles.kpiSub} numberOfLines={1}>
                {trip.pricePerSeat.toLocaleString('vi-VN')}đ / ghế
              </Text>
            </LinearGradient>
          </View>

          {/* Phương tiện & Biển số xe */}
          <View style={styles.vehicleFooterRow}>
            <View style={styles.vehicleLeft}>
              <View style={styles.vehicleIconTile}>
                <Car size={15} color="#047857" weight="fill" />
              </View>
              <Text style={styles.vehicleModelText} numberOfLines={1}>
                {vehicleInfo.model}
              </Text>
            </View>

            {vehicleInfo.plate && (
              <View style={styles.licensePlateChip}>
                <Text style={styles.licensePlateText}>{vehicleInfo.plate}</Text>
              </View>
            )}
          </View>

          {/* Hành động quản lý chuyến trước khi khởi hành (UC-DRI-05 & UC-DRI-06) */}
          {trip.status === 'SCHEDULED' && (
            <View style={styles.manageActionsRow}>
              <Pressable
                onPress={handleOpenEditModal}
                style={({ pressed }) => [
                  styles.editTripActionBtn,
                  trip.isFrozen && styles.actionBtnMuted,
                  pressed && { opacity: 0.82 },
                ]}
              >
                <PencilSimple
                  size={15}
                  color={trip.isFrozen ? '#64748B' : '#0369A1'}
                  weight="bold"
                />
                <Text
                  style={[
                    styles.editTripActionText,
                    trip.isFrozen && styles.actionBtnTextMuted,
                  ]}
                >
                  Sửa chuyến
                </Text>
              </Pressable>

              <Pressable
                onPress={handleOpenCancelModal}
                style={({ pressed }) => [
                  styles.cancelTripActionBtn,
                  (trip.bookedSeats > 0 || trip.passengers.length > 0) &&
                    styles.actionBtnMuted,
                  pressed && { opacity: 0.82 },
                ]}
              >
                <XCircle
                  size={15}
                  color={
                    trip.bookedSeats > 0 || trip.passengers.length > 0
                      ? '#64748B'
                      : '#DC2626'
                  }
                  weight="bold"
                />
                <Text
                  style={[
                    styles.cancelTripActionText,
                    (trip.bookedSeats > 0 || trip.passengers.length > 0) &&
                      styles.actionBtnTextMuted,
                  ]}
                >
                  Hủy chuyến
                </Text>
              </Pressable>
            </View>
          )}
        </Animated.View>

        {/* ─── Dải trạng thái chốt lịch trình ─── */}
        {!isFinished && (
          <Animated.View
            entering={FadeInDown.duration(340).delay(60)}
            style={
              trip.isFrozen ? styles.statusStripFrozen : styles.statusStripPending
            }
          >
            <View
              style={
                trip.isFrozen
                  ? styles.statusStripIconFrozen
                  : styles.statusStripIconPending
              }
            >
              {trip.isFrozen ? (
                <ShieldCheck size={16} color="#FFFFFF" weight="fill" />
              ) : (
                <LockKey size={16} color="#FFFFFF" weight="fill" />
              )}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                style={
                  trip.isFrozen
                    ? styles.statusStripTitleFrozen
                    : styles.statusStripTitlePending
                }
              >
                {trip.isFrozen ? 'Đã chốt lịch trình' : 'Chưa chốt lịch trình'}
              </Text>
              <Text
                style={
                  trip.isFrozen
                    ? styles.statusStripTextFrozen
                    : styles.statusStripTextPending
                }
              >
                {trip.isFrozen
                  ? 'Giờ đón cụ thể đã được gửi đến hành khách.'
                  : 'Tự động chốt trước 24h hoặc bấm "Chốt chuyến" bên dưới.'}
              </Text>
            </View>
          </Animated.View>
        )}

        {/* ─── 2. Lộ trình đón & trả khách (Phân màu theo 3 chặng) ─── */}
        <Animated.View
          entering={FadeInDown.duration(360).delay(110)}
          style={styles.sectionCard}
        >
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWrap}>
              <LinearGradient
                colors={['#009EFD', '#00C896']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.sectionIconTile}
              >
                <NavigationArrow size={15} color="#FFFFFF" weight="fill" />
              </LinearGradient>
              <Text style={styles.sectionTitle}>Lộ trình đón & trả</Text>
            </View>
            <View style={styles.stopCountTag}>
              <Text style={styles.stopCountText}>{trip.routeStops.length} điểm dừng</Text>
            </View>
          </View>

          {/* Chặng 1: Khu vực đón khách (Ngọc lục bảo) */}
          {phase1Stops.length > 0 && (
            <View style={styles.phaseBlock}>
              <View style={[styles.phasePillHeader, { backgroundColor: '#ECFDF5' }]}>
                <View style={[styles.phaseDot, { backgroundColor: '#059669' }]} />
                <Text style={[styles.phaseLabel, { color: '#065F46' }]}>
                  Khu vực đón khách
                </Text>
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

          {/* Chặng 2: Dọc tuyến chính (Xanh biển) */}
          {phase2Stops.length > 0 ? (
            <View style={styles.phaseBlock}>
              <View style={[styles.phasePillHeader, { backgroundColor: '#E0F2FE' }]}>
                <View style={[styles.phaseDot, { backgroundColor: '#0284C7' }]} />
                <Text style={[styles.phaseLabel, { color: '#0369A1' }]}>
                  Dọc tuyến chính
                </Text>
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

          {/* Chặng 3: Khu vực trả khách (Cam san hô) */}
          {phase3Stops.length > 0 && (
            <View style={[styles.phaseBlock, { marginBottom: 0 }]}>
              <View style={[styles.phasePillHeader, { backgroundColor: '#FFF7ED' }]}>
                <View style={[styles.phaseDot, { backgroundColor: '#EA580C' }]} />
                <Text style={[styles.phaseLabel, { color: '#C2410C' }]}>
                  Khu vực trả khách
                </Text>
              </View>
              {phase3Stops.map((stop, idx) =>
                renderStopRow(stop, idx === phase3Stops.length - 1),
              )}
            </View>
          )}
        </Animated.View>

        {/* ─── 3. Hành khách trên chuyến ─── */}
        <Animated.View
          entering={FadeInDown.duration(380).delay(160)}
          style={styles.sectionCard}
        >
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWrap}>
              <LinearGradient
                colors={['#4F46E5', '#6366F1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.sectionIconTile}
              >
                <Users size={15} color="#FFFFFF" weight="fill" />
              </LinearGradient>
              <Text style={styles.sectionTitle}>
                Hành khách ({trip.passengers.length})
              </Text>
            </View>
            <View
              style={[
                styles.seatsRemainPill,
                trip.availableSeats === 0 && styles.seatsRemainPillFull,
              ]}
            >
              <Text
                style={[
                  styles.seatsRemainText,
                  trip.availableSeats === 0 && styles.seatsRemainTextFull,
                ]}
              >
                {trip.availableSeats === 0
                  ? 'Đã kín chỗ'
                  : `Còn trống ${trip.availableSeats} ghế`}
              </Text>
            </View>
          </View>

          {trip.passengers.length === 0 ? (
            <View style={styles.emptyPassengersBox}>
              <MapPin size={22} color="#64748B" weight="duotone" />
              <Text style={styles.emptyPassengersText}>
                Chưa có hành khách đặt chỗ. Các điểm đón/trả sẽ tự động cập nhật ngay khi có khách.
              </Text>
            </View>
          ) : (
            <View style={styles.passengersList}>
              {trip.passengers.map((p, index) => {
                const palette =
                  PASSENGER_AVATAR_PALETTES[index % PASSENGER_AVATAR_PALETTES.length];
                const cleanName = sanitizePersonName(p.name || p.fullname);
                const pickupParsed = parseStopAddress(p.pickupLocation, p.pickupMode);
                const dropoffParsed = p.dropoffLocation
                  ? parseStopAddress(p.dropoffLocation, p.dropoffMode)
                  : null;
                const isPendingHold = p.status === 'PENDING';
                const pickupTimeLabel =
                  p.pickupWindowStart && p.pickupWindowEnd
                    ? `${formatStopTime(p.pickupWindowStart)}–${formatStopTime(p.pickupWindowEnd)}`
                    : formatStopTime(p.promisedPickupTime || p.estimatedPickupTime);

                return (
                  <View key={p.id} style={styles.passengerCard}>
                    <View style={styles.passengerHeader}>
                      <View
                        style={[
                          styles.passengerAvatarCircle,
                          {
                            backgroundColor: palette.bg,
                            borderColor: palette.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.passengerAvatarLetter,
                            { color: palette.text },
                          ]}
                        >
                          {cleanName.charAt(0).toUpperCase()}
                        </Text>
                      </View>

                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.passengerNameLine}>
                          <Text style={styles.passengerFullName} numberOfLines={1}>
                            {cleanName}
                          </Text>
                          <View style={styles.seatCountTag}>
                            <Text style={styles.seatCountTagText}>{p.seats} ghế</Text>
                          </View>
                          {isPendingHold && (
                            <View style={styles.pendingHoldTag}>
                              <Text style={styles.pendingHoldTagText}>Chờ TT (10p)</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.passengerPhoneText}>{p.phone}</Text>
                      </View>

                      <View style={styles.stopContactBtns}>
                        <Pressable
                          onPress={() => handleCallPassenger(cleanName, p.phone)}
                          style={({ pressed }) => [
                            styles.stopCallBtn,
                            pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
                          ]}
                          hitSlop={4}
                        >
                          <Phone size={15} color="#059669" weight="fill" />
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            handleChatPassenger(cleanName, Number(p.id), p.phone)
                          }
                          style={({ pressed }) => [
                            styles.stopChatBtn,
                            pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
                          ]}
                          hitSlop={4}
                        >
                          <ChatCircle size={15} color="#0284C7" weight="fill" />
                        </Pressable>
                      </View>
                    </View>

                    <View style={styles.passengerRouteMini}>
                      <View style={styles.passengerStopRow}>
                        <View
                          style={[
                            styles.miniDot,
                            { backgroundColor: pickupParsed.isEnRoute ? '#0284C7' : '#059669' },
                          ]}
                        />
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text style={styles.passengerRouteItem} numberOfLines={2}>
                            <Text style={styles.passengerRouteTime}>
                              {pickupParsed.isEnRoute
                                ? pickupParsed.isGasStation
                                  ? `⛽ Đón dọc tuyến (${pickupTimeLabel}): `
                                  : `Đón dọc tuyến (${pickupTimeLabel}): `
                                : `Đón (${pickupTimeLabel}): `}
                            </Text>
                            {pickupParsed.cleanAddress}
                          </Text>
                          {pickupParsed.walkNote && (
                            <Text style={styles.passengerWalkNote}>
                              {pickupParsed.walkNote}
                            </Text>
                          )}
                        </View>
                      </View>

                      {dropoffParsed && (
                        <View style={styles.passengerStopRow}>
                          <View
                            style={[
                              styles.miniDot,
                              { backgroundColor: dropoffParsed.isEnRoute ? '#0284C7' : '#EF4444' },
                            ]}
                          />
                          <View style={{ flex: 1, gap: 3 }}>
                            <Text style={styles.passengerRouteItem} numberOfLines={2}>
                              <Text style={styles.passengerRouteTime}>
                                {dropoffParsed.isEnRoute
                                  ? dropoffParsed.isGasStation
                                    ? `⛽ Trả dọc tuyến (${formatStopTime(p.estimatedDropoffTime)}): `
                                    : `Trả dọc tuyến (${formatStopTime(p.estimatedDropoffTime)}): `
                                  : `Trả (${formatStopTime(p.estimatedDropoffTime)}): `}
                              </Text>
                              {dropoffParsed.cleanAddress}
                            </Text>
                            {dropoffParsed.walkNote && (
                              <Text style={styles.passengerWalkNote}>
                                {dropoffParsed.walkNote}
                              </Text>
                            )}
                          </View>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </Animated.View>

        <View style={{ height: isFinished ? 40 : 108 + insets.bottom }} />
      </ScrollView>

      {/* ── Bottom Sticky Action Bar ── */}
      {!isFinished && (
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={styles.bottomBarRow}>
            {!trip.isFrozen && trip.status === 'SCHEDULED' && (
              <Pressable
                onPress={handleFreezeTrip}
                disabled={isFreezing}
                style={({ pressed }) => [
                  styles.freezeBottomBtn,
                  isFreezing && { opacity: 0.65 },
                  pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
                ]}
              >
                <LockKey size={16} color="#92400E" weight="fill" />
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
                    const serverMsg =
                      err?.response?.data?.message ||
                      'Chưa đủ điều kiện bắt đầu chuyến (kiểm tra giờ khởi hành hoặc khoảng cách ≤ 5 km tới bến xuất phát).';
                    Alert.alert('Chưa thể bắt đầu chuyến', String(serverMsg));
                    setIsStartingTrip(false);
                    return;
                  } finally {
                    setIsStartingTrip(false);
                  }
                }

                router.push({
                  pathname: '/(driver)/active-trip' as any,
                  params: {
                    tripId: trip.id,
                    alreadyStarted: '1',
                  },
                });
              }}
              style={({ pressed }) => [
                styles.startTripBtn,
                !trip.isFrozen && trip.status === 'SCHEDULED'
                  ? { flex: 1.45 }
                  : { flex: 1 },
                pressed && { opacity: 0.92, transform: [{ scale: 0.985 }] },
              ]}
            >
              <LinearGradient
                colors={['#009EFD', '#00C896']}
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

            {(__DEV__ || process.env.EXPO_PUBLIC_ENABLE_SIMULATOR === 'true') && (
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push({
                    pathname: '/(driver)/active-trip-simulator' as any,
                    params: { tripId: trip.id },
                  });
                }}
                style={({ pressed }) => [
                  styles.simLaunchBtn,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Flask size={17} color="#92400E" weight="fill" />
                <Text style={styles.simLaunchBtnText}>Test</Text>
              </Pressable>
            )}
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

      {/* Modal Chỉnh sửa chuyến đi (UC-DRI-05: Khóa sửa giá khi đã có khách) */}
      <Modal
        visible={isEditModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsEditModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chỉnh sửa chuyến #{trip.id}</Text>
              <Pressable
                onPress={() => setIsEditModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={18} color="#475569" weight="bold" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalBody}
            >
              {(trip.bookedSeats > 0 || trip.passengers.length > 0) && (
                <View style={styles.lockNoticeBanner}>
                  <LockSimple size={16} color="#92400E" weight="fill" />
                  <Text style={styles.lockNoticeText}>
                    Chuyến đã có hành khách đặt chỗ: giá vé bị khóa; chỉ được giữ nguyên/tăng ghế trống và dời giờ trong phạm vi ±15 phút.
                  </Text>
                </View>
              )}

              {/* Giá vé / ghế */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Giá vé mỗi ghế (VNĐ)</Text>
                <TextInput
                  value={editPrice}
                  onChangeText={setEditPrice}
                  keyboardType="numeric"
                  editable={trip.bookedSeats === 0 && trip.passengers.length === 0}
                  placeholder="Ví dụ: 180000"
                  placeholderTextColor="#94A3B8"
                  style={[
                    styles.fieldInput,
                    (trip.bookedSeats > 0 || trip.passengers.length > 0) &&
                      styles.fieldInputLocked,
                  ]}
                />
              </View>

              {/* Số ghế trống */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>
                  Số ghế còn trống{' '}
                  {trip.bookedSeats > 0 ? `(tối thiểu ${trip.availableSeats})` : '(1–15)'}
                </Text>
                <TextInput
                  value={editSeats}
                  onChangeText={setEditSeats}
                  keyboardType="numeric"
                  placeholder="Số ghế trống"
                  placeholderTextColor="#94A3B8"
                  style={styles.fieldInput}
                />
              </View>

              {/* Điều chỉnh giờ khởi hành */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>
                  Điều chỉnh giờ khởi hành (
                  {editDepartureOffsetMin === 0
                    ? 'Giữ nguyên'
                    : editDepartureOffsetMin > 0
                    ? `+${editDepartureOffsetMin} phút`
                    : `${editDepartureOffsetMin} phút`}
                  )
                </Text>
                <View style={styles.chipWrap}>
                  {(trip.bookedSeats > 0 || trip.passengers.length > 0
                    ? DEPARTURE_OFFSET_BOOKED
                    : DEPARTURE_OFFSET_EMPTY
                  ).map((offset) => {
                    const active = editDepartureOffsetMin === offset;
                    const label =
                      offset === 0 ? 'Giữ nguyên' : offset > 0 ? `+${offset}p` : `${offset}p`;
                    return (
                      <Pressable
                        key={offset}
                        onPress={() => setEditDepartureOffsetMin(offset)}
                        style={[
                          styles.offsetChip,
                          active && styles.offsetChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.offsetChipText,
                            active && styles.offsetChipTextActive,
                          ]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Ghi chú tài xế */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Ghi chú cho hành khách</Text>
                <TextInput
                  value={editNote}
                  onChangeText={setEditNote}
                  multiline
                  numberOfLines={3}
                  placeholder="Nhập ghi chú thêm về hành lý, điểm đón..."
                  placeholderTextColor="#94A3B8"
                  style={[styles.fieldInput, styles.fieldTextarea]}
                />
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable
                onPress={() => setIsEditModalVisible(false)}
                style={styles.modalSecondaryBtn}
              >
                <Text style={styles.modalSecondaryBtnText}>Đóng</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveEditTrip}
                disabled={isSavingEdit}
                style={[styles.modalPrimaryBtn, isSavingEdit && { opacity: 0.6 }]}
              >
                <Text style={styles.modalPrimaryBtnText}>
                  {isSavingEdit ? 'Đang lưu...' : 'Lưu cập nhật'}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Hủy chuyến đi (UC-DRI-06: Chỉ hủy khi chưa có khách + bắt buộc lý do) */}
      <Modal
        visible={isCancelModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsCancelModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Hủy chuyến #{trip.id}</Text>
              <Pressable
                onPress={() => setIsCancelModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={18} color="#475569" weight="bold" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalBody}
            >
              <View style={styles.cancelWarningBanner}>
                <WarningCircle size={16} color="#B91C1C" weight="fill" />
                <Text style={styles.cancelWarningText}>
                  Chuyến xe hiện chưa có hành khách đặt chỗ. Sau khi hủy, chuyến sẽ bị ẩn khỏi danh sách tìm kiếm và không thể khôi phục.
                </Text>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Chọn nhanh lý do hủy *</Text>
                <View style={styles.chipWrap}>
                  {CANCEL_REASON_PRESETS.map((preset) => {
                    const selected = cancelReason.trim() === preset;
                    return (
                      <Pressable
                        key={preset}
                        onPress={() => setCancelReason(preset)}
                        style={[
                          styles.reasonChip,
                          selected && styles.reasonChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.reasonChipText,
                            selected && styles.reasonChipTextActive,
                          ]}
                        >
                          {preset}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Lý do hủy chuyến (bắt buộc) *</Text>
                <TextInput
                  value={cancelReason}
                  onChangeText={setCancelReason}
                  multiline
                  numberOfLines={3}
                  placeholder="Nhập lý do cụ thể..."
                  placeholderTextColor="#94A3B8"
                  style={[styles.fieldInput, styles.fieldTextarea]}
                />
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable
                onPress={() => setIsCancelModalVisible(false)}
                style={styles.modalSecondaryBtn}
              >
                <Text style={styles.modalSecondaryBtnText}>Quay lại</Text>
              </Pressable>
              <Pressable
                onPress={handleConfirmCancelTrip}
                disabled={isCancellingTrip || !cancelReason.trim()}
                style={[
                  styles.modalDangerBtn,
                  (isCancellingTrip || !cancelReason.trim()) && { opacity: 0.55 },
                ]}
              >
                <Text style={styles.modalPrimaryBtnText}>
                  {isCancellingTrip ? 'Đang hủy...' : 'Xác nhận hủy chuyến'}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: SCREEN_BG,
  },
  centerScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    backgroundColor: SCREEN_BG,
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

  // ── Header Gradient bo góc đồng bộ SmartRide ──
  heroHeader: {
    paddingHorizontal: Spacing.base,
    paddingBottom: 42,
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
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    top: -66,
    right: -46,
  },
  headerOrbSmall: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    bottom: -36,
    left: -24,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerTitleWrap: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  headerStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radius.full,
    flexShrink: 0,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  headerStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  headerStatusText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
  },

  scrollViewOverlap: {
    flex: 1,
    marginTop: -26,
  },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    gap: 14,
  },

  // ── 1. Thẻ tổng quan chuyến đi ──
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E5EEF0',
    gap: 14,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 5,
  },
  timeGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#C7ECE4',
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  timeBox: {
    flex: 1,
    gap: 4,
  },
  timeBoxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeBoxLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
  },
  timeBoxValuePrimary: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#065F46',
  },
  timeBoxValue: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  pendingStartBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pendingStartBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#B45309',
  },
  timeBoxDivider: {
    width: 1,
    height: 32,
    backgroundColor: '#CBE7E3',
    marginHorizontal: 12,
  },

  // Điểm đi -> Điểm đến
  originDestBox: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    paddingHorizontal: 2,
  },
  odTimelineCol: {
    width: 16,
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 4,
  },
  odDotOuter: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  odDotInner: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  odLine: {
    width: 2,
    flex: 1,
    minHeight: 22,
    backgroundColor: '#CBD5E1',
    marginVertical: 4,
    borderRadius: 1,
  },
  odAddrCol: {
    flex: 1,
    gap: 12,
  },
  odItem: {
    gap: 2,
  },
  odLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  odValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: '#0F172A',
    lineHeight: 19,
  },

  // 2 Thẻ KPI Gradient đa sắc
  metricsGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  kpiCard: {
    flex: 1,
    borderRadius: 16,
    padding: 13,
    gap: 5,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  kpiOrb: {
    position: 'absolute',
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    right: -22,
    top: -22,
  },
  kpiTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  kpiIconGlass: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiPercentPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Radius.full,
  },
  kpiPercentText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  kpiLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  kpiValue: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  kpiSub: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.88)',
  },
  kpiProgressBg: {
    height: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 3,
  },
  kpiProgressFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 3,
  },

  // Phương tiện + Biển số xe
  vehicleFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  vehicleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  vehicleIconTile: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehicleModelText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: '#1E293B',
    flex: 1,
  },
  licensePlateChip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#334155',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
  },
  licensePlateText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#0F172A',
    letterSpacing: 0.6,
  },

  // ── Dải trạng thái chốt lịch trình ──
  statusStripFrozen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  statusStripPending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  statusStripIconFrozen: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  statusStripIconPending: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  statusStripTitleFrozen: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#065F46',
  },
  statusStripTitlePending: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#92400E',
  },
  statusStripTextFrozen: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#047857',
    lineHeight: 17,
  },
  statusStripTextPending: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#B45309',
    lineHeight: 17,
  },

  // ── Thẻ Section chung ──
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
  sectionTitleWrap: {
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
  stopCountTag: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  stopCountText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#0369A1',
  },

  // ── Lộ trình đón & trả theo 3 chặng màu ──
  phaseBlock: {
    marginBottom: 4,
  },
  phasePillHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: Radius.full,
    marginBottom: 10,
  },
  phaseDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  phaseLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  mainRoutePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radius.full,
    marginBottom: 8,
  },
  mainRoutePillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#0369A1',
  },
  stopItemRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    marginBottom: 10,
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
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 3,
    elevation: 2,
  },
  stopOrderText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#FFFFFF',
  },
  stopConnectorLine: {
    width: 2,
    flex: 1,
    minHeight: 16,
    marginTop: 4,
    borderRadius: 1,
  },
  stopContentCard: {
    flex: 1,
    borderRadius: 15,
    borderWidth: 1,
    padding: 12,
    gap: 7,
  },
  stopHeaderLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stopRolePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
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
    paddingVertical: 3.5,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stopEtaText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#1E293B',
  },
  stopAddressText: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: '#0F172A',
    lineHeight: 18.5,
  },
  walkNotePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  walkNoteText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#0369A1',
  },
  pendingHoldTag: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  pendingHoldTagText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#B45309',
  },
  stopPassengerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 2,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stopPassengerAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stopPassengerInitial: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
  },
  stopPassengerName: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#0F172A',
  },
  stopPassengerMeta: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  stopContactBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stopCallBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopChatBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── 3. Danh sách Hành khách ──
  seatsRemainPill: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  seatsRemainPillFull: {
    backgroundColor: '#DCFCE7',
  },
  seatsRemainText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#4338CA',
  },
  seatsRemainTextFull: {
    color: '#15803D',
  },
  emptyPassengersBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    gap: 8,
  },
  emptyPassengersText: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  passengersList: {
    gap: 10,
  },
  passengerCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  passengerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  passengerAvatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  passengerAvatarLetter: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
  },
  passengerNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  passengerFullName: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#0F172A',
    flexShrink: 1,
  },
  seatCountTag: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Radius.full,
    flexShrink: 0,
  },
  seatCountTagText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#065F46',
  },
  passengerPhoneText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#64748B',
  },
  passengerRouteMini: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    gap: 7,
  },
  passengerStopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  miniDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginTop: 5,
    flexShrink: 0,
  },
  passengerRouteTime: {
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  passengerRouteItem: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#334155',
    lineHeight: 17,
  },
  passengerWalkNote: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#0284C7',
  },

  // ── Bottom Sticky Action Bar ──
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: Spacing.base,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5EEF0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 10,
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
    borderRadius: 15,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
  },
  freezeBottomBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#92400E',
  },
  startTripBtn: {
    borderRadius: 15,
    overflow: 'hidden',
    shadowColor: '#009EFD',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 4,
  },
  startTripGradient: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  startTripBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  simLaunchBtn: {
    height: 48,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  simLaunchBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#92400E',
  },

  // ── Nút Sửa / Hủy chuyến (UC-DRI-05 & UC-DRI-06) ──
  manageActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#EEF2F6',
  },
  editTripActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  editTripActionText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#0369A1',
  },
  cancelTripActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  cancelTripActionText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#DC2626',
  },
  actionBtnMuted: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
  },
  actionBtnTextMuted: {
    color: '#64748B',
  },

  // ── Edit / Cancel Modal Styles ──
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '86%',
    paddingBottom: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF2F6',
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: '#0F172A',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    padding: 18,
    gap: 14,
  },
  lockNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 12,
  },
  lockNoticeText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#92400E',
    lineHeight: 18,
  },
  cancelWarningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
  },
  cancelWarningText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#991B1B',
    lineHeight: 18,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: '#334155',
  },
  fieldInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: FontFamily.medium,
    fontSize: 14,
    color: '#0F172A',
  },
  fieldInputLocked: {
    backgroundColor: '#F1F5F9',
    color: '#64748B',
    borderColor: '#E2E8F0',
  },
  fieldTextarea: {
    minHeight: 78,
    textAlignVertical: 'top',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  offsetChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  offsetChipActive: {
    backgroundColor: '#E0F2FE',
    borderColor: '#0284C7',
  },
  offsetChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: '#475569',
  },
  offsetChipTextActive: {
    color: '#0369A1',
  },
  reasonChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  reasonChipActive: {
    backgroundColor: '#FEE2E2',
    borderColor: '#DC2626',
  },
  reasonChipText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#334155',
  },
  reasonChipTextActive: {
    color: '#B91C1C',
    fontFamily: FontFamily.bold,
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#EEF2F6',
  },
  modalSecondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSecondaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#475569',
  },
  modalPrimaryBtn: {
    flex: 1.4,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#0284C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDangerBtn: {
    flex: 1.4,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
});
