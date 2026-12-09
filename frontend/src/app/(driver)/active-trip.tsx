/**
 * SmartRide — Active Trip Leg-by-Leg Navigation Screen (Artifact 4 Full Refactor)
 *
 * Màn hình điều khiển hành trình theo thời gian thực dành cho Tài xế Ô tô:
 * - TÁCH BIỆT HOÀN TOÀN 2 CHẾ ĐỘ:
 *   + `executionMode = 'REAL'` (mặc định): 100% GPS thật (expo-location), giao diện sạch không có công cụ dev,
 *     tuyệt đối không tự nhảy toạ độ hay tắt GPS khi bấm "Đã đến" / "Đã đón" / xem danh sách trạm.
 *   + `executionMode = 'SIMULATOR'` (khi mở qua nút 🧪 Test): hiện `SimulatorControlTray` tách biệt khỏi Bottom Sheet,
 *     gắn cờ `isSimulated: true` và chỉ cho phép `bypassChecks` ở môi trường kiểm thử.
 * - SINGLE ACTIVE LEG + POPUP DANH SÁCH THỨ TỰ ĐÓN/TRẢ:
 *   + Bản đồ `DriverMapView` chỉ vẽ duy nhất 1 chặng tới `nextStop` (tự động né các trạm SKIPPED/No-Show)
 *   + Bấm 1 chạm trên Bottom Sheet mở `RouteItineraryPopup` xem toàn bộ thứ tự đón/trả 3 pha
 * - QUYẾT TOÁN MINH BẠCH:
 *   + Modal Tổng kết hoàn tất chuyến hiển thị rõ 3 dòng: Tổng tiền vé / Phí nền tảng (-10%) / Thực nhận về ví
 * - BÁO TRỄ THẬT & SOS THẬT:
 *   + Gọi `POST /v1/trips/:id/report-delay` (bắn Notification + Socket `trip:delayed` sang Hành khách)
 *   + Gọi `POST /v1/trips/:id/sos` (ghi nhận toạ độ khẩn cấp về Admin + mở gọi hotline)
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Alert,
  Modal,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import {
  Users,
  MapPin,
  CheckCircle,
  Sparkle,
  ArrowRight,
  X,
  WarningCircle,
  Clock,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import {
  getDriverTrips,
  getDriverTripDetail,
  getDriverTrackingOverview,
  startDriverTrip,
  updateDriverStopStatus,
  completeDriverTrip,
  resetDriverTripTest,
  reportDriverTripDelay,
  reportDriverTripSos,
  decodeEncodedPolyline,
  type DriverTrip,
  type DriverRouteStop,
  type NextLegDescriptor,
} from '@/services/driverService';
import { tripService } from '@/services/tripService';
import { QuickChatModal } from '@/components/chat/QuickChatModal';
import {
  useDriverLocationTracking,
  computeHaversineMeters,
  type DriverExecutionMode,
} from '@/hooks/useDriverLocationTracking';
import {
  DriverMapView,
  type CameraTrackingMode,
} from '@/components/driver/DriverMapView';
import { DriverNavHUD } from '@/components/driver/DriverNavHUD';
import { DriverRouteBottomSheet } from '@/components/driver/DriverRouteBottomSheet';
import { RouteItineraryPopup } from '@/components/driver/RouteItineraryPopup';
import {
  SimulatorControlTray,
  SIMULATOR_BANNER_HEIGHT,
} from '@/components/driver/SimulatorControlTray';
import { promptExternalNavigation } from '@/utils/navigationLauncher';
import {
  trackingSocket,
  type StopStatusEventPayload,
  type TripStatusEventPayload,
} from '@/services/trackingSocket';
import {
  parseEnRouteAddress,
  sanitizePersonName,
  formatVNClockHHMM,
} from '@/utils/enRouteHelper';

const NO_SHOW_REASONS = [
  'Đã đến điểm hẹn chờ quá 5 phút nhưng khách không có mặt',
  'Hành khách gọi điện báo huỷ giữa chừng',
];

const DELAY_OPTIONS: Array<{ minutes: number; label: string }> = [
  { minutes: 10, label: '+10 phút' },
  { minutes: 15, label: '+15 phút' },
  { minutes: 30, label: '+30 phút' },
];

const DELAY_REASONS = [
  'Kẹt xe / ùn tắc trên tuyến chính',
  'Thời tiết xấu (mưa lớn, di chuyển chậm)',
  'Đón khách trạm trước lâu hơn dự kiến',
];

export interface ActiveTripScreenBaseProps {
  /**
   * Khóa cứng chế độ vận hành theo từng route tách biệt:
   * - `/(driver)/active-trip` => lockedMode="REAL" (100% GPS thật, không bao giờ bật Simulator)
   * - `/(driver)/active-trip-simulator` => lockedMode="SIMULATOR" (chạy giả lập từng chặng)
   */
  lockedMode: DriverExecutionMode;
}

