/**
 * SmartRide — Driver Trips Screen (Danh sách chuyến xe của Tài xế)
 *
 * Bố cục hiện đại, đa sắc theo trạng thái chuyến đi, đồng bộ bộ nhận diện SmartRide:
 * - Header Gradient Cyan -> Emerald bo góc + nút "+ Tạo chuyến" nổi bật + thanh 3 tab mờ kính
 * - Mỗi thẻ chuyến mang dải màu trạng thái riêng biệt (Đang chạy, Đã kín ghế, Đã có khách,
 *   Đang mở đặt chỗ, Hoàn thành) giúp tài xế nhận diện tức thì
 * - Khối thời gian nhuộm màu hài hoà (Ngày giờ đến & Giờ bắt đầu / Chờ chốt 24h)
 * - Lộ trình gọn gàng, thanh tiến độ lấp đầy gradient, số hành khách & doanh thu dự kiến
 */

import React, { useState, useCallback, useEffect } from 'react';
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
  CurrencyCircleDollar,
  NavigationArrow,
  CheckCircle,
  Sparkle,
} from 'phosphor-react-native';
import Animated, {
  FadeInDown,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { getDriverTrips, type DriverTrip } from '@/services/driverService';

type TripTab = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED';

const SCREEN_BG = '#F3F7F6';

interface TripCardTheme {
  label: string;
  headerGradient: readonly [string, string, ...string[]];
  progressGradient: readonly [string, string];
  tintBg: string;
  tintBorder: string;
  accentColor: string;
  pillBg: string;
  pillText: string;
  isLive?: boolean;
  isCompleted?: boolean;
}

function getTripCardTheme(rawStatus: string, status: string): TripCardTheme {
  if (rawStatus === 'IN_PROGRESS' || status === 'IN_PROGRESS') {
    return {
      label: 'Đang chạy',
      headerGradient: ['#0284C7', '#009EFD', '#00C896'],
      progressGradient: ['#009EFD', '#00C896'],
      tintBg: '#F0F9FF',
      tintBorder: '#BAE6FD',
      accentColor: '#0284C7',
      pillBg: '#E0F2FE',
      pillText: '#0369A1',
      isLive: true,
    };
  }
  if (rawStatus === 'FULL') {
    return {
      label: 'Đã kín ghế',
      headerGradient: ['#4F46E5', '#6366F1'],
      progressGradient: ['#4F46E5', '#818CF8'],
      tintBg: '#EEF2FF',
      tintBorder: '#C7D2FE',
      accentColor: '#4F46E5',
      pillBg: '#E0E7FF',
      pillText: '#3730A3',
    };
  }
  if (rawStatus === 'PARTIALLY_BOOKED') {
    return {
      label: 'Đã có khách',
      headerGradient: ['#D97706', '#F59E0B'],
      progressGradient: ['#D97706', '#F59E0B'],
      tintBg: '#FFFBEB',
      tintBorder: '#FDE68A',
      accentColor: '#B45309',
      pillBg: '#FEF3C7',
      pillText: '#92400E',
    };
  }
  if (rawStatus === 'COMPLETED' || status === 'COMPLETED') {
    return {
      label: 'Hoàn thành',
      headerGradient: ['#334155', '#475569'],
      progressGradient: ['#475569', '#64748B'],
      tintBg: '#F8FAFC',
      tintBorder: '#E2E8F0',
      accentColor: '#475569',
      pillBg: '#F1F5F9',
      pillText: '#334155',
      isCompleted: true,
    };
  }
  if (rawStatus === 'CANCELLED' || status === 'CANCELLED') {
    return {
      label: 'Đã huỷ',
      headerGradient: ['#DC2626', '#EF4444'],
      progressGradient: ['#DC2626', '#F87171'],
      tintBg: '#FEF2F2',
      tintBorder: '#FECACA',
      accentColor: '#DC2626',
      pillBg: '#FEE2E2',
      pillText: '#B91C1C',
    };
  }
  return {
    label: 'Đang mở đặt chỗ',
    headerGradient: ['#059669', '#10B981'],
    progressGradient: ['#059669', '#14B8A6'],
    tintBg: '#ECFDF5',
    tintBorder: '#A7F3D0',
    accentColor: '#047857',
    pillBg: '#D1FAE5',
    pillText: '#065F46',
  };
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
  return 'Chờ chốt';
}

export default function DriverTripsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TripTab>('SCHEDULED');
  const [trips, setTrips] = useState<DriverTrip[]>([]);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Hiệu ứng chấm nhấp nháy cho chuyến đang chạy
  const livePulse = useSharedValue(1);
  useEffect(() => {
    livePulse.value = withRepeat(
      withTiming(0.35, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [livePulse]);

  const liveDotStyle = useAnimatedStyle(() => ({
    opacity: livePulse.value,
  }));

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

  const filteredTrips = trips.filter((t) =>
    activeTab === 'COMPLETED'
      ? t.status === 'COMPLETED' || t.status === 'CANCELLED'
      : t.status === activeTab,
  );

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
  const completedCount = trips.filter(
    (t) => t.status === 'COMPLETED' || t.status === 'CANCELLED',
  ).length;

  const emptyConfig =
    activeTab === 'IN_PROGRESS'
      ? {
          title: 'Không có chuyến đang chạy',
          subtitle: 'Khi bạn bắt đầu hành trình, chuyến xe sẽ xuất hiện tại đây để theo dõi.',
          showCta: false,
        }
      : activeTab === 'COMPLETED'
      ? {
          title: 'Chưa có chuyến hoàn thành',
          subtitle: 'Lịch sử các chuyến xe đã trả khách an toàn sẽ được lưu trữ gọn tại đây.',
          showCta: false,
        }
      : {
          title: 'Chưa có chuyến sắp chạy',
          subtitle: 'Đăng lịch trình mới ngay để đón hành khách cùng tuyến và tăng thu nhập.',
          showCta: true,
        };

  return (
    <View style={styles.screen}>
      {/* ── Header Gradient Cyan -> Emerald bo góc đồng bộ SmartRide ── */}
      <LinearGradient
        colors={['#009EFD', '#12C9B4', '#2AF598']}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.heroHeader, { paddingTop: insets.top + 12 }]}
      >
        <View style={styles.headerOrbLarge} pointerEvents="none" />
        <View style={styles.headerOrbSmall} pointerEvents="none" />

        {/* Hàng tiêu đề + nút Tạo chuyến */}
        <View style={styles.headerTopRow}>
          <View style={styles.headerTitleCol}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Chuyến xe của tôi
            </Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {trips.length > 0
                ? `${trips.length} chuyến · ${inProgressCount} đang chạy · ${scheduledCount} sắp tới`
                : 'Quản lý lịch trình và hành khách'}
            </Text>
          </View>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              router.push('/(driver)/publish' as any);
            }}
            style={({ pressed }) => [
              styles.addTripBtn,
              pressed && styles.addTripBtnPressed,
            ]}
          >
            <Plus size={15} color="#047857" weight="bold" />
            <Text style={styles.addTripText}>Tạo chuyến</Text>
          </Pressable>
        </View>

        {/* Thanh 3 tab mờ kính nằm ngay trong Header */}
        <View style={styles.tabContainer}>
          <Pressable
            onPress={() => handleTabChange('SCHEDULED')}
            style={[styles.tabBtn, activeTab === 'SCHEDULED' && styles.tabBtnActive]}
          >
            <Text
              style={[styles.tabText, activeTab === 'SCHEDULED' && styles.tabTextActive]}
              numberOfLines={1}
            >
              Sắp chạy ({scheduledCount})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => handleTabChange('IN_PROGRESS')}
            style={[styles.tabBtn, activeTab === 'IN_PROGRESS' && styles.tabBtnActive]}
          >
            <View style={styles.tabLabelInline}>
              {inProgressCount > 0 && (
                <Animated.View
                  style={[
                    styles.tabLiveDot,
                    activeTab === 'IN_PROGRESS'
                      ? styles.tabLiveDotActive
                      : styles.tabLiveDotIdle,
                    liveDotStyle,
                  ]}
                />
              )}
              <Text
                style={[styles.tabText, activeTab === 'IN_PROGRESS' && styles.tabTextActive]}
                numberOfLines={1}
              >
                Đang chạy ({inProgressCount})
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => handleTabChange('COMPLETED')}
            style={[styles.tabBtn, activeTab === 'COMPLETED' && styles.tabBtnActive]}
          >
            <Text
              style={[styles.tabText, activeTab === 'COMPLETED' && styles.tabTextActive]}
              numberOfLines={1}
            >
              Hoàn thành ({completedCount})
            </Text>
          </Pressable>
        </View>
      </LinearGradient>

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
          <Animated.View entering={FadeInDown.duration(300)} style={styles.emptyCard}>
            <LinearGradient
              colors={['#E0F2FE', '#ECFDF5']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.emptyIconCircle}
            >
              <Car size={32} color="#0284C7" weight="duotone" />
            </LinearGradient>
            <Text style={styles.emptyTitle}>{emptyConfig.title}</Text>
            <Text style={styles.emptySubtitle}>{emptyConfig.subtitle}</Text>
            {emptyConfig.showCta && (
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push('/(driver)/publish' as any);
                }}
                style={({ pressed }) => [
                  styles.emptyCtaWrap,
                  pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] },
                ]}
              >
                <LinearGradient
                  colors={['#009EFD', '#00C896']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.emptyCtaGradient}
                >
                  <Plus size={15} color="#FFFFFF" weight="bold" />
                  <Text style={styles.emptyCtaText}>Đăng chuyến mới</Text>
                </LinearGradient>
              </Pressable>
            )}
          </Animated.View>
        ) : (
          filteredTrips.map((trip, idx) => {
            const theme = getTripCardTheme(trip.rawStatus, trip.status);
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
              : 'Chờ chốt 24h';
            const earningsText =
              trip.estimatedEarnings > 0
                ? `${trip.estimatedEarnings.toLocaleString('vi-VN')}đ`
                : `${trip.pricePerSeat.toLocaleString('vi-VN')}đ/ghế`;

            return (
              <Animated.View
                key={trip.id}
                entering={FadeInDown.duration(320).delay(Math.min(idx * 55, 220))}
              >
                <Pressable
                  onPress={() => handleOpenTripDetail(trip.id)}
                  style={({ pressed }) => [
                    styles.tripCard,
                    pressed && styles.tripCardPressed,
                  ]}
                >
                  {/* ── Dải màu Gradient trên đầu thẻ phân biệt theo trạng thái ── */}
                  <LinearGradient
                    colors={theme.headerGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.cardHeaderBand}
                  >
                    <View style={styles.cardBandOrb} pointerEvents="none" />

                    <View style={styles.bandLeftGroup}>
                      <View style={styles.bandStatusPill}>
                        {theme.isLive ? (
                          <Animated.View style={[styles.liveDotWhite, liveDotStyle]} />
                        ) : theme.isCompleted ? (
                          <CheckCircle size={12} color="#FFFFFF" weight="fill" />
                        ) : (
                          <Sparkle size={11} color="#FFFFFF" weight="fill" />
                        )}
                        <Text style={styles.bandStatusText}>{theme.label}</Text>
                      </View>

                      {trip.isFrozen && trip.status === 'SCHEDULED' && (
                        <View style={styles.bandFrozenPill}>
                          <LockKey size={11} color="#FFFFFF" weight="fill" />
                          <Text style={styles.bandFrozenText}>Đã chốt</Text>
                        </View>
                      )}

                      <Text style={styles.tripCodeText}>#{trip.id}</Text>
                    </View>

                    <View style={styles.bandRightDetail}>
                      <Text style={styles.bandDetailText}>Chi tiết</Text>
                      <CaretRight size={14} color="#FFFFFF" weight="bold" />
                    </View>
                  </LinearGradient>

                  {/* ── Nội dung thẻ gọn gàng, khoa học ── */}
                  <View style={styles.cardBody}>
                    {/* Khối thời gian nhuộm màu theo trạng thái */}
                    <View
                      style={[
                        styles.timeStrip,
                        {
                          backgroundColor: theme.tintBg,
                          borderColor: theme.tintBorder,
                        },
                      ]}
                    >
                      <View style={[styles.timeCol, { flex: 1.15 }]}>
                        <View style={styles.timeColLabelRow}>
                          <FlagBanner size={12} color={theme.accentColor} weight="fill" />
                          <Text style={[styles.timeColLabel, { color: theme.accentColor }]}>
                            Ngày giờ đến
                          </Text>
                        </View>
                        <Text style={styles.timeColValuePrimary} numberOfLines={1}>
                          {arrivalLabel}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.timeStripDivider,
                          { backgroundColor: theme.tintBorder },
                        ]}
                      />

                      <View style={[styles.timeCol, { flex: 0.85 }]}>
                        <View style={styles.timeColLabelRow}>
                          <Clock size={12} color={Colors.neutral[500]} weight="bold" />
                          <Text style={styles.timeColLabel}>Bắt đầu</Text>
                        </View>
                        {hasConfirmedStart ? (
                          <Text style={styles.timeColValue} numberOfLines={1}>
                            {startTimeLabel}
                          </Text>
                        ) : (
                          <View style={styles.pendingStartPill}>
                            <Text style={styles.pendingStartText} numberOfLines={1}>
                              {startTimeLabel}
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>

                    {/* Lộ trình Xuất phát -> Điểm đến */}
                    <View style={styles.routeBox}>
                      <View style={styles.routeTimelineCol}>
                        <View style={[styles.dotOuter, { backgroundColor: '#D1FAE5' }]}>
                          <View style={[styles.dotInner, { backgroundColor: '#059669' }]} />
                        </View>
                        <View style={styles.routeLine} />
                        <View style={[styles.dotOuter, { backgroundColor: '#FEE2E2' }]}>
                          <View style={[styles.dotInner, { backgroundColor: '#EF4444' }]} />
                        </View>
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

                    {/* Thanh tiến độ lấp đầy + Chân thẻ đa sắc */}
                    <View style={styles.occupancySection}>
                      <View style={styles.occupancyTopRow}>
                        <View style={styles.occupancyLeft}>
                          <Text style={[styles.fillPercentText, { color: theme.accentColor }]}>
                            Lấp đầy {fillRatio}%
                          </Text>
                          <Text style={styles.bookedRatioCaption}>
                            ({trip.bookedSeats}/{trip.totalSeats} ghế)
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.seatsRemainPill,
                            trip.availableSeats === 0
                              ? styles.seatsFullPill
                              : { backgroundColor: theme.pillBg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.seatsRemainText,
                              trip.availableSeats === 0
                                ? styles.seatsFullText
                                : { color: theme.pillText },
                            ]}
                          >
                            {trip.availableSeats === 0
                              ? 'Đã kín chỗ'
                              : `Trống ${trip.availableSeats} ghế`}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.progressBarBg}>
                        {fillRatio > 0 && (
                          <LinearGradient
                            colors={theme.progressGradient}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={[styles.progressBarFill, { width: `${fillRatio}%` }]}
                          />
                        )}
                      </View>

                      <View style={styles.occupancyFooterRow}>
                        <View style={styles.passengerStatPill}>
                          <Users size={13} color={theme.accentColor} weight="fill" />
                          <Text style={styles.passengerStatText}>
                            {passengerCount > 0
                              ? `${passengerCount} hành khách đã đặt`
                              : 'Chưa có khách đặt'}
                          </Text>
                        </View>

                        <View style={styles.earningsBadge}>
                          {theme.isLive ? (
                            <NavigationArrow size={12} color="#047857" weight="fill" />
                          ) : (
                            <CurrencyCircleDollar size={13} color="#047857" weight="fill" />
                          )}
                          <Text style={styles.earningsBadgeText}>{earningsText}</Text>
                        </View>
                      </View>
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
    backgroundColor: SCREEN_BG,
  },

  // ── Header Gradient đồng bộ ──
  heroHeader: {
    paddingHorizontal: Spacing.base,
    paddingBottom: 18,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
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
    top: -64,
    right: -46,
  },
  headerOrbSmall: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    bottom: -36,
    left: -24,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  headerTitleCol: {
    flex: 1,
    gap: 2,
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
  },
  addTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radius.full,
    flexShrink: 0,
    shadowColor: '#064E3B',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 3,
  },
  addTripBtnPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.96 }],
  },
  addTripText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#047857',
  },

  // ── Tabs mờ kính trong Header ──
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
  },
  tabBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  tabLabelInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tabLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  tabLiveDotActive: {
    backgroundColor: '#00B37D',
  },
  tabLiveDotIdle: {
    backgroundColor: '#FFFFFF',
  },
  tabText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.94)',
  },
  tabTextActive: {
    fontFamily: FontFamily.bold,
    color: '#065F46',
  },

  // ── Danh sách thẻ chuyến ──
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingTop: 14,
    paddingBottom: 40,
  },
  tripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5EEF0',
    marginBottom: 14,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  tripCardPressed: {
    transform: [{ scale: 0.985 }],
    opacity: 0.96,
  },

  // Dải màu trạng thái đầu thẻ
  cardHeaderBand: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    overflow: 'hidden',
  },
  cardBandOrb: {
    position: 'absolute',
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    right: -18,
    top: -32,
  },
  bandLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  bandStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  liveDotWhite: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#FFFFFF',
  },
  bandStatusText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#FFFFFF',
  },
  bandFrozenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(15, 23, 42, 0.22)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  bandFrozenText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10.5,
    color: '#FFFFFF',
  },
  tripCodeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  bandRightDetail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  bandDetailText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#FFFFFF',
  },

  // Thân thẻ
  cardBody: {
    padding: 14,
    gap: 12,
  },
  timeStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  timeCol: {
    gap: 3,
  },
  timeColLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeColLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  timeColValuePrimary: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  timeColValue: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#1E293B',
  },
  pendingStartPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pendingStartText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#B45309',
  },
  timeStripDivider: {
    width: 1,
    height: 30,
    marginHorizontal: 12,
  },

  // Lộ trình
  routeBox: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    paddingHorizontal: 2,
  },
  routeTimelineCol: {
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
    width: 16,
  },
  dotOuter: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotInner: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  routeLine: {
    width: 2,
    flex: 1,
    minHeight: 12,
    backgroundColor: '#CBD5E1',
    marginVertical: 2,
    borderRadius: 1,
  },
  routeAddrCol: {
    flex: 1,
    gap: 10,
    justifyContent: 'space-between',
  },
  pointText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: '#0F172A',
  },

  // Lấp đầy & Chân thẻ
  occupancySection: {
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 7,
  },
  occupancyTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  occupancyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  fillPercentText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
  },
  bookedRatioCaption: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[500],
  },
  seatsRemainPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  seatsRemainText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
  },
  seatsFullPill: {
    backgroundColor: '#E0E7FF',
  },
  seatsFullText: {
    color: '#3730A3',
  },
  progressBarBg: {
    height: 7,
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  occupancyFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
    gap: 8,
  },
  passengerStatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  passengerStatText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#334155',
  },
  earningsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  earningsBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#047857',
  },

  // Trạng thái trống
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E5EEF0',
    alignItems: 'center',
    paddingVertical: 44,
    paddingHorizontal: 24,
    marginTop: 12,
    gap: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: '#0F172A',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyCtaWrap: {
    marginTop: 8,
    borderRadius: Radius.full,
    overflow: 'hidden',
  },
  emptyCtaGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  emptyCtaText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },
  bottomPadding: {
    height: 92,
  },
});
