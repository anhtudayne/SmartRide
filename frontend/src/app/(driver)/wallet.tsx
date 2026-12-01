/**
 * SmartRide — Driver Wallet Screen (Ví & Thu nhập Tài xế)
 *
 * Bố cục fintech hiện đại, đa sắc khoa học, đồng bộ bộ nhận diện SmartRide:
 * - Header Gradient Cyan -> Emerald bo góc + nhãn Đã xác minh & nút Làm mới
 * - Thẻ SmartRide Partner ánh kim nổi gối lên đường cong Header (ẩn/hiện số dư,
 *   tiền chờ quyết toán, hạn mức ký quỹ & tài khoản ngân hàng liên kết)
 * - 4 thẻ thao tác nhanh đa sắc riêng biệt (Rút tiền, Nạp ví, Ngân hàng, Sao kê)
 * - 2 thẻ KPI Gradient dòng tiền thực tế (Tổng thu nhập & Tổng đã rút)
 * - Biểu đồ doanh thu tuần tương tác với thanh cột Gradient và tooltip gọn 1 dòng
 * - Lịch sử biến động số dư phân màu đúng theo loại giao dịch kèm bộ lọc (Tất cả / Thu vào / Chi ra)
 * - Giữ nguyên 100% luồng Backend: Rút tiền, Liên kết ngân hàng, Nạp ví PayOS VietQR (polling 2.5s),
 *   Lưu mã QR, Mở app Ngân hàng/Ví điện tử
 */

import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Modal,
  TextInput,
  Image,
  Linking,
  Alert,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  ArrowUpRight,
  ArrowDownLeft,
  Bank,
  Receipt,
  TrendUp,
  ShieldCheck,
  X,
  CreditCard,
  Sparkle,
  Info,
  Copy,
  QrCode,
  ArrowSquareOut,
  DeviceMobile,
  DownloadSimple,
  Eye,
  EyeSlash,
  ArrowClockwise,
  Coins,
  Wallet,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { formatCurrency } from '@/utils/formatters';
import {
  getDriverWallet,
  createDriverTopUpLink,
  checkDriverTopUpStatus,
  updateDriverBankAccount,
  requestDriverWithdrawal,
  type WalletInfo,
  type TopUpLinkResponse,
} from '@/services/driverService';

const SCREEN_BG = '#F3F7F6';

type TxFilter = 'ALL' | 'IN' | 'OUT';

const WEEKLY_DATA = [
  { day: 'T2', fullLabel: 'Thứ 2', amount: 650000, height: 48 },
  { day: 'T3', fullLabel: 'Thứ 3', amount: 820000, height: 62 },
  { day: 'T4', fullLabel: 'Thứ 4', amount: 950000, height: 76 },
  { day: 'T5', fullLabel: 'Thứ 5', amount: 700000, height: 52 },
  { day: 'T6', fullLabel: 'Thứ 6', amount: 1200000, height: 94 },
  { day: 'T7', fullLabel: 'Thứ 7', amount: 1450000, height: 112, active: true },
  { day: 'CN', fullLabel: 'Chủ nhật', amount: 850000, height: 66 },
];

/** Định dạng gọn 1 dòng cho tooltip biểu đồ: 1450000 -> "1.45tr", 850000 -> "850k" */
function formatCompactAmount(amount: number): string {
  if (amount >= 1_000_000) {
    const tr = (amount / 1_000_000).toFixed(2).replace(/\.?0+$/, '');
    return `${tr}tr`;
  }
  return `${Math.round(amount / 1000)}k`;
}

function maskBankAccount(acc?: string): string {
  if (!acc) return '';
  const clean = acc.trim();
  if (clean.length <= 4) return clean;
  return `•••• ${clean.slice(-4)}`;
}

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

interface PopularBank {
  name: string;
  shortName: string;
  code: string;
  bin: string;
  logoUrl: string;
}

const POPULAR_BANKS: PopularBank[] = [
  { name: 'Vietcombank', shortName: 'VCB', code: 'VCB', bin: '970436', logoUrl: 'https://cdn.vietqr.io/img/VCB.png' },
  { name: 'MB Bank', shortName: 'MB', code: 'MB', bin: '970422', logoUrl: 'https://cdn.vietqr.io/img/MB.png' },
  { name: 'Techcombank', shortName: 'TCB', code: 'TCB', bin: '970407', logoUrl: 'https://cdn.vietqr.io/img/TCB.png' },
  { name: 'BIDV', shortName: 'BIDV', code: 'BIDV', bin: '970418', logoUrl: 'https://cdn.vietqr.io/img/BIDV.png' },
  { name: 'VietinBank', shortName: 'Vietin', code: 'ICB', bin: '970415', logoUrl: 'https://cdn.vietqr.io/img/ICB.png' },
  { name: 'ACB', shortName: 'ACB', code: 'ACB', bin: '970416', logoUrl: 'https://cdn.vietqr.io/img/ACB.png' },
  { name: 'TPBank', shortName: 'TPB', code: 'TPB', bin: '970423', logoUrl: 'https://cdn.vietqr.io/img/TPB.png' },
  { name: 'VPBank', shortName: 'VPB', code: 'VPB', bin: '970432', logoUrl: 'https://cdn.vietqr.io/img/VPB.png' },
  { name: 'Agribank', shortName: 'Agribank', code: 'VBA', bin: '970405', logoUrl: 'https://cdn.vietqr.io/img/VBA.png' },
  { name: 'Sacombank', shortName: 'STB', code: 'STB', bin: '970403', logoUrl: 'https://cdn.vietqr.io/img/STB.png' },
  { name: 'HDBank', shortName: 'HDB', code: 'HDB', bin: '970437', logoUrl: 'https://cdn.vietqr.io/img/HDB.png' },
  { name: 'OCB', shortName: 'OCB', code: 'OCB', bin: '970448', logoUrl: 'https://cdn.vietqr.io/img/OCB.png' },
  { name: 'SHB', shortName: 'SHB', code: 'SHB', bin: '970443', logoUrl: 'https://cdn.vietqr.io/img/SHB.png' },
  { name: 'VIB', shortName: 'VIB', code: 'VIB', bin: '970441', logoUrl: 'https://cdn.vietqr.io/img/VIB.png' },
];

