/**
 * SmartRide — Driver Trips Screen (Task 4.7: Chuyến của tôi — Tài xế)
 *
 * Màn hình danh sách và quản lý các chuyến xe của Tài xế (GET /api/trips/my-trips):
 * - Tabs phân loại: Sắp chạy | Đang chạy | Đã hoàn thành
 * - Hiển thị trạng thái chuyến (OPEN_FOR_BOOKING, PARTIALLY_BOOKED, FULL), tiến độ lấp đầy ghế, doanh thu dự kiến
 * - Tóm tắt lộ trình 3 pha tối ưu (RouteStop[]) và danh sách hành khách đã đặt vé (100% AUTO_ACCEPT)
 * - Cho phép Tài xế click vào 1 chuyến đi để mở màn hình "Chi tiết chuyến đi" (/(driver)/trip-detail)
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  RefreshControl,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Clock,
  Users,
  Phone,
  ChatCircle,
  CaretRight,
  Plus,
  Sparkle,
  NavigationArrow,
  LockKey,
} from 'phosphor-react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { getDriverTrips, freezeDriverTrip, type DriverTrip } from '@/services/driverService';

type TripTab = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED';

function getTripStatusBadge(rawStatus: string) {
  switch (rawStatus) {
    case 'FULL':
      return { label: 'FULL • Đủ ghế', bg: '#DBEAFE', text: '#1D4ED8' };
    case 'PARTIALLY_BOOKED':
      return { label: 'PARTIALLY_BOOKED • Đã có khách', bg: '#E6F9F2', text: '#008055' };
    case 'IN_PROGRESS':
      return { label: 'IN_PROGRESS • Đang chạy', bg: '#FEF3C7', text: '#B45309' };
    case 'COMPLETED':
      return { label: 'COMPLETED • Hoàn thành', bg: '#F3F4F6', text: '#374151' };
    case 'OPEN_FOR_BOOKING':
    case 'PUBLISHED':
    default:
      return { label: 'OPEN_FOR_BOOKING • Đang mở', bg: '#ECFDF5', text: '#059669' };
  }
}

function formatShortTime(isoStr?: string | null): string {
  if (!isoStr) return '--:--';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '--:--';
  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

export default function DriverTripsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TripTab>('SCHEDULED');
  const [trips, setTrips] = useState<DriverTrip[]>([]);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [freezingTripId, setFreezingTripId] = useState<string | null>(null);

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
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push({
      pathname: '/(driver)/trip-detail' as any,
      params: { tripId },
    });
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Top Ambient Aura */}
      <LinearGradient
        colors={['rgba(0, 179, 125, 0.15)', 'rgba(0, 179, 125, 0.03)', 'transparent']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.ambientAura}
        pointerEvents="none"
      />

      <View style={styles.headerRow}>
        <View>
          <Text style={styles.headerTitle}>Chuyến xe của tôi</Text>
          <Text style={styles.headerSubtitle}>
            Chạm vào chuyến đi để xem lộ trình 3 pha chi tiết
          </Text>
        </View>
        <Pressable
          onPress={() => router.push('/(driver)/publish' as any)}
          style={styles.addTripBtn}
        >
          <Plus size={16} color={Colors.neutral[0]} weight="bold" />
          <Text style={styles.addTripText}>Tạo chuyến</Text>
        </Pressable>
      </View>

      {/* Tabs Switcher */}
      <View style={styles.tabContainer}>
        <Pressable
          onPress={() => handleTabChange('SCHEDULED')}
          style={[styles.tabBtn, activeTab === 'SCHEDULED' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'SCHEDULED' && styles.tabTextActive]}>
            Sắp chạy ({trips.filter((t) => t.status === 'SCHEDULED').length})
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleTabChange('IN_PROGRESS')}
          style={[styles.tabBtn, activeTab === 'IN_PROGRESS' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'IN_PROGRESS' && styles.tabTextActive]}>
            Đang chạy ({trips.filter((t) => t.status === 'IN_PROGRESS').length})
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleTabChange('COMPLETED')}
          style={[styles.tabBtn, activeTab === 'COMPLETED' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'COMPLETED' && styles.tabTextActive]}>
            Đã hoàn thành ({trips.filter((t) => t.status === 'COMPLETED').length})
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
            <Text style={styles.emptyEmoji}>🚗</Text>
            <Text style={styles.emptyTitle}>Chưa có chuyến xe nào</Text>
            <Text style={styles.emptySubtitle}>
              Bấm "Tạo chuyến" để mở bán ghế tự động (AUTO_ACCEPT) cho hành khách liên tỉnh
            </Text>
          </View>
        ) : (
          filteredTrips.map((trip, idx) => {
            const badge = getTripStatusBadge(trip.rawStatus);
            const fillRatio =
              trip.totalSeats > 0
                ? Math.min(100, Math.round((trip.bookedSeats / trip.totalSeats) * 100))
                : 0;
            const pickupStopsCount = trip.routeStops.filter(
              (s) => s.stopType === 'PICKUP',
            ).length;
            const dropoffStopsCount = trip.routeStops.filter(
              (s) => s.stopType === 'DROPOFF',
            ).length;

            return (
              <Animated.View
                key={trip.id}
                entering={FadeInDown.duration(350).delay(idx * 80)}
              >
                <View style={styles.tripCard}>
                  <Pressable onPress={() => handleOpenTripDetail(trip.id)}>
                    {/* Row 1: Trạng thái chuyến + 100% AUTO_ACCEPT */}
                    <View style={styles.statusRow}>
                      <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                        <Text style={[styles.statusBadgeText, { color: badge.text }]}>
                          {badge.label}
                        </Text>
                      </View>
                      <View style={styles.autoAcceptPill}>
                        <Sparkle size={11} color="#008055" weight="fill" />
                        <Text style={styles.autoAcceptPillText}>AUTO_ACCEPT</Text>
                      </View>
                    </View>

                    {/* Row 2: Giờ xuất bến + Số ghế */}
                    <View style={styles.cardHeader}>
                      <View style={styles.timeTag}>
                        <Clock size={14} color={BRAND_COLOR} weight="bold" />
                        <Text style={styles.timeText}>{trip.departureTime}</Text>
                      </View>
                      <View style={styles.seatsTag}>
                        <Users size={14} color={Colors.primary[700]} weight="fill" />
                        <Text style={styles.seatsText}>
                          {trip.bookedSeats}/{trip.totalSeats} ghế
                        </Text>
                      </View>
                    </View>

                    {/* Lộ trình S -> B */}
                    <View style={styles.routeBox}>
                      <View style={styles.routePoint}>
                        <View style={[styles.dot, { backgroundColor: BRAND_COLOR }]} />
                        <Text style={styles.pointText} numberOfLines={1}>
                          {trip.origin}
                        </Text>
                      </View>
                      <View style={styles.line} />
                      <View style={styles.routePoint}>
                        <View style={[styles.dot, { backgroundColor: Colors.error.main }]} />
                        <Text style={styles.pointText} numberOfLines={1}>
                          {trip.destination}
                        </Text>
                      </View>
                    </View>

                    {/* Thanh tiến độ lấp đầy ghế */}
                    <View style={styles.progressContainer}>
                      <View style={styles.progressBarBg}>
                        <View
                          style={[
                            styles.progressBarFill,
                            { width: `${fillRatio}%` },
                          ]}
                        />
                      </View>
                      <View style={styles.progressMetaRow}>
                        <Text style={styles.progressText}>Đã lấp đầy {fillRatio}%</Text>
                        <Text style={styles.progressText}>
                          Còn trống {trip.availableSeats} ghế
                        </Text>
                      </View>
                    </View>

                    {/* Tóm tắt nhanh lộ trình 3 pha RouteStop */}
                    <View style={styles.threePhasePreviewBox}>
                      <View style={styles.threePhaseHeader}>
                        <NavigationArrow size={15} color={BRAND_COLOR} weight="bold" />
                        <Text style={styles.threePhaseTitle}>
                          Lộ trình 3 pha ({trip.routeStops.length} điểm dừng tối ưu):
                        </Text>
                      </View>
                      <Text style={styles.threePhaseSummaryText}>
                        S → {pickupStopsCount} điểm đón Pha 1 (G) → Cao tốc ({trip.distance}) →{' '}
                        {dropoffStopsCount} điểm trả Pha 3 (H) → B
                      </Text>
                    </View>
                  </Pressable>

                  {/* Danh sách hành khách đã đặt vé (100% AUTO_ACCEPT, không có nút duyệt/từ chối) */}
                  {trip.passengers.length > 0 && (
                    <View style={styles.passengerSection}>
                      <Text style={styles.passengerTitle}>
                        Hành khách trên chuyến ({trip.passengers.length}):
                      </Text>
                      {trip.passengers.map((p) => (
                        <View key={p.id} style={styles.passengerRow}>
                          <View style={styles.passengerCol}>
                            <Text style={styles.passengerName}>
                              {p.name} ({p.seats} ghế)
                            </Text>
                            <Text style={styles.passengerPickup} numberOfLines={1}>
                              Đón ({formatShortTime(p.estimatedPickupTime)}): {p.pickupLocation}
                            </Text>
                          </View>
                          <View style={styles.contactActions}>
                            <Pressable
                              onPress={() => {
                                Linking.openURL(`tel:${p.phone}`).catch(() => {
                                  Toast.show({
                                    type: 'info',
                                    text1: `Gọi điện cho ${p.name}: ${p.phone}`,
                                  });
                                });
                              }}
                              style={styles.iconBtn}
                            >
                              <Phone size={15} color={BRAND_COLOR} weight="fill" />
                            </Pressable>
                            <Pressable
                              onPress={() => {
                                Toast.show({
                                  type: 'info',
                                  text1: `Nhắn tin cho ${p.name}`,
                                });
                              }}
                              style={styles.iconBtn}
                            >
                              <ChatCircle size={15} color="#0284C7" weight="fill" />
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Footer: Doanh thu + Nút Xem chi tiết lộ trình 3 pha / Bắt đầu */}
                  <View style={styles.cardFooter}>
                    <View>
                      <Text style={styles.earnLabel}>
                        Dự thu ({trip.pricePerSeat.toLocaleString('vi-VN')}đ/ghế)
                      </Text>
                      <Text style={styles.earnValue}>
                        {trip.estimatedEarnings.toLocaleString('vi-VN')}đ
                      </Text>
                    </View>

                    <View style={styles.footerBtnsRow}>
                      {!trip.isFrozen && trip.status !== 'CANCELLED' && trip.status !== 'COMPLETED' && (
                        <Pressable
                          disabled={freezingTripId === trip.id}
                          onPress={async () => {
                            if (freezingTripId) return;
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                            setFreezingTripId(trip.id);
                            try {
                              await freezeDriverTrip(trip.id);
                              setTrips((prev) =>
                                prev.map((t) =>
                                  t.id === trip.id ? { ...t, isFrozen: true } : t,
                                ),
                              );
                              Toast.show({
                                type: 'success',
                                text1: 'Đã chốt lịch (Freeze) thành công!',
                                text2: 'Đã khóa lộ trình & gửi thông báo In-App cho hành khách',
                              });
                              await loadTrips();
                            } catch (err: any) {
                              Toast.show({
                                type: 'error',
                                text1: 'Lỗi chốt chuyến',
                                text2: err?.response?.data?.message || 'Không thể chốt chuyến',
                              });
                            } finally {
                              setFreezingTripId(null);
                            }
                          }}
                          style={[
                            styles.quickFreezeBtn,
                            freezingTripId === trip.id && { opacity: 0.6 },
                          ]}
                        >
                          <LockKey size={13} color="#B45309" weight="bold" />
                          <Text style={styles.quickFreezeText}>
                            {freezingTripId === trip.id ? 'Đang chốt...' : 'Freeze'}
                          </Text>
                        </Pressable>
                      )}

                      <Pressable
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          router.push({
                            pathname: '/(driver)/active-trip' as any,
                            params: { tripId: trip.id },
                          });
                        }}
                        style={styles.navIconBtn}
                      >
                        <NavigationArrow size={15} color={BRAND_COLOR} weight="fill" />
                      </Pressable>

                      <Pressable
                        onPress={() => handleOpenTripDetail(trip.id)}
                        style={styles.manageBtn}
                      >
                        <Text style={styles.manageText}>Chi tiết lộ trình 3 pha</Text>
                        <CaretRight size={14} color={Colors.neutral[0]} weight="bold" />
                      </Pressable>
                    </View>
                  </View>
                </View>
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
  headerSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  addTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  addTripText: {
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
    fontSize: 12,
    color: Colors.neutral[600],
  },
  tabTextActive: {
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
  },
  tripCard: {
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    marginBottom: Spacing.base,
    gap: 11,
    ...Shadows.xs,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  statusBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
  },
  autoAcceptPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  autoAcceptPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#008055',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  timeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: Colors.primary[800],
  },
  seatsTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.neutral[100],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  seatsText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.caption,
    color: Colors.neutral[700],
  },
  routeBox: {
    gap: 6,
    paddingLeft: 4,
  },
  routePoint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  line: {
    width: 2,
    height: 12,
    backgroundColor: Colors.neutral[300],
    marginLeft: 3,
  },
  pointText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
    flex: 1,
  },
  progressContainer: {
    gap: 4,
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
  progressMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressText: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  threePhasePreviewBox: {
    backgroundColor: '#F3FAF6',
    borderRadius: Radius.md,
    padding: 9,
    borderWidth: 1,
    borderColor: '#CBEAD8',
    gap: 3,
  },
  threePhaseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  threePhaseTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#008055',
  },
  threePhaseSummaryText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[700],
  },
  passengerSection: {
    backgroundColor: Colors.neutral[50],
    borderRadius: Radius.md,
    padding: 10,
    gap: 8,
  },
  passengerTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Colors.neutral[700],
  },
  passengerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral[200],
  },
  passengerCol: {
    flex: 1,
    gap: 2,
  },
  passengerName: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
  },
  passengerPickup: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  contactActions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.neutral[0],
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.xs,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
  },
  earnLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  earnValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: BRAND_COLOR,
  },
  footerBtnsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  navIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#E6F9F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  manageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 13,
    backgroundColor: BRAND_COLOR,
    borderRadius: Radius.full,
  },
  manageText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: Colors.neutral[0],
  },
  quickFreezeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.full,
  },
  quickFreezeText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#92400E',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 8,
  },
  emptyEmoji: {
    fontSize: 48,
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
    paddingHorizontal: 40,
  },
  bottomPadding: {
    height: 96,
  },
});
