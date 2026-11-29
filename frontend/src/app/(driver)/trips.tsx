/**
 * SmartRide — Driver Trips Screen (Danh sách chuyến xe của Tài xế)
 *
 * Giao diện tối giản, tập trung vào các thông tin cốt lõi:
 * - Tabs: Sắp chạy | Đang chạy | Hoàn thành
 * - Mỗi thẻ chuyến hiển thị gọn: Trạng thái, Ngày giờ đến, Thời gian bắt đầu
 *   (chờ chốt trước 24h nếu chưa khoá lịch), Điểm xuất phát -> Điểm đến,
 *   Tỉ lệ lấp đầy, Số hành khách đã đặt và Số ghế còn trống.
 * - Chạm vào thẻ để mở màn hình Chi tiết chuyến đi.
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Clock,
  Users,
  CaretRight,
  Plus,
  LockKey,
  FlagBanner,
  Car,
} from 'phosphor-react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { StatusChip } from '@/components/common/StatusChip';
import { getDriverTrips, type DriverTrip } from '@/services/driverService';

type TripTab = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED';

function getTripStatusBadge(
  rawStatus: string,
): { label: string; variant: 'success' | 'warning' | 'info' | 'neutral' } {
  switch (rawStatus) {
    case 'FULL':
      return { label: 'Đã kín ghế', variant: 'info' };
    case 'PARTIALLY_BOOKED':
      return { label: 'Đã có khách', variant: 'warning' };
    case 'IN_PROGRESS':
      return { label: 'Đang chạy', variant: 'info' };
    case 'COMPLETED':
      return { label: 'Hoàn thành', variant: 'neutral' };
    case 'OPEN_FOR_BOOKING':
    case 'PUBLISHED':
    default:
      return { label: 'Đang mở đặt chỗ', variant: 'success' };
  }
}

/** Định dạng gọn "HH:mm · dd/MM/yyyy" từ ISO hoặc chuỗi đã format sẵn */
function formatDisplayDateTime(isoStr?: string | null, preformatted?: string | null): string {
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
  return '--:--';
}

/** Định dạng ngắn "HH:mm · dd/MM" cho cột giờ bắt đầu */
function formatShortDateTime(isoStr?: string | null, preformatted?: string | null): string {
  if (isoStr) {
    const d = new Date(isoStr);
    if (!isNaN(d.getTime())) {
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      return `${hh}:${mm} · ${dd}/${mo}`;
    }
  }
  if (preformatted && preformatted !== '--:--') {
    return preformatted.replace(' • ', ' · ');
  }
  return '—';
}

