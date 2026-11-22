/**
 * SmartRide — Màn hình Theo dõi Chuyến đi Trực tiếp của Hành khách (Sprint 6 Tasks 6.11 – 6.13)
 *
 * Màn hình độc lập tách riêng khỏi màn hình danh sách vé "Chuyến của tôi":
 * - Hiển thị trọn vẹn `PassengerLiveTrackingWidget`:
 *   + Thanh tiến trình phần trăm (%) có xe ô tô trượt theo thời gian thực
 *   + Số phút đếm ngược (Realtime Countdown ETA) bao lâu nữa tài xế đến đón / đến điểm trả
 *   + Trạng thái tài xế xuất phát chưa, đang trên đường đến, sắp đến (≤ 5 phút) hay đã tới điểm hẹn
 *   + Đối chiếu với Khung giờ đón cam kết (±10 phút) đã chốt lúc Freeze
 * - Hiển thị `BookingTimelineView` (7 mốc tiến trình chuyến đi)
 * - Hiển thị Điểm đón tận nơi & Điểm trả khách của chính Hành khách (bảo mật riêng tư 100%)
 * - Hiển thị Thông tin Tài xế & Xe kèm nút gọi điện nhanh
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import {
  ArrowLeft,
  Clock,
  Car,
  Phone,
  ShieldCheck,
  ArrowsClockwise,
  Users,
  ChatCircleDots,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { api } from '@/services/api';
import { tripService } from '@/services/tripService';
import { PassengerLiveTrackingWidget } from '@/components/trip/PassengerLiveTrackingWidget';
import BookingTimelineView from '@/components/trip/BookingTimelineView';
import { onRealtimeNotificationReceived } from '@/hooks/useNotificationSync';
import { useTripTrackingSocket } from '@/hooks/useTripTrackingSocket';
import { QuickChatModal } from '@/components/chat/QuickChatModal';

function parseVNParts(isoStr?: string | null): {
  hh: string;
  mm: string;
  dd: string;
  MM: string;
  yyyy: string;
} | null {
  if (!isoStr) return null;
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return null;

  try {
    const formatter = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour12: false,
    });
    const parts = formatter.formatToParts(d);
    const hh = parts.find((p) => p.type === 'hour')?.value ?? String(d.getHours()).padStart(2, '0');
    const mm = parts.find((p) => p.type === 'minute')?.value ?? String(d.getMinutes()).padStart(2, '0');
    const dd = parts.find((p) => p.type === 'day')?.value ?? String(d.getDate()).padStart(2, '0');
    const MM = parts.find((p) => p.type === 'month')?.value ?? String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = parts.find((p) => p.type === 'year')?.value ?? String(d.getFullYear());
    return { hh, mm, dd, MM, yyyy };
  } catch {
    // Fallback +7h
    const vnTime = new Date(d.getTime() + 7 * 3600 * 1000);
    const hh = String(vnTime.getUTCHours()).padStart(2, '0');
    const mm = String(vnTime.getUTCMinutes()).padStart(2, '0');
    const dd = String(vnTime.getUTCDate()).padStart(2, '0');
    const MM = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = String(vnTime.getUTCFullYear());
    return { hh, mm, dd, MM, yyyy };
  }
}

function formatHHMM(isoStr?: string | null): string {
  const parts = parseVNParts(isoStr);
  return parts ? `${parts.hh}:${parts.mm}` : '--:--';
}

function formatVNDate(isoStr?: string | null): string {
  const parts = parseVNParts(isoStr);
  return parts ? `${parts.dd}/${parts.MM}/${parts.yyyy}` : '';
}

export default function PassengerLiveTrackingScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ bookingId?: string; tripId?: string }>();

  const [booking, setBooking] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isChatVisible, setIsChatVisible] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>(
    formatHHMM(new Date().toISOString()),
  );

  const loadBookingDetail = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true);
      try {
        const list = await tripService.getMyBookings();
        const bookingsArr = Array.isArray(list) ? list : [];

        let found = null;
        if (params.bookingId) {
          found = bookingsArr.find(
            (b: any) => String(b.id) === String(params.bookingId),
          );
        }
        if (!found && params.tripId) {
          // Ưu tiên đặt chỗ chưa bị huỷ trên chuyến đi này
          found =
            bookingsArr.find(
              (b: any) =>
                String(b.trip?.id || b.tripId) === String(params.tripId) &&
                b.status !== 'CANCELLED',
            ) ||
            bookingsArr.find(
              (b: any) =>
                String(b.trip?.id || b.tripId) === String(params.tripId),
            );
        }
        if (!found) {
          found =
            bookingsArr.find(
              (b: any) =>
                (b.trip?.status === 'IN_PROGRESS' ||
                  b.status === 'PICKED_UP' ||
                  b.status === 'IN_TRANSIT') &&
                b.status !== 'CANCELLED',
            ) ||
            bookingsArr.find(
              (b: any) =>
                b.trip?.status === 'IN_PROGRESS' ||
                b.status === 'PICKED_UP' ||
                b.status === 'IN_TRANSIT',
            ) ||
            bookingsArr.find((b: any) => b.status !== 'CANCELLED') ||
            bookingsArr[0];
        }

        if (found) {
          setBooking(found);
          setLastSyncTime(formatHHMM(new Date().toISOString()));
        }
      } catch (err) {
        console.warn('[PassengerLiveTrackingScreen] loadBookingDetail error:', err);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [params.bookingId, params.tripId],
  );

  useEffect(() => {
    void loadBookingDetail(false);
  }, [loadBookingDetail]);

  useEffect(() => {
    const unsub = onRealtimeNotificationReceived(() => {
      void loadBookingDetail(true);
    });
    return unsub;
  }, [loadBookingDetail]);

  const handleImportantStatusChange = useCallback(() => {
    void loadBookingDetail(true);
  }, [loadBookingDetail]);

  // Hook kết nối WebSocket / HTTP polling theo dõi vị trí GPS thời gian thực của Tài xế (luôn gọi ở Top-level tuân thủ Rules of Hooks)
  const tracking = useTripTrackingSocket({
    tripId: booking?.trip?.id || booking?.tripId,
    bookingId: booking?.id,
    tripStatus: booking?.trip?.status,
    bookingStatus: booking?.status,
    enabled: Boolean(booking),
    onImportantStatusChange: handleImportantStatusChange,
  });

  const handleBack = () => {
    Haptics.selectionAsync();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(passenger)/trips');
    }
  };

  if (isLoading && !booking) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable onPress={handleBack} style={styles.backBtn}>
            <ArrowLeft size={20} color={Colors.neutral[800]} weight="bold" />
          </Pressable>
          <Text style={styles.headerTitle}>Theo dõi chuyến đi</Text>
          <View style={{ width: 38 }} />
        </View>
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={BRAND_COLOR} />
          <Text style={styles.loadingText}>
            Đang đồng bộ tiến trình chuyến đi & vị trí tài xế...
          </Text>
        </View>
      </View>
    );
  }

  if (!booking) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable onPress={handleBack} style={styles.backBtn}>
            <ArrowLeft size={20} color={Colors.neutral[800]} weight="bold" />
          </Pressable>
          <Text style={styles.headerTitle}>Theo dõi chuyến đi</Text>
          <View style={{ width: 38 }} />
        </View>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Không tìm thấy thông tin chuyến đi</Text>
          <Pressable onPress={handleBack} style={styles.backPrimaryBtn}>
            <Text style={styles.backPrimaryBtnText}>Quay lại Chuyến của tôi</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const trip = booking.trip || {};
  const driverUser = trip.driver?.user;
  const driverName = driverUser?.fullname || 'Tài xế SmartRide';
  const driverPhone =
    driverUser?.account?.phone || driverUser?.phone || undefined;
  const vehicle = trip.vehicle;
  const vehicleLabel = vehicle
    ? `${vehicle.brand} ${vehicle.model} • ${vehicle.licensePlate}`
    : 'Phương tiện SmartRide';

  const isFrozen = Boolean(trip.isFrozen || booking.promisedPickupTime);
  const isCompleted =
    booking.status === 'COMPLETED' ||
    booking.status === 'DROPPED_OFF' ||
    trip.status === 'COMPLETED';
  const isLiveRunning =
    trip.status === 'IN_PROGRESS' ||
    booking.status === 'PICKED_UP' ||
    booking.status === 'IN_TRANSIT';

  const baseEtaIso =
    booking.promisedPickupTime ||
    booking.estimatedPickupTime ||
    trip.departureTime;
  const baseEtaMs = baseEtaIso ? new Date(baseEtaIso).getTime() : Date.now();
  const winStartIso =
    booking.pickupWindowStart ||
    new Date(baseEtaMs - 10 * 60 * 1000).toISOString();
  const winEndIso =
    booking.pickupWindowEnd ||
    new Date(baseEtaMs + (isFrozen ? 10 : 15) * 60 * 1000).toISOString();

  const windowRangeStr = `${formatHHMM(winStartIso)} - ${formatHHMM(winEndIso)}`;
  const promisedTimeStr = formatHHMM(booking.promisedPickupTime || baseEtaIso);
  const dateStr = formatVNDate(baseEtaIso);
  const dropoffTimeStr = formatHHMM(
    booking.estimatedDropoffTime || trip.estimatedArrival,
  );

  // Tính toán ETA thời gian thực từ vị trí GPS & tốc độ xe hiện tại của Tài xế
  const isRealtimeActive =
    (isLiveRunning || trip.status === 'IN_PROGRESS') &&
    tracking.remainingSeconds > 0;

  const liveEstimatedArrivalDate = isRealtimeActive
    ? new Date(Date.now() + tracking.remainingSeconds * 1000)
    : null;

  const liveArrivalTimeStr = liveEstimatedArrivalDate
    ? `${String(liveEstimatedArrivalDate.getHours()).padStart(2, '0')}:${String(
        liveEstimatedArrivalDate.getMinutes(),
      ).padStart(2, '0')}`
    : null;

  const dynamicPickupEtaStr =
    isRealtimeActive && tracking.targetStopType === 'PICKUP' && liveArrivalTimeStr
      ? liveArrivalTimeStr
      : promisedTimeStr;

  const dynamicDropoffEtaStr =
    isRealtimeActive && tracking.targetStopType === 'DROPOFF' && liveArrivalTimeStr
      ? liveArrivalTimeStr
      : dropoffTimeStr;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* ─── Header Màn hình Theo dõi Chuyến đi Riêng biệt ─── */}
      <View style={styles.header}>
        <Pressable onPress={handleBack} style={styles.backBtn} hitSlop={8}>
          <ArrowLeft size={20} color={Colors.neutral[800]} weight="bold" />
        </Pressable>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Theo dõi chuyến đi</Text>
          <View style={styles.syncRow}>
            <ArrowsClockwise size={12} color={BRAND_COLOR} weight="bold" />
            <Text style={styles.syncSubText}>
              Đồng bộ ETA tự động • Cập nhật lúc {lastSyncTime}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            setIsRefreshing(true);
            void loadBookingDetail(true);
          }}
          style={styles.refreshIconBtn}
        >
          <ArrowsClockwise size={18} color={BRAND_COLOR} weight="bold" />
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              setIsRefreshing(true);
              void loadBookingDetail(true);
            }}
            tintColor={BRAND_COLOR}
          />
        }
      >
        {/* Thẻ Theo dõi Hành trình Trực tiếp */}
        <View style={styles.trackingCard}>
          {/* Top Bar: Mã vé + Trạng thái */}
          <View style={styles.cardTopRow}>
            <View style={styles.codeBadge}>
              <Clock size={14} color={BRAND_COLOR} weight="bold" />
              <Text style={styles.codeText}>
                Mã vé: SR-{String(booking.id).padStart(4, '0')} • {dateStr}
              </Text>
            </View>

            <View
              style={[
                styles.statusBadge,
                isCompleted ? styles.statusCompleted : styles.statusActive,
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  isCompleted
                    ? styles.statusTextCompleted
                    : styles.statusTextActive,
                ]}
              >
                {isCompleted
                  ? 'Hoàn thành'
                  : isLiveRunning || trip.status === 'IN_PROGRESS'
                  ? 'Đang di chuyển'
                  : isFrozen
                  ? 'Đã chốt lịch'
                  : 'Chờ xuất phát'}
              </Text>
            </View>
          </View>

          {/* 1. Widget Theo dõi Trực tiếp (Thanh % + Đếm ngược ETA + Trạng thái Tài xế) */}
          <PassengerLiveTrackingWidget
            tripId={trip.id || booking.tripId || 1}
            bookingId={booking.id}
            tripStatus={trip.status}
            bookingStatus={booking.status}
            committedWindowRangeStr={windowRangeStr}
            promisedTimeStr={promisedTimeStr}
            driverPhone={driverPhone}
            onCallDriver={
              driverPhone
                ? () => {
                    Haptics.selectionAsync();
                    Linking.openURL(`tel:${driverPhone}`).catch(() => {
                      Toast.show({
                        type: 'info',
                        text1: `Liên hệ tài xế ${driverName}`,
                        text2: `Số điện thoại: ${driverPhone}`,
                      });
                    });
                  }
                : undefined
            }
            onStatusChanged={handleImportantStatusChange}
            externalTracking={tracking}
          />

          {/* 2. Timeline Tiến trình Chuyến đi 7 mốc */}
          <BookingTimelineView
            isFrozen={isFrozen}
            bookingStatus={booking.status}
            tripStatus={trip.status}
            departureTimeIso={trip.departureTime}
            windowRangeStr={windowRangeStr}
            promisedTimeStr={promisedTimeStr}
          />

          {/* 3. Lộ trình của Chính Hành Khách (Điểm đón & Điểm trả) */}
          <View style={styles.routeBox}>
            <View style={styles.routeItem}>
              <View style={[styles.dot, { backgroundColor: BRAND_COLOR }]} />
              <View style={{ flex: 1 }}>
                <View style={styles.routeLabelRow}>
                  <Text style={styles.routeLabel}>Điểm đón tận nơi của bạn</Text>
                  <Text style={styles.routeEtaSmall}>
                    {isRealtimeActive && tracking.targetStopType === 'PICKUP'
                      ? `⚡ Realtime đón: ${dynamicPickupEtaStr}`
                      : `Dự kiến đón: ${promisedTimeStr}`}
                  </Text>
                </View>
                <Text style={styles.routeAddress} numberOfLines={2}>
                  {booking.pickupAddress || trip.originAddress}
                </Text>
              </View>
            </View>

            <View style={styles.routeLine} />

            <View style={styles.routeItem}>
              <View style={[styles.dot, { backgroundColor: Colors.error.main }]} />
              <View style={{ flex: 1 }}>
                <View style={styles.routeLabelRow}>
                  <Text style={styles.routeLabel}>Điểm trả khách của bạn</Text>
                  {dynamicDropoffEtaStr !== '--:--' && (
                    <Text style={styles.routeEtaSmall}>
                      {isRealtimeActive && tracking.targetStopType === 'DROPOFF'
                        ? `⚡ Realtime đến: ${dynamicDropoffEtaStr}`
                        : `Dự kiến đến: ${dynamicDropoffEtaStr}`}
                    </Text>
                  )}
                </View>
                <Text style={styles.routeAddress} numberOfLines={2}>
                  {booking.dropoffAddress || trip.destinationAddress}
                </Text>
              </View>
            </View>
          </View>

          {/* 4. Thông tin Tài xế & Phương tiện */}
          <View style={styles.driverBox}>
            <View style={styles.driverAvatar}>
              <Text style={styles.driverInitial}>
                {driverName.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.driverNameRow}>
                <Text style={styles.driverName}>{driverName}</Text>
                <ShieldCheck size={15} color={BRAND_COLOR} weight="fill" />
              </View>
              <View style={styles.vehicleRow}>
                <Car size={14} color={Colors.neutral[600]} weight="duotone" />
                <Text style={styles.vehicleText}>{vehicleLabel}</Text>
              </View>
            </View>
            <View style={styles.driverActionsRow}>
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  setIsChatVisible(true);
                }}
                style={styles.chatBtn}
                hitSlop={6}
              >
                <ChatCircleDots size={16} color={BRAND_COLOR} weight="fill" />
              </Pressable>
              {driverPhone ? (
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync();
                    Linking.openURL(`tel:${driverPhone}`).catch(() => {
                      Toast.show({
                        type: 'info',
                        text1: `Liên hệ tài xế ${driverName}`,
                        text2: `Số điện thoại: ${driverPhone}`,
                      });
                    });
                  }}
                  style={styles.callBtn}
                  hitSlop={6}
                >
                  <Phone size={16} color={BRAND_COLOR} weight="fill" />
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* 5. Footer thông tin vé */}
          <View style={styles.cardFooter}>
            <View style={styles.seatsRow}>
              <Users size={14} color={Colors.neutral[600]} weight="bold" />
              <Text style={styles.seatsText}>
                {booking.passengerCount || 1} ghế đã đặt • Đón tận nơi
              </Text>
            </View>
            <Text style={styles.totalPrice}>
              {Number(booking.totalPrice || 0).toLocaleString('vi-VN')} đ
            </Text>
          </View>
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Modal Trò chuyện nhanh Tài xế - Hành khách */}
      <QuickChatModal
        visible={isChatVisible}
        onClose={() => setIsChatVisible(false)}
        bookingId={booking?.id ? Number(booking.id) : null}
        initialPartnerName={driverName}
        initialPartnerPhone={driverPhone}
        initialRole="DRIVER"
        vehicleLabel={vehicleLabel}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4FBF8',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    paddingVertical: 12,
    backgroundColor: '#F4FBF8',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.sm,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: Colors.neutral[900],
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  syncSubText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[600],
  },
  refreshIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E6F9F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 12,
  },
  loadingText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.sm,
    color: Colors.neutral[600],
    textAlign: 'center',
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.base,
    color: Colors.neutral[800],
  },
  backPrimaryBtn: {
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: Radius.full,
  },
  backPrimaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingTop: 6,
  },
  trackingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.md,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  codeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  codeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#008055',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  statusActive: {
    backgroundColor: '#E6F9F2',
  },
  statusCompleted: {
    backgroundColor: Colors.neutral[100],
  },
  statusText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  statusTextActive: {
    color: '#008055',
  },
  statusTextCompleted: {
    color: Colors.neutral[600],
  },
  routeBox: {
    marginTop: 12,
    paddingVertical: 6,
  },
  routeItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 5,
  },
  routeLine: {
    width: 2,
    height: 18,
    backgroundColor: Colors.neutral[200],
    marginLeft: 4,
    marginVertical: 2,
  },
  routeLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  routeLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[500],
  },
  routeEtaSmall: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: BRAND_COLOR,
  },
  routeAddress: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: Colors.neutral[900],
    marginTop: 2,
  },
  driverBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  driverAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#B2F2DC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverInitial: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: '#006644',
  },
  driverNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  driverName: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: Colors.neutral[900],
  },
  vehicleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  vehicleText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[600],
  },
  driverActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chatBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E6F9F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  callBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E6F9F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
  },
  seatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  seatsText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[600],
  },
  totalPrice: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: BRAND_COLOR,
  },
});
