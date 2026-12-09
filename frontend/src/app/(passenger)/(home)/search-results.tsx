/**
 * SmartRide — Screen 3.13: Màn kết quả — Danh sách & 3.15 Empty state
 *
 * Tham khảo bố cục từ layout chuẩn (media_1792258424712.png):
 * - Header gradient Cyan/Emerald cao cấp với thông tin tuyến & ngày
 * - Horizontal date slider ribbon: 7 ngày lân cận + icon mở lịch
 * - Thanh bộ lọc & sắp xếp (Bộ lọc, Phù hợp nhất, Đến sớm nhất, Giá rẻ nhất)
 * - Modal bộ lọc tuỳ chọn (khung giờ, giá tối đa, hành lý, chỉ đón tận nơi)
 * - Danh sách thẻ chuyến đi phong phú:
 *   + Tài xế (avatar, tên, sao đánh giá, số chuyến, badge xác minh)
 *   + Xe & số ghế trống
 *   + Badges: BEST_MATCH, EARLIEST, CHEAPEST, DOOR_TO_DOOR
 *   + Giờ đón dự kiến (ETA range), Thời gian trên xe, Giờ đến dự kiến
 *   + Giá vé nổi bật
 * - Task 3.15 Empty state: Khi 0 chuyến, gợi ý các ngày lân cận và hướng dẫn điều chỉnh tìm kiếm
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Pressable,
  ActivityIndicator,
  Modal,
  ScrollView,
  Image,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeft,
  Calendar,
  Faders,
  CheckCircle,
  Star,
  Users,
  Suitcase,
  ShieldCheck,
  MapPin,
  Clock,
  Sparkle,
  TrendDown,
  Lightning,
  X,
  Check,
  Compass,
  WarningCircle,
  NavigationArrow,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { format, addDays, parseISO, isSameDay, startOfDay, differenceInCalendarDays } from 'date-fns';
import { vi } from 'date-fns/locale';

import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { CalendarDatePickerModal } from '@/components/common/CalendarDatePickerModal';
import { getLuggagePolicyMeta } from '@/utils/luggagePolicy';
import { sanitizePersonName } from '@/utils/enRouteHelper';
import {
  tripService,
  TripSearchItem,
  TripBadge,
  SearchTripParams,
} from '@/services/tripService';
import { useAuthStore } from '@/stores/useAuthStore';

function formatWalkDist(meters?: number): string {
  if (!meters || meters <= 0) return '';
  return meters >= 1000
    ? `~${(meters / 1000).toFixed(1)} km`
    : `~${Math.round(meters)}m`;
}

type SortOption = 'BEST_MATCH' | 'EARLIEST' | 'CHEAPEST';

export default function SearchResultsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuthStore();
  const params = useLocalSearchParams<{
    pickupLat: string;
    pickupLng: string;
    pickupAddress: string;
    dropoffLat: string;
    dropoffLng: string;
    dropoffAddress: string;
    date: string;
    seats: string;
  }>();

  // Search parameters
  const pickupAddress = params.pickupAddress || 'TP. Hồ Chí Minh';
  const dropoffAddress = params.dropoffAddress || 'TP. Đà Lạt';
  const seatsCount = parseInt(params.seats || '1', 10);
  const initialDateStr = params.date || format(new Date(), 'yyyy-MM-dd');

  // State
  const [selectedDate, setSelectedDate] = useState<string>(initialDateStr);
  const [trips, setTrips] = useState<TripSearchItem[]>([]);
  const [alternativeDates, setAlternativeDates] = useState<
    Array<{ date: string; tripCount: number }>
  >([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isError, setIsError] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const searchSeqRef = useRef<number>(0);
  const ribbonScrollRef = useRef<ScrollView>(null);

  // Safe Date Formatting helper
  const safeFormatDate = (dateStr?: string, fmt = "EEEE, dd 'thg' MM") => {
    if (!dateStr) return '--';
    try {
      const d = parseISO(dateStr);
      return isNaN(d.getTime()) ? '--' : format(d, fmt, { locale: vi });
    } catch {
      return '--';
    }
  };

  // Sorting & Filtering State
  const [sortBy, setSortBy] = useState<SortOption>('BEST_MATCH');
  const [isFilterModalVisible, setIsFilterModalVisible] = useState<boolean>(false);
  const [isCalendarPickerVisible, setIsCalendarPickerVisible] = useState<boolean>(false);
  const [filterDoorToDoorOnly, setFilterDoorToDoorOnly] = useState<boolean>(false);
  const [filterTimeWindow, setFilterTimeWindow] = useState<'ALL' | 'EARLY' | 'DAY' | 'EVENING'>('ALL');
  const [filterMaxPrice, setFilterMaxPrice] = useState<number | null>(null);
  const [filterLuggage, setFilterLuggage] = useState<string>('ALL');

  // Ngày tối thiểu có thể tìm chuyến là Ngày mai (chuyến đi chốt lịch trước 24h)
  const minBookableDate = useMemo(() => startOfDay(addDays(new Date(), 1)), []);

  // Thanh lịch kéo ngang liên tục từ Ngày mai trở đi (vuốt trái/phải tự do về 01/12, 02/12, 03/12... và các ngày sau)
  const dateRibbon = useMemo(() => {
    try {
      const parsedSelected = parseISO(selectedDate);
      const validSelected = isNaN(parsedSelected.getTime())
        ? minBookableDate
        : startOfDay(parsedSelected);
      const startDate =
        validSelected.getTime() < minBookableDate.getTime()
          ? validSelected
          : minBookableDate;
      const daysAheadFromStart = Math.max(
        30,
        differenceInCalendarDays(validSelected, startDate) + 10,
      );

      const list = [];
      for (let i = 0; i <= daysAheadFromStart; i++) {
        const d = addDays(startDate, i);
        list.push({
          dateStr: format(d, 'yyyy-MM-dd'),
          dayName: format(d, 'EE', { locale: vi }),
          dayMonth: format(d, 'dd/MM'),
          dateObj: d,
        });
      }
      return list;
    } catch {
      return [];
    }
  }, [minBookableDate, selectedDate]);

  // Tự động cuộn thanh lịch về đúng ngày đang chọn để người dùng luôn thấy ngày active và vuốt trái/phải thoải mái
  useEffect(() => {
    const activeIdx = dateRibbon.findIndex((item) => item.dateStr === selectedDate);
    if (activeIdx < 0) return;
    const itemWidth = 86; // minWidth 78 + gap 8
    const targetX = Math.max(0, activeIdx * itemWidth - 86);
    const timer = setTimeout(() => {
      ribbonScrollRef.current?.scrollTo({ x: targetX, animated: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [selectedDate, dateRibbon.length]);

  // Gợi ý 3 ngày lân cận quanh ngày đang chọn cho Empty State
  const nearbyFallbackDates = useMemo(() => {
    const activeIdx = dateRibbon.findIndex((d) => d.dateStr === selectedDate);
    if (activeIdx < 0) return dateRibbon.slice(0, 3);
    const candidateIndices = [activeIdx - 1, activeIdx + 1, activeIdx + 2, activeIdx + 3];
    return candidateIndices
      .filter((i) => i >= 0 && i < dateRibbon.length && dateRibbon[i].dateStr !== selectedDate)
      .slice(0, 3)
      .map((i) => dateRibbon[i]);
  }, [dateRibbon, selectedDate]);

  // Load Trips (bỏ qua kết quả từ request cũ khi người dùng bấm đổi ngày liên tục)
  const fetchTripsForDate = async (targetDate: string) => {
    const reqId = ++searchSeqRef.current;
    setIsLoading(true);
    setIsError(false);
    setErrorMessage('');
    try {
      const searchDto: SearchTripParams = {
        pickup: {
          lat: parseFloat(params.pickupLat || '10.7769'),
          lng: parseFloat(params.pickupLng || '106.7009'),
          address: pickupAddress,
        },
        dropoff: {
          lat: parseFloat(params.dropoffLat || '11.9404'),
          lng: parseFloat(params.dropoffLng || '108.4583'),
          address: dropoffAddress,
        },
        date: targetDate,
        seats: seatsCount,
        doorToDoorOnly: filterDoorToDoorOnly ? true : undefined,
        passengerId: user?.id ? Number(user.id) : undefined,
      };

      const result = await tripService.searchTrips(searchDto);
      if (reqId !== searchSeqRef.current) return;

      const tripsList = Array.isArray(result?.data)
        ? result.data
        : Array.isArray((result as any)?.data?.data)
        ? (result as any).data.data
        : [];
      setTrips(tripsList);
      if (result?.suggestions?.alternativeDates) {
        setAlternativeDates(result.suggestions.alternativeDates);
      }
    } catch (e: any) {
      if (reqId !== searchSeqRef.current) return;
      console.warn('[SearchResults] Error fetching trips:', e?.message || e);
      setIsError(true);
      const rawMsg = e?.response?.data?.message || e?.message || '';
      setErrorMessage(
        !e?.response || rawMsg === 'Network Error'
          ? 'Kết nối tới máy chủ tạm thời bị gián đoạn. Vui lòng kiểm tra mạng và bấm Thử lại.'
          : Array.isArray(rawMsg)
          ? rawMsg.join(', ')
          : rawMsg || 'Không thể kết nối với máy chủ. Vui lòng kiểm tra mạng và thử lại.',
      );
      setTrips([]);
    } finally {
      if (reqId === searchSeqRef.current) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchTripsForDate(selectedDate);
  }, [selectedDate, filterDoorToDoorOnly]);

  // Filter & Sort computation
  const filteredAndSortedTrips = useMemo(() => {
    let list = Array.isArray(trips) ? [...trips] : [];

    // Filter door-to-door (đồng bộ Backend: chỉ giữ chuyến Đón & Trả tận nơi cả 2 đầu)
    if (filterDoorToDoorOnly) {
      list = list.filter(
        (t) => t.pickup.mode === 'DOOR_TO_DOOR' && t.dropoff.mode === 'DOOR_TO_DOOR',
      );
    }

    // Filter time window theo Target Arrival Time T_0 (Giờ đến đích cam kết)
    if (filterTimeWindow === 'EARLY') {
      list = list.filter((t) => {
        const hour = new Date(t.targetArrivalTime || t.dropoff.eta).getHours();
        return hour >= 4 && hour < 8;
      });
    } else if (filterTimeWindow === 'DAY') {
      list = list.filter((t) => {
        const hour = new Date(t.targetArrivalTime || t.dropoff.eta).getHours();
        return hour >= 8 && hour < 14;
      });
    } else if (filterTimeWindow === 'EVENING') {
      list = list.filter((t) => {
        const hour = new Date(t.targetArrivalTime || t.dropoff.eta).getHours();
        return hour >= 14 && hour < 22;
      });
    }

    // Filter max price
    if (filterMaxPrice !== null) {
      list = list.filter((t) => t.pricePerSeat <= filterMaxPrice);
    }

    // Sorting
    if (sortBy === 'BEST_MATCH') {
      list.sort((a, b) => b.matchScore - a.matchScore);
    } else if (sortBy === 'EARLIEST') {
      list.sort((a, b) => {
        const timeA = new Date(a.targetArrivalTime || a.dropoff.eta).getTime();
        const timeB = new Date(b.targetArrivalTime || b.dropoff.eta).getTime();
        return timeA - timeB;
      });
    } else if (sortBy === 'CHEAPEST') {
      list.sort((a, b) => a.pricePerSeat - b.pricePerSeat);
    }

    return list;
  }, [trips, sortBy, filterDoorToDoorOnly, filterTimeWindow, filterMaxPrice]);

  // Format Helper
  const formatTime = (isoString: string) => {
    try {
      return format(parseISO(isoString), 'HH:mm');
    } catch {
      return '--:--';
    }
  };

  const formatVND = (amount: number) => {
    return amount.toLocaleString('vi-VN') + 'đ';
  };

  /**
   * Ước tính giờ đón dự kiến với giả định chuyến xe lấp đầy (full chỗ):
   * Mỗi ghế còn trống cộng thêm ~6 phút đón/trả dọc khu vực (tối đa 30 phút),
   * làm tròn xuống bội 5 phút để hành khách dễ hình dung khung giờ sớm nhất cần sẵn sàng.
   */
  const computeEstimatedFullLoadPickup = (item: TripSearchItem) => {
    try {
      const baseDate = parseISO(item.pickup.eta);
      if (isNaN(baseDate.getTime())) {
        return { fullLoadTime: '--:--', rangeLabel: '--:--' };
      }
      const currentTime = format(baseDate, 'HH:mm');
      const remainingSeats = Math.max(0, Number(item.vehicle?.availableSeats ?? 0));
      if (remainingSeats === 0) {
        return { fullLoadTime: currentTime, rangeLabel: currentTime };
      }
      const extraMin = Math.min(remainingSeats * 6, 30);
      const fullLoadMs = baseDate.getTime() - extraMin * 60 * 1000;
      const fiveMinMs = 5 * 60 * 1000;
      const roundedDate = new Date(Math.floor(fullLoadMs / fiveMinMs) * fiveMinMs);
      const fullLoadTime = format(roundedDate, 'HH:mm');
      return {
        fullLoadTime,
        rangeLabel: fullLoadTime !== currentTime ? `~${fullLoadTime} – ${currentTime}` : `~${currentTime}`,
      };
    } catch {
      return { fullLoadTime: '--:--', rangeLabel: '--:--' };
    }
  };

  const formatDurationShort = (totalMin: number) => {
    const mins = Math.max(1, Math.round(totalMin || 0));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m}p`;
    return m > 0 ? `${h}h ${m}p` : `${h}h`;
  };

  // Badge Renderer
  const renderBadge = (badge: TripBadge) => {
    switch (badge) {
      case 'BEST_MATCH':
        return (
          <View key={badge} style={[styles.badge, styles.badgeBestMatch]}>
            <Sparkle size={12} color="#008055" weight="fill" />
            <Text style={[styles.badgeText, styles.badgeTextBestMatch]}>Phù hợp nhất</Text>
          </View>
        );
      case 'EARLIEST':
        return (
          <View key={badge} style={[styles.badge, styles.badgeEarliest]}>
            <Clock size={12} color="#1565C0" weight="bold" />
            <Text style={[styles.badgeText, styles.badgeTextEarliest]}>Đến sớm nhất</Text>
          </View>
        );
      case 'CHEAPEST':
        return (
          <View key={badge} style={[styles.badge, styles.badgeCheapest]}>
            <TrendDown size={12} color="#E65100" weight="bold" />
            <Text style={[styles.badgeText, styles.badgeTextCheapest]}>Giá tốt nhất</Text>
          </View>
        );
      case 'DOOR_TO_DOOR':
        return (
          <View key={badge} style={[styles.badge, styles.badgeDoorToDoor]}>
            <MapPin size={12} color="#00897B" weight="fill" />
            <Text style={[styles.badgeText, styles.badgeTextDoorToDoor]}>Đón tận nơi</Text>
          </View>
        );
      case 'EN_ROUTE_PICKUP':
        return (
          <View key={badge} style={[styles.badge, styles.badgeEnRoute]}>
            <NavigationArrow size={12} color="#5E35B1" weight="fill" />
            <Text style={[styles.badgeText, styles.badgeTextEnRoute]}>Đón/trả dọc tuyến</Text>
          </View>
        );
      default:
        return null;
    }
  };

  // Handle Card Click -> Trip Detail
  const handleTripPress = (trip: TripSearchItem) => {
    Haptics.selectionAsync();
    router.push({
      pathname: '/(passenger)/(home)/trip-detail' as any,
      params: {
        tripId: trip.tripId.toString(),
        tripData: JSON.stringify(trip),
        seats: seatsCount.toString(),
      },
    });
  };

  return (
    <View style={styles.screen}>
      {/* ─── Top Cyan/Blue Gradient Header (media_1792258125856.png) ─── */}
      <LinearGradient
        colors={['#009EFD', '#2AF598']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.headerGradient, { paddingTop: insets.top + Spacing.xs }]}
      >
        {/* Navigation Bar */}
        <View style={styles.navRow}>
          <TouchableOpacity
            style={styles.navBackBtn}
            onPress={() => router.back()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <ArrowLeft size={22} color="#FFFFFF" weight="bold" />
          </TouchableOpacity>

          <View style={styles.routeHeaderInfo}>
            <Text style={styles.routeHeaderTitle} numberOfLines={1}>
              {(pickupAddress || '').split(',')[0]} → {(dropoffAddress || '').split(',')[0]}
            </Text>
            <Text style={styles.routeHeaderSub}>
              {safeFormatDate(selectedDate, "EEEE, dd 'thg' MM")} • {seatsCount} khách
            </Text>
          </View>

          <TouchableOpacity
            style={styles.headerActionBtn}
            onPress={() => setIsFilterModalVisible(true)}
          >
            <Faders size={20} color="#FFFFFF" weight="bold" />
          </TouchableOpacity>
        </View>

        {/* ─── Horizontal Date Ribbon Slider ─── */}
        <View style={styles.ribbonContainer}>
          <ScrollView
            ref={ribbonScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.ribbonScroll}
          >
            {dateRibbon.map((item) => {
              const isActive = item.dateStr === selectedDate;
              return (
                <TouchableOpacity
                  key={item.dateStr}
                  style={[styles.ribbonCard, isActive && styles.ribbonCardActive]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setSelectedDate(item.dateStr);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.ribbonDayName, isActive && styles.ribbonDayNameActive]}>
                    {item.dayName}
                  </Text>
                  <Text style={[styles.ribbonDayMonth, isActive && styles.ribbonDayMonthActive]}>
                    {item.dayMonth}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Calendar Picker Icon Button */}
          <TouchableOpacity
            style={styles.calendarPickerBtn}
            onPress={() => {
              Haptics.selectionAsync();
              setIsCalendarPickerVisible(true);
            }}
          >
            <Calendar size={20} color="#FFFFFF" weight="fill" />
          </TouchableOpacity>
        </View>
      </LinearGradient>

      {/* ─── Filter & Sort Toolbar ─── */}
      <View style={styles.toolbar}>
        {/* Filter Trigger Button */}
        <TouchableOpacity
          style={[styles.filterTrigger, (filterDoorToDoorOnly || filterTimeWindow !== 'ALL') && styles.filterTriggerActive]}
          onPress={() => setIsFilterModalVisible(true)}
        >
          <Faders size={16} color={BRAND_COLOR} weight="bold" />
          <Text style={styles.filterTriggerText}>Bộ lọc</Text>
        </TouchableOpacity>

        {/* Sort Pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortPillsScroll}>
          <TouchableOpacity
            style={[styles.sortPill, sortBy === 'BEST_MATCH' && styles.sortPillActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setSortBy('BEST_MATCH');
            }}
          >
            <Text style={[styles.sortPillText, sortBy === 'BEST_MATCH' && styles.sortPillTextActive]}>
              Phù hợp nhất
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.sortPill, sortBy === 'EARLIEST' && styles.sortPillActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setSortBy('EARLIEST');
            }}
          >
            <Text style={[styles.sortPillText, sortBy === 'EARLIEST' && styles.sortPillTextActive]}>
              Đến sớm nhất
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.sortPill, sortBy === 'CHEAPEST' && styles.sortPillActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setSortBy('CHEAPEST');
            }}
          >
            <Text style={[styles.sortPillText, sortBy === 'CHEAPEST' && styles.sortPillTextActive]}>
              Giá rẻ nhất
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.sortPill, filterDoorToDoorOnly && styles.sortPillActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setFilterDoorToDoorOnly(!filterDoorToDoorOnly);
            }}
          >
            <Text style={[styles.sortPillText, filterDoorToDoorOnly && styles.sortPillTextActive]}>
              {filterDoorToDoorOnly ? '✓ Đón tận nơi' : 'Đón tận nơi'}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* ─── Body Content: Loading / Error / Empty State / List ─── */}
      {isLoading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={BRAND_COLOR} />
          <Text style={styles.loadingLabel}>Đang tìm các chuyến đi ghép tối ưu...</Text>
        </View>
      ) : isError ? (
        <View style={styles.errorContainer}>
          <WarningCircle size={56} color="#E53935" weight="duotone" />
          <Text style={styles.errorTitle}>Không thể tải chuyến đi</Text>
          <Text style={styles.errorSubtitle}>
            {errorMessage || 'Đã có lỗi xảy ra trong quá trình tìm chuyến. Vui lòng thử lại.'}
          </Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => fetchTripsForDate(selectedDate)}
            activeOpacity={0.8}
          >
            <Text style={styles.retryBtnText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : filteredAndSortedTrips.length === 0 ? (
        /* ─── Empty State ─── */
        <ScrollView contentContainerStyle={styles.emptyContainer} showsVerticalScrollIndicator={false}>
          <View style={styles.emptyIllustrationBox}>
            <Compass size={64} color={BRAND_COLOR} weight="duotone" />
          </View>
          <Text style={styles.emptyTitle}>Chưa có chuyến phù hợp</Text>
          <Text style={styles.emptySubtitle}>
            Không tìm thấy chuyến đi nào vào ngày {safeFormatDate(selectedDate, 'dd/MM/yyyy')} khớp với điều kiện lọc.
          </Text>

          {/* Alternative Date Suggestions from Backend if available */}
          {alternativeDates && alternativeDates.length > 0 ? (
            <View style={styles.altDatesSection}>
              <Text style={styles.altDatesHeader}>Các ngày lân cận có chuyến đi:</Text>
              <View style={styles.altDatesRow}>
                {alternativeDates.map((alt) => (
                  <TouchableOpacity
                    key={alt.date}
                    style={styles.altDateChip}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setSelectedDate(alt.date);
                    }}
                  >
                    <Text style={styles.altDateChipDay}>{safeFormatDate(alt.date, 'EE, dd/MM')}</Text>
                    <Text style={styles.altDateChipSub}>
                      {alt.tripCount > 0 ? `${alt.tripCount} chuyến` : 'Có chuyến'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : nearbyFallbackDates.length > 0 ? (
            <View style={styles.altDatesSection}>
              <Text style={styles.altDatesHeader}>Gợi ý các ngày lân cận:</Text>
              <View style={styles.altDatesRow}>
                {nearbyFallbackDates.map((d) => (
                  <TouchableOpacity
                    key={d.dateStr}
                    style={styles.altDateChip}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setSelectedDate(d.dateStr);
                    }}
                  >
                    <Text style={styles.altDateChipDay}>{d.dayName}, {d.dayMonth}</Text>
                    <Text style={styles.altDateChipSub}>Xem lịch</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}

          {/* User Guidance Box instead of "Request a Ride" button */}
          <View style={styles.guidanceBox}>
            <Text style={styles.guidanceTitle}>Gợi ý cho bạn:</Text>
            <Text style={styles.guidanceText}>
              • Thử chọn các ngày lân cận ở danh sách phía trên.{'\n'}
              • Thay đổi điểm đón/trả ở gần tuyến đường chính hoặc trục cao tốc.{'\n'}
              • Tắt bộ lọc "Đón tận nơi" để tìm thêm các chuyến đón dọc đường an toàn.
            </Text>
            <TouchableOpacity
              style={styles.adjustSearchBtn}
              onPress={() => {
                Haptics.selectionAsync();
                router.back();
              }}
              activeOpacity={0.8}
            >
              <Text style={styles.adjustSearchBtnText}>Điều chỉnh tìm kiếm</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : (
        /* ─── Trips List ─── */
        <FlatList
          data={filteredAndSortedTrips}
          keyExtractor={(item) => item.tripId.toString()}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => {
            const committedArrival = formatTime(item.targetArrivalTime || item.dropoff.eta);
            const estPickup = computeEstimatedFullLoadPickup(item);
            const highlightBadge = (item.badges || []).find(
              (b) => b === 'BEST_MATCH' || b === 'CHEAPEST' || b === 'EARLIEST',
            );
            const isDoorToDoor =
              item.pickup.mode === 'DOOR_TO_DOOR' &&
              item.dropoff.mode === 'DOOR_TO_DOOR';
            const hasEnRoutePickup = item.pickup.mode === 'EN_ROUTE';
            const hasEnRouteDropoff = item.dropoff.mode === 'EN_ROUTE';
            const enRouteBadgeLabel =
              hasEnRoutePickup && hasEnRouteDropoff
                ? 'Đón & trả dọc tuyến'
                : hasEnRoutePickup
                ? 'Đón dọc tuyến'
                : 'Trả dọc tuyến';

            return (
              <TouchableOpacity
                style={styles.tripCard}
                onPress={() => handleTripPress(item)}
                activeOpacity={0.9}
              >
                {/* ── Row 1: Tài xế, Xe & Đánh giá ── */}
                <View style={styles.cardHeader}>
                  <Image
                    source={{
                      uri:
                        item.driver.avatarUrl ||
                        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
                    }}
                    style={styles.driverAvatar}
                  />
                  <View style={styles.driverInfo}>
                    <View style={styles.driverNameRow}>
                      <Text style={styles.driverName} numberOfLines={1}>
                        {sanitizePersonName(item.driver.name, 'Tài xế SmartRide')}
                      </Text>
                      {item.driver.verified && (
                        <ShieldCheck size={15} color={BRAND_COLOR} weight="fill" />
                      )}
                    </View>
                    <Text style={styles.vehicleInfo} numberOfLines={1}>
                      {item.vehicle.model} · {item.vehicle.licensePlate}
                    </Text>
                  </View>

                  <View style={styles.driverRatingBox}>
                    <Star size={13} color="#FFB300" weight="fill" />
                    <Text style={styles.ratingText}>{(item.driver?.rating ?? 5.0).toFixed(1)}</Text>
                    <Text style={styles.tripsCount}>({item.driver?.totalTrips ?? 0})</Text>
                  </View>
                </View>

                {/* ── Row 2: Tối đa 2 nhãn ngắn gọn trên 1 hàng ── */}
                <View style={styles.badgesRow}>
                  {highlightBadge ? renderBadge(highlightBadge) : null}
                  {isDoorToDoor ? (
                    <View style={[styles.badge, styles.badgeDoorToDoor]}>
                      <MapPin size={11} color="#00695C" weight="fill" />
                      <Text style={[styles.badgeText, styles.badgeTextDoorToDoor]}>Đón trả tận nơi</Text>
                    </View>
                  ) : (
                    <View style={[styles.badge, styles.badgeEnRoute]}>
                      <NavigationArrow size={11} color="#5E35B1" weight="fill" />
                      <Text style={[styles.badgeText, styles.badgeTextEnRoute]}>{enRouteBadgeLabel}</Text>
                    </View>
                  )}
                </View>

                {/* ── Điểm hẹn Trạm Xăng / Dọc tuyến (hỗ trợ cả đón, trả hoặc cả 2 đầu) ── */}
                {(hasEnRoutePickup || hasEnRouteDropoff) && (
                  <View style={styles.enRouteStationBox}>
                    {hasEnRoutePickup && (
                      <View style={styles.enRouteStationRow}>
                        <MapPin size={13} color="#5E35B1" weight="fill" />
                        <Text style={styles.enRouteStationText} numberOfLines={1}>
                          <Text style={styles.enRouteStationLabel}>
                            {item.pickup.meetingPoint?.type === 'GAS_STATION'
                              ? '⛽ Đón tại: '
                              : '📍 Đón trên tuyến: '}
                          </Text>
                          {item.pickup.meetingPoint?.name || 'Điểm hẹn dọc tuyến'}
                          {formatWalkDist(
                            item.pickup.meetingPoint?.walkDistanceMeters ??
                              item.pickup.walkDistanceMeters,
                          )
                            ? ` (tự di chuyển ${formatWalkDist(
                                item.pickup.meetingPoint?.walkDistanceMeters ??
                                  item.pickup.walkDistanceMeters,
                              )})`
                            : ''}
                        </Text>
                      </View>
                    )}
                    {hasEnRouteDropoff && (
                      <View style={styles.enRouteStationRow}>
                        <MapPin size={13} color="#7C3AED" weight="fill" />
                        <Text style={styles.enRouteStationText} numberOfLines={1}>
                          <Text style={styles.enRouteStationLabel}>
                            {item.dropoff.meetingPoint?.type === 'GAS_STATION'
                              ? '⛽ Trả tại: '
                              : '📍 Trả trên tuyến: '}
                          </Text>
                          {item.dropoff.meetingPoint?.name || 'Điểm trả dọc tuyến'}
                          {formatWalkDist(
                            item.dropoff.meetingPoint?.walkDistanceMeters ??
                              item.dropoff.walkDistanceMeters,
                          )
                            ? ` (tự di chuyển ${formatWalkDist(
                                item.dropoff.meetingPoint?.walkDistanceMeters ??
                                  item.dropoff.walkDistanceMeters,
                              )})`
                            : ''}
                        </Text>
                      </View>
                    )}
                  </View>
                )}

                {/* ── Row 3: Khối Cam kết giờ đến & Giờ đón dự kiến (giả định xe đủ khách) ── */}
                <View style={styles.timeSummaryCard}>
                  <View style={styles.timeSummaryColumns}>
                    {/* Cột trái: Cam kết đến đích */}
                    <View style={styles.timeSummaryColLeft}>
                      <View style={styles.timeColCaptionRow}>
                        <CheckCircle size={13} color="#008055" weight="fill" />
                        <Text style={styles.timeColCaptionGreen}>Cam kết đến đích</Text>
                      </View>
                      <Text style={styles.committedTimeBig}>{committedArrival}</Text>
                    </View>

                    <View style={styles.timeSummaryVertDivider} />

                    {/* Cột phải: Giờ đón dự kiến khi xe full chỗ */}
                    <View style={styles.timeSummaryColRight}>
                      <View style={styles.timeColCaptionRow}>
                        <Clock size={13} color={Colors.neutral[500]} weight="bold" />
                        <Text style={styles.timeColCaptionMuted}>Đón dự kiến (đủ khách)</Text>
                      </View>
                      <Text style={styles.estimatedPickupValue} numberOfLines={1}>
                        {estPickup.rangeLabel}
                      </Text>
                      <Text style={styles.durationMiniText}>
                        Di chuyển ~{formatDurationShort(item.inVehicleMin)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.timeSummaryNoticeRow}>
                    <Clock size={12} color="#008055" weight="bold" />
                    <Text style={styles.timeSummaryNoticeText} numberOfLines={1}>
                      Giờ đón cụ thể sẽ được thông báo trước 24 giờ
                    </Text>
                  </View>
                </View>

                {/* ── Row 4: Footer gọn (Số ghế trống + Giá vé, không bị tràn mép) ── */}
                <View style={styles.cardFooter}>
                  <View style={styles.seatPill}>
                    <Users size={13} color="#008055" weight="bold" />
                    <Text style={styles.seatPillText}>
                      Còn {item.vehicle.availableSeats} ghế trống
                    </Text>
                  </View>

                  <View style={styles.priceContainer}>
                    <Text style={styles.priceValue}>{formatVND(item.pricePerSeat)}</Text>
                    <Text style={styles.priceUnit}>/ghế</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* ─── Filter Modal Bottom Sheet ─── */}
      <Modal
        visible={isFilterModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsFilterModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Bộ lọc chuyến đi</Text>
              <TouchableOpacity
                onPress={() => setIsFilterModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={22} color={Colors.neutral[700]} weight="bold" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={styles.modalBody}>
              {/* Filter 1: Khung giờ khởi hành */}
              <View style={styles.filterSection}>
                <Text style={styles.filterSectionTitle}>Khung giờ khởi hành</Text>
                <View style={styles.filterOptionsGrid}>
                  {[
                    { key: 'ALL', label: 'Tất cả giờ' },
                    { key: 'EARLY', label: 'Sáng sớm (04:00 - 08:00)' },
                    { key: 'DAY', label: 'Ban ngày (08:00 - 14:00)' },
                    { key: 'EVENING', label: 'Chiều tối (14:00 - 22:00)' },
                  ].map((opt) => (
                    <TouchableOpacity
                      key={opt.key}
                      style={[
                        styles.filterChip,
                        filterTimeWindow === opt.key && styles.filterChipActive,
                      ]}
                      onPress={() => setFilterTimeWindow(opt.key as any)}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          filterTimeWindow === opt.key && styles.filterChipTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Filter 2: Mức giá tối đa */}
              <View style={styles.filterSection}>
                <Text style={styles.filterSectionTitle}>Mức giá tối đa</Text>
                <View style={styles.filterOptionsGrid}>
                  {[
                    { val: null, label: 'Mọi mức giá' },
                    { val: 260000, label: 'Dưới 260.000 đ' },
                    { val: 300000, label: 'Dưới 300.000 đ' },
                    { val: 350000, label: 'Dưới 350.000 đ' },
                  ].map((p, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={[
                        styles.filterChip,
                        filterMaxPrice === p.val && styles.filterChipActive,
                      ]}
                      onPress={() => setFilterMaxPrice(p.val)}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          filterMaxPrice === p.val && styles.filterChipTextActive,
                        ]}
                      >
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Filter 3: Phương thức đón */}
              <View style={styles.filterSection}>
                <Text style={styles.filterSectionTitle}>Hình thức đón</Text>
                <TouchableOpacity
                  style={[
                    styles.toggleRow,
                    filterDoorToDoorOnly && styles.toggleRowActive,
                  ]}
                  onPress={() => setFilterDoorToDoorOnly(!filterDoorToDoorOnly)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.toggleTitle}>Chỉ hiển thị chuyến đón tận nơi</Text>
                    <Text style={styles.toggleSub}>Tài xế ghé điểm đón bạn yêu cầu</Text>
                  </View>
                  <View
                    style={[
                      styles.toggleIndicator,
                      filterDoorToDoorOnly && styles.toggleIndicatorActive,
                    ]}
                  >
                    {filterDoorToDoorOnly && <Check size={16} color="#FFFFFF" weight="bold" />}
                  </View>
                </TouchableOpacity>
              </View>
            </ScrollView>

            {/* Modal Actions */}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.resetBtn}
                onPress={() => {
                  setFilterDoorToDoorOnly(false);
                  setFilterTimeWindow('ALL');
                  setFilterMaxPrice(null);
                }}
              >
                <Text style={styles.resetBtnText}>Đặt lại</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.applyBtn}
                onPress={() => setIsFilterModalVisible(false)}
              >
                <Text style={styles.applyBtnText}>Áp dụng</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Calendar Date Picker Modal */}
      <CalendarDatePickerModal
        visible={isCalendarPickerVisible}
        minDate={minBookableDate}
        selectedDate={(() => {
          try {
            const d = parseISO(selectedDate);
            return isNaN(d.getTime()) ? minBookableDate : d;
          } catch {
            return minBookableDate;
          }
        })()}
        onSelectDate={(newDate) => {
          const formatted = format(newDate, 'yyyy-MM-dd');
          setSelectedDate(formatted);
        }}
        onClose={() => setIsCalendarPickerVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F4F7F5',
  },
  headerGradient: {
    paddingBottom: Spacing.md,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    shadowColor: '#004D33',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
  },
  navBackBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  routeHeaderInfo: {
    flex: 1,
    marginHorizontal: Spacing.sm,
  },
  routeHeaderTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: '#FFFFFF',
  },
  routeHeaderSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 1,
  },
  headerActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ribbonContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: Spacing.md,
    marginTop: Spacing.xs,
  },
  ribbonScroll: {
    paddingRight: Spacing.sm,
    gap: 8,
  },
  ribbonCard: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    minWidth: 78,
  },
  ribbonCardActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  ribbonDayName: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  ribbonDayNameActive: {
    color: '#007A55',
    fontFamily: FontFamily.bold,
  },
  ribbonDayMonth: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: '#FFFFFF',
    marginTop: 1,
  },
  ribbonDayMonthActive: {
    color: Colors.neutral[900],
  },
  ribbonPrice: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    color: '#FFEB3B',
    marginTop: 2,
  },
  ribbonPriceActive: {
    color: '#FF6D00',
  },
  calendarPickerBtn: {
    width: 42,
    height: 52,
    marginRight: Spacing.md,
    marginLeft: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#EBEBEB',
  },
  filterTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 20,
    backgroundColor: '#E6F9F2',
    marginRight: Spacing.xs,
  },
  filterTriggerActive: {
    backgroundColor: '#B3EDDA',
  },
  filterTriggerText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: '#008055',
  },
  sortPillsScroll: {
    gap: 6,
    paddingRight: Spacing.md,
  },
  sortPill: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
  },
  sortPillActive: {
    backgroundColor: '#00B37D',
  },
  sortPillText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: Colors.neutral[700],
  },
  sortPillTextActive: {
    color: '#FFFFFF',
    fontFamily: FontFamily.bold,
  },
  listContent: {
    padding: Spacing.md,
    paddingBottom: Spacing['2xl'],
    gap: Spacing.md,
  },
  tripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: Spacing.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#EBF0ED',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  driverAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E0E0E0',
  },
  driverInfo: {
    flex: 1,
    marginLeft: Spacing.sm,
    marginRight: 8,
  },
  driverNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  driverName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[900],
    flexShrink: 1,
  },
  vehicleInfo: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
    marginTop: 1,
  },
  driverRatingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 3,
    flexShrink: 0,
  },
  ratingText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#92400E',
  },
  tripsCount: {
    fontFamily: FontFamily.regular,
    fontSize: 10.5,
    color: '#B45309',
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 4,
  },
  badgeBestMatch: {
    backgroundColor: '#E6F9F2',
  },
  badgeTextBestMatch: {
    color: '#008055',
  },
  badgeEarliest: {
    backgroundColor: '#E3F2FD',
  },
  badgeTextEarliest: {
    color: '#1565C0',
  },
  badgeCheapest: {
    backgroundColor: '#FFF3E0',
  },
  badgeTextCheapest: {
    color: '#E65100',
  },
  badgeDoorToDoor: {
    backgroundColor: '#E0F2F1',
  },
  badgeTextDoorToDoor: {
    color: '#00695C',
  },
  badgeEnRoute: {
    backgroundColor: '#EDE7F6',
  },
  badgeTextEnRoute: {
    color: '#5E35B1',
  },
  badgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
  },
  enRouteStationBox: {
    marginTop: 8,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 4,
  },
  enRouteStationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  enRouteStationText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#4C1D95',
  },
  enRouteStationLabel: {
    fontFamily: FontFamily.bold,
    color: '#5B21B6',
  },
  timeSummaryCard: {
    backgroundColor: '#F4FBF8',
    borderWidth: 1,
    borderColor: '#D1EFE2',
    borderRadius: 14,
    padding: 12,
    marginTop: 10,
    gap: 10,
  },
  timeSummaryColumns: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeSummaryColLeft: {
    flex: 0.9,
    gap: 3,
  },
  timeSummaryVertDivider: {
    width: 1,
    height: 44,
    backgroundColor: '#CBEAD8',
    marginHorizontal: 12,
  },
  timeSummaryColRight: {
    flex: 1.25,
    gap: 2,
  },
  timeColCaptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeColCaptionGreen: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#008055',
  },
  timeColCaptionMuted: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  committedTimeBig: {
    fontFamily: FontFamily.bold,
    fontSize: 25,
    color: '#007A52',
    letterSpacing: -0.5,
  },
  estimatedPickupValue: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: Colors.neutral[900],
    marginTop: 2,
  },
  durationMiniText: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  timeSummaryNoticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#DCFCE7',
  },
  timeSummaryNoticeText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#166534',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 10,
  },
  seatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 5,
  },
  seatPillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#008055',
  },
  priceContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexShrink: 0,
  },
  priceValue: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
    color: '#FF6D00',
  },
  priceUnit: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[500],
    marginLeft: 2,
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  loadingLabel: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
  emptyContainer: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  emptyIllustrationBox: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#E6F9F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.neutral[900],
    marginBottom: Spacing.xs,
  },
  emptySubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.lg,
  },
  altDatesSection: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#E8F0EC',
    marginBottom: Spacing.lg,
  },
  altDatesHeader: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
    marginBottom: Spacing.sm,
  },
  altDatesRow: {
    gap: 8,
  },
  altDateChip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#F4FBF8',
    borderWidth: 1,
    borderColor: '#D4EBE2',
  },
  altDateChipDay: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: '#008055',
  },
  altDateChipSub: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: BRAND_COLOR,
  },
  guidanceBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: Spacing.sm,
    gap: 8,
  },
  guidanceTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
  },
  guidanceText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
    lineHeight: 20,
  },
  adjustSearchBtn: {
    marginTop: 6,
    backgroundColor: BRAND_COLOR,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjustSearchBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: '#FFFFFF',
  },
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    gap: 12,
  },
  errorTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    color: Colors.neutral[900],
    marginTop: 8,
  },
  errorSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    marginTop: 8,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  retryBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: Spacing.lg,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.neutral[900],
  },
  modalBody: {
    marginBottom: Spacing.md,
  },
  filterSection: {
    marginBottom: Spacing.lg,
  },
  filterSectionTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[800],
    marginBottom: Spacing.xs,
  },
  filterOptionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#F5F5F5',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  filterChipActive: {
    backgroundColor: '#E6F9F2',
    borderColor: BRAND_COLOR,
  },
  filterChipText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: Colors.neutral[700],
  },
  filterChipTextActive: {
    color: '#008055',
    fontFamily: FontFamily.bold,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.sm,
    backgroundColor: '#F8FAF9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E8F0EC',
  },
  toggleRowActive: {
    backgroundColor: '#E6F9F2',
    borderColor: '#B3EDDA',
  },
  toggleTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
  },
  toggleSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  toggleIndicator: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#BDBDBD',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  toggleIndicatorActive: {
    backgroundColor: BRAND_COLOR,
    borderColor: BRAND_COLOR,
  },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  resetBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#EEEEEE',
    alignItems: 'center',
  },
  resetBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[700],
  },
  applyBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: BRAND_COLOR,
    alignItems: 'center',
  },
  applyBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: '#FFFFFF',
  },
});