export default function DriverTripsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TripTab>('SCHEDULED');
  const [trips, setTrips] = useState<DriverTrip[]>([]);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const loadTrips = useCallback(async () => {
    try {
      const list = await getDriverTrips();
      setTrips(list);
    } catch (err) {
      console.error('[DriverTrips] Error loading trips:', err);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadTrips();
    }, [loadTrips]),
  );

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    loadTrips();
  }, [loadTrips]);

  const filteredTrips = trips.filter((t) => t.status === activeTab);

  const handleTabChange = (tab: TripTab) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setActiveTab(tab);
  };

  const handleOpenTripDetail = (tripId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({
      pathname: '/(driver)/trip-detail' as any,
      params: { tripId },
    });
  };

  const scheduledCount = trips.filter((t) => t.status === 'SCHEDULED').length;
  const inProgressCount = trips.filter((t) => t.status === 'IN_PROGRESS').length;
  const completedCount = trips.filter((t) => t.status === 'COMPLETED').length;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <LinearGradient
        colors={['rgba(0, 179, 125, 0.14)', 'rgba(0, 179, 125, 0.03)', 'transparent']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.ambientAura}
        pointerEvents="none"
      />

      {/* ── Header ── */}
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Chuyến xe của tôi
        </Text>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            router.push('/(driver)/publish' as any);
          }}
          style={({ pressed }) => [styles.addTripBtn, pressed && { opacity: 0.88 }]}
        >
          <Plus size={15} color="#FFFFFF" weight="bold" />
          <Text style={styles.addTripText}>Tạo chuyến</Text>
        </Pressable>
      </View>

      {/* ── Tabs Switcher ── */}
      <View style={styles.tabContainer}>
        <Pressable
          onPress={() => handleTabChange('SCHEDULED')}
          style={[styles.tabBtn, activeTab === 'SCHEDULED' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'SCHEDULED' && styles.tabTextActive]}>
            Sắp chạy ({scheduledCount})
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleTabChange('IN_PROGRESS')}
          style={[styles.tabBtn, activeTab === 'IN_PROGRESS' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'IN_PROGRESS' && styles.tabTextActive]}>
            Đang chạy ({inProgressCount})
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleTabChange('COMPLETED')}
          style={[styles.tabBtn, activeTab === 'COMPLETED' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'COMPLETED' && styles.tabTextActive]}>
            Hoàn thành ({completedCount})
          </Text>
        </Pressable>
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
        {filteredTrips.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Car size={32} color={BRAND_COLOR} weight="duotone" />
            </View>
            <Text style={styles.emptyTitle}>Chưa có chuyến xe nào</Text>
            <Text style={styles.emptySubtitle}>
              Bấm &quot;Tạo chuyến&quot; để đăng lịch trình mới và bắt đầu nhận khách.
            </Text>
          </View>
        ) : (
          filteredTrips.map((trip, idx) => {
            const badge = getTripStatusBadge(trip.rawStatus);
            const fillRatio =
              trip.totalSeats > 0
                ? Math.min(100, Math.round((trip.bookedSeats / trip.totalSeats) * 100))
                : 0;
            const passengerCount = trip.passengers.length;
            const hasConfirmedStart =
              trip.isFrozen ||
              trip.status === 'IN_PROGRESS' ||
              trip.status === 'COMPLETED';
            const arrivalLabel = formatDisplayDateTime(
              trip.targetArrivalTimeIso || trip.estimatedArrivalIso,
              trip.targetArrivalTime || trip.estimatedArrival,
            );
            const startTimeLabel = hasConfirmedStart
              ? formatShortDateTime(trip.departureTimeIso, trip.departureTime)
              : '—';

            return (
              <Animated.View
                key={trip.id}
                entering={FadeInDown.duration(300).delay(Math.min(idx * 60, 240))}
              >
                <Pressable
                  onPress={() => handleOpenTripDetail(trip.id)}
                  style={({ pressed }) => [
                    styles.tripCard,
                    pressed && styles.tripCardPressed,
                  ]}
                >
                  {/* ── Row 1: Trạng thái + Nhãn chốt lịch / Mũi tên ── */}
                  <View style={styles.cardTopRow}>
                    <View style={styles.topLeftGroup}>
                      <StatusChip label={badge.label} variant={badge.variant} size="sm" />
                      {trip.isFrozen && trip.status === 'SCHEDULED' && (
                        <View style={styles.frozenPill}>
                          <LockKey size={11} color="#065F46" weight="fill" />
                          <Text style={styles.frozenPillText}>Đã chốt</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.detailHint}>
                      <Text style={styles.detailHintText}>Chi tiết</Text>
                      <CaretRight size={14} color={Colors.neutral[400]} weight="bold" />
                    </View>
                  </View>

                  {/* ── Row 2: Khối thời gian (Ngày giờ đến & Giờ bắt đầu) ── */}
                  <View style={styles.timeStrip}>
                    <View style={styles.timeCol}>
                      <View style={styles.timeColLabelRow}>
                        <FlagBanner size={12} color={BRAND_COLOR} weight="fill" />
                        <Text style={styles.timeColLabel}>Ngày giờ đến</Text>
                      </View>
                      <Text style={styles.timeColValuePrimary} numberOfLines={1}>
                        {arrivalLabel}
                      </Text>
                    </View>

                    <View style={styles.timeStripDivider} />

                    <View style={[styles.timeCol, { flex: 0.78 }]}>
                      <View style={styles.timeColLabelRow}>
                        <Clock size={12} color={Colors.neutral[500]} weight="bold" />
                        <Text style={styles.timeColLabel}>Bắt đầu</Text>
                      </View>
                      <Text
                        style={
                          hasConfirmedStart
                            ? styles.timeColValue
                            : styles.timeColValuePending
                        }
                        numberOfLines={1}
                      >
                        {startTimeLabel}
                      </Text>
                    </View>
                  </View>

                  {/* ── Row 3: Lộ trình gọn (Điểm xuất phát -> Điểm đến) ── */}
                  <View style={styles.routeBox}>
                    <View style={styles.routeTimelineCol}>
                      <View style={[styles.dot, { backgroundColor: BRAND_COLOR }]} />
                      <View style={styles.routeLine} />
                      <View style={[styles.dot, { backgroundColor: Colors.error.main }]} />
                    </View>
                    <View style={styles.routeAddrCol}>
                      <Text style={styles.pointText} numberOfLines={1}>
                        {trip.origin}
                      </Text>
                      <Text style={styles.pointText} numberOfLines={1}>
                        {trip.destination}
                      </Text>
                    </View>
                  </View>

                  {/* ── Row 4: Tỉ lệ lấp đầy, Số hành khách đã đặt, Số ghế còn trống ── */}
                  <View style={styles.occupancySection}>
                    <View style={styles.occupancyTopRow}>
                      <Text style={styles.fillPercentText}>Lấp đầy {fillRatio}%</Text>
                      <Text style={styles.availableSeatsText}>
                        Còn trống <Text style={styles.availableSeatsBold}>{trip.availableSeats} ghế</Text>
                      </Text>
                    </View>

                    <View style={styles.progressBarBg}>
                      <View
                        style={[
                          styles.progressBarFill,
                          { width: `${fillRatio}%` },
                        ]}
                      />
                    </View>

                    <View style={styles.occupancyFooterRow}>
                      <View style={styles.passengerStatPill}>
                        <Users size={13} color={BRAND_COLOR} weight="fill" />
                        <Text style={styles.passengerStatText}>
                          {passengerCount} hành khách đã đặt
                        </Text>
                      </View>
                      <Text style={styles.bookedSeatsText}>
                        {trip.bookedSeats}/{trip.totalSeats} ghế
                      </Text>
                    </View>
                  </View>
                </Pressable>
              </Animated.View>
            );
          })
        )}

        <View style={styles.bottomPadding} />
      </ScrollView>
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
    height: 220,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.md,
    marginBottom: Spacing.md,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    color: Colors.neutral[900],
    flex: 1,
    marginRight: 8,
  },
  addTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radius.chip,
    flexShrink: 0,
  },
  addTripText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: Radius.input,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginHorizontal: Spacing.base,
    padding: 3,
    marginBottom: Spacing.base,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    borderRadius: Radius.chip,
  },
  tabBtnActive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.xs,
  },
  tabText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[600],
  },
  tabTextActive: {
    fontFamily: FontFamily.semiBold,
    color: BRAND_COLOR,
  },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingBottom: 40,
  },
  tripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
    gap: 12,
    ...Shadows.subtle,
  },
  tripCardPressed: {
    backgroundColor: '#FAFDFB',
    borderColor: Colors.primary[300],
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  frozenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  frozenPillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10.5,
    color: '#065F46',
  },
  detailHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  detailHintText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[500],
  },
  timeStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  timeCol: {
    flex: 1,
    gap: 3,
  },
  timeColLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeColLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  timeColValuePrimary: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: Colors.neutral[900],
  },
  timeColValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Colors.neutral[800],
  },
  timeColValuePending: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: Colors.neutral[400],
  },
  timeStripDivider: {
    width: 1,
    height: 28,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 12,
  },
  routeBox: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    paddingHorizontal: 2,
  },
  routeTimelineCol: {
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    width: 10,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  routeLine: {
    width: 1.5,
    flex: 1,
    minHeight: 12,
    backgroundColor: Colors.neutral[300],
    marginVertical: 3,
  },
  routeAddrCol: {
    flex: 1,
    gap: 8,
  },
  pointText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
  },
  occupancySection: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
    gap: 6,
  },
  occupancyTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  fillPercentText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: BRAND_COLOR,
  },
  availableSeatsText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Colors.neutral[600],
  },
  availableSeatsBold: {
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[900],
  },
  progressBarBg: {
    height: 6,
    backgroundColor: Colors.neutral[200],
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: BRAND_COLOR,
    borderRadius: 3,
  },
  occupancyFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  passengerStatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  passengerStatText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[700],
  },
  bookedSeatsText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Colors.neutral[500],
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 64,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Colors.primary[50],
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[800],
  },
  emptySubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[500],
    textAlign: 'center',
    lineHeight: 20,
  },
  bottomPadding: {
    height: 90,
  },
});
