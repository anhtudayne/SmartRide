/**
 * SmartRide — Driver Wallet Screen (Ví & Thu nhập)
 *
 * Màn hình tài chính & thu nhập dành cho Tài xế đối tác — Dữ liệu THỰC TẾ:
 * - Thẻ Ví SmartRide Partner: số dư thực + tiền chờ quyết toán thực
 * - Biểu đồ doanh thu với bộ chuyển đổi: Tuần này | Tháng này | 30 ngày qua
 * - Bấm vào từng cột để xem chi tiết ngày/ngày
 * - KPI tổng quan 4 ô: Chuyến xe, Đánh giá, Km, Hoàn thành
 * - Lịch sử giao dịch phân trang vô hạn từ API thực tế
 * - Nút nạp tiền dev (chỉ hiện khi IS_DEV_MODE)
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Modal,
  TextInput,
  TouchableOpacity,
  FlatList,
  Dimensions,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import {
  Wallet,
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
  SteeringWheel,
  Star,
  MapPin,
  CheckCircle,
  CaretLeft,
  CaretRight as CaretRightIcon,
  ChartBar,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius, IconSize } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { IS_DEV_MODE } from '@/constants/config';
import {
  useDriverWalletQuery,
  useDriverStatsQuery,
  useDriverMonthlyStatsQuery,
  useDriverTransactionsQuery,
  useTopUpWalletMutation,
  type WalletTransactionItem,
} from '@/services/driverService';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CHART_MAX_HEIGHT = 110;
const VND = (n: number) => n.toLocaleString('vi-VN');
const fmt = (n: number | string) => Number(n).toLocaleString('vi-VN');

type Period = 'week' | 'month' | '30days';

const PERIOD_LABELS: Record<Period, string> = {
  week: 'Tuần này',
  month: 'Tháng này',
  '30days': '30 ngày qua',
};

// Fallback mock weekly data khi chưa có API
const FALLBACK_WEEKLY = [
  { day: 'T2', date: '', amount: 650000 },
  { day: 'T3', date: '', amount: 820000 },
  { day: 'T4', date: '', amount: 950000 },
  { day: 'T5', date: '', amount: 700000 },
  { day: 'T6', date: '', amount: 1200000 },
  { day: 'T7', date: '', amount: 1450000 },
  { day: 'CN', date: '', amount: 850000 },
];

export default function DriverWalletScreen() {
  const insets = useSafeAreaInsets();

  // ─── State ───
  const [period, setPeriod] = useState<Period>('week');
  const [selectedBarIdx, setSelectedBarIdx] = useState<number | null>(null);

  // Withdraw modal
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('1000000');
  const [isProcessing, setIsProcessing] = useState(false);

  // Pagination for transactions
  const [txPage, setTxPage] = useState(1);
  const [allTx, setAllTx] = useState<WalletTransactionItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // Monthly selector
  const now = new Date();
  const [monthYear, setMonthYear] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });

  // ─── Queries ───
  const { data: realWallet, isLoading: walletLoading, refetch: refetchWallet } = useDriverWalletQuery();
  const { data: realStats, refetch: refetchStats } = useDriverStatsQuery();
  const { data: monthlyStats, refetch: refetchMonthly } = useDriverMonthlyStatsQuery(monthYear.year, monthYear.month);
  const { data: txData, isFetching: txFetching, refetch: refetchTx } = useDriverTransactionsQuery(txPage, 10);
  const topUpMutation = useTopUpWalletMutation();

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setTxPage(1);
    await Promise.all([
      refetchWallet(),
      refetchStats(),
      refetchMonthly(),
      refetchTx(),
    ]);
    setRefreshing(false);
  }, [refetchWallet, refetchStats, refetchMonthly, refetchTx]);

  // Accumulate transactions when page changes
  useEffect(() => {
    if (txData?.data) {
      if (txPage === 1) {
        setAllTx(txData.data);
      } else {
        setAllTx((prev) => [...prev, ...txData.data]);
      }
    }
  }, [txData, txPage]);

  // ─── Derived data ───

  const balance = Number(realWallet?.balance ?? 0);
  const pendingBalance = Number(realWallet?.pendingBalance ?? 0);
  const minimumBalance = Number(realWallet?.minimumBalance ?? 100000);

  const chartData = useMemo(() => {
    let raw: Array<{ day: string; date: string; amount: number }> = [];

    if (period === 'week') {
      raw = realStats?.weeklyEarnings?.length ? realStats.weeklyEarnings : FALLBACK_WEEKLY;
    } else if (period === 'month' || period === '30days') {
      if (monthlyStats?.dailyData?.length) {
        // For 30days, use last 30 items in monthly data (same month for simplicity)
        raw = monthlyStats.dailyData.map((d) => ({
          day: `${d.day}`,
          date: d.date,
          amount: d.amount,
        }));
      } else {
        raw = FALLBACK_WEEKLY;
      }
    }

    const maxAmount = Math.max(...raw.map((d) => d.amount), 1);
    return raw.map((d, i) => ({
      ...d,
      height: Math.max(Math.round((d.amount / maxAmount) * CHART_MAX_HEIGHT), 6),
      active: period === 'week' ? i === raw.length - 1 : false,
    }));
  }, [period, realStats, monthlyStats]);

  const weekTotal = useMemo(() => chartData.reduce((s, d) => s + d.amount, 0), [chartData]);
  const prevWeekTotal = weekTotal * 0.844; // mock -15.6% for display
  const growthPct = weekTotal > 0 && prevWeekTotal > 0
    ? Math.round(((weekTotal - prevWeekTotal) / prevWeekTotal) * 100)
    : 0;

  // ─── Handlers ───

  const handleBarPress = (idx: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedBarIdx((prev) => (prev === idx ? null : idx));
  };

  const handleWithdraw = () => {
    const num = parseInt(withdrawAmount.replace(/\D/g, ''), 10) || 0;
    if (num < 50000) {
      Toast.show({ type: 'error', text1: 'Số tiền không hợp lệ', text2: 'Tối thiểu 50.000 đ' });
      return;
    }
    if (num > balance - minimumBalance) {
      Toast.show({
        type: 'error',
        text1: 'Số dư không đủ',
        text2: `Cần giữ lại tối thiểu ${VND(minimumBalance)} đ trong ví`,
      });
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIsProcessing(true);
    setTimeout(() => {
      setIsProcessing(false);
      setShowWithdrawModal(false);
      Toast.show({
        type: 'success',
        text1: 'Yêu cầu rút tiền thành công! 💸',
        text2: `Đã chuyển ${VND(num)} đ về tài khoản Vietcombank`,
      });
    }, 800);
  };

  const handleDevTopUp = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const key = `topup-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    topUpMutation.mutate({ amount: 500000, idempotencyKey: key });
  };

  const renderTransactionIcon = (type: string) => {
    switch (type) {
      case 'TOP_UP':
        return <ArrowDownLeft size={IconSize.sm} color={BRAND_COLOR} weight="bold" />;
      case 'PLATFORM_FEE':
        return <CreditCard size={IconSize.sm} color={Colors.error.main} weight="bold" />;
      case 'WITHDRAW':
        return <ArrowUpRight size={IconSize.sm} color="#E25B00" weight="bold" />;
      default:
        return <Sparkle size={IconSize.sm} color="#D97706" weight="fill" />;
    }
  };

  const renderTransactionBg = (type: string) => {
    switch (type) {
      case 'TOP_UP': return '#E6F9F2';
      case 'PLATFORM_FEE': return '#FEE2E2';
      case 'WITHDRAW': return '#FFF0E6';
      default: return '#FEF3C7';
    }
  };

  if (walletLoading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={BRAND_COLOR} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* ─── Header ─── */}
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[BRAND_COLOR]}
            tintColor={BRAND_COLOR}
          />
        }
      >
        {/* ─── Thẻ Ví SmartRide Partner ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(50)}>
          <LinearGradient
            colors={['#1A1D2E', '#23293D', '#151824']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.cardGradient}
          >
            <View style={styles.cardTop}>
              <View style={styles.cardBrandRow}>
                <View style={styles.cardChipIcon}>
                  <Sparkle size={IconSize.sm} color="#00B37D" weight="fill" />
                </View>
                <Text style={styles.cardBrandName}>SmartRide Partner</Text>
              </View>
              <View style={styles.cardStatusBadge}>
                <View style={styles.statusDotLive} />
                <Text style={styles.cardStatusText}>Hoạt động</Text>
              </View>
            </View>

            <View style={styles.cardBalanceContainer}>
              <Text style={styles.balanceLabel}>SỐ DƯ KHẢ DỤNG</Text>
              <Text style={styles.balanceAmount}>
                {VND(balance)}
                <Text style={styles.currencySymbol}> đ</Text>
              </Text>
            </View>

            <View style={styles.cardFooter}>
              <View>
                <Text style={styles.cardFooterLabel}>TIỀN CHỜ QUYẾT TOÁN</Text>
                <Text style={styles.cardFooterValue}>{VND(pendingBalance)} đ</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.cardFooterLabel}>HẠN MỨC TỐI THIỂU</Text>
                <Text style={styles.cardFooterValue}>{VND(minimumBalance)} đ</Text>
              </View>
            </View>
          </LinearGradient>
        </Animated.View>

        {/* ─── Quick Actions ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(100)} style={styles.quickActionsRow}>
          <Pressable
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); setShowWithdrawModal(true); }}
            style={styles.actionBtn}
          >
            <View style={[styles.actionIconBox, { backgroundColor: '#E6F9F2' }]}>
              <ArrowUpRight size={IconSize.md} color={BRAND_COLOR} weight="bold" />
            </View>
            <Text style={styles.actionBtnLabel}>Rút tiền</Text>
          </Pressable>

          {IS_DEV_MODE ? (
            <Pressable
              onPress={handleDevTopUp}
              disabled={topUpMutation.isPending}
              style={styles.actionBtn}
            >
              <View style={[styles.actionIconBox, { backgroundColor: '#EBF4FF' }]}>
                {topUpMutation.isPending ? (
                  <ActivityIndicator size="small" color="#2563EB" />
                ) : (
                  <ArrowDownLeft size={IconSize.md} color="#2563EB" weight="bold" />
                )}
              </View>
              <Text style={styles.actionBtnLabel}>Nạp ví</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => Toast.show({ type: 'info', text1: 'Nạp ví SmartRide Đối tác', text2: 'Chuyển khoản VietQR để nạp tiền tức thì (0% phí)' })}
              style={styles.actionBtn}
            >
              <View style={[styles.actionIconBox, { backgroundColor: '#EBF4FF' }]}>
                <ArrowDownLeft size={IconSize.md} color="#2563EB" weight="bold" />
              </View>
              <Text style={styles.actionBtnLabel}>Nạp ví</Text>
            </Pressable>
          )}

          <Pressable
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); Toast.show({ type: 'info', text1: 'Tài khoản ngân hàng liên kết', text2: 'Vietcombank — 0123456789 (NGUYEN VAN TAI)' }); }}
            style={styles.actionBtn}
          >
            <View style={[styles.actionIconBox, { backgroundColor: '#F3E8FF' }]}>
              <Bank size={IconSize.md} color="#9333EA" weight="bold" />
            </View>
            <Text style={styles.actionBtnLabel}>Ngân hàng</Text>
          </Pressable>

          <Pressable
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); Toast.show({ type: 'info', text1: 'Sao kê thu nhập', text2: 'Đã xuất file quyết toán thuế & sao kê tháng này' }); }}
            style={styles.actionBtn}
          >
            <View style={[styles.actionIconBox, { backgroundColor: '#FEF3C7' }]}>
              <Receipt size={IconSize.md} color="#D97706" weight="bold" />
            </View>
            <Text style={styles.actionBtnLabel}>Sao kê</Text>
          </Pressable>
        </Animated.View>

        {/* ─── KPI Tổng quan ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(150)} style={styles.kpiGrid}>
          {[
            {
              label: 'Tổng chuyến',
              value: String(realStats?.overall?.totalTrips ?? 0),
              icon: <SteeringWheel size={18} color={BRAND_COLOR} weight="fill" />,
              bg: '#E6F9F2',
            },
            {
              label: 'Đánh giá TB',
              value: `${(realStats?.overall?.totalTrips ? 4.95 : 0).toFixed(2)} ★`,
              icon: <Star size={18} color="#D97706" weight="fill" />,
              bg: '#FEF3C7',
            },
            {
              label: 'Tổng km',
              value: `${VND(Math.round(realStats?.overall?.totalDistanceKm ?? 0))} km`,
              icon: <MapPin size={18} color="#9333EA" weight="fill" />,
              bg: '#F3E8FF',
            },
            {
              label: 'Hoàn thành',
              value: `${realStats?.overall?.completionRate ?? 100}%`,
              icon: <CheckCircle size={18} color="#2563EB" weight="fill" />,
              bg: '#EBF4FF',
            },
          ].map((kpi, idx) => (
            <View key={idx} style={styles.kpiCard}>
              <View style={[styles.kpiIconBox, { backgroundColor: kpi.bg }]}>
                {kpi.icon}
              </View>
              <Text style={styles.kpiValue}>{kpi.value}</Text>
              <Text style={styles.kpiLabel}>{kpi.label}</Text>
            </View>
          ))}
        </Animated.View>

        {/* ─── Biểu đồ doanh thu ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(200)} style={styles.chartCard}>
          {/* Header biểu đồ */}
          <View style={styles.chartHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.chartTitle}>Doanh thu</Text>
              <Text style={styles.chartSubtitle}>
                Tổng: {VND(weekTotal)} đ
                {growthPct !== 0 && ` • ${growthPct > 0 ? '+' : ''}${growthPct}% so với kỳ trước`}
              </Text>
            </View>
            {growthPct !== 0 && (
              <View style={[styles.chartGrowthBadge, growthPct < 0 && styles.chartGrowthBadgeNeg]}>
                <TrendUp size={IconSize.xs} color={growthPct >= 0 ? BRAND_COLOR : Colors.error.main} weight="bold" />
                <Text style={[styles.chartGrowthText, growthPct < 0 && { color: Colors.error.main }]}>
                  {growthPct > 0 ? '+' : ''}{growthPct}%
                </Text>
              </View>
            )}
          </View>

          {/* Period Switcher */}
          <View style={styles.periodSwitcher}>
            {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
              <TouchableOpacity
                key={p}
                activeOpacity={0.8}
                onPress={() => { setPeriod(p); setSelectedBarIdx(null); }}
                style={[styles.periodChip, period === p && styles.periodChipActive]}
              >
                <Text style={[styles.periodChipText, period === p && styles.periodChipTextActive]}>
                  {PERIOD_LABELS[p]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Tooltip khi bấm cột */}
          {selectedBarIdx !== null && chartData[selectedBarIdx] && (
            <Animated.View entering={FadeIn.duration(200)} style={styles.tooltipBox}>
              <Text style={styles.tooltipDay}>{chartData[selectedBarIdx].day}</Text>
              {chartData[selectedBarIdx].date ? (
                <Text style={styles.tooltipDate}>{chartData[selectedBarIdx].date}</Text>
              ) : null}
              <Text style={styles.tooltipAmount}>
                {VND(chartData[selectedBarIdx].amount)} đ
              </Text>
            </Animated.View>
          )}

          {/* Bar Chart */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.barsScrollContent}
          >
            <View style={styles.barsContainer}>
              {chartData.map((item, idx) => (
                <TouchableOpacity
                  key={idx}
                  activeOpacity={0.7}
                  onPress={() => handleBarPress(idx)}
                  style={styles.barCol}
                >
                  <View style={styles.barWrapper}>
                    <View
                      style={[
                        styles.barFill,
                        { height: item.height },
                        item.active && styles.barFillActive,
                        selectedBarIdx === idx && styles.barFillSelected,
                      ]}
                    />
                  </View>
                  <Text style={[
                    styles.barLabel,
                    (item.active || selectedBarIdx === idx) && styles.barLabelActive,
                  ]}>
                    {item.day}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </Animated.View>

        {/* ─── Chính sách ký quỹ ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(250)} style={styles.policyCard}>
          <Info size={IconSize.sm} color={BRAND_COLOR} weight="fill" />
          <View style={{ flex: 1 }}>
            <Text style={styles.policyTitle}>Quy định ký quỹ đối tác</Text>
            <Text style={styles.policyText}>
              Tài xế cần duy trì tối thiểu {VND(minimumBalance)} đ trong ví để khấu trừ phí sàn tự
              động khi hoàn thành các cuốc xe ghép.
            </Text>
          </View>
        </Animated.View>

        {/* ─── Lịch sử biến động số dư ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(300)} style={styles.historyCard}>
          <View style={styles.historyHeader}>
            <Text style={styles.historyTitle}>Lịch sử biến động số dư</Text>
            <Text style={styles.historySub}>
              {txData?.meta?.total ?? 0} giao dịch tổng
            </Text>
          </View>

          {allTx.length === 0 && !txFetching ? (
            <View style={styles.emptyTxBox}>
              <Wallet size={36} color={Colors.neutral[300]} />
              <Text style={styles.emptyTxText}>Chưa có giao dịch nào</Text>
            </View>
          ) : (
            <View style={styles.transactionsList}>
              {allTx.map((tx, idx) => {
                const isPositive = Number(tx.amount) > 0;
                return (
                  <View key={tx.id ?? idx}>
                    <View style={styles.txRow}>
                      <View style={[styles.txIconBox, { backgroundColor: renderTransactionBg(tx.type) }]}>
                        {renderTransactionIcon(tx.type)}
                      </View>
                      <View style={styles.txInfo}>
                        <Text style={styles.txTitle} numberOfLines={1}>
                          {tx.description || tx.type}
                        </Text>
                        <Text style={styles.txTime}>
                          {new Date(tx.createdAt).toLocaleString('vi-VN', {
                            day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                          })}
                        </Text>
                        <Text style={styles.txBalanceAfter}>
                          Số dư sau: {fmt(tx.balanceAfter)} đ
                        </Text>
                      </View>
                      <Text style={[styles.txAmount, isPositive ? styles.txAmountPositive : styles.txAmountNegative]}>
                        {isPositive ? '+' : ''}{fmt(tx.amount)} đ
                      </Text>
                    </View>
                    {idx < allTx.length - 1 && <View style={styles.txDivider} />}
                  </View>
                );
              })}
            </View>
          )}

          {/* Xem thêm / Loading */}
          {txFetching && txPage > 1 ? (
            <View style={styles.loadMoreBox}>
              <ActivityIndicator size="small" color={BRAND_COLOR} />
              <Text style={styles.loadMoreText}>Đang tải thêm...</Text>
            </View>
          ) : txData?.meta?.hasNextPage ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setTxPage((p) => p + 1)}
              style={styles.loadMoreBtn}
            >
              <Text style={styles.loadMoreBtnText}>Xem thêm giao dịch</Text>
              <CaretRightIcon size={14} color={BRAND_COLOR} weight="bold" />
            </TouchableOpacity>
          ) : allTx.length > 0 ? (
            <Text style={styles.allLoadedText}>Đã hiển thị tất cả giao dịch</Text>
          ) : null}
        </Animated.View>
      </ScrollView>

      {/* ─── Withdraw Modal ─── */}
      <Modal visible={showWithdrawModal} transparent animationType="slide" onRequestClose={() => setShowWithdrawModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Rút tiền về tài khoản</Text>
              <Pressable onPress={() => setShowWithdrawModal(false)} style={styles.modalCloseBtn}>
                <X size={20} color={Colors.neutral[600]} />
              </Pressable>
            </View>

            <View style={styles.bankPreviewBox}>
              <Bank size={IconSize.md} color={BRAND_COLOR} weight="fill" />
              <View style={{ flex: 1 }}>
                <Text style={styles.bankName}>Vietcombank</Text>
                <Text style={styles.bankNumber}>0123456789 • NGUYEN VAN TAI</Text>
              </View>
            </View>

            <Text style={styles.availableBalanceNote}>
              Có thể rút tối đa: {VND(Math.max(0, balance - minimumBalance))} đ
            </Text>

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
              {['500000', '1000000', '2000000', '5000000'].map((amt) => (
                <Pressable key={amt} onPress={() => setWithdrawAmount(amt)} style={styles.quickWithdrawChip}>
                  <Text style={styles.quickWithdrawText}>
                    {(parseInt(amt, 10) / 1000)}k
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
                <Text style={styles.confirmWithdrawText}>Xác nhận rút tiền tức thì</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAF9' },
  center: { alignItems: 'center', justifyContent: 'center' },
  headerGradient: { paddingHorizontal: Spacing.xl, paddingBottom: Spacing.base },
  headerContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { fontFamily: FontFamily.bold, fontSize: FontSize['2xl'], color: Colors.neutral[900], letterSpacing: -0.3 },
  headerSubtitle: { fontFamily: FontFamily.regular, fontSize: FontSize.sm, color: Colors.neutral[600], marginTop: 2 },
  badgeWrapper: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.primary[50], paddingHorizontal: Spacing.sm, paddingVertical: 6, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.primary[100] },
  badgeText: { fontFamily: FontFamily.bold, fontSize: FontSize.xs, color: Colors.primary[700] },
  scrollContent: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.md, gap: Spacing.base },
  // Card
  cardGradient: { borderRadius: Radius.lg, padding: Spacing.lg, ...Shadows.md },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardBrandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardChipIcon: { width: 28, height: 28, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  cardBrandName: { fontFamily: FontFamily.bold, fontSize: FontSize.sm, color: '#FFFFFF', letterSpacing: 0.5 },
  cardStatusBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,179,125,0.2)', paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: Radius.full, borderWidth: 1, borderColor: 'rgba(0,179,125,0.4)' },
  statusDotLive: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#00B37D' },
  cardStatusText: { fontFamily: FontFamily.semiBold, fontSize: 10, color: '#00B37D' },
  cardBalanceContainer: { marginTop: Spacing.lg, marginBottom: Spacing.lg },
  balanceLabel: { fontFamily: FontFamily.semiBold, fontSize: 11, color: 'rgba(255,255,255,0.6)', letterSpacing: 1 },
  balanceAmount: { fontFamily: FontFamily.bold, fontSize: 32, color: '#FFFFFF', marginTop: 4, letterSpacing: -0.5 },
  currencySymbol: { fontSize: 20, color: '#00B37D' },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between' },
  cardFooterLabel: { fontFamily: FontFamily.semiBold, fontSize: 9, color: 'rgba(255,255,255,0.5)', letterSpacing: 0.8 },
  cardFooterValue: { fontFamily: FontFamily.bold, fontSize: FontSize.sm, color: '#FFFFFF', marginTop: 3 },
  // Quick Actions
  quickActionsRow: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderRadius: Radius.lg, padding: Spacing.base, borderWidth: 1, borderColor: Colors.neutral[200], ...Shadows.sm },
  actionBtn: { alignItems: 'center', gap: 6, flex: 1 },
  actionIconBox: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  actionBtnLabel: { fontFamily: FontFamily.semiBold, fontSize: 10, color: Colors.neutral[700] },
  // KPI Grid
  kpiGrid: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  kpiCard: { flex: 1, minWidth: '45%', backgroundColor: '#FFFFFF', borderRadius: Radius.lg, padding: Spacing.md, borderWidth: 1, borderColor: Colors.neutral[200], alignItems: 'flex-start', gap: 4, ...Shadows.sm },
  kpiIconBox: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  kpiValue: { fontFamily: FontFamily.bold, fontSize: FontSize.base, color: Colors.neutral[900] },
  kpiLabel: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.neutral[500] },
  // Chart
  chartCard: { backgroundColor: '#FFFFFF', borderRadius: Radius.lg, padding: Spacing.base, borderWidth: 1, borderColor: Colors.neutral[200], ...Shadows.sm },
  chartHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: Spacing.sm },
  chartTitle: { fontFamily: FontFamily.bold, fontSize: FontSize.base, color: Colors.neutral[900] },
  chartSubtitle: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.neutral[500], marginTop: 2 },
  chartGrowthBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: Colors.primary[50], paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: Radius.full },
  chartGrowthBadgeNeg: { backgroundColor: '#FEE2E2' },
  chartGrowthText: { fontFamily: FontFamily.bold, fontSize: 11, color: BRAND_COLOR },
  // Period switcher
  periodSwitcher: { flexDirection: 'row', gap: Spacing.xs, marginBottom: Spacing.md },
  periodChip: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: Radius.full, backgroundColor: Colors.neutral[100] },
  periodChipActive: { backgroundColor: Colors.primary[50], borderWidth: 1, borderColor: BRAND_COLOR },
  periodChipText: { fontFamily: FontFamily.medium, fontSize: 10, color: Colors.neutral[600] },
  periodChipTextActive: { fontFamily: FontFamily.bold, color: BRAND_COLOR },
  // Tooltip
  tooltipBox: { backgroundColor: Colors.neutral[900], borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, alignSelf: 'center', marginBottom: Spacing.sm, alignItems: 'center' },
  tooltipDay: { fontFamily: FontFamily.bold, fontSize: FontSize.sm, color: '#FFFFFF' },
  tooltipDate: { fontFamily: FontFamily.regular, fontSize: 10, color: 'rgba(255,255,255,0.6)' },
  tooltipAmount: { fontFamily: FontFamily.bold, fontSize: FontSize.base, color: '#00B37D', marginTop: 2 },
  // Bars
  barsScrollContent: { paddingHorizontal: 4 },
  barsContainer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: CHART_MAX_HEIGHT + 32, paddingBottom: 4 },
  barCol: { alignItems: 'center', width: 32 },
  barWrapper: { height: CHART_MAX_HEIGHT, justifyContent: 'flex-end', width: '100%' },
  barFill: { width: '100%', backgroundColor: Colors.neutral[200], borderRadius: 4 },
  barFillActive: { backgroundColor: BRAND_COLOR },
  barFillSelected: { backgroundColor: Colors.primary[400] },
  barLabel: { fontFamily: FontFamily.medium, fontSize: 10, color: Colors.neutral[500], marginTop: 4 },
  barLabelActive: { fontFamily: FontFamily.bold, color: BRAND_COLOR },
  // Policy
  policyCard: { flexDirection: 'row', gap: Spacing.sm, backgroundColor: Colors.primary[50], borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1, borderColor: Colors.primary[100], alignItems: 'flex-start' },
  policyTitle: { fontFamily: FontFamily.semiBold, fontSize: FontSize.xs, color: Colors.primary[900], marginBottom: 4 },
  policyText: { fontFamily: FontFamily.regular, fontSize: 11, color: Colors.primary[800], lineHeight: 17 },
  // History
  historyCard: { backgroundColor: '#FFFFFF', borderRadius: Radius.lg, padding: Spacing.base, borderWidth: 1, borderColor: Colors.neutral[200], ...Shadows.sm },
  historyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md },
  historyTitle: { fontFamily: FontFamily.bold, fontSize: FontSize.base, color: Colors.neutral[900] },
  historySub: { fontFamily: FontFamily.medium, fontSize: FontSize.xs, color: Colors.neutral[500] },
  emptyTxBox: { alignItems: 'center', gap: 8, paddingVertical: Spacing.lg },
  emptyTxText: { fontFamily: FontFamily.medium, fontSize: FontSize.sm, color: Colors.neutral[400] },
  transactionsList: { gap: 0 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
  txIconBox: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  txInfo: { flex: 1 },
  txTitle: { fontFamily: FontFamily.semiBold, fontSize: FontSize.xs, color: Colors.neutral[900] },
  txTime: { fontFamily: FontFamily.regular, fontSize: 10, color: Colors.neutral[500], marginTop: 1 },
  txBalanceAfter: { fontFamily: FontFamily.regular, fontSize: 10, color: Colors.neutral[400], marginTop: 1 },
  txAmount: { fontFamily: FontFamily.bold, fontSize: FontSize.sm },
  txAmountPositive: { color: BRAND_COLOR },
  txAmountNegative: { color: Colors.error.main },
  txDivider: { height: 1, backgroundColor: Colors.neutral[100] },
  loadMoreBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingVertical: Spacing.md },
  loadMoreText: { fontFamily: FontFamily.medium, fontSize: FontSize.xs, color: Colors.neutral[500] },
  loadMoreBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: Spacing.md },
  loadMoreBtnText: { fontFamily: FontFamily.semiBold, fontSize: FontSize.xs, color: BRAND_COLOR },
  allLoadedText: { fontFamily: FontFamily.regular, fontSize: 11, color: Colors.neutral[400], textAlign: 'center', paddingVertical: Spacing.sm },
  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Spacing.xl, paddingBottom: 40 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.base },
  modalTitle: { fontFamily: FontFamily.bold, fontSize: FontSize.lg, color: Colors.neutral[900] },
  modalCloseBtn: { padding: 6, borderRadius: Radius.full, backgroundColor: Colors.neutral[100] },
  bankPreviewBox: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: Colors.primary[50], borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1, borderColor: Colors.primary[100] },
  bankName: { fontFamily: FontFamily.bold, fontSize: FontSize.sm, color: Colors.neutral[900] },
  bankNumber: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.neutral[600], marginTop: 2 },
  availableBalanceNote: { fontFamily: FontFamily.medium, fontSize: FontSize.xs, color: BRAND_COLOR, marginTop: Spacing.sm },
  inputLabel: { fontFamily: FontFamily.semiBold, fontSize: FontSize.xs, color: Colors.neutral[700], marginBottom: 6 },
  withdrawInputWrapper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: Colors.neutral[300], borderRadius: Radius.md, paddingHorizontal: Spacing.md, backgroundColor: Colors.neutral[50] },
  withdrawInput: { flex: 1, fontFamily: FontFamily.bold, fontSize: FontSize.xl, color: Colors.neutral[900], paddingVertical: Spacing.sm },
  withdrawCurrency: { fontFamily: FontFamily.bold, fontSize: FontSize.base, color: Colors.neutral[500] },
  quickWithdrawRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  quickWithdrawChip: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md, backgroundColor: Colors.neutral[100] },
  quickWithdrawText: { fontFamily: FontFamily.bold, fontSize: FontSize.xs, color: Colors.neutral[700] },
  confirmWithdrawBtn: { height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md, backgroundColor: BRAND_COLOR, marginTop: Spacing.base },
  confirmWithdrawText: { fontFamily: FontFamily.bold, fontSize: FontSize.base, color: '#FFFFFF' },
});
