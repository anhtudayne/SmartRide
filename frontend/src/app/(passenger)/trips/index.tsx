/**
 * SmartRide — Passenger Trips Screen (Task 4.6 & 4.8: Chuyến của tôi & Đồng bộ ETA ngầm)
 *
 * Hiển thị danh sách đặt chỗ thực tế của Hành khách từ PostgreSQL (GET /api/bookings/me):
 * - Tab "Sắp tới": Danh sách các booking đang hoạt động (CONFIRMED), hiển thị khoảng giờ đón dự kiến
 *   [ETA - 10p, ETA + 15p] kèm badge màu vàng "Dự kiến - Chốt giờ chính xác 2h trước chuyến"
 *   (hoặc badge cam kết nếu chuyến đã Freeze), thông tin tài xế, biển số xe, số ghế, tổng tiền.
 * - Dialog/Modal xác nhận Huỷ vé kèm tính toán số tiền được hoàn theo chính sách (>2h: 100%, <=2h: 50%).
 * - Tab "Lịch sử": Danh sách các chuyến đã hoàn thành (COMPLETED) hoặc đã huỷ (CANCELLED).
 * - Đồng bộ ETA Realtime ngầm (Task 4.8): Tự động polling ngầm + làm mới khi mở app/tab mà không spam push notification.
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Modal,
  AppState,
  Linking,
  TextInput,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Clock,
  Car,
  ShieldCheck,
  Users,
  Phone,
  XCircle,
  CheckCircle,
  Compass,
  MagnifyingGlass,
  WarningCircle,
  ArrowsClockwise,
  Info,
  Star,
  X,
  ChatCircleDots,
  Check,
} from 'phosphor-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { formatCurrency } from '@/utils/formatters';
import { tripService } from '@/services/tripService';
import { bookingService } from '@/services/bookingService';
import BookingTimelineView from '@/components/trip/BookingTimelineView';
import { onRealtimeNotificationReceived } from '@/hooks/useNotificationSync';
import { QuickChatModal } from '@/components/chat/QuickChatModal';
import { useAuthStore } from '@/stores/useAuthStore';

const POPULAR_BANKS = [
  'Vietcombank',
  'MB Bank',
  'Techcombank',
  'BIDV',
  'VietinBank',
  'ACB',
  'TPBank',
  'VPBank',
  'Agribank',
];

type PassengerBookingTab = 'UPCOMING' | 'HISTORY';

const RATING_TAGS = [
  'Lái xe an toàn',
  'Đúng giờ',
  'Xe sạch sẽ, thơm',
  'Thân thiện, nhiệt tình',
  'Tài xế chu đáo',
  'Lái xe êm ái',
];

const STAR_LABELS: Record<number, string> = {
  1: 'Rất không hài lòng',
  2: 'Chưa hài lòng',
  3: 'Bình thường',
  4: 'Hài lòng, dịch vụ tốt',
  5: 'Tuyệt vời, lái xe an toàn!',
};

const CANCEL_REASONS = [
  'Thay đổi lịch trình cá nhân',
  'Đặt nhầm ngày hoặc giờ khởi hành',
  'Muốn đổi điểm đón / điểm trả khác',
  'Tìm được phương tiện di chuyển khác',
];

function parseVNParts(isoStr?: string | null): {
  hh: string;
  mm: string;
  dd: string;
  MM: string;
  yyyy: string;
} | null {
  if (!isoStr) return null;
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return null;

  try {
    const formatter = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour12: false,
    });
    const parts = formatter.formatToParts(d);
    const hh = parts.find((p) => p.type === 'hour')?.value ?? String(d.getHours()).padStart(2, '0');
    const mm = parts.find((p) => p.type === 'minute')?.value ?? String(d.getMinutes()).padStart(2, '0');
    const dd = parts.find((p) => p.type === 'day')?.value ?? String(d.getDate()).padStart(2, '0');
    const MM = parts.find((p) => p.type === 'month')?.value ?? String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = parts.find((p) => p.type === 'year')?.value ?? String(d.getFullYear());
    return { hh, mm, dd, MM, yyyy };
  } catch {
    const vnTime = new Date(d.getTime() + 7 * 3600 * 1000);
    const hh = String(vnTime.getUTCHours()).padStart(2, '0');
    const mm = String(vnTime.getUTCMinutes()).padStart(2, '0');
    const dd = String(vnTime.getUTCDate()).padStart(2, '0');
    const MM = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = String(vnTime.getUTCFullYear());
    return { hh, mm, dd, MM, yyyy };
  }
}

function formatHHMM(isoStr?: string | null): string {
  const parts = parseVNParts(isoStr);
  return parts ? `${parts.hh}:${parts.mm}` : '--:--';
}

function formatVNDate(isoStr?: string | null): string {
  const parts = parseVNParts(isoStr);
  return parts ? `${parts.dd}/${parts.MM}/${parts.yyyy}` : '--/--/----';
}

function computeExpectedRefund(
  totalPrice: number,
  departureIso?: string,
  tripStatus?: string,
  isFrozen?: boolean,
) {
  if (tripStatus === 'IN_PROGRESS' || tripStatus === 'COMPLETED') {
    return {
      percent: 0,
      amount: 0,
      ruleLabel: 'Chuyến xe đã bắt đầu di chuyển (Không hoàn tiền - 0%)',
      isEligible: false,
      hoursLeft: 0,
    };
  }
  if (!departureIso) {
    return {
      percent: 100,
      amount: totalPrice,
      ruleLabel: 'Huỷ trước giờ khởi hành ≥ 24 tiếng (Hoàn tiền 100%)',
      isEligible: true,
      hoursLeft: 99,
    };
  }
  const hoursLeft = (new Date(departureIso).getTime() - Date.now()) / (1000 * 60 * 60);
  const roundedHours = Math.max(0, Math.round(hoursLeft * 10) / 10);
  if (hoursLeft < 24) {
    return {
      percent: 0,
      amount: 0,
      ruleLabel: 'Huỷ trong vòng < 24 tiếng trước khởi hành (Không hoàn tiền - 0%)',
      isEligible: false,
      hoursLeft: roundedHours,
    };
  }
  return {
    percent: 100,
    amount: totalPrice,
    ruleLabel: 'Huỷ trước giờ khởi hành ≥ 24 tiếng (Hoàn tiền 100%)',
    isEligible: true,
    hoursLeft: roundedHours,
  };
}

export default function PassengerTripsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<PassengerBookingTab>('UPCOMING');
  const [bookings, setBookings] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(new Date());

  // State cho Modal xác nhận Huỷ vé kèm chính sách hoàn tiền
  const { user } = useAuthStore();
  const [cancelTarget, setCancelTarget] = useState<any | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>(CANCEL_REASONS[0]);
  const [isCancelling, setIsCancelling] = useState<boolean>(false);
  const [refundBankName, setRefundBankName] = useState<string>('Vietcombank');
  const [refundBankAccount, setRefundBankAccount] = useState<string>('');
  const [refundAccountHolder, setRefundAccountHolder] = useState<string>('');
  const [saveBankForNextTime, setSaveBankForNextTime] = useState<boolean>(true);
  const [hasLoadedSavedBank, setHasLoadedSavedBank] = useState<boolean>(false);

  const pollingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadBookings = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const list = await tripService.getMyBookings();
      setBookings(list);
      setLastSyncedAt(new Date());
    } catch (err) {
      console.error('[PassengerTrips] Error loading bookings:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Task 4.8: Đồng bộ ETA Realtime ngầm khi vào tab Chuyến Đi + In-app Polling mỗi 15 giây (Không spam push notification)
  useFocusEffect(
    useCallback(() => {
      loadBookings(false);

      pollingTimerRef.current = setInterval(() => {
        loadBookings(true);
      }, 15000);

      return () => {
        if (pollingTimerRef.current) {
          clearInterval(pollingTimerRef.current);
          pollingTimerRef.current = null;
        }
      };
    }, [loadBookings]),
  );

  // Tự động đồng bộ ngầm khi người dùng mở lại ứng dụng từ nền (AppState -> active)
  // hoặc khi nhận được In-App Notification mới (TRIP_STARTED, DRIVER_ARRIVING, SYSTEM, REVIEW_REMINDER)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        loadBookings(true);
      }
    });
    const unsubNotif = onRealtimeNotificationReceived(() => {
      loadBookings(true);
    });
    return () => {
      sub.remove();
      unsubNotif();
    };
  }, [loadBookings]);

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    loadBookings(true);
  }, [loadBookings]);

  const openCancelDialog = async (booking: any) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setSelectedReason(CANCEL_REASONS[0]);
    setSaveBankForNextTime(true);

    const storageKey = `smartride_saved_refund_bank_${user?.id || 'default'}`;
    let loadedBank: { bankName?: string; bankAccount?: string; accountHolder?: string } | null = null;
    try {
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) loadedBank = JSON.parse(raw);
    } catch (e) {
      console.warn('[PassengerTrips] Error loading saved bank:', e);
    }

    if (loadedBank && loadedBank.bankAccount) {
      setRefundBankName(loadedBank.bankName || 'Vietcombank');
      setRefundBankAccount(loadedBank.bankAccount);
      setRefundAccountHolder((loadedBank.accountHolder || user?.fullname || '').toUpperCase());
      setHasLoadedSavedBank(true);
    } else {
      setRefundBankName('Vietcombank');
      setRefundBankAccount('');
      setRefundAccountHolder((user?.fullname || '').toUpperCase());
      setHasLoadedSavedBank(false);
    }

    setCancelTarget(booking);
  };

  const confirmCancelBooking = async () => {
    if (!cancelTarget) return;

    const currentRefundPreview = computeExpectedRefund(
      Number(cancelTarget.totalPrice || 0),
      cancelTarget.trip?.departureTime,
      cancelTarget.trip?.status,
      Boolean(cancelTarget.trip?.isFrozen || cancelTarget.promisedPickupTime),
    );

    if (currentRefundPreview.percent > 0) {
      if (!refundBankAccount.trim()) {
        Toast.show({
          type: 'error',
          text1: 'Vui lòng nhập số tài khoản ngân hàng',
          text2: 'Cần số tài khoản để nhận tiền hoàn từ SmartRide',
        });
        return;
      }
      if (!refundAccountHolder.trim()) {
        Toast.show({
          type: 'error',
          text1: 'Vui lòng nhập tên chủ tài khoản',
          text2: 'Cần tên chủ tài khoản để thực hiện lệnh hoàn tiền',
        });
        return;
      }
    }

    setIsCancelling(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    try {
      const res = await tripService.cancelBooking(cancelTarget.id, selectedReason, {
        bankName: refundBankName.trim() || 'Vietcombank',
        bankAccount: refundBankAccount.trim(),
        accountHolder: refundAccountHolder.trim().toUpperCase(),
      });
      const refundPct = res?.refundPercent ?? 0;
      const refundAmt = Number(res?.refundAmount ?? 0);

      // Lưu lại thông tin STK cho lần sau nếu hành khách tích chọn
      const storageKey = `smartride_saved_refund_bank_${user?.id || 'default'}`;
      if (saveBankForNextTime && refundBankAccount.trim()) {
        await AsyncStorage.setItem(
          storageKey,
          JSON.stringify({
            bankName: refundBankName.trim() || 'Vietcombank',
            bankAccount: refundBankAccount.trim(),
            accountHolder: refundAccountHolder.trim().toUpperCase(),
          })
        ).catch(() => {});
      } else if (!saveBankForNextTime) {
        await AsyncStorage.removeItem(storageKey).catch(() => {});
      }

      setCancelTarget(null);
      setIsCancelling(false);

      Toast.show({
        type: 'success',
        text1: `Đã huỷ vé #SR-${String(cancelTarget.id).padStart(4, '0')}`,
        text2:
          refundPct > 0
            ? `Đã gửi yêu cầu hoàn tiền ${refundPct}% (${refundAmt.toLocaleString('vi-VN')} đ) đến Admin xử lý`
            : 'Huỷ vé thành công (không hoàn tiền do huỷ trong vòng 24h)',
      });
      loadBookings(true);
    } catch (err: any) {
      setIsCancelling(false);
      const backendMsg =
        err?.response?.data?.message || err?.message || 'Vui lòng thử lại sau';
      Toast.show({
        type: 'error',
        text1: 'Không thể huỷ đặt chỗ',
        text2: typeof backendMsg === 'string' ? backendMsg : 'Vui lòng thử lại sau',
      });
    }
  };

  // State cho Quick Chat Modal
  const [chatTarget, setChatTarget] = useState<any | null>(null);
  const [isChatVisible, setIsChatVisible] = useState<boolean>(false);

  const openChatModal = (b: any) => {
    Haptics.selectionAsync();
    setChatTarget(b);
    setIsChatVisible(true);
  };

  // State & Handlers cho Đánh giá tài xế đơn giản
  const [ratingTarget, setRatingTarget] = useState<any | null>(null);
  const [selectedRating, setSelectedRating] = useState<number>(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [ratingComment, setRatingComment] = useState<string>('');
  const [isSubmittingRating, setIsSubmittingRating] = useState<boolean>(false);

  const openRatingDialog = (b: any) => {
    Haptics.selectionAsync();
    setRatingTarget(b);

    if (b.review) {
      setSelectedRating(Number(b.review.rating) || 5);
      const rawComment = b.review.comment || '';
      const matchedTags: string[] = [];
      let remainingText = rawComment;

      RATING_TAGS.forEach((tag) => {
        if (remainingText.includes(tag)) {
          matchedTags.push(tag);
          remainingText = remainingText.replace(tag, '');
        }
      });

      remainingText = remainingText
        .replace(/^[,\.\s]+/, '')
        .replace(/[,\.\s]+$/, '')
        .trim();

      setSelectedTags(matchedTags);
      setRatingComment(remainingText);
    } else {
      setSelectedRating(5);
      setSelectedTags([]);
      setRatingComment('');
    }
  };

  const toggleRatingTag = (tag: string) => {
    Haptics.selectionAsync();
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const submitRating = async () => {
    if (!ratingTarget) return;
    setIsSubmittingRating(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const isEditing = Boolean(ratingTarget.review);

    try {
      const tagText = selectedTags.length > 0 ? selectedTags.join(', ') : '';
      const finalComment = [tagText, ratingComment.trim()].filter(Boolean).join('. ');

      const res = await bookingService.createRating(
        ratingTarget.id,
        selectedRating,
        finalComment || undefined
      );

      // Cập nhật lại review trong danh sách bookings để hiển thị badge Đã đánh giá ngay tức thì
      setBookings((prev) =>
        prev.map((item) =>
          item.id === ratingTarget.id
            ? { ...item, review: res || { rating: selectedRating, comment: finalComment } }
            : item
        )
      );

      Toast.show({
        type: 'success',
        text1: isEditing ? 'Cập nhật đánh giá thành công' : 'Đánh giá chuyến đi thành công',
        text2: `Cảm ơn bạn đã đánh giá ${selectedRating} sao cho tài xế!`,
      });

      setRatingTarget(null);
    } catch (err: any) {
      const backendMsg =
        err?.response?.data?.message || err?.message || 'Không thể lưu đánh giá';
      Toast.show({
        type: 'error',
        text1: isEditing ? 'Cập nhật thất bại' : 'Gửi đánh giá thất bại',
        text2: typeof backendMsg === 'string' ? backendMsg : 'Vui lòng thử lại sau',
      });
    } finally {
      setIsSubmittingRating(false);
    }
  };

  const upcomingBookings = bookings.filter((b) => {
    const isHistory =
      b.status === 'COMPLETED' ||
      b.status === 'CANCELLED' ||
      b.status === 'NO_SHOW' ||
      b.status === 'DROPPED_OFF' ||
      b.trip?.status === 'COMPLETED' ||
      b.trip?.status === 'CANCELLED';
    return !isHistory;
  });

  const historyBookings = bookings.filter((b) => {
    const isHistory =
      b.status === 'COMPLETED' ||
      b.status === 'CANCELLED' ||
      b.status === 'NO_SHOW' ||
      b.status === 'DROPPED_OFF' ||
      b.trip?.status === 'COMPLETED' ||
      b.trip?.status === 'CANCELLED';
    return isHistory;
  });

  const filteredBookings = activeTab === 'HISTORY' ? historyBookings : upcomingBookings;

  const refundPreview = cancelTarget
    ? computeExpectedRefund(
        Number(cancelTarget.totalPrice || 0),
        cancelTarget.trip?.departureTime,
        cancelTarget.trip?.status,
        Boolean(cancelTarget.trip?.isFrozen || cancelTarget.promisedPickupTime),
      )
    : null;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <LinearGradient
        colors={['rgba(0, 179, 125, 0.15)', 'rgba(0, 179, 125, 0.03)', 'transparent']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.ambientAura}
        pointerEvents="none"
      />

      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Chuyến của tôi</Text>
          <View style={styles.syncStatusRow}>
            <ArrowsClockwise size={12} color={BRAND_COLOR} weight="bold" />
            <Text style={styles.headerSub}>
              Đồng bộ ETA tự động • Cập nhật lúc {formatHHMM(lastSyncedAt.toISOString())}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() => router.push('/(passenger)/(home)/search' as any)}
          style={styles.findTripBtn}
        >
          <MagnifyingGlass size={16} color={Colors.neutral[0]} weight="bold" />
          <Text style={styles.findTripText}>Tìm chuyến</Text>
        </Pressable>
      </View>

      {/* Tabs: Sắp tới | Lịch sử */}
      <View style={styles.tabContainer}>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            setActiveTab('UPCOMING');
          }}
          style={[styles.tabBtn, activeTab === 'UPCOMING' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'UPCOMING' && styles.tabTextActive]}>
            Sắp tới ({upcomingBookings.length})
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            setActiveTab('HISTORY');
          }}
          style={[styles.tabBtn, activeTab === 'HISTORY' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'HISTORY' && styles.tabTextActive]}>
            Lịch sử ({historyBookings.length})
          </Text>
        </Pressable>
      </View>

      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={BRAND_COLOR} />
          <Text style={styles.loadingText}>Đang đồng bộ danh sách vé đặt chỗ...</Text>
        </View>
      ) : (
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
          {filteredBookings.length === 0 ? (
            <View style={styles.emptyBox}>
              <Compass size={60} color={BRAND_COLOR} weight="duotone" />
              <Text style={styles.emptyTitle}>
                {activeTab === 'UPCOMING'
                  ? 'Chưa có chuyến đi sắp tới'
                  : 'Chưa có lịch sử chuyến đi'}
              </Text>
              <Text style={styles.emptySub}>
                {activeTab === 'UPCOMING'
                  ? 'Hãy tìm và đặt chỗ trên các chuyến xe ghép liên tỉnh xác nhận tức thì (AUTO_ACCEPT)!'
                  : 'Các chuyến đi đã hoàn thành hoặc đã huỷ sẽ hiển thị tại đây.'}
              </Text>
              {activeTab === 'UPCOMING' && (
                <Pressable
                  onPress={() => router.push('/(passenger)/(home)/search' as any)}
                  style={styles.emptyActionBtn}
                >
                  <Text style={styles.emptyActionText}>Tìm chuyến ngay</Text>
                </Pressable>
              )}
            </View>
          ) : (
            filteredBookings.map((b) => {
              const driverName = b.trip?.driver?.user?.fullname || 'Tài xế SmartRide';
              const driverPhone = b.trip?.driver?.user?.account?.phone || '0904444444';
              const vehicle = b.trip?.vehicle;
              const vehicleLabel = vehicle
                ? `${vehicle.brand} ${vehicle.model} • ${vehicle.licensePlate}`
                : 'Xe 7 chỗ đã xác minh';
              const isCancelled = b.status === 'CANCELLED' || b.status === 'NO_SHOW';
              const isNoShow = b.status === 'NO_SHOW';
              const isCompleted =
                b.status === 'COMPLETED' ||
                b.status === 'DROPPED_OFF' ||
                b.trip?.status === 'COMPLETED';
              const isFrozen = Boolean(b.trip?.isFrozen || b.promisedPickupTime);
              const isLiveTrackingActive =
                !isCancelled &&
                !isCompleted &&
                (b.trip?.status === 'IN_PROGRESS' ||
                  b.status === 'PICKED_UP' ||
                  b.status === 'IN_TRANSIT');

              // Tính khoảng giờ đón: Trước Freeze [ETA - 10p, ETA + 15p], Sau Freeze [ETA - 10p, ETA + 10p]
              const baseEtaIso = b.promisedPickupTime || b.estimatedPickupTime || b.trip?.departureTime;
              const baseEtaMs = baseEtaIso ? new Date(baseEtaIso).getTime() : Date.now();
              const winStartIso =
                b.pickupWindowStart || new Date(baseEtaMs - 10 * 60 * 1000).toISOString();
              const winEndIso =
                b.pickupWindowEnd ||
                new Date(baseEtaMs + (isFrozen ? 10 : 15) * 60 * 1000).toISOString();

              const windowRangeStr = `${formatHHMM(winStartIso)} - ${formatHHMM(winEndIso)}`;
              const promisedTimeStr = formatHHMM(b.promisedPickupTime || baseEtaIso);
              const dateStr = formatVNDate(baseEtaIso);
              const dropoffTimeStr = formatHHMM(
                b.estimatedDropoffTime || b.trip?.estimatedArrival,
              );

              return (
                <View key={b.id} style={styles.bookingCard}>
                  {/* Top Bar: Booking ID + Status Badge */}
                  <View style={styles.cardTopRow}>
                    <View style={styles.codeBadge}>
                      <Clock size={14} color={BRAND_COLOR} weight="bold" />
                      <Text style={styles.codeText}>
                        Mã vé: SR-{String(b.id).padStart(4, '0')} • {dateStr}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statusBadge,
                        isCancelled
                          ? styles.statusCancelled
                          : isCompleted
                          ? styles.statusCompleted
                          : styles.statusConfirmed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusText,
                          isCancelled
                            ? styles.statusTextCancelled
                            : isCompleted
                            ? styles.statusTextCompleted
                            : styles.statusTextConfirmed,
                        ]}
                      >
                        {isNoShow
                          ? 'Vắng mặt (No-Show)'
                          : isCancelled
                          ? 'Đã huỷ'
                          : isCompleted
                          ? 'Hoàn thành'
                          : isLiveTrackingActive
                          ? 'Đang di chuyển'
                          : 'Đã xác nhận'}
                      </Text>
                    </View>
                  </View>

                  {/* Khung giờ đón: Trước Freeze [ETA-10p, ETA+15p] | Sau Freeze [ETA-10p, ETA+10p] */}
                  {!isCancelled && (
                    <View
                      style={[
                        styles.etaWindowBox,
                        isFrozen ? styles.etaWindowBoxFrozen : styles.etaWindowBoxEstimated,
                      ]}
                    >
                      <View style={styles.etaWindowHeaderRow}>
                        <View style={styles.etaTimeCol}>
                          <Text
                            style={[
                              styles.etaWindowLabel,
                              isFrozen && styles.etaWindowLabelFrozen,
                            ]}
                          >
                            {isFrozen
                              ? 'KHUNG GIỜ ĐÓN CAM KẾT (±10 PHÚT)'
                              : 'KHOẢNG GIỜ ĐÓN DỰ KIẾN'}
                          </Text>
                          <Text style={styles.etaWindowTimeValue}>{windowRangeStr}</Text>
                          {isFrozen && (
                            <Text style={styles.etaPromisedSubText}>
                              Dự kiến: {promisedTimeStr}
                            </Text>
                          )}
                        </View>

                        <View
                          style={[
                            styles.etaQualityBadge,
                            isFrozen ? styles.etaQualityCommitted : styles.etaQualityEstimated,
                          ]}
                        >
                          <Text
                            style={[
                              styles.etaQualityBadgeText,
                              isFrozen
                                ? styles.etaQualityCommittedText
                                : styles.etaQualityEstimatedText,
                            ]}
                          >
                            {isFrozen
                              ? '✅ Đã chốt lịch cam kết'
                              : 'Dự kiến - Chốt giờ chính xác 2h trước chuyến'}
                          </Text>
                        </View>
                      </View>
                    </View>
                  )}

                  {/* Nút chuyển sang Màn hình Theo dõi Chuyến đi Trực tiếp riêng biệt (PassengerLiveTrackingScreen) */}
                  {!isCancelled && !isCompleted && (
                    <Pressable
                      onPress={() => {
                        Haptics.selectionAsync();
                        router.push({
                          pathname: '/(passenger)/trips/live-tracking' as any,
                          params: {
                            bookingId: String(b.id),
                            tripId: String(b.trip?.id || b.tripId || 1),
                          },
                        });
                      }}
                      style={[
                        styles.openLiveTrackingBtn,
                        isLiveTrackingActive && styles.openLiveTrackingBtnActive,
                      ]}
                    >
                      <View style={styles.openLiveTrackingLeft}>
                        <View
                          style={[
                            styles.liveDotIndicator,
                            !isLiveTrackingActive && { backgroundColor: '#059669' },
                          ]}
                        />
                        <Text
                          style={[
                            styles.openLiveTrackingText,
                            isLiveTrackingActive && styles.openLiveTrackingTextActive,
                          ]}
                        >
                          {isLiveTrackingActive
                            ? '🚗 Xe đang di chuyển — Bấm để theo dõi trực tiếp'
                            : '📍 Xem màn hình theo dõi chuyến đi & ETA'}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.openLiveTrackingArrow,
                          isLiveTrackingActive && styles.openLiveTrackingTextActive,
                        ]}
                      >
                        Mở →
                      </Text>
                    </Pressable>
                  )}

                  {/* Timeline Tiến trình Chuyến đi (Task 5.7) */}
                  {!isCancelled && (
                    <BookingTimelineView
                      isFrozen={isFrozen}
                      bookingStatus={b.status}
                      tripStatus={b.trip?.status}
                      departureTimeIso={b.trip?.departureTime}
                      windowRangeStr={windowRangeStr}
                      promisedTimeStr={promisedTimeStr}
                    />
                  )}

                  {/* Route Box */}
                  <View style={styles.routeBox}>
                    <View style={styles.routeItem}>
                      <View style={[styles.dot, { backgroundColor: BRAND_COLOR }]} />
                      <View style={{ flex: 1 }}>
                        <View style={styles.routeLabelRow}>
                          <Text style={styles.routeLabel}>Điểm đón tận nơi</Text>
                          <Text style={styles.routeEtaSmall}>
                            Dự kiến đón: {formatHHMM(baseEtaIso)}
                          </Text>
                        </View>
                        <Text style={styles.routeAddress} numberOfLines={2}>
                          {b.pickupAddress || b.trip?.originAddress}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.routeLine} />
                    <View style={styles.routeItem}>
                      <View style={[styles.dot, { backgroundColor: Colors.error.main }]} />
                      <View style={{ flex: 1 }}>
                        <View style={styles.routeLabelRow}>
                          <Text style={styles.routeLabel}>Điểm trả khách</Text>
                          {dropoffTimeStr !== '--:--' && (
                            <Text style={styles.routeEtaSmall}>
                              Dự kiến đến: {dropoffTimeStr}
                            </Text>
                          )}
                        </View>
                        <Text style={styles.routeAddress} numberOfLines={2}>
                          {b.dropoffAddress || b.trip?.destinationAddress}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Driver & Vehicle Info */}
                  <View style={styles.driverBox}>
                    <View style={styles.driverAvatar}>
                      <Text style={styles.driverInitial}>
                        {driverName.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.driverNameRow}>
                        <Text style={styles.driverName}>{driverName}</Text>
                        <ShieldCheck size={15} color={BRAND_COLOR} weight="fill" />
                      </View>
                      <View style={styles.vehicleRow}>
                        <Car size={14} color={Colors.neutral[600]} weight="duotone" />
                        <Text style={styles.vehicleText}>{vehicleLabel}</Text>
                      </View>
                    </View>
                    <View style={styles.driverActionsRow}>
                      <Pressable
                        onPress={() => openChatModal(b)}
                        style={styles.chatBtn}
                        hitSlop={6}
                      >
                        <ChatCircleDots size={16} color={BRAND_COLOR} weight="fill" />
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          Haptics.selectionAsync();
                          Linking.openURL(`tel:${driverPhone}`).catch(() => {
                            Toast.show({
                              type: 'info',
                              text1: `Liên hệ tài xế ${driverName}`,
                              text2: `Số điện thoại: ${driverPhone}`,
                            });
                          });
                        }}
                        style={styles.callBtn}
                        hitSlop={6}
                      >
                        <Phone size={16} color={BRAND_COLOR} weight="fill" />
                      </Pressable>
                    </View>
                  </View>

                  {/* Footer: Seats + Total Price + Actions */}
                  <View style={styles.cardFooter}>
                    <View style={styles.cardFooterLeft}>
                      <View style={styles.seatsRow}>
                        <Users size={13} color={Colors.neutral[600]} weight="bold" />
                        <Text style={styles.seatsText} numberOfLines={1}>
                          {b.passengerCount || 1} ghế đã đặt • Đón tận nơi
                        </Text>
                      </View>
                      <View style={styles.priceRow}>
                        <Text style={styles.totalPrice}>
                          {formatCurrency(b.totalPrice)}
                        </Text>
                        <View style={styles.paidBadgeInline}>
                          <CheckCircle size={10} color="#008055" weight="fill" />
                          <Text style={styles.paidBadgeInlineText}>Đã thanh toán</Text>
                        </View>
                      </View>
                    </View>

                    {!isCancelled && !isCompleted && (
                      <Pressable
                        onPress={() => openCancelDialog(b)}
                        style={styles.cancelBtn}
                      >
                        <XCircle size={16} color={Colors.error.main} weight="bold" />
                        <Text style={styles.cancelBtnText}>Huỷ vé</Text>
                      </Pressable>
                    )}

                    {isCompleted && !isCancelled && (
                      b.review ? (
                        <Pressable
                          onPress={() => openRatingDialog(b)}
                          style={styles.ratedBadge}
                          hitSlop={6}
                        >
                          <Star size={13} color="#D97706" weight="fill" />
                          <Text style={styles.ratedBadgeText}>Đã đánh giá {b.review.rating}★</Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={() => openRatingDialog(b)}
                          style={styles.ratingBtn}
                          hitSlop={6}
                        >
                          <Star size={14} color="#D97706" weight="fill" />
                          <Text style={styles.ratingBtnText}>Đánh giá tài xế</Text>
                        </Pressable>
                      )
                    )}
                  </View>
                </View>
              );
            })
          )}

          <View style={{ height: 110 }} />
        </ScrollView>
      )}

      {/* ─── Modal xác nhận Huỷ vé kèm chính sách hoàn tiền (Trước 24h: 100%, Trong 24h: 0%) ─── */}
      <Modal
        visible={Boolean(cancelTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => !isCancelling && setCancelTarget(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ alignItems: 'center', width: '100%' }}
              style={{ width: '100%' }}
            >
              <View style={[styles.modalWarnCircle, refundPreview?.percent === 0 && { backgroundColor: '#FEE2E2' }]}>
                <WarningCircle
                  size={40}
                  color={refundPreview?.percent === 0 ? '#DC2626' : '#D97706'}
                  weight="fill"
                />
              </View>

              <Text style={styles.modalTitle}>Xác nhận huỷ đặt chỗ</Text>
              <Text style={styles.modalSubtitle}>
                Mã vé: #SR-{cancelTarget ? String(cancelTarget.id).padStart(4, '0') : ''}
              </Text>

              {/* Box quy định hoàn tiền & áp dụng mốc 24 tiếng */}
              {refundPreview && (
                <View
                  style={[
                    styles.refundPolicyBox,
                    refundPreview.percent === 0
                      ? { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }
                      : { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
                  ]}
                >
                  <View style={styles.refundPolicyHeader}>
                    {refundPreview.percent > 0 ? (
                      <CheckCircle size={18} color="#008055" weight="fill" />
                    ) : (
                      <WarningCircle size={18} color="#DC2626" weight="fill" />
                    )}
                    <Text
                      style={[
                        styles.refundPolicyTitle,
                        refundPreview.percent === 0 ? { color: '#991B1B' } : { color: '#065F46' },
                      ]}
                    >
                      {refundPreview.percent > 0
                        ? 'Chính sách hoàn tiền (≥ 24 tiếng)'
                        : 'Không áp dụng hoàn tiền (< 24 tiếng)'}
                    </Text>
                  </View>

                  {/* Bảng thông báo quy định huỷ vé SmartRide */}
                  <View
                    style={{
                      backgroundColor: refundPreview.percent === 0 ? '#FEE2E2' : '#D1FAE5',
                      padding: 10,
                      borderRadius: 10,
                      marginVertical: 6,
                      gap: 4,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontFamily: FontFamily.bold,
                        color: refundPreview.percent === 0 ? '#991B1B' : '#065F46',
                      }}
                    >
                      Quy định hoàn tiền SmartRide:
                    </Text>
                    <Text
                      style={{
                        fontSize: 11.5,
                        color: refundPreview.percent === 0 ? '#B91C1C' : '#047857',
                        lineHeight: 16,
                      }}
                    >
                      • Huỷ trước giờ khởi hành <Text style={{ fontWeight: 'bold' }}>≥ 24 tiếng</Text>: <Text style={{ fontWeight: 'bold', color: '#059669' }}>Hoàn tiền 100%</Text>
                    </Text>
                    <Text
                      style={{
                        fontSize: 11.5,
                        color: refundPreview.percent === 0 ? '#B91C1C' : '#047857',
                        lineHeight: 16,
                      }}
                    >
                      • Huỷ trong vòng <Text style={{ fontWeight: 'bold' }}>&lt; 24 tiếng</Text>: <Text style={{ fontWeight: 'bold', color: '#DC2626' }}>Không hoàn tiền (0%)</Text>
                    </Text>
                  </View>

                  {/* Trạng thái áp dụng cho vé này */}
                  <Text
                    style={[
                      styles.refundRuleText,
                      refundPreview.percent === 0 ? { color: '#B91C1C', fontWeight: '700' } : { color: '#047857', fontWeight: '700' },
                    ]}
                  >
                    {refundPreview.hoursLeft !== undefined
                      ? `Vé này: Còn ${refundPreview.hoursLeft} tiếng đến giờ khởi hành (${refundPreview.percent > 0 ? '≥ 24 tiếng' : '< 24 tiếng'})`
                      : refundPreview.ruleLabel}
                  </Text>

                  <View style={styles.refundAmountRow}>
                    <Text style={styles.refundAmountLabel}>
                      {refundPreview.percent > 0 ? 'Số tiền được hoàn (100%):' : 'Số tiền hoàn (0%):'}
                    </Text>
                    <Text
                      style={[
                        styles.refundAmountValue,
                        refundPreview.percent === 0 && { color: '#DC2626' },
                      ]}
                    >
                      {refundPreview.amount.toLocaleString('vi-VN')} đ
                    </Text>
                  </View>

                  {refundPreview.percent === 0 && (
                    <Text style={{ fontSize: 11, color: '#991B1B', marginTop: 4, lineHeight: 16 }}>
                      ⚠️ Chuyến xe khởi hành trong vòng 24 tiếng. Theo chính sách của SmartRide, vé huỷ lúc này sẽ không được hoàn lại tiền.
                    </Text>
                  )}
                </View>
              )}

              {/* Form nhập thông tin ngân hàng nếu được hoàn tiền */}
              {refundPreview && refundPreview.percent > 0 && (
                <View style={styles.bankFormWrapper}>
                  <Text style={styles.bankFormHeading}>Tài khoản nhận tiền hoàn:</Text>

                  {/* Chọn nhanh ngân hàng */}
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ marginBottom: 8, maxHeight: 36 }}
                    contentContainerStyle={{ gap: 6 }}
                  >
                    {POPULAR_BANKS.map((bName) => (
                      <Pressable
                        key={bName}
                        onPress={() => {
                          Haptics.selectionAsync();
                          setRefundBankName(bName);
                        }}
                        style={[
                          styles.bankChip,
                          refundBankName === bName && styles.bankChipSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.bankChipText,
                            refundBankName === bName && styles.bankChipTextSelected,
                          ]}
                        >
                          {bName}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>

                  <TextInput
                    style={styles.bankInput}
                    placeholder="Số tài khoản ngân hàng nhận hoàn tiền *"
                    placeholderTextColor="#94A3B8"
                    keyboardType="numeric"
                    value={refundBankAccount}
                    onChangeText={setRefundBankAccount}
                  />

                  <TextInput
                    style={[styles.bankInput, { marginTop: 6 }]}
                    placeholder="Tên chủ tài khoản (viết hoa không dấu) *"
                    placeholderTextColor="#94A3B8"
                    autoCapitalize="characters"
                    value={refundAccountHolder}
                    onChangeText={setRefundAccountHolder}
                  />

                  {/* Tùy chọn lưu thông tin STK cho lần sau */}
                  <Pressable
                    onPress={() => {
                      Haptics.selectionAsync();
                      setSaveBankForNextTime(!saveBankForNextTime);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      marginTop: 10,
                      paddingVertical: 2,
                    }}
                  >
                    <View
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 4,
                        borderWidth: 1.5,
                        borderColor: saveBankForNextTime ? BRAND_COLOR : '#94A3B8',
                        backgroundColor: saveBankForNextTime ? BRAND_COLOR : '#FFFFFF',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {saveBankForNextTime && <Check size={12} color="#FFFFFF" weight="bold" />}
                    </View>
                    <Text
                      style={{
                        fontSize: 12,
                        fontFamily: FontFamily.medium,
                        color: Colors.neutral[700],
                      }}
                    >
                      Lưu thông tin tài khoản này cho lần sau
                    </Text>
                  </Pressable>

                  {hasLoadedSavedBank && (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        marginTop: 6,
                        backgroundColor: '#ECFDF5',
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 6,
                        alignSelf: 'flex-start',
                      }}
                    >
                      <CheckCircle size={12} color="#059669" weight="fill" />
                      <Text style={{ fontSize: 11, color: '#065F46', fontWeight: '500' }}>
                        Đã tự động điền từ tài khoản đã lưu
                      </Text>
                    </View>
                  )}

                  <Text style={styles.bankFormNote}>
                    💡 SmartRide sẽ tạo yêu cầu hoàn tiền gửi đến ban quản trị để giải ngân chuyển khoản về tài khoản trên.
                  </Text>
                </View>
              )}

              {/* Chọn lý do huỷ */}
              <View style={styles.reasonsWrapper}>
                <Text style={styles.reasonsHeading}>Lý do huỷ chuyến:</Text>
                {CANCEL_REASONS.map((reason) => {
                  const selected = selectedReason === reason;
                  return (
                    <Pressable
                      key={reason}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setSelectedReason(reason);
                      }}
                      style={[styles.reasonOption, selected && styles.reasonOptionSelected]}
                    >
                      <CheckCircle
                        size={16}
                        color={selected ? BRAND_COLOR : Colors.neutral[400]}
                        weight={selected ? 'fill' : 'regular'}
                      />
                      <Text
                        style={[
                          styles.reasonOptionText,
                          selected && styles.reasonOptionTextSelected,
                        ]}
                      >
                        {reason}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.modalActionRow}>
                <Pressable
                  onPress={() => setCancelTarget(null)}
                  disabled={isCancelling}
                  style={styles.modalKeepBtn}
                >
                  <Text style={styles.modalKeepBtnText}>Giữ lại vé</Text>
                </Pressable>

                <Pressable
                  onPress={confirmCancelBooking}
                  disabled={isCancelling}
                  style={styles.modalConfirmCancelBtn}
                >
                  {isCancelling ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalConfirmCancelText}>Xác nhận huỷ vé</Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ─── Modal Đánh giá tài xế đơn giản (Bottom-sheet + Keyboard-avoiding) ─── */}
      <Modal
        visible={Boolean(ratingTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => !isSubmittingRating && setRatingTarget(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.ratingModalOverlay}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => !isSubmittingRating && setRatingTarget(null)}
          />

          <View style={[styles.ratingModalCard, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            {/* Header */}
            <View style={styles.ratingModalHeader}>
              <View>
                <Text style={styles.ratingModalTitle}>
                  {ratingTarget?.review ? 'Xem & Chỉnh sửa đánh giá' : 'Đánh giá tài xế'}
                </Text>
                <Text style={styles.ratingModalSubtitle}>
                  Chuyến #SR-{ratingTarget ? String(ratingTarget.id).padStart(4, '0') : ''}
                </Text>
              </View>
              <Pressable
                onPress={() => !isSubmittingRating && setRatingTarget(null)}
                style={styles.ratingCloseBtn}
                hitSlop={8}
              >
                <X size={20} color={Colors.neutral[500]} weight="bold" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.ratingScrollContent}
            >
              {/* Thông tin tài xế & xe */}
              {ratingTarget && (
                <View style={styles.ratingDriverBox}>
                  <View style={styles.ratingDriverAvatar}>
                    <Text style={styles.ratingDriverAvatarText}>
                      {(ratingTarget.trip?.driver?.user?.fullname || 'T').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ratingDriverName} numberOfLines={1}>
                      {ratingTarget.trip?.driver?.user?.fullname || 'Tài xế SmartRide'}
                    </Text>
                    <Text style={styles.ratingVehicleInfo} numberOfLines={1}>
                      {ratingTarget.trip?.vehicle?.brand || ''} {ratingTarget.trip?.vehicle?.model || 'Xe hợp đồng'} • {ratingTarget.trip?.vehicle?.licensePlate || ''}
                    </Text>
                  </View>
                </View>
              )}

              {/* Bộ chọn sao (1-5 sao) */}
              <View style={styles.starsWrapper}>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Pressable
                      key={star}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setSelectedRating(star);
                      }}
                      style={styles.starTouchArea}
                      hitSlop={6}
                    >
                      <Star
                        size={34}
                        color={star <= selectedRating ? '#F59E0B' : '#E2E8F0'}
                        weight={star <= selectedRating ? 'fill' : 'bold'}
                      />
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.starFeedbackText}>
                  {STAR_LABELS[selectedRating] || ''}
                </Text>
              </View>

              {/* Gợi ý nhận xét nhanh */}
              <View style={styles.quickTagsWrapper}>
                <Text style={styles.quickTagsHeading}>Chọn nhanh nhận xét:</Text>
                <View style={styles.quickTagsRow}>
                  {RATING_TAGS.map((tag) => {
                    const isSelected = selectedTags.includes(tag);
                    return (
                      <Pressable
                        key={tag}
                        onPress={() => toggleRatingTag(tag)}
                        style={[
                          styles.tagChip,
                          isSelected && styles.tagChipSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.tagChipText,
                            isSelected && styles.tagChipTextSelected,
                          ]}
                        >
                          {tag}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Ô nhập ý kiến bổ sung */}
              <View style={styles.commentInputWrapper}>
                <Text style={styles.quickTagsHeading}>Ý kiến đóng góp (tuỳ chọn):</Text>
                <TextInput
                  value={ratingComment}
                  onChangeText={setRatingComment}
                  placeholder="Nhập cảm nhận của bạn về chuyến đi..."
                  placeholderTextColor={Colors.neutral[400]}
                  multiline
                  numberOfLines={3}
                  maxLength={300}
                  style={styles.commentInput}
                  textAlignVertical="top"
                />
              </View>

              {/* Hàng nút bấm */}
              <View style={styles.ratingActionsRow}>
                <Pressable
                  onPress={() => setRatingTarget(null)}
                  disabled={isSubmittingRating}
                  style={styles.ratingCancelBtn}
                >
                  <Text style={styles.ratingCancelBtnText}>Để sau</Text>
                </Pressable>
                <Pressable
                  onPress={submitRating}
                  disabled={isSubmittingRating}
                  style={[
                    styles.ratingSubmitBtn,
                    isSubmittingRating && { opacity: 0.7 },
                  ]}
                >
                  {isSubmittingRating ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Star size={16} color="#FFFFFF" weight="fill" />
                      <Text style={styles.ratingSubmitBtnText}>
                        {ratingTarget?.review ? 'Lưu thay đổi' : 'Gửi đánh giá'}
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Trò chuyện nhanh Tài xế - Hành khách */}
      <QuickChatModal
        visible={isChatVisible}
        onClose={() => {
          setIsChatVisible(false);
          setChatTarget(null);
        }}
        bookingId={chatTarget?.id || null}
        initialPartnerName={chatTarget?.trip?.driver?.user?.fullname}
        initialPartnerPhone={chatTarget?.trip?.driver?.user?.account?.phone}
        initialRole="DRIVER"
        vehicleLabel={
          chatTarget?.trip?.vehicle
            ? `${chatTarget.trip.vehicle.brand} ${chatTarget.trip.vehicle.model} • ${chatTarget.trip.vehicle.licensePlate}`
            : undefined
        }
      />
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
    height: 260,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    marginBottom: Spacing.md,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h2,
    color: Colors.neutral[900],
  },
  syncStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  headerSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
  },
  findTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  findTripText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[0],
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: Colors.neutral[100],
    borderRadius: Radius.lg,
    marginHorizontal: Spacing.xl,
    padding: 4,
    marginBottom: Spacing.base,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: Radius.md,
  },
  tabBtnActive: {
    backgroundColor: Colors.neutral[0],
    ...Shadows.xs,
  },
  tabText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
  tabTextActive: {
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.neutral[800],
    textAlign: 'center',
  },
  emptySub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[500],
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyActionBtn: {
    marginTop: 8,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: Radius.full,
  },
  emptyActionText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[0],
  },
  bookingCard: {
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    marginBottom: Spacing.base,
    gap: 12,
    ...Shadows.xs,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  codeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  codeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: Colors.primary[800],
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  statusConfirmed: {
    backgroundColor: '#E6F9F2',
  },
  statusCompleted: {
    backgroundColor: '#EBF4FF',
  },
  statusCancelled: {
    backgroundColor: '#FEE2E2',
  },
  statusText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
  },
  statusTextConfirmed: {
    color: '#008055',
  },
  statusTextCompleted: {
    color: '#1D4ED8',
  },
  statusTextCancelled: {
    color: '#DC2626',
  },
  etaWindowBox: {
    borderRadius: Radius.md,
    padding: 10,
    borderWidth: 1,
  },
  etaWindowBoxEstimated: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  etaWindowBoxFrozen: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  etaWindowHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  etaTimeCol: {
    flex: 1,
    gap: 2,
  },
  etaWindowLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#92400E',
    letterSpacing: 0.3,
  },
  etaWindowLabelFrozen: {
    color: '#065F46',
  },
  etaPromisedSubText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#047857',
    marginTop: 2,
  },
  etaWindowTimeValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.neutral[900],
  },
  etaQualityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.chip, // 8px vuông vức
    maxWidth: '52%',
  },
  etaQualityEstimated: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  etaQualityCommitted: {
    backgroundColor: '#D1FAE5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  etaQualityBadgeText: {
    fontFamily: FontFamily.medium,
    fontSize: 10,
    lineHeight: 14,
  },
  etaQualityEstimatedText: {
    color: '#B45309',
  },
  etaQualityCommittedText: {
    color: '#065F46',
  },
  routeBox: {
    gap: 6,
    paddingLeft: 4,
  },
  routeItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 5,
  },
  routeLine: {
    width: 2,
    height: 16,
    backgroundColor: Colors.neutral[200],
    marginLeft: 4,
  },
  routeLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  routeLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  routeEtaSmall: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: BRAND_COLOR,
  },
  routeAddress: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
    marginTop: 1,
  },
  driverBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAF9',
    padding: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#E8F0EC',
  },
  driverAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.primary[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverInitial: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: Colors.primary[800],
  },
  driverNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  driverName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
  },
  vehicleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  vehicleText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
  },
  driverActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chatBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  callBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.primary[50],
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
    paddingTop: 10,
    gap: 8,
  },
  cardFooterLeft: {
    flex: 1,
    minWidth: 0,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  seatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  seatsText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
  },
  totalPrice: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: BRAND_COLOR,
    marginTop: 2,
  },
  paidBadgeInline: {
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  paidBadgeInlineText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#008055',
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.chip, // 8px vuông vức
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  cancelBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: Colors.error.main,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    width: '100%',
    backgroundColor: Colors.neutral[0],
    borderRadius: 22,
    padding: Spacing.lg,
    alignItems: 'center',
    ...Shadows.md,
  },
  modalWarnCircle: {
    backgroundColor: '#FEF2F2',
    padding: 10,
    borderRadius: 36,
    marginBottom: 8,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    color: Colors.neutral[900],
  },
  modalSubtitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
    marginTop: 2,
    marginBottom: 12,
  },
  refundPolicyBox: {
    width: '100%',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
    gap: 4,
  },
  refundPolicyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  refundPolicyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.caption,
    color: '#065F46',
  },
  refundRuleText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#047857',
  },
  refundAmountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#A7F3D0',
  },
  refundAmountLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: '#065F46',
  },
  refundAmountValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: '#059669',
  },
  bankFormWrapper: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginBottom: 14,
  },
  bankFormHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: Colors.neutral[800],
    marginBottom: 8,
  },
  bankChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  bankChipSelected: {
    backgroundColor: '#E6F9F2',
    borderColor: BRAND_COLOR,
  },
  bankChipText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#475569',
  },
  bankChipTextSelected: {
    fontFamily: FontFamily.semiBold,
    color: BRAND_COLOR,
  },
  bankInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#1E293B',
  },
  bankFormNote: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 8,
    lineHeight: 15,
  },
  reasonsWrapper: {
    width: '100%',
    gap: 6,
    marginBottom: 16,
  },
  reasonsHeading: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: Colors.neutral[700],
    marginBottom: 2,
  },
  reasonOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  reasonOptionSelected: {
    backgroundColor: '#E6F9F2',
    borderColor: BRAND_COLOR,
  },
  reasonOptionText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[700],
    flex: 1,
  },
  reasonOptionTextSelected: {
    fontFamily: FontFamily.semiBold,
    color: '#008055',
  },
  modalActionRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  modalKeepBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalKeepBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[700],
  },
  modalConfirmCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmCancelText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[0],
  },
  openLiveTrackingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#E6F9F2',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  openLiveTrackingBtnActive: {
    backgroundColor: '#00B37E',
    borderColor: '#008055',
  },
  openLiveTrackingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  liveDotIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
  openLiveTrackingText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#006644',
    flex: 1,
  },
  openLiveTrackingTextActive: {
    color: '#FFFFFF',
  },
  openLiveTrackingArrow: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#006644',
    marginLeft: 8,
  },
  ratingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    flexShrink: 0,
  },
  ratingBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#D97706',
  },
  ratedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    flexShrink: 0,
  },
  ratedBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#D97706',
  },
  ratingModalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  ratingModalCard: {
    backgroundColor: Colors.neutral[0],
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingHorizontal: 20,
    paddingTop: 18,
    ...Shadows.lg,
  },
  ratingScrollContent: {
    paddingBottom: 16,
  },
  ratingModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  ratingModalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: Colors.neutral[900],
  },
  ratingModalSubtitle: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  ratingCloseBtn: {
    padding: 4,
  },
  ratingDriverBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  ratingDriverAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#008055',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingDriverAvatarText: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: '#FFFFFF',
  },
  ratingDriverName: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: Colors.neutral[900],
  },
  ratingVehicleInfo: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  starsWrapper: {
    alignItems: 'center',
    marginBottom: 16,
  },
  starsRow: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    marginBottom: 8,
  },
  starTouchArea: {
    padding: 4,
  },
  starFeedbackText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: '#D97706',
    textAlign: 'center',
    minHeight: 18,
  },
  quickTagsWrapper: {
    marginBottom: 14,
  },
  quickTagsHeading: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[600],
    marginBottom: 8,
  },
  quickTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tagChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tagChipSelected: {
    backgroundColor: '#E6F4EA',
    borderColor: '#008055',
  },
  tagChipText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[700],
  },
  tagChipTextSelected: {
    fontFamily: FontFamily.bold,
    color: '#008055',
  },
  commentInputWrapper: {
    marginBottom: 18,
  },
  commentInput: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: Colors.neutral[900],
    backgroundColor: '#F8FAFC',
    minHeight: 70,
  },
  ratingActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  ratingCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingCancelBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
  ratingSubmitBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#008055',
  },
  ratingSubmitBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: '#FFFFFF',
  },
});
