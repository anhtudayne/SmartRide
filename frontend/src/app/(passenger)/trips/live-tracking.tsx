/**
 * SmartRide — Màn hình Theo dõi Chuyến đi của Hành khách
 *
 * Bố cục khoa học, tinh gọn, tập trung vào hành trình đón khách đến mốc 100% (Đã đón bạn):
 * 1. Header Gradient Cyan -> Emerald bo góc đồng bộ
 * 2. Thẻ Theo dõi trực tiếp (`PassengerLiveTrackingWidget` — đếm ngược đón khách -> 100% Đã đón)
 * 3. Thanh tiến trình ngang 4 bước (`BookingTimelineView` — Đặt vé -> Chốt giờ -> Đang đón -> Đã đón)
 * 4. Thẻ Tài xế & Phương tiện kèm nút Nhắn tin & Gọi điện nhanh
 * 5. Thẻ Lộ trình Điểm đón / Điểm trả & thông tin vé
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
  AppState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeft,
  Car,
  Phone,
  ShieldCheck,
  ArrowsClockwise,
  Users,
  ChatCircleDots,
  CheckCircle,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { tripService } from '@/services/tripService';
import {
  parseEnRouteAddress,
  getServiceModeSummary,
  sanitizePersonName,
} from '@/utils/enRouteHelper';
import { PassengerLiveTrackingWidget } from '@/components/trip/PassengerLiveTrackingWidget';
import BookingTimelineView from '@/components/trip/BookingTimelineView';
import { onRealtimeNotificationReceived } from '@/hooks/useNotificationSync';
import { useTripTrackingSocket } from '@/hooks/useTripTrackingSocket';
import { QuickChatModal } from '@/components/chat/QuickChatModal';

const SCREEN_BG = '#F3F7F6';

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
    const hh =
      parts.find((p) => p.type === 'hour')?.value ??
      String(d.getHours()).padStart(2, '0');
    const mm =
      parts.find((p) => p.type === 'minute')?.value ??
      String(d.getMinutes()).padStart(2, '0');
    const dd =
      parts.find((p) => p.type === 'day')?.value ??
      String(d.getDate()).padStart(2, '0');
    const MM =
      parts.find((p) => p.type === 'month')?.value ??
      String(d.getMonth() + 1).padStart(2, '0');
    const yyyy =
      parts.find((p) => p.type === 'year')?.value ?? String(d.getFullYear());
    return { hh, mm, dd, MM, yyyy };
  } catch {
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
            bookingsArr.find((b: any) => b.status !== 'CANCELLED') ||
            bookingsArr[0];
        }

        if (found) {
          setBooking(found);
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

  useFocusEffect(
    useCallback(() => {
      void loadBookingDetail(false);
    }, [loadBookingDetail]),
  );

  useEffect(() => {
    const unsub = onRealtimeNotificationReceived(() => {
      void loadBookingDetail(true);
    });
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void loadBookingDetail(true);
      }
    });
    return () => {
      unsub();
      appSub.remove();
    };
  }, [loadBookingDetail]);

  const handleImportantStatusChange = useCallback(() => {
    void loadBookingDetail(true);
  }, [loadBookingDetail]);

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

  const handleRefreshNow = () => {
    Haptics.selectionAsync();
    setIsRefreshing(true);
    void Promise.all([
      loadBookingDetail(true),
      tracking.refreshOverviewNow(),
    ]).finally(() => setIsRefreshing(false));
  };

  if (isLoading && !booking) {
    return (
      <View style={styles.container}>
        <LinearGradient
          colors={['#009EFD', '#2AF598']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.headerGradient, { paddingTop: insets.top + Spacing.xs }]}
        >
          <View style={styles.headerRow}>
            <Pressable onPress={handleBack} style={styles.headerCircleBtn}>
              <ArrowLeft size={20} color="#FFFFFF" weight="bold" />
            </Pressable>
            <Text style={styles.headerTitle}>Theo dõi chuyến đi</Text>
            <View style={{ width: 38 }} />
          </View>
        </LinearGradient>

        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={BRAND_COLOR} />
          <Text style={styles.loadingText}>Đang tải thông tin chuyến đi...</Text>
        </View>
      </View>
    );
  }

  if (!booking) {
    return (
      <View style={styles.container}>
        <LinearGradient
          colors={['#009EFD', '#2AF598']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.headerGradient, { paddingTop: insets.top + Spacing.xs }]}
        >
          <View style={styles.headerRow}>
            <Pressable onPress={handleBack} style={styles.headerCircleBtn}>
              <ArrowLeft size={20} color="#FFFFFF" weight="bold" />
            </Pressable>
            <Text style={styles.headerTitle}>Theo dõi chuyến đi</Text>
            <View style={{ width: 38 }} />
          </View>
        </LinearGradient>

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
  // Artifact 5 #3.7: Làm sạch tên tài xế (xoá hậu tố vai trò "(Tài xế)") tránh bị cắt hiển thị
  const driverName = sanitizePersonName(
    driverUser?.fullname,
    'Tài xế SmartRide',
  );
  const driverPhone =
    driverUser?.account?.phone || driverUser?.phone || undefined;
  const vehicle = trip.vehicle;
  const vehicleModel = vehicle
    ? `${vehicle.brand} ${vehicle.model}`.trim()
    : 'Phương tiện SmartRide';
  const licensePlate = vehicle?.licensePlate || 'Đang cập nhật';
  const vehicleLabel = vehicle
    ? `${vehicleModel} • ${licensePlate}`
    : vehicleModel;

  const isRestrictedBooking =
    booking.status === 'PENDING' ||
    booking.status === 'NO_SHOW' ||
    booking.status === 'CANCELLED';
  const isFrozen = Boolean(trip.isFrozen || booking.promisedPickupTime);
  const isCompleted =
    !isRestrictedBooking &&
    (tracking.journeyStatus === 'COMPLETED' ||
      booking.status === 'COMPLETED' ||
      booking.status === 'DROPPED_OFF' ||
      trip.status === 'COMPLETED');
  const isPickedUp =
    !isRestrictedBooking &&
    !isCompleted &&
    (tracking.targetStopType === 'DROPOFF' ||
      tracking.journeyStatus === 'IN_TRANSIT' ||
      booking.status === 'PICKED_UP' ||
      booking.status === 'IN_TRANSIT');

  const pickupParsed = parseEnRouteAddress(
    booking.pickupAddress || trip.originAddress,
    { mode: booking.pickupMode, forDriver: false },
  );
  const dropoffParsed = parseEnRouteAddress(
    booking.dropoffAddress || trip.destinationAddress,
    { mode: booking.dropoffMode, forDriver: false },
  );
  const modeSummary = getServiceModeSummary(
    booking.pickupMode,
    booking.dropoffMode,
    {
      pickupEnRoute: pickupParsed.isEnRoute,
      dropoffEnRoute: dropoffParsed.isEnRoute,
    },
  );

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

  const windowRangeStr = `${formatHHMM(winStartIso)} – ${formatHHMM(winEndIso)}`;
  const promisedTimeStr = formatHHMM(booking.promisedPickupTime || baseEtaIso);
  const targetArrivalIso =
    trip.targetArrivalTime ||
    booking.estimatedDropoffTime ||
    trip.estimatedArrival;
  const targetArrivalStr = formatHHMM(targetArrivalIso);
  const dateStr = formatVNDate(targetArrivalIso || baseEtaIso);

  const isActivelyWaitingPickup =
    !isPickedUp &&
    !isCompleted &&
    (tracking.journeyStatus === 'EN_ROUTE' ||
      tracking.journeyStatus === 'APPROACHING') &&
    tracking.remainingSeconds > 0;

  const livePickupClockStr = isActivelyWaitingPickup
    ? formatHHMM(new Date(Date.now() + tracking.remainingSeconds * 1000).toISOString())
    : promisedTimeStr;

  const callDriver = () => {
    if (!driverPhone) return;
    Haptics.selectionAsync();
    Linking.openURL(`tel:${driverPhone}`).catch(() => {
      Toast.show({
        type: 'info',
        text1: `Liên hệ tài xế ${driverName}`,
        text2: `Số điện thoại: ${driverPhone}`,
      });
    });
  };

  return (
    <View style={styles.container}>
      {/* ─── Header Gradient bo góc đồng bộ SmartRide ─── */}
      <LinearGradient
        colors={['#009EFD', '#2AF598']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.headerGradient, { paddingTop: insets.top + Spacing.xs }]}
      >
        <View style={styles.headerRow}>
          <Pressable
            onPress={handleBack}
            style={styles.headerCircleBtn}
            hitSlop={8}
          >
            <ArrowLeft size={20} color="#FFFFFF" weight="bold" />
          </Pressable>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Theo dõi chuyến đi</Text>
            <Text style={styles.headerSub}>
              Vé SR-{String(booking.id).padStart(4, '0')}
              {dateStr ? ` • ${dateStr}` : ''}
            </Text>
          </View>

          <Pressable
            onPress={handleRefreshNow}
            style={styles.headerCircleBtn}
            hitSlop={8}
          >
            <ArrowsClockwise size={18} color="#FFFFFF" weight="bold" />
          </Pressable>
        </View>
      </LinearGradient>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 90 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefreshNow}
            tintColor={BRAND_COLOR}
          />
        }
      >
        {/* 1. Khối theo dõi trực tiếp 2 giai đoạn (Đón -> Đang trên xe về điểm trả) */}
        <PassengerLiveTrackingWidget
          tripId={trip.id || booking.tripId || 1}
          bookingId={booking.id}
          tripStatus={trip.status}
          bookingStatus={booking.status}
          bookingCreatedAt={booking.createdAt}
          isFrozen={isFrozen}
          committedWindowRangeStr={windowRangeStr}
          promisedTimeStr={promisedTimeStr}
          targetArrivalStr={targetArrivalStr}
          driverPhone={driverPhone}
          pickupMeetingPoint={{
            cleanAddress: pickupParsed.cleanAddress,
            isEnRoute: pickupParsed.isEnRoute,
            isGasStation: pickupParsed.isGasStation,
            walkNote: pickupParsed.walkNote,
            lat: booking.pickupLat,
            lng: booking.pickupLng,
          }}
          dropoffMeetingPoint={{
            cleanAddress: dropoffParsed.cleanAddress,
            isEnRoute: dropoffParsed.isEnRoute,
            isGasStation: dropoffParsed.isGasStation,
            walkNote: dropoffParsed.walkNote,
            lat: booking.dropoffLat,
            lng: booking.dropoffLng,
          }}
          onCallDriver={
            !isRestrictedBooking && driverPhone ? callDriver : undefined
          }
          onStatusChanged={handleImportantStatusChange}
          externalTracking={tracking}
        />

        {/* 2. Tiến trình ngang 5 bước liền mạch (Đặt vé -> Chốt giờ -> Đang đón -> Trên xe -> Hoàn tất) */}
        <BookingTimelineView
          isFrozen={isFrozen}
          bookingStatus={booking.status}
          tripStatus={trip.status}
          journeyStatus={tracking.journeyStatus}
          targetStopType={tracking.targetStopType}
          departureTimeIso={trip.departureTime}
          windowRangeStr={windowRangeStr}
          promisedTimeStr={promisedTimeStr}
        />

        {/* 3. Thông tin Tài xế, Biển số & Liên hệ (Nhắn tin / Gọi điện) */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionLabel}>Tài xế & Phương tiện</Text>
          <View style={styles.driverRow}>
            <View style={styles.driverAvatar}>
              <Text style={styles.driverInitial}>
                {driverName.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={styles.driverNameRow}>
                <Text style={styles.driverName} numberOfLines={1}>
                  {driverName}
                </Text>
                <ShieldCheck size={15} color="#059669" weight="fill" />
              </View>
              <View style={styles.vehicleRow}>
                <Car size={14} color="#64748B" weight="duotone" />
                <Text style={styles.vehicleText} numberOfLines={1}>
                  {vehicleModel}
                </Text>
              </View>
            </View>
            <View style={styles.plateChip}>
              <Text style={styles.plateChipText}>{licensePlate}</Text>
            </View>
          </View>

          {!isRestrictedBooking && (
            <View style={styles.contactButtonsRow}>
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  setIsChatVisible(true);
                }}
                style={styles.contactBtnOutline}
              >
                <ChatCircleDots size={17} color="#047857" weight="fill" />
                <Text style={styles.contactBtnOutlineText}>Nhắn tin</Text>
              </Pressable>

              {driverPhone ? (
                <Pressable
                  onPress={callDriver}
                  style={styles.contactBtnPrimary}
                >
                  <Phone size={17} color="#FFFFFF" weight="fill" />
                  <Text style={styles.contactBtnPrimaryText}>Gọi tài xế</Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </View>

        {/* 4. Lộ trình Điểm đón & Điểm trả + Tóm tắt vé (đồng bộ 4 tổ hợp Đón/Trả & Trạm Xăng) */}
        <View style={styles.sectionCard}>
              <Text style={styles.sectionLabel}>Lộ trình của bạn</Text>

              <View style={styles.routeBlock}>
                <View style={styles.routeItem}>
                  <View style={styles.routeRail}>
                    <View style={styles.dotPickup} />
                    <View style={styles.routeConnector} />
                  </View>
                  <View style={styles.routeInfoCol}>
                    <View style={styles.routeHeaderRow}>
                      <View style={styles.routeCaptionWrap}>
                        <Text style={styles.routeCaption}>Điểm đón</Text>
                        {pickupParsed.isEnRoute && (
                          <View style={styles.enRoutePill}>
                            <Text style={styles.enRoutePillText}>
                              {pickupParsed.isGasStation
                                ? '⛽ Trạm xăng dọc tuyến'
                                : '📍 Đón dọc tuyến'}
                            </Text>
                          </View>
                        )}
                      </View>
                      {isPickedUp || isCompleted ? (
                        <View style={styles.pickedTag}>
                          <CheckCircle size={12} color="#059669" weight="fill" />
                          <Text style={styles.pickedTagText}>Đã đón</Text>
                        </View>
                      ) : (
                        <Text style={styles.routeTimeTag}>
                          {isActivelyWaitingPickup
                            ? `Đón ~${livePickupClockStr}`
                            : isFrozen
                            ? `Hẹn ${promisedTimeStr}`
                            : `Dự kiến ${promisedTimeStr}`}
                        </Text>
                      )}
                    </View>
                    <Text style={styles.routeAddress} numberOfLines={3}>
                      {pickupParsed.cleanAddress}
                    </Text>
                    {pickupParsed.walkNote && (
                      <Text style={styles.routeWalkNote}>
                        {pickupParsed.walkNote} ra điểm hẹn đúng giờ đón
                      </Text>
                    )}
                  </View>
                </View>

                <View style={styles.routeItem}>
                  <View style={styles.routeRail}>
                    <View style={styles.dotDropoff} />
                  </View>
                  <View style={[styles.routeInfoCol, { paddingBottom: 0 }]}>
                    <View style={styles.routeHeaderRow}>
                      <View style={styles.routeCaptionWrap}>
                        <Text style={styles.routeCaption}>Điểm trả</Text>
                        {dropoffParsed.isEnRoute && (
                          <View style={styles.enRoutePill}>
                            <Text style={styles.enRoutePillText}>
                              {dropoffParsed.isGasStation
                                ? '⛽ Trạm xăng dọc tuyến'
                                : '📍 Trả dọc tuyến'}
                            </Text>
                          </View>
                        )}
                      </View>
                      {isCompleted ? (
                        <View style={styles.pickedTag}>
                          <CheckCircle size={12} color="#059669" weight="fill" />
                          <Text style={styles.pickedTagText}>Đã trả</Text>
                        </View>
                      ) : isPickedUp && tracking.remainingSeconds > 0 ? (
                        <Text style={styles.routeTimeTag}>
                          Đến ~
                          {formatHHMM(
                            new Date(
                              Date.now() + tracking.remainingSeconds * 1000,
                            ).toISOString(),
                          )}
                        </Text>
                      ) : (
                        targetArrivalStr !== '--:--' && (
                          <Text style={styles.routeTimeNeutral}>
                            Cam kết đến {targetArrivalStr}
                          </Text>
                        )
                      )}
                    </View>
                    <Text style={styles.routeAddress} numberOfLines={3}>
                      {dropoffParsed.cleanAddress}
                    </Text>
                    {dropoffParsed.walkNote && (
                      <Text style={styles.routeWalkNote}>
                        {dropoffParsed.walkNote} từ điểm trả về điểm đến
                      </Text>
                    )}
                  </View>
                </View>
              </View>

              <View style={styles.ticketSummaryRow}>
                <View style={styles.seatsRow}>
                  <Users size={14} color="#64748B" weight="bold" />
                  <Text style={styles.seatsText}>
                    {booking.passengerCount || 1} ghế • {modeSummary.detailLabel}
                  </Text>
                </View>
                <Text style={styles.totalPrice}>
                  {Number(booking.totalPrice || 0).toLocaleString('vi-VN')} đ
                </Text>
              </View>
            </View>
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
    backgroundColor: SCREEN_BG,
  },
  headerGradient: {
    paddingHorizontal: Spacing.base,
    paddingBottom: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    shadowColor: '#005F73',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
  },
  headerCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: '#FFFFFF',
  },
  headerSub: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 2,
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
    paddingTop: 14,
    gap: 12,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  sectionLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  driverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  driverAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverInitial: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: '#1E293B',
  },
  driverNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  driverName: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#0F172A',
    flexShrink: 1,
  },
  vehicleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  vehicleText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#64748B',
    flexShrink: 1,
  },
  plateChip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#334155',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
    flexShrink: 0,
  },
  plateChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#0F172A',
    letterSpacing: 0.4,
  },
  contactButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  contactBtnOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  contactBtnOutlineText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#047857',
  },
  contactBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#059669',
  },
  contactBtnPrimaryText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  routeBlock: {
    gap: 2,
  },
  routeItem: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  routeRail: {
    width: 14,
    alignItems: 'center',
    paddingTop: 5,
  },
  dotPickup: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#059669',
    borderWidth: 2,
    borderColor: '#D1FAE5',
  },
  routeConnector: {
    width: 1.5,
    flex: 1,
    minHeight: 22,
    backgroundColor: '#CBD5E1',
    marginVertical: 3,
  },
  dotDropoff: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
    borderWidth: 2,
    borderColor: '#FEE2E2',
  },
  routeInfoCol: {
    flex: 1,
    paddingBottom: 12,
  },
  routeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  routeCaption: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#64748B',
  },
  routeCaptionWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  enRoutePill: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  enRoutePillText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#5B21B6',
  },
  routeWalkNote: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#6D28D9',
    marginTop: 3,
  },
  routeTimeTag: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#047857',
  },
  routeTimeNeutral: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#475569',
  },
  pickedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  pickedTagText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#059669',
  },
  routeAddress: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: '#0F172A',
    marginTop: 2,
    lineHeight: 19,
  },
  ticketSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  seatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  seatsText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#475569',
  },
  totalPrice: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: '#0F172A',
  },
});
