/**
 * SmartRide — Screen 3.14: Màn chi tiết chuyến đi & Pop-up Hướng dẫn Đặt Chuyến
 *
 * Chi tiết chuyến đi được chọn từ màn kết quả 3.13:
 * - Lộ trình đón/trả với ETA range cam kết chốt trước 2 tiếng
 * - Thông tin tài xế (avatar, tên, đánh giá, số chuyến, badge xác minh)
 * - Thông tin phương tiện (mẫu xe, biển số, tiện ích)
 * - Chính sách hành lý, hủy vé & quyền lợi hành khách
 * - Bảng tính chi phí rõ ràng theo số lượng ghế
 * - Nút "Đặt Ngay" duy nhất (theo chỉ thị: "Chỉ có nút đặt chuyến thôi")
 * - POP-UP HƯỚNG DẪN SAU KHI ĐẶT:
 *   + Hướng dẫn cam kết giờ đón trước 2 tiếng
 *   + Nút dẫn trực tiếp tới tab "Chuyến Đi" (/(passenger)/trips)
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeft,
  ShieldCheck,
  Star,
  MapPin,
  Clock,
  Car,
  Suitcase,
  CheckCircle,
  Info,
  CalendarCheck,
  Sparkle,
  ArrowRight,
  House,
  WarningCircle,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { format, parseISO } from 'date-fns';
import { vi } from 'date-fns/locale';

import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { tripService, TripSearchItem } from '@/services/tripService';

export default function TripDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    tripId: string;
    tripData: string;
    seats?: string;
  }>();

  const seatsCount = parseInt(params.seats || '1', 10);

  // Parse trip item passed from SearchResults
  let trip: TripSearchItem | null = null;
  try {
    if (params.tripData) {
      trip = JSON.parse(params.tripData);
    }
  } catch (e) {
    console.error('Failed to parse tripData', e);
  }

  // Booking state
  const [isBooking, setIsBooking] = useState<boolean>(false);
  const [bookingSuccessModal, setBookingSuccessModal] = useState<boolean>(false);
  const [bookingConflictModal, setBookingConflictModal] = useState<boolean>(false);
  const [conflictReasonText, setConflictReasonText] = useState<string>(
    'Rất tiếc, chuyến này không còn đủ điều kiện đón trả phù hợp với lộ trình của bạn. Vui lòng chọn chuyến khác.',
  );
  const [bookingId, setBookingId] = useState<string>('SR-8924');
  const [confirmedPickupWindow, setConfirmedPickupWindow] = useState<string | null>(null);

  if (!trip) {
    return (
      <View style={[styles.centerContainer, { paddingTop: insets.top }]}>
        <Text style={styles.errorText}>Không tìm thấy thông tin chuyến đi.</Text>
        <TouchableOpacity style={styles.backButtonSimple} onPress={() => router.back()}>
          <Text style={styles.backButtonText}>Quay lại</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const formatTime = (isoString?: string) => {
    if (!isoString) return '--:--';
    try {
      return format(parseISO(isoString), 'HH:mm');
    } catch {
      return '--:--';
    }
  };

  const safeFormatDate = (dateStr?: string, fmt = "EEEE, dd 'thg' MM") => {
    if (!dateStr) return '--';
    try {
      const d = parseISO(dateStr);
      return isNaN(d.getTime()) ? '--' : format(d, fmt, { locale: vi });
    } catch {
      return '--';
    }
  };

  const formatVND = (val: number) => val.toLocaleString('vi-VN') + ' đ';

  const pickupTime = formatTime(trip.pickup.eta);
  const dropoffTime = formatTime(trip.dropoff.eta);
  const pickupStart = trip.pickup.etaRange ? formatTime(trip.pickup.etaRange[0]) : pickupTime;
  const pickupEnd = trip.pickup.etaRange ? formatTime(trip.pickup.etaRange[1]) : pickupTime;
  const totalCost = trip.pricePerSeat * seatsCount;

  // Handle Đặt Ngay -> Gọi POST /api/v1/bookings (Dynamic Re-optimization + 100% AUTO_ACCEPT)
  const handleBookNow = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIsBooking(true);

    try {
      const res = await tripService.bookTrip({
        tripId: trip!.tripId,
        passengerCount: seatsCount,
        pickupAddress: trip!.pickup.address,
        pickupLat: trip!.pickup.lat,
        pickupLng: trip!.pickup.lng,
        dropoffAddress: trip!.dropoff.address,
        dropoffLat: trip!.dropoff.lat,
        dropoffLng: trip!.dropoff.lng,
      });

      const code =
        res.bookingCode || `SR-${String(res.bookingId || res.id).padStart(4, '0')}`;
      setBookingId(code);

      const winStart = res.pickupWindowStart || res.etaPickupRange?.[0];
      const winEnd = res.pickupWindowEnd || res.etaPickupRange?.[1];
      if (winStart && winEnd) {
        setConfirmedPickupWindow(`${formatTime(winStart)} - ${formatTime(winEnd)}`);
      } else {
        setConfirmedPickupWindow(`${pickupStart} - ${pickupEnd}`);
      }

      setIsBooking(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setBookingSuccessModal(true);
    } catch (err: any) {
      setIsBooking(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);

      const status = err?.response?.status;
      const errData = err?.response?.data;
      const backendMsg =
        errData?.message ||
        errData?.error?.message ||
        err?.message;

      if (status === 409 || status === 400) {
        setConflictReasonText(
          typeof backendMsg === 'string' && backendMsg.length > 0
            ? backendMsg
            : 'Rất tiếc, chuyến này không còn đủ điều kiện đón trả phù hợp với lộ trình của bạn. Vui lòng chọn chuyến khác.',
        );
        setBookingConflictModal(true);
      } else {
        Toast.show({
          type: 'error',
          text1: 'Đặt chuyến thất bại',
          text2:
            typeof backendMsg === 'string'
              ? backendMsg
              : 'Không thể đặt chỗ trên chuyến này. Vui lòng thử lại.',
        });
      }
    }
  };

  // Navigate to My Trips screen (Tab Chuyến Đi)
  const handleGoToMyTrips = () => {
    setBookingSuccessModal(false);
    Haptics.selectionAsync();
    router.replace('/(passenger)/trips');
  };

  // Navigate back to Home
  const handleGoHome = () => {
    setBookingSuccessModal(false);
    Haptics.selectionAsync();
    router.replace('/(passenger)/(home)');
  };

  return (
    <View style={styles.container}>
      {/* ─── Header ─── */}
      <View style={[styles.header, { paddingTop: insets.top + Spacing.xs }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <ArrowLeft size={22} color={Colors.neutral[800]} weight="bold" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Chi tiết chuyến đi</Text>
        <View style={styles.headerRightPlaceholder} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ─── Route & Timing Card ─── */}
        <View style={styles.sectionCard}>
          <View style={styles.routeHeaderRow}>
            <View style={styles.dateBadge}>
              <CalendarCheck size={14} color="#008055" weight="bold" />
              <Text style={styles.dateBadgeText}>
                {safeFormatDate(trip.pickup.eta, "EEEE, dd 'thg' MM")}
              </Text>
            </View>

            {trip.pickup.mode === 'DOOR_TO_DOOR' && (
              <View style={styles.doorToDoorBadge}>
                <MapPin size={12} color="#00695C" weight="fill" />
                <Text style={styles.doorToDoorBadgeText}>Đón tận nơi</Text>
              </View>
            )}
          </View>

          {/* Timeline Visual */}
          <View style={styles.timelineBox}>
            {/* Pickup Stop */}
            <View style={styles.timelineItem}>
              <View style={styles.markerContainer}>
                <View style={styles.markerPickup} />
                <View style={styles.timelineTrack} />
              </View>
              <View style={styles.timelineDetail}>
                <View style={styles.stopTimeRow}>
                  <Text style={styles.stopTime}>{pickupTime}</Text>
                  <View style={styles.etaRangeTag}>
                    <Text style={styles.etaRangeTagText}>
                      Khung đón: {pickupStart} - {pickupEnd}
                    </Text>
                  </View>
                </View>
                <Text style={styles.stopAddress}>{trip.pickup.address}</Text>
              </View>
            </View>

            {/* In-Vehicle Highway Segment */}
            <View style={styles.highwaySegment}>
              <View style={styles.highwayIndicator} />
              <View style={styles.highwayInfo}>
                <Clock size={14} color={Colors.neutral[500]} weight="bold" />
                <Text style={styles.highwayText}>
                  {(() => {
                    const hours = Math.floor(trip.inVehicleMin / 60);
                    const mins = trip.inVehicleMin % 60;
                    const durationText =
                      mins === 0
                        ? `~${hours} tiếng`
                        : hours > 0
                        ? `~${hours} tiếng ${mins} phút`
                        : `~${mins} phút`;
                    return `Thời gian trên xe: ${durationText} (Tuyến thẳng cao tốc)`;
                  })()}
                </Text>
              </View>
            </View>

            {/* Dropoff Stop */}
            <View style={styles.timelineItem}>
              <View style={styles.markerContainer}>
                <View style={styles.markerDropoff} />
              </View>
              <View style={styles.timelineDetail}>
                <Text style={styles.stopTime}>{dropoffTime}</Text>
                <Text style={styles.stopAddress}>{trip.dropoff.address}</Text>
              </View>
            </View>
          </View>

          {/* 24-Hour Freeze & Target Arrival Guarantee Alert Box (R2/R3) */}
          <View style={styles.freezeNoticeBox}>
            <Info size={18} color="#008055" weight="fill" />
            <View style={styles.freezeNoticeTextWrapper}>
              <Text style={styles.freezeNoticeTitle}>Cam kết giờ đến đích & Chốt lịch trước 24h</Text>
              <Text style={styles.freezeNoticeBody}>
                Hệ thống bảo đảm giờ đến đích cam kết của tài xế. Khung giờ đón chính xác của bạn sẽ được tự động chốt và thông báo trước chuyến đi 24 giờ (Freeze Period).
              </Text>
            </View>
          </View>
        </View>

        {/* ─── Driver & Vehicle Card ─── */}
        <View style={styles.sectionCard}>
          <Text style={styles.cardHeading}>Tài xế & Phương tiện</Text>

          <View style={styles.driverProfileRow}>
            <Image
              source={{
                uri:
                  trip.driver.avatarUrl ||
                  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
              }}
              style={styles.driverBigAvatar}
            />
            <View style={styles.driverMainInfo}>
              <View style={styles.driverNameLine}>
                <Text style={styles.driverBigName}>{trip.driver.name}</Text>
                {trip.driver.verified && (
                  <ShieldCheck size={18} color={BRAND_COLOR} weight="fill" />
                )}
              </View>
              <View style={styles.driverRatingPills}>
                <View style={styles.starBadge}>
                  <Star size={13} color="#FFB300" weight="fill" />
                  <Text style={styles.starText}>{(trip.driver?.rating ?? 5.0).toFixed(1)}</Text>
                </View>
                <Text style={styles.tripsCompletedText}>
                  {trip.driver.totalTrips} chuyến thành công
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.vehicleSpecBox}>
            <Car size={20} color={BRAND_COLOR} weight="duotone" />
            <View style={styles.vehicleSpecInfo}>
              <Text style={styles.vehicleModel}>{trip.vehicle.model}</Text>
              <Text style={styles.vehiclePlate}>Biển số: {trip.vehicle.licensePlate}</Text>
            </View>
            <View style={styles.seatsLeftTag}>
              <Text style={styles.seatsLeftTagText}>
                Còn {trip.vehicle.availableSeats} chỗ
              </Text>
            </View>
          </View>
        </View>

        {/* ─── Amenities & Policies ─── */}
        <View style={styles.sectionCard}>
          <Text style={styles.cardHeading}>Chính sách chuyến đi</Text>

          <View style={styles.policyRow}>
            <Suitcase size={18} color="#FF9800" weight="bold" />
            <View style={styles.policyTextWrapper}>
              <Text style={styles.policyTitle}>Hành lý mang theo</Text>
              <Text style={styles.policyDesc}>
                1 kiện hành lý xách tay + 1 vali cỡ trung (dưới 20kg).
              </Text>
            </View>
          </View>

          <View style={styles.policyRow}>
            <CheckCircle size={18} color="#4CAF50" weight="bold" />
            <View style={styles.policyTextWrapper}>
              <Text style={styles.policyTitle}>Chính sách hoàn hủy minh bạch</Text>
              <Text style={styles.policyDesc}>
                Hoàn 100% khi hủy trước giờ khởi hành trên 2 tiếng; hoàn 50% trong vòng 2 tiếng trước chuyến.
              </Text>
            </View>
          </View>

          <View style={styles.policyRow}>
            <Sparkle size={18} color={BRAND_COLOR} weight="bold" />
            <View style={styles.policyTextWrapper}>
              <Text style={styles.policyTitle}>Phương thức xác nhận</Text>
              <Text style={styles.policyDesc}>
                Xác nhận ngay lập tức (Instant Booking), không cần chờ tài xế duyệt.
              </Text>
            </View>
          </View>
        </View>

        {/* ─── Fare Breakdown ─── */}
        <View style={styles.sectionCard}>
          <Text style={styles.cardHeading}>Chi tiết giá vé</Text>

          <View style={styles.fareRow}>
            <Text style={styles.fareLabel}>Giá mỗi ghế</Text>
            <Text style={styles.fareValue}>{formatVND(trip.pricePerSeat)}</Text>
          </View>

          <View style={styles.fareRow}>
            <Text style={styles.fareLabel}>Số lượng hành khách</Text>
            <Text style={styles.fareValue}>{seatsCount} người</Text>
          </View>

          <View style={styles.fareRow}>
            <Text style={styles.fareLabel}>Phí nền tảng SmartRide</Text>
            <Text style={[styles.fareValue, { color: '#008055' }]}>Miễn phí</Text>
          </View>

          <View style={styles.fareDivider} />

          <View style={styles.totalFareRow}>
            <Text style={styles.totalFareLabel}>Tổng thanh toán</Text>
            <Text style={styles.totalFareValue}>{formatVND(totalCost)}</Text>
          </View>
        </View>

        <View style={{ height: 110 + insets.bottom }} />
      </ScrollView>

      {/* ─── Bottom Bar with "Đặt Ngay" Button ─── */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View style={styles.bottomPriceBox}>
          <Text style={styles.bottomPriceLabel}>Tổng tiền ({seatsCount} ghế)</Text>
          <Text style={styles.bottomPriceValue}>{formatVND(totalCost)}</Text>
        </View>

        <TouchableOpacity
          style={styles.bookNowBtn}
          onPress={handleBookNow}
          disabled={isBooking}
          activeOpacity={0.88}
        >
          <LinearGradient
            colors={['#00C48C', '#008F63']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.bookNowGradient}
          >
            {isBooking ? (
              <View style={styles.bookingLoadingRow}>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.bookNowLoadingText}>Đang kiểm tra khả dụng...</Text>
              </View>
            ) : (
              <>
                <Text style={styles.bookNowBtnText}>Đặt Ngay</Text>
                <ArrowRight size={18} color="#FFFFFF" weight="bold" />
              </>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {/* ─── Success Modal with Navigation to "Chuyến Đi" ─── */}
      <Modal
        visible={bookingSuccessModal}
        transparent
        animationType="fade"
        onRequestClose={() => setBookingSuccessModal(false)}
      >
        <View style={styles.successModalOverlay}>
          <View style={styles.successModalCard}>
            {/* Animated / Celebratory Check Icon */}
            <View style={styles.successIconCircle}>
              <CheckCircle size={54} color="#00B37D" weight="fill" />
            </View>

            <Text style={styles.successTitle}>Đặt Chuyến Thành Công!</Text>
            <Text style={styles.bookingCodeText}>Mã đặt vé: {bookingId}</Text>

            <View style={styles.etaWindowBanner}>
              <Clock size={16} color="#008055" weight="bold" />
              <Text style={styles.etaWindowBannerText}>
                Khoảng đón dự kiến: {confirmedPickupWindow || `${pickupStart} - ${pickupEnd}`}
              </Text>
            </View>

            {/* Instructions box */}
            <View style={styles.instructionCard}>
              <View style={styles.instructionStep}>
                <Text style={styles.stepNum}>1</Text>
                <Text style={styles.stepText}>
                  Vé của bạn đã được <Text style={{ fontWeight: 'bold', color: '#008055' }}>xác nhận tự động (AUTO_ACCEPT)</Text> với tài xế <Text style={{ fontWeight: 'bold' }}>{trip.driver.name}</Text>.
                </Text>
              </View>

              <View style={styles.instructionStep}>
                <Text style={styles.stepNum}>2</Text>
                <Text style={styles.stepText}>
                  <Text style={{ fontWeight: 'bold', color: '#008055' }}>Cam kết chốt giờ trước 24h:</Text> Hệ thống bảo đảm giờ đến đích cam kết và thông báo khoảng thời gian đón cụ thể vào mục Thông Báo trước chuyến đi 24 tiếng.
                </Text>
              </View>

              <View style={styles.instructionStep}>
                <Text style={styles.stepNum}>3</Text>
                <Text style={styles.stepText}>
                  Bạn có thể theo dõi hành trình và liên hệ tài xế bất kỳ lúc nào tại mục <Text style={{ fontWeight: 'bold' }}>"Chuyến Đi Của Tôi"</Text>.
                </Text>
              </View>
            </View>

            {/* Action Buttons */}
            <TouchableOpacity
              style={styles.modalPrimaryBtn}
              onPress={handleGoToMyTrips}
              activeOpacity={0.88}
            >
              <LinearGradient
                colors={['#00B37D', '#007A55']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.modalPrimaryGradient}
              >
                <Text style={styles.modalPrimaryBtnText}>Xem vé tại Chuyến Đi Của Tôi</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalSecondaryBtn}
              onPress={handleGoHome}
              activeOpacity={0.7}
            >
              <House size={18} color={Colors.neutral[600]} weight="bold" />
              <Text style={styles.modalSecondaryBtnText}>Về Trang Chủ</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ─── Conflict / 409 TRIP_NOT_FEASIBLE Warning Modal ─── */}
      <Modal
        visible={bookingConflictModal}
        transparent
        animationType="fade"
        onRequestClose={() => setBookingConflictModal(false)}
      >
        <View style={styles.successModalOverlay}>
          <View style={styles.successModalCard}>
            <View style={styles.conflictIconCircle}>
              <WarningCircle size={54} color="#EF4444" weight="fill" />
            </View>

            <Text style={styles.successTitle}>Chuyến Không Còn Khả Dụng</Text>
            <Text style={styles.conflictBodyText}>{conflictReasonText}</Text>

            <TouchableOpacity
              style={styles.modalPrimaryBtn}
              onPress={() => {
                setBookingConflictModal(false);
                router.back();
              }}
              activeOpacity={0.88}
            >
              <LinearGradient
                colors={['#00B37D', '#007A55']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.modalPrimaryGradient}
              >
                <Text style={styles.modalPrimaryBtnText}>Quay về danh sách tìm kiếm</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalSecondaryBtn}
              onPress={() => setBookingConflictModal(false)}
              activeOpacity={0.7}
            >
              <Text style={styles.modalSecondaryBtnText}>Đóng</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F8F6',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  errorText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[600],
  },
  backButtonSimple: {
    marginTop: Spacing.md,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: BRAND_COLOR,
    borderRadius: 8,
  },
  backButtonText: {
    color: '#FFFFFF',
    fontFamily: FontFamily.bold,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EBEBEB',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.neutral[900],
  },
  headerRightPlaceholder: {
    width: 38,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#E8EFEA',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeading: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[900],
    marginBottom: Spacing.sm,
  },
  routeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  dateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  dateBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: '#008055',
  },
  doorToDoorBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E0F2F1',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  doorToDoorBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: '#00695C',
  },
  timelineBox: {
    paddingLeft: Spacing.xs,
  },
  timelineItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  markerContainer: {
    alignItems: 'center',
    width: 20,
    marginRight: Spacing.sm,
  },
  markerPickup: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: BRAND_COLOR,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  timelineTrack: {
    width: 2,
    height: 60,
    backgroundColor: '#C8E6D9',
    marginVertical: 2,
  },
  markerDropoff: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FF5252',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  timelineDetail: {
    flex: 1,
    paddingBottom: Spacing.sm,
  },
  stopTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stopTime: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: Colors.neutral[900],
  },
  etaRangeTag: {
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  etaRangeTagText: {
    fontFamily: FontFamily.medium,
    fontSize: 10,
    color: '#2E7D32',
  },
  stopAddress: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
    marginTop: 2,
  },
  highwaySegment: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7FAF8',
    padding: 8,
    borderRadius: 8,
    marginVertical: 4,
    marginLeft: 28,
  },
  highwayIndicator: {
    width: 3,
    height: 16,
    backgroundColor: BRAND_COLOR,
    borderRadius: 1.5,
    marginRight: 8,
  },
  highwayInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  highwayText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[600],
  },
  freezeNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#E8F5E9',
    padding: Spacing.sm,
    borderRadius: 12,
    marginTop: Spacing.sm,
    gap: Spacing.xs,
    borderWidth: 1,
    borderColor: '#C8E6C9',
  },
  freezeNoticeTextWrapper: {
    flex: 1,
  },
  freezeNoticeTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.caption,
    color: '#2E7D32',
  },
  freezeNoticeBody: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: '#1B5E20',
    marginTop: 1,
    lineHeight: 16,
  },
  driverProfileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  driverBigAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#E0E0E0',
  },
  driverMainInfo: {
    marginLeft: Spacing.sm,
    flex: 1,
  },
  driverNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  driverBigName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[900],
  },
  driverRatingPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  starBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF8E1',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 3,
  },
  starText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#FF8F00',
  },
  tripsCompletedText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  vehicleSpecBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAF9',
    padding: Spacing.sm,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E8F0EC',
  },
  vehicleSpecInfo: {
    flex: 1,
    marginLeft: Spacing.sm,
  },
  vehicleModel: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
  },
  vehiclePlate: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  seatsLeftTag: {
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  seatsLeftTagText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#008055',
  },
  policyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  policyTextWrapper: {
    flex: 1,
  },
  policyTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
  },
  policyDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
    marginTop: 1,
  },
  fareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  fareLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
  fareValue: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
  },
  fareDivider: {
    height: 1,
    backgroundColor: '#EEEEEE',
    marginVertical: Spacing.xs,
  },
  totalFareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  totalFareLabel: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[900],
  },
  totalFareValue: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: '#FF6D00',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 50,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EBEBEB',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 8,
  },
  bottomPriceBox: {
    flex: 1,
  },
  bottomPriceLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  bottomPriceValue: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: '#FF6D00',
  },
  bookNowBtn: {
    borderRadius: 14,
    overflow: 'hidden',
    minWidth: 150,
  },
  bookNowGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    gap: 6,
  },
  bookNowBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: '#FFFFFF',
  },
  bookingLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bookNowLoadingText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: '#FFFFFF',
  },
  etaWindowBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E6F9F2',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    marginBottom: Spacing.md,
  },
  etaWindowBannerText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: '#008055',
  },
  conflictIconCircle: {
    marginBottom: Spacing.sm,
    backgroundColor: '#FEF2F2',
    padding: 10,
    borderRadius: 40,
  },
  conflictBodyText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
    textAlign: 'center',
    lineHeight: 21,
    marginTop: Spacing.xs,
    marginBottom: Spacing.lg,
  },
  successModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  successModalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: Spacing.xl,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  successIconCircle: {
    marginBottom: Spacing.sm,
  },
  successTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    color: Colors.neutral[900],
    textAlign: 'center',
  },
  bookingCodeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: BRAND_COLOR,
    marginTop: 4,
    marginBottom: Spacing.md,
  },
  instructionCard: {
    width: '100%',
    backgroundColor: '#F8FAF9',
    borderRadius: 16,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#E8F0EC',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  instructionStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.xs,
  },
  stepNum: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: BRAND_COLOR,
    color: '#FFFFFF',
    fontFamily: FontFamily.bold,
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 20,
  },
  stepText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[700],
    lineHeight: 19,
  },
  modalPrimaryBtn: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: Spacing.sm,
  },
  modalPrimaryGradient: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: '#FFFFFF',
  },
  modalSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  modalSecondaryBtnText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
});
