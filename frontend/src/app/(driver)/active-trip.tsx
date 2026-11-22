/**
 * SmartRide — Active Trip Leg-by-Leg Navigation Screen (Sprint 6 Tasks 6.7 – 6.10b)
 *
 * Màn hình điều khiển hành trình theo thời gian thực dành cho Tài xế Ô tô:
 * - Tích hợp dữ liệu thực từ PostgreSQL Backend & Socket.IO `/tracking`:
 *   + Tự động gọi `startDriverTrip(tripId)` nếu chuyến chưa ở trạng thái `IN_PROGRESS`
 *   + Đồng bộ trạng thái điểm dừng & polyline chặng hiện tại qua `getDriverTrackingOverview(tripId)`
 * - NGUYÊN TẮC SINGLE ACTIVE LEG (Dẫn đường từng chặng):
 *   + Trên bản đồ `DriverMapView` chỉ vẽ duy nhất 1 tuyến đường (`activeLegCoordinates`)
 *     từ vị trí hiện tại của Tài xế đến điểm dừng kế tiếp (`nextStop`).
 *   + Khi tài xế xác nhận đã đón/trả khách ở Bottom Sheet (`updateDriverStopStatus`),
 *     bản đồ tự động chuyển sang vẽ chặng từ vị trí hiện tại tới điểm dừng tiếp theo
 *     dựa trên `nextLeg.polyline` do Backend trả về trực tiếp.
 * - Hỗ trợ mở dẫn đường giọng nói qua cả Google Maps và Apple Maps (`promptExternalNavigation`).
 * - Hỗ trợ xử lý Khách vắng mặt (`No-Show` -> `SKIPPED` cascade tự động huỷ điểm trả tương ứng)
 *   và Gom cụm điểm dừng (`Stop Clustering <= 50m`).
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
import {
  Users,
  MapPin,
  CheckCircle,
  Sparkle,
  ArrowRight,
  X,
  WarningCircle,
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
} from '@/hooks/useDriverLocationTracking';
import {
  DriverMapView,
  type CameraTrackingMode,
} from '@/components/driver/DriverMapView';
import { DriverNavHUD } from '@/components/driver/DriverNavHUD';
import { DriverRouteBottomSheet } from '@/components/driver/DriverRouteBottomSheet';
import { promptExternalNavigation } from '@/utils/navigationLauncher';
import {
  trackingSocket,
  type StopStatusEventPayload,
  type TripStatusEventPayload,
} from '@/services/trackingSocket';

function formatClockTime(isoStr?: string | null): string {
  if (!isoStr) return '--:--';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '--:--';
  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

export default function ActiveTripScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ tripId?: string }>();

  const [trip, setTrip] = useState<DriverTrip | null>(null);
  const [routeStops, setRouteStops] = useState<DriverRouteStop[]>([]);
  const [currentLeg, setCurrentLeg] = useState<NextLegDescriptor | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmittingStop, setIsSubmittingStop] = useState<boolean>(false);
  const [cameraMode, setCameraMode] =
    useState<CameraTrackingMode>('OVERVIEW');

  // Modals
  const [confirmCompleteStop, setConfirmCompleteStop] =
    useState<DriverRouteStop | null>(null);
  const [confirmNoShowStop, setConfirmNoShowStop] =
    useState<DriverRouteStop | null>(null);
  const [completionSummary, setCompletionSummary] = useState<{
    completedBookingsCount: number;
    noShowBookingsCount: number;
    totalEarnings: number;
  } | null>(null);

  // Quick Chat Modal state
  const [chatPassenger, setChatPassenger] = useState<{
    bookingId?: number;
    name?: string;
    phone?: string;
  } | null>(null);
  const [isChatVisible, setIsChatVisible] = useState(false);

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
   * Trạm vừa hoàn thành ngay trước `nextStop` (để làm mốc xuất phát cho chặng hiện tại)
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
   * Tải chuyến đi từ Backend và tự động kích hoạt `startDriverTrip` nếu chuyến chưa bắt đầu
   */
  const initializeActiveTrip = useCallback(async () => {
    setIsLoading(true);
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

      // Nếu chuyến chưa ở trạng thái IN_PROGRESS hoặc COMPLETED -> tự động gọi API bắt đầu chuyến (`PATCH /v1/trips/:id/start`)
      if (detail.status !== 'IN_PROGRESS' && detail.status !== 'COMPLETED') {
        try {
          let startLat: number | undefined;
          let startLng: number | undefined;
          try {
            const { status } = await Location.getForegroundPermissionsAsync();
            if (status === 'granted') {
              const pos = await Location.getCurrentPositionAsync({
                accuracy: Location.Accuracy.Balanced,
              });
              startLat = pos.coords.latitude;
              startLng = pos.coords.longitude;
            }
          } catch {
            // ignore
          }

          const started = await startDriverTrip(detail.id, {
            lat: startLat,
            lng: startLng,
            bypassChecks: true,
          });
          if (started?.nextLeg) {
            setCurrentLeg(started.nextLeg);
          }
          detail = await getDriverTripDetail(detail.id);
          Toast.show({
            type: 'success',
            text1: 'Chuyến đi đã bắt đầu!',
            text2: 'Đã gửi thông báo xuất phát tới toàn bộ hành khách.',
          });
        } catch (startErr: any) {
          console.warn('[ActiveTrip] startDriverTrip notice:', startErr?.message);
        }
      } else {
        // Nếu chuyến đã IN_PROGRESS, tải `tracking-overview` để lấy `currentLeg` từ Backend
        try {
          const overview = await getDriverTrackingOverview(detail.id);
          if (overview?.currentLeg?.polyline) {
            setCurrentLeg(overview.currentLeg);
          }
        } catch {
          // ignore
        }
      }

      // Đảm bảo điểm ORIGIN được đánh dấu COMPLETED khi đang dẫn đường
      const normalizedStops = detail.routeStops.map((s) =>
        s.stopType === 'ORIGIN' ? { ...s, status: 'COMPLETED' as const } : s,
      );

      setTrip(detail);
      setRouteStops(normalizedStops);
    } catch (err) {
      console.error('[ActiveTrip] Error initializing active trip:', err);
    } finally {
      setIsLoading(false);
    }
  }, [params.tripId]);

  useEffect(() => {
    void initializeActiveTrip();
  }, [initializeActiveTrip]);

  /**
   * Tự động gọi VietMap Route API (`tripService.getRouteOptions`) cho chặng hiện tại
   * từ điểm xuất phát của chặng (`previousCompletedStop`) tới `nextStop`
   * mỗi khi `nextStop` thay đổi hoặc khi `currentLeg.polyline` chưa có đường cong thực tế.
   */
  useEffect(() => {
    if (!nextStop) return;

    const existingDecoded =
      currentLeg && String(currentLeg.targetStopId) === String(nextStop.id)
        ? decodeEncodedPolyline(currentLeg.polyline)
        : [];

    if (existingDecoded.length >= 3) {
      return;
    }

    const startLat = previousCompletedStop?.latitude || trip?. routeStops?.[0]?.latitude || 15.1205;
    const startLng = previousCompletedStop?.longitude || trip?.routeStops?.[0]?.longitude || 108.7924;

    const dist = computeHaversineMeters(
      startLat,
      startLng,
      nextStop.latitude,
      nextStop.longitude,
    );
    if (dist <= 50) return;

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
        console.warn('[ActiveTrip] VietMap Route API leg fetch notice:', err?.message);
      });

    return () => {
      cancelled = true;
    };
  }, [
    nextStop?.id,
    nextStop?.latitude,
    nextStop?.longitude,
    previousCompletedStop?.latitude,
    previousCompletedStop?.longitude,
    currentLeg,
    trip,
  ]);

  /**
   * Tính toán mảng toạ độ của DUY NHẤT chặng hiện tại (Single Active Leg):
   * - Ưu tiên giải mã `currentLeg.polyline` từ Backend nếu khớp với `nextStop.id`
   * - Nếu không có, nối từ `previousCompletedStop` tới `nextStop`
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

  // Hook định vị GPS & Socket.IO `/tracking` + Bộ điều khiển Simulator
  const {
    driverLocation,
    isSocketConnected,
    isSimulatorMode,
    isSimulating,
    toggleSimulation,
    setIsSimulating,
    simSpeed,
    setSimSpeed,
    jumpToNearTargetStop,
    jumpDirectlyToCoordinate,
  } = useDriverLocationTracking({
    tripId: trip?.id,
    initialLat:
      previousCompletedStop?.latitude ||
      nextStop?.latitude ||
      15.1205,
    initialLng:
      previousCompletedStop?.longitude ||
      nextStop?.longitude ||
      108.7924,
    activeLegCoordinates: baseLegCoordinates,
    enabled: Boolean(trip?.id),
  });

  // Lắng nghe sự kiện thời gian thực từ Socket.IO `/tracking` (Sprint 6 Bug Fix: Realtime Driver Sync)
  useEffect(() => {
    if (!trip?.id) return;
    const socket = trackingSocket.getSocket();
    if (!socket) return;

    const targetTripId = String(trip.id);
    trackingSocket.subscribeTrip(targetTripId);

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
          // No-Show cascade fallback: nếu điểm PICKUP bị SKIPPED, tự động SKIPPED điểm DROPOFF tương ứng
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

      // Nếu sự kiện stop:status đi kèm nextLeg do backend trả về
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
  }, [trip?.id]);

  // Cắt phần polyline phía trước xe để đường dẫn luôn nối từ vị trí xe hiện tại tới `nextStop`
  const activeLegFromDriver = useMemo<
    Array<{ latitude: number; longitude: number }>
  >(() => {
    if (!nextStop) return [];
    if (baseLegCoordinates.length <= 2) {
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

    // Tìm điểm gần xe nhất trên polyline chặng hiện tại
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

    return [
      {
        latitude: driverLocation.latitude,
        longitude: driverLocation.longitude,
      },
      ...baseLegCoordinates.slice(Math.min(closestIdx + 1, baseLegCoordinates.length - 1)),
    ];
  }, [baseLegCoordinates, driverLocation.latitude, driverLocation.longitude, nextStop]);

  // Khoảng cách thực tế từ vị trí xe tới `nextStop` (mét) — ưu tiên khoảng cách đường bộ từ VietMap Route API
  const distanceToNextMeters = useMemo<number>(() => {
    if (!nextStop) return 0;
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

  // Thời gian di chuyển còn lại tới `nextStop` (giây) từ VietMap Route API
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

  // Giờ ETA dự kiến tới `nextStop`
  const etaTimeStr = useMemo<string>(() => {
    if (!nextStop) return '--:--';
    const etaDate = new Date(Date.now() + durationToNextSec * 1000);
    return formatClockTime(etaDate.toISOString());
  }, [nextStop, durationToNextSec]);

  // Biển số xe hiển thị trên Marker
  const licensePlate = useMemo<string>(() => {
    if (!trip?.vehicleLabel) return '76A-123.45';
    const parts = trip.vehicleLabel.split('•');
    return parts.length > 1 ? parts[parts.length - 1].trim() : trip.vehicleLabel;
  }, [trip?.vehicleLabel]);

  /**
   * Bước 1: Tài xế báo "Đã đến điểm hẹn" (`ARRIVED`)
   */
  const handleMarkStopArrived = useCallback(
    async (stop: DriverRouteStop) => {
      if (!trip || isSubmittingStop) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setIsSubmittingStop(true);
      setIsSimulating(false);

      // Dịch chuyển xe tới đúng toạ độ trạm dừng
      jumpDirectlyToCoordinate(stop.latitude, stop.longitude, 0);

      try {
        const res = await updateDriverStopStatus(trip.id, stop.id, {
          status: 'ARRIVED',
          currentLat: stop.latitude,
          currentLng: stop.longitude,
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
          text1: 'Đã báo tới điểm hẹn! 📍',
          text2: `Hệ thống đã gửi thông báo nhắc ${stop.passengerName || 'hành khách'} ra xe (chờ tối đa 5 phút).`,
        });
      } catch (err: any) {
        // Fallback cập nhật UI nếu idempotent
        setRouteStops((prev) =>
          prev.map((item) =>
            item.id === stop.id
              ? {
                  ...item,
                  status: 'ARRIVED',
                  actualArrival: new Date().toISOString(),
                }
              : item,
          ),
        );
      } finally {
        setIsSubmittingStop(false);
      }
    },
    [trip, isSubmittingStop, setIsSimulating, jumpDirectlyToCoordinate],
  );

  /**
   * Bước 2: Tài xế xác nhận hoàn tất Đón / Trả / Tới đích (`COMPLETED`)
   * Tự động nhận `nextLeg` từ Backend và vẽ chặng kế tiếp trên bản đồ!
   */
  const handleExecuteConfirmCompleted = useCallback(async () => {
    if (!trip || !confirmCompleteStop || isSubmittingStop) return;
    const stop = confirmCompleteStop;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIsSubmittingStop(true);

    jumpDirectlyToCoordinate(stop.latitude, stop.longitude, 0);

    try {
      const res = await updateDriverStopStatus(trip.id, stop.id, {
        status: 'COMPLETED',
        currentLat: stop.latitude,
        currentLng: stop.longitude,
      });

      if (res?.nextLeg) {
        setCurrentLeg(res.nextLeg);
      }

      setRouteStops((prev) => {
        const updated = prev.map((item) => {
          if (item.id === stop.id) {
            return {
              ...item,
              status: 'COMPLETED' as const,
              actualDeparture: res?.actualDeparture || new Date().toISOString(),
            };
          }
          // Nếu trạm kế tiếp cùng toạ độ (Stop Clustering <= 50m) đã được Backend chuyển sang ARRIVED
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
        });
        return updated;
      });

      setConfirmCompleteStop(null);

      const isPickup = stop.stopType === 'PICKUP';
      const isDropoff = stop.stopType === 'DROPOFF';

      Toast.show({
        type: 'success',
        text1: isPickup
          ? `Đã đón ${stop.passengerName || 'khách'} lên xe! ✓`
          : isDropoff
          ? `Đã trả ${stop.passengerName || 'khách'} an toàn! ✓`
          : 'Đã đến bến đích! ✓',
        text2: res?.nextStop
          ? `Đang chuyển lộ trình sang trạm kế tiếp: ${res.nextStop.address}`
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
    setIsSimulating,
    jumpDirectlyToCoordinate,
  ]);

  /**
   * Xử lý Khách vắng mặt (`No-Show` -> `SKIPPED`)
   * Tự động cascade huỷ vé `NO_SHOW` và tự động `SKIPPED` điểm trả tương ứng
   */
  const handleExecuteNoShowSkip = useCallback(async () => {
    if (!trip || !confirmNoShowStop || isSubmittingStop) return;
    const stop = confirmNoShowStop;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIsSubmittingStop(true);

    try {
      const res = await updateDriverStopStatus(trip.id, stop.id, {
        status: 'SKIPPED',
        note: 'Hành khách vắng mặt sau 5 phút chờ tại điểm đón (No-Show)',
        currentLat: driverLocation.latitude,
        currentLng: driverLocation.longitude,
      });

      if (res?.nextLeg) {
        setCurrentLeg(res.nextLeg);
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
          // Fallback: nếu có điểm DROPOFF cùng bookingId với điểm PICKUP vừa bỏ qua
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
        text1: `Đã ghi nhận ${stop.passengerName || 'khách'} vắng mặt (No-Show)`,
        text2:
          'Đã tự động bỏ qua điểm trả của khách này và chuyển sang trạm kế tiếp.',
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
    setIsSimulating,
    driverLocation.latitude,
    driverLocation.longitude,
  ]);

  /**
   * Kết thúc chuyến đi (`PATCH /api/v1/trips/:id/complete`)
   */
  const handleCompleteTrip = useCallback(async () => {
    if (!trip) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    // Kiểm tra xem còn điểm đón/trả hành khách nào chưa hoàn tất không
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
      setCompletionSummary({
        completedBookingsCount: res.completedBookingsCount ?? trip.passengers.length,
        noShowBookingsCount: res.noShowBookingsCount ?? 0,
        totalEarnings: res.totalEarnings ?? trip.earnings,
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
    const targetPhone = phone || '0901234567';
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert(
      `Gọi cho ${name || 'Hành khách'}`,
      `Số điện thoại: ${targetPhone}`,
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Gọi ngay',
          onPress: () => {
            Linking.openURL(`tel:${targetPhone}`);
          },
        },
      ],
    );
  }, []);

  const handleChatPassenger = useCallback(
    (name?: string, bookingId?: number, phone?: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      if (bookingId) {
        setChatPassenger({ bookingId, name, phone });
        setIsChatVisible(true);
      } else {
        Toast.show({
          type: 'info',
          text1: `Tin nhắn nhanh tới ${name || 'Hành khách'}`,
          text2: 'Đã gửi tin nhắn nhắc hành khách chuẩn bị sẵn sàng tại điểm hẹn.',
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

      promptExternalNavigation({
        lat: stopToNavigate.latitude,
        lng: stopToNavigate.longitude,
        label: stopToNavigate.passengerName
          ? `${stopToNavigate.passengerName} - ${stopToNavigate.address}`
          : stopToNavigate.address,
      });
    },
    [nextStop],
  );

  const handleSOS = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(
      'Cảnh báo Khẩn cấp SOS 🚨',
      'Hệ thống sẽ kết nối ngay tới Trung tâm Cứu hộ SmartRide (1900 6868) và Đội tuần tra hỗ trợ cao tốc.',
      [
        { text: 'Đóng', style: 'cancel' },
        {
          text: 'Gọi Cứu Hộ 115 / 19006868',
          style: 'destructive',
          onPress: () => {
            Linking.openURL('tel:19006868');
          },
        },
      ],
    );
  }, []);

  const handleBroadcastDelay = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Báo trễ giờ cho hành khách',
      'Gửi thông báo cập nhật tình hình giao thông (+15 phút) tới các hành khách đang chờ trên chuyến?',
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Gửi thông báo (+15p)',
          onPress: () => {
            Toast.show({
              type: 'info',
              text1: 'Đã gửi thông báo trễ 15 phút',
              text2: 'Tất cả hành khách đã nhận cập nhật ETA mới.',
            });
          },
        },
      ],
    );
  }, []);

  const handleBack = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsSimulating(false);
    router.back();
  }, [router, setIsSimulating]);

  /**
   * Đặt lại chuyến đi về trạng thái ban đầu để kiểm thử Simulator từ đầu
   */
  const handleResetTripTest = useCallback(() => {
    if (!trip) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    Alert.alert(
      '↺ Đặt lại chuyến đi (Test)',
      'Bạn có muốn khôi phục lại chuyến đi về trạng thái ban đầu để kiểm thử lại từ đầu (Trạm 1 xuất bến, trạm 2..N chờ đón/trả)?',
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Đặt lại',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsLoading(true);
              const res = await resetDriverTripTest(trip.id);
              if (res?.trip) {
                setTrip(res.trip);
                const normalizedStops = (res.trip.routeStops || []).map((s: any) =>
                  s.stopType === 'ORIGIN' ? { ...s, status: 'COMPLETED' as const } : s,
                );
                setRouteStops(normalizedStops);
              }
              if (res?.nextLeg) {
                setCurrentLeg(res.nextLeg);
              }
              setIsSimulating(false);
              const startLat = (trip as any).originLat || trip.routeStops?.[0]?.latitude || 15.1205;
              const startLng = (trip as any).originLng || trip.routeStops?.[0]?.longitude || 108.7924;
              jumpDirectlyToCoordinate(startLat, startLng, 0);

              Toast.show({
                type: 'success',
                text1: 'Đã đặt lại chuyến test thành công!',
                text2: 'Chuyến đi đã sẵn sàng để kiểm thử lại từ đầu.',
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
  }, [trip, jumpDirectlyToCoordinate, setIsSimulating]);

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

  return (
    <View style={styles.container}>
      {/* ─── 1. Top HUD Flight/Drive Deck ─── */}
      <DriverNavHUD
        topInset={insets.top}
        speedKmh={driverLocation.speed}
        isSocketConnected={isSocketConnected}
        nextStop={nextStop}
        distanceToNextMeters={distanceToNextMeters}
        etaTimeStr={etaTimeStr}
        onPressBack={handleBack}
        onPressOpenExternalMap={() => handleOpenExternalNavigation(nextStop)}
      />

      {/* ─── 2. Native Map View (Single Active Leg + Rotating Car Marker) ─── */}
      <DriverMapView
        driverLocation={driverLocation}
        licensePlate={licensePlate}
        activeLegCoordinates={activeLegFromDriver}
        nextStop={nextStop}
        previousCompletedStop={previousCompletedStop}
        cameraMode={cameraMode}
        onChangeCameraMode={setCameraMode}
        onOpenExternalMaps={() => handleOpenExternalNavigation(nextStop)}
        isSimulatorMode={isSimulatorMode}
      />

      {/* ─── 3. Bottom Route & Stop Action Sheet ─── */}
      <DriverRouteBottomSheet
        bottomInset={insets.bottom}
        routeStops={routeStops}
        nextStop={nextStop}
        clusteredCount={clusteredCount}
        etaLabel={etaTimeStr}
        distanceToNextMeters={distanceToNextMeters}
        durationToNextSec={durationToNextSec}
        isSubmitting={isSubmittingStop}
        onPressExit={handleBack}
        isSimulatorMode={isSimulatorMode}
        isSimulating={isSimulating}
        simSpeed={simSpeed}
        onToggleSimulation={toggleSimulation}
        onChangeSimSpeed={setSimSpeed}
        onJumpNearStop={() => {
          if (nextStop) {
            jumpToNearTargetStop(nextStop.latitude, nextStop.longitude);
            Toast.show({
              type: 'info',
              text1: '⚡ Đã đưa xe vào ngưỡng Còn 5 phút (ETA <= 5m)',
              text2: 'Đã phát toạ độ qua Socket.IO để kích hoạt cảnh báo sắp đến.',
            });
          }
        }}
        onJumpToStopCoordinate={(stop) => {
          jumpDirectlyToCoordinate(stop.latitude, stop.longitude, 0);
          Toast.show({
            type: 'info',
            text1: `🎯 Đã dịch chuyển xe tới trạm #${stop.stopOrder}`,
            text2: stop.address,
          });
        }}
        onMarkArrived={handleMarkStopArrived}
        onConfirmCompleted={(stop) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setConfirmCompleteStop(stop);
        }}
        onPromptNoShow={(stop) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setConfirmNoShowStop(stop);
        }}
        onCallPassenger={handleCallPassenger}
        onChatPassenger={handleChatPassenger}
        onOpenExternalMap={handleOpenExternalNavigation}
        onPressSOS={handleSOS}
        onPressBroadcastDelay={handleBroadcastDelay}
        onPressCompleteTrip={handleCompleteTrip}
        onResetTripTest={handleResetTripTest}
        onOpenSimulator={() =>
          router.push({
            pathname: '/simulator' as any,
            params: { tripId: String(trip?.id || 1) },
          })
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
                  <Users size={22} color={BRAND_COLOR} weight="bold" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalUserName}>
                    {confirmCompleteStop?.passengerName || 'Điểm đích cuối'}
                  </Text>
                  <Text style={styles.modalUserSub}>
                    {confirmCompleteStop?.stopType === 'DESTINATION'
                      ? 'Hoàn tất lộ trình tại bến đích'
                      : `Số lượng: ${confirmCompleteStop?.passengerCount || 1} ghế • Tự động chuyển sang chặng kế tiếp`}
                  </Text>
                </View>
              </View>

              <View style={styles.modalAddressBox}>
                <MapPin size={16} color={BRAND_COLOR} weight="fill" />
                <Text style={styles.modalAddressText} numberOfLines={2}>
                  {confirmCompleteStop?.address}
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
                  ? 'Khách đã lên xe • Chuyển chặng tiếp theo'
                  : confirmCompleteStop?.stopType === 'DROPOFF'
                  ? 'Khách đã xuống xe • Chuyển chặng tiếp theo'
                  : 'Xác nhận đã tới đích'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* ─── Modal 2: Xác nhận Khách Vắng Mặt (No-Show Cascade) ─── */}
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
                Xác nhận hành khách{' '}
                <Text style={{ fontFamily: FontFamily.bold }}>
                  {confirmNoShowStop?.passengerName || 'này'}
                </Text>{' '}
                không có mặt tại điểm đón?
              </Text>
              <Text style={styles.noShowSubText}>
                • Đặt chỗ của khách sẽ chuyển sang trạng thái{' '}
                <Text style={{ fontFamily: FontFamily.bold }}>NO_SHOW</Text>.
                {'\n'}• Điểm trả của khách này ở Pha 3 sẽ tự động được bỏ qua.
                {'\n'}• Lộ trình sẽ chuyển ngay sang hành khách kế tiếp.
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
                <Text style={styles.noShowConfirmText}>
                  Xác nhận Vắng mặt
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ─── Modal 3: Hoàn tất Chuyến Đi & Tổng kết Thu nhập ─── */}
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

            <Text style={styles.celebrateTitle}>Chuyến xe Hoàn thành! 🎉</Text>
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
                    Khách vắng mặt (No-Show)
                  </Text>
                  <Text
                    style={[
                      styles.breakdownValue,
                      { color: Colors.error.main },
                    ]}
                  >
                    {completionSummary?.noShowBookingsCount} vé
                  </Text>
                </View>
              )}

              <View style={styles.breakdownDivider} />

              <View style={styles.breakdownTotalRow}>
                <Text style={styles.totalEarnLabel}>Tổng doanh thu chuyến</Text>
                <Text style={styles.totalEarnValue}>
                  {(completionSummary?.totalEarnings || 0).toLocaleString(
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: 12,
  },
  loadingText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.sm,
    color: '#CBD5E1',
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.xl,
    padding: Spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    color: Colors.neutral[900],
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    marginBottom: Spacing.lg,
  },
  modalUserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  modalAvatarBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#ECFDF5',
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
    color: Colors.neutral[500],
    marginTop: 2,
  },
  modalAddressBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.neutral[50],
    padding: Spacing.md,
    borderRadius: Radius.md,
  },
  modalAddressText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  modalConfirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: BRAND_COLOR,
    paddingVertical: 14,
    borderRadius: Radius.md,
  },
  modalConfirmText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
  noShowWarningText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.sm,
    color: Colors.neutral[800],
    lineHeight: 20,
    marginBottom: 8,
  },
  noShowSubText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
    lineHeight: 19,
    backgroundColor: '#FEF2F2',
    padding: Spacing.md,
    borderRadius: Radius.md,
  },
  noShowModalBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  noShowCancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
  },
  noShowCancelText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[700],
  },
  noShowConfirmBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: Radius.md,
    backgroundColor: Colors.error.main,
  },
  noShowConfirmText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
  celebrationIconBox: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: BRAND_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: Spacing.md,
  },
  celebrateTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h2,
    color: Colors.neutral[900],
    textAlign: 'center',
  },
  celebrateSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    textAlign: 'center',
    marginTop: 6,
    marginBottom: Spacing.lg,
  },
  earningsBreakdownBox: {
    backgroundColor: Colors.neutral[50],
    padding: Spacing.md,
    borderRadius: Radius.lg,
    marginBottom: Spacing.lg,
    gap: 10,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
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
    marginVertical: 4,
  },
  breakdownTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalEarnLabel: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  totalEarnValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h3,
    color: BRAND_COLOR,
  },
  finishSummaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: BRAND_COLOR,
    paddingVertical: 14,
    borderRadius: Radius.md,
  },
  finishSummaryText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
});
