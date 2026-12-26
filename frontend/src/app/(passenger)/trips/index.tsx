/**
 * SmartRide — Passenger Trips Screen (Vé điện tử & Lịch trình của tôi)
 *
 * Hiển thị danh sách đặt chỗ của Hành khách dưới dạng tấm vé điện tử (E-Ticket):
 * - Header Gradient Cyan -> Emerald bo góc đồng bộ SmartRide
 * - Thẻ vé tinh gọn: Mã vé & ngày đi, Khung giờ đón (Dự kiến trước 24h / Cam kết sau khi chốt),
 *   Cam kết giờ đến đích, Điểm đón -> Điểm trả, Thông tin Tài xế & Biển số xe,
 *   rãnh xé vé nét đứt, Số ghế + Giá vé + CTA mở màn hình Theo dõi chuyến đi.
 * - Đồng bộ ngầm theo thời gian thực qua WebSocket (`trip:status`, `stop:status`, `trip:frozen`)
 *   + polling dự phòng khi mở tab/ứng dụng.
 */

import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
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
  TextInput,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Ticket,
  Car,
  ShieldCheck,
  Users,
  XCircle,
  CheckCircle,
  Compass,
  MagnifyingGlass,
  WarningCircle,
  Star,
  X,
  Check,
  ArrowRight,
  NavigationArrow,
  Clock,
  CreditCard,
} from 'phosphor-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { formatCurrency } from '@/utils/formatters';
import {
  parseEnRouteAddress,
  formatHoldRemainingLabel,
} from '@/utils/enRouteHelper';
import { tripService } from '@/services/tripService';
import { bookingService } from '@/services/bookingService';
import { paymentService } from '@/services/paymentService';
import { onRealtimeNotificationReceived } from '@/hooks/useNotificationSync';
import { trackingSocket } from '@/services/trackingSocket';
import { useAuthStore } from '@/stores/useAuthStore';