function getBankLogoUrl(bankNameOrBin?: string): string | null {
  if (!bankNameOrBin) return null;
  const q = bankNameOrBin.trim().toLowerCase();
  const bank = POPULAR_BANKS.find(
    (b) =>
      b.bin === q ||
      b.code.toLowerCase() === q ||
      b.shortName.toLowerCase() === q ||
      b.name.toLowerCase() === q ||
      b.name.toLowerCase().includes(q) ||
      q.includes(b.name.toLowerCase()) ||
      q.includes(b.shortName.toLowerCase()),
  );
  return bank ? bank.logoUrl : null;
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

export default function DriverWalletScreen() {
  const insets = useSafeAreaInsets();
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hideBalance, setHideBalance] = useState(false);
  const [txFilter, setTxFilter] = useState<TxFilter>('ALL');

  // Modal actions
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('1000000');
  const [isProcessing, setIsProcessing] = useState(false);

  // Top Up Modal State
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState('200000');
  const [isCreatingTopUp, setIsCreatingTopUp] = useState(false);

  // PayOS Payment QR Modal State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentData, setPaymentData] = useState<TopUpLinkResponse | null>(null);
  const [isCheckingPayment, setIsCheckingPayment] = useState(false);
  const [showAppChooser, setShowAppChooser] = useState(false);
  const [isSavingQR, setIsSavingQR] = useState(false);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(5);

  // Bank Modal State (Liên kết & Chỉnh sửa ngân hàng)
  const [showBankModal, setShowBankModal] = useState(false);
  const [selectedBank, setSelectedBank] = useState<PopularBank>(POPULAR_BANKS[0]);
  const [bankAccNumber, setBankAccNumber] = useState('');
  const [bankAccHolder, setBankAccHolder] = useState('');
  const [isSavingBank, setIsSavingBank] = useState(false);

  const loadWallet = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsRefreshing(true);
    try {
      const data = await getDriverWallet();
      setWallet(data);
      if (data) {
        if (data.bankName) {
          const found = POPULAR_BANKS.find(
            (b) =>
              b.name.toLowerCase() === data.bankName.toLowerCase() ||
              b.shortName.toLowerCase() === data.bankName.toLowerCase(),
          );
          if (found) {
            setSelectedBank(found);
          } else {
            setSelectedBank({
              name: data.bankName,
              shortName: data.bankName,
              code: data.bankName,
              bin: data.bankBin || '',
              logoUrl: getBankLogoUrl(data.bankName) || 'https://cdn.vietqr.io/img/VCB.png',
            });
          }
        }
        if (data.bankAccount) setBankAccNumber(data.bankAccount);
        if (data.bankHolder) setBankAccHolder(data.bankHolder);
      }
    } catch (err) {
      console.error('[DriverWallet] Error loading wallet:', err);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadWallet(false);
    }, [loadWallet]),
  );

  // Tự động kiểm tra trạng thái thanh toán PayOS (polling 2.5s)
  useEffect(() => {
    let interval: any = null;
    if (showPaymentModal && paymentData?.orderCode) {
      interval = setInterval(async () => {
        try {
          const res = await checkDriverTopUpStatus(paymentData.orderCode);
          if (res.status === 'PAID') {
            clearInterval(interval);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            setShowPaymentModal(false);
            setPaymentData(null);
            await loadWallet(false);
            Toast.show({
              type: 'success',
              text1: 'Nạp tiền thành công!',
              text2: `Ví đối tác đã được cộng +${res.amount.toLocaleString('vi-VN')} đ`,
              visibilityTime: 4000,
            });
          }
        } catch {
          // ignore polling errors
        }
      }, 2500);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [showPaymentModal, paymentData, loadWallet]);

  const copyToClipboard = async (text: string, label: string) => {
    await Clipboard.setStringAsync(text);
    Haptics.selectionAsync();
    Toast.show({
      type: 'info',
      text1: 'Đã sao chép!',
      text2: `Đã sao chép ${label} vào bộ nhớ tạm`,
      visibilityTime: 1500,
    });
  };

  const handleCreateTopUp = async () => {
    const num = parseInt(topUpAmount.replace(/\D/g, ''), 10) || 0;
    if (num < 10000) {
      Toast.show({
        type: 'error',
        text1: 'Số tiền nạp không hợp lệ',
        text2: 'Số tiền nạp tối thiểu là 10.000 đ',
      });
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsCreatingTopUp(true);

    try {
      const data = await createDriverTopUpLink(num);
      setPaymentData(data);
      setShowTopUpModal(false);
      setShowPaymentModal(true);
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Không thể tạo thanh toán',
        text2: err?.message || 'Có lỗi xảy ra khi kết nối PayOS',
      });
    } finally {
      setIsCreatingTopUp(false);
    }
  };

  const handleManualCheckPayment = async () => {
    if (!paymentData?.orderCode) return;
    setIsCheckingPayment(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const res = await checkDriverTopUpStatus(paymentData.orderCode);
      if (res.status === 'PAID') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowPaymentModal(false);
        setPaymentData(null);
        await loadWallet(false);
        Toast.show({
          type: 'success',
          text1: 'Nạp tiền thành công!',
          text2: `Ví đối tác đã được cộng +${res.amount.toLocaleString('vi-VN')} đ`,
          visibilityTime: 4000,
        });
      } else {
        Toast.show({
          type: 'info',
          text1: 'Đang chờ xử lý giao dịch',
          text2: 'Chưa nhận được xác nhận từ ngân hàng. Vui lòng thử lại sau vài giây.',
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

  const handleOpenPayOSBrowser = async () => {
    if (!paymentData?.checkoutUrl) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await WebBrowser.openBrowserAsync(paymentData.checkoutUrl);
  };

  const handleOpenBankOrWalletApp = async (app: PaymentAppOption) => {
    if (!paymentData) return;
    Haptics.selectionAsync();

    await Clipboard.setStringAsync(paymentData.description);
    Toast.show({
      type: 'info',
      text1: `Đã sao chép nội dung: ${paymentData.description}`,
      text2: `Đang kết nối tới ${app.name}...`,
      visibilityTime: 2500,
    });

    setShowAppChooser(false);

    if (app.type === 'bank' && app.appId) {
      const vietqrDeeplink = `https://dl.vietqr.io/pay?app=${app.appId}&ba=${paymentData.accountNumber}@${paymentData.bin || '970452'}&am=${paymentData.amount}&tn=${encodeURIComponent(paymentData.description)}&bn=${encodeURIComponent(paymentData.accountName)}`;
      try {
        await Linking.openURL(vietqrDeeplink);
        return;
      } catch (e) {
        console.warn('[VietQR] Could not open VietQR deeplink:', e);
      }
    }

    if (app.scheme) {
      try {
        const canOpen = await Linking.canOpenURL(app.scheme);
        if (canOpen) {
          await Linking.openURL(app.scheme);
          return;
        }
      } catch (e) {
        console.warn('[AppChooser] Could not open scheme:', e);
      }
    }

    Alert.alert(
      `Không thể mở ${app.name}`,
      `Ứng dụng ${app.name} chưa được cài đặt trên thiết bị hoặc không phản hồi. Bạn có thể mở trang thanh toán PayOS trên trình duyệt hoặc quét mã QR.`,
      [
        { text: 'Đóng', style: 'cancel' },
        {
          text: 'Mở trang PayOS',
          onPress: () => {
            if (paymentData.checkoutUrl) {
              WebBrowser.openBrowserAsync(paymentData.checkoutUrl);
            }
          },
        },
      ],
    );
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
            text1: 'Đã lưu mã QR vào Thư viện ảnh!',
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

  const handleSaveBankAccount = async () => {
    if (!bankAccNumber.trim()) {
      Toast.show({
        type: 'error',
        text1: 'Thiếu thông tin',
        text2: 'Vui lòng nhập số tài khoản ngân hàng',
      });
      return;
    }
    if (!bankAccHolder.trim()) {
      Toast.show({
        type: 'error',
        text1: 'Thiếu thông tin',
        text2: 'Vui lòng nhập tên chủ tài khoản',
      });
      return;
    }

    setIsSavingBank(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      await updateDriverBankAccount({
        bankName: selectedBank.name,
        bankAccountNumber: bankAccNumber.trim(),
        bankAccountName: bankAccHolder.trim().toUpperCase(),
        bankBin: selectedBank.bin,
      });
      await loadWallet(false);
      setShowBankModal(false);
      Toast.show({
        type: 'success',
        text1: 'Liên kết ngân hàng thành công!',
        text2: `Đã lưu tài khoản ${selectedBank.name} - ${bankAccNumber.trim()}`,
      });
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Lỗi cập nhật ngân hàng',
        text2: err?.response?.data?.message || err?.message || 'Không thể lưu thông tin',
      });
    } finally {
      setIsSavingBank(false);
    }
  };

  const handleWithdraw = async () => {
    const num = parseInt(withdrawAmount.replace(/\D/g, ''), 10) || 0;
    if (num < 50000) {
      Toast.show({
        type: 'error',
        text1: 'Số tiền không hợp lệ',
        text2: 'Số tiền rút tối thiểu là 50.000 đ',
      });
      return;
    }

    if (!wallet?.bankAccount || !wallet?.bankName) {
      Toast.show({
        type: 'error',
        text1: 'Chưa liên kết ngân hàng',
        text2: 'Vui lòng liên kết tài khoản ngân hàng trước khi rút tiền',
      });
      setShowWithdrawModal(false);
      setShowBankModal(true);
      return;
    }

    const minBalance = wallet.minimumBalance || 100000;
    if (wallet && num > wallet.availableBalance - minBalance) {
      Toast.show({
        type: 'error',
        text1: 'Số dư không đủ',
        text2: `Cần duy trì số dư tối thiểu ${minBalance.toLocaleString('vi-VN')} đ để nhận cuốc`,
      });
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIsProcessing(true);

    try {
      await requestDriverWithdrawal(num);
      await loadWallet(false);
      setShowWithdrawModal(false);
      Toast.show({
        type: 'success',
        text1: 'Đã gửi yêu cầu rút tiền!',
        text2: `Yêu cầu rút ${num.toLocaleString('vi-VN')} đ đang chờ đối soát & chuyển khoản.`,
        visibilityTime: 4000,
      });
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Tạo yêu cầu thất bại',
        text2: err?.response?.data?.message || err?.message || 'Không thể thực hiện giao dịch',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  if (loading || !wallet) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={BRAND_COLOR} />
        <Text style={styles.loadingText}>Đang tải thông tin ví đối tác...</Text>
      </View>
    );
  }

  const minBalanceAmount = wallet.minimumBalance || 100000;
  const filteredTransactions = wallet.recentTransactions.filter((tx) => {
    if (txFilter === 'IN') return tx.amount > 0;
    if (txFilter === 'OUT') return tx.amount < 0;
    return true;
  });
  const selectedDay = WEEKLY_DATA[selectedDayIndex];

  return (
    <View style={styles.container}>
      {/* ─── Header Gradient Cyan -> Emerald bo góc đồng bộ SmartRide ─── */}
      <LinearGradient
        colors={['#009EFD', '#12C9B4', '#2AF598']}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.heroHeader, { paddingTop: insets.top + 10 }]}
      >
        <View style={styles.headerOrbLarge} pointerEvents="none" />
        <View style={styles.headerOrbSmall} pointerEvents="none" />

        <View style={styles.headerContent}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Ví & Thu nhập</Text>
            <Text style={styles.headerSubtitle}>Quản lý tài chính đối tác tài xế</Text>
          </View>

          <View style={styles.headerRightGroup}>
            <View style={styles.verifiedGlassPill}>
              <ShieldCheck size={13} color="#FEF08A" weight="fill" />
              <Text style={styles.verifiedGlassText}>Đã xác minh</Text>
            </View>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                loadWallet(true);
              }}
              disabled={isRefreshing}
              style={({ pressed }) => [
                styles.headerCircleBtn,
                pressed && { opacity: 0.78, transform: [{ scale: 0.94 }] },
              ]}
              accessibilityLabel="Làm mới ví"
            >
              {isRefreshing ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <ArrowClockwise size={17} color="#FFFFFF" weight="bold" />
              )}
            </Pressable>
          </View>
        </View>
      </LinearGradient>

      <ScrollView
        style={styles.scrollOverlap}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 100 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => loadWallet(true)}
            tintColor={BRAND_COLOR}
            colors={[BRAND_COLOR]}
          />
        }
      >
        {/* ─── 1. Thẻ SmartRide Partner Pay Card nổi gối lên Header ─── */}
        <Animated.View entering={FadeInDown.duration(340)}>
          <LinearGradient
            colors={['#0B1F2A', '#0D4A43', '#057A55']}
            locations={[0, 0.52, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.partnerCard}
          >
            <View style={styles.cardOrbTopRight} pointerEvents="none" />
            <View style={styles.cardOrbBottomLeft} pointerEvents="none" />

            {/* Dòng trên: Thương hiệu + Trạng thái + Ẩn/hiện số dư */}
            <View style={styles.cardTopRow}>
              <View style={styles.cardBrandRow}>
                <View style={styles.cardChipIcon}>
                  <Sparkle size={15} color="#5EEAD4" weight="fill" />
                </View>
                <Text style={styles.cardBrandName}>SmartRide Partner</Text>
              </View>

              <View style={styles.cardTopRight}>
                <View style={styles.cardStatusBadge}>
                  <View style={styles.statusDotLive} />
                  <Text style={styles.cardStatusText}>Hoạt động</Text>
                </View>
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync();
                    setHideBalance((prev) => !prev);
                  }}
                  style={styles.eyeToggleBtn}
                  hitSlop={6}
                >
                  {hideBalance ? (
                    <EyeSlash size={15} color="#E2E8F0" weight="bold" />
                  ) : (
                    <Eye size={15} color="#E2E8F0" weight="bold" />
                  )}
                </Pressable>
              </View>
            </View>

            {/* Số dư khả dụng */}
            <View style={styles.cardBalanceBlock}>
              <Text style={styles.balanceLabel}>SỐ DƯ KHẢ DỤNG</Text>
              <Text style={styles.balanceAmount} numberOfLines={1}>
                {hideBalance ? '•••••••• ₫' : formatCurrency(wallet.availableBalance)}
              </Text>
            </View>

            {/* 2 khung thông số kính mờ bên trong thẻ */}
            <View style={styles.cardMetricsRow}>
              <View style={styles.cardMetricGlass}>
                <Text style={styles.cardMetricLabel}>Chờ quyết toán</Text>
                <Text style={styles.cardMetricValue}>
                  {hideBalance ? '•••• ₫' : formatCurrency(wallet.pendingBalance)}
                </Text>
              </View>
              <View style={styles.cardMetricGlass}>
                <Text style={styles.cardMetricLabel}>Ký quỹ tối thiểu</Text>
                <Text style={styles.cardMetricValue}>
                  {formatCurrency(minBalanceAmount)}
                </Text>
              </View>
            </View>

            {/* Dải ngân hàng liên kết nhanh */}
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                setShowBankModal(true);
              }}
              style={({ pressed }) => [
                styles.linkedBankStrip,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Bank size={14} color="#5EEAD4" weight="fill" />
              <Text style={styles.linkedBankStripText} numberOfLines={1}>
                {wallet.bankName && wallet.bankAccount
                  ? `${wallet.bankName} · ${maskBankAccount(wallet.bankAccount)}`
                  : 'Chưa liên kết ngân hàng · Chạm để thêm'}
              </Text>
              <ArrowUpRight size={13} color="#A7F3D0" weight="bold" />
            </Pressable>
          </LinearGradient>
        </Animated.View>

        {/* ─── 2. 4 Thẻ Thao tác nhanh đa sắc riêng biệt ─── */}
        <Animated.View
          entering={FadeInDown.duration(360).delay(50)}
          style={styles.quickActionsGrid}
        >
          {/* Rút tiền — Ngọc lục bảo */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setShowWithdrawModal(true);
            }}
            style={({ pressed }) => [
              styles.actionTile,
              styles.actionTileEmerald,
              pressed && styles.actionTilePressed,
            ]}
          >
            <View style={[styles.actionIconCircle, { backgroundColor: '#059669' }]}>
              <ArrowUpRight size={18} color="#FFFFFF" weight="bold" />
            </View>
            <Text style={[styles.actionTileLabel, { color: '#065F46' }]} numberOfLines={1}>
              Rút tiền
            </Text>
          </Pressable>

          {/* Nạp ví — Xanh biển */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setShowTopUpModal(true);
            }}
            style={({ pressed }) => [
              styles.actionTile,
              styles.actionTileSky,
              pressed && styles.actionTilePressed,
            ]}
          >
            <View style={[styles.actionIconCircle, { backgroundColor: '#0284C7' }]}>
              <ArrowDownLeft size={18} color="#FFFFFF" weight="bold" />
            </View>
            <Text style={[styles.actionTileLabel, { color: '#0C4A6E' }]} numberOfLines={1}>
              Nạp ví
            </Text>
          </Pressable>

          {/* Ngân hàng — Tím hoàng gia */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setShowBankModal(true);
            }}
            style={({ pressed }) => [
              styles.actionTile,
              styles.actionTileViolet,
              pressed && styles.actionTilePressed,
            ]}
          >
            <View style={[styles.actionIconCircle, { backgroundColor: '#7C3AED' }]}>
              <Bank size={18} color="#FFFFFF" weight="fill" />
            </View>
            <Text style={[styles.actionTileLabel, { color: '#4C1D95' }]} numberOfLines={1}>
              Ngân hàng
            </Text>
          </Pressable>

          {/* Sao kê — Hổ phách */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              Toast.show({
                type: 'info',
                text1: 'Sao kê thu nhập',
                text2: 'Đã xuất báo cáo quyết toán & sao kê tháng này.',
              });
            }}
            style={({ pressed }) => [
              styles.actionTile,
              styles.actionTileAmber,
              pressed && styles.actionTilePressed,
            ]}
          >
            <View style={[styles.actionIconCircle, { backgroundColor: '#D97706' }]}>
              <Receipt size={18} color="#FFFFFF" weight="fill" />
            </View>
            <Text style={[styles.actionTileLabel, { color: '#78350F' }]} numberOfLines={1}>
              Sao kê
            </Text>
          </Pressable>
        </Animated.View>

        {/* ─── 3. Hai thẻ KPI Dòng tiền đa sắc ─── */}
        <Animated.View
          entering={FadeInDown.duration(380).delay(90)}
          style={styles.cashflowRow}
        >
          <LinearGradient
            colors={['#0284C7', '#00B37D']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.cashflowCard}
          >
            <View style={styles.cashflowOrb} pointerEvents="none" />
            <View style={styles.cashflowHeader}>
              <View style={styles.cashflowIconGlass}>
                <Coins size={15} color="#FFFFFF" weight="fill" />
              </View>
              <Text style={styles.cashflowLabel}>Tổng thu nhập</Text>
            </View>
            <Text style={styles.cashflowValue} numberOfLines={1}>
              {hideBalance ? '•••••• ₫' : formatCurrency(wallet.totalEarned)}
            </Text>
          </LinearGradient>

          <LinearGradient
            colors={['#4F46E5', '#7C3AED']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.cashflowCard}
          >
            <View style={styles.cashflowOrb} pointerEvents="none" />
            <View style={styles.cashflowHeader}>
              <View style={styles.cashflowIconGlass}>
                <Wallet size={15} color="#FFFFFF" weight="fill" />
              </View>
              <Text style={styles.cashflowLabel}>Tổng đã rút</Text>
            </View>
            <Text style={styles.cashflowValue} numberOfLines={1}>
              {hideBalance ? '•••••• ₫' : formatCurrency(wallet.totalWithdrawn)}
            </Text>
          </LinearGradient>
        </Animated.View>

        {/* ─── 4. Biểu đồ Doanh thu tuần này (Tooltip gọn 1 dòng + Cột Gradient) ─── */}
        <Animated.View
          entering={FadeInDown.duration(400).delay(130)}
          style={styles.chartCard}
        >
          <View style={styles.chartHeader}>
            <View style={styles.chartTitleRow}>
              <LinearGradient
                colors={['#009EFD', '#00C896']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.sectionIconTile}
              >
                <TrendUp size={15} color="#FFFFFF" weight="bold" />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <Text style={styles.chartTitle}>Doanh thu tuần này</Text>
                <Text style={styles.chartSubtitle} numberOfLines={1}>
                  {selectedDay.fullLabel}:{' '}
                  <Text style={styles.chartSubtitleHighlight}>
                    {formatCurrency(selectedDay.amount)}
                  </Text>
                </Text>
              </View>
            </View>

            <View style={styles.growthPill}>
              <TrendUp size={12} color="#047857" weight="bold" />
              <Text style={styles.growthPillText}>+18.4%</Text>
            </View>
          </View>

          <View style={styles.barsContainer}>
            {WEEKLY_DATA.map((item, idx) => {
              const isSelected = selectedDayIndex === idx;
              return (
                <Pressable
                  key={item.day}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setSelectedDayIndex(idx);
                  }}
                  style={styles.barCol}
                >
                  <View style={styles.barWrapper}>
                    {isSelected && (
                      <View style={styles.barTooltipWrap}>
                        <View style={styles.barTooltip}>
                          <Text style={styles.barTooltipText} numberOfLines={1}>
                            {formatCompactAmount(item.amount)}
                          </Text>
                        </View>
                        <View style={styles.barTooltipArrow} />
                      </View>
                    )}

                    {isSelected ? (
                      <LinearGradient
                        colors={['#009EFD', '#00C896']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 0, y: 1 }}
                        style={[styles.barFill, styles.barFillSelectedShadow, { height: item.height }]}
                      />
                    ) : (
                      <View
                        style={[
                          styles.barFill,
                          { height: item.height },
                          item.active ? styles.barFillPeakIdle : styles.barFillInactive,
                        ]}
                      />
                    )}
                  </View>

                  <View style={[styles.barDayPill, isSelected && styles.barDayPillActive]}>
                    <Text
                      style={[
                        styles.barLabel,
                        isSelected && styles.barLabelActive,
                      ]}
                    >
                      {item.day}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>

        {/* ─── 5. Quy định ký quỹ đối tác (Gọn gàng, dịu mắt) ─── */}
        <Animated.View
          entering={FadeInDown.duration(420).delay(160)}
          style={styles.policyCard}
        >
          <View style={styles.policyIconTile}>
            <Info size={16} color="#FFFFFF" weight="fill" />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.policyTitle}>Quy định ký quỹ đối tác</Text>
            <Text style={styles.policyText}>
              Duy trì tối thiểu {formatCurrency(minBalanceAmount)} trong ví để hệ thống tự động khấu trừ phí nền tảng khi hoàn thành chuyến xe.
            </Text>
          </View>
        </Animated.View>

        {/* ─── 6. Lịch sử biến động số dư (Phân màu ngữ nghĩa + Bộ lọc nhanh) ─── */}
        <Animated.View
          entering={FadeInDown.duration(440).delay(190)}
          style={styles.historyCard}
        >
          <View style={styles.historyHeader}>
            <View style={styles.historyTitleWrap}>
              <LinearGradient
                colors={['#059669', '#14B8A6']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.sectionIconTile}
              >
                <Receipt size={15} color="#FFFFFF" weight="fill" />
              </LinearGradient>
              <Text style={styles.historyTitle}>Lịch sử biến động</Text>
            </View>
            <Text style={styles.historyCountText}>
              {filteredTransactions.length} giao dịch
            </Text>
          </View>

          {/* Bộ lọc nhanh Tất cả / Thu vào / Chi ra */}
          <View style={styles.filterPillsRow}>
            {(
              [
                { key: 'ALL', label: 'Tất cả' },
                { key: 'IN', label: 'Thu vào' },
                { key: 'OUT', label: 'Chi ra' },
              ] as const
            ).map((tab) => {
              const active = txFilter === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setTxFilter(tab.key);
                  }}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      active && styles.filterPillTextActive,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {filteredTransactions.length === 0 ? (
            <View style={styles.txEmptyBox}>
              <Receipt size={24} color="#94A3B8" weight="duotone" />
              <Text style={styles.txEmptyText}>
                Chưa có giao dịch nào trong mục này.
              </Text>
            </View>
          ) : (
            <View style={styles.transactionsList}>
              {filteredTransactions.map((tx, idx) => {
                const isPositive = tx.amount > 0;
                const isWithdraw = tx.type === 'WITHDRAW' || tx.type === 'WITHDRAWAL';
                const isFee = tx.type === 'FEE' || (!isPositive && !isWithdraw);
                const isBonus = tx.type === 'BONUS';

                const txVisual = isWithdraw
                  ? {
                      iconBg: '#FEE2E2',
                      tagBg: '#FEF2F2',
                      tagText: '#B91C1C',
                      tagLabel: 'Rút tiền',
                      amountColor: '#DC2626',
                    }
                  : isFee
                  ? {
                      iconBg: '#FEF3C7',
                      tagBg: '#FFFBEB',
                      tagText: '#B45309',
                      tagLabel: 'Phí nền tảng',
                      amountColor: '#B45309',
                    }
                  : isBonus
                  ? {
                      iconBg: '#EDE9FE',
                      tagBg: '#F5F3FF',
                      tagText: '#6D28D9',
                      tagLabel: 'Thưởng',
                      amountColor: '#059669',
                    }
                  : {
                      iconBg: '#DCFCE7',
                      tagBg: '#ECFDF5',
                      tagText: '#047857',
                      tagLabel: 'Thu nhập',
                      amountColor: '#059669',
                    };

                return (
                  <View key={tx.id || idx}>
                    <View style={styles.txRow}>
                      <View
                        style={[
                          styles.txIconBox,
                          { backgroundColor: txVisual.iconBg },
                        ]}
                      >
                        {isWithdraw ? (
                          <ArrowUpRight size={18} color="#DC2626" weight="bold" />
                        ) : isFee ? (
                          <Receipt size={17} color="#D97706" weight="fill" />
                        ) : isBonus ? (
                          <Sparkle size={17} color="#7C3AED" weight="fill" />
                        ) : (
                          <ArrowDownLeft size={18} color="#059669" weight="bold" />
                        )}
                      </View>

                      <View style={styles.txInfo}>
                        <Text style={styles.txTitle} numberOfLines={1}>
                          {tx.title}
                        </Text>
                        <View style={styles.txMetaRow}>
                          <View
                            style={[
                              styles.txTypePill,
                              { backgroundColor: txVisual.tagBg },
                            ]}
                          >
                            <Text
                              style={[
                                styles.txTypeText,
                                { color: txVisual.tagText },
                              ]}
                            >
                              {txVisual.tagLabel}
                            </Text>
                          </View>
                          <Text style={styles.txTime} numberOfLines={1}>
                            {tx.time}
                          </Text>
                        </View>
                      </View>

                      <Text
                        style={[
                          styles.txAmount,
                          { color: txVisual.amountColor },
                        ]}
                      >
                        {isPositive ? '+' : ''}
                        {tx.amount.toLocaleString('vi-VN')} đ
                      </Text>
                    </View>

                    {idx < filteredTransactions.length - 1 && (
                      <View style={styles.txDivider} />
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </Animated.View>
      </ScrollView>

      {/* ══════════════════════════════════════════════════ */}
      {/* ─── MODAL: RÚT TIỀN VỀ TÀI KHOẢN ─── */}
      {/* ══════════════════════════════════════════════════ */}
      <Modal
        visible={showWithdrawModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowWithdrawModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Rút tiền về tài khoản</Text>
                <Text style={styles.modalSubtitle}>
                  Khả dụng để rút:{' '}
                  {formatCurrency(Math.max(0, wallet.availableBalance - minBalanceAmount))}
                </Text>
              </View>
              <Pressable
                onPress={() => setShowWithdrawModal(false)}
                style={styles.modalCloseBtn}
              >
                <X size={19} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            {wallet?.bankAccount ? (
              <View style={styles.bankPreviewBox}>
                <View style={styles.bankLogoBox}>
                  {getBankLogoUrl(wallet.bankBin || wallet.bankName) ? (
                    <Image
                      source={{ uri: getBankLogoUrl(wallet.bankBin || wallet.bankName)! }}
                      style={styles.bankLogoImg}
                    />
                  ) : (
                    <Bank size={20} color="#047857" weight="fill" />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bankName}>{wallet.bankName}</Text>
                  <Text style={styles.bankNumber} numberOfLines={1}>
                    {wallet.bankAccount} · {wallet.bankHolder}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setShowWithdrawModal(false);
                    setShowBankModal(true);
                  }}
                  hitSlop={8}
                  style={styles.changeBankPill}
                >
                  <Text style={styles.changeBankText}>Đổi</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  setShowWithdrawModal(false);
                  setShowBankModal(true);
                }}
                style={[
                  styles.bankPreviewBox,
                  { borderColor: '#F59E0B', backgroundColor: '#FFFBEB' },
                ]}
              >
                <Bank size={22} color="#D97706" weight="fill" />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.bankName, { color: '#92400E' }]}>
                    Chưa liên kết ngân hàng
                  </Text>
                  <Text style={[styles.bankNumber, { color: '#B45309' }]}>
                    Chạm vào đây để thêm tài khoản ngân hàng nhận tiền
                  </Text>
                </View>
              </Pressable>
            )}

            <Text style={[styles.inputLabel, { marginTop: Spacing.md }]}>
              Số tiền muốn rút (VNĐ)
            </Text>
            <View style={styles.amountInputWrapper}>
              <TextInput
                style={styles.amountInput}
                keyboardType="numeric"
                value={parseInt(withdrawAmount.replace(/\D/g, '') || '0', 10).toLocaleString('vi-VN')}
                onChangeText={(val) => setWithdrawAmount(val.replace(/\D/g, ''))}
                placeholder="1.000.000"
                placeholderTextColor={Colors.neutral[400]}
              />
              <Text style={styles.amountCurrency}>đ</Text>
            </View>

            <View style={styles.quickAmountRow}>
              {['100000', '200000', '500000', '1000000', '2000000'].map((amt) => {
                const isSelected = withdrawAmount === amt;
                return (
                  <Pressable
                    key={amt}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setWithdrawAmount(amt);
                    }}
                    style={[
                      styles.quickAmountChip,
                      isSelected && styles.quickAmountChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.quickAmountText,
                        isSelected && styles.quickAmountTextActive,
                      ]}
                    >
                      {formatCompactAmount(parseInt(amt, 10))}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={handleWithdraw}
              disabled={isProcessing}
              style={[styles.primaryCtaWrap, isProcessing && { opacity: 0.65 }]}
            >
              <LinearGradient
                colors={['#009EFD', '#00C896']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.primaryCtaGradient}
              >
                {isProcessing ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryCtaText}>Gửi yêu cầu rút tiền</Text>
                )}
              </LinearGradient>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ══════════════════════════════════════════════════ */}
      {/* ─── MODAL: TÀI KHOẢN NGÂN HÀNG LIÊN KẾT ─── */}
      {/* ══════════════════════════════════════════════════ */}
      <Modal
        visible={showBankModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowBankModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Tài khoản ngân hàng liên kết</Text>
              <Pressable
                onPress={() => setShowBankModal(false)}
                style={styles.modalCloseBtn}
              >
                <X size={19} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            <Text style={styles.inputLabel}>Ngân hàng thụ hưởng</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginVertical: 8, maxHeight: 48 }}
              contentContainerStyle={{ paddingVertical: 2, paddingHorizontal: 2 }}
            >
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {POPULAR_BANKS.map((b) => {
                  const isSelected = selectedBank.bin === b.bin;
                  return (
                    <Pressable
                      key={b.bin}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setSelectedBank(b);
                      }}
                      style={[
                        styles.bankSelectorChip,
                        isSelected && styles.bankSelectorChipActive,
                      ]}
                    >
                      <View style={styles.bankChipLogoWrap}>
                        <Image source={{ uri: b.logoUrl }} style={styles.bankChipLogoImg} />
                      </View>
                      <Text
                        style={[
                          styles.bankChipText,
                          isSelected && styles.bankChipTextActive,
                        ]}
                      >
                        {b.shortName}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            <View style={styles.selectedBankBanner}>
              <View style={styles.bankLogoBox}>
                <Image source={{ uri: selectedBank.logoUrl }} style={styles.bankLogoImg} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.selectedBankName}>{selectedBank.name}</Text>
                <Text style={styles.selectedBankMeta}>
                  Mã BIN VietQR: {selectedBank.bin} · {selectedBank.shortName}
                </Text>
              </View>
            </View>

            <Text style={[styles.inputLabel, { marginTop: Spacing.sm }]}>
              Số tài khoản ngân hàng
            </Text>
            <View style={styles.amountInputWrapper}>
              <TextInput
                style={styles.amountInput}
                keyboardType="numeric"
                value={bankAccNumber}
                onChangeText={setBankAccNumber}
                placeholder="VD: 0123456789"
                placeholderTextColor={Colors.neutral[400]}
              />
            </View>

            <Text style={[styles.inputLabel, { marginTop: Spacing.sm }]}>
              Tên chủ tài khoản (In hoa không dấu)
            </Text>
            <View style={styles.amountInputWrapper}>
              <TextInput
                style={styles.amountInput}
                autoCapitalize="characters"
                value={bankAccHolder}
                onChangeText={(val) => setBankAccHolder(val.toUpperCase())}
                placeholder="VD: NGUYEN VAN A"
                placeholderTextColor={Colors.neutral[400]}
              />
            </View>

            <Pressable
              onPress={handleSaveBankAccount}
              disabled={isSavingBank}
              style={[styles.primaryCtaWrap, isSavingBank && { opacity: 0.65 }]}
            >
              <LinearGradient
                colors={['#009EFD', '#00C896']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.primaryCtaGradient}
              >
                {isSavingBank ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryCtaText}>Lưu thông tin ngân hàng</Text>
                )}
              </LinearGradient>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ══════════════════════════════════════════════════ */}
      {/* ─── MODAL: NẠP TIỀN VÀO VÍ ĐỐI TÁC ─── */}
      {/* ══════════════════════════════════════════════════ */}
      <Modal
        visible={showTopUpModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowTopUpModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nạp tiền vào ví đối tác</Text>
              <Pressable
                onPress={() => setShowTopUpModal(false)}
                hitSlop={8}
                style={styles.modalCloseBtn}
              >
                <X size={19} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            <View style={styles.topUpBannerBox}>
              <View style={styles.topUpBannerIcon}>
                <CreditCard size={20} color="#FFFFFF" weight="fill" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.topUpBannerTitle}>Cổng thanh toán PayOS (VietQR)</Text>
                <Text style={styles.topUpBannerSub}>
                  Nạp tiền tự động 24/7, 0% phí giao dịch. Tiền cộng vào ví tức thì.
                </Text>
              </View>
            </View>

            <Text style={[styles.inputLabel, { marginTop: Spacing.md }]}>
              Số tiền muốn nạp (VNĐ)
            </Text>
            <View style={styles.amountInputWrapper}>
              <TextInput
                style={styles.amountInput}
                keyboardType="numeric"
                value={parseInt(topUpAmount.replace(/\D/g, '') || '0', 10).toLocaleString('vi-VN')}
                onChangeText={(val) => setTopUpAmount(val.replace(/\D/g, ''))}
                placeholder="200.000"
                placeholderTextColor={Colors.neutral[400]}
              />
              <Text style={styles.amountCurrency}>đ</Text>
            </View>

            <View style={styles.quickAmountRow}>
              {['50000', '100000', '200000', '500000', '1000000'].map((amt) => {
                const isSelected = topUpAmount === amt;
                return (
                  <Pressable
                    key={amt}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setTopUpAmount(amt);
                    }}
                    style={[
                      styles.quickAmountChip,
                      isSelected && styles.quickTopUpChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.quickAmountText,
                        isSelected && styles.quickTopUpTextActive,
                      ]}
                    >
                      {formatCompactAmount(parseInt(amt, 10))}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.topUpMinHelp}>* Số tiền nạp tối thiểu là 10.000 đ</Text>

            <Pressable
              onPress={handleCreateTopUp}
              disabled={isCreatingTopUp}
              style={[styles.primaryCtaWrap, isCreatingTopUp && { opacity: 0.65 }]}
            >
              <LinearGradient
                colors={['#0284C7', '#009EFD']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.primaryCtaGradient}
              >
                {isCreatingTopUp ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <View style={styles.btnRowCenter}>
                    <QrCode size={18} color="#FFFFFF" weight="bold" />
                    <Text style={styles.primaryCtaText}>Tạo mã thanh toán VietQR</Text>
                  </View>
                )}
              </LinearGradient>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ══════════════════════════════════════════════════ */}
      {/* ─── MODAL: THANH TOÁN PAYOS VIETQR ─── */}
      {/* ══════════════════════════════════════════════════ */}
      <Modal
        visible={showPaymentModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPaymentModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, styles.paymentModalCard]}>
            <View style={styles.modalHeader}>
              <View style={styles.payHeaderTitleBox}>
                <View style={styles.vietqrIconBadge}>
                  <QrCode size={18} color="#0284C7" weight="bold" />
                </View>
                <View>
                  <Text style={styles.modalTitle}>Thanh toán VietQR</Text>
                  <Text style={styles.payOrderCodeText}>
                    Đơn hàng #{paymentData?.orderCode}
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={() => setShowPaymentModal(false)}
                hitSlop={8}
                style={styles.modalCloseBtn}
              >
                <X size={19} color={Colors.neutral[600]} weight="bold" />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 500 }}>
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

                  <Pressable
                    onPress={handleSaveQR}
                    disabled={isSavingQR}
                    style={styles.saveQrActionBtn}
                  >
                    {isSavingQR ? (
                      <ActivityIndicator size="small" color="#0284C7" />
                    ) : (
                      <View style={styles.btnRowCenter}>
                        <DownloadSimple size={17} color="#0284C7" weight="bold" />
                        <Text style={styles.saveQrActionText}>
                          Lưu mã QR vào thư viện ảnh
                        </Text>
                      </View>
                    )}
                  </Pressable>
                </View>
              )}

              <View style={styles.pollingNoticeBox}>
                <ActivityIndicator size="small" color="#0284C7" />
                <Text style={styles.pollingNoticeText}>
                  Đang chờ xác nhận chuyển khoản... Số dư ví tự động cập nhật sau 3 – 5 giây.
                </Text>
              </View>

              {paymentData && (
                <View style={styles.transferDetailsBox}>
                  <View style={styles.transferDetailRow}>
                    <Text style={styles.detailLabel}>Chủ tài khoản</Text>
                    <Text style={styles.detailValueBold}>{paymentData.accountName}</Text>
                  </View>
                  <View style={styles.dividerThin} />

                  <View style={styles.transferDetailRow}>
                    <Text style={styles.detailLabel}>Số tài khoản</Text>
                    <View style={styles.copyRow}>
                      <Text style={[styles.detailValueBold, { color: '#0284C7' }]}>
                        {paymentData.accountNumber}
                      </Text>
                      <Pressable
                        onPress={() => copyToClipboard(paymentData.accountNumber, 'Số tài khoản')}
                        style={styles.copyBtn}
                      >
                        <Copy size={14} color="#0284C7" weight="bold" />
                        <Text style={styles.copyBtnText}>Chép</Text>
                      </Pressable>
                    </View>
                  </View>
                  <View style={styles.dividerThin} />

                  <View style={styles.transferDetailRow}>
                    <Text style={styles.detailLabel}>Số tiền</Text>
                    <View style={styles.copyRow}>
                      <Text style={[styles.detailValueBold, { color: '#047857' }]}>
                        {paymentData.amount.toLocaleString('vi-VN')} đ
                      </Text>
                      <Pressable
                        onPress={() => copyToClipboard(String(paymentData.amount), 'Số tiền')}
                        style={[styles.copyBtn, { backgroundColor: '#ECFDF5' }]}
                      >
                        <Copy size={14} color="#047857" weight="bold" />
                        <Text style={[styles.copyBtnText, { color: '#047857' }]}>Chép</Text>
                      </Pressable>
                    </View>
                  </View>
                  <View style={styles.dividerThin} />

                  <View style={styles.transferDetailRow}>
                    <Text style={styles.detailLabel}>Nội dung</Text>
                    <View style={styles.copyRow}>
                      <Text style={[styles.detailValueBold, { color: '#B45309' }]}>
                        {paymentData.description}
                      </Text>
                      <Pressable
                        onPress={() =>
                          copyToClipboard(paymentData.description, 'Nội dung chuyển khoản')
                        }
                        style={[styles.copyBtn, { backgroundColor: '#FEF3C7' }]}
                      >
                        <Copy size={14} color="#B45309" weight="bold" />
                        <Text style={[styles.copyBtnText, { color: '#B45309' }]}>Chép</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              )}

              <View style={styles.paymentActionsContainer}>
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync();
                    setShowAppChooser(true);
                  }}
                  style={styles.openBankWalletBtn}
                >
                  <DeviceMobile size={18} color="#FFFFFF" weight="bold" />
                  <Text style={styles.openBankWalletText}>
                    Mở app Ngân hàng / Ví điện tử
                  </Text>
                </Pressable>

                {paymentData?.checkoutUrl && (
                  <Pressable
                    onPress={handleOpenPayOSBrowser}
                    style={styles.openBrowserBtn}
                  >
                    <ArrowSquareOut size={18} color="#0284C7" weight="bold" />
                    <Text style={styles.openBrowserText}>Mở trang thanh toán PayOS</Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={handleManualCheckPayment}
                  disabled={isCheckingPayment}
                  style={[styles.primaryCtaWrap, { marginTop: 0 }, isCheckingPayment && { opacity: 0.65 }]}
                >
                  <LinearGradient
                    colors={['#009EFD', '#00C896']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.primaryCtaGradient}
                  >
                    {isCheckingPayment ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <Text style={styles.primaryCtaText}>Tôi đã chuyển khoản xong</Text>
                    )}
                  </LinearGradient>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ══════════════════════════════════════════════════ */}
      {/* ─── MODAL: CHỌN APP NGÂN HÀNG / VÍ ĐIỆN TỬ ─── */}
      {/* ══════════════════════════════════════════════════ */}
      <Modal
        visible={showAppChooser}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAppChooser(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, styles.appChooserCard]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Chọn ứng dụng thanh toán</Text>
                <Text style={styles.modalSubtitle}>
                  Tự động điền thông tin hoặc sao chép nội dung chuyển khoản
                </Text>
              </View>
              <Pressable
                onPress={() => setShowAppChooser(false)}
                hitSlop={8}
                style={styles.modalCloseBtn}
              >
                <X size={19} color={Colors.neutral[600]} weight="bold" />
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
                  style={({ pressed }) => [
                    styles.appItemPressable,
                    pressed && { backgroundColor: '#F1F5F9' },
                  ]}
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
                              ? { backgroundColor: '#ECFDF5' }
                              : { backgroundColor: '#FDF2F8' },
                          ]}
                        >
                          <Text
                            style={[
                              styles.appBadgeText,
                              app.type === 'bank' ? { color: '#047857' } : { color: '#A50064' },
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
                  <ArrowUpRight size={16} color={Colors.neutral[400]} weight="bold" />
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: SCREEN_BG,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: '#64748B',
  },

  // ── Header Gradient bo góc đồng bộ SmartRide ──
  heroHeader: {
    paddingHorizontal: Spacing.base,
    paddingBottom: 60,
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
    bottom: -32,
    left: -22,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 2,
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  verifiedGlassPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  verifiedGlassText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#FFFFFF',
  },
  headerCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── Nội dung cuộn gối lên Header ──
  scrollOverlap: {
    flex: 1,
    marginTop: -44,
  },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    gap: 14,
  },

  // ── 1. Thẻ SmartRide Partner Pay Card ──
  partnerCard: {
    borderRadius: 24,
    padding: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    shadowColor: '#064E3B',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    elevation: 8,
  },
  cardOrbTopRight: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(42, 245, 152, 0.14)',
    top: -64,
    right: -40,
  },
  cardOrbBottomLeft: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(0, 158, 253, 0.14)',
    bottom: -54,
    left: -36,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  cardBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardChipIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBrandName: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  cardTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  cardStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(110, 231, 183, 0.3)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  statusDotLive: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#34D399',
  },
  cardStatusText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#A7F3D0',
  },
  eyeToggleBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBalanceBlock: {
    marginBottom: 14,
  },
  balanceLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: 'rgba(226, 232, 240, 0.78)',
    letterSpacing: 0.8,
  },
  balanceAmount: {
    fontFamily: FontFamily.bold,
    fontSize: 31,
    color: '#FFFFFF',
    letterSpacing: -0.6,
    marginTop: 3,
  },
  cardMetricsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  cardMetricGlass: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 2,
  },
  cardMetricLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: 'rgba(226, 232, 240, 0.8)',
  },
  cardMetricValue: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  linkedBankStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  linkedBankStripText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#E2E8F0',
  },

  // ── 2. 4 Thẻ Thao tác nhanh đa sắc ──
  quickActionsGrid: {
    flexDirection: 'row',
    gap: 9,
  },
  actionTile: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 7,
    elevation: 2,
  },
  actionTilePressed: {
    opacity: 0.86,
    transform: [{ scale: 0.96 }],
  },
  actionTileEmerald: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  actionTileSky: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
  },
  actionTileViolet: {
    backgroundColor: '#F5F3FF',
    borderColor: '#DDD6FE',
  },
  actionTileAmber: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  actionIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTileLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },

  // ── 3. Hai thẻ KPI Dòng tiền đa sắc ──
  cashflowRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cashflowCard: {
    flex: 1,
    borderRadius: 18,
    padding: 13,
    gap: 7,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.12,
    shadowRadius: 9,
    elevation: 3,
  },
  cashflowOrb: {
    position: 'absolute',
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    right: -18,
    top: -18,
  },
  cashflowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  cashflowIconGlass: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cashflowLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.92)',
  },
  cashflowValue: {
    fontFamily: FontFamily.bold,
    fontSize: 16.5,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },

  // ── 4. Biểu đồ Doanh thu tuần này ──
  chartCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5EEF0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16,
  },
  chartTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  sectionIconTile: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  chartTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: '#0F172A',
  },
  chartSubtitle: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  chartSubtitleHighlight: {
    fontFamily: FontFamily.bold,
    color: '#047857',
  },
  growthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  growthPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#047857',
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 164,
    paddingTop: 32,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  barWrapper: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    width: '100%',
    position: 'relative',
  },
  barTooltipWrap: {
    position: 'absolute',
    bottom: '100%',
    marginBottom: 5,
    alignItems: 'center',
    zIndex: 10,
  },
  barTooltip: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 7,
    minWidth: 44,
    alignItems: 'center',
  },
  barTooltipText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#FFFFFF',
  },
  barTooltipArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 4,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#0F172A',
  },
  barFill: {
    width: 22,
    borderRadius: 10,
  },
  barFillSelectedShadow: {
    shadowColor: '#009EFD',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 6,
    elevation: 3,
  },
  barFillPeakIdle: {
    backgroundColor: '#A7F3D0',
  },
  barFillInactive: {
    backgroundColor: '#E2E8F0',
  },
  barDayPill: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: Radius.full,
  },
  barDayPillActive: {
    backgroundColor: '#ECFDF5',
  },
  barLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#64748B',
  },
  barLabelActive: {
    fontFamily: FontFamily.bold,
    color: '#047857',
  },

  // ── 5. Quy định ký quỹ đối tác ──
  policyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  policyIconTile: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#0D9488',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  policyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#115E59',
  },
  policyText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#0F766E',
    lineHeight: 17,
  },

  // ── 6. Lịch sử biến động số dư ──
  historyCard: {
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
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  historyTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  historyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: '#0F172A',
  },
  historyCountText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#64748B',
  },
  filterPillsRow: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 3,
    gap: 4,
  },
  filterPill: {
    flex: 1,
    paddingVertical: 6.5,
    borderRadius: 9,
    alignItems: 'center',
  },
  filterPillActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
  },
  filterPillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#64748B',
  },
  filterPillTextActive: {
    fontFamily: FontFamily.bold,
    color: '#047857',
  },
  txEmptyBox: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  txEmptyText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#64748B',
  },
  transactionsList: {
    gap: 2,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 10,
  },
  txIconBox: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  txInfo: {
    flex: 1,
    gap: 4,
  },
  txTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  txMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  txTypePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  txTypeText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
  },
  txTime: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#64748B',
    flexShrink: 1,
  },
  txAmount: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    flexShrink: 0,
  },
  txDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },

  // ══════════════════════════════════════════════════
  // ── MODALS ──
  // ══════════════════════════════════════════════════
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    justifyContent: 'center',
    paddingHorizontal: Spacing.base,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 8,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17.5,
    color: '#0F172A',
  },
  modalSubtitle: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bankPreviewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 11,
  },
  bankLogoBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  bankLogoImg: {
    width: 30,
    height: 30,
    resizeMode: 'contain',
  },
  bankName: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  bankNumber: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  changeBankPill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  changeBankText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#047857',
  },
  inputLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: '#334155',
    marginBottom: 6,
  },
  amountInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
  },
  amountInput: {
    flex: 1,
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: '#0F172A',
  },
  amountCurrency: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#64748B',
    marginLeft: 6,
  },
  quickAmountRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  quickAmountChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  quickAmountChipActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  quickAmountText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#475569',
  },
  quickAmountTextActive: {
    color: '#047857',
  },
  quickTopUpChipActive: {
    backgroundColor: '#E0F2FE',
    borderColor: '#0284C7',
  },
  quickTopUpTextActive: {
    color: '#0369A1',
  },
  topUpMinHelp: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 8,
  },
  primaryCtaWrap: {
    marginTop: 16,
    borderRadius: 14,
    overflow: 'hidden',
  },
  primaryCtaGradient: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaText: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#FFFFFF',
  },
  btnRowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },

  // Bank Selector
  bankSelectorChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 11,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  bankSelectorChipActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  bankChipLogoWrap: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0.5,
    borderColor: '#E2E8F0',
    padding: 2,
  },
  bankChipLogoImg: {
    width: 20,
    height: 20,
    resizeMode: 'contain',
  },
  bankChipText: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#334155',
  },
  bankChipTextActive: {
    color: '#047857',
  },
  selectedBankBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 14,
    padding: 10,
    marginTop: 2,
    marginBottom: 4,
    gap: 10,
  },
  selectedBankName: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#065F46',
  },
  selectedBankMeta: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#047857',
    marginTop: 1,
  },

  // Top-up & PayOS VietQR Modal
  topUpBannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 14,
    padding: 12,
  },
  topUpBannerIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#0284C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topUpBannerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0C4A6E',
  },
  topUpBannerSub: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#0369A1',
    marginTop: 2,
    lineHeight: 16,
  },
  paymentModalCard: {
    maxHeight: '90%',
  },
  payHeaderTitleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  vietqrIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  payOrderCodeText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#64748B',
  },
  qrCodeContainer: {
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    padding: 14,
    gap: 10,
    marginBottom: 12,
  },
  qrImage: {
    width: 210,
    height: 210,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
  },
  qrScanHint: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#475569',
    textAlign: 'center',
  },
  saveQrActionBtn: {
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radius.full,
  },
  saveQrActionText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#0369A1',
  },
  pollingNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 13,
    padding: 11,
    marginBottom: 12,
  },
  pollingNoticeText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#0369A1',
    lineHeight: 17,
  },
  transferDetailsBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 12,
    marginBottom: 14,
    gap: 8,
  },
  transferDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  detailLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#64748B',
  },
  detailValueBold: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#0F172A',
  },
  dividerThin: {
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  copyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  copyBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#0284C7',
  },
  paymentActionsContainer: {
    gap: 9,
    paddingBottom: 6,
  },
  openBankWalletBtn: {
    height: 46,
    borderRadius: 14,
    backgroundColor: '#0F172A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  openBankWalletText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  openBrowserBtn: {
    height: 44,
    borderRadius: 14,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  openBrowserText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0284C7',
  },

  // App Chooser Modal
  appChooserCard: {
    maxHeight: '85%',
  },
  appGridContainer: {
    gap: 8,
    paddingBottom: 8,
  },
  appItemPressable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 10,
  },
  appIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 11,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  appRealIcon: {
    width: '100%',
    height: '100%',
  },
  appNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  appNameText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  appBadgePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  appBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
  },
  appTypeHint: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
});
