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

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Modal,
  TextInput,
} from 'react-native';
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
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius, IconSize } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { getDriverWallet, type WalletInfo } from '@/services/mockDriverService';

const WEEKLY_DATA = [
  { day: 'T2', amount: 650000, height: 45 },
  { day: 'T3', amount: 820000, height: 60 },
  { day: 'T4', amount: 950000, height: 75 },
  { day: 'T5', amount: 700000, height: 50 },
  { day: 'T6', amount: 1200000, height: 95 },
  { day: 'T7', amount: 1450000, height: 110, active: true },
  { day: 'CN', amount: 850000, height: 65 },
];

export default function DriverWalletScreen() {
  const insets = useSafeAreaInsets();
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [loading, setLoading] = useState(true);

  // Modal actions
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('1000000');
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    loadWallet();
  }, []);

  const loadWallet = async () => {
    try {
      const data = await getDriverWallet();
      setWallet(data);
    } finally {
      setLoading(false);
    }
  };

  const handleWithdraw = () => {
    const num = parseInt(withdrawAmount.replace(/\D/g, ''), 10) || 0;
    if (num < 50000) {
      Toast.show({
        type: 'error',
        text1: 'Số tiền không hợp lệ',
        text2: 'Số tiền rút tối thiểu là 50.000 đ',
      });
      return;
    }

    if (wallet && num > wallet.availableBalance - 100000) {
      Toast.show({
        type: 'error',
        text1: 'Số dư không đủ',
        text2: 'Cần duy trì số dư tối thiểu 100.000 đ để nhận cuốc',
      });
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIsProcessing(true);

    setTimeout(() => {
      setIsProcessing(false);
      setShowWithdrawModal(false);
      if (wallet) {
        setWallet({
          ...wallet,
          availableBalance: wallet.availableBalance - num,
          totalWithdrawn: wallet.totalWithdrawn + num,
          recentTransactions: [
            {
              id: `tx-${Date.now()}`,
              title: 'Rút tiền về Vietcombank (*4821)',
              amount: -num,
              type: 'WITHDRAW',
              time: 'Vừa xong',
            },
            ...wallet.recentTransactions,
          ],
        });
      }
      Toast.show({
        type: 'success',
        text1: 'Yêu cầu rút tiền thành công! 💸',
        text2: `Đã chuyển ${num.toLocaleString('vi-VN')} đ về tài khoản Vietcombank`,
      });
    }, 800);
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
            colors={['#1A1D2E', '#23293D', '#151824']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.cardGradient}
          >
            {/* Card Top */}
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

            {/* Card Balance */}
            <View style={styles.cardBalanceContainer}>
              <Text style={styles.balanceLabel}>SỐ DƯ KHẢ DỤNG</Text>
              <Text style={styles.balanceAmount}>
                {wallet.availableBalance.toLocaleString('vi-VN')}
                <Text style={styles.currencySymbol}> đ</Text>
              </Text>
            </View>

            {/* Card Details Footer */}
            <View style={styles.cardFooter}>
              <View>
                <Text style={styles.cardFooterLabel}>TIỀN CHỜ QUYẾT TOÁN</Text>
                <Text style={styles.cardFooterValue}>
                  {wallet.pendingBalance.toLocaleString('vi-VN')} đ
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.cardFooterLabel}>HẠN MỨC TỐI THIỂU</Text>
                <Text style={styles.cardFooterValue}>100.000 đ</Text>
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
          <Pressable onPress={handleTopUpNotice} style={styles.actionBtn}>
            <View style={[styles.actionIconBox, { backgroundColor: '#EBF4FF' }]}>
              <ArrowDownLeft size={IconSize.md} color="#2563EB" weight="bold" />
            </View>
            <Text style={styles.actionBtnLabel}>Nạp ví</Text>
          </Pressable>

          {/* Linked Bank */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              Toast.show({
                type: 'info',
                text1: 'Tài khoản ngân hàng liên kết',
                text2: 'Vietcombank — 0123456789 (NGUYEN VAN TAI)',
              });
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
            <View>
              <Text style={styles.chartTitle}>Doanh thu tuần này</Text>
              <Text style={styles.chartSubtitle}>Tổng: 6.620.000 đ • Đạt chỉ tiêu thưởng +15%</Text>
            </View>
            <View style={styles.chartGrowthBadge}>
              <TrendUp size={IconSize.xs} color={BRAND_COLOR} weight="bold" />
              <Text style={styles.chartGrowthText}>+18.4%</Text>
            </View>
          </View>

          {/* Bars */}
          <View style={styles.barsContainer}>
            {WEEKLY_DATA.map((item, idx) => (
              <View key={idx} style={styles.barCol}>
                <View style={styles.barWrapper}>
                  <View
                    style={[
                      styles.barFill,
                      { height: item.height },
                      item.active && styles.barFillActive,
                    ]}
                  />
                </View>
                <Text style={[styles.barLabel, item.active && styles.barLabelActive]}>
                  {item.day}
                </Text>
              </View>
            ))}
          </View>
        </Animated.View>

        {/* ─── Balance Policy Note ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(200)} style={styles.policyCard}>
          <Info size={IconSize.sm} color={BRAND_COLOR} weight="fill" />
          <View style={{ flex: 1 }}>
            <Text style={styles.policyTitle}>Quy định ký quỹ đối tác</Text>
            <Text style={styles.policyText}>
              Theo điều khoản class diagram ({'DriverWallet.minimum_balance'}), tài xế cần duy trì tối
              thiểu 100.000 đ trong ví để khấu trừ phí sàn tự động khi hoàn thành các cuốc xe ghép.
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

            <View style={styles.bankPreviewBox}>
              <Bank size={IconSize.md} color={BRAND_COLOR} weight="fill" />
              <View style={{ flex: 1 }}>
                <Text style={styles.bankName}>Vietcombank</Text>
                <Text style={styles.bankNumber}>0123456789 • NGUYEN VAN TAI</Text>
              </View>
            </View>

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
              {['500000', '1000000', '2000000'].map((amt) => (
                <Pressable
                  key={amt}
                  onPress={() => setWithdrawAmount(amt)}
                  style={styles.quickWithdrawChip}
                >
                  <Text style={styles.quickWithdrawText}>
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
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.sm,
  },
  actionBtn: {
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  actionIconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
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
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.sm,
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
  chartGrowthBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  chartGrowthText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: BRAND_COLOR,
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 130,
    paddingTop: 10,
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
    width: 22,
    alignItems: 'center',
  },
  barFill: {
    width: 14,
    borderRadius: 7,
    backgroundColor: Colors.neutral[200],
  },
  barFillActive: {
    backgroundColor: BRAND_COLOR,
    width: 16,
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
    backgroundColor: Colors.primary[50],
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.primary[100],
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
});
