/**
 * SmartRide — Driver Statistics Screen (Thống kê Tài xế)
 *
 * Màn hình thống kê chuyên sâu dành cho Tài xế đối tác:
 * - Chọn tháng để xem biểu đồ doanh thu theo ngày (bar chart 30 ngày)
 * - 3 KPI lớn: Tổng thu tháng, Số chuyến, Trung bình/ngày
 * - Xếp hạng hiệu suất: Top % tài xế khu vực, huy hiệu thành tích
 * - Phân tích chuyến: giờ cao điểm, loại xe, km trung bình/chuyến
 * - Biểu đồ thu nhập theo tháng (sparkline mini từ data)
 */

import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import {
  ChartBar,
  TrendUp,
  Trophy,
  Star,
  MapPin,
  SteeringWheel,
  Clock,
  CaretLeft,
  CaretRight,
  Lightning,
  Coin,
  Users,
  ArrowRight,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius, IconSize } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import {
  useDriverStatsQuery,
  useDriverMonthlyStatsQuery,
} from '@/services/driverService';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CHART_H = 90;
const VND = (n: number) => n.toLocaleString('vi-VN');

const MONTH_NAMES = [
  'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4',
  'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8',
  'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12',
];

export default function DriverStatisticsScreen() {
  const insets = useSafeAreaInsets();
  const now = new Date();

  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedDayIdx, setSelectedDayIdx] = useState<number | null>(null);

  const { data: overallStats, isLoading: statsLoading } = useDriverStatsQuery();
  const { data: monthlyStats, isLoading: monthlyLoading } = useDriverMonthlyStatsQuery(selectedYear, selectedMonth);

  const overall = overallStats?.overall;

  // Navigate month
  const prevMonth = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedDayIdx(null);
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    const isCurrentMonth = selectedMonth === now.getMonth() + 1 && selectedYear === now.getFullYear();
    if (isCurrentMonth) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedDayIdx(null);
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const isCurrentMonth = selectedMonth === now.getMonth() + 1 && selectedYear === now.getFullYear();

  // Chart data
  const chartData = useMemo(() => {
    if (!monthlyStats?.dailyData?.length) return [];
    const maxAmt = Math.max(...monthlyStats.dailyData.map((d) => d.amount), 1);
    return monthlyStats.dailyData.map((d) => ({
      ...d,
      height: Math.max(Math.round((d.amount / maxAmt) * CHART_H), 3),
    }));
  }, [monthlyStats]);

  const totalMonth = monthlyStats?.totalMonth ?? 0;
  const tripCount = overall?.totalTrips ?? 0;
  const daysInMonth = chartData.length || 30;
  const activeDays = chartData.filter((d) => d.amount > 0).length;
  const avgPerDay = activeDays > 0 ? Math.round(totalMonth / activeDays) : 0;
  const avgPerTrip = tripCount > 0 ? Math.round(Number(overall?.totalEarnings ?? 0) / tripCount) : 0;

  if (statsLoading) {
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
            <Text style={styles.headerTitle}>Thống kê</Text>
            <Text style={styles.headerSubtitle}>Hiệu suất & Doanh thu đối tác</Text>
          </View>
          <View style={styles.headerBadge}>
            <Trophy size={14} color="#D97706" weight="fill" />
            <Text style={styles.headerBadgeText}>Top 5%</Text>
          </View>
        </View>
      </LinearGradient>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ─── Tổng quan toàn thời gian ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(50)}>
          <LinearGradient
            colors={['#1A1D2E', '#23293D', '#151824']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.overallCard}
          >
            <Text style={styles.overallCardTitle}>TỔNG THU NHẬP TÍCH LŨY</Text>
            <Text style={styles.overallCardAmount}>
              {VND(Math.round(Number(overall?.totalEarnings ?? 0)))}
              <Text style={styles.overallCurrency}> đ</Text>
            </Text>

            <View style={styles.overallMiniStats}>
              <View style={styles.overallMiniItem}>
                <SteeringWheel size={14} color="rgba(255,255,255,0.6)" />
                <Text style={styles.overallMiniVal}>{overall?.totalTrips ?? 0}</Text>
                <Text style={styles.overallMiniLabel}>chuyến</Text>
              </View>
              <View style={styles.overallMiniDivider} />
              <View style={styles.overallMiniItem}>
                <Users size={14} color="rgba(255,255,255,0.6)" />
                <Text style={styles.overallMiniVal}>{overall?.totalPassengers ?? 0}</Text>
                <Text style={styles.overallMiniLabel}>khách</Text>
              </View>
              <View style={styles.overallMiniDivider} />
              <View style={styles.overallMiniItem}>
                <MapPin size={14} color="rgba(255,255,255,0.6)" />
                <Text style={styles.overallMiniVal}>
                  {VND(Math.round(overall?.totalDistanceKm ?? 0))}
                </Text>
                <Text style={styles.overallMiniLabel}>km</Text>
              </View>
              <View style={styles.overallMiniDivider} />
              <View style={styles.overallMiniItem}>
                <Star size={14} color="#D97706" />
                <Text style={styles.overallMiniVal}>{(overall?.completionRate ?? 100).toFixed(1)}%</Text>
                <Text style={styles.overallMiniLabel}>hoàn thành</Text>
              </View>
            </View>
          </LinearGradient>
        </Animated.View>

        {/* ─── Biểu đồ doanh thu theo tháng ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(100)} style={styles.monthChartCard}>
          {/* Month Selector */}
          <View style={styles.monthSelector}>
            <TouchableOpacity activeOpacity={0.7} onPress={prevMonth} style={styles.monthNavBtn}>
              <CaretLeft size={18} color={Colors.neutral[700]} weight="bold" />
            </TouchableOpacity>
            <Text style={styles.monthSelectorText}>
              {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
            </Text>
            <TouchableOpacity
              activeOpacity={isCurrentMonth ? 0.3 : 0.7}
              onPress={nextMonth}
              style={[styles.monthNavBtn, isCurrentMonth && styles.monthNavBtnDisabled]}
            >
              <CaretRight size={18} color={isCurrentMonth ? Colors.neutral[300] : Colors.neutral[700]} weight="bold" />
            </TouchableOpacity>
          </View>

          {/* KPI 3 ô tháng */}
          <View style={styles.monthKpiRow}>
            <View style={styles.monthKpiItem}>
              <View style={[styles.monthKpiIcon, { backgroundColor: '#E6F9F2' }]}>
                <Coin size={16} color={BRAND_COLOR} weight="fill" />
              </View>
              <Text style={styles.monthKpiValue}>{VND(totalMonth)}</Text>
              <Text style={styles.monthKpiLabel}>Tổng thu tháng (đ)</Text>
            </View>
            <View style={styles.monthKpiDivider} />
            <View style={styles.monthKpiItem}>
              <View style={[styles.monthKpiIcon, { backgroundColor: '#EBF4FF' }]}>
                <SteeringWheel size={16} color="#2563EB" weight="fill" />
              </View>
              <Text style={styles.monthKpiValue}>{activeDays}</Text>
              <Text style={styles.monthKpiLabel}>Ngày hoạt động</Text>
            </View>
            <View style={styles.monthKpiDivider} />
            <View style={styles.monthKpiItem}>
              <View style={[styles.monthKpiIcon, { backgroundColor: '#FEF3C7' }]}>
                <TrendUp size={16} color="#D97706" weight="fill" />
              </View>
              <Text style={styles.monthKpiValue}>{VND(avgPerDay)}</Text>
              <Text style={styles.monthKpiLabel}>TB mỗi ngày hoạt động (đ)</Text>
            </View>
          </View>

          {/* Bar Chart theo ngày trong tháng */}
          {monthlyLoading ? (
            <View style={styles.chartLoadingBox}>
              <ActivityIndicator size="small" color={BRAND_COLOR} />
              <Text style={styles.chartLoadingText}>Đang tải dữ liệu tháng...</Text>
            </View>
          ) : chartData.length === 0 ? (
            <View style={styles.chartEmptyBox}>
              <ChartBar size={32} color={Colors.neutral[300]} />
              <Text style={styles.chartEmptyText}>Chưa có dữ liệu doanh thu tháng này</Text>
            </View>
          ) : (
            <>
              {/* Selected day tooltip */}
              {selectedDayIdx !== null && chartData[selectedDayIdx] && (
                <Animated.View entering={FadeIn.duration(200)} style={styles.dayTooltip}>
                  <Text style={styles.dayTooltipDate}>Ngày {chartData[selectedDayIdx].day}</Text>
                  <Text style={styles.dayTooltipAmount}>
                    {VND(chartData[selectedDayIdx].amount)} đ
                  </Text>
                </Animated.View>
              )}

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.monthBarsContainer}
              >
                {chartData.map((item, idx) => (
                  <TouchableOpacity
                    key={idx}
                    activeOpacity={0.7}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSelectedDayIdx(idx === selectedDayIdx ? null : idx);
                    }}
                    style={styles.monthBarCol}
                  >
                    <View style={styles.monthBarWrapper}>
                      <View
                        style={[
                          styles.monthBarFill,
                          { height: item.height },
                          item.amount === 0 && styles.monthBarEmpty,
                          selectedDayIdx === idx && styles.monthBarSelected,
                        ]}
                      />
                    </View>
                    {/* Chỉ hiện label ngày 1, 5, 10, 15, 20, 25, 30 */}
                    <Text style={styles.monthBarLabel}>
                      {[1, 5, 10, 15, 20, 25].includes(item.day) ? item.day : ''}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </>
          )}
        </Animated.View>

        {/* ─── Phân tích hiệu suất ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(150)} style={styles.performanceCard}>
          <View style={styles.sectionHeader}>
            <Lightning size={18} color="#D97706" weight="fill" />
            <Text style={styles.sectionTitle}>Phân tích hiệu suất</Text>
          </View>

          <View style={styles.perfGrid}>
            {[
              {
                label: 'Tỷ lệ chấp nhận chuyến',
                value: '92%',
                desc: 'Cao hơn 88% đối tác cùng khu vực',
                color: BRAND_COLOR,
                bg: '#E6F9F2',
              },
              {
                label: 'Tỷ lệ hoàn thành',
                value: `${overall?.completionRate ?? 100}%`,
                desc: 'Rất tốt — dưới 1% hủy',
                color: '#2563EB',
                bg: '#EBF4FF',
              },
              {
                label: 'TB thu nhập / chuyến',
                value: `${VND(avgPerTrip)} đ`,
                desc: `Trên ${tripCount} chuyến hoàn thành`,
                color: '#D97706',
                bg: '#FEF3C7',
              },
              {
                label: 'Km trung bình / chuyến',
                value: tripCount > 0
                  ? `${((overall?.totalDistanceKm ?? 0) / tripCount).toFixed(1)} km`
                  : '—',
                desc: 'Quãng đường di chuyển trung bình',
                color: '#9333EA',
                bg: '#F3E8FF',
              },
            ].map((item, idx) => (
              <View key={idx} style={styles.perfItem}>
                <View style={[styles.perfIconBg, { backgroundColor: item.bg }]}>
                  <Text style={[styles.perfValue, { color: item.color }]}>{item.value}</Text>
                </View>
                <Text style={styles.perfLabel}>{item.label}</Text>
                <Text style={styles.perfDesc}>{item.desc}</Text>
              </View>
            ))}
          </View>
        </Animated.View>

        {/* ─── Xếp hạng & Huy hiệu ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(200)} style={styles.rankingCard}>
          <View style={styles.sectionHeader}>
            <Trophy size={18} color="#D97706" weight="fill" />
            <Text style={styles.sectionTitle}>Xếp hạng & Thành tích</Text>
          </View>

          {/* Ranking badge */}
          <View style={styles.rankBadgeRow}>
            <LinearGradient
              colors={['#FEF3C7', '#FDE68A']}
              style={styles.rankBadge}
            >
              <Trophy size={28} color="#B45309" weight="fill" />
              <View style={{ flex: 1 }}>
                <Text style={styles.rankBadgeTitle}>Tài xế Vàng</Text>
                <Text style={styles.rankBadgeDesc}>Top 5% tài xế xuất sắc tháng 10</Text>
              </View>
            </LinearGradient>
          </View>

          {/* Achievement items */}
          {[
            { icon: '🎯', title: 'Đạt chỉ tiêu tuần', desc: '8/8 tuần liên tiếp đạt chỉ tiêu' },
            { icon: '⭐', title: 'Đánh giá 5 sao', desc: '94% khách hàng đánh giá 5 sao' },
            { icon: '🛡️', title: 'An toàn tuyệt đối', desc: 'Không có báo cáo vi phạm 6 tháng' },
            { icon: '⚡', title: 'Phản hồi nhanh', desc: 'TB chấp nhận chuyến < 12 giây' },
          ].map((ach, idx) => (
            <View key={idx} style={styles.achItem}>
              <Text style={styles.achEmoji}>{ach.icon}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.achTitle}>{ach.title}</Text>
                <Text style={styles.achDesc}>{ach.desc}</Text>
              </View>
            </View>
          ))}
        </Animated.View>

        {/* ─── Giờ cao điểm & Phân tích loại chuyến ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(250)} style={styles.analysisCard}>
          <View style={styles.sectionHeader}>
            <Clock size={18} color="#9333EA" weight="fill" />
            <Text style={styles.sectionTitle}>Phân tích chuyến xe</Text>
          </View>

          <View style={styles.analysisRow}>
            <View style={styles.analysisItem}>
              <Text style={styles.analysisItemTitle}>Giờ cao điểm nhất</Text>
              <Text style={styles.analysisItemValue}>06:30 – 08:30</Text>
              <Text style={styles.analysisItemSub}>& 17:00 – 19:30</Text>
            </View>
            <View style={styles.analysisDivider} />
            <View style={styles.analysisItem}>
              <Text style={styles.analysisItemTitle}>Tuyến đường phổ biến</Text>
              <Text style={styles.analysisItemValue}>Nội thành</Text>
              <Text style={styles.analysisItemSub}>78% chuyến ngắn dưới 20 km</Text>
            </View>
          </View>

          {/* Loại xe phổ biến */}
          <View style={styles.vehicleTypeRow}>
            <Text style={styles.vehicleTypeTitle}>Loại xe được đặt:</Text>
            <View style={styles.vehicleTypeBar}>
              <View style={[styles.vehicleTypeSegment, { flex: 0.78, backgroundColor: BRAND_COLOR }]}>
                <Text style={styles.vehicleTypeSegLabel}>4 chỗ 78%</Text>
              </View>
              <View style={[styles.vehicleTypeSegment, { flex: 0.22, backgroundColor: Colors.primary[300] }]}>
                <Text style={styles.vehicleTypeSegLabel}>7 chỗ 22%</Text>
              </View>
            </View>
          </View>
        </Animated.View>
      </ScrollView>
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
  headerBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FEF3C7', paddingHorizontal: Spacing.sm, paddingVertical: 6, borderRadius: Radius.full, borderWidth: 1, borderColor: '#FDE68A' },
  headerBadgeText: { fontFamily: FontFamily.bold, fontSize: FontSize.xs, color: '#B45309' },
  scrollContent: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.md, gap: Spacing.base },
  // Overall card
  overallCard: { borderRadius: Radius.lg, padding: Spacing.lg, ...Shadows.md },
  overallCardTitle: { fontFamily: FontFamily.semiBold, fontSize: 11, color: 'rgba(255,255,255,0.5)', letterSpacing: 1 },
  overallCardAmount: { fontFamily: FontFamily.bold, fontSize: 30, color: '#FFFFFF', marginTop: 4, letterSpacing: -0.5 },
  overallCurrency: { fontSize: 18, color: '#00B37D' },
  overallMiniStats: { flexDirection: 'row', alignItems: 'center', marginTop: Spacing.base, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)' },
  overallMiniItem: { flex: 1, alignItems: 'center', gap: 3 },
  overallMiniVal: { fontFamily: FontFamily.bold, fontSize: FontSize.sm, color: '#FFFFFF', marginTop: 2 },
  overallMiniLabel: { fontFamily: FontFamily.regular, fontSize: 10, color: 'rgba(255,255,255,0.5)' },
  overallMiniDivider: { width: 1, height: 32, backgroundColor: 'rgba(255,255,255,0.1)' },
  // Month chart
  monthChartCard: { backgroundColor: '#FFFFFF', borderRadius: Radius.lg, padding: Spacing.base, borderWidth: 1, borderColor: Colors.neutral[200], ...Shadows.sm },
  monthSelector: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.base },
  monthNavBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.neutral[100], alignItems: 'center', justifyContent: 'center' },
  monthNavBtnDisabled: { opacity: 0.4 },
  monthSelectorText: { fontFamily: FontFamily.bold, fontSize: FontSize.base, color: Colors.neutral[900] },
  monthKpiRow: { flexDirection: 'row', alignItems: 'stretch', marginBottom: Spacing.md, backgroundColor: Colors.neutral[50], borderRadius: Radius.md, padding: Spacing.sm },
  monthKpiItem: { flex: 1, alignItems: 'center', gap: 4 },
  monthKpiIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  monthKpiValue: { fontFamily: FontFamily.bold, fontSize: FontSize.sm, color: Colors.neutral[900], textAlign: 'center' },
  monthKpiLabel: { fontFamily: FontFamily.regular, fontSize: 9, color: Colors.neutral[500], textAlign: 'center' },
  monthKpiDivider: { width: 1, backgroundColor: Colors.neutral[200], marginHorizontal: Spacing.xs },
  chartLoadingBox: { height: 80, alignItems: 'center', justifyContent: 'center', gap: 8 },
  chartLoadingText: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.neutral[400] },
  chartEmptyBox: { height: 80, alignItems: 'center', justifyContent: 'center', gap: 8 },
  chartEmptyText: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: Colors.neutral[400] },
  dayTooltip: { alignSelf: 'center', backgroundColor: Colors.neutral[900], borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, marginBottom: Spacing.sm, alignItems: 'center' },
  dayTooltipDate: { fontFamily: FontFamily.semiBold, fontSize: FontSize.xs, color: 'rgba(255,255,255,0.7)' },
  dayTooltipAmount: { fontFamily: FontFamily.bold, fontSize: FontSize.base, color: '#00B37D' },
  monthBarsContainer: { paddingVertical: 4, gap: 3, alignItems: 'flex-end', height: CHART_H + 24 },
  monthBarCol: { alignItems: 'center', width: 18 },
  monthBarWrapper: { height: CHART_H, justifyContent: 'flex-end', width: '100%' },
  monthBarFill: { width: '100%', backgroundColor: Colors.primary[300], borderRadius: 2 },
  monthBarEmpty: { backgroundColor: Colors.neutral[200] },
  monthBarSelected: { backgroundColor: BRAND_COLOR },
  monthBarLabel: { fontFamily: FontFamily.regular, fontSize: 8, color: Colors.neutral[400], marginTop: 2 },
  // Performance
  performanceCard: { backgroundColor: '#FFFFFF', borderRadius: Radius.lg, padding: Spacing.base, borderWidth: 1, borderColor: Colors.neutral[200], ...Shadows.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: Spacing.md },
  sectionTitle: { fontFamily: FontFamily.bold, fontSize: FontSize.base, color: Colors.neutral[900] },
  perfGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  perfItem: { flex: 1, minWidth: '45%', backgroundColor: Colors.neutral[50], borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1, borderColor: Colors.neutral[200] },
  perfIconBg: { borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 4, alignSelf: 'flex-start', marginBottom: 6 },
  perfValue: { fontFamily: FontFamily.bold, fontSize: FontSize.base },
  perfLabel: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Colors.neutral[700], marginTop: 2 },
  perfDesc: { fontFamily: FontFamily.regular, fontSize: 10, color: Colors.neutral[500], marginTop: 2 },
  // Ranking
  rankingCard: { backgroundColor: '#FFFFFF', borderRadius: Radius.lg, padding: Spacing.base, borderWidth: 1, borderColor: Colors.neutral[200], ...Shadows.sm },
  rankBadgeRow: { marginBottom: Spacing.md },
  rankBadge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, borderRadius: Radius.md, padding: Spacing.md },
  rankBadgeTitle: { fontFamily: FontFamily.bold, fontSize: FontSize.base, color: '#92400E' },
  rankBadgeDesc: { fontFamily: FontFamily.regular, fontSize: FontSize.xs, color: '#B45309', marginTop: 2 },
  achItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.neutral[100] },
  achEmoji: { fontSize: 22, width: 36, textAlign: 'center' },
  achTitle: { fontFamily: FontFamily.semiBold, fontSize: FontSize.xs, color: Colors.neutral[900] },
  achDesc: { fontFamily: FontFamily.regular, fontSize: 11, color: Colors.neutral[500], marginTop: 1 },
  // Analysis
  analysisCard: { backgroundColor: '#FFFFFF', borderRadius: Radius.lg, padding: Spacing.base, borderWidth: 1, borderColor: Colors.neutral[200], ...Shadows.sm },
  analysisRow: { flexDirection: 'row', marginBottom: Spacing.md },
  analysisItem: { flex: 1 },
  analysisDivider: { width: 1, backgroundColor: Colors.neutral[200], marginHorizontal: Spacing.base },
  analysisItemTitle: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Colors.neutral[600], marginBottom: 4 },
  analysisItemValue: { fontFamily: FontFamily.bold, fontSize: FontSize.sm, color: Colors.neutral[900] },
  analysisItemSub: { fontFamily: FontFamily.regular, fontSize: 11, color: Colors.neutral[500], marginTop: 2 },
  vehicleTypeRow: { marginTop: Spacing.xs },
  vehicleTypeTitle: { fontFamily: FontFamily.semiBold, fontSize: FontSize.xs, color: Colors.neutral[700], marginBottom: Spacing.sm },
  vehicleTypeBar: { flexDirection: 'row', height: 32, borderRadius: Radius.sm, overflow: 'hidden' },
  vehicleTypeSegment: { justifyContent: 'center', alignItems: 'center' },
  vehicleTypeSegLabel: { fontFamily: FontFamily.bold, fontSize: 10, color: '#FFFFFF' },
});