export function ActiveTripScreenBase({ lockedMode }: ActiveTripScreenBaseProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const isFocused = useIsFocused();
  const params = useLocalSearchParams<{
    tripId?: string;
    alreadyStarted?: string;
  }>();

  // Không dùng useState cho executionMode để tránh rò rỉ state giữa 2 tab/màn hình
  const executionMode: DriverExecutionMode = lockedMode;

  const [trip, setTrip] = useState<DriverTrip | null>(null);
  const [routeStops, setRouteStops] = useState<DriverRouteStop[]>([]);
  const [currentLeg, setCurrentLeg] = useState<NextLegDescriptor | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmittingStop, setIsSubmittingStop] = useState<boolean>(false);
  const [cameraMode, setCameraMode] =
    useState<CameraTrackingMode>('FOLLOW_VEHICLE');
  const [sheetHeight, setSheetHeight] = useState<number>(190);
  const [externalSnapRequest, setExternalSnapRequest] = useState<{
    level: 0 | 1;
    seq: number;
  } | null>(null);
  const [simulatorTrayHeight, setSimulatorTrayHeight] = useState<number>(
    SIMULATOR_BANNER_HEIGHT,
  );
  const [serverAnchorCoord, setServerAnchorCoord] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  const requestSheetSnap = useCallback((level: 0 | 1) => {
    setExternalSnapRequest((prev) => ({
      level,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  // Modals & Popups
  const [isItineraryVisible, setIsItineraryVisible] = useState<boolean>(false);
  const [confirmCompleteStop, setConfirmCompleteStop] =
    useState<DriverRouteStop | null>(null);
  const [confirmNoShowStop, setConfirmNoShowStop] =
    useState<DriverRouteStop | null>(null);
  const [selectedNoShowReason, setSelectedNoShowReason] = useState<string>(
    NO_SHOW_REASONS[0],
  );
  const [isDelayModalVisible, setIsDelayModalVisible] = useState<boolean>(false);
  const [selectedDelayMin, setSelectedDelayMin] = useState<number>(15);
  const [selectedDelayReason, setSelectedDelayReason] = useState<string>(
    DELAY_REASONS[0],
  );
  const [isSendingDelay, setIsSendingDelay] = useState<boolean>(false);
  const [completionSummary, setCompletionSummary] = useState<{
    completedBookingsCount: number;
    noShowBookingsCount: number;
    grossEarnings: number;
    platformFeeRate: number;
    platformFee: number;
    netEarnings: number;
  } | null>(null);

  // Quick Chat Modal state
  const [chatPassenger, setChatPassenger] = useState<{
    bookingId?: number;
    name?: string;
    phone?: string;
  } | null>(null);
  const [isChatVisible, setIsChatVisible] = useState(false);

  // Chống vòng lặp useEffect khi fetch route fallback & throttle reroute khi chạy lệch tuyến (Grab/Be)
  const lastFetchedLegKeyRef = useRef<string | null>(null);
  const lastRerouteAtRef = useRef<number>(0);
  const currentLegRef = useRef<NextLegDescriptor | null>(null);
  currentLegRef.current = currentLeg;

  /**
   * Điểm dừng kế tiếp đang hoạt động (S_next):
   * Lấy trạm đầu tiên theo thứ tự `stopOrder` chưa COMPLETED và chưa SKIPPED (bỏ qua ORIGIN)
   */
  const nextStop = useMemo<DriverRouteStop | null>(() => {
    const active = routeStops.filter(
      (s) =>
        s.stopType !== 'ORIGIN' &&
        s.status !== 'COMPLETED' &&
        s.status !== 'SKIPPED',
    );
    return active.length > 0 ? active[0] : null;
  }, [routeStops]);

  /**
   * Số thứ tự thực của trạm kế tiếp trong mảng routeStops (1..N) — khắc phục lỗi "Trạm #10: Bến đích"
   */
  const nextStopDisplayNumber = useMemo<number>(() => {
    if (!nextStop) return routeStops.length;
    const idx = routeStops.findIndex((s) => s.id === nextStop.id);
    return idx >= 0 ? idx + 1 : nextStop.stopOrder;
  }, [nextStop, routeStops]);

  /**
   * Trạm vừa hoàn thành ngay trước `nextStop` (làm mốc xuất phát cho chặng hiện tại)
   */
  const previousCompletedStop = useMemo<DriverRouteStop | null>(() => {
    const done = routeStops.filter((s) => s.status === 'COMPLETED');
    return done.length > 0 ? done[done.length - 1] : routeStops[0] || null;
  }, [routeStops]);

  /**
   * Đếm số trạm gom cụm cùng vị trí (<= 50m) ngay sau `nextStop`
   */
  const clusteredCount = useMemo<number>(() => {
    if (!nextStop) return 0;
    const pendingAfter = routeStops.filter(
      (s) =>
        s.stopOrder > nextStop.stopOrder &&
        s.stopType !== 'ORIGIN' &&
        s.status !== 'COMPLETED' &&
        s.status !== 'SKIPPED',
    );
    let count = 0;
    for (const s of pendingAfter) {
      const d = computeHaversineMeters(
        nextStop.latitude,
        nextStop.longitude,
        s.latitude,
        s.longitude,
      );
      if (d <= 50) {
        count += 1;
      } else {
        break;
      }
    }
    return count;
  }, [nextStop, routeStops]);

  /**
   * Tải chuyến đi từ Backend (chỉ gọi startDriverTrip nếu chưa bắt đầu trước đó)
   */
  const initializeActiveTrip = useCallback(async () => {
    setIsLoading(true);
    setCurrentLeg(null);
    setServerAnchorCoord(null);
    lastFetchedLegKeyRef.current = null;
    try {
      let targetTripId = params.tripId;

      if (!targetTripId) {
        const allTrips = await getDriverTrips();
        const inProgress = allTrips.find((t) => t.status === 'IN_PROGRESS');
        const scheduled = allTrips.find((t) => t.status === 'SCHEDULED');
        targetTripId = inProgress?.id || scheduled?.id;
      }

      if (!targetTripId) {
        setIsLoading(false);
        return;
      }

      let detail = await getDriverTripDetail(targetTripId);
      const originStopFromDetail =
        detail.routeStops.find((s) => s.stopType === 'ORIGIN') ||
        detail.routeStops[0] ||
        null;

      // Lấy GPS thật chỉ khi đang ở màn hình REAL
      let realGpsLat: number | undefined;
      let realGpsLng: number | undefined;
      if (executionMode === 'REAL') {
        try {
          const { status } = await Location.getForegroundPermissionsAsync();
          if (status === 'granted') {
            const pos = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });
            realGpsLat = pos.coords.latitude;
            realGpsLng = pos.coords.longitude;
          }
        } catch {
          // ignore GPS read failure during bootstrap
        }
      }

      // Chỉ gọi startDriverTrip nếu chuyến chưa IN_PROGRESS/COMPLETED và chưa được gọi ở trip-detail
      if (
        detail.status !== 'IN_PROGRESS' &&
        detail.status !== 'COMPLETED' &&
        params.alreadyStarted !== '1'
      ) {
        try {
          const startLat =
            executionMode === 'SIMULATOR'
              ? originStopFromDetail?.latitude
              : realGpsLat;
          const startLng =
            executionMode === 'SIMULATOR'
              ? originStopFromDetail?.longitude
              : realGpsLng;

          const started = await startDriverTrip(detail.id, {
            lat: startLat,
            lng: startLng,
            bypassChecks: true,
          });
          if (started?.nextLeg) {
            setCurrentLeg(started.nextLeg);
          }
          if (
            startLat !== undefined &&
            startLng !== undefined &&
            Math.abs(startLat) > 0.1
          ) {
            setServerAnchorCoord({ lat: startLat, lng: startLng });
          }
          detail = await getDriverTripDetail(detail.id);
          Toast.show({
            type: 'success',
            text1:
              executionMode === 'SIMULATOR'
                ? 'Đã sẵn sàng mô phỏng từ điểm xuất phát!'
                : 'Chuyến đi đã bắt đầu!',
            text2:
              executionMode === 'SIMULATOR'
                ? 'Bấm nút "Chạy trạm" trên thanh vàng để giả lập chạy tới chặng đầu tiên.'
                : 'Đã gửi thông báo xuất phát tới toàn bộ hành khách.',
          });
        } catch (startErr: any) {
          const msg =
            startErr?.response?.data?.message ||
            'Không thể bắt đầu chuyến đi lúc này.';
          Alert.alert('Không thể bắt đầu chuyến', String(msg), [
            { text: 'Quay lại', onPress: () => router.back() },
          ]);
          setIsLoading(false);
          return;
        }
      } else {
        const normalizedPreview = detail.routeStops.map((s) =>
          s.stopType === 'ORIGIN' ? { ...s, status: 'COMPLETED' as const } : s,
        );
        const completedStops = normalizedPreview.filter(
          (s) => s.status === 'COMPLETED',
        );
        const legOriginStop =
          completedStops.length > 0
            ? completedStops[completedStops.length - 1]
            : originStopFromDetail;

        const overviewCoords =
          executionMode === 'SIMULATOR'
            ? legOriginStop
              ? { lat: legOriginStop.latitude, lng: legOriginStop.longitude }
              : undefined
            : realGpsLat !== undefined && realGpsLng !== undefined
            ? { lat: realGpsLat, lng: realGpsLng }
            : undefined;

        try {
          const overview = await getDriverTrackingOverview(
            detail.id,
            overviewCoords,
          );
          if (overview?.currentLeg?.polyline) {
            setCurrentLeg(overview.currentLeg);
          }

          if (executionMode === 'SIMULATOR' && legOriginStop) {
            // SIMULATOR luôn neo tại điểm xuất phát của chặng hiện tại (ORIGIN cho chặng 1, hoặc trạm vừa hoàn tất)
            setServerAnchorCoord({
              lat: legOriginStop.latitude,
              lng: legOriginStop.longitude,
            });
          } else if (realGpsLat !== undefined && realGpsLng !== undefined) {
            // REAL luôn neo tại GPS thật của thiết bị, tuyệt đối không lấy lại toạ độ cũ của Simulator từ Redis
            setServerAnchorCoord({ lat: realGpsLat, lng: realGpsLng });
          } else if (
            overview?.currentLocation &&
            Math.abs(overview.currentLocation.lat) > 0.1 &&
            Math.abs(overview.currentLocation.lng) > 0.1
          ) {
            setServerAnchorCoord({
              lat: overview.currentLocation.lat,
              lng: overview.currentLocation.lng,
            });
          }
        } catch {
          if (executionMode === 'SIMULATOR' && legOriginStop) {
            setServerAnchorCoord({
              lat: legOriginStop.latitude,
              lng: legOriginStop.longitude,
            });
          } else if (realGpsLat !== undefined && realGpsLng !== undefined) {
            setServerAnchorCoord({ lat: realGpsLat, lng: realGpsLng });
          }
        }
      }

      const normalizedStops = detail.routeStops.map((s) =>
        s.stopType === 'ORIGIN' ? { ...s, status: 'COMPLETED' as const } : s,
      );

      setTrip(detail);
      setRouteStops(normalizedStops);
      requestSheetSnap(0);
    } catch (err) {
      console.error('[ActiveTrip] Error initializing active trip:', err);
    } finally {
      setIsLoading(false);
    }
  }, [
    params.tripId,
    params.alreadyStarted,
    executionMode,
    router,
    requestSheetSnap,
  ]);

  useEffect(() => {
    if (!isFocused) return;
    void initializeActiveTrip();
  }, [isFocused, initializeActiveTrip]);

  /**
   * Fallback gọi VietMap Route API khi `currentLeg` chưa có polyline cho `nextStop`
   * (Đã sửa vòng lặp phụ thuộc bằng `lastFetchedLegKeyRef` & `currentLegRef`)
   */
  useEffect(() => {
    if (!isFocused || !nextStop) return;

    const curLeg = currentLegRef.current;
    const existingDecoded =
      curLeg && String(curLeg.targetStopId) === String(nextStop.id)
        ? decodeEncodedPolyline(curLeg.polyline)
        : [];

    if (existingDecoded.length >= 3) {
      return;
    }

    const startLat =
      executionMode === 'SIMULATOR'
        ? previousCompletedStop?.latitude ||
          serverAnchorCoord?.lat ||
          trip?.routeStops?.[0]?.latitude
        : serverAnchorCoord?.lat ||
          previousCompletedStop?.latitude ||
          trip?.routeStops?.[0]?.latitude;
    const startLng =
      executionMode === 'SIMULATOR'
        ? previousCompletedStop?.longitude ||
          serverAnchorCoord?.lng ||
          trip?.routeStops?.[0]?.longitude
        : serverAnchorCoord?.lng ||
          previousCompletedStop?.longitude ||
          trip?.routeStops?.[0]?.longitude;

    if (!startLat || !startLng || Math.abs(startLat) <= 0.1) return;

    const legKey = `${nextStop.id}:${startLat.toFixed(4)},${startLng.toFixed(4)}`;
    if (lastFetchedLegKeyRef.current === legKey) return;

    const dist = computeHaversineMeters(
      startLat,
      startLng,
      nextStop.latitude,
      nextStop.longitude,
    );
    if (dist <= 50) return;

    lastFetchedLegKeyRef.current = legKey;
    let cancelled = false;
    tripService
      .getRouteOptions({
        originLat: startLat,
        originLng: startLng,
        destinationLat: nextStop.latitude,
        destinationLng: nextStop.longitude,
      })
      .then((routes) => {
        if (cancelled || !Array.isArray(routes) || routes.length === 0) return;
        const bestRoute = routes[0];
        if (bestRoute?.polyline) {
          setCurrentLeg({
            targetStopId: Number(nextStop.id) || 0,
            stopOrder: nextStop.stopOrder,
            stopType: nextStop.stopType,
            address: nextStop.address,
            lat: nextStop.latitude,
            lng: nextStop.longitude,
            polyline: bestRoute.polyline,
            distanceM: bestRoute.distanceM || Math.round(dist),
            durationSec: bestRoute.durationSec || Math.round(dist / 11.1),
          });
        }
      })
      .catch((err) => {
        console.warn(
          '[ActiveTrip] VietMap Route API leg fetch notice:',
          err?.message,
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    isFocused,
    executionMode,
    nextStop?.id,
    nextStop?.latitude,
    nextStop?.longitude,
    nextStop?.stopOrder,
    nextStop?.stopType,
    nextStop?.address,
    previousCompletedStop?.latitude,
    previousCompletedStop?.longitude,
    serverAnchorCoord?.lat,
    serverAnchorCoord?.lng,
    trip?.id,
  ]);

  /**
   * Mảng toạ độ của DUY NHẤT chặng hiện tại (Single Active Leg)
   */
  const baseLegCoordinates = useMemo<
    Array<{ latitude: number; longitude: number }>
  >(() => {
    if (
      currentLeg?.polyline &&
      nextStop &&
      String(currentLeg.targetStopId) === String(nextStop.id)
    ) {
      const decoded = decodeEncodedPolyline(currentLeg.polyline);
      if (decoded.length >= 2) {
        return decoded;
      }
    }

    if (previousCompletedStop && nextStop) {
      return [
        {
          latitude: previousCompletedStop.latitude,
          longitude: previousCompletedStop.longitude,
        },
        {
          latitude: nextStop.latitude,
          longitude: nextStop.longitude,
        },
      ];
    }

    if (nextStop) {
      return [
        {
          latitude: nextStop.latitude - 0.008,
          longitude: nextStop.longitude - 0.005,
        },
        {
          latitude: nextStop.latitude,
          longitude: nextStop.longitude,
        },
      ];
    }

    return [];
  }, [currentLeg, previousCompletedStop, nextStop]);

  const resolvedInitialLat =
    executionMode === 'SIMULATOR'
      ? previousCompletedStop?.latitude ||
        serverAnchorCoord?.lat ||
        trip?.routeStops?.[0]?.latitude ||
        nextStop?.latitude ||
        0
      : serverAnchorCoord?.lat ||
        previousCompletedStop?.latitude ||
        trip?.routeStops?.[0]?.latitude ||
        nextStop?.latitude ||
        0;
  const resolvedInitialLng =
    executionMode === 'SIMULATOR'
      ? previousCompletedStop?.longitude ||
        serverAnchorCoord?.lng ||
        trip?.routeStops?.[0]?.longitude ||
        nextStop?.longitude ||
        0
      : serverAnchorCoord?.lng ||
        previousCompletedStop?.longitude ||
        trip?.routeStops?.[0]?.longitude ||
        nextStop?.longitude ||
        0;

  // Khi xe mô phỏng chạy tới cuối chặng hiện tại -> tự động dừng & mở Bottom Sheet chọn thao tác Đón/Trả/Báo trễ/No-Show
  const handleSimulatorReachedStop = useCallback(() => {
    if (executionMode !== 'SIMULATOR') return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    requestSheetSnap(1);
    const stopName = nextStop
      ? nextStop.stopType === 'DESTINATION'
        ? 'Bến đích cuối'
        : sanitizePersonName(nextStop.passengerName, 'điểm dừng')
      : 'trạm kế tiếp';
    Toast.show({
      type: 'success',
      text1: `Xe đã tới Trạm ${nextStopDisplayNumber}/${routeStops.length} (${stopName})`,
      text2:
        'Chọn Xác nhận đón/trả khách, Báo đã đến, Báo trễ hoặc No-Show ở bảng dưới.',
    });
  }, [
    executionMode,
    nextStop,
    nextStopDisplayNumber,
    routeStops.length,
    requestSheetSnap,
  ]);

  // Hook định vị tách biệt tuyệt đối REAL vs SIMULATOR (tự tạm dừng khi rời tab qua `isFocused`)
  const {
    driverLocation,
    isSocketConnected,
    isSimulatorMode,
    isSimulating,
    hasReachedLegEnd,
    toggleSimulation,
    setIsSimulating,
    simSpeed,
    setSimSpeed,
    jumpToNearTargetStop,
    jumpDirectlyToCoordinate,
  } = useDriverLocationTracking({
    tripId: trip?.id,
    initialLat: resolvedInitialLat,
    initialLng: resolvedInitialLng,
    activeLegCoordinates: baseLegCoordinates,
    enabled: Boolean(trip?.id) && isFocused,
    executionMode,
    onReachedLegEnd: handleSimulatorReachedStop,
  });

  // Lắng nghe sự kiện thời gian thực từ Socket.IO `/tracking` (chỉ khi màn hình đang focus)
  useEffect(() => {
    if (!trip?.id || !isFocused) return;
    const socket = trackingSocket.getSocket();
    if (!socket) return;

    const targetTripId = String(trip.id);

    const handleStopStatus = (payload: StopStatusEventPayload) => {
      if (String(payload.tripId) !== targetTripId) return;

      setRouteStops((prev) =>
        prev.map((item) => {
          if (String(item.id) === String(payload.stopId)) {
            return {
              ...item,
              status: payload.status,
              ...(payload.actualArrival !== undefined
                ? { actualArrival: payload.actualArrival }
                : {}),
              ...(payload.actualDeparture !== undefined
                ? { actualDeparture: payload.actualDeparture }
                : {}),
            };
          }
          if (
            payload.status === 'SKIPPED' &&
            payload.stopType === 'PICKUP' &&
            payload.bookingId &&
            item.bookingId &&
            String(item.bookingId) === String(payload.bookingId) &&
            item.stopType === 'DROPOFF'
          ) {
            return {
              ...item,
              status: 'SKIPPED' as const,
              ...(payload.actualDeparture !== undefined
                ? { actualDeparture: payload.actualDeparture }
                : {}),
            };
          }
          return item;
        }),
      );

      if (payload.nextLeg) {
        setCurrentLeg(payload.nextLeg as NextLegDescriptor);
      }
    };

    const handleNextLeg = (payload: NextLegDescriptor) => {
      if (payload?.targetStopId) {
        setCurrentLeg(payload);
      }
    };

    const handleTripStatus = (payload: TripStatusEventPayload) => {
      if (String(payload.tripId) !== targetTripId) return;
      if (payload.status) {
        if (payload.status === 'COMPLETED') {
          setIsSimulating(false);
        }
        setTrip((prev) =>
          prev ? { ...prev, status: payload.status as any } : null,
        );
      }
    };

    socket.on('stop:status', handleStopStatus);
    socket.on('driver:next_leg', handleNextLeg);
    socket.on('trip:status', handleTripStatus);

    return () => {
      socket.off('stop:status', handleStopStatus);
      socket.off('driver:next_leg', handleNextLeg);
      socket.off('trip:status', handleTripStatus);
    };
  }, [trip?.id, isFocused, setIsSimulating]);

  // Tự động vẽ lại chặng bám đường VietMap theo vị trí thật của Tài xế nếu xe chạy lệch tuyến (> 220m) — chuẩn Grab / Be
  useEffect(() => {
    if (
      isSimulatorMode ||
      !trip?.id ||
      !nextStop ||
      Math.abs(driverLocation.latitude) <= 0.1 ||
      baseLegCoordinates.length < 2
    ) {
      return;
    }

    let minDistToLeg = Infinity;
    for (let i = 0; i < baseLegCoordinates.length; i++) {
      const d = computeHaversineMeters(
        driverLocation.latitude,
        driverLocation.longitude,
        baseLegCoordinates[i].latitude,
        baseLegCoordinates[i].longitude,
      );
      if (d < minDistToLeg) minDistToLeg = d;
    }

    const nowMs = Date.now();
    // Nếu tài xế chạy lệch khỏi tuyến > 220m (nhưng vẫn hợp lý <= 50km) -> tự gọi lại VietMap Route từ GPS hiện tại
    if (
      minDistToLeg > 220 &&
      minDistToLeg <= 50000 &&
      nowMs - lastRerouteAtRef.current >= 12000
    ) {
      lastRerouteAtRef.current = nowMs;
      getDriverTrackingOverview(trip.id, {
        lat: driverLocation.latitude,
        lng: driverLocation.longitude,
      })
        .then((ov) => {
          if (ov?.currentLeg?.polyline) {
            setCurrentLeg(ov.currentLeg);
          }
        })
        .catch(() => {
          // ignore reroute transient failure
        });
    }
  }, [
    isSimulatorMode,
    trip?.id,
    nextStop?.id,
    driverLocation.latitude,
    driverLocation.longitude,
    baseLegCoordinates,
  ]);

  // Cắt phần polyline phía trước xe (tuyệt đối KHÔNG nối đường thẳng từ tỉnh khác/toạ độ chưa khởi tạo!)
  const activeLegFromDriver = useMemo<
    Array<{ latitude: number; longitude: number }>
  >(() => {
    if (!nextStop) return [];
    const hasValidDriver =
      Math.abs(driverLocation.latitude) > 0.1 &&
      Math.abs(driverLocation.longitude) > 0.1;

    if (baseLegCoordinates.length <= 2) {
      if (!hasValidDriver) return baseLegCoordinates;
      const dist = computeHaversineMeters(
        driverLocation.latitude,
        driverLocation.longitude,
        nextStop.latitude,
        nextStop.longitude,
      );
      if (dist > 100000) return baseLegCoordinates;
      return [
        {
          latitude: driverLocation.latitude,
          longitude: driverLocation.longitude,
        },
        {
          latitude: nextStop.latitude,
          longitude: nextStop.longitude,
        },
      ];
    }

    if (!hasValidDriver) {
      return baseLegCoordinates;
    }

    let closestIdx = 0;
    let minDist = Infinity;
    for (let i = 0; i < baseLegCoordinates.length; i++) {
      const d = computeHaversineMeters(
        driverLocation.latitude,
        driverLocation.longitude,
        baseLegCoordinates[i].latitude,
        baseLegCoordinates[i].longitude,
      );
      if (d < minDist) {
        minDist = d;
        closestIdx = i;
      }
    }

    // Bảo vệ chống vẽ đường thẳng nối dài khi GPS thiết bị đang ở tỉnh khác (> 15km so với tuyến)
    if (minDist > 15000) {
      return baseLegCoordinates;
    }

    return [
      {
        latitude: driverLocation.latitude,
        longitude: driverLocation.longitude,
      },
      ...baseLegCoordinates.slice(
        Math.min(closestIdx + 1, baseLegCoordinates.length - 1),
      ),
    ];
  }, [
    baseLegCoordinates,
    driverLocation.latitude,
    driverLocation.longitude,
    nextStop,
  ]);

  // Khoảng cách thực tế từ xe tới `nextStop` (mét)
  const distanceToNextMeters = useMemo<number>(() => {
    if (!nextStop) return 0;
    if (
      Math.abs(driverLocation.latitude) <= 0.1 ||
      Math.abs(driverLocation.longitude) <= 0.1
    ) {
      return currentLeg && String(currentLeg.targetStopId) === String(nextStop.id)
        ? Math.round(currentLeg.distanceM || 0)
        : 0;
    }
    const straightNow = computeHaversineMeters(
      driverLocation.latitude,
      driverLocation.longitude,
      nextStop.latitude,
      nextStop.longitude,
    );

    if (
      currentLeg &&
      String(currentLeg.targetStopId) === String(nextStop.id) &&
      currentLeg.distanceM > 0 &&
      baseLegCoordinates.length >= 2
    ) {
      const straightTotal = computeHaversineMeters(
        baseLegCoordinates[0].latitude,
        baseLegCoordinates[0].longitude,
        nextStop.latitude,
        nextStop.longitude,
      );
      if (straightTotal > 100) {
        const ratio = Math.min(1, straightNow / straightTotal);
        return Math.round(currentLeg.distanceM * ratio);
      }
      return Math.round(currentLeg.distanceM);
    }

    return Math.round(straightNow);
  }, [
    driverLocation.latitude,
    driverLocation.longitude,
    nextStop,
    currentLeg,
    baseLegCoordinates,
  ]);

  // Thời gian di chuyển còn lại tới `nextStop` (giây)
  const durationToNextSec = useMemo<number>(() => {
    if (!nextStop) return 0;
    if (
      currentLeg &&
      String(currentLeg.targetStopId) === String(nextStop.id) &&
      currentLeg.durationSec > 0 &&
      currentLeg.distanceM > 0
    ) {
      const ratio = Math.min(1, distanceToNextMeters / currentLeg.distanceM);
      return Math.max(30, Math.round(currentLeg.durationSec * ratio));
    }
    const effSpeedMs = Math.max((driverLocation.speed || 42) / 3.6, 4.17);
    return Math.round(distanceToNextMeters / effSpeedMs);
  }, [nextStop, currentLeg, distanceToNextMeters, driverLocation.speed]);

  // Giờ ETA dự kiến tới `nextStop` (chuẩn múi giờ VN)
  const etaTimeStr = useMemo<string>(() => {
    if (!nextStop) return '--:--';
    const etaDate = new Date(Date.now() + durationToNextSec * 1000);
    return formatVNClockHHMM(etaDate);
  }, [nextStop, durationToNextSec]);

  const licensePlate = useMemo<string>(() => {
    if (!trip?.vehicleLabel) return 'Đang cập nhật';
    const parts = trip.vehicleLabel.split('•');
    return parts.length > 1 ? parts[parts.length - 1].trim() : trip.vehicleLabel;
  }, [trip?.vehicleLabel]);

  /**
   * Bước 1: Tài xế báo "Đã đến điểm hẹn" (`ARRIVED`)
   * Artifact 4 Fix:
   * - CHỈ dịch chuyển toạ độ nếu đang ở SIMULATOR mode; khi REAL mode gửi chính GPS thật!
   * - Không nuốt lỗi trong catch làm sai lệch trạng thái UI.
   */
  const handleMarkStopArrived = useCallback(
    async (stop: DriverRouteStop) => {
      if (!trip || isSubmittingStop) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setIsSubmittingStop(true);

      if (isSimulatorMode) {
        setIsSimulating(false);
        jumpDirectlyToCoordinate(stop.latitude, stop.longitude, 0);
      }

      const reportLat = isSimulatorMode ? stop.latitude : driverLocation.latitude;
      const reportLng = isSimulatorMode ? stop.longitude : driverLocation.longitude;
      const cleanName = sanitizePersonName(stop.passengerName, 'hành khách');

      try {
        const res = await updateDriverStopStatus(trip.id, stop.id, {
          status: 'ARRIVED',
          currentLat: reportLat,
          currentLng: reportLng,
        });

        setRouteStops((prev) =>
          prev.map((item) =>
            item.id === stop.id
              ? {
                  ...item,
                  status: 'ARRIVED',
                  actualArrival: res?.actualArrival || new Date().toISOString(),
                }
              : item,
          ),
        );

        Toast.show({
          type: 'info',
          text1: 'Đã báo tới điểm hẹn!',
          text2: `Hệ thống đã nhắc ${cleanName} ra xe (chờ tối đa 5 phút).`,
        });
      } catch (err: any) {
        Toast.show({
          type: 'error',
          text1: 'Không thể báo đã đến điểm hẹn',
          text2:
            err?.response?.data?.message ||
            'Vui lòng kiểm tra kết nối mạng và thử lại.',
        });
      } finally {
        setIsSubmittingStop(false);
      }
    },
    [
      trip,
      isSubmittingStop,
      isSimulatorMode,
      setIsSimulating,
      jumpDirectlyToCoordinate,
      driverLocation.latitude,
      driverLocation.longitude,
    ],
  );

  /**
   * Bước 2: Tài xế xác nhận hoàn tất Đón / Trả / Tới đích (`COMPLETED`)
   * Artifact 4 Fix: CHỈ nhảy toạ độ nếu đang ở SIMULATOR mode!
   */
  const handleExecuteConfirmCompleted = useCallback(async () => {
    if (!trip || !confirmCompleteStop || isSubmittingStop) return;
    const stop = confirmCompleteStop;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIsSubmittingStop(true);

    if (isSimulatorMode) {
      jumpDirectlyToCoordinate(stop.latitude, stop.longitude, 0);
    }

    const reportLat = isSimulatorMode ? stop.latitude : driverLocation.latitude;
    const reportLng = isSimulatorMode ? stop.longitude : driverLocation.longitude;
    const cleanName = sanitizePersonName(stop.passengerName, 'khách');

    try {
      const res = await updateDriverStopStatus(trip.id, stop.id, {
        status: 'COMPLETED',
        currentLat: reportLat,
        currentLng: reportLng,
      });

      if (res?.nextLeg) {
        setCurrentLeg(res.nextLeg);
      }

      if (isSimulatorMode) {
        // Sau khi xác nhận xong trạm ở SIMULATOR: dừng xe chờ tại trạm này, vẽ chặng mới & thu gọn sheet để xem bản đồ
        setIsSimulating(false);
        setServerAnchorCoord({ lat: stop.latitude, lng: stop.longitude });
        if (res?.nextStop) {
          requestSheetSnap(0);
        }
      }

      setRouteStops((prev) =>
        prev.map((item) => {
          if (item.id === stop.id) {
            return {
              ...item,
              status: 'COMPLETED' as const,
              actualDeparture:
                res?.actualDeparture || new Date().toISOString(),
            };
          }
          if (
            res?.nextStop &&
            String(res.nextStop.id) === String(item.id) &&
            res.nextStop.status === 'ARRIVED'
          ) {
            return {
              ...item,
              status: 'ARRIVED' as const,
              actualArrival: new Date().toISOString(),
            };
          }
          return item;
        }),
      );

      setConfirmCompleteStop(null);

      const isPickup = stop.stopType === 'PICKUP';
      const isDropoff = stop.stopType === 'DROPOFF';

      Toast.show({
        type: 'success',
        text1: isPickup
          ? `Đã đón ${cleanName} lên xe!`
          : isDropoff
          ? `Đã trả ${cleanName} an toàn!`
          : 'Đã đến bến đích!',
        text2: res?.nextStop
          ? isSimulatorMode
            ? `Đã vẽ chặng kế tới: ${parseEnRouteAddress(res.nextStop.address, { forDriver: true }).cleanAddress}. Bấm "Chạy trạm" để đi tiếp.`
            : `Đang chuyển chặng tới: ${parseEnRouteAddress(res.nextStop.address, { forDriver: true }).cleanAddress}`
          : 'Toàn bộ điểm dừng đã hoàn tất. Bạn có thể kết thúc chuyến.',
      });
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Không thể cập nhật điểm dừng',
        text2: err?.response?.data?.message || 'Vui lòng thử lại.',
      });
    } finally {
      setIsSubmittingStop(false);
    }
  }, [
    trip,
    confirmCompleteStop,
    isSubmittingStop,
    isSimulatorMode,
    setIsSimulating,
    requestSheetSnap,
    jumpDirectlyToCoordinate,
    driverLocation.latitude,
    driverLocation.longitude,
  ]);

  /**
   * Xử lý Khách vắng mặt (`No-Show` -> `SKIPPED` + Cascade SKIPPED điểm trả + VietMap vẽ thẳng sang khách kế)
   */
  const handleExecuteNoShowSkip = useCallback(async () => {
    if (!trip || !confirmNoShowStop || isSubmittingStop) return;
    const stop = confirmNoShowStop;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIsSubmittingStop(true);
    const cleanName = sanitizePersonName(stop.passengerName, 'khách');

    try {
      const res = await updateDriverStopStatus(trip.id, stop.id, {
        status: 'SKIPPED',
        note: selectedNoShowReason,
        currentLat: driverLocation.latitude,
        currentLng: driverLocation.longitude,
      });

      if (res?.nextLeg) {
        setCurrentLeg(res.nextLeg);
      }

      if (isSimulatorMode) {
        setIsSimulating(false);
        setServerAnchorCoord({
          lat:
            Math.abs(driverLocation.latitude) > 0.1
              ? driverLocation.latitude
              : stop.latitude,
          lng:
            Math.abs(driverLocation.longitude) > 0.1
              ? driverLocation.longitude
              : stop.longitude,
        });
        requestSheetSnap(0);
      }

      const cascadedIds = new Set(
        (res?.cascadedStopIds || []).map((id) => String(id)),
      );

      setRouteStops((prev) =>
        prev.map((item) => {
          if (item.id === stop.id || cascadedIds.has(item.id)) {
            return {
              ...item,
              status: 'SKIPPED' as const,
              actualDeparture: new Date().toISOString(),
            };
          }
          if (
            stop.bookingId &&
            item.bookingId === stop.bookingId &&
            item.stopType === 'DROPOFF'
          ) {
            return {
              ...item,
              status: 'SKIPPED' as const,
            };
          }
          return item;
        }),
      );

      setConfirmNoShowStop(null);

      Toast.show({
        type: 'info',
        text1: `Đã ghi nhận ${cleanName} vắng mặt (No-Show)`,
        text2: isSimulatorMode
          ? 'Đã vẽ thẳng chặng sang trạm kế tiếp. Bấm "Chạy trạm" để tiếp tục mô phỏng.'
          : 'Đã tự động bỏ qua điểm đón/trả của khách này và vẽ tuyến sang trạm kế tiếp.',
      });
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Không thể báo vắng mặt',
        text2: err?.response?.data?.message || 'Vui lòng thử lại.',
      });
    } finally {
      setIsSubmittingStop(false);
    }
  }, [
    trip,
    confirmNoShowStop,
    isSubmittingStop,
    isSimulatorMode,
    setIsSimulating,
    requestSheetSnap,
    selectedNoShowReason,
    driverLocation.latitude,
    driverLocation.longitude,
  ]);

  /**
   * Kết thúc chuyến đi (`PATCH /v1/trips/:id/complete`)
   * Hiển thị bảng kê minh bạch 3 dòng: Tổng tiền vé / Phí nền tảng (-10%) / Thực nhận về ví
   */
  const handleCompleteTrip = useCallback(async () => {
    if (!trip) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    const unfinishedPassengerStops = routeStops.filter(
      (s) =>
        (s.stopType === 'PICKUP' || s.stopType === 'DROPOFF') &&
        s.status !== 'COMPLETED' &&
        s.status !== 'SKIPPED',
    );

    if (unfinishedPassengerStops.length > 0) {
      Alert.alert(
        'Chưa hoàn tất điểm đón/trả khách',
        `Còn ${unfinishedPassengerStops.length} điểm dừng hành khách chưa xác nhận. Vui lòng hoàn tất đón/trả (hoặc báo vắng mặt No-Show) trước khi kết thúc chuyến.`,
      );
      return;
    }

    try {
      setIsSubmittingStop(true);
      setIsSimulating(false);
      const res = await completeDriverTrip(trip.id);
      const feeRate = res.platformFeeRate ?? 0.1;
      const gross =
        res.grossEarnings ??
        (res.netEarnings !== undefined && res.platformFee !== undefined
          ? res.netEarnings + res.platformFee
          : Math.round((res.totalEarnings ?? trip.earnings ?? 0) / (1 - feeRate)));
      const fee = res.platformFee ?? Math.round(gross * feeRate);
      const net = res.netEarnings ?? res.totalEarnings ?? Math.max(0, gross - fee);

      setCompletionSummary({
        completedBookingsCount:
          res.completedBookingsCount ?? trip.passengers.length,
        noShowBookingsCount: res.noShowBookingsCount ?? 0,
        grossEarnings: gross,
        platformFeeRate: feeRate,
        platformFee: fee,
        netEarnings: net,
      });
    } catch (err: any) {
      Alert.alert(
        'Không thể kết thúc chuyến',
        err?.response?.data?.message ||
          'Vui lòng kiểm tra lại trạng thái các điểm dừng.',
      );
    } finally {
      setIsSubmittingStop(false);
    }
  }, [trip, routeStops, setIsSimulating]);

  const handleCallPassenger = useCallback((phone?: string, name?: string) => {
    if (!phone) {
      Toast.show({
        type: 'info',
        text1: 'Chưa có số điện thoại hành khách',
      });
      return;
    }
    const cleanName = sanitizePersonName(name, 'Hành khách');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert(`Gọi cho ${cleanName}`, `Số điện thoại: ${phone}`, [
      { text: 'Huỷ', style: 'cancel' },
      {
        text: 'Gọi ngay',
        onPress: () => {
          Linking.openURL(`tel:${phone}`);
        },
      },
    ]);
  }, []);

  const handleChatPassenger = useCallback(
    (name?: string, bookingId?: number, phone?: string) => {
      const cleanName = sanitizePersonName(name, 'Hành khách');
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      if (bookingId) {
        setChatPassenger({ bookingId, name: cleanName, phone });
        setIsChatVisible(true);
      } else {
        Toast.show({
          type: 'info',
          text1: `Không tìm thấy phòng chat cho ${cleanName}`,
        });
      }
    },
    [],
  );

  const handleOpenExternalNavigation = useCallback(
    (targetStop?: DriverRouteStop | null) => {
      const stopToNavigate = targetStop || nextStop;
      if (!stopToNavigate) {
        Toast.show({
          type: 'info',
          text1: 'Đã hoàn thành mọi điểm dừng trên lộ trình',
        });
        return;
      }

      const parsed = parseEnRouteAddress(stopToNavigate.address, {
        mode: stopToNavigate.phase === 'ROUTE' ? 'EN_ROUTE' : 'DOOR_TO_DOOR',
        forDriver: true,
      });
      const cleanName = stopToNavigate.passengerName
        ? sanitizePersonName(stopToNavigate.passengerName, '')
        : '';

      promptExternalNavigation({
        lat: stopToNavigate.latitude,
        lng: stopToNavigate.longitude,
        label: cleanName
          ? `${cleanName} - ${parsed.cleanAddress}`
          : parsed.cleanAddress,
      });
    },
    [nextStop],
  );

  /**
   * SOS thật: Ghi nhận sự cố + toạ độ GPS lên Backend (gửi cảnh báo Admin) và kết nối hotline
   */
  const handleSOS = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(
      'Cảnh báo Khẩn cấp SOS',
      'Hệ thống sẽ gửi ngay toạ độ GPS khẩn cấp tới Trung tâm điều hành SmartRide và kết nối tổng đài cứu hộ 1900 6868.',
      [
        { text: 'Đóng', style: 'cancel' },
        {
          text: 'Gửi SOS & Gọi cứu hộ',
          style: 'destructive',
          onPress: async () => {
            let hotline = '19006868';
            if (trip?.id) {
              try {
                const res = await reportDriverTripSos(trip.id, {
                  lat: driverLocation.latitude,
                  lng: driverLocation.longitude,
                  note: 'Tài xế kích hoạt SOS từ màn hình dẫn đường',
                });
                hotline = res?.hotline || hotline;
                Toast.show({
                  type: 'error',
                  text1: `Đã gửi tín hiệu SOS (${res?.incidentRef || 'KHẨN CẤP'})`,
                  text2: 'Trung tâm điều hành đã nhận toạ độ GPS của bạn.',
                });
              } catch {
                // Vẫn cho phép gọi hotline ngay cả khi mất mạng
              }
            }
            Linking.openURL(`tel:${hotline}`).catch(() => undefined);
          },
        },
      ],
    );
  }, [trip?.id, driverLocation.latitude, driverLocation.longitude]);

  /**
   * Báo trễ giờ thật: mở Modal chọn mức trễ (+10p/+15p/+30p) & lý do -> gọi API gửi tới toàn bộ hành khách
   */
  const handleOpenDelayModal = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsDelayModalVisible(true);
  }, []);

  const handleSubmitDelayReport = useCallback(async () => {
    if (!trip?.id || isSendingDelay) return;
    setIsSendingDelay(true);
    try {
      const res = await reportDriverTripDelay(trip.id, {
        delayMinutes: selectedDelayMin,
        reason: selectedDelayReason,
      });
      setIsDelayModalVisible(false);
      Toast.show({
        type: 'success',
        text1: `Đã gửi cảnh báo trễ +${selectedDelayMin} phút`,
        text2: `Đã thông báo tới ${res?.notifiedPassengersCount ?? 0} hành khách và cập nhật màn hình theo dõi.`,
      });
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Không thể gửi báo trễ',
        text2: err?.response?.data?.message || 'Vui lòng thử lại.',
      });
    } finally {
      setIsSendingDelay(false);
    }
  }, [trip?.id, isSendingDelay, selectedDelayMin, selectedDelayReason]);

  const handleBack = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsSimulating(false);
    router.back();
  }, [router, setIsSimulating]);

  /**
   * Đặt lại chuyến đi test — CHỈ dùng trong SIMULATOR mode
   */
  const handleResetTripTest = useCallback(() => {
    if (!trip || !isSimulatorMode) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(
      'Đặt lại chuyến đi (Simulator)',
      'Khôi phục các điểm dừng trên chuyến về trạng thái ban đầu để chạy kiểm thử lại từ đầu?',
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Đặt lại',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsLoading(true);
              const res = await resetDriverTripTest(trip.id);
              let resetOriginLat = trip.routeStops?.[0]?.latitude || 0;
              let resetOriginLng = trip.routeStops?.[0]?.longitude || 0;
              if (res?.trip) {
                const detail = await getDriverTripDetail(trip.id);
                setTrip(detail);
                const normalizedStops = (detail.routeStops || []).map((s) =>
                  s.stopType === 'ORIGIN'
                    ? { ...s, status: 'COMPLETED' as const }
                    : s,
                );
                setRouteStops(normalizedStops);
                const originStop =
                  normalizedStops.find((s) => s.stopType === 'ORIGIN') ||
                  normalizedStops[0];
                if (originStop) {
                  resetOriginLat = originStop.latitude;
                  resetOriginLng = originStop.longitude;
                }
              }
              if (res?.nextLeg) {
                setCurrentLeg(res.nextLeg);
              }
              setIsSimulating(false);
              if (Math.abs(resetOriginLat) > 0.1 && Math.abs(resetOriginLng) > 0.1) {
                setServerAnchorCoord({ lat: resetOriginLat, lng: resetOriginLng });
                jumpDirectlyToCoordinate(resetOriginLat, resetOriginLng, 0);
              }
              requestSheetSnap(0);

              Toast.show({
                type: 'success',
                text1: 'Đã đặt lại chuyến test thành công!',
                text2:
                  'Xe đã về điểm xuất phát ban đầu. Bấm "Chạy trạm" để bắt đầu mô phỏng.',
              });
            } catch (err: any) {
              Toast.show({
                type: 'error',
                text1: 'Không thể đặt lại chuyến test',
                text2: err?.response?.data?.message || err?.message,
              });
            } finally {
              setIsLoading(false);
            }
          },
        },
      ],
    );
  }, [
    trip,
    isSimulatorMode,
    jumpDirectlyToCoordinate,
    setIsSimulating,
    requestSheetSnap,
  ]);

  if (isLoading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={BRAND_COLOR} />
        <Text style={styles.loadingText}>
          Đang khởi tạo bản đồ dẫn đường & đồng bộ lộ trình 3 pha...
        </Text>
      </View>
    );
  }

  const confirmStopParsed = confirmCompleteStop
    ? parseEnRouteAddress(confirmCompleteStop.address, {
        mode:
          confirmCompleteStop.phase === 'ROUTE' ? 'EN_ROUTE' : 'DOOR_TO_DOOR',
        forDriver: true,
      })
    : null;
  const confirmStopCleanName = confirmCompleteStop
    ? sanitizePersonName(confirmCompleteStop.passengerName, 'Bến đích cuối')
    : 'Bến đích cuối';
  const noShowCleanName = confirmNoShowStop
    ? sanitizePersonName(confirmNoShowStop.passengerName, 'hành khách này')
    : 'hành khách này';

  return (
    <View style={styles.container}>
      {/* ─── 0. Khay Simulator ĐỘC LẬP — CHỈ hiện ở route active-trip-simulator ─── */}
      {isSimulatorMode && (
        <SimulatorControlTray
          topInset={insets.top}
          hasNextStop={Boolean(nextStop)}
          isSimulating={isSimulating}
          hasReachedLegEnd={hasReachedLegEnd}
          currentStopNumber={nextStopDisplayNumber}
          totalStopsCount={routeStops.length}
          simSpeed={simSpeed}
          onToggleSimulation={() => {
            if (!isSimulating) {
              requestSheetSnap(0);
            }
            toggleSimulation();
          }}
          onChangeSimSpeed={setSimSpeed}
          onJumpNearStop={() => {
            if (nextStop) {
              requestSheetSnap(0);
              jumpToNearTargetStop(nextStop.latitude, nextStop.longitude);
              Toast.show({
                type: 'info',
                text1: 'Đã đưa xe vào ngưỡng Còn 5 phút (ETA ≤ 5p)',
                text2: 'Đã phát toạ độ mô phỏng qua Socket.IO.',
              });
            }
          }}
          onOpenSimulatorR5={() =>
            router.push({
              pathname: '/simulator' as any,
              params: { tripId: String(trip?.id || 1) },
            })
          }
          onResetTripTest={handleResetTripTest}
          onSwitchToRealMode={() => {
            setIsSimulating(false);
            Toast.show({
              type: 'success',
              text1: 'Đang chuyển sang màn hình GPS thật',
              text2: 'Màn hình GPS thật hoàn toàn tách biệt với Simulator.',
            });
            router.replace({
              pathname: '/(driver)/active-trip' as any,
              params: {
                tripId: String(trip?.id || params.tripId || ''),
                alreadyStarted: '1',
              },
            });
          }}
          onHeightChange={setSimulatorTrayHeight}
        />
      )}

      {/* ─── 1. Top HUD Gradient SmartRide gọn gàng kiểu Grab / Be ─── */}
      <DriverNavHUD
        topInset={insets.top}
        extraTopOffset={isSimulatorMode ? simulatorTrayHeight + 4 : 0}
        speedKmh={driverLocation.speed}
        isSocketConnected={isSocketConnected}
        nextStop={nextStop}
        currentStopNumber={nextStopDisplayNumber}
        totalStopsCount={routeStops.length}
        distanceToNextMeters={distanceToNextMeters}
        etaTimeStr={etaTimeStr}
        onPressBack={handleBack}
        onPressOpenExternalMap={() => handleOpenExternalNavigation(nextStop)}
      />

      {/* ─── 2. Native Map View 3D Follow-Car chuẩn Grab / Be (Single Active Leg bám đường phố thật) ─── */}
      <DriverMapView
        driverLocation={driverLocation}
        licensePlate={licensePlate}
        speedKmh={driverLocation.speed}
        activeLegCoordinates={activeLegFromDriver}
        nextStop={nextStop}
        previousCompletedStop={previousCompletedStop}
        cameraMode={cameraMode}
        onChangeCameraMode={setCameraMode}
        onOpenExternalMaps={() => handleOpenExternalNavigation(nextStop)}
        isSimulatorMode={isSimulatorMode}
        topHudOffset={
          Math.max(insets.top + 8, 14) +
          (isSimulatorMode ? simulatorTrayHeight + 4 : 0) +
          88
        }
        bottomControlsOffset={sheetHeight}
      />

      {/* ─── 3. Bottom Route & Stop Action Sheet (Sạch 100% cho Tài xế chạy thực tế) ─── */}
      <DriverRouteBottomSheet
        bottomInset={insets.bottom}
        routeStops={routeStops}
        nextStop={nextStop}
        clusteredCount={clusteredCount}
        etaLabel={etaTimeStr}
        distanceToNextMeters={distanceToNextMeters}
        durationToNextSec={durationToNextSec}
        isSubmitting={isSubmittingStop}
        externalSnapRequest={externalSnapRequest}
        onSheetHeightChange={setSheetHeight}
        onOpenItineraryPopup={() => setIsItineraryVisible(true)}
        onMarkArrived={handleMarkStopArrived}
        onConfirmCompleted={(stop) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setConfirmCompleteStop(stop);
        }}
        onPromptNoShow={(stop) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setSelectedNoShowReason(NO_SHOW_REASONS[0]);
          setConfirmNoShowStop(stop);
        }}
        onCallPassenger={handleCallPassenger}
        onChatPassenger={handleChatPassenger}
        onOpenExternalMap={handleOpenExternalNavigation}
        onPressSOS={handleSOS}
        onPressBroadcastDelay={handleOpenDelayModal}
        onPressCompleteTrip={handleCompleteTrip}
      />

      {/* ─── 4. Popup Modal: Danh sách Thứ tự Đón / Trả Toàn Tuyến ─── */}
      <RouteItineraryPopup
        visible={isItineraryVisible}
        onClose={() => setIsItineraryVisible(false)}
        routeStops={routeStops}
        nextStop={nextStop}
        isSimulatorMode={isSimulatorMode}
        onCallPassenger={handleCallPassenger}
        onOpenExternalMap={handleOpenExternalNavigation}
        onJumpToStopCoordinate={
          isSimulatorMode
            ? (stop) => {
                jumpDirectlyToCoordinate(stop.latitude, stop.longitude, 0);
                Toast.show({
                  type: 'info',
                  text1: 'Đã dịch chuyển xe mô phỏng tới trạm',
                  text2: parseEnRouteAddress(stop.address, { forDriver: true })
                    .cleanAddress,
                });
              }
            : undefined
        }
      />

      {/* ─── Modal 1: Xác nhận Đón / Trả khách thành công ─── */}
      <Modal
        visible={Boolean(confirmCompleteStop)}
        transparent
        animationType="fade"
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {confirmCompleteStop?.stopType === 'PICKUP'
                  ? 'Xác nhận Đón hành khách'
                  : confirmCompleteStop?.stopType === 'DROPOFF'
                  ? 'Xác nhận Trả hành khách'
                  : 'Xác nhận Tới bến đích'}
              </Text>
              <Pressable
                onPress={() => setConfirmCompleteStop(null)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </Pressable>
            </View>

            <View style={styles.modalBody}>
              <View style={styles.modalUserRow}>
                <View style={styles.modalAvatarBox}>
                  <Users size={22} color="#0084D6" weight="bold" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalUserName}>
                    {confirmStopCleanName}
                  </Text>
                  <Text style={styles.modalUserSub}>
                    {confirmCompleteStop?.stopType === 'DESTINATION'
                      ? 'Hoàn tất lộ trình tại bến đích'
                      : `Số lượng: ${confirmCompleteStop?.passengerCount || 1} ghế • Tự động vẽ chặng kế tiếp`}
                  </Text>
                </View>
              </View>

              <View style={styles.modalAddressBox}>
                <MapPin size={16} color="#059669" weight="fill" />
                <Text style={styles.modalAddressText} numberOfLines={3}>
                  {confirmStopParsed?.isGasStation
                    ? `⛽ ${confirmStopParsed.cleanAddress}`
                    : confirmStopParsed?.cleanAddress}
                </Text>
              </View>
            </View>

            <Pressable
              disabled={isSubmittingStop}
              onPress={handleExecuteConfirmCompleted}
              style={styles.modalConfirmBtn}
            >
              <CheckCircle size={18} color="#FFFFFF" weight="bold" />
              <Text style={styles.modalConfirmText}>
                {confirmCompleteStop?.stopType === 'PICKUP'
                  ? 'Khách đã lên xe • Chuyển chặng kế tiếp'
                  : confirmCompleteStop?.stopType === 'DROPOFF'
                  ? 'Khách đã xuống xe • Chuyển chặng kế tiếp'
                  : 'Xác nhận đã tới đích'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* ─── Modal 2: Xác nhận Khách Vắng Mặt (No-Show Cascade + Chọn lý do) ─── */}
      <Modal
        visible={Boolean(confirmNoShowStop)}
        transparent
        animationType="fade"
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: Colors.error.main }]}>
                Xác nhận Khách Vắng Mặt (No-Show)
              </Text>
              <Pressable
                onPress={() => setConfirmNoShowStop(null)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </Pressable>
            </View>

            <View style={styles.modalBody}>
              <Text style={styles.noShowWarningText}>
                Xác nhận bỏ qua điểm đón của hành khách{' '}
                <Text style={{ fontFamily: FontFamily.bold }}>
                  {noShowCleanName}
                </Text>
                ?
              </Text>

              <View style={styles.reasonListWrap}>
                {NO_SHOW_REASONS.map((reason) => {
                  const selected = selectedNoShowReason === reason;
                  return (
                    <Pressable
                      key={reason}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setSelectedNoShowReason(reason);
                      }}
                      style={[
                        styles.reasonOption,
                        selected && styles.reasonOptionActive,
                      ]}
                    >
                      <View
                        style={[
                          styles.reasonRadio,
                          selected && styles.reasonRadioActive,
                        ]}
                      />
                      <Text style={styles.reasonOptionText}>{reason}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.noShowSubText}>
                • Đặt chỗ chuyển sang trạng thái{' '}
                <Text style={{ fontFamily: FontFamily.bold }}>NO_SHOW</Text>.
                {'\n'}• Điểm trả của khách ở Pha 3 tự động bỏ qua & VietMap vẽ thẳng tới trạm kế tiếp.
              </Text>
            </View>

            <View style={styles.noShowModalBtns}>
              <Pressable
                onPress={() => setConfirmNoShowStop(null)}
                style={styles.noShowCancelBtn}
              >
                <Text style={styles.noShowCancelText}>Đợi thêm</Text>
              </Pressable>

              <Pressable
                disabled={isSubmittingStop}
                onPress={handleExecuteNoShowSkip}
                style={styles.noShowConfirmBtn}
              >
                <WarningCircle size={17} color="#FFFFFF" weight="bold" />
                <Text style={styles.noShowConfirmText}>Xác nhận Vắng mặt</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ─── Modal 3: Báo trễ giờ thật tới toàn bộ Hành khách ─── */}
      <Modal
        visible={isDelayModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsDelayModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Báo trễ giờ tới hành khách</Text>
              <Pressable
                onPress={() => setIsDelayModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={Colors.neutral[600]} />
              </Pressable>
            </View>

            <View style={styles.modalBody}>
              <Text style={styles.delayLabel}>Thời gian dự kiến trễ:</Text>
              <View style={styles.delayChipsRow}>
                {DELAY_OPTIONS.map((opt) => {
                  const active = selectedDelayMin === opt.minutes;
                  return (
                    <Pressable
                      key={opt.minutes}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setSelectedDelayMin(opt.minutes);
                      }}
                      style={[
                        styles.delayMinChip,
                        active && styles.delayMinChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.delayMinChipText,
                          active && styles.delayMinChipTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.delayLabel}>Lý do gửi khách:</Text>
              <View style={styles.reasonListWrap}>
                {DELAY_REASONS.map((r) => {
                  const selected = selectedDelayReason === r;
                  return (
                    <Pressable
                      key={r}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setSelectedDelayReason(r);
                      }}
                      style={[
                        styles.reasonOption,
                        selected && styles.reasonOptionActive,
                      ]}
                    >
                      <View
                        style={[
                          styles.reasonRadio,
                          selected && styles.reasonRadioActive,
                        ]}
                      />
                      <Text style={styles.reasonOptionText}>{r}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Pressable
              disabled={isSendingDelay}
              onPress={handleSubmitDelayReport}
              style={[styles.modalConfirmBtn, { backgroundColor: '#D97706' }]}
            >
              {isSendingDelay ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Clock size={18} color="#FFFFFF" weight="bold" />
              )}
              <Text style={styles.modalConfirmText}>
                Gửi thông báo trễ +{selectedDelayMin} phút
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* ─── Modal 4: Hoàn tất Chuyến Đi & Bảng kê Quyết toán Ví (Trừ 10% phí nền tảng) ─── */}
      <Modal
        visible={Boolean(completionSummary)}
        transparent
        animationType="slide"
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { padding: Spacing.xl }]}>
            <View style={styles.celebrationIconBox}>
              <Sparkle size={36} color="#FFFFFF" weight="fill" />
            </View>

            <Text style={styles.celebrateTitle}>Chuyến xe Hoàn thành!</Text>
            <Text style={styles.celebrateSub}>
              Bạn đã hoàn tất lộ trình {trip?.origin} ➔ {trip?.destination}.
            </Text>

            <View style={styles.earningsBreakdownBox}>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Số vé hoàn thành</Text>
                <Text style={styles.breakdownValue}>
                  {completionSummary?.completedBookingsCount || 0} vé
                </Text>
              </View>

              {(completionSummary?.noShowBookingsCount || 0) > 0 && (
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>
                    Vé vắng mặt (No-Show, giữ 100%)
                  </Text>
                  <Text
                    style={[
                      styles.breakdownValue,
                      { color: '#B45309' },
                    ]}
                  >
                    {completionSummary?.noShowBookingsCount} vé
                  </Text>
                </View>
              )}

              <View style={styles.breakdownDivider} />

              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Tổng tiền vé chuyến đi</Text>
                <Text style={styles.breakdownValue}>
                  {(completionSummary?.grossEarnings || 0).toLocaleString(
                    'vi-VN',
                  )}{' '}
                  đ
                </Text>
              </View>

              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>
                  Phí nền tảng (
                  {Math.round((completionSummary?.platformFeeRate ?? 0.1) * 100)}
                  %)
                </Text>
                <Text style={[styles.breakdownValue, { color: '#DC2626' }]}>
                  −
                  {(completionSummary?.platformFee || 0).toLocaleString(
                    'vi-VN',
                  )}{' '}
                  đ
                </Text>
              </View>

              <View style={styles.breakdownDivider} />

              <View style={styles.breakdownTotalRow}>
                <Text style={styles.totalEarnLabel}>Thực nhận về ví</Text>
                <Text style={styles.totalEarnValue}>
                  +
                  {(completionSummary?.netEarnings || 0).toLocaleString(
                    'vi-VN',
                  )}{' '}
                  đ
                </Text>
              </View>
            </View>

            <Pressable
              onPress={() => {
                setCompletionSummary(null);
                router.replace('/(driver)/trips' as any);
              }}
              style={styles.finishSummaryBtn}
            >
              <Text style={styles.finishSummaryText}>
                Về danh sách Chuyến xe
              </Text>
              <ArrowRight size={18} color="#FFFFFF" weight="bold" />
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Quick Chat Modal với hành khách */}
      <QuickChatModal
        visible={isChatVisible}
        onClose={() => {
          setIsChatVisible(false);
          setChatPassenger(null);
        }}
        bookingId={chatPassenger?.bookingId ?? null}
        initialPartnerName={chatPassenger?.name}
        initialPartnerPhone={chatPassenger?.phone}
        initialRole="PASSENGER"
      />
    </View>
  );
}

/**
 * Route mặc định `/(driver)/active-trip` — KHÓA CỨNG chế độ REAL (GPS thật 100%).
 * Không bao giờ có Simulator UI hay nhận trạng thái thừa từ `/(driver)/active-trip-simulator`.
 */
export default function RealActiveTripScreen() {
  return <ActiveTripScreenBase lockedMode="REAL" />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: 12,
  },
  loadingText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.sm,
    color: '#475569',
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: Spacing.lg,
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: '#0F172A',
    flex: 1,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    gap: 12,
  },
  modalUserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  modalAvatarBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F0F9FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalUserName: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: '#0F172A',
  },
  modalUserSub: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
  },
  modalAddressBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modalAddressText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: '#334155',
    lineHeight: 18,
  },
  modalConfirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#059669',
    paddingVertical: 14,
    borderRadius: Radius.lg,
  },
  modalConfirmText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  noShowWarningText: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
    color: '#1E293B',
    lineHeight: 20,
  },
  noShowSubText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 18,
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    padding: 10,
  },
  reasonListWrap: {
    gap: 8,
  },
  reasonOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  reasonOptionActive: {
    borderColor: '#0084D6',
    backgroundColor: '#F0F9FF',
  },
  reasonRadio: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#94A3B8',
  },
  reasonRadioActive: {
    borderColor: '#0084D6',
    backgroundColor: '#0084D6',
  },
  reasonOptionText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: '#1E293B',
  },
  noShowModalBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  noShowCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: Radius.lg,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noShowCancelText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#475569',
  },
  noShowConfirmBtn: {
    flex: 1.4,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 12,
    borderRadius: Radius.lg,
    backgroundColor: Colors.error.main,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noShowConfirmText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },
  delayLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#334155',
  },
  delayChipsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  delayMinChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  delayMinChipActive: {
    borderColor: '#D97706',
    backgroundColor: '#FEF3C7',
  },
  delayMinChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#475569',
  },
  delayMinChipTextActive: {
    color: '#B45309',
  },
  celebrationIconBox: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  celebrateTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 21,
    color: '#0F172A',
    textAlign: 'center',
  },
  celebrateSub: {
    fontFamily: FontFamily.medium,
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
  },
  earningsBreakdownBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  breakdownLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: '#475569',
  },
  breakdownValue: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  breakdownDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 2,
  },
  breakdownTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  totalEarnLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#0F172A',
  },
  totalEarnValue: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
    color: '#059669',
  },
  finishSummaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#0084D6',
    paddingVertical: 14,
    borderRadius: Radius.lg,
  },
  finishSummaryText: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
});
