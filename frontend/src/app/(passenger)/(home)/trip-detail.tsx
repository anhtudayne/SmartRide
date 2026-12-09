/**
 * SmartRide — Screen 3.14: Màn chi tiết chuyến đi & Pop-up Hướng dẫn Đặt Chuyến
 *
 * Chi tiết chuyến đi được chọn từ màn kết quả 3.13:
 * - Lộ trình đón/trả với ETA range cam kết chốt trước 2 tiếng
 * - Thông tin tài xế (avatar, tên, đánh giá, số chuyến, badge xác minh)
 * - Thông tin phương tiện (mẫu xe, biển số, tiện ích)
 * - Chính sách hành lý, hủy vé & quyền lợi hành khách
 * - Bảng tính chi phí rõ ràng theo số lượng ghế
 * - Nút "Đặt Ngay" duy nhất (theo chỉ thị: "Chỉ có nút đặt chuyến thôi")
 * - POP-UP HƯỚNG DẪN SAU KHI ĐẶT:
 *   + Hướng dẫn cam kết giờ đón trước 2 tiếng
 *   + Nút dẫn trực tiếp tới tab "Chuyến Đi" (/(passenger)/trips)
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
  Image,
  ActivityIndicator,
  Modal,
  Linking,
  Alert,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import {
  ArrowLeft,
  ShieldCheck,
  Star,
  MapPin,
  Clock,
  Car,
  Suitcase,
  CheckCircle,
  Info,
  CalendarCheck,
  Sparkle,
  ArrowRight,
  House,
  WarningCircle,
  Copy,
  ArrowSquareOut,
  X,
  CreditCard,
  QrCode,
  DownloadSimple,
  DeviceMobile,
  ArrowUpRight,
  Images,
  ChatText,
  CaretRight,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { format, parseISO } from 'date-fns';
import { vi } from 'date-fns/locale';

import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { formatCurrency } from '@/utils/formatters';
import { getLuggagePolicyMeta } from '@/utils/luggagePolicy';
import { sanitizePersonName } from '@/utils/enRouteHelper';
import { tripService, TripSearchItem } from '@/services/tripService';
import { paymentService, type BookingPaymentLinkResponse } from '@/services/paymentService';
import { DriverPublicProfileModal } from '@/components/trip/DriverPublicProfileModal';

interface PaymentAppOption {
  id: string;
  name: string;
  shortName: string;
  type: 'bank' | 'wallet';
  appId?: string;
  scheme?: string;
  iconUrl: string;
  color: string;
  badge?: string;
}

const PAYMENT_APP_OPTIONS: PaymentAppOption[] = [
  {
    id: 'mb',
    name: 'MB Bank',
    shortName: 'MB',
    appId: 'mb',
    scheme: 'mbmobile://',
    iconUrl: 'https://cdn.vietqr.io/bank-app-icon/mb-android.webp',
    color: '#002D72',
    type: 'bank',
    badge: 'Auto VietQR',
  },
  {
    id: 'vcb',
    name: 'VCB Digibank',
    shortName: 'VCB',
    appId: 'vcb',
    scheme: 'vcbdigibank://',
    iconUrl: 'https://cdn.vietqr.io/bank-app-icon/vcb-android.webp',
    color: '#005A36',
    type: 'bank',
    badge: 'Auto VietQR',
  },
  {
    id: 'tcb',
    name: 'Techcombank Mobile',
    shortName: 'TCB',
    appId: 'tcb',
    scheme: 'tcb://',
    iconUrl: 'https://cdn.vietqr.io/bank-app-icon/tcb-android.webp',
    color: '#D91B24',
    type: 'bank',
    badge: 'Auto VietQR',
  },
  {
    id: 'bidv',
    name: 'BIDV SmartBanking',
    shortName: 'BIDV',
    appId: 'bidv',
    scheme: 'bidvsmartbanking://',
    iconUrl: 'https://cdn.vietqr.io/bank-app-icon/bidv-android.webp',
    color: '#02533C',
    type: 'bank',
    badge: 'Auto VietQR',
  },
  {
    id: 'icb',
    name: 'VietinBank iPay',
    shortName: 'Vietin',
    appId: 'icb',
    scheme: 'vietinbankipay://',
    iconUrl: 'https://cdn.vietqr.io/bank-app-icon/icb-android.webp',
    color: '#0065B3',
    type: 'bank',
    badge: 'Auto VietQR',
  },
  {
    id: 'acb',
    name: 'ACB ONE',
    shortName: 'ACB',
    appId: 'acb',
    scheme: 'acbone://',
    iconUrl: 'https://cdn.vietqr.io/bank-app-icon/acb-android.webp',
    color: '#00529C',
    type: 'bank',
    badge: 'Auto VietQR',
  },
  {
    id: 'tpb',
    name: 'TPBank Mobile',
    shortName: 'TPBank',
    appId: 'tpb',
    scheme: 'tpbank://',
    iconUrl: 'https://cdn.vietqr.io/bank-app-icon/tpb-android.webp',
    color: '#742D86',
    type: 'bank',
    badge: 'Auto VietQR',
  },
  {
    id: 'vpb',
    name: 'VPBank NEO',
    shortName: 'VPBank',
    appId: 'vpb',
    scheme: 'vpbankneo://',
    iconUrl: 'https://cdn.vietqr.io/bank-app-icon/vpb-android.webp',
    color: '#008542',
    type: 'bank',
    badge: 'Auto VietQR',
  },
  {
    id: 'momo',
    name: 'Ví MoMo',
    shortName: 'MoMo',
    scheme: 'momo://',
    iconUrl: 'https://cdn.haitrieu.com/wp-content/uploads/2022/10/Logo-MoMo-Square.png',
    color: '#A50064',
    type: 'wallet',
    badge: 'Ví điện tử',
  },
  {
    id: 'zalopay',
    name: 'Ví ZaloPay',
    shortName: 'ZaloPay',
    scheme: 'zalopay://',
    iconUrl: 'https://cdn.haitrieu.com/wp-content/uploads/2022/10/Logo-ZaloPay-Square.png',
    color: '#0068FF',
    type: 'wallet',
    badge: 'Ví điện tử',
  },
  {
    id: 'viettelmoney',
    name: 'Viettel Money',
    shortName: 'ViettelPay',
    scheme: 'viettelmoney://',
    iconUrl: 'https://cdn.haitrieu.com/wp-content/uploads/2022/10/Logo-Viettel-Money.png',
    color: '#EE0033',
    type: 'wallet',
    badge: 'Ví điện tử',
  },
];

export default function TripDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    tripId: string;
    tripData: string;
    seats?: string;
  }>();

  const seatsCount = parseInt(params.seats || '1', 10);

  // Parse trip item passed from SearchResults
  let trip: TripSearchItem | null = null;
  try {
    if (params.tripData) {
      trip = JSON.parse(params.tripData);
    }
  } catch (e) {
    console.error('Failed to parse tripData', e);
  }

  // Booking state
  const [isBooking, setIsBooking] = useState<boolean>(false);
  const [bookingSuccessModal, setBookingSuccessModal] = useState<boolean>(false);
  const [bookingConflictModal, setBookingConflictModal] = useState<boolean>(false);
  const [conflictReasonText, setConflictReasonText] = useState<string>(
    'Rất tiếc, chuyến này không còn đủ điều kiện đón trả phù hợp với lộ trình của bạn. Vui lòng chọn chuyến khác.',
  );
  const [bookingId, setBookingId] = useState<string>('SR-8924');
  const [confirmedPickupWindow, setConfirmedPickupWindow] = useState<string | null>(null);

  // PayOS VietQR Payment Modal State
  const [showPaymentModal, setShowPaymentModal] = useState<boolean>(false);
  const [paymentData, setPaymentData] = useState<BookingPaymentLinkResponse | null>(null);
  const [holdExpiresAtMs, setHoldExpiresAtMs] = useState<number | null>(null);
  const [holdRemainingSec, setHoldRemainingSec] = useState<number>(600);
  const [isCheckingPayment, setIsCheckingPayment] = useState<boolean>(false);
  const [isTestPaying, setIsTestPaying] = useState<boolean>(false);
  const [showDriverProfileModal, setShowDriverProfileModal] = useState<boolean>(false);
  const [isSavingQR, setIsSavingQR] = useState<boolean>(false);
  const [showAppChooser, setShowAppChooser] = useState<boolean>(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  // Đếm ngược thời hạn giữ chỗ 10 phút trong Modal PayOS VietQR
  useEffect(() => {
    if (!showPaymentModal || !holdExpiresAtMs) return;
    const updateTick = () => {
      const rem = Math.max(0, Math.floor((holdExpiresAtMs - Date.now()) / 1000));
      setHoldRemainingSec(rem);
    };
    updateTick();
    const timer = setInterval(updateTick, 1000);
    return () => clearInterval(timer);
  }, [showPaymentModal, holdExpiresAtMs]);

  // Polling PayOS VietQR status every 2.5s while showPaymentModal is open
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (showPaymentModal && paymentData?.orderCode) {
      interval = setInterval(async () => {
        try {
          const res = await paymentService.checkBookingPaymentStatus(paymentData.orderCode);
          if (res.status === 'PAID') {
            clearInterval(interval);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            setShowPaymentModal(false);
            setPaymentData(null);
            setBookingSuccessModal(true);
            Toast.show({
              type: 'success',
              text1: 'Thanh toán thành công! 🎉',
              text2: `Đã xác nhận thanh toán vé ${bookingId} qua VietQR.`,
              visibilityTime: 4000,
            });
          }
        } catch {
          // Ignore transient network errors
        }
      }, 2500);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [showPaymentModal, paymentData?.orderCode, bookingId]);

  const copyToClipboard = async (text: string, label: string) => {
    Haptics.selectionAsync();
    await Clipboard.setStringAsync(text);
    Toast.show({
      type: 'success',
      text1: `Đã sao chép ${label}`,
      text2: text,
      visibilityTime: 2000,
    });
  };

  const handleSaveQR = async () => {
    if (!paymentData) return;
    Haptics.selectionAsync();
    setIsSavingQR(true);
    try {
      const qrUrl =
        paymentData.qrImageUrl ||
        `https://api.qrserver.com/v1/create-qr-code/?data=${encodeURIComponent(
          paymentData.qrCode || '',
        )}&size=600x600`;

      const fileUri = `${FileSystem.cacheDirectory}smartride_vietqr_${paymentData.orderCode}.png`;
      const downloadRes = await FileSystem.downloadAsync(qrUrl, fileUri);

      if (downloadRes.status === 200) {
        const { status } = await MediaLibrary.requestPermissionsAsync();
        if (status === 'granted') {
          await MediaLibrary.saveToLibraryAsync(downloadRes.uri);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          Toast.show({
            type: 'success',
            text1: 'Đã lưu mã QR vào Thư viện ảnh! 📸',
            text2: 'Mở app ngân hàng -> Quét QR -> Chọn ảnh từ thư viện',
            visibilityTime: 4000,
          });
        } else {
          Toast.show({
            type: 'error',
            text1: 'Chưa cấp quyền lưu ảnh',
            text2: 'Vui lòng cho phép quyền truy cập thư viện để lưu ảnh',
          });
        }
      }
    } catch (err: any) {
      console.warn('[SaveQR] Error:', err);
      Toast.show({
        type: 'error',
        text1: 'Lỗi lưu mã QR',
        text2: err?.message || 'Không thể lưu vào thư viện ảnh',
      });
    } finally {
      setIsSavingQR(false);
    }
  };

  const handleOpenBankOrWalletApp = async (app: PaymentAppOption) => {
    if (!paymentData) return;
    Haptics.selectionAsync();

    // Tự động sao chép nội dung chuyển khoản vào Clipboard
    await Clipboard.setStringAsync(paymentData.description);
    Toast.show({
      type: 'info',
      text1: `Đã sao chép nội dung: ${paymentData.description}`,
      text2: `Đang kết nối tới ${app.name}...`,
      visibilityTime: 2500,
    });

    setShowAppChooser(false);

    // 1. Nếu là ngân hàng: Sử dụng Deeplink VietQR chuẩn tự động autofill
    if (app.type === 'bank' && app.appId) {
      const vietqrDeeplink = `https://dl.vietqr.io/pay?app=${app.appId}&ba=${paymentData.accountNumber}@${paymentData.bin || '970422'}&am=${paymentData.amount}&tn=${encodeURIComponent(paymentData.description)}&bn=${encodeURIComponent(paymentData.accountName || 'SmartRide')}`;
      try {
        await Linking.openURL(vietqrDeeplink);
        return;
      } catch (e) {
        console.warn('[VietQR] Could not open VietQR deeplink:', e);
      }
    }

    // 2. Mở theo URL Scheme trực tiếp
    if (app.scheme) {
      try {
        const canOpen = await Linking.canOpenURL(app.scheme);
        if (canOpen) {
          await Linking.openURL(app.scheme);
          return;
        }
      } catch (e) {
        console.warn('[AppChooser] Could not open app scheme:', e);
      }
    }

    Alert.alert(
      'Mở ứng dụng',
      `Không thể mở trực tiếp ứng dụng ${app.name}. Nội dung chuyển khoản đã được sao chép, bạn hãy mở app thủ công nhé!`,
      [{ text: 'Đã hiểu' }],
    );
  };

  const handleManualCheckPayment = async () => {
    if (!paymentData?.orderCode) return;
    setIsCheckingPayment(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const res = await paymentService.checkBookingPaymentStatus(paymentData.orderCode);
      if (res.status === 'PAID') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowPaymentModal(false);
        setPaymentData(null);
        setBookingSuccessModal(true);
        Toast.show({
          type: 'success',
          text1: 'Thanh toán thành công! 🎉',
          text2: `Đã xác nhận thanh toán vé ${bookingId} qua VietQR.`,
          visibilityTime: 4000,
        });
      } else {
        Toast.show({
          type: 'info',
          text1: 'Đang kiểm tra giao dịch',
          text2: 'Chưa nhận được giao dịch từ ngân hàng. Vui lòng hoàn tất chuyển khoản và thử lại sau vài giây.',
        });
      }
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Lỗi kiểm tra',
        text2: err?.message || 'Không thể kiểm tra giao dịch',
      });
    } finally {
      setIsCheckingPayment(false);
    }
  };

  const handleTestBypassPayment = async () => {
    if (!paymentData?.orderCode) return;
    setIsTestPaying(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const res = await paymentService.testConfirmBookingPayment(
        paymentData.orderCode,
        paymentData.bookingId,
      );
      if (res.status === 'PAID') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowPaymentModal(false);
        setPaymentData(null);
        setBookingSuccessModal(true);
        Toast.show({
          type: 'success',
          text1: 'Thanh toán thành công (Test)! 🎉',
          text2: `Đã ghi nhận vé ${bookingId} vào hệ thống mà không cần chuyển khoản.`,
          visibilityTime: 4000,
        });
      }
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Thanh toán Test thất bại',
        text2: err?.response?.data?.message || err?.message || 'Không thể xác nhận thanh toán test.',
      });
    } finally {
      setIsTestPaying(false);
    }
  };

  const handleOpenPayOSBrowser = async () => {
    if (!paymentData?.checkoutUrl) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await WebBrowser.openBrowserAsync(paymentData.checkoutUrl);
  };

  if (!trip) {
    return (
      <View style={[styles.centerContainer, { paddingTop: insets.top }]}>
        <Text style={styles.errorText}>Không tìm thấy thông tin chuyến đi.</Text>
        <TouchableOpacity style={styles.backButtonSimple} onPress={() => router.back()}>
          <Text style={styles.backButtonText}>Quay lại</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const formatTime = (isoString?: string) => {
    if (!isoString) return '--:--';
    try {
      return format(parseISO(isoString), 'HH:mm');
    } catch {
      return '--:--';
    }
  };

  const safeFormatDate = (dateStr?: string, fmt = "EEEE, dd 'thg' MM") => {
    if (!dateStr) return '--';
    try {
      const d = parseISO(dateStr);
      return isNaN(d.getTime()) ? '--' : format(d, fmt, { locale: vi });
    } catch {
      return '--';
    }
  };

  const formatVND = (val: number) => val.toLocaleString('vi-VN') + 'đ';
  const formatWalkDist = (meters?: number) => {
    if (!meters || meters <= 0) return '';
    return meters >= 1000
      ? `~${(meters / 1000).toFixed(1)} km`
      : `~${Math.round(meters)}m`;
  };
  const isFullDoorToDoor =
    trip.pickup.mode === 'DOOR_TO_DOOR' && trip.dropoff.mode === 'DOOR_TO_DOOR';
  const enRouteHeaderLabel =
    trip.pickup.mode === 'EN_ROUTE' && trip.dropoff.mode === 'EN_ROUTE'
      ? 'Đón & trả dọc tuyến'
      : trip.pickup.mode === 'EN_ROUTE'
      ? 'Đón dọc tuyến'
      : 'Trả dọc tuyến';

  const handleClosePaymentModal = () => {
    setShowPaymentModal(false);
    Toast.show({
      type: 'info',
      text1: 'Đang giữ chỗ tạm trong 10 phút',
      text2: 'Vào tab Chuyến đi để hoàn tất thanh toán VietQR trước khi hết hạn.',
      visibilityTime: 4500,
    });
  };

  const pickupTime = formatTime(trip.pickup.eta);
  const committedArrivalTime = formatTime(trip.targetArrivalTime || trip.dropoff.eta);
  const pickupStart = trip.pickup.etaRange ? formatTime(trip.pickup.etaRange[0]) : pickupTime;
  const pickupEnd = trip.pickup.etaRange ? formatTime(trip.pickup.etaRange[1]) : pickupTime;
  const totalCost = trip.pricePerSeat * seatsCount;

  // Ước tính giờ đón dự kiến khi giả định chuyến xe đủ khách (full chỗ)
  const estimatedFullLoadPickup = (() => {
    try {
      const baseDate = parseISO(trip.pickup.eta);
      if (isNaN(baseDate.getTime())) return pickupTime;
      const remainingSeats = Math.max(0, Number(trip.vehicle?.availableSeats ?? 0));
      if (remainingSeats === 0) return `~${pickupTime}`;
      const extraMin = Math.min(remainingSeats * 6, 30);
      const fiveMinMs = 5 * 60 * 1000;
      const roundedDate = new Date(
        Math.floor((baseDate.getTime() - extraMin * 60 * 1000) / fiveMinMs) * fiveMinMs,
      );
      const earlyStr = format(roundedDate, 'HH:mm');
      return earlyStr !== pickupTime ? `~${earlyStr} – ${pickupTime}` : `~${pickupTime}`;
    } catch {
      return `~${pickupTime}`;
    }
  })();

  const durationText = (() => {
    const mins = Math.max(1, Math.round(trip.inVehicleMin || 0));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `~${m} phút`;
    return m > 0 ? `~${h} giờ ${m} phút` : `~${h} giờ`;
  })();
  const luggageMeta = getLuggagePolicyMeta(trip.luggagePolicy);
  const hasPhotos = Array.isArray(trip.images) && trip.images.length > 0;
  const hasDriverNote = Boolean(trip.driverNote && trip.driverNote.trim().length > 0);

  // Handle Đặt Ngay -> Gọi POST /api/v1/bookings (Dynamic Re-optimization + 100% AUTO_ACCEPT)
  const handleBookNow = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIsBooking(true);

    try {
      const res = await tripService.bookTrip({
        tripId: trip!.tripId,
        passengerCount: seatsCount,
        pickupAddress: trip!.pickup.address,
        pickupLat: trip!.pickup.lat,
        pickupLng: trip!.pickup.lng,
        dropoffAddress: trip!.dropoff.address,
        dropoffLat: trip!.dropoff.lat,
        dropoffLng: trip!.dropoff.lng,
      });

      const rawBookingId = res.bookingId || res.id;
      const code =
        res.bookingCode || `SR-${String(rawBookingId).padStart(4, '0')}`;
      setBookingId(code);

      const expiresIso = res.holdExpiresAt;
      const holdMins = Number(res.holdMinutes || 10);
      setHoldExpiresAtMs(
        expiresIso && !Number.isNaN(new Date(expiresIso).getTime())
          ? new Date(expiresIso).getTime()
          : Date.now() + holdMins * 60 * 1000,
      );

      const winStart = res.pickupWindowStart || res.etaPickupRange?.[0];
      const winEnd = res.pickupWindowEnd || res.etaPickupRange?.[1];
      if (winStart && winEnd) {
        setConfirmedPickupWindow(`${formatTime(winStart)} - ${formatTime(winEnd)}`);
      } else {
        setConfirmedPickupWindow(`${pickupStart} - ${pickupEnd}`);
      }

      // Tạo liên kết thanh toán PayOS VietQR
      try {
        const payRes = await paymentService.createBookingPaymentLink(rawBookingId);
        setPaymentData(payRes);
        setIsBooking(false);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowPaymentModal(true);
      } catch (payErr: any) {
        setIsBooking(false);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        const errDetail =
          payErr?.response?.data?.message ||
          payErr?.message ||
          'Không thể khởi tạo thanh toán VietQR';
        Toast.show({
          type: 'error',
          text1: 'Lỗi tạo liên kết thanh toán VietQR',
          text2: typeof errDetail === 'string' ? errDetail : JSON.stringify(errDetail),
          visibilityTime: 5000,
        });
      }
    } catch (err: any) {
      setIsBooking(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);

      const status = err?.response?.status;
      const errData = err?.response?.data;
      const backendMsg =
        errData?.message ||
        errData?.error?.message ||
        err?.message;

      if (status === 409 || status === 400) {
        setConflictReasonText(
          typeof backendMsg === 'string' && backendMsg.length > 0
            ? backendMsg
            : 'Rất tiếc, chuyến này không còn đủ điều kiện đón trả phù hợp với lộ trình của bạn. Vui lòng chọn chuyến khác.',
        );
        setBookingConflictModal(true);
      } else {
        Toast.show({
          type: 'error',
          text1: 'Đặt chuyến thất bại',
          text2:
            typeof backendMsg === 'string'
              ? backendMsg
              : 'Không thể đặt chỗ trên chuyến này. Vui lòng thử lại.',
        });
      }
    }
  };

  // Navigate to My Trips screen (Tab Chuyến Đi)
  const handleGoToMyTrips = () => {
    setBookingSuccessModal(false);
    Haptics.selectionAsync();
    router.replace('/(passenger)/trips');
  };

  // Navigate back to Home
  const handleGoHome = () => {
    setBookingSuccessModal(false);
    Haptics.selectionAsync();
    router.replace('/(passenger)/(home)');
  };

  return (
    <View style={styles.container}>
      {/* ─── Header ─── */}
      <View style={[styles.header, { paddingTop: insets.top + Spacing.xs }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <ArrowLeft size={22} color={Colors.neutral[800]} weight="bold" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Chi tiết chuyến đi</Text>
        <View style={styles.headerRightPlaceholder} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ─── 1. Thẻ Lịch trình & Cam kết thời gian ─── */}
        <View style={styles.sectionCard}>
          <View style={styles.routeHeaderRow}>
            <View style={styles.dateBadge}>
              <CalendarCheck size={14} color="#008055" weight="bold" />
              <Text style={styles.dateBadgeText}>
                {safeFormatDate(trip.targetArrivalTime || trip.pickup.eta, "EEEE, dd 'thg' MM")}
              </Text>
            </View>

            {isFullDoorToDoor ? (
              <View style={styles.doorToDoorBadge}>
                <MapPin size={12} color="#00695C" weight="fill" />
                <Text style={styles.doorToDoorBadgeText}>Đón trả tận nơi</Text>
              </View>
            ) : (
              <View style={styles.enRouteBadge}>
                <MapPin size={12} color="#5E35B1" weight="fill" />
                <Text style={styles.enRouteBadgeText}>{enRouteHeaderLabel}</Text>
              </View>
            )}
          </View>

          {/* Khối 2 cột thời gian nổi bật */}
          <View style={styles.detailTimeHero}>
            <View style={styles.detailTimeCol}>
              <View style={styles.detailTimeCaptionRow}>
                <CheckCircle size={13} color="#008055" weight="fill" />
                <Text style={styles.detailTimeCaptionGreen}>Cam kết đến đích</Text>
              </View>
              <Text style={styles.detailArrivalBig}>{committedArrivalTime}</Text>
            </View>

            <View style={styles.detailTimeDivider} />

            <View style={[styles.detailTimeCol, { flex: 1.25 }]}>
              <View style={styles.detailTimeCaptionRow}>
                <Clock size={13} color={Colors.neutral[500]} weight="bold" />
                <Text style={styles.detailTimeCaptionMuted}>Đón dự kiến (đủ khách)</Text>
              </View>
              <Text style={styles.detailPickupValue} numberOfLines={1}>
                {estimatedFullLoadPickup}
              </Text>
              <Text style={styles.detailDurationSub}>Trên xe {durationText}</Text>
            </View>
          </View>

          {/* Lộ trình điểm đón -> điểm trả của hành khách */}
          <View style={styles.routeCleanBox}>
            <View style={styles.routeDotsCol}>
              <View style={styles.markerPickup} />
              <View style={styles.timelineTrackClean} />
              <View style={styles.markerDropoff} />
            </View>
            <View style={styles.routeTextCol}>
              <View style={styles.routeStopBlock}>
                <Text style={styles.routeStopLabel}>
                  {trip.pickup.mode === 'EN_ROUTE'
                    ? 'Điểm hẹn đón dọc tuyến (xe chạy trên trục chính)'
                    : 'Điểm đón của bạn'}
                </Text>
                {trip.pickup.mode === 'EN_ROUTE' ? (
                  <View style={styles.meetingStationCard}>
                    <Text style={styles.meetingStationTitle}>
                      {trip.pickup.meetingPoint?.type === 'GAS_STATION' ? '⛽ ' : '📍 '}
                      {trip.pickup.meetingPoint?.name || 'Điểm hẹn đón trên tuyến chính'}
                    </Text>
                    <Text style={styles.meetingStationAddr} numberOfLines={2}>
                      {trip.pickup.meetingPoint?.address || trip.pickup.address}
                    </Text>
                    {formatWalkDist(
                      trip.pickup.meetingPoint?.walkDistanceMeters ??
                        trip.pickup.walkDistanceMeters,
                    ) ? (
                      <Text style={styles.meetingStationDist}>
                        Bạn tự di chuyển{' '}
                        {formatWalkDist(
                          trip.pickup.meetingPoint?.walkDistanceMeters ??
                            trip.pickup.walkDistanceMeters,
                        )}{' '}
                        từ điểm đã chọn ra trạm hẹn
                      </Text>
                    ) : null}
                  </View>
                ) : (
                  <Text style={styles.stopAddressClean}>{trip.pickup.address}</Text>
                )}
              </View>
              <View style={styles.routeStopBlock}>
                <Text style={styles.routeStopLabel}>
                  {trip.dropoff.mode === 'EN_ROUTE'
                    ? 'Điểm hẹn trả dọc tuyến (xe chạy trên trục chính)'
                    : 'Điểm trả của bạn'}
                </Text>
                {trip.dropoff.mode === 'EN_ROUTE' ? (
                  <View style={styles.meetingStationCard}>
                    <Text style={styles.meetingStationTitle}>
                      {trip.dropoff.meetingPoint?.type === 'GAS_STATION' ? '⛽ ' : '📍 '}
                      {trip.dropoff.meetingPoint?.name || 'Điểm hẹn trả trên tuyến chính'}
                    </Text>
                    <Text style={styles.meetingStationAddr} numberOfLines={2}>
                      {trip.dropoff.meetingPoint?.address || trip.dropoff.address}
                    </Text>
                    {formatWalkDist(
                      trip.dropoff.meetingPoint?.walkDistanceMeters ??
                        trip.dropoff.walkDistanceMeters,
                    ) ? (
                      <Text style={styles.meetingStationDist}>
                        Cách điểm đến bạn chọn{' '}
                        {formatWalkDist(
                          trip.dropoff.meetingPoint?.walkDistanceMeters ??
                            trip.dropoff.walkDistanceMeters,
                        )}
                      </Text>
                    ) : null}
                  </View>
                ) : (
                  <Text style={styles.stopAddressClean}>{trip.dropoff.address}</Text>
                )}
              </View>
            </View>
          </View>

          {/* Dải ghi chú gọn 1 khối — không thuật ngữ tiếng Anh */}
          <View style={styles.freezeNoticeBox}>
            <ShieldCheck size={16} color="#008055" weight="fill" style={{ marginTop: 1 }} />
            <Text style={styles.freezeNoticeSingle}>
              Giờ đón cụ thể sẽ được chốt tự động và thông báo cho bạn trước 24 giờ.
            </Text>
          </View>
        </View>

        {/* ─── 2. Tài xế, Phương tiện, Ảnh xe & Ghi chú ─── */}
        <View style={styles.sectionCard}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => {
              Haptics.selectionAsync();
              setShowDriverProfileModal(true);
            }}
            style={styles.driverProfileRow}
          >
            <Image
              source={{
                uri:
                  trip.driver.avatarUrl ||
                  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
              }}
              style={styles.driverBigAvatar}
            />
            <View style={styles.driverMainInfo}>
              <View style={styles.driverNameLine}>
                <Text style={styles.driverBigName} numberOfLines={1}>
                  {sanitizePersonName(trip.driver.name, 'Tài xế SmartRide')}
                </Text>
                {trip.driver.verified && (
                  <ShieldCheck size={17} color={BRAND_COLOR} weight="fill" />
                )}
              </View>
              <View style={styles.driverRatingPills}>
                <View style={styles.starBadge}>
                  <Star size={12} color="#FFB300" weight="fill" />
                  <Text style={styles.starText}>{(trip.driver?.rating ?? 5.0).toFixed(1)}</Text>
                </View>
                <Text style={styles.tripsCompletedText}>
                  {trip.driver.totalTrips} chuyến hoàn thành
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <Text style={{ fontSize: 12, fontFamily: FontFamily.semiBold, color: BRAND_COLOR }}>
                Xem hồ sơ
              </Text>
              <CaretRight size={15} color={BRAND_COLOR} weight="bold" />
            </View>
          </TouchableOpacity>

          <View style={styles.vehicleSpecBox}>
            <Car size={19} color={BRAND_COLOR} weight="duotone" />
            <View style={styles.vehicleSpecInfo}>
              <Text style={styles.vehicleModel} numberOfLines={1}>
                {trip.vehicle.model}
              </Text>
              <Text style={styles.vehiclePlate}>Biển số: {trip.vehicle.licensePlate}</Text>
            </View>
            <View style={styles.seatsLeftTag}>
              <Text style={styles.seatsLeftTagText}>
                Còn {trip.vehicle.availableSeats} chỗ
              </Text>
            </View>
          </View>

          {/* Ảnh giới thiệu xe & nội thất */}
          {hasPhotos && (
            <View style={styles.subBlockDivider}>
              <View style={styles.galleryHeaderRow}>
                <View style={styles.galleryTitleRow}>
                  <Images size={16} color={BRAND_COLOR} weight="fill" />
                  <Text style={styles.subBlockTitle}>Ảnh xe & nội thất</Text>
                </View>
                <Text style={styles.subBlockCount}>{trip.images!.length} ảnh</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.galleryRow}>
                  {trip.images!.map((imgUrl, idx) => (
                    <TouchableOpacity
                      key={`${imgUrl}-${idx}`}
                      activeOpacity={0.85}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setPreviewImageUrl(imgUrl);
                      }}
                      style={styles.galleryPhotoWrap}
                    >
                      <Image source={{ uri: imgUrl }} style={styles.galleryPhoto} />
                      {idx === 0 && (
                        <View style={styles.galleryCoverBadge}>
                          <Text style={styles.galleryCoverText}>Ảnh chính</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            </View>
          )}

          {/* Ghi chú của tài xế */}
          {hasDriverNote && (
            <View style={styles.subBlockDivider}>
              <View style={styles.galleryTitleRow}>
                <ChatText size={16} color={BRAND_COLOR} weight="fill" />
                <Text style={styles.subBlockTitle}>Ghi chú tài xế</Text>
              </View>
              <View style={styles.driverNoteBox}>
                <Text style={styles.driverNoteText}>{trip.driverNote!.trim()}</Text>
              </View>
            </View>
          )}
        </View>

        {/* ─── 3. Chính sách chuyến đi (Gọn, sạch chữ) ─── */}
        <View style={styles.sectionCard}>
          <Text style={styles.cardHeading}>Chính sách chuyến đi</Text>

          <View style={styles.policyRowClean}>
            <View style={[styles.policyIconBadge, { backgroundColor: '#FFF7ED' }]}>
              <Suitcase size={16} color="#EA580C" weight="fill" />
            </View>
            <View style={styles.policyTextWrapper}>
              <Text style={styles.policyTitle}>Hành lý · {luggageMeta.label}</Text>
              <Text style={styles.policyDesc}>{luggageMeta.detailDesc}</Text>
            </View>
          </View>

          <View style={styles.policyDivider} />

          <View style={styles.policyRowClean}>
            <View style={[styles.policyIconBadge, { backgroundColor: '#ECFDF5' }]}>
              <CheckCircle size={16} color="#059669" weight="fill" />
            </View>
            <View style={styles.policyTextWrapper}>
              <Text style={styles.policyTitle}>Hoàn huỷ minh bạch</Text>
              <Text style={styles.policyDesc}>
                Hoàn 100% khi huỷ trước mốc chốt lịch 24 giờ.
              </Text>
            </View>
          </View>

          <View style={styles.policyDivider} />

          <View style={[styles.policyRowClean, { paddingBottom: 0 }]}>
            <View style={[styles.policyIconBadge, { backgroundColor: '#E6F9F2' }]}>
              <Sparkle size={16} color={BRAND_COLOR} weight="fill" />
            </View>
            <View style={styles.policyTextWrapper}>
              <Text style={styles.policyTitle}>Xác nhận tự động</Text>
              <Text style={styles.policyDesc}>
                Giữ chỗ ngay sau khi thanh toán, không cần chờ duyệt.
              </Text>
            </View>
          </View>
        </View>

        {/* ─── 4. Chi tiết thanh toán ─── */}
        <View style={styles.sectionCard}>
          <Text style={styles.cardHeading}>Chi tiết thanh toán</Text>

          <View style={styles.fareRow}>
            <Text style={styles.fareLabel}>
              Giá vé ({seatsCount} ghế × {formatVND(trip.pricePerSeat)})
            </Text>
            <Text style={styles.fareValue}>{formatVND(totalCost)}</Text>
          </View>

          <View style={styles.fareRow}>
            <Text style={styles.fareLabel}>Phí nền tảng</Text>
            <Text style={[styles.fareValue, { color: '#008055' }]}>Miễn phí</Text>
          </View>

          <View style={styles.fareDivider} />

          <View style={styles.totalFareRow}>
            <Text style={styles.totalFareLabel}>Tổng thanh toán</Text>
            <Text style={styles.totalFareValue}>{formatVND(totalCost)}</Text>
          </View>
        </View>

        <View style={{ height: 110 + insets.bottom }} />
      </ScrollView>

      {/* ─── Bottom Bar with "Đặt Ngay" Button ─── */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View style={styles.bottomPriceBox}>
          <Text style={styles.bottomPriceLabel}>Tổng tiền ({seatsCount} ghế)</Text>
          <Text style={styles.bottomPriceValue}>{formatVND(totalCost)}</Text>
        </View>

        <TouchableOpacity
          style={styles.bookNowBtn}
          onPress={handleBookNow}
          disabled={isBooking}
          activeOpacity={0.88}
        >
          <LinearGradient
            colors={['#00C48C', '#008F63']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.bookNowGradient}
          >
            {isBooking ? (
              <View style={styles.bookingLoadingRow}>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.bookNowLoadingText}>Đang kiểm tra khả dụng...</Text>
              </View>
            ) : (
              <>
                <Text style={styles.bookNowBtnText}>Đặt Ngay</Text>
                <ArrowRight size={18} color="#FFFFFF" weight="bold" />
              </>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {/* ─── PayOS VietQR Payment Modal (Exact mirror of Driver Wallet) ─── */}
      <Modal
        visible={showPaymentModal}
        transparent
        animationType="slide"
        onRequestClose={handleClosePaymentModal}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, styles.paymentModalCard]}>
            <View style={styles.modalHeader}>
              <View style={styles.payHeaderTitleBox}>
                <View style={styles.vietqrIconBadge}>
                  <QrCode size={18} color="#2563EB" weight="bold" />
                </View>
                <View>
                  <Text style={styles.modalTitle}>Thanh toán VietQR</Text>
                  <Text style={styles.payOrderCodeText}>Đơn hàng #{paymentData?.orderCode}</Text>
                </View>
              </View>
              <Pressable
                onPress={handleClosePaymentModal}
                hitSlop={8}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 480 }}>
              {/* Dải đếm ngược thời hạn giữ chỗ 10 phút */}
              <View style={styles.holdCountdownBanner}>
                <Clock size={15} color="#B45309" weight="bold" />
                <Text style={styles.holdCountdownText}>
                  {holdRemainingSec > 0
                    ? `Đang giữ chỗ tạm: còn ${String(Math.floor(holdRemainingSec / 60)).padStart(2, '0')}:${String(holdRemainingSec % 60).padStart(2, '0')} để hoàn tất thanh toán`
                    : 'Đơn giữ chỗ đã hết hạn 10 phút — vui lòng kiểm tra lại tại tab Chuyến đi'}
                </Text>
              </View>

              {/* QR Image Card */}
              {paymentData && (
                <View style={styles.qrCodeContainer}>
                  <Image
                    source={{
                      uri:
                        paymentData.qrImageUrl ||
                        `https://api.qrserver.com/v1/create-qr-code/?data=${encodeURIComponent(
                          paymentData.qrCode || '',
                        )}&size=350x350`,
                    }}
                    style={styles.qrImage}
                    resizeMode="contain"
                  />
                  <Text style={styles.qrScanHint}>
                    Mở app Ngân hàng bất kỳ để quét mã thanh toán tự động
                  </Text>

                  {/* Nút lưu mã QR vào thư viện ảnh máy */}
                  <Pressable
                    onPress={handleSaveQR}
                    disabled={isSavingQR}
                    style={styles.saveQrActionBtn}
                  >
                    {isSavingQR ? (
                      <ActivityIndicator size="small" color="#2563EB" />
                    ) : (
                      <View style={styles.btnRowCenter}>
                        <DownloadSimple size={18} color="#2563EB" weight="bold" />
                        <Text style={styles.saveQrActionText}>Lưu mã QR vào thư viện ảnh</Text>
                      </View>
                    )}
                  </Pressable>
                </View>
              )}

              {/* Status Polling Badge */}
              <View style={styles.pollingNoticeBox}>
                <ActivityIndicator size="small" color="#2563EB" />
                <Text style={styles.pollingNoticeText}>
                  Đang chờ bạn chuyển khoản... Hệ thống sẽ tự động xác nhận vé sau 3 - 5 giây.
                </Text>
              </View>

              {/* Account Details Box */}
              {paymentData && (
                <View style={styles.transferDetailsBox}>
                  {/* Account Name */}
                  <View style={styles.transferDetailRow}>
                    <Text style={styles.detailLabel}>Chủ tài khoản:</Text>
                    <Text style={styles.detailValueBold}>{paymentData.accountName}</Text>
                  </View>

                  <View style={styles.dividerThin} />

                  {/* Account Number */}
                  <View style={styles.transferDetailRow}>
                    <Text style={styles.detailLabel}>Số tài khoản:</Text>
                    <View style={styles.copyRow}>
                      <Text style={[styles.detailValueBold, { color: '#2563EB' }]}>
                        {paymentData.accountNumber}
                      </Text>
                      <Pressable
                        onPress={() => copyToClipboard(paymentData.accountNumber, 'Số tài khoản')}
                        style={styles.copyBtn}
                      >
                        <Copy size={16} color="#2563EB" weight="bold" />
                        <Text style={styles.copyBtnText}>Sao chép</Text>
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.dividerThin} />

                  {/* Amount */}
                  <View style={styles.transferDetailRow}>
                    <Text style={styles.detailLabel}>Số tiền:</Text>
                    <View style={styles.copyRow}>
                      <Text style={[styles.detailValueBold, { color: '#008055' }]}>
                        {paymentData.amount.toLocaleString('vi-VN')} đ
                      </Text>
                      <Pressable
                        onPress={() => copyToClipboard(String(paymentData.amount), 'Số tiền')}
                        style={styles.copyBtn}
                      >
                        <Copy size={16} color="#008055" weight="bold" />
                        <Text style={[styles.copyBtnText, { color: '#008055' }]}>Sao chép</Text>
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.dividerThin} />

                  {/* Content / Description */}
                  <View style={styles.transferDetailRow}>
                    <Text style={styles.detailLabel}>Nội dung:</Text>
                    <View style={styles.copyRow}>
                      <Text style={[styles.detailValueBold, { color: '#D97706' }]}>
                        {paymentData.description}
                      </Text>
                      <Pressable
                        onPress={() => copyToClipboard(paymentData.description, 'Nội dung chuyển khoản')}
                        style={styles.copyBtn}
                      >
                        <Copy size={16} color="#D97706" weight="bold" />
                        <Text style={[styles.copyBtnText, { color: '#D97706' }]}>Sao chép</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              )}

              {/* Action Buttons */}
              <View style={styles.paymentActionsContainer}>
                {/* Nút Mở app Ngân hàng / Ví điện tử */}
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync();
                    setShowAppChooser(true);
                  }}
                  style={styles.openBankWalletBtn}
                >
                  <DeviceMobile size={18} color="#FFFFFF" weight="bold" />
                  <Text style={styles.openBankWalletText}>Mở app Ngân hàng / Ví điện tử</Text>
                </Pressable>

                {paymentData?.checkoutUrl && (
                  <Pressable
                    onPress={handleOpenPayOSBrowser}
                    style={styles.openBrowserBtn}
                  >
                    <ArrowSquareOut size={18} color="#2563EB" weight="bold" />
                    <Text style={styles.openBrowserText}>Mở trang thanh toán PayOS</Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={handleManualCheckPayment}
                  disabled={isCheckingPayment || isTestPaying}
                  style={[styles.confirmPaidBtn, (isCheckingPayment || isTestPaying) && { opacity: 0.6 }]}
                >
                  {isCheckingPayment ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.confirmWithdrawText}>Tôi đã chuyển khoản xong</Text>
                  )}
                </Pressable>

                {/* Nút Thanh toán nhanh không cần chuyển khoản phục vụ kiểm thử */}
                <Pressable
                  onPress={handleTestBypassPayment}
                  disabled={isTestPaying || isCheckingPayment}
                  style={[styles.testBypassPayBtn, (isTestPaying || isCheckingPayment) && { opacity: 0.6 }]}
                >
                  {isTestPaying ? (
                    <ActivityIndicator color="#B45309" size="small" />
                  ) : (
                    <Text style={styles.testBypassPayText}>
                      ⚡ Thanh toán không cần chuyển khoản (Test)
                    </Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ─── App Chooser Modal (Ngân hàng / Ví điện tử) ─── */}
      <Modal
        visible={showAppChooser}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAppChooser(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, styles.appChooserCard]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Chọn ứng dụng thanh toán</Text>
                <Text style={styles.appChooserSub}>
                  Hệ thống sẽ tự động điền thông tin hoặc copy nội dung
                </Text>
              </View>
              <Pressable
                onPress={() => setShowAppChooser(false)}
                hitSlop={8}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 420 }}
              contentContainerStyle={styles.appGridContainer}
            >
              {PAYMENT_APP_OPTIONS.map((app) => (
                <Pressable
                  key={app.id}
                  onPress={() => handleOpenBankOrWalletApp(app)}
                  style={styles.appItemPressable}
                >
                  <View style={styles.appIconContainer}>
                    <Image
                      source={{ uri: app.iconUrl }}
                      style={styles.appRealIcon}
                      resizeMode="cover"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.appNameRow}>
                      <Text style={styles.appNameText}>{app.name}</Text>
                      {app.badge && (
                        <View
                          style={[
                            styles.appBadgePill,
                            app.type === 'bank'
                              ? { backgroundColor: '#E6F9F2' }
                              : { backgroundColor: '#FDF2F8' },
                          ]}
                        >
                          <Text
                            style={[
                              styles.appBadgeText,
                              app.type === 'bank' ? { color: '#008055' } : { color: '#A50064' },
                            ]}
                          >
                            {app.badge}
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.appTypeHint}>
                      {app.type === 'bank'
                        ? 'Tự động mở và điền thông tin VietQR'
                        : 'Mở ví và tự động dán nội dung'}
                    </Text>
                  </View>
                  <ArrowUpRight size={16} color={Colors.neutral[400]} />
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ─── Success Modal with Navigation to "Chuyến Đi" ─── */}
      <Modal
        visible={bookingSuccessModal}
        transparent
        animationType="fade"
        onRequestClose={() => setBookingSuccessModal(false)}
      >
        <View style={styles.successModalOverlay}>
          <View style={styles.successModalCard}>
            {/* Animated / Celebratory Check Icon */}
            <View style={styles.successIconCircle}>
              <CheckCircle size={54} color="#00B37D" weight="fill" />
            </View>

            <Text style={styles.successTitle}>Đặt Chuyến Thành Công!</Text>
            <Text style={styles.bookingCodeText}>Mã đặt vé: {bookingId}</Text>

            {/* Paid status badge */}
            <View style={styles.paidSuccessBadge}>
              <CheckCircle size={15} color="#008055" weight="fill" />
              <Text style={styles.paidSuccessBadgeText}>
                Đã thanh toán {formatCurrency(totalCost)} qua VietQR PayOS
              </Text>
            </View>

            <View style={styles.etaWindowBanner}>
              <Clock size={16} color="#008055" weight="bold" />
              <Text style={styles.etaWindowBannerText}>
                Khoảng đón dự kiến: {confirmedPickupWindow || `${pickupStart} - ${pickupEnd}`}
              </Text>
            </View>

            {/* Instructions box */}
            <View style={styles.instructionCard}>
              <View style={styles.instructionStep}>
                <Text style={styles.stepNum}>1</Text>
                <Text style={styles.stepText}>
                  Vé của bạn đã được <Text style={{ fontWeight: 'bold', color: '#008055' }}>thanh toán & xác nhận tự động</Text> với tài xế <Text style={{ fontWeight: 'bold' }}>{sanitizePersonName(trip.driver.name, 'Tài xế SmartRide')}</Text>. Tiền vé được SmartRide tạm giữ an toàn và chỉ giải ngân sau khi hoàn thành chuyến đi.
                </Text>
              </View>

              <View style={styles.instructionStep}>
                <Text style={styles.stepNum}>2</Text>
                <Text style={styles.stepText}>
                  <Text style={{ fontWeight: 'bold', color: '#008055' }}>Cam kết chốt giờ trước 24h:</Text> Hệ thống bảo đảm giờ đến đích cam kết và thông báo khoảng thời gian đón cụ thể vào mục Thông Báo trước chuyến đi 24 tiếng.
                </Text>
              </View>

              <View style={styles.instructionStep}>
                <Text style={styles.stepNum}>3</Text>
                <Text style={styles.stepText}>
                  Bạn có thể theo dõi hành trình và liên hệ tài xế bất kỳ lúc nào tại mục <Text style={{ fontWeight: 'bold' }}>"Chuyến Đi Của Tôi"</Text>.
                </Text>
              </View>
            </View>

            {/* Action Buttons */}
            <TouchableOpacity
              style={styles.modalPrimaryBtn}
              onPress={handleGoToMyTrips}
              activeOpacity={0.88}
            >
              <LinearGradient
                colors={['#00B37D', '#007A55']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.modalPrimaryGradient}
              >
                <Text style={styles.modalPrimaryBtnText}>Xem vé tại Chuyến Đi Của Tôi</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalSecondaryBtn}
              onPress={handleGoHome}
              activeOpacity={0.7}
            >
              <House size={18} color={Colors.neutral[600]} weight="bold" />
              <Text style={styles.modalSecondaryBtnText}>Về Trang Chủ</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ─── Conflict / 409 TRIP_NOT_FEASIBLE Warning Modal ─── */}
      <Modal
        visible={bookingConflictModal}
        transparent
        animationType="fade"
        onRequestClose={() => setBookingConflictModal(false)}
      >
        <View style={styles.successModalOverlay}>
          <View style={styles.successModalCard}>
            <View style={styles.conflictIconCircle}>
              <WarningCircle size={54} color="#EF4444" weight="fill" />
            </View>

            <Text style={styles.successTitle}>Chuyến Không Còn Khả Dụng</Text>
            <Text style={styles.conflictBodyText}>{conflictReasonText}</Text>

            <TouchableOpacity
              style={styles.modalPrimaryBtn}
              onPress={() => {
                setBookingConflictModal(false);
                router.back();
              }}
              activeOpacity={0.88}
            >
              <LinearGradient
                colors={['#00B37D', '#007A55']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.modalPrimaryGradient}
              >
                <Text style={styles.modalPrimaryBtnText}>Quay về danh sách tìm kiếm</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalSecondaryBtn}
              onPress={() => setBookingConflictModal(false)}
              activeOpacity={0.7}
            >
              <Text style={styles.modalSecondaryBtnText}>Đóng</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ─── Fullscreen Photo Preview Modal (Lightbox) ─── */}
      <Modal
        visible={Boolean(previewImageUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImageUrl(null)}
      >
        <View style={styles.lightboxOverlay}>
          <TouchableOpacity
            style={[styles.lightboxCloseBtn, { top: Math.max(insets.top + 12, 44) }]}
            onPress={() => setPreviewImageUrl(null)}
            hitSlop={12}
          >
            <X size={24} color="#FFFFFF" weight="bold" />
          </TouchableOpacity>
          {previewImageUrl && (
            <Image
              source={{ uri: previewImageUrl }}
              style={styles.lightboxImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>

      <DriverPublicProfileModal
        visible={showDriverProfileModal}
        driverId={trip.driver.id}
        initialDriverName={trip.driver.name}
        initialAvatarUrl={trip.driver.avatarUrl}
        initialVerified={trip.driver.verified}
        tripImages={trip.images || []}
        driverNote={trip.driverNote}
        luggageLabel={luggageMeta.label}
        fallbackVehicle={{
          model: trip.vehicle.model,
          licensePlate: trip.vehicle.licensePlate,
          seatCapacity: trip.vehicle.seatsTotal,
        }}
        onClose={() => setShowDriverProfileModal(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F8F6',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  errorText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[600],
  },
  backButtonSimple: {
    marginTop: Spacing.md,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: BRAND_COLOR,
    borderRadius: 8,
  },
  backButtonText: {
    color: '#FFFFFF',
    fontFamily: FontFamily.bold,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EBEBEB',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.neutral[900],
  },
  headerRightPlaceholder: {
    width: 38,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#E8EFEA',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeading: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[900],
    marginBottom: Spacing.sm,
  },
  routeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  dateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  dateBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: '#008055',
  },
  doorToDoorBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E0F2F1',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  doorToDoorBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: '#00695C',
  },
  enRouteBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EDE7F6',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  enRouteBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: '#5E35B1',
  },
  detailTimeHero: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F4FBF8',
    borderWidth: 1,
    borderColor: '#D1EFE2',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginBottom: 14,
  },
  detailTimeCol: {
    flex: 0.9,
    gap: 2,
  },
  detailTimeDivider: {
    width: 1,
    height: 44,
    backgroundColor: '#CBEAD8',
    marginHorizontal: 12,
  },
  detailTimeCaptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  detailTimeCaptionGreen: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#008055',
  },
  detailTimeCaptionMuted: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  detailArrivalBig: {
    fontFamily: FontFamily.bold,
    fontSize: 25,
    color: '#007A52',
    letterSpacing: -0.5,
  },
  detailPickupValue: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: Colors.neutral[900],
    marginTop: 2,
  },
  detailDurationSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: Colors.neutral[500],
  },
  routeCleanBox: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 2,
    marginBottom: 12,
  },
  routeDotsCol: {
    alignItems: 'center',
    width: 16,
    paddingTop: 4,
    paddingBottom: 4,
  },
  markerPickup: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: BRAND_COLOR,
  },
  timelineTrackClean: {
    width: 2,
    flex: 1,
    minHeight: 26,
    backgroundColor: '#C8E6D9',
    marginVertical: 4,
  },
  markerDropoff: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: '#EF4444',
  },
  routeTextCol: {
    flex: 1,
    gap: 12,
  },
  routeStopBlock: {
    gap: 2,
  },
  routeStopLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  stopAddressClean: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
    lineHeight: 19,
  },
  freezeNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  freezeNoticeSingle: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#166534',
    lineHeight: 17,
  },
  subBlockDivider: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  subBlockTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
  },
  subBlockCount: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: BRAND_COLOR,
  },
  policyRowClean: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    paddingVertical: 8,
  },
  policyIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  policyDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  driverProfileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  driverBigAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#E0E0E0',
  },
  driverMainInfo: {
    marginLeft: Spacing.sm,
    flex: 1,
  },
  driverNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  driverBigName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[900],
  },
  driverRatingPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  starBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF8E1',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 3,
  },
  starText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#FF8F00',
  },
  tripsCompletedText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  vehicleSpecBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAF9',
    padding: Spacing.sm,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E8F0EC',
  },
  vehicleSpecInfo: {
    flex: 1,
    marginLeft: Spacing.sm,
  },
  vehicleModel: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
  },
  vehiclePlate: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  seatsLeftTag: {
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  seatsLeftTagText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#008055',
  },
  meetingStationCard: {
    marginTop: 4,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  meetingStationTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#4C1D95',
  },
  meetingStationAddr: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#5B21B6',
    lineHeight: 17,
  },
  meetingStationDist: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#6D28D9',
    marginTop: 2,
  },
  policyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  policyTextWrapper: {
    flex: 1,
  },
  policyTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
  },
  policyDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
    marginTop: 1,
  },
  fareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  fareLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
  fareValue: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
  },
  fareDivider: {
    height: 1,
    backgroundColor: '#EEEEEE',
    marginVertical: Spacing.xs,
  },
  totalFareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  totalFareLabel: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[900],
  },
  totalFareValue: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: '#FF6D00',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 50,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EBEBEB',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 8,
  },
  bottomPriceBox: {
    flex: 1,
  },
  bottomPriceLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  bottomPriceValue: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: '#FF6D00',
  },
  bookNowBtn: {
    borderRadius: 14,
    overflow: 'hidden',
    minWidth: 150,
  },
  bookNowGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    gap: 6,
  },
  bookNowBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: '#FFFFFF',
  },
  bookingLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bookNowLoadingText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: '#FFFFFF',
  },
  etaWindowBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E6F9F2',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    marginBottom: Spacing.md,
  },
  etaWindowBannerText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: '#008055',
  },
  conflictIconCircle: {
    marginBottom: Spacing.sm,
    backgroundColor: '#FEF2F2',
    padding: 10,
    borderRadius: 40,
  },
  conflictBodyText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
    textAlign: 'center',
    lineHeight: 21,
    marginTop: Spacing.xs,
    marginBottom: Spacing.lg,
  },
  successModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  successModalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: Spacing.xl,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  successIconCircle: {
    marginBottom: Spacing.sm,
  },
  successTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    color: Colors.neutral[900],
    textAlign: 'center',
  },
  bookingCodeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: BRAND_COLOR,
    marginTop: 4,
    marginBottom: Spacing.md,
  },
  instructionCard: {
    width: '100%',
    backgroundColor: '#F8FAF9',
    borderRadius: 16,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#E8F0EC',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  instructionStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.xs,
  },
  stepNum: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: BRAND_COLOR,
    color: '#FFFFFF',
    fontFamily: FontFamily.bold,
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 20,
  },
  stepText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[700],
    lineHeight: 19,
  },
  modalPrimaryBtn: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: Spacing.sm,
  },
  modalPrimaryGradient: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: '#FFFFFF',
  },
  modalSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  modalSecondaryBtnText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
  // ── PayOS VietQR Payment Modal Styles (Exact mirror of Driver Wallet) ──
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    ...Shadows.lg,
  },
  paymentModalCard: {
    maxHeight: '90%',
    paddingBottom: Spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  payHeaderTitleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  vietqrIconBadge: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.lg,
    color: Colors.neutral[900],
  },
  payOrderCodeText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 1,
  },
  modalCloseBtn: {
    padding: 4,
  },
  qrCodeContainer: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    marginTop: Spacing.xs,
  },
  qrImage: {
    width: 240,
    height: 240,
  },
  qrScanHint: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[600],
    marginTop: Spacing.sm,
    textAlign: 'center',
  },
  saveQrActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#93C5FD',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radius.md,
    marginTop: Spacing.sm,
    width: '100%',
  },
  saveQrActionText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: '#2563EB',
  },
  btnRowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pollingNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: '#EFF6FF',
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    marginTop: Spacing.sm,
  },
  pollingNoticeText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#1E40AF',
    lineHeight: 15,
  },
  transferDetailsBox: {
    backgroundColor: Colors.neutral[50],
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    padding: Spacing.md,
    marginTop: Spacing.sm,
  },
  transferDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  detailLabel: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
  },
  detailValueBold: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  copyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.xs,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  copyBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#2563EB',
  },
  dividerThin: {
    height: 1,
    backgroundColor: Colors.neutral[200],
    marginVertical: 6,
  },
  paymentActionsContainer: {
    marginTop: Spacing.md,
    gap: Spacing.sm,
  },
  openBankWalletBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#008055',
    height: 46,
    borderRadius: Radius.md,
    ...Shadows.sm,
  },
  openBankWalletText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
  openBrowserBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#93C5FD',
    height: 44,
    borderRadius: Radius.md,
  },
  openBrowserText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#2563EB',
  },
  confirmPaidBtn: {
    backgroundColor: BRAND_COLOR,
    height: 46,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmWithdrawText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
  appChooserCard: {
    maxHeight: '85%',
    paddingBottom: Spacing.md,
  },
  appChooserSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  appGridContainer: {
    gap: Spacing.sm,
    paddingTop: Spacing.xs,
  },
  appItemPressable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  appIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.xs,
  },
  appRealIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
  },
  appNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  appNameText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  appBadgePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  appBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
  },
  appTypeHint: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  paidSuccessBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.chip,
    marginTop: 4,
    marginBottom: Spacing.sm,
  },
  paidSuccessBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#008055',
  },
  // ── Trip Photo Gallery & Driver Note Styles ──
  galleryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  galleryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardHeadingInline: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.subtitle,
    color: Colors.neutral[900],
  },
  galleryCountBadge: {
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  galleryCountText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#008055',
  },
  galleryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  galleryPhotoWrap: {
    width: 156,
    height: 112,
    borderRadius: Radius.md,
    overflow: 'hidden',
    backgroundColor: Colors.neutral[100],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    position: 'relative',
  },
  galleryPhoto: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  galleryCoverBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    backgroundColor: 'rgba(0, 179, 125, 0.92)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  galleryCoverText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    color: '#FFFFFF',
  },
  galleryHintText: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 8,
  },
  driverNoteBox: {
    marginTop: 10,
    backgroundColor: '#F8FAFC',
    borderLeftWidth: 3,
    borderLeftColor: BRAND_COLOR,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  driverNoteText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.sm,
    color: Colors.neutral[700],
    lineHeight: 20,
  },
  lightboxOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lightboxCloseBtn: {
    position: 'absolute',
    right: 20,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxImage: {
    width: '100%',
    height: '80%',
  },
  testBypassPayBtn: {
    height: 46,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#F59E0B',
    backgroundColor: '#FFFBEB',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  testBypassPayText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#B45309',
  },
  holdCountdownBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  holdCountdownText: {
    flex: 1,
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#92400E',
    lineHeight: 17,
  },
});
