/**
 * SmartRide — Passenger Trip Tracking Socket & Dual-Channel Fallback Hook (Sprint 6 Tasks 6.12 & 6.13)
 *
 * Quản lý kết nối theo dõi chuyến đi thời gian thực cho Hành khách:
 * 1. Kết nối WebSocket `/tracking` và emit `trip:subscribe({ tripId, bookingId })`
 * 2. Lắng nghe gói tin `eta:update` CÁ NHÂN HOÁ từ phòng riêng tư `passenger:user:{userId}`
 *    (Bảo mật tuyệt đối: không bao giờ nhận hoặc hiển thị thông tin của hành khách khác)
 * 3. Lắng nghe `driver:location`, `stop:status`, `trip:status`
 * 4. Tích hợp bộ đếm giây cục bộ (1s local ticker) giúp số phút/giây đếm ngược mượt mà giữa
 *    các gói tin GPS, tự động đồng bộ lại khi có gói `eta:update` mới; kẹp cận dưới `>= 1 phút`
 *    khi xe đang di chuyển, không bao giờ hiển thị số âm hoặc NaN.
 * 5. Cơ chế Dự phòng kép (Dual-Channel Fallback - Task 6.13):
 *    - Khi mở màn hình hoặc khi mất kết nối WebSocket, tự động gọi HTTP `GET /v1/trips/:id/tracking-overview`
 *      mỗi 10 giây để đảm bảo thanh % và ETA luôn cập nhật ngay cả khi mạng 4G chập chờn.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { api } from '@/services/api';
import {
  trackingSocket,
  type DriverLocationEventPayload,
  type PersonalizedEtaEventPayload,
  type StopStatusEventPayload,
  type TripStatusEventPayload,
} from '@/services/trackingSocket';

export type PassengerJourneyStatus =
  | 'NOT_STARTED'
  | 'EN_ROUTE'
  | 'APPROACHING'
  | 'ARRIVED'
  | 'IN_TRANSIT'
  | 'COMPLETED';

export interface PassengerTrackingState {
  isConnected: boolean;
  isOfflineFallback: boolean;
  journeyStatus: PassengerJourneyStatus;
  statusMessage: string;
  etaMinutes: number;
  remainingSeconds: number;
  distanceMeters: number;
  distanceKm: number;
  progressPercent: number;
  isNextStop: boolean;
  targetStopType: 'PICKUP' | 'DROPOFF';
  driverLocation: {
    lat: number;
    lng: number;
    speed: number;
    heading: number;
  } | null;
  myPickupStop: {
    id: number;
    stopOrder: number;
    status: string;
    address: string;
    lat: number;
    lng: number;
  } | null;
  myDropoffStop: {
    id: number;
    stopOrder: number;
    status: string;
    address: string;
    lat: number;
    lng: number;
  } | null;
  lastUpdatedAt: Date;
}

/**
 * Công thức kẹp % tiến trình an toàn số học (Task 6.11):
 * - ARRIVED / COMPLETED -> 100%
 * - Đang di chuyển -> [5%, 95%]
 * - D_total <= 0 hoặc NaN -> 5%
 */
export function clampSafeProgressPercent(
  rawPercent?: number | null,
  journeyStatus?: PassengerJourneyStatus,
): number {
  if (journeyStatus === 'ARRIVED' || journeyStatus === 'COMPLETED') {
    return 100;
  }
  if (journeyStatus === 'NOT_STARTED') {
    return 0;
  }
  if (rawPercent === undefined || rawPercent === null || !Number.isFinite(rawPercent)) {
    return 5;
  }
  return Math.max(5, Math.min(95, Math.round(rawPercent)));
}

interface UseTripTrackingSocketParams {
  tripId?: number | string | null;
  bookingId?: number | string | null;
  tripStatus?: string;
  bookingStatus?: string;
  enabled?: boolean;
  onImportantStatusChange?: () => void;
}

