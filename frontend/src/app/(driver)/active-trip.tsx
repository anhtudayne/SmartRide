/**
 * SmartRide — Active Trip Execution Screen (Hành trình chuyến xe đang chạy)
 *
 * Màn hình trung tâm điều khiển hành trình theo thời gian thực dành cho Tài xế đối tác:
 * - Khớp 100% Class Diagram & Luồng nghiệp vụ:
 *   + Driver.startTrip() -> Kích hoạt GPS tracking & trạng thái IN_PROGRESS
 *   + Driver.updateLocation() -> Mô phỏng vị trí GPS, tốc độ xe, ETA
 *   + Driver.confirmPickup() -> Xác nhận đón từng khách lên xe
 *   + Driver.confirmDropoff() -> Xác nhận trả khách tại điểm đến
 *   + Trip.complete() -> Hoàn thành toàn bộ chuyến, tổng kết & cộng tiền vào DriverWallet
 * - Giao diện HUD dẫn đường hiện đại: Tốc độ hiện tại, chỉ dẫn rẽ kế tiếp, ETA
 * - Bản đồ lộ trình thông minh & Waypoints đón/trả
 * - Thẻ tác vụ kế tiếp (Gọi điện, nhắn tin, xác nhận đón/trả)
 * - Tác vụ khẩn cấp SOS & Báo trễ hành trình
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  Alert,
  Modal,
  Linking,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown, FadeInUp, FadeIn } from 'react-native-reanimated';
import {
  NavigationArrow,
  Phone,
  ChatCircle,
  CheckCircle,
  MapPin,
  Clock,
  WarningCircle,
  Users,
  Compass,
  ArrowRight,
  ShieldWarning,
  Sparkle,
  X,
  CaretDown,
  CaretUp,
  Car,
  ArrowsOutLineHorizontal,
  HandWaving,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius, IconSize } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';

interface WaypointStop {
  id: string;
  type: 'START' | 'PICKUP' | 'REST' | 'DROPOFF' | 'FINISH';
  passengerName?: string;
  seats?: number;
  phone?: string;
  address: string;
  plannedTime: string;
  status: 'COMPLETED' | 'ACTIVE' | 'PENDING';
}

const INITIAL_WAYPOINTS: WaypointStop[] = [
  {
    id: 'wp-1',
    type: 'START',
    address: 'Bến xe Miền Đông mới, TP.HCM',
    plannedTime: '18:30',
    status: 'COMPLETED',
  },
  {
    id: 'wp-2',
    type: 'PICKUP',
    passengerName: 'Hoàng Yến',
    seats: 2,
    phone: '0901234567',
    address: 'Vinhomes Central Park, Bình Thạnh',
    plannedTime: '18:50',
    status: 'COMPLETED',
  },
  {
    id: 'wp-3',
    type: 'PICKUP',
    passengerName: 'Minh Tuấn',
    seats: 2,
    phone: '0907654321',
    address: 'Khu Công Nghệ Cao / Suối Tiên, Thủ Đức',
    plannedTime: '19:15',
    status: 'ACTIVE',
  },
  {
    id: 'wp-4',
    type: 'REST',
    address: 'Trạm dừng nghỉ Cao tốc Dầu Giây (15 phút)',
    plannedTime: '20:10',
    status: 'PENDING',
  },
  {
    id: 'wp-5',
    type: 'DROPOFF',
    passengerName: 'Minh Tuấn',
    seats: 2,
    phone: '0907654321',
    address: 'Hồ Tuyền Lâm, Phường 3, Đà Lạt',
    plannedTime: '23:30',
    status: 'PENDING',
  },
  {
    id: 'wp-6',
    type: 'DROPOFF',
    passengerName: 'Hoàng Yến',
    seats: 2,
    phone: '0901234567',
    address: 'Chợ Đà Lạt / Bến xe Liên tỉnh',
    plannedTime: '23:55',
    status: 'PENDING',
  },
];

export default function ActiveTripScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // Navigation simulation states
  const [speed, setSpeed] = useState(68);
  const [distanceRemaining, setDistanceRemaining] = useState(245);
  const [waypoints, setWaypoints] = useState<WaypointStop[]>(INITIAL_WAYPOINTS);
  const [isTimelineExpanded, setIsTimelineExpanded] = useState(false);

  // Modals
  const [confirmModalWaypoint, setConfirmModalWaypoint] = useState<WaypointStop | null>(null);
  const [showSummaryModal, setShowSummaryModal] = useState(false);

  // Current active waypoint
  const currentActiveWaypoint = waypoints.find((w) => w.status === 'ACTIVE') || (waypoints.length > 0 ? waypoints[waypoints.length - 1] : undefined);

  // Simulated GPS speed fluctuation
  useEffect(() => {
    const interval = setInterval(() => {
      setSpeed((prev) => {
        const delta = Math.floor(Math.random() * 5) - 2;
        const next = prev + delta;
        return next > 75 ? 72 : next < 55 ? 58 : next;
      });
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  // Handle phone call
  const handleCallPassenger = (phone?: string) => {
    if (!phone) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert('Gọi cho hành khách', `Liên hệ số điện thoại ${phone}?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Gọi ngay',
        onPress: () => {
          Linking.openURL(`tel:${phone}`);
        },
      },
    ]);
  };

  // Handle in-app chat
  const handleChatPassenger = (name?: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Toast.show({
      type: 'info',
      text1: `Tin nhắn nhanh với ${name || 'Hành khách'}`,
      text2: 'Đang mở cửa sổ nhắn tin trên lộ trình di chuyển...',
    });
  };

  // Class diagram: confirmPickup() or confirmDropoff()
  const handleOpenActionModal = (wp: WaypointStop) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setConfirmModalWaypoint(wp);
  };

  const handleConfirmStopAction = () => {
    if (!confirmModalWaypoint) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    const isPickup = confirmModalWaypoint.type === 'PICKUP';
    const passengerName = confirmModalWaypoint.passengerName || 'Khách hàng';

    // Update waypoint statuses
    setWaypoints((prev) => {
      const idx = prev.findIndex((w) => w.id === confirmModalWaypoint.id);
      if (idx === -1) return prev;

      const next = [...prev];
      next[idx] = { ...next[idx], status: 'COMPLETED' };

      // Make next pending stop active
      const nextPendingIdx = next.findIndex((w, i) => i > idx && w.status === 'PENDING');
      if (nextPendingIdx !== -1) {
        next[nextPendingIdx] = { ...next[nextPendingIdx], status: 'ACTIVE' };
      }

      return next;
    });

    const isLastStop = confirmModalWaypoint.id === 'wp-6';

    setConfirmModalWaypoint(null);

    Toast.show({
      type: 'success',
      text1: isPickup ? 'Xác nhận đón khách thành công! ✓' : 'Đã trả khách an toàn! ✓',
      text2: isPickup
        ? `${passengerName} và hành lý đã lên xe an toàn`
        : `Đã hoàn tất điểm trả của ${passengerName}`,
    });

    if (isLastStop) {
      setTimeout(() => {
        setShowSummaryModal(true);
      }, 600);
    }
  };

  // SOS Emergency
  const handleSOS = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(
      'Cảnh báo Khẩn cấp SOS 🚨',
      'Bạn đang gặp sự cố trên đường? Hệ thống sẽ kết nối ngay tới Trung tâm Cứu hộ SmartRide và Đội hỗ trợ giao thông cao tốc.',
      [
        { text: 'Đóng', style: 'cancel' },
        {
          text: 'Gọi Cứu Hộ 115 / Tổng Đài',
          style: 'destructive',
          onPress: () => {
            Linking.openURL('tel:19006868');
          },
        },
      ]
    );
  };

  // Broadcast delay notice to passengers
  const handleBroadcastDelay = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Gửi thông báo trễ giờ',
      'Bạn muốn gửi thông báo cập nhật tình hình kẹt xe/thời tiết đến tất cả hành khách trên chuyến?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Gửi chậm 15 phút',
          onPress: () => {
            Toast.show({
              type: 'info',
              text1: 'Đã gửi thông báo trễ 15p',
              text2: 'Tất cả hành khách đã nhận được cập nhật ETA mới qua ứng dụng.',
            });
          },
        },
      ]
    );
  };

  // Complete Trip (Trip.complete())
  const handleCompleteTrip = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setShowSummaryModal(true);
  };

  // Exit navigation confirm
  const handleBack = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert(
      'Thoát màn hình hành trình?',
      'Chuyến xe vẫn sẽ tiếp tục chạy ngầm trong hệ thống. Bạn có thể quay lại bất kỳ lúc nào từ màn hình Quản lý Chuyến xe.',
      [
        { text: 'Ở lại', style: 'cancel' },
        {
          text: 'Rời khỏi',
          style: 'default',
          onPress: () => router.back(),
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      {/* ─── Top HUD Flight/Drive Deck ─── */}
      <View style={[styles.hudContainer, { paddingTop: Math.max(insets.top, 14) }]}>
        <View style={styles.hudTopRow}>
          {/* Back button */}
          <Pressable onPress={handleBack} style={styles.hudIconBtn}>
            <X size={IconSize.sm} color="#FFFFFF" weight="bold" />
          </Pressable>

          {/* Live Speed & Status Badge */}
          <View style={styles.speedBadge}>
            <View style={styles.livePulseDot} />
            <Text style={styles.liveStatusText}>ĐANG CHẠY</Text>
            <Text style={styles.speedValue}>{speed} km/h</Text>
          </View>

          {/* Map External Link */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              Toast.show({
                type: 'info',
                text1: 'Mở Google Maps dẫn đường',
                text2: 'Đang đồng bộ tọa độ lộ trình sang Google Maps / Apple Maps...',
              });
            }}
            style={styles.hudIconBtn}
          >
            <Compass size={IconSize.sm} color="#FFFFFF" weight="bold" />
          </Pressable>
        </View>

        {/* Turn Direction Banner */}
        <View style={styles.navInstructionBox}>
          <View style={styles.turnArrowBox}>
            <NavigationArrow size={26} color="#FFFFFF" weight="fill" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.turnDistance}>Sau 450 m nữa</Text>
            <Text style={styles.turnRoadName} numberOfLines={1}>
              Đi tiếp vào Cao tốc TP.HCM - Long Thành - Dầu Giây (CT01)
            </Text>
          </View>
          <View style={styles.etaBox}>
            <Text style={styles.etaTime}>19:15</Text>
            <Text style={styles.etaRemaining}>8.2 km</Text>
          </View>
        </View>
      </View>

      {/* ─── Simulated Route Vector Map ─── */}
      <View style={styles.mapArea}>
        {/* Background stylized grid */}
        <LinearGradient
          colors={['#101524', '#171E33', '#1A233A']}
          style={StyleSheet.absoluteFill}
        />

        {/* Simulated highway route lines */}
        <View style={styles.highwayLineGlow} />
        <View style={styles.highwayLine} />

        {/* Start Point Marker */}
        <View style={[styles.mapMarker, { top: '15%', left: '18%' }]}>
          <View style={[styles.markerDot, { backgroundColor: Colors.neutral[400] }]} />
          <Text style={styles.markerLabel}>Bến xe MĐ</Text>
        </View>

        {/* Pickup 1 (Completed) */}
        <View style={[styles.mapMarker, { top: '30%', left: '32%' }]}>
          <View style={[styles.markerDot, { backgroundColor: BRAND_COLOR }]}>
            <CheckCircle size={10} color="#FFFFFF" weight="bold" />
          </View>
          <Text style={styles.markerLabel}>Hoàng Yến (2)</Text>
        </View>

        {/* Current Vehicle Position (Pulsating) */}
        <View style={[styles.vehicleMarker, { top: '46%', left: '48%' }]}>
          <View style={styles.vehiclePulseRing} />
          <View style={styles.vehicleIconCircle}>
            <Car size={16} color="#FFFFFF" weight="fill" />
          </View>
          <View style={styles.vehicleTag}>
            <Text style={styles.vehicleTagText}>43A-12345</Text>
          </View>
        </View>

        {/* Next Stop Waypoint (Active) */}
        <View style={[styles.mapMarker, { top: '60%', left: '62%' }]}>
          <View style={[styles.markerDotActive, { backgroundColor: '#F59E0B' }]}>
            <MapPin size={14} color="#FFFFFF" weight="fill" />
          </View>
          <View style={styles.activeMarkerCallout}>
            <Text style={styles.activeMarkerTitle}>Trạm đón kế tiếp</Text>
            <Text style={styles.activeMarkerSub}>Minh Tuấn (2 người)</Text>
          </View>
        </View>

        {/* Destination (Finish) */}
        <View style={[styles.mapMarker, { top: '82%', left: '80%' }]}>
          <View style={[styles.markerDot, { backgroundColor: Colors.error.main }]}>
            <MapPin size={12} color="#FFFFFF" weight="fill" />
          </View>
          <Text style={styles.markerLabel}>Đà Lạt</Text>
        </View>

        {/* Map Floating Controls */}
        <View style={styles.mapControlsRow}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              Toast.show({ type: 'info', text1: 'Đã căn giữa vị trí xe của bạn' });
            }}
            style={styles.mapControlBtn}
          >
            <NavigationArrow size={IconSize.sm} color={BRAND_COLOR} weight="bold" />
          </Pressable>
        </View>
      </View>

      {/* ─── Bottom Active Mission Sheet ─── */}
      <View style={[styles.bottomSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {/* Next Waypoint Target Card */}
        <Animated.View entering={FadeInUp.duration(350)}>
          {currentActiveWaypoint ? (
            <View style={styles.targetCard}>
              <View style={styles.targetHeaderRow}>
                <View style={styles.targetTypeBadge}>
                  {currentActiveWaypoint?.type === 'PICKUP' ? (
                    <>
                      <Users size={14} color={BRAND_COLOR} weight="bold" />
                      <Text style={styles.targetTypeText}>ĐIỂM ĐÓN KHÁCH KẾ TIẾP</Text>
                    </>
                  ) : currentActiveWaypoint?.type === 'DROPOFF' ? (
                    <>
                      <MapPin size={14} color={Colors.error.main} weight="bold" />
                      <Text style={[styles.targetTypeText, { color: Colors.error.main }]}>
                        ĐIỂM TRẢ KHÁCH KẾ TIẾP
                      </Text>
                    </>
                  ) : (
                    <>
                      <Clock size={14} color="#F59E0B" weight="bold" />
                      <Text style={[styles.targetTypeText, { color: '#F59E0B' }]}>
                        TRẠM DỪNG NGHỈ
                      </Text>
                    </>
                  )}
                </View>

                <Text style={styles.targetTimeEst}>ETA: {currentActiveWaypoint?.plannedTime || '--:--'}</Text>
              </View>

              {/* Passenger Info & Address */}
              <View style={styles.passengerRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.passengerName}>
                    {currentActiveWaypoint?.passengerName || 'Trạm nghỉ chân'}
                    {currentActiveWaypoint?.seats ? ` (${currentActiveWaypoint.seats} ghế)` : ''}
                  </Text>
                  <Text style={styles.passengerAddress} numberOfLines={2}>
                    {currentActiveWaypoint?.address || 'Chưa có thông tin địa chỉ'}
                  </Text>
                </View>

                {/* Action Buttons: Phone & Chat */}
                {currentActiveWaypoint?.phone && (
                  <View style={styles.commActionsRow}>
                    <Pressable
                      onPress={() => handleCallPassenger(currentActiveWaypoint.phone)}
                      style={styles.commBtn}
                    >
                      <Phone size={18} color={BRAND_COLOR} weight="bold" />
                    </Pressable>
                    <Pressable
                      onPress={() => handleChatPassenger(currentActiveWaypoint.passengerName)}
                      style={styles.commBtn}
                    >
                      <ChatCircle size={18} color="#2563EB" weight="bold" />
                    </Pressable>
                  </View>
                )}
              </View>

              {/* Main Action Button (Confirm Pickup / Confirm Dropoff) */}
              <Pressable
                onPress={() => handleOpenActionModal(currentActiveWaypoint)}
                style={styles.confirmActionButton}
              >
                <CheckCircle size={20} color="#FFFFFF" weight="bold" />
                <Text style={styles.confirmActionText}>
                  {currentActiveWaypoint?.type === 'PICKUP'
                    ? 'Xác nhận đã đón khách lên xe'
                    : currentActiveWaypoint?.type === 'DROPOFF'
                    ? 'Xác nhận đã trả khách tới nơi'
                    : 'Xác nhận tiếp tục lộ trình'}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.targetCard}>
              <View style={styles.targetHeaderRow}>
                <View style={styles.targetTypeBadge}>
                  <CheckCircle size={14} color={BRAND_COLOR} weight="bold" />
                  <Text style={styles.targetTypeText}>CHUYẾN ĐI ĐÃ HOÀN TẤT</Text>
                </View>
              </View>
              <Text style={styles.passengerAddress}>
                Đã đón trả tất cả các điểm trên lộ trình hoặc không có điểm dừng nào.
              </Text>
            </View>
          )}
        </Animated.View>

        {/* Expandable Itinerary Waypoint Timeline */}
        <View style={styles.timelineToggleRow}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setIsTimelineExpanded(!isTimelineExpanded);
            }}
            style={styles.timelineToggleBtn}
          >
            <Text style={styles.timelineToggleText}>
              Danh sách toàn bộ điểm dừng ({waypoints.length} trạm)
            </Text>
            {isTimelineExpanded ? (
              <CaretUp size={16} color={Colors.neutral[600]} weight="bold" />
            ) : (
              <CaretDown size={16} color={Colors.neutral[600]} weight="bold" />
            )}
          </Pressable>
        </View>

        {isTimelineExpanded && (
          <ScrollView style={styles.expandedTimeline} showsVerticalScrollIndicator={false}>
            {waypoints.map((wp, idx) => {
              const isCompleted = wp.status === 'COMPLETED';
              const isActive = wp.status === 'ACTIVE';

              return (
                <View key={wp.id} style={styles.timelineItemRow}>
                  {/* Timeline bullet & line */}
                  <View style={styles.timelineTrack}>
                    <View
                      style={[
                        styles.timelineBullet,
                        isCompleted && styles.timelineBulletDone,
                        isActive && styles.timelineBulletActive,
                      ]}
                    >
                      {isCompleted ? (
                        <CheckCircle size={12} color="#FFFFFF" weight="bold" />
                      ) : (
                        <View style={styles.timelineInnerDot} />
                      )}
                    </View>
                    {idx < waypoints.length - 1 && (
                      <View
                        style={[
                          styles.timelineLine,
                          isCompleted && styles.timelineLineDone,
                        ]}
                      />
                    )}
                  </View>

                  {/* Waypoint Content */}
                  <View style={styles.timelineContentBox}>
                    <View style={styles.timelineTitleRow}>
                      <Text
                        style={[
                          styles.timelineTitle,
                          isActive && { color: BRAND_COLOR, fontFamily: FontFamily.bold },
                        ]}
                      >
                        {wp.type === 'PICKUP'
                          ? `Đón: ${wp.passengerName} (${wp.seats} chỗ)`
                          : wp.type === 'DROPOFF'
                          ? `Trả: ${wp.passengerName}`
                          : wp.address}
                      </Text>
                      <Text style={styles.timelineTime}>{wp.plannedTime}</Text>
                    </View>
                    <Text style={styles.timelineAddress} numberOfLines={1}>
                      {wp.address}
                    </Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}

        {/* Bottom Utility Bar: SOS + Báo trễ + Hoàn thành */}
        <View style={styles.bottomUtilitiesRow}>
          {/* SOS Emergency */}
          <Pressable onPress={handleSOS} style={styles.sosBtn}>
            <ShieldWarning size={18} color={Colors.error.main} weight="fill" />
            <Text style={styles.sosText}>SOS</Text>
          </Pressable>

          {/* Delay Broadcast */}
          <Pressable onPress={handleBroadcastDelay} style={styles.delayBtn}>
            <Clock size={16} color={Colors.neutral[700]} weight="bold" />
            <Text style={styles.delayText}>Báo trễ giờ</Text>
          </Pressable>

          {/* Complete Trip Button */}
          <Pressable onPress={handleCompleteTrip} style={styles.completeTripBtn}>
            <Text style={styles.completeTripText}>Kết thúc chuyến</Text>
          </Pressable>
        </View>
      </View>

      {/* ─── Modal Confirm Pickup / Dropoff ─── */}
      <Modal visible={!!confirmModalWaypoint} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {confirmModalWaypoint?.type === 'PICKUP'
                  ? 'Xác nhận Đón hành khách'
                  : 'Xác nhận Trả hành khách'}
              </Text>
              <Pressable
                onPress={() => setConfirmModalWaypoint(null)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </Pressable>
            </View>

            <View style={styles.modalBody}>
              <View style={styles.modalUserRow}>
                <View style={styles.modalAvatarBox}>
                  <Users size={22} color={BRAND_COLOR} weight="bold" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalUserName}>
                    {confirmModalWaypoint?.passengerName}
                  </Text>
                  <Text style={styles.modalUserSub}>
                    Số lượng: {confirmModalWaypoint?.seats || 1} ghế • Đã thanh toán SmartPay ✓
                  </Text>
                </View>
              </View>

              <View style={styles.modalAddressBox}>
                <MapPin size={16} color={BRAND_COLOR} weight="fill" />
                <Text style={styles.modalAddressText} numberOfLines={2}>
                  {confirmModalWaypoint?.address}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={handleConfirmStopAction}
              style={styles.modalConfirmBtn}
            >
              <CheckCircle size={18} color="#FFFFFF" weight="bold" />
              <Text style={styles.modalConfirmText}>
                {confirmModalWaypoint?.type === 'PICKUP'
                  ? 'Khách đã lên xe an toàn'
                  : 'Khách đã xuống xe đầy đủ'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* ─── Modal Trip Completed & Earnings Celebration ─── */}
      <Modal visible={showSummaryModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { padding: Spacing.xl }]}>
            <View style={styles.celebrationIconBox}>
              <Sparkle size={36} color="#FFFFFF" weight="fill" />
            </View>

            <Text style={styles.celebrateTitle}>Chuyến xe Hoàn thành! 🎉</Text>
            <Text style={styles.celebrateSub}>
              Bạn đã đưa 4 hành khách đến nơi an toàn đúng lộ trình TP.HCM ➔ Đà Lạt.
            </Text>

            <View style={styles.earningsBreakdownBox}>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Tổng tiền cước từ khách</Text>
                <Text style={styles.breakdownValue}>880.000 đ</Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Phí nền tảng SmartRide (10%)</Text>
                <Text style={[styles.breakdownValue, { color: Colors.error.main }]}>-88.000 đ</Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Thưởng nóng hoàn thành chuyến</Text>
                <Text style={[styles.breakdownValue, { color: BRAND_COLOR }]}>+50.000 đ</Text>
              </View>

              <View style={styles.breakdownDivider} />

              <View style={styles.breakdownTotalRow}>
                <Text style={styles.totalEarnLabel}>Thực nhận vào Ví</Text>
                <Text style={styles.totalEarnValue}>842.000 đ</Text>
              </View>
            </View>

            <Pressable
              onPress={() => {
                setShowSummaryModal(false);
                Toast.show({
                  type: 'success',
                  text1: 'Đã cộng 842.000 đ vào ví tài xế',
                  text2: 'Tiền đã sẵn sàng để rút về tài khoản ngân hàng',
                });
                router.replace('/(driver)' as any);
              }}
              style={styles.finishSummaryBtn}
            >
              <Text style={styles.finishSummaryText}>Về màn hình chính</Text>
              <ArrowRight size={18} color="#FFFFFF" weight="bold" />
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
    backgroundColor: '#0F172A',
  },
  hudContainer: {
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    paddingHorizontal: Spacing.base,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
    zIndex: 10,
  },
  hudTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  hudIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0, 179, 125, 0.2)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: BRAND_COLOR,
  },
  livePulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: BRAND_COLOR,
  },
  liveStatusText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: BRAND_COLOR,
    letterSpacing: 0.5,
  },
  speedValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
  navInstructionBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    padding: Spacing.md,
    borderRadius: Radius.md,
  },
  turnArrowBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: BRAND_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
  },
  turnDistance: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: BRAND_COLOR,
  },
  turnRoadName: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
    marginTop: 2,
  },
  etaBox: {
    alignItems: 'flex-end',
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 255, 255, 0.1)',
    paddingLeft: Spacing.sm,
  },
  etaTime: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
  etaRemaining: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[400],
  },
  mapArea: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  highwayLineGlow: {
    position: 'absolute',
    top: '15%',
    left: '18%',
    width: '75%',
    height: '70%',
    borderLeftWidth: 6,
    borderColor: 'rgba(0, 179, 125, 0.3)',
    borderRadius: 80,
    transform: [{ rotate: '-15deg' }],
  },
  highwayLine: {
    position: 'absolute',
    top: '15%',
    left: '18%',
    width: '75%',
    height: '70%',
    borderLeftWidth: 3,
    borderColor: BRAND_COLOR,
    borderRadius: 80,
    transform: [{ rotate: '-15deg' }],
  },
  mapMarker: {
    position: 'absolute',
    alignItems: 'center',
  },
  markerDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  markerDotActive: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    ...Shadows.md,
  },
  markerLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 10,
    color: Colors.neutral[300],
    marginTop: 2,
  },
  activeMarkerCallout: {
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    marginTop: 4,
    borderWidth: 1,
    borderColor: '#F59E0B',
    alignItems: 'center',
  },
  activeMarkerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    color: '#F59E0B',
  },
  activeMarkerSub: {
    fontFamily: FontFamily.medium,
    fontSize: 10,
    color: '#FFFFFF',
  },
  vehicleMarker: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehiclePulseRing: {
    position: 'absolute',
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(0, 179, 125, 0.25)',
  },
  vehicleIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: BRAND_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  vehicleTag: {
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
    marginTop: 4,
  },
  vehicleTagText: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    color: '#FFFFFF',
  },
  mapControlsRow: {
    position: 'absolute',
    right: Spacing.base,
    bottom: Spacing.base,
    gap: Spacing.sm,
  },
  mapControlBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.md,
  },
  bottomSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: Radius['2xl'],
    borderTopRightRadius: Radius['2xl'],
    paddingTop: Spacing.base,
    paddingHorizontal: Spacing.base,
    ...Shadows.lg,
  },
  targetCard: {
    backgroundColor: Colors.neutral[50],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  targetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  targetTypeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  targetTypeText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: BRAND_COLOR,
    letterSpacing: 0.5,
  },
  targetTimeEst: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  passengerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  passengerName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.base,
    color: Colors.neutral[900],
  },
  passengerAddress: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
    marginTop: 2,
  },
  commActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  commBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.sm,
  },
  confirmActionButton: {
    backgroundColor: BRAND_COLOR,
    height: 48,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  confirmActionText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
  timelineToggleRow: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  timelineToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timelineToggleText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
  },
  expandedTimeline: {
    maxHeight: 180,
    marginBottom: Spacing.sm,
  },
  timelineItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    paddingVertical: 6,
  },
  timelineTrack: {
    alignItems: 'center',
    width: 16,
  },
  timelineBullet: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Colors.neutral[300],
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineBulletDone: {
    backgroundColor: BRAND_COLOR,
  },
  timelineBulletActive: {
    backgroundColor: '#F59E0B',
  },
  timelineInnerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  timelineLine: {
    width: 2,
    height: 28,
    backgroundColor: Colors.neutral[200],
    marginTop: 2,
  },
  timelineLineDone: {
    backgroundColor: BRAND_COLOR,
  },
  timelineContentBox: {
    flex: 1,
  },
  timelineTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timelineTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[800],
  },
  timelineTime: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  timelineAddress: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 1,
  },
  bottomUtilitiesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[200],
  },
  sosBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    borderRadius: Radius.md,
  },
  sosText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.error.main,
  },
  delayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.neutral[100],
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    borderRadius: Radius.md,
  },
  delayText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  completeTripBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    paddingVertical: 10,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  completeTripText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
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
  modalBody: {
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  modalUserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.primary[50],
    padding: Spacing.md,
    borderRadius: Radius.md,
  },
  modalAvatarBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalUserName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.base,
    color: Colors.neutral[900],
  },
  modalUserSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.primary[700],
    marginTop: 2,
  },
  modalAddressBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: Colors.neutral[50],
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  modalAddressText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
    lineHeight: 18,
  },
  modalConfirmBtn: {
    backgroundColor: BRAND_COLOR,
    height: 48,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  modalConfirmText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
  celebrationIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: BRAND_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: Spacing.md,
    ...Shadows.md,
  },
  celebrateTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xl,
    color: Colors.neutral[900],
    textAlign: 'center',
  },
  celebrateSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  earningsBreakdownBox: {
    backgroundColor: Colors.neutral[50],
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    marginVertical: Spacing.lg,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  breakdownLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
  },
  breakdownValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[900],
  },
  breakdownDivider: {
    height: 1,
    backgroundColor: Colors.neutral[200],
    marginVertical: Spacing.sm,
  },
  breakdownTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  totalEarnLabel: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  totalEarnValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.lg,
    color: BRAND_COLOR,
  },
  finishSummaryBtn: {
    backgroundColor: BRAND_COLOR,
    height: 50,
    borderRadius: Radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  finishSummaryText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.base,
    color: '#FFFFFF',
  },
});