const SCREEN_BG = '#F3F7F6';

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
    const hh =
      parts.find((p) => p.type === 'hour')?.value ??
      String(d.getHours()).padStart(2, '0');
    const mm =
      parts.find((p) => p.type === 'minute')?.value ??
      String(d.getMinutes()).padStart(2, '0');
    const dd =
      parts.find((p) => p.type === 'day')?.value ??
      String(d.getDate()).padStart(2, '0');
    const MM =
      parts.find((p) => p.type === 'month')?.value ??
      String(d.getMonth() + 1).padStart(2, '0');
    const yyyy =
      parts.find((p) => p.type === 'year')?.value ?? String(d.getFullYear());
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
  targetArrivalIso?: string | null,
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
  if (isFrozen) {
    return {
      percent: 0,
      amount: 0,
      ruleLabel: 'Chuyến xe đã chốt lịch trình (Không hoàn tiền - 0%)',
      isEligible: false,
      hoursLeft: 0,
    };
  }
  const anchorIso = targetArrivalIso || departureIso;
  if (!anchorIso) {
    return {
      percent: 100,
      amount: totalPrice,
      ruleLabel: 'Huỷ trước mốc chốt lịch 24 giờ (Hoàn tiền 100%)',
      isEligible: true,
      hoursLeft: 99,
    };
  }
  const hoursLeft =
    (new Date(anchorIso).getTime() - Date.now()) / (1000 * 60 * 60);
  const roundedHours = Math.max(0, Math.round(hoursLeft * 10) / 10);
  if (hoursLeft < 24) {
    return {
      percent: 0,
      amount: 0,
      ruleLabel:
        'Huỷ trong vòng < 24 tiếng trước giờ đến cam kết (Không hoàn tiền - 0%)',
      isEligible: false,
      hoursLeft: roundedHours,
    };
  }
  return {
    percent: 100,
    amount: totalPrice,
    ruleLabel: 'Huỷ trước mốc chốt lịch 24 giờ (Hoàn tiền 100%)',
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

  // State cho Modal xác nhận Huỷ vé kèm chính sách hoàn tiền
  const { user } = useAuthStore();
  const [cancelTarget, setCancelTarget] = useState<any | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>(
    CANCEL_REASONS[0],
  );
  const [isCancelling, setIsCancelling] = useState<boolean>(false);
  const [payingBookingId, setPayingBookingId] = useState<number | null>(null);
  const [refundBankName, setRefundBankName] = useState<string>('Vietcombank');
  const [refundBankAccount, setRefundBankAccount] = useState<string>('');
  const [refundAccountHolder, setRefundAccountHolder] = useState<string>('');
  const [saveBankForNextTime, setSaveBankForNextTime] = useState<boolean>(true);
  const [hasLoadedSavedBank, setHasLoadedSavedBank] = useState<boolean>(false);

  // State cho Modal Đánh giá tài xế
  const [ratingTarget, setRatingTarget] = useState<any | null>(null);
  const [selectedRating, setSelectedRating] = useState<number>(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [ratingComment, setRatingComment] = useState<string>('');
  const [isSubmittingRating, setIsSubmittingRating] = useState<boolean>(false);

  const pollingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadBookings = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const list = await tripService.getMyBookings();
      setBookings(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error('[PassengerTrips] Error loading bookings:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Tự động tải danh sách vé khi vào tab & polling dự phòng mỗi 15 giây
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

  // Đồng bộ ngầm khi quay lại app từ nền hoặc nhận thông báo thời gian thực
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

  const upcomingBookings = useMemo(
    () =>
      bookings.filter((b) => {
        const isHistory =
          b.status === 'COMPLETED' ||
          b.status === 'CANCELLED' ||
          b.status === 'NO_SHOW' ||
          b.status === 'DROPPED_OFF' ||
          b.trip?.status === 'COMPLETED' ||
          b.trip?.status === 'CANCELLED';
        return !isHistory;
      }),
    [bookings],
  );

  const historyBookings = useMemo(
    () =>
      bookings.filter((b) => {
        const isHistory =
          b.status === 'COMPLETED' ||
          b.status === 'CANCELLED' ||
          b.status === 'NO_SHOW' ||
          b.status === 'DROPPED_OFF' ||
          b.trip?.status === 'COMPLETED' ||
          b.trip?.status === 'CANCELLED';
        return isHistory;
      }),
    [bookings],
  );

  // Đăng ký Socket.IO cho các chuyến sắp tới để cập nhật vé tức thì khi Tài xế chốt lịch / bắt đầu / đón khách
  const upcomingTripKey = useMemo(
    () =>
      upcomingBookings
        .map((b) => `${b.trip?.id || b.tripId}:${b.id}`)
        .sort((a, b) => a.localeCompare(b))
        .join(','),
    [upcomingBookings],
  );

  useEffect(() => {
    if (!upcomingTripKey) return;

    const pairs = upcomingTripKey
      .split(',')
      .map((pair) => {
        const [tId, bId] = pair.split(':');
        return { tripId: Number(tId), bookingId: Number(bId) };
      })
      .filter((p) => Number.isFinite(p.tripId) && p.tripId > 0);

    const uniqueTripIds = Array.from(new Set(pairs.map((p) => p.tripId)));
    const socket = trackingSocket.getSocket();

    for (const pair of pairs) {
      trackingSocket.subscribeTrip(pair.tripId, pair.bookingId);
    }

    const handleRealtimeRefresh = (payload: { tripId?: number }) => {
      if (
        payload?.tripId &&
        !uniqueTripIds.includes(Number(payload.tripId))
      ) {
        return;
      }
      void loadBookings(true);
    };

    if (socket) {
      socket.on('trip:status', handleRealtimeRefresh);
      socket.on('stop:status', handleRealtimeRefresh);
      socket.on('trip:frozen', handleRealtimeRefresh);
    }

    return () => {
      if (socket) {
        socket.off('trip:status', handleRealtimeRefresh);
        socket.off('stop:status', handleRealtimeRefresh);
        socket.off('trip:frozen', handleRealtimeRefresh);
      }
    };
  }, [upcomingTripKey, loadBookings]);

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    loadBookings(true);
  }, [loadBookings]);

  const openCancelDialog = async (booking: any) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setSelectedReason(CANCEL_REASONS[0]);
    setSaveBankForNextTime(true);

    const storageKey = `smartride_saved_refund_bank_${user?.id || 'default'}`;
    let loadedBank: {
      bankName?: string;
      bankAccount?: string;
      accountHolder?: string;
    } | null = null;
    try {
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) loadedBank = JSON.parse(raw);
    } catch (e) {
      console.warn('[PassengerTrips] Error loading saved bank:', e);
    }

    if (loadedBank && loadedBank.bankAccount) {
      setRefundBankName(loadedBank.bankName || 'Vietcombank');
      setRefundBankAccount(loadedBank.bankAccount);
      setRefundAccountHolder(
        (loadedBank.accountHolder || user?.fullname || '').toUpperCase(),
      );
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
      cancelTarget.trip?.targetArrivalTime,
      cancelTarget.trip?.isFrozen,
    );

    const hasCompletedPayment = cancelTarget.payment?.status === 'COMPLETED';
    if (currentRefundPreview.percent > 0 && hasCompletedPayment) {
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
      const res = await tripService.cancelBooking(
        cancelTarget.id,
        selectedReason,
        {
          bankName: refundBankName.trim() || 'Vietcombank',
          bankAccount: refundBankAccount.trim(),
          accountHolder: refundAccountHolder.trim().toUpperCase(),
        },
      );
      const refundPct = res?.refundPercent ?? 0;
      const refundAmt = Number(res?.refundAmount ?? 0);

      const storageKey = `smartride_saved_refund_bank_${user?.id || 'default'}`;
      if (saveBankForNextTime && refundBankAccount.trim()) {
        await AsyncStorage.setItem(
          storageKey,
          JSON.stringify({
            bankName: refundBankName.trim() || 'Vietcombank',
            bankAccount: refundBankAccount.trim(),
            accountHolder: refundAccountHolder.trim().toUpperCase(),
          }),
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
        text2:
          typeof backendMsg === 'string' ? backendMsg : 'Vui lòng thử lại sau',
      });
    }
  };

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
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const submitRating = async () => {
    if (!ratingTarget) return;
    setIsSubmittingRating(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const isEditing = Boolean(ratingTarget.review);

    try {
      const tagText = selectedTags.length > 0 ? selectedTags.join(', ') : '';
      const finalComment = [tagText, ratingComment.trim()]
        .filter(Boolean)
        .join('. ');

      const res = await bookingService.createRating(
        ratingTarget.id,
        selectedRating,
        finalComment || undefined,
      );

      setBookings((prev) =>
        prev.map((item) =>
          item.id === ratingTarget.id
            ? {
                ...item,
                review: res || {
                  rating: selectedRating,
                  comment: finalComment,
                },
              }
            : item,
        ),
      );

      Toast.show({
        type: 'success',
        text1: isEditing
          ? 'Cập nhật đánh giá thành công'
          : 'Đánh giá chuyến đi thành công',
        text2: `Cảm ơn bạn đã đánh giá ${selectedRating} sao cho tài xế!`,
      });

      setRatingTarget(null);
    } catch (err: any) {
      const backendMsg =
        err?.response?.data?.message ||
        err?.message ||
        'Không thể lưu đánh giá';
      Toast.show({
        type: 'error',
        text1: isEditing ? 'Cập nhật thất bại' : 'Gửi đánh giá thất bại',
        text2:
          typeof backendMsg === 'string' ? backendMsg : 'Vui lòng thử lại sau',
      });
    } finally {
      setIsSubmittingRating(false);
    }
  };

  const filteredBookings =
    activeTab === 'HISTORY' ? historyBookings : upcomingBookings;

  const refundPreview = cancelTarget
    ? computeExpectedRefund(
        Number(cancelTarget.totalPrice || 0),
        cancelTarget.trip?.departureTime,
        cancelTarget.trip?.status,
        cancelTarget.trip?.targetArrivalTime,
        cancelTarget.trip?.isFrozen,
      )
    : null;

  const handleResumePendingPayment = async (b: any) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setPayingBookingId(b.id);
    try {
      const payRes = await paymentService.createBookingPaymentLink(b.id);
      if (payRes?.checkoutUrl) {
        await WebBrowser.openBrowserAsync(payRes.checkoutUrl);
      }
      if (payRes?.orderCode) {
        const statusRes = await paymentService.checkBookingPaymentStatus(
          payRes.orderCode,
        );
        if (statusRes?.status === 'PAID') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          Toast.show({
            type: 'success',
            text1: 'Thanh toán thành công! 🎉',
            text2: `Vé #SR-${String(b.id).padStart(4, '0')} đã được xác nhận.`,
          });
        }
      }
      await loadBookings(true);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Không thể mở trang thanh toán VietQR';
      Toast.show({
        type: 'error',
        text1: 'Không thể thanh toán',
        text2: typeof msg === 'string' ? msg : 'Vui lòng thử lại sau',
      });
      await loadBookings(true);
    } finally {
      setPayingBookingId(null);
    }
  };

  const openTrackingScreen = (b: any) => {
    Haptics.selectionAsync();
    router.push({
      pathname: '/(passenger)/trips/live-tracking' as any,
      params: {
        bookingId: String(b.id),
        tripId: String(b.trip?.id || b.tripId || 1),
      },
    });
  };

  return (
    <View style={styles.screen}>
      {/* ─── Header Gradient bo góc đồng bộ SmartRide ─── */}
      <LinearGradient
        colors={['#009EFD', '#2AF598']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.headerGradient,
          { paddingTop: insets.top + Spacing.sm },
        ]}
      >
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Chuyến của tôi</Text>
            <Text style={styles.headerSub}>Vé điện tử & lịch trình đã đặt</Text>
          </View>
          <Pressable
            onPress={() => router.push('/(passenger)/(home)/search' as any)}
            style={styles.findTripBtn}
          >
            <MagnifyingGlass size={15} color="#065F46" weight="bold" />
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
            style={[
              styles.tabBtn,
              activeTab === 'UPCOMING' && styles.tabBtnActive,
            ]}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === 'UPCOMING' && styles.tabTextActive,
              ]}
            >
              Sắp tới ({upcomingBookings.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              setActiveTab('HISTORY');
            }}
            style={[
              styles.tabBtn,
              activeTab === 'HISTORY' && styles.tabBtnActive,
            ]}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === 'HISTORY' && styles.tabTextActive,
              ]}
            >
              Lịch sử ({historyBookings.length})
            </Text>
          </Pressable>
        </View>
      </LinearGradient>

      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={BRAND_COLOR} />
          <Text style={styles.loadingText}>Đang tải vé điện tử của bạn...</Text>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: insets.bottom + 100 },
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
          {filteredBookings.length === 0 ? (
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconCircle}>
                <Compass size={44} color={BRAND_COLOR} weight="duotone" />
              </View>
              <Text style={styles.emptyTitle}>
                {activeTab === 'UPCOMING'
                  ? 'Chưa có vé sắp tới'
                  : 'Chưa có lịch sử chuyến đi'}
              </Text>
              <Text style={styles.emptySub}>
                {activeTab === 'UPCOMING'
                  ? 'Đặt chuyến xe ghép liên tỉnh để nhận vé điện tử và theo dõi hành trình ngay tại đây.'
                  : 'Các chuyến đi đã hoàn thành hoặc đã huỷ sẽ được lưu lại tại đây.'}
              </Text>
              {activeTab === 'UPCOMING' && (
                <Pressable
                  onPress={() =>
                    router.push('/(passenger)/(home)/search' as any)
                  }
                  style={styles.emptyActionBtn}
                >
                  <Text style={styles.emptyActionText}>Tìm chuyến ngay</Text>
                </Pressable>
              )}
            </View>
          ) : (
            filteredBookings.map((b) => {
              const driverName =
                b.trip?.driver?.user?.fullname || 'Tài xế SmartRide';
              const vehicle = b.trip?.vehicle;
              const vehicleModel = vehicle
                ? `${vehicle.brand} ${vehicle.model}`.trim()
                : 'Xe hợp đồng';
              const licensePlate = vehicle?.licensePlate || 'Đang cập nhật';

              const isCancelled =
                b.status === 'CANCELLED' || b.status === 'NO_SHOW';
              const isNoShow = b.status === 'NO_SHOW';
              const isCompleted =
                b.status === 'COMPLETED' ||
                b.status === 'DROPPED_OFF' ||
                b.trip?.status === 'COMPLETED';
              const isPendingPayment =
                !isCancelled &&
                !isCompleted &&
                b.status === 'PENDING' &&
                b.payment?.status !== 'COMPLETED';
              const isPickedUp =
                !isCancelled &&
                !isCompleted &&
                (b.status === 'PICKED_UP' || b.status === 'IN_TRANSIT');
              const isFrozen = Boolean(
                b.trip?.isFrozen || b.promisedPickupTime,
              );
              const isLiveTrackingActive =
                !isCancelled &&
                !isCompleted &&
                !isPendingPayment &&
                (b.trip?.status === 'IN_PROGRESS' || isPickedUp);

              // Thời gian đón & giờ cam kết đến đích
              const baseEtaIso =
                b.promisedPickupTime ||
                b.estimatedPickupTime ||
                b.trip?.departureTime;
              const baseEtaMs = baseEtaIso
                ? new Date(baseEtaIso).getTime()
                : Date.now();
              const winStartIso =
                b.pickupWindowStart ||
                new Date(baseEtaMs - 10 * 60 * 1000).toISOString();
              const winEndIso =
                b.pickupWindowEnd ||
                new Date(
                  baseEtaMs + (isFrozen ? 10 : 15) * 60 * 1000,
                ).toISOString();

              const windowRangeStr = `${formatHHMM(winStartIso)} – ${formatHHMM(winEndIso)}`;
              const promisedTimeStr = formatHHMM(
                b.promisedPickupTime || baseEtaIso,
              );
              const dateStr = formatVNDate(
                b.trip?.targetArrivalTime || baseEtaIso,
              );
              const targetArrivalIso =
                b.trip?.targetArrivalTime ||
                b.estimatedDropoffTime ||
                b.trip?.estimatedArrival;
              const targetArrivalStr = formatHHMM(targetArrivalIso);

              // Phối màu phần đầu tấm vé theo trạng thái
              const ticketHeaderColors: [string, string] = isCancelled
                ? ['#991B1B', '#DC2626']
                : isPendingPayment
                ? ['#D97706', '#F59E0B']
                : isCompleted
                ? ['#334155', '#475569']
                : isPickedUp
                ? ['#047857', '#10B981']
                : isLiveTrackingActive
                ? ['#009EFD', '#00C896']
                : isFrozen
                ? ['#00796B', '#00B37E']
                : ['#0284C7', '#0EA5A4'];

              const statusLabel = isNoShow
                ? 'Vắng mặt'
                : isCancelled
                ? 'Đã huỷ'
                : isPendingPayment
                ? 'Chờ thanh toán'
                : isCompleted
                ? 'Hoàn thành'
                : isPickedUp
                ? 'Đã lên xe'
                : isLiveTrackingActive
                ? 'Xe đang đến đón'
                : isFrozen
                ? 'Đã chốt giờ đón'
                : 'Đã xác nhận';

              return (
                <View key={b.id} style={styles.ticketOuter}>
                  <View style={styles.ticketCard}>
                    {/* ── 1. Phần đầu tấm vé (Gradient Header Band) ── */}
                    <LinearGradient
                      colors={ticketHeaderColors}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.ticketBand}
                    >
                      {/* Họa tiết vòng sáng tinh tế tạo chiều sâu lớp nền */}
                      <View
                        style={styles.bandWatermarkCircle}
                        pointerEvents="none"
                      />
                      <View style={styles.bandLeft}>
                        <View style={styles.ticketCodeRow}>
                          <Ticket size={15} color="#FFFFFF" weight="fill" />
                          <Text style={styles.ticketCodeText}>
                            SR-{String(b.id).padStart(4, '0')}
                          </Text>
                        </View>
                        <Text style={styles.ticketDateText}>{dateStr}</Text>
                      </View>

                      <View style={styles.ticketStatusPill}>
                        {isLiveTrackingActive && !isPickedUp && (
                          <View style={styles.liveDotWhite} />
                        )}
                        <Text style={styles.ticketStatusText}>
                          {statusLabel}
                        </Text>
                      </View>
                    </LinearGradient>

                    {/* ── 2. Phần thân tấm vé ── */}
                    <View style={styles.ticketBody}>
                      {/* Khối thời gian boarding-pass: Đón khách | Cam kết đến đích */}
                      {!isCancelled && (
                        <View
                          style={[
                            styles.scheduleStrip,
                            isPickedUp
                              ? styles.scheduleStripPickedUp
                              : isFrozen
                              ? styles.scheduleStripFrozen
                              : styles.scheduleStripPending,
                          ]}
                        >
                          <View style={styles.scheduleColLeft}>
                            <Text
                              style={[
                                styles.scheduleLabel,
                                isFrozen || isPickedUp
                                  ? styles.scheduleLabelEmerald
                                  : styles.scheduleLabelAmber,
                              ]}
                            >
                              {isPickedUp
                                ? 'ĐÃ LÊN XE'
                                : isFrozen
                                ? 'KHUNG GIỜ ĐÓN CAM KẾT'
                                : 'ĐÓN DỰ KIẾN'}
                            </Text>
                            <Text style={styles.scheduleTimeBig}>
                              {isPickedUp
                                ? promisedTimeStr
                                : isFrozen
                                ? windowRangeStr
                                : `~${windowRangeStr}`}
                            </Text>
                            <View style={styles.scheduleSubRow}>
                              <Clock
                                size={11}
                                color={
                                  isFrozen || isPickedUp
                                    ? '#047857'
                                    : '#B45309'
                                }
                                weight="bold"
                              />
                              <Text
                                style={[
                                  styles.scheduleSubText,
                                  isFrozen || isPickedUp
                                    ? styles.scheduleSubEmerald
                                    : styles.scheduleSubAmber,
                                ]}
                              >
                                {isPickedUp
                                  ? 'Xe đang di chuyển đến đích'
                                  : isFrozen
                                  ? `Dự kiến đón lúc ${promisedTimeStr}`
                                  : 'Chốt giờ chính xác trước 24h'}
                              </Text>
                            </View>
                          </View>

                          <View style={styles.scheduleVertDivider} />

                          <View style={styles.scheduleColRight}>
                            <Text style={styles.scheduleLabelRight}>
                              CAM KẾT ĐẾN
                            </Text>
                            <Text style={styles.scheduleArrivalBig}>
                              {targetArrivalStr}
                            </Text>
                            <Text style={styles.scheduleArrivalSub}>
                              Đúng giờ đích
                            </Text>
                          </View>
                        </View>
                      )}

                      {/* Lộ trình điểm đón -> điểm trả tinh gọn (đồng bộ Đón/Trả dọc tuyến & Trạm Xăng) */}
                      {(() => {
                        const pickupParsed = parseEnRouteAddress(
                          b.pickupAddress || b.trip?.originAddress,
                          { mode: b.pickupMode, forDriver: false },
                        );
                        const dropoffParsed = parseEnRouteAddress(
                          b.dropoffAddress || b.trip?.destinationAddress,
                          { mode: b.dropoffMode, forDriver: false },
                        );
                        return (
                          <View style={styles.routeBlock}>
                            <View style={styles.routeRow}>
                              <View style={styles.routeRail}>
                                <View style={styles.dotPickup} />
                                <View style={styles.routeConnector} />
                              </View>
                              <View style={styles.routeTextCol}>
                                <View style={styles.routeCaptionRow}>
                                  <Text style={styles.routeCaption}>ĐIỂM ĐÓN</Text>
                                  {pickupParsed.isEnRoute && (
                                    <View style={styles.enRouteMiniBadge}>
                                      <Text style={styles.enRouteMiniBadgeText}>
                                        {pickupParsed.isGasStation
                                          ? '⛽ Trạm xăng dọc tuyến'
                                          : '📍 Đón dọc tuyến'}
                                      </Text>
                                    </View>
                                  )}
                                </View>
                                <Text style={styles.routeAddr} numberOfLines={2}>
                                  {pickupParsed.cleanAddress}
                                </Text>
                                {pickupParsed.walkNote && (
                                  <Text style={styles.routeWalkHint}>
                                    {pickupParsed.walkNote} ra điểm hẹn
                                  </Text>
                                )}
                              </View>
                            </View>

                            <View style={styles.routeRow}>
                              <View style={styles.routeRail}>
                                <View style={styles.dotDropoff} />
                              </View>
                              <View style={styles.routeTextCol}>
                                <View style={styles.routeCaptionRow}>
                                  <Text style={styles.routeCaption}>ĐIỂM TRẢ</Text>
                                  {dropoffParsed.isEnRoute && (
                                    <View style={styles.enRouteMiniBadge}>
                                      <Text style={styles.enRouteMiniBadgeText}>
                                        {dropoffParsed.isGasStation
                                          ? '⛽ Trạm xăng dọc tuyến'
                                          : '📍 Trả dọc tuyến'}
                                      </Text>
                                    </View>
                                  )}
                                </View>
                                <Text style={styles.routeAddr} numberOfLines={2}>
                                  {dropoffParsed.cleanAddress}
                                </Text>
                                {dropoffParsed.walkNote && (
                                  <Text style={styles.routeWalkHint}>
                                    {dropoffParsed.walkNote} về điểm đến
                                  </Text>
                                )}
                              </View>
                            </View>
                          </View>
                        );
                      })()}

                      {/* Thông tin Tài xế & Biển số xe (tinh gọn — bỏ nút gọi & nhắn tin) */}
                      <View style={styles.driverStrip}>
                        <View style={styles.driverAvatar}>
                          <Text style={styles.driverInitial}>
                            {driverName.charAt(0).toUpperCase()}
                          </Text>
                        </View>

                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={styles.driverNameRow}>
                            <Text
                              style={styles.driverName}
                              numberOfLines={1}
                            >
                              {driverName}
                            </Text>
                            <ShieldCheck
                              size={14}
                              color="#059669"
                              weight="fill"
                            />
                          </View>
                          <View style={styles.vehicleModelRow}>
                            <Car
                              size={13}
                              color="#64748B"
                              weight="duotone"
                            />
                            <Text
                              style={styles.vehicleModelText}
                              numberOfLines={1}
                            >
                              {vehicleModel}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.plateChip}>
                          <Text style={styles.plateChipText}>
                            {licensePlate}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {/* ── 3. Rãnh xé vé (Perforated Tear-line với 2 khuyết tròn 2 bên) ── */}
                    <View style={styles.tearLineRow}>
                      <View style={styles.notchLeft} />
                      <View style={styles.dashedDivider} />
                      <View style={styles.notchRight} />
                    </View>

                    {/* ── 4. Cuống vé (Số ghế, Giá vé & Thao tác) ── */}
                    <View style={styles.ticketStub}>
                      <View style={styles.stubMetaRow}>
                        <View style={styles.stubSeatsWrap}>
                          <Users
                            size={14}
                            color="#475569"
                            weight="bold"
                          />
                          <Text style={styles.stubSeatsText}>
                            {b.passengerCount || 1} ghế
                          </Text>
                          {!isCancelled && (
                            isPendingPayment ? (
                              <View style={styles.pendingPayChip}>
                                <Clock
                                  size={11}
                                  color="#B45309"
                                  weight="bold"
                                />
                                <Text style={styles.pendingPayChipText}>
                                  {formatHoldRemainingLabel(b.createdAt, 10)}
                                </Text>
                              </View>
                            ) : (
                              <View style={styles.paidChip}>
                                <CheckCircle
                                  size={11}
                                  color="#059669"
                                  weight="fill"
                                />
                                <Text style={styles.paidChipText}>
                                  Đã thanh toán
                                </Text>
                              </View>
                            )
                          )}
                        </View>

                        <Text style={styles.stubPrice}>
                          {formatCurrency(b.totalPrice)}
                        </Text>
                      </View>

                      {/* Nút thao tác dưới cuống vé */}
                      {!isCancelled && !isCompleted && (
                        <View style={styles.stubActionsRow}>
                          {isPendingPayment ? (
                            <Pressable
                              onPress={() => handleResumePendingPayment(b)}
                              disabled={payingBookingId === b.id}
                              style={{ flex: 1 }}
                            >
                              <LinearGradient
                                colors={['#D97706', '#F59E0B']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 0 }}
                                style={styles.trackBtnPrimary}
                              >
                                {payingBookingId === b.id ? (
                                  <ActivityIndicator
                                    size="small"
                                    color="#FFFFFF"
                                  />
                                ) : (
                                  <>
                                    <Text style={styles.trackBtnPrimaryText}>
                                      Thanh toán ngay
                                    </Text>
                                    <ArrowRight
                                      size={15}
                                      color="#FFFFFF"
                                      weight="bold"
                                    />
                                  </>
                                )}
                              </LinearGradient>
                            </Pressable>
                          ) : (
                            <Pressable
                              onPress={() => openTrackingScreen(b)}
                              style={{ flex: 1 }}
                            >
                              {isLiveTrackingActive ? (
                                <LinearGradient
                                  colors={
                                    isPickedUp
                                      ? ['#059669', '#10B981']
                                      : ['#009EFD', '#00C896']
                                  }
                                  start={{ x: 0, y: 0 }}
                                  end={{ x: 1, y: 0 }}
                                  style={styles.trackBtnPrimary}
                                >
                                  <NavigationArrow
                                    size={15}
                                    color="#FFFFFF"
                                    weight="fill"
                                  />
                                  <Text style={styles.trackBtnPrimaryText}>
                                    {isPickedUp
                                      ? 'Đã lên xe • Xem hành trình'
                                      : 'Theo dõi xe đang đến đón'}
                                  </Text>
                                  <ArrowRight
                                    size={15}
                                    color="#FFFFFF"
                                    weight="bold"
                                  />
                                </LinearGradient>
                              ) : (
                                <View style={styles.trackBtnSecondary}>
                                  <NavigationArrow
                                    size={15}
                                    color="#047857"
                                    weight="fill"
                                  />
                                  <Text style={styles.trackBtnSecondaryText}>
                                    Theo dõi chuyến đi
                                  </Text>
                                  <ArrowRight
                                    size={14}
                                    color="#047857"
                                    weight="bold"
                                  />
                                </View>
                              )}
                            </Pressable>
                          )}

                          {!isLiveTrackingActive && (
                            <Pressable
                              onPress={() => openCancelDialog(b)}
                              style={styles.cancelBtn}
                            >
                              <XCircle
                                size={15}
                                color={Colors.error.main}
                                weight="bold"
                              />
                              <Text style={styles.cancelBtnText}>Huỷ vé</Text>
                            </Pressable>
                          )}
                        </View>
                      )}

                      {isCompleted && !isCancelled && (
                        <View style={styles.stubActionsRow}>
                          {b.review ? (
                            <Pressable
                              onPress={() => openRatingDialog(b)}
                              style={styles.ratedBadge}
                              hitSlop={6}
                            >
                              <Star
                                size={14}
                                color="#D97706"
                                weight="fill"
                              />
                              <Text style={styles.ratedBadgeText}>
                                Đã đánh giá {b.review.rating}★ • Chỉnh sửa
                              </Text>
                            </Pressable>
                          ) : (
                            <Pressable
                              onPress={() => openRatingDialog(b)}
                              style={styles.ratingBtn}
                              hitSlop={6}
                            >
                              <Star
                                size={14}
                                color="#D97706"
                                weight="fill"
                              />
                              <Text style={styles.ratingBtnText}>
                                Đánh giá tài xế
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      )}
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      {/* ─── Modal xác nhận Huỷ vé kèm chính sách hoàn tiền (Trước 24h: 100%, Trong 24h: 0%) ─── */}
      {/* ─── Modal Huỷ vé (Bottom Sheet gọn gàng) ─── */}
      <Modal
        visible={Boolean(cancelTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => !isCancelling && setCancelTarget(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.cancelSheetOverlay}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => !isCancelling && setCancelTarget(null)}
          />

          <View
            style={[
              styles.cancelSheetCard,
              { paddingBottom: Math.max(insets.bottom, 16) },
            ]}
          >
            <View style={styles.cancelSheetHandle} />

            {/* ── Header gọn 1 dòng ── */}
            <View style={styles.cancelHeaderRow}>
              <View
                style={[
                  styles.cancelHeaderIcon,
                  refundPreview?.percent === 0
                    ? { backgroundColor: '#FEE2E2' }
                    : { backgroundColor: '#D1FAE5' },
                ]}
              >
                {refundPreview?.percent === 0 ? (
                  <WarningCircle size={20} color="#DC2626" weight="fill" />
                ) : (
                  <CheckCircle size={20} color="#059669" weight="fill" />
                )}
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.cancelSheetTitle} numberOfLines={1}>
                  Huỷ vé #SR-
                  {cancelTarget ? String(cancelTarget.id).padStart(4, '0') : ''}
                </Text>
                {refundPreview && (
                  <Text style={styles.cancelSheetSub} numberOfLines={1}>
                    {refundPreview.hoursLeft !== undefined
                      ? `Còn ${refundPreview.hoursLeft} tiếng trước giờ đến cam kết`
                      : refundPreview.ruleLabel}
                  </Text>
                )}
              </View>

              <Pressable
                onPress={() => !isCancelling && setCancelTarget(null)}
                hitSlop={8}
                style={styles.cancelCloseBtn}
              >
                <X size={17} color="#64748B" weight="bold" />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              bounces={false}
              style={{ width: '100%' }}
              contentContainerStyle={styles.cancelSheetScroll}
            >
              {/* ── Khối tóm tắt hoàn tiền tinh gọn ── */}
              {refundPreview && (
                <View
                  style={[
                    styles.refundCompactCard,
                    refundPreview.percent === 0
                      ? styles.refundCompactCardZero
                      : styles.refundCompactCardFull,
                  ]}
                >
                  <View style={styles.refundCompactTop}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        style={[
                          styles.refundCompactTitle,
                          refundPreview.percent === 0
                            ? { color: '#991B1B' }
                            : { color: '#065F46' },
                        ]}
                      >
                        {refundPreview.percent > 0
                          ? 'Hoàn tiền 100%'
                          : 'Không áp dụng hoàn tiền'}
                      </Text>
                      <Text
                        style={[
                          styles.refundCompactHint,
                          refundPreview.percent === 0
                            ? { color: '#B91C1C' }
                            : { color: '#047857' },
                        ]}
                      >
                        {refundPreview.percent > 0
                          ? 'Huỷ trước mốc chốt lịch 24 tiếng'
                          : 'Huỷ trong vòng dưới 24 tiếng trước giờ đến cam kết'}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.refundAmountBadge,
                        refundPreview.percent === 0
                          ? { backgroundColor: '#FEE2E2' }
                          : { backgroundColor: '#D1FAE5' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.refundAmountBadgeText,
                          refundPreview.percent === 0
                            ? { color: '#DC2626' }
                            : { color: '#047857' },
                        ]}
                      >
                        {refundPreview.amount.toLocaleString('vi-VN')} đ
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.refundPolicyFootnote,
                      refundPreview.percent === 0
                        ? { borderTopColor: '#FECACA' }
                        : { borderTopColor: '#A7F3D0' },
                    ]}
                  >
                    <Text style={styles.refundPolicyFootnoteText}>
                      Quy định: <Text style={{ fontFamily: FontFamily.bold, color: '#047857' }}>≥ 24h hoàn 100%</Text>
                      {'  ·  '}
                      <Text style={{ fontFamily: FontFamily.bold, color: '#DC2626' }}>&lt; 24h không hoàn</Text>
                    </Text>
                  </View>
                </View>
              )}

              {/* ── Form tài khoản hoàn tiền (chỉ hiện khi hoàn > 0% và vé đã thanh toán) ── */}
              {refundPreview &&
                refundPreview.percent > 0 &&
                cancelTarget?.payment?.status === 'COMPLETED' && (
                <View style={styles.bankFormWrapper}>
                  <View style={styles.bankHeadingRow}>
                    <Text style={styles.bankFormHeading}>
                      Tài khoản nhận tiền hoàn
                    </Text>
                    {hasLoadedSavedBank && (
                      <View style={styles.savedBankPill}>
                        <CheckCircle size={11} color="#059669" weight="fill" />
                        <Text style={styles.savedBankPillText}>Đã tự điền</Text>
                      </View>
                    )}
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ marginBottom: 8, maxHeight: 34 }}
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
                            refundBankName === bName &&
                              styles.bankChipTextSelected,
                          ]}
                        >
                          {bName}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>

                  <TextInput
                    style={styles.bankInput}
                    placeholder="Số tài khoản ngân hàng *"
                    placeholderTextColor="#94A3B8"
                    keyboardType="numeric"
                    value={refundBankAccount}
                    onChangeText={setRefundBankAccount}
                  />

                  <TextInput
                    style={[styles.bankInput, { marginTop: 6 }]}
                    placeholder="Tên chủ tài khoản (IN HOA KHÔNG DẤU) *"
                    placeholderTextColor="#94A3B8"
                    autoCapitalize="characters"
                    value={refundAccountHolder}
                    onChangeText={setRefundAccountHolder}
                  />

                  <Pressable
                    onPress={() => {
                      Haptics.selectionAsync();
                      setSaveBankForNextTime(!saveBankForNextTime);
                    }}
                    style={styles.saveBankCheckboxRow}
                  >
                    <View
                      style={[
                        styles.saveBankCheckbox,
                        saveBankForNextTime && styles.saveBankCheckboxChecked,
                      ]}
                    >
                      {saveBankForNextTime && (
                        <Check size={11} color="#FFFFFF" weight="bold" />
                      )}
                    </View>
                    <Text style={styles.saveBankCheckboxText}>
                      Lưu tài khoản này cho lần sau
                    </Text>
                  </Pressable>
                </View>
              )}

              {/* ── Lý do huỷ chuyến gọn gàng ── */}
              <View style={styles.reasonsWrapper}>
                <Text style={styles.reasonsHeading}>Lý do huỷ chuyến</Text>
                {CANCEL_REASONS.map((reason) => {
                  const selected = selectedReason === reason;
                  return (
                    <Pressable
                      key={reason}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setSelectedReason(reason);
                      }}
                      style={[
                        styles.reasonOption,
                        selected && styles.reasonOptionSelected,
                      ]}
                    >
                      <CheckCircle
                        size={17}
                        color={selected ? '#059669' : '#CBD5E1'}
                        weight={selected ? 'fill' : 'regular'}
                      />
                      <Text
                        style={[
                          styles.reasonOptionText,
                          selected && styles.reasonOptionTextSelected,
                        ]}
                        numberOfLines={1}
                      >
                        {reason}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            {/* ── Thanh nút hành động cố định dưới đáy ── */}
            <View style={styles.modalActionRow}>
              <Pressable
                onPress={() => setCancelTarget(null)}
                disabled={isCancelling}
                style={({ pressed }) => [
                  styles.modalKeepBtn,
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Text style={styles.modalKeepBtnText}>Giữ lại vé</Text>
              </Pressable>

              <Pressable
                onPress={confirmCancelBooking}
                disabled={isCancelling}
                style={({ pressed }) => [
                  styles.modalConfirmCancelBtn,
                  isCancelling && { opacity: 0.7 },
                  pressed && { opacity: 0.9 },
                ]}
              >
                {isCancelling ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalConfirmCancelText}>
                    Xác nhận huỷ vé
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ─── Modal Đánh giá tài xế ─── */}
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

          <View
            style={[
              styles.ratingModalCard,
              { paddingBottom: Math.max(insets.bottom, 16) },
            ]}
          >
            <View style={styles.ratingModalHeader}>
              <View>
                <Text style={styles.ratingModalTitle}>
                  {ratingTarget?.review
                    ? 'Xem & Chỉnh sửa đánh giá'
                    : 'Đánh giá tài xế'}
                </Text>
                <Text style={styles.ratingModalSubtitle}>
                  Chuyến #SR-
                  {ratingTarget ? String(ratingTarget.id).padStart(4, '0') : ''}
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
              {ratingTarget && (
                <View style={styles.ratingDriverBox}>
                  <View style={styles.ratingDriverAvatar}>
                    <Text style={styles.ratingDriverAvatarText}>
                      {(ratingTarget.trip?.driver?.user?.fullname || 'T')
                        .charAt(0)
                        .toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ratingDriverName} numberOfLines={1}>
                      {ratingTarget.trip?.driver?.user?.fullname ||
                        'Tài xế SmartRide'}
                    </Text>
                    <Text style={styles.ratingVehicleInfo} numberOfLines={1}>
                      {ratingTarget.trip?.vehicle?.brand || ''}{' '}
                      {ratingTarget.trip?.vehicle?.model || 'Xe hợp đồng'} •{' '}
                      {ratingTarget.trip?.vehicle?.licensePlate || ''}
                    </Text>
                  </View>
                </View>
              )}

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

              <View style={styles.quickTagsWrapper}>
                <Text style={styles.quickTagsHeading}>
                  Chọn nhanh nhận xét:
                </Text>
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

              <View style={styles.commentInputWrapper}>
                <Text style={styles.quickTagsHeading}>
                  Ý kiến đóng góp (tuỳ chọn):
                </Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: SCREEN_BG,
  },
  headerGradient: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 16,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    shadowColor: '#005F73',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 6,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    gap: 12,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  headerSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.88)',
    marginTop: 2,
  },
  findTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radius.full,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  findTripText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#065F46',
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 14,
    padding: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 10,
  },
  tabBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  tabText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.92)',
  },
  tabTextActive: {
    fontFamily: FontFamily.bold,
    color: '#065F46',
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
    paddingHorizontal: Spacing.base,
    paddingTop: 16,
    gap: 16,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#E6F9F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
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
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: Radius.full,
  },
  emptyActionText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: '#FFFFFF',
  },

  /* ─── Tấm vé điện tử (E-Ticket Card) ─── */
  ticketOuter: {
    borderRadius: 20,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
  },
  ticketCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  ticketBand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    position: 'relative',
    overflow: 'hidden',
  },
  bandWatermarkCircle: {
    position: 'absolute',
    right: -18,
    top: -28,
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  bandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ticketCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  ticketCodeText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  ticketDateText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: 'rgba(255, 255, 255, 0.94)',
  },
  ticketStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  liveDotWhite: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  ticketStatusText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },

  ticketBody: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 14,
  },
  scheduleStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  scheduleStripPending: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  scheduleStripFrozen: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  scheduleStripPickedUp: {
    backgroundColor: '#ECFDF5',
    borderColor: '#6EE7B7',
  },
  scheduleColLeft: {
    flex: 1.45,
    paddingRight: 10,
  },
  scheduleLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    letterSpacing: 0.4,
  },
  scheduleLabelEmerald: {
    color: '#047857',
  },
  scheduleLabelAmber: {
    color: '#B45309',
  },
  scheduleTimeBig: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: '#0F172A',
    marginTop: 2,
    letterSpacing: -0.2,
  },
  scheduleSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  scheduleSubText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    flexShrink: 1,
  },
  scheduleSubEmerald: {
    color: '#047857',
  },
  scheduleSubAmber: {
    color: '#B45309',
  },
  scheduleVertDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: 'rgba(15, 23, 42, 0.1)',
    marginVertical: 2,
  },
  scheduleColRight: {
    flex: 0.85,
    alignItems: 'flex-end',
    paddingLeft: 10,
  },
  scheduleLabelRight: {
    fontFamily: FontFamily.bold,
    fontSize: 9.5,
    color: '#64748B',
    letterSpacing: 0.4,
  },
  scheduleArrivalBig: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: '#059669',
    marginTop: 1,
  },
  scheduleArrivalSub: {
    fontFamily: FontFamily.medium,
    fontSize: 10.5,
    color: '#64748B',
  },

  routeBlock: {
    gap: 2,
    paddingHorizontal: 2,
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  routeRail: {
    width: 14,
    alignItems: 'center',
    paddingTop: 5,
  },
  dotPickup: {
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
    minHeight: 20,
    backgroundColor: '#CBD5E1',
    marginVertical: 3,
  },
  dotDropoff: {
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
    fontSize: 10,
    color: '#94A3B8',
    letterSpacing: 0.4,
  },
  routeCaptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  enRouteMiniBadge: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  enRouteMiniBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#5B21B6',
  },
  routeWalkHint: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#6D28D9',
    marginTop: 2,
  },
  routeAddr: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: '#0F172A',
    marginTop: 1,
    lineHeight: 18,
  },

  /* Thông tin Tài xế & Biển số xe (tinh gọn) */
  driverStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  driverAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverInitial: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#1E293B',
  },
  driverNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  driverName: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
    flexShrink: 1,
  },
  vehicleModelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  vehicleModelText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#64748B',
    flexShrink: 1,
  },
  plateChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#334155',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexShrink: 0,
  },
  plateChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#0F172A',
    letterSpacing: 0.4,
  },

  /* Rãnh xé vé 2 bên (Ticket Perforation) */
  tearLineRow: {
    height: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    position: 'relative',
  },
  notchLeft: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: SCREEN_BG,
    marginLeft: -10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dashedDivider: {
    flex: 1,
    height: 1,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    marginHorizontal: 6,
  },
  notchRight: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: SCREEN_BG,
    marginRight: -10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },

  /* Cuống vé */
  ticketStub: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 14,
    gap: 11,
  },
  stubMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stubSeatsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stubSeatsText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: '#475569',
  },
  paidChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  paidChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10.5,
    color: '#059669',
  },
  pendingPayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  pendingPayChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10.5,
    color: '#B45309',
  },
  stubPrice: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: '#0F172A',
  },
  stubActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  trackBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  trackBtnPrimaryText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  trackBtnSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  trackBtnSecondaryText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#047857',
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  cancelBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: Colors.error.main,
  },
  ratingBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  ratingBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#B45309',
  },
  ratedBadge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  ratedBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#B45309',
  },

  /* ─── Modals (Cancel Bottom Sheet & Rating) ─── */
  cancelSheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  cancelSheetCard: {
    width: '100%',
    maxHeight: '82%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: Spacing.lg,
    paddingTop: 10,
    ...Shadows.md,
  },
  cancelSheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  cancelHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 14,
  },
  cancelHeaderIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cancelSheetTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: '#0F172A',
  },
  cancelSheetSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  cancelCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelSheetScroll: {
    gap: 12,
    paddingBottom: 12,
  },
  refundCompactCard: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 9,
  },
  refundCompactCardZero: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  refundCompactCardFull: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  refundCompactTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  refundCompactTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
  },
  refundCompactHint: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
  },
  refundAmountBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    flexShrink: 0,
  },
  refundAmountBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
  },
  refundPolicyFootnote: {
    paddingTop: 8,
    borderTopWidth: 1,
  },
  refundPolicyFootnoteText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#475569',
  },
  bankFormWrapper: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
  },
  bankHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  bankFormHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#0F172A',
  },
  savedBankPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  savedBankPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#047857',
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
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  bankChipText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#475569',
  },
  bankChipTextSelected: {
    fontFamily: FontFamily.bold,
    color: '#047857',
  },
  bankInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8.5,
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#0F172A',
  },
  saveBankCheckboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 9,
  },
  saveBankCheckbox: {
    width: 17,
    height: 17,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBankCheckboxChecked: {
    borderColor: '#059669',
    backgroundColor: '#059669',
  },
  saveBankCheckboxText: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#334155',
  },
  reasonsWrapper: {
    width: '100%',
    gap: 6,
  },
  reasonsHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#334155',
    marginBottom: 2,
  },
  reasonOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  reasonOptionSelected: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  reasonOptionText: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: '#334155',
    flex: 1,
  },
  reasonOptionTextSelected: {
    fontFamily: FontFamily.bold,
    color: '#065F46',
  },
  modalActionRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  modalKeepBtn: {
    flex: 1,
    height: 46,
    borderRadius: 13,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalKeepBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#334155',
  },
  modalConfirmCancelBtn: {
    flex: 1.25,
    height: 46,
    borderRadius: 13,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmCancelText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#FFFFFF',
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