export function useTripTrackingSocket({
  tripId,
  bookingId,
  tripStatus,
  bookingStatus,
  enabled = true,
  onImportantStatusChange,
}: UseTripTrackingSocketParams): PassengerTrackingState & {
  refreshOverviewNow: () => Promise<void>;
} {
  const initialJourney: PassengerJourneyStatus =
    bookingStatus === 'COMPLETED' || tripStatus === 'COMPLETED'
      ? 'COMPLETED'
      : bookingStatus === 'PICKED_UP' || bookingStatus === 'IN_TRANSIT'
      ? 'IN_TRANSIT'
      : tripStatus === 'IN_PROGRESS'
      ? 'EN_ROUTE'
      : 'NOT_STARTED';

  const [state, setState] = useState<PassengerTrackingState>({
    isConnected: trackingSocket.isConnected(),
    isOfflineFallback: false,
    journeyStatus: initialJourney,
    statusMessage:
      initialJourney === 'IN_TRANSIT'
        ? 'Bạn đang trên xe về điểm trả'
        : initialJourney === 'EN_ROUTE'
        ? 'Tài xế đang di chuyển trên lộ trình đón khách'
        : 'Chuyến xe chuẩn bị khởi hành',
    etaMinutes: 0,
    remainingSeconds: 0,
    distanceMeters: 0,
    distanceKm: 0,
    progressPercent: 0,
    isNextStop: true,
    targetStopType:
      bookingStatus === 'PICKED_UP' || bookingStatus === 'IN_TRANSIT'
        ? 'DROPOFF'
        : 'PICKUP',
    driverLocation: null,
    myPickupStop: null,
    myDropoffStop: null,
    lastUpdatedAt: new Date(),
  });

  const hasTriggeredApproachingHapticRef = useRef<boolean>(false);
  const activeTargetStopIdRef = useRef<number | null>(null);
  const isFetchingRef = useRef<boolean>(false);
  const lastFetchMsRef = useRef<number>(0);
  const onImportantStatusChangeRef = useRef(onImportantStatusChange);
  onImportantStatusChangeRef.current = onImportantStatusChange;

  /**
   * Tải trạng thái tức thì từ `GET /api/v1/trips/:id/tracking-overview` (Section D.4)
   * Dùng khi khởi tạo màn hình và làm kênh HTTP Polling dự phòng khi mất WebSocket.
   */
  const fetchTrackingOverview = useCallback(async () => {
    if (!tripId || !enabled) return;
    const now = Date.now();
    if (isFetchingRef.current || now - lastFetchMsRef.current < 1500) {
      return;
    }
    isFetchingRef.current = true;
    lastFetchMsRef.current = now;

    try {
      const res = await api.get(`/v1/trips/${tripId}/tracking-overview`);
      const data = res.data?.data ?? res.data;
      if (!data) return;

      // Backend trả về tracking metrics bên trong data.myBooking đối với role PASSENGER
      // (hoặc data.realtimeTracking trong kịch bản mock/backward compatibility)
      const myBooking = data.myBooking;
      const trackingSource = myBooking ?? data.realtimeTracking;

      if (trackingSource) {
        const nextJourney = (
          trackingSource.journeyStatus ||
          (data.status === 'COMPLETED' ? 'COMPLETED' : 'EN_ROUTE')
        ) as PassengerJourneyStatus;

        const isArrivedOrCompleted =
          nextJourney === 'ARRIVED' || nextJourney === 'COMPLETED';
        const safeEtaMin = isArrivedOrCompleted
          ? 0
          : Math.max(1, Number(trackingSource.etaMin || 1));
        const safeDistM = isArrivedOrCompleted
          ? 0
          : Math.max(0, Number(trackingSource.distanceM || 0));
        const safeProgress = clampSafeProgressPercent(
          trackingSource.progressPercent,
          nextJourney,
        );

        const isPickedUpOrInTransit =
          myBooking?.status === 'PICKED_UP' ||
          myBooking?.status === 'IN_TRANSIT' ||
          nextJourney === 'IN_TRANSIT';

        const targetStopType: 'PICKUP' | 'DROPOFF' = isPickedUpOrInTransit
          ? 'DROPOFF'
          : 'PICKUP';

        const targetStop = isPickedUpOrInTransit
          ? myBooking?.dropoffStop
          : myBooking?.pickupStop;

        if (targetStop?.id) {
          activeTargetStopIdRef.current = targetStop.id;
        }

        // Haptic feedback khi xe tiến vào trạng thái APPROACHING (ETA ≤ 5 phút) trong kênh HTTP fallback
        if (
          nextJourney === 'APPROACHING' &&
          !hasTriggeredApproachingHapticRef.current
        ) {
          hasTriggeredApproachingHapticRef.current = true;
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        }

        const isNextStop =
          typeof trackingSource.isNextStop === 'boolean'
            ? trackingSource.isNextStop
            : data.currentLeg?.targetStopId && targetStop?.id
            ? data.currentLeg.targetStopId === targetStop.id
            : isArrivedOrCompleted ||
              nextJourney === 'APPROACHING' ||
              !trackingSource.statusMessage?.includes('hoàn tất các điểm đón trước');

        setState((prev) => ({
          ...prev,
          journeyStatus: nextJourney,
          statusMessage: trackingSource.statusMessage || prev.statusMessage,
          etaMinutes: safeEtaMin,
          remainingSeconds: isArrivedOrCompleted ? 0 : safeEtaMin * 60,
          distanceMeters: safeDistM,
          distanceKm: Number((safeDistM / 1000).toFixed(1)),
          progressPercent: safeProgress,
          isNextStop,
          targetStopType,
          driverLocation: data.currentLocation
            ? {
                lat: Number(data.currentLocation.lat),
                lng: Number(data.currentLocation.lng),
                speed: Number(data.currentLocation.speed || 0),
                heading: Number(data.currentLocation.heading || 0),
              }
            : prev.driverLocation,
          myPickupStop: myBooking?.pickupStop || prev.myPickupStop,
          myDropoffStop: myBooking?.dropoffStop || prev.myDropoffStop,
          lastUpdatedAt: new Date(),
        }));
      } else if (data.status === 'COMPLETED') {
        setState((prev) => ({
          ...prev,
          journeyStatus: 'COMPLETED',
          statusMessage: 'Chuyến đi đã hoàn thành an toàn',
          etaMinutes: 0,
          remainingSeconds: 0,
          distanceMeters: 0,
          distanceKm: 0,
          progressPercent: 100,
          lastUpdatedAt: new Date(),
        }));
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời trong lúc polling ngầm
    } finally {
      isFetchingRef.current = false;
    }
  }, [tripId, enabled]);

  // Kết nối Socket.IO `/tracking` và lắng nghe các sự kiện realtime
  useEffect(() => {
    if (!tripId || !enabled) return;

    void fetchTrackingOverview();
    trackingSocket.subscribeTrip(tripId, bookingId ?? undefined);

    const unsubConn = trackingSocket.onConnectionChange((connected) => {
      setState((prev) => {
        if (prev.isConnected === connected && prev.isOfflineFallback === !connected) {
          return prev;
        }
        return {
          ...prev,
          isConnected: connected,
          isOfflineFallback: !connected,
        };
      });
    });

    const socket = trackingSocket.getSocket();

    const handleDriverLocation = (payload: DriverLocationEventPayload) => {
      if (Number(payload.tripId) !== Number(tripId)) return;
      setState((prev) => ({
        ...prev,
        isConnected: true,
        isOfflineFallback: false,
        driverLocation: {
          lat: Number(payload.lat),
          lng: Number(payload.lng),
          speed: Number(payload.speed || 0),
          heading: Number(payload.heading || 0),
        },
        lastUpdatedAt: new Date(),
      }));
    };

    const handlePersonalizedEta = (payload: PersonalizedEtaEventPayload) => {
      if (Number(payload.tripId) !== Number(tripId)) return;
      if (
        bookingId &&
        payload.targetBookingId &&
        Number(payload.targetBookingId) !== Number(bookingId)
      ) {
        return;
      }

      activeTargetStopIdRef.current = payload.targetStopId;
      const nextJourney = payload.journeyStatus || 'EN_ROUTE';

      // Rung nhẹ Haptics đúng 1 lần khi xe tiến vào trạng thái APPROACHING (ETA ≤ 5 phút)
      if (
        nextJourney === 'APPROACHING' &&
        !hasTriggeredApproachingHapticRef.current
      ) {
        hasTriggeredApproachingHapticRef.current = true;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      }

      const safeDurSec = Math.max(0, Number(payload.durationSec || 60));
      const safeEtaMin =
        nextJourney === 'ARRIVED' || nextJourney === 'COMPLETED'
          ? 0
          : Math.max(1, Number(payload.etaMin || Math.round(safeDurSec / 60)));
      const safeDistM = Math.max(0, Number(payload.distanceM || 0));
      const safeProgress = clampSafeProgressPercent(
        payload.progressPercent,
        nextJourney,
      );

      setState((prev) => ({
        ...prev,
        isConnected: true,
        isOfflineFallback: false,
        journeyStatus: nextJourney,
        statusMessage: payload.statusMessage || prev.statusMessage,
        etaMinutes: safeEtaMin,
        remainingSeconds:
          nextJourney === 'ARRIVED' || nextJourney === 'COMPLETED'
            ? 0
            : Math.max(30, safeDurSec),
        distanceMeters: safeDistM,
        distanceKm: Number((safeDistM / 1000).toFixed(1)),
        progressPercent: safeProgress,
        isNextStop: Boolean(payload.isNextStop ?? true),
        targetStopType: payload.stopType || prev.targetStopType,
        lastUpdatedAt: new Date(),
      }));
    };

    const handleStopStatus = (payload: StopStatusEventPayload) => {
      if (Number(payload.tripId) !== Number(tripId)) return;

      // Nếu sự kiện liên quan tới booking của chính hành khách này
      if (
        bookingId &&
        payload.bookingId &&
        Number(payload.bookingId) === Number(bookingId)
      ) {
        if (payload.status === 'ARRIVED' && payload.stopType === 'PICKUP') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setState((prev) => ({
            ...prev,
            journeyStatus: 'ARRIVED',
            progressPercent: 100,
            etaMinutes: 0,
            remainingSeconds: 0,
            distanceMeters: 0,
            distanceKm: 0,
            statusMessage: 'Tài xế đã đến điểm đón - Xe đang đợi bạn!',
            lastUpdatedAt: new Date(),
          }));
        } else if (
          payload.status === 'COMPLETED' &&
          payload.stopType === 'PICKUP'
        ) {
          setState((prev) => ({
            ...prev,
            journeyStatus: 'IN_TRANSIT',
            targetStopType: 'DROPOFF',
            progressPercent: 10,
            statusMessage: 'Bạn đã lên xe an toàn • Đang di chuyển về điểm trả',
            lastUpdatedAt: new Date(),
          }));
        } else if (
          payload.status === 'COMPLETED' &&
          payload.stopType === 'DROPOFF'
        ) {
          setState((prev) => ({
            ...prev,
            journeyStatus: 'COMPLETED',
            progressPercent: 100,
            etaMinutes: 0,
            remainingSeconds: 0,
            statusMessage: 'Bạn đã đến điểm trả an toàn!',
            lastUpdatedAt: new Date(),
          }));
        }
      }

      lastFetchMsRef.current = 0;
      void fetchTrackingOverview();
      onImportantStatusChangeRef.current?.();
    };

    const handleTripStatus = (payload: TripStatusEventPayload) => {
      if (Number(payload.tripId) !== Number(tripId)) return;
      if (payload.status === 'COMPLETED') {
        setState((prev) => ({
          ...prev,
          journeyStatus: 'COMPLETED',
          progressPercent: 100,
          etaMinutes: 0,
          remainingSeconds: 0,
          statusMessage: 'Chuyến đi đã hoàn thành an toàn',
          lastUpdatedAt: new Date(),
        }));
      }
      lastFetchMsRef.current = 0;
      void fetchTrackingOverview();
      onImportantStatusChangeRef.current?.();
    };

    if (socket) {
      socket.on('driver:location', handleDriverLocation);
      socket.on('eta:update', handlePersonalizedEta);
      socket.on('stop:status', handleStopStatus);
      socket.on('trip:status', handleTripStatus);
    }

    return () => {
      unsubConn();
      if (socket) {
        socket.off('driver:location', handleDriverLocation);
        socket.off('eta:update', handlePersonalizedEta);
        socket.off('stop:status', handleStopStatus);
        socket.off('trip:status', handleTripStatus);
      }
      trackingSocket.unsubscribeTrip(tripId);
    };
  }, [
    tripId,
    bookingId,
    enabled,
    fetchTrackingOverview,
  ]);

  // Ticker đếm ngược 1 giây cục bộ giữa các gói tin Socket.IO (kẹp cận dưới không âm)
  useEffect(() => {
    if (
      !enabled ||
      state.journeyStatus === 'NOT_STARTED' ||
      state.journeyStatus === 'ARRIVED' ||
      state.journeyStatus === 'COMPLETED'
    ) {
      return;
    }

    const ticker = setInterval(() => {
      setState((prev) => {
        if (
          prev.journeyStatus === 'ARRIVED' ||
          prev.journeyStatus === 'COMPLETED' ||
          prev.journeyStatus === 'NOT_STARTED'
        ) {
          return prev;
        }
        if (prev.remainingSeconds <= 0) return prev;
        const nextSec = Math.max(30, prev.remainingSeconds - 1);
        const nextMin = Math.max(1, Math.ceil(nextSec / 60));

        let nextJourney = prev.journeyStatus;
        if (
          prev.targetStopType === 'PICKUP' &&
          prev.isNextStop &&
          nextSec <= 300 &&
          prev.journeyStatus !== 'IN_TRANSIT'
        ) {
          nextJourney = 'APPROACHING';
          if (!hasTriggeredApproachingHapticRef.current) {
            hasTriggeredApproachingHapticRef.current = true;
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          }
        }

        return {
          ...prev,
          remainingSeconds: nextSec,
          etaMinutes: nextMin,
          journeyStatus: nextJourney,
        };
      });
    }, 1000);

    return () => clearInterval(ticker);
  }, [enabled, state.journeyStatus]);

  // Task 6.13: Cơ chế Offline Graceful Degradation — Polling HTTP ngầm mỗi 10s khi mất kết nối Socket
  useEffect(() => {
    if (!enabled || !tripId) return;

    const intervalMs = state.isConnected ? 20000 : 10000;
    const pollTimer = setInterval(() => {
      void fetchTrackingOverview();
    }, intervalMs);

    return () => clearInterval(pollTimer);
  }, [enabled, tripId, state.isConnected, fetchTrackingOverview]);

  return {
    ...state,
    refreshOverviewNow: fetchTrackingOverview,
  };
}

