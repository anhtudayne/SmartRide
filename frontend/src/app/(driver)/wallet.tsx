/**
 * SmartRide — Driver Wallet Screen (Thu nhập & Ví tài xế)
 *
 * Màn hình tài chính & thu nhập dành cho Tài xế đối tác:
 * - Khớp nghiệp vụ Class Diagram:
 *   + DriverWallet: balance, minimum_balance, topUp(), deductFee(), hasSufficientBalance()
 *   + WalletTransaction: type, amount, balance_after, description, created_at
 * - Thẻ SmartRide Partner Pay Card sang trọng với số dư khả dụng & tiền ký quỹ
 * - Thao tác nhanh: Rút tiền về tài khoản ngân hàng liên kết & Nạp tiền duy trì số dư
 * - Biểu đồ thống kê thu nhập theo tuần (Thứ 2 - CN)
 * - Lịch sử biến động số dư chi tiết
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
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  Bank,
  Receipt,
  TrendUp,
  ShieldCheck,
  CheckCircle,
  X,
  CreditCard,
  Sparkle,
  Info,
  Copy,
  QrCode,
  ArrowSquareOut,
  DeviceMobile,
  DownloadSimple,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius, IconSize } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { formatCurrency } from '@/utils/formatters';
import { StatusChip } from '@/components/common/StatusChip';
import {
  getDriverWallet,
  withdrawDriverWallet,
  createDriverTopUpLink,
  checkDriverTopUpStatus,
  updateDriverBankAccount,
  requestDriverWithdrawal,
  type WalletInfo,
  type TopUpLinkResponse,
  type DriverBankAccount,
} from '@/services/driverService';

const WEEKLY_DATA = [
  { day: 'T2', amount: 650000, height: 45 },
  { day: 'T3', amount: 820000, height: 60 },
  { day: 'T4', amount: 950000, height: 75 },
  { day: 'T5', amount: 700000, height: 50 },
  { day: 'T6', amount: 1200000, height: 95 },
  { day: 'T7', amount: 1450000, height: 110, active: true },
  { day: 'CN', amount: 850000, height: 65 },
];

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
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(5);

  // Bank Modal State (Liên kết & Chỉnh sửa ngân hàng)
  const [showBankModal, setShowBankModal] = useState(false);
  const [selectedBank, setSelectedBank] = useState<PopularBank>(POPULAR_BANKS[0]);
  const [bankAccNumber, setBankAccNumber] = useState('');
  const [bankAccHolder, setBankAccHolder] = useState('');
  const [isSavingBank, setIsSavingBank] = useState(false);

  const loadWallet = useCallback(async () => {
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
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadWallet();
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
            await loadWallet();
            Toast.show({
              type: 'success',
              text1: 'Nạp tiền thành công! 🎉',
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
        await loadWallet();
        Toast.show({
          type: 'success',
          text1: 'Nạp tiền thành công! 🎉',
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
    // Chuẩn VietQR yêu cầu ba=SO_TAI_KHOAN@BIN
    if (app.type === 'bank' && app.appId) {
      const vietqrDeeplink = `https://dl.vietqr.io/pay?app=${app.appId}&ba=${paymentData.accountNumber}@${paymentData.bin || '970452'}&am=${paymentData.amount}&tn=${encodeURIComponent(paymentData.description)}&bn=${encodeURIComponent(paymentData.accountName)}`;
      try {
        await Linking.openURL(vietqrDeeplink);
        return;
      } catch (e) {
        console.warn('[VietQR] Could not open VietQR deeplink:', e);
      }
    }

    // 2. Nếu là ví điện tử hoặc fallback scheme native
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

    // 3. Nếu không mở được app trực tiếp: hướng dẫn người dùng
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
      ]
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
      await loadWallet();
      setShowBankModal(false);
      Toast.show({
        type: 'success',
        text1: 'Liên kết ngân hàng thành công! 🏦',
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
      await loadWallet();
      setShowWithdrawModal(false);
      Toast.show({
        type: 'success',
        text1: 'Đã gửi yêu cầu rút tiền! 💸',
        text2: `Yêu cầu rút ${num.toLocaleString('vi-VN')} đ đang chờ Admin đối soát & chuyển khoản.`,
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

  const handleTopUpNotice = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Toast.show({
      type: 'info',
      text1: 'Nạp ví SmartRide Đối tác',
      text2: 'Chuyển khoản VietQR để nạp tiền vào ví tức thì (0% phí)',
    });
  };

  if (loading || !wallet) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={BRAND_COLOR} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* ─── Ambient Aura Gradient Header ─── */}
      <LinearGradient
        colors={['#E6F9F2', '#F0FBF7', '#F8FAF9']}
        style={[styles.headerGradient, { paddingTop: Math.max(insets.top, 16) }]}
      >
        <View style={styles.headerContent}>
          <View>
            <Text style={styles.headerTitle}>Ví & Thu nhập</Text>
            <Text style={styles.headerSubtitle}>Quản lý tài chính đối tác tài xế</Text>
          </View>
          <View style={styles.badgeWrapper}>
            <ShieldCheck size={IconSize.xs} color={BRAND_COLOR} weight="fill" />
            <Text style={styles.badgeText}>Đã xác minh</Text>
          </View>
        </View>
      </LinearGradient>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ─── Digital Partner Card ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(50)}>
          <LinearGradient
            colors={['#064E3B', '#047857', '#065F46']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.cardGradient}
          >
            {/* Card Top */}
            <View style={styles.cardTop}>
              <View style={styles.cardBrandRow}>
                <View style={styles.cardChipIcon}>
                  <Sparkle size={IconSize.sm} color="#A7F3D0" weight="fill" />
                </View>
                <Text style={styles.cardBrandName}>SmartRide Partner</Text>
              </View>
              <View style={styles.cardStatusBadge}>
                <View style={styles.statusDotLive} />
                <Text style={styles.cardStatusText}>Hoạt động</Text>
              </View>
            </View>

            {/* Card Balance */}
            <View style={styles.cardBalanceContainer}>
              <Text style={styles.balanceLabel}>SỐ DƯ KHẢ DỤNG</Text>
              <Text style={styles.balanceAmount}>
                {formatCurrency(wallet.availableBalance)}
              </Text>
            </View>

            {/* Card Details Footer */}
            <View style={styles.cardFooter}>
              <View>
                <Text style={styles.cardFooterLabel}>TIỀN CHỜ QUYẾT TOÁN</Text>
                <Text style={styles.cardFooterValue}>
                  {formatCurrency(wallet.pendingBalance)}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.cardFooterLabel}>HẠN MỨC TỐI THIỂU</Text>
                <Text style={styles.cardFooterValue}>100.000 ₫</Text>
              </View>
            </View>
          </LinearGradient>
        </Animated.View>

        {/* ─── Quick Actions ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(100)} style={styles.quickActionsRow}>
          {/* Withdraw */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setShowWithdrawModal(true);
            }}
            style={styles.actionBtn}
          >
            <View style={[styles.actionIconBox, { backgroundColor: '#E6F9F2' }]}>
              <ArrowUpRight size={IconSize.md} color={BRAND_COLOR} weight="bold" />
            </View>
            <Text style={styles.actionBtnLabel}>Rút tiền</Text>
          </Pressable>

          {/* Top Up */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setShowTopUpModal(true);
            }}
            style={styles.actionBtn}
          >
            <View style={[styles.actionIconBox, { backgroundColor: '#EBF4FF' }]}>
              <ArrowDownLeft size={IconSize.md} color="#2563EB" weight="bold" />
            </View>
            <Text style={styles.actionBtnLabel}>Nạp ví</Text>
          </Pressable>

          {/* Linked Bank */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setShowBankModal(true);
            }}
            style={styles.actionBtn}
          >
            <View style={[styles.actionIconBox, { backgroundColor: '#F3E8FF' }]}>
              <Bank size={IconSize.md} color="#9333EA" weight="bold" />
            </View>
            <Text style={styles.actionBtnLabel}>Ngân hàng</Text>
          </Pressable>

          {/* Statements */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              Toast.show({
                type: 'info',
                text1: 'Sao kê thu nhập',
                text2: 'Đã xuất file quyết toán thuế & sao kê tháng này',
              });
            }}
            style={styles.actionBtn}
          >
            <View style={[styles.actionIconBox, { backgroundColor: '#FEF3C7' }]}>
              <Receipt size={IconSize.md} color="#D97706" weight="bold" />
            </View>
            <Text style={styles.actionBtnLabel}>Sao kê</Text>
          </Pressable>
        </Animated.View>

        {/* ─── Weekly Earnings Chart ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(150)} style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.chartTitle}>Doanh thu tuần này</Text>
              <Text style={styles.chartSubtitle}>
                {selectedDayIndex !== null
                  ? `${WEEKLY_DATA[selectedDayIndex].day}: ${formatCurrency(WEEKLY_DATA[selectedDayIndex].amount)}`
                  : 'Tổng: 6.620.000 ₫ • Đạt chỉ tiêu thưởng +15%'}
              </Text>
            </View>
            <StatusChip label="+18.4%" variant="success" size="sm" />
          </View>

          {/* Interactive Bars with tap-to-show value */}
          <View style={styles.barsContainer}>
            {WEEKLY_DATA.map((item, idx) => {
              const isSelected = selectedDayIndex === idx;
              return (
                <Pressable
                  key={idx}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setSelectedDayIndex(idx);
                  }}
                  style={styles.barCol}
                >
                  <View style={styles.barWrapper}>
                    {isSelected && (
                      <View style={styles.barTooltip}>
                        <Text style={styles.barTooltipText}>{Math.round(item.amount / 1000)}k</Text>
                      </View>
                    )}
                    <View
                      style={[
                        styles.barFill,
                        { height: item.height },
                        item.active
                          ? styles.barFillActive
                          : isSelected
                          ? styles.barFillSelected
                          : styles.barFillInactive,
                      ]}
                    />
                  </View>
                  <Text style={[styles.barLabel, (item.active || isSelected) && styles.barLabelActive]}>
                    {item.day}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>

        {/* ─── Balance Policy Note ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(200)} style={styles.policyCard}>
          <Info size={IconSize.sm} color={BRAND_COLOR} weight="fill" />
          <View style={{ flex: 1 }}>
            <Text style={styles.policyTitle}>Quy định ký quỹ đối tác</Text>
            <Text style={styles.policyText}>
              Tài xế cần duy trì số dư khả dụng tối thiểu 100.000 ₫ trong ví để hệ thống tự động khấu trừ phí nền tảng khi nhận và hoàn thành các chuyến xe ghép.
            </Text>
          </View>
        </Animated.View>

        {/* ─── Transaction History (WalletTransaction) ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(250)} style={styles.historyCard}>
          <View style={styles.historyHeader}>
            <Text style={styles.historyTitle}>Lịch sử biến động số dư</Text>
            <Text style={styles.historySub}>Gần đây nhất</Text>
          </View>

          <View style={styles.transactionsList}>
            {wallet.recentTransactions.map((tx, idx) => {
              const isPositive = tx.amount > 0;
              const isWithdraw = tx.type === 'WITHDRAW';
              const isBonus = tx.type === 'BONUS';

              return (
                <View key={tx.id || idx}>
                  <View style={styles.txRow}>
                    <View
                      style={[
                        styles.txIconBox,
                        isWithdraw
                          ? { backgroundColor: '#FEE2E2' }
                          : isBonus
                          ? { backgroundColor: '#FEF3C7' }
                          : { backgroundColor: '#E6F9F2' },
                      ]}
                    >
                      {isWithdraw ? (
                        <ArrowUpRight size={IconSize.sm} color={Colors.error.main} weight="bold" />
                      ) : isBonus ? (
                        <Sparkle size={IconSize.sm} color="#D97706" weight="fill" />
                      ) : (
                        <CreditCard size={IconSize.sm} color={BRAND_COLOR} weight="bold" />
                      )}
                    </View>

                    <View style={styles.txInfo}>
                      <Text style={styles.txTitle} numberOfLines={1}>
                        {tx.title}
                      </Text>
                      <Text style={styles.txTime}>{tx.time}</Text>
                    </View>

                    <Text
                      style={[
                        styles.txAmount,
                        isPositive ? styles.txAmountPositive : styles.txAmountNegative,
                      ]}
                    >
                      {isPositive ? '+' : ''}
                      {tx.amount.toLocaleString('vi-VN')} đ
                    </Text>
                  </View>

                  {idx < wallet.recentTransactions.length - 1 && (
                    <View style={styles.txDivider} />
                  )}
                </View>
              );
            })}
          </View>
        </Animated.View>
      </ScrollView>

      {/* ─── Withdraw Modal ─── */}
      <Modal visible={showWithdrawModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Rút tiền về tài khoản</Text>
              <Pressable
                onPress={() => setShowWithdrawModal(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </Pressable>
            </View>

            {wallet?.bankAccount ? (
              <View style={styles.bankPreviewBox}>
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 8,
                    backgroundColor: '#FFFFFF',
                    borderWidth: 1,
                    borderColor: '#E2E8F0',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 2,
                    marginRight: 8,
                  }}
                >
                  {getBankLogoUrl(wallet.bankBin || wallet.bankName) ? (
                    <Image
                      source={{ uri: getBankLogoUrl(wallet.bankBin || wallet.bankName)! }}
                      style={{ width: 30, height: 30, resizeMode: 'contain' }}
                    />
                  ) : (
                    <Bank size={IconSize.md} color={BRAND_COLOR} weight="fill" />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bankName}>{wallet.bankName}</Text>
                  <Text style={styles.bankNumber}>
                    {wallet.bankAccount} • {wallet.bankHolder}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setShowWithdrawModal(false);
                    setShowBankModal(true);
                  }}
                  hitSlop={8}
                >
                  <Text style={{ fontSize: 12, color: BRAND_COLOR, fontFamily: FontFamily.bold }}>
                    Đổi
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  setShowWithdrawModal(false);
                  setShowBankModal(true);
                }}
                style={[styles.bankPreviewBox, { borderColor: '#F59E0B', backgroundColor: '#FFFDF5' }]}
              >
                <Bank size={IconSize.md} color="#F59E0B" weight="fill" />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.bankName, { color: '#B45309' }]}>Chưa liên kết ngân hàng</Text>
                  <Text style={[styles.bankNumber, { color: '#D97706' }]}>
                    Bấm vào đây để thêm tài khoản ngân hàng nhận tiền
                  </Text>
                </View>
              </Pressable>
            )}

            <Text style={[styles.inputLabel, { marginTop: Spacing.md }]}>Số tiền muốn rút (VNĐ)</Text>
            <View style={styles.withdrawInputWrapper}>
              <TextInput
                style={styles.withdrawInput}
                keyboardType="numeric"
                value={parseInt(withdrawAmount.replace(/\D/g, '') || '0', 10).toLocaleString('vi-VN')}
                onChangeText={(val) => setWithdrawAmount(val.replace(/\D/g, ''))}
                placeholder="1.000.000"
                placeholderTextColor={Colors.neutral[400]}
              />
              <Text style={styles.withdrawCurrency}>đ</Text>
            </View>

            <View style={styles.quickWithdrawRow}>
              {['100000', '200000', '500000', '1000000', '2000000'].map((amt) => (
                <Pressable
                  key={amt}
                  onPress={() => setWithdrawAmount(amt)}
                  style={[
                    styles.quickWithdrawChip,
                    withdrawAmount === amt && { backgroundColor: '#E6F9F2', borderColor: BRAND_COLOR, borderWidth: 1 },
                  ]}
                >
                  <Text
                    style={[
                      styles.quickWithdrawText,
                      withdrawAmount === amt && { color: BRAND_COLOR },
                    ]}
                  >
                    {(parseInt(amt, 10) / 1000).toLocaleString('vi-VN')}k
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              onPress={handleWithdraw}
              disabled={isProcessing}
              style={[styles.confirmWithdrawBtn, isProcessing && { opacity: 0.6 }]}
            >
              {isProcessing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.confirmWithdrawText}>Gửi yêu cầu rút tiền</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* ─── Bank Account Modal (Liên kết & Chỉnh sửa ngân hàng) ─── */}
      <Modal
        visible={showBankModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowBankModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Tài khoản ngân hàng liên kết</Text>
              <Pressable
                onPress={() => setShowBankModal(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </Pressable>
            </View>

            <Text style={[styles.inputLabel, { marginTop: Spacing.xs }]}>Ngân hàng thụ hưởng</Text>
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
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 10,
                        backgroundColor: isSelected ? '#E6F9F2' : '#F8FAFC',
                        borderWidth: 1.5,
                        borderColor: isSelected ? BRAND_COLOR : '#E2E8F0',
                        gap: 6,
                      }}
                    >
                      <View
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 6,
                          backgroundColor: '#FFFFFF',
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderWidth: 0.5,
                          borderColor: '#E2E8F0',
                          padding: 2,
                        }}
                      >
                        <Image
                          source={{ uri: b.logoUrl }}
                          style={{ width: 20, height: 20, resizeMode: 'contain' }}
                        />
                      </View>
                      <Text
                        style={{
                          fontSize: 12,
                          fontFamily: FontFamily.bold,
                          color: isSelected ? BRAND_COLOR : Colors.neutral[800],
                        }}
                      >
                        {b.shortName}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            {/* Selected Bank Banner */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: '#F0FDF4',
                borderWidth: 1,
                borderColor: '#BBF7D0',
                borderRadius: Radius.md,
                padding: 10,
                marginTop: 2,
                marginBottom: Spacing.xs,
                gap: 10,
              }}
            >
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 8,
                  backgroundColor: '#FFFFFF',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1,
                  borderColor: '#DCFCE7',
                  padding: 3,
                }}
              >
                <Image
                  source={{ uri: selectedBank.logoUrl }}
                  style={{ width: 30, height: 30, resizeMode: 'contain' }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FontFamily.bold, fontSize: 13, color: '#166534' }}>
                  {selectedBank.name}
                </Text>
                <Text style={{ fontFamily: FontFamily.medium, fontSize: 11, color: '#15803D' }}>
                  Mã BIN VietQR: {selectedBank.bin} • {selectedBank.shortName}
                </Text>
              </View>
            </View>

            <Text style={[styles.inputLabel, { marginTop: Spacing.sm }]}>Số tài khoản ngân hàng</Text>
            <View style={styles.withdrawInputWrapper}>
              <TextInput
                style={styles.withdrawInput}
                keyboardType="numeric"
                value={bankAccNumber}
                onChangeText={setBankAccNumber}
                placeholder="VD: 0123456789"
                placeholderTextColor={Colors.neutral[400]}
              />
            </View>

            <Text style={[styles.inputLabel, { marginTop: Spacing.sm }]}>Tên chủ tài khoản (In hoa không dấu)</Text>
            <View style={styles.withdrawInputWrapper}>
              <TextInput
                style={styles.withdrawInput}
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
              style={[styles.confirmWithdrawBtn, isSavingBank && { opacity: 0.6 }]}
            >
              {isSavingBank ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.confirmWithdrawText}>Lưu thông tin ngân hàng</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* ─── Top-Up Input Modal ─── */}
      <Modal
        visible={showTopUpModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowTopUpModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nạp tiền vào ví đối tác</Text>
              <Pressable
                onPress={() => setShowTopUpModal(false)}
                hitSlop={8}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </Pressable>
            </View>

            <View style={styles.topUpBannerBox}>
              <CreditCard size={24} color="#2563EB" weight="fill" />
              <View style={{ flex: 1 }}>
                <Text style={styles.topUpBannerTitle}>Cổng thanh toán PayOS (VietQR)</Text>
                <Text style={styles.topUpBannerSub}>
                  Nạp tiền tự động 24/7, không mất phí giao dịch. Tiền vào ví tức thì.
                </Text>
              </View>
            </View>

            <Text style={[styles.inputLabel, { marginTop: Spacing.md }]}>Số tiền muốn nạp (VNĐ)</Text>
            <View style={styles.withdrawInputWrapper}>
              <TextInput
                style={styles.withdrawInput}
                keyboardType="numeric"
                value={parseInt(topUpAmount.replace(/\D/g, '') || '0', 10).toLocaleString('vi-VN')}
                onChangeText={(val) => setTopUpAmount(val.replace(/\D/g, ''))}
                placeholder="200.000"
                placeholderTextColor={Colors.neutral[400]}
              />
              <Text style={styles.withdrawCurrency}>đ</Text>
            </View>

            <View style={styles.quickWithdrawRow}>
              {['50000', '100000', '200000', '500000', '1000000'].map((amt) => (
                <Pressable
                  key={amt}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setTopUpAmount(amt);
                  }}
                  style={[
                    styles.quickWithdrawChip,
                    topUpAmount === amt && styles.quickTopUpChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.quickWithdrawText,
                      topUpAmount === amt && styles.quickTopUpTextActive,
                    ]}
                  >
                    {(parseInt(amt, 10) / 1000).toLocaleString('vi-VN')}k
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.topUpMinHelp}>* Số tiền nạp tối thiểu là 10.000 đ</Text>

            <Pressable
              onPress={handleCreateTopUp}
              disabled={isCreatingTopUp}
              style={[styles.confirmTopUpBtn, isCreatingTopUp && { opacity: 0.6 }]}
            >
              {isCreatingTopUp ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <View style={styles.btnRowCenter}>
                  <QrCode size={18} color="#FFFFFF" weight="bold" />
                  <Text style={styles.confirmWithdrawText}>Tạo mã thanh toán VietQR</Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* ─── PayOS VietQR Payment Modal ─── */}
      <Modal
        visible={showPaymentModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPaymentModal(false)}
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
                onPress={() => setShowPaymentModal(false)}
                hitSlop={8}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 480 }}>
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
                  Đang chờ bạn chuyển khoản... Hệ thống sẽ tự động cập nhật số dư ví sau 3 - 5 giây.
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
                  disabled={isCheckingPayment}
                  style={[styles.confirmPaidBtn, isCheckingPayment && { opacity: 0.6 }]}
                >
                  {isCheckingPayment ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.confirmWithdrawText}>Tôi đã chuyển khoản xong</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAF9',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerGradient: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.base,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize['2xl'],
    color: Colors.neutral[900],
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.sm,
    color: Colors.neutral[600],
    marginTop: 2,
  },
  badgeWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.primary[100],
  },
  badgeText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.primary[700],
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    gap: Spacing.base,
  },
  cardGradient: {
    borderRadius: Radius.lg, // 16px natural radius
    padding: Spacing.lg,
    ...Shadows.md,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardChipIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBrandName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  cardStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0, 179, 125, 0.2)',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: 'rgba(0, 179, 125, 0.4)',
  },
  statusDotLive: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#00B37D',
  },
  cardStatusText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    color: '#00B37D',
  },
  cardBalanceContainer: {
    marginTop: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  balanceLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.6)',
    letterSpacing: 1,
  },
  balanceAmount: {
    fontFamily: FontFamily.bold,
    fontSize: 32,
    color: '#FFFFFF',
    marginTop: 4,
    letterSpacing: -0.5,
  },
  currencySymbol: {
    fontSize: 20,
    color: '#00B37D',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  cardFooterLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 9,
    color: 'rgba(255, 255, 255, 0.5)',
    letterSpacing: 0.5,
  },
  cardFooterValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: '#FFFFFF',
    marginTop: 2,
  },
  quickActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.card, // 12px vuông vức
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.subtle,
  },
  actionBtn: {
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  actionIconBox: {
    width: 44,
    height: 44,
    borderRadius: Radius.chip, // 8px vuông vức thay vì tròn
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[800],
  },
  chartCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.card, // 12px
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.subtle,
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: Spacing.base,
  },
  chartTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.base,
    color: Colors.neutral[900],
  },
  chartSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 130,
    paddingTop: 16,
    paddingHorizontal: 4,
  },
  barCol: {
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  barWrapper: {
    height: 110,
    justifyContent: 'flex-end',
    width: 24,
    alignItems: 'center',
    position: 'relative',
  },
  barTooltip: {
    position: 'absolute',
    top: -18,
    backgroundColor: '#0F172A',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
    zIndex: 10,
  },
  barTooltipText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontFamily: FontFamily.bold,
  },
  barFill: {
    width: 14,
    borderRadius: 4, // Vuông vức, không bo tròn tút đỉnh
  },
  barFillActive: {
    backgroundColor: BRAND_COLOR,
  },
  barFillSelected: {
    backgroundColor: '#059669',
  },
  barFillInactive: {
    backgroundColor: '#E2E8F0',
  },
  barLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  barLabelActive: {
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
  },
  policyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    backgroundColor: '#F0FDF4',
    borderRadius: Radius.card, // 12px
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#B3EDDA',
  },
  policyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.primary[900],
    marginBottom: 2,
  },
  policyText: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.primary[800],
    lineHeight: 16,
  },
  historyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.sm,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  historyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.base,
    color: Colors.neutral[900],
  },
  historySub: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
  },
  transactionsList: {
    gap: Spacing.sm,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: 6,
  },
  txIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txInfo: {
    flex: 1,
  },
  txTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.neutral[900],
  },
  txTime: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  txAmount: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
  },
  txAmountPositive: {
    color: BRAND_COLOR,
  },
  txAmountNegative: {
    color: Colors.neutral[800],
  },
  txDivider: {
    height: 1,
    backgroundColor: Colors.neutral[100],
    marginVertical: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    ...Shadows.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.lg,
    color: Colors.neutral[900],
  },
  modalCloseBtn: {
    padding: 4,
  },
  bankPreviewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.neutral[50],
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  bankName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  bankNumber: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
    marginTop: 2,
  },
  inputLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  withdrawInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    height: 48,
    marginTop: 6,
  },
  withdrawInput: {
    flex: 1,
    fontFamily: FontFamily.bold,
    fontSize: FontSize.lg,
    color: Colors.neutral[900],
  },
  withdrawCurrency: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[600],
  },
  quickWithdrawRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  quickWithdrawChip: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: Radius.sm,
    backgroundColor: Colors.neutral[100],
  },
  quickWithdrawText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  confirmWithdrawBtn: {
    backgroundColor: BRAND_COLOR,
    height: 48,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.lg,
  },
  confirmWithdrawText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    ...Shadows.lg,
  },
  topUpBannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: '#EFF6FF',
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  topUpBannerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#1E40AF',
  },
  topUpBannerSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: '#3B82F6',
    marginTop: 2,
    lineHeight: 16,
  },
  quickTopUpChipActive: {
    backgroundColor: Colors.primary[100],
    borderWidth: 1,
    borderColor: BRAND_COLOR,
  },
  quickTopUpTextActive: {
    color: BRAND_COLOR,
  },
  topUpMinHelp: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: Spacing.xs,
  },
  confirmTopUpBtn: {
    backgroundColor: '#2563EB',
    height: 48,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.lg,
  },
  btnRowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  paymentModalCard: {
    maxHeight: '90%',
    paddingBottom: Spacing.md,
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
  payOrderCodeText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 1,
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
    width: 220,
    height: 220,
    borderRadius: Radius.sm,
  },
  qrScanHint: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
    marginTop: Spacing.xs,
    textAlign: 'center',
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
    gap: 8,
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
  appIconBadge: {
    width: 42,
    height: 42,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appIconInitial: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#FFFFFF',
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
});
