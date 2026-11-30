/**
 * SmartRide — Passenger Trip Tracking Socket & Dual-Channel Fallback Hook
 *
 * Theo dõi hành trình đón khách theo thời gian thực (điểm đón hành khách = 100%):
 * 1. Kết nối WebSocket `/tracking`, tự động đăng ký lại phòng khi reconnect
 * 2. Lắng nghe `eta:update` riêng tư, `driver:location`, `stop:status`, `trip:status`, `trip:frozen`
 * 3. Đếm ngược 1s cục bộ trong giai đoạn xe đang trên đường đến đón (`EN_ROUTE` / `APPROACHING`)
 * 4. Khi xe đến điểm đón (`ARRIVED`) hoặc đã đón hành khách lên xe (`PICKED_UP` / `IN_TRANSIT`):
 *    khóa mốc tiến trình ở `100%`, không reset về 5% hay hiển thị tiến trình sau khi lên xe
 * 5. Kênh dự phòng HTTP `GET /v1/trips/:id/tracking-overview` khi khởi tạo hoặc rớt mạng
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { api } from '@/services/api';
import {
  trackingSocket,
  type DriverLocationEventPayload,
  type PersonalizedEtaEventPayload,
  type StopStatusEventPayload,
  type TripFrozenEventPayload,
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
 * Công thức kẹp % tiến trình hướng tới điểm đón hành khách (= 100%):
 * - ARRIVED / IN_TRANSIT (đã đón) / COMPLETED -> 100%
 * - NOT_STARTED -> 0%
 * - Đang đến đón -> [5%, 95%]
 */
export function clampSafeProgressPercent(
  rawPercent?: number | null,
  journeyStatus?: PassengerJourneyStatus,
): number {
  if (
    journeyStatus === 'ARRIVED' ||
    journeyStatus === 'IN_TRANSIT' ||
    journeyStatus === 'COMPLETED'
  ) {
    return 100;
  }
  if (journeyStatus === 'NOT_STARTED') {
    return 0;
  }
  if (
    rawPercent === undefined ||
    rawPercent === null ||
    !Number.isFinite(rawPercent)
  ) {
    return 5;
  }
  return Math.max(5, Math.min(95, Math.round(rawPercent)));
}

function deriveJourneyFromProps(
  tripStatus?: string,
  bookingStatus?: string,
): PassengerJourneyStatus {
  if (
    bookingStatus === 'COMPLETED' ||
    bookingStatus === 'DROPPED_OFF' ||
    tripStatus === 'COMPLETED'
  ) {
    return 'COMPLETED';
  }
  if (bookingStatus === 'PICKED_UP' || bookingStatus === 'IN_TRANSIT') {
    return 'IN_TRANSIT';
  }
  if (tripStatus === 'IN_PROGRESS') {
    return 'EN_ROUTE';
  }
  return 'NOT_STARTED';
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
  const initialJourney = deriveJourneyFromProps(tripStatus, bookingStatus);

  const [state, setState] = useState<PassengerTrackingState>({
    isConnected: trackingSocket.isConnected(),
    isOfflineFallback: false,
    journeyStatus: initialJourney,
    statusMessage:
      initialJourney === 'COMPLETED'
        ? 'Chuyến đi đã hoàn thành'
        : initialJourney === 'IN_TRANSIT'
        ? 'Đã đón bạn lên xe'
        : initialJourney === 'EN_ROUTE'
        ? 'Tài xế đang trên đường đến đón bạn'
        : 'Chuyến xe chưa khởi hành',
    etaMinutes: 0,
    remainingSeconds: 0,
    distanceMeters: 0,
    distanceKm: 0,
    progressPercent: clampSafeProgressPercent(
      initialJourney === 'EN_ROUTE' ? 5 : 0,
      initialJourney,
    ),
    isNextStop: true,
    targetStopType:
      initialJourney === 'IN_TRANSIT' || initialJourney === 'COMPLETED'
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

  const isPickedUpOrCompletedRef = useRef<boolean>(
    initialJourney === 'IN_TRANSIT' || initialJourney === 'COMPLETED',
  );

  // Đồng bộ trạng thái khi props tripStatus / bookingStatus thay đổi bất đồng bộ sau lần mount đầu
  useEffect(() => {
    const derived = deriveJourneyFromProps(tripStatus, bookingStatus);
    if (derived === 'COMPLETED' || derived === 'IN_TRANSIT') {
      isPickedUpOrCompletedRef.current = true;
      setState((prev) => ({
        ...prev,
        journeyStatus: derived,
        progressPercent: 100,
        etaMinutes: 0,
        remainingSeconds: 0,
        distanceMeters: 0,
        distanceKm: 0,
        targetStopType: 'DROPOFF',
        statusMessage:
          derived === 'COMPLETED'
            ? 'Chuyến đi đã hoàn thành'
            : 'Đã đón bạn lên xe',
      }));
    } else if (derived === 'EN_ROUTE') {
      isPickedUpOrCompletedRef.current = false;
      setState((prev) =>
        prev.journeyStatus === 'NOT_STARTED'
          ? {
              ...prev,
              journeyStatus: 'EN_ROUTE',
              progressPercent: Math.max(5, prev.progressPercent),
              statusMessage: 'Tài xế đang trên đường đến đón bạn',
            }
          : prev,
      );
    } else {
      isPickedUpOrCompletedRef.current = false;
    }
  }, [tripStatus, bookingStatus]);

  /**
   * Tải trạng thái tức thì từ `GET /api/v1/trips/:id/tracking-overview`
   */
  const fetchTrackingOverview = useCallback(async () => {
    if (!tripId || !enabled) return;
    const now = Date.now();
    if (isFetchingRef.current || now - lastFetchMsRef.current < 1200) {
      return;
    }
    isFetchingRef.current = true;
    lastFetchMsRef.current = now;

    try {
      const res = await api.get(`/v1/trips/${tripId}/tracking-overview`, {
        params: bookingId ? { bookingId } : undefined,
      });
      const data = res.data?.data ?? res.data;
      if (!data) return;

      const myBooking = data.myBooking;
      const trackingSource = myBooking ?? data.realtimeTracking;

      if (trackingSource) {
        const isCompleted =
          data.status === 'COMPLETED' ||
          myBooking?.status === 'COMPLETED' ||
          myBooking?.status === 'DROPPED_OFF' ||
          trackingSource.journeyStatus === 'COMPLETED';

        const isPickedUp =
          !isCompleted &&
          (myBooking?.status === 'PICKED_UP' ||
            myBooking?.status === 'IN_TRANSIT' ||
            myBooking?.pickupStop?.status === 'COMPLETED' ||
            trackingSource.journeyStatus === 'IN_TRANSIT');

        const nextJourney: PassengerJourneyStatus = isCompleted
          ? 'COMPLETED'
          : isPickedUp
          ? 'IN_TRANSIT'
          : ((trackingSource.journeyStatus ||
              (data.status === 'IN_PROGRESS'
                ? 'EN_ROUTE'
                : 'NOT_STARTED')) as PassengerJourneyStatus);

        isPickedUpOrCompletedRef.current = isCompleted || isPickedUp;

        const isDoneAtPickup =
          nextJourney === 'ARRIVED' ||
          nextJourney === 'IN_TRANSIT' ||
          nextJourney === 'COMPLETED' ||
          nextJourney === 'NOT_STARTED';

        const safeEtaMin = isDoneAtPickup
          ? 0
          : Math.max(1, Number(trackingSource.etaMin || 1));
        const safeDistM = isDoneAtPickup
          ? 0
          : Math.max(0, Number(trackingSource.distanceM || 0));
        const safeProgress = clampSafeProgressPercent(
          trackingSource.progressPercent,
          nextJourney,
        );

        const targetStopType: 'PICKUP' | 'DROPOFF' =
          isPickedUp || isCompleted ? 'DROPOFF' : 'PICKUP';

        if (myBooking?.pickupStop?.id) {
          activeTargetStopIdRef.current = myBooking.pickupStop.id;
        }

        if (
          nextJourney === 'APPROACHING' &&
          !hasTriggeredApproachingHapticRef.current
        ) {
          hasTriggeredApproachingHapticRef.current = true;
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Warning,
          );
        }

        const isNextStop =
          typeof trackingSource.isNextStop === 'boolean'
            ? trackingSource.isNextStop
            : data.currentLeg?.targetStopId && myBooking?.pickupStop?.id
            ? data.currentLeg.targetStopId === myBooking.pickupStop.id
            : isDoneAtPickup ||
              nextJourney === 'APPROACHING' ||
              !trackingSource.statusMessage?.includes('trạm trước');

        setState((prev) => ({
          ...prev,
          journeyStatus: nextJourney,
          statusMessage:
            nextJourney === 'IN_TRANSIT'
              ? 'Đã đón bạn lên xe'
              : nextJourney === 'COMPLETED'
              ? 'Chuyến đi đã hoàn thành'
              : trackingSource.statusMessage || prev.statusMessage,
          etaMinutes: safeEtaMin,
          remainingSeconds: isDoneAtPickup ? 0 : safeEtaMin * 60,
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
        isPickedUpOrCompletedRef.current = true;
        setState((prev) => ({
          ...prev,
          journeyStatus: 'COMPLETED',
          statusMessage: 'Chuyến đi đã hoàn thành',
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
  }, [tripId, bookingId, enabled]);

  // Kết nối Socket.IO `/tracking` và lắng nghe sự kiện thời gian thực
  useEffect(() => {
    if (!tripId || !enabled) return;

    void fetchTrackingOverview();
    trackingSocket.subscribeTrip(tripId, bookingId ?? undefined);

    const unsubConn = trackingSocket.onConnectionChange((connected) => {
      setState((prev) => {
        if (
          prev.isConnected === connected &&
          prev.isOfflineFallback === !connected
        ) {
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

      // Khi hành khách đã lên xe: giữ nguyên trạng thái đã đón 100%, bỏ qua các gói eta điểm trả
      if (
        isPickedUpOrCompletedRef.current ||
        payload.stopType === 'DROPOFF' ||
        payload.journeyStatus === 'IN_TRANSIT'
      ) {
        isPickedUpOrCompletedRef.current = true;
        setState((prev) =>
          prev.journeyStatus === 'COMPLETED'
            ? prev
            : {
                ...prev,
                isConnected: true,
                isOfflineFallback: false,
                journeyStatus: 'IN_TRANSIT',
                targetStopType: 'DROPOFF',
                progressPercent: 100,
                etaMinutes: 0,
                remainingSeconds: 0,
                distanceMeters: 0,
                distanceKm: 0,
                statusMessage: 'Đã đón bạn lên xe',
                lastUpdatedAt: new Date(),
              },
        );
        return;
      }

      activeTargetStopIdRef.current = payload.targetStopId;
      const nextJourney = payload.journeyStatus || 'EN_ROUTE';

      if (
        nextJourney === 'APPROACHING' &&
        !hasTriggeredApproachingHapticRef.current
      ) {
        hasTriggeredApproachingHapticRef.current = true;
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Warning,
        );
      }

      const isArrivedOrDone =
        nextJourney === 'ARRIVED' || nextJourney === 'COMPLETED';
      const safeDurSec = Math.max(0, Number(payload.durationSec || 60));
      const safeEtaMin = isArrivedOrDone
        ? 0
        : Math.max(1, Number(payload.etaMin || Math.round(safeDurSec / 60)));
      const safeDistM = isArrivedOrDone
        ? 0
        : Math.max(0, Number(payload.distanceM || 0));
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
        remainingSeconds: isArrivedOrDone ? 0 : Math.max(30, safeDurSec),
        distanceMeters: safeDistM,
        distanceKm: Number((safeDistM / 1000).toFixed(1)),
        progressPercent: safeProgress,
        isNextStop: Boolean(payload.isNextStop ?? true),
        targetStopType: 'PICKUP',
        lastUpdatedAt: new Date(),
      }));
    };

    const handleStopStatus = (payload: StopStatusEventPayload) => {
      if (Number(payload.tripId) !== Number(tripId)) return;

      if (
        bookingId &&
        payload.bookingId &&
        Number(payload.bookingId) === Number(bookingId)
      ) {
        if (payload.status === 'ARRIVED' && payload.stopType === 'PICKUP') {
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success,
          );
          setState((prev) => ({
            ...prev,
            journeyStatus: 'ARRIVED',
            progressPercent: 100,
            etaMinutes: 0,
            remainingSeconds: 0,
            distanceMeters: 0,
            distanceKm: 0,
            statusMessage: 'Tài xế đã đến điểm đón',
            lastUpdatedAt: new Date(),
          }));
        } else if (
          payload.status === 'COMPLETED' &&
          payload.stopType === 'PICKUP'
        ) {
          isPickedUpOrCompletedRef.current = true;
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success,
          );
          setState((prev) => ({
            ...prev,
            journeyStatus: 'IN_TRANSIT',
            targetStopType: 'DROPOFF',
            progressPercent: 100,
            etaMinutes: 0,
            remainingSeconds: 0,
            distanceMeters: 0,
            distanceKm: 0,
            statusMessage: 'Đã đón bạn lên xe',
            lastUpdatedAt: new Date(),
          }));
        } else if (
          payload.status === 'COMPLETED' &&
          payload.stopType === 'DROPOFF'
        ) {
          isPickedUpOrCompletedRef.current = true;
          setState((prev) => ({
            ...prev,
            journeyStatus: 'COMPLETED',
            progressPercent: 100,
            etaMinutes: 0,
            remainingSeconds: 0,
            distanceMeters: 0,
            distanceKm: 0,
            statusMessage: 'Chuyến đi đã hoàn thành',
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
      if (payload.status === 'IN_PROGRESS') {
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        );
        setState((prev) =>
          prev.journeyStatus === 'NOT_STARTED'
            ? {
                ...prev,
                journeyStatus: 'EN_ROUTE',
                progressPercent: 5,
                statusMessage: 'Tài xế đã xuất phát và đang đến đón bạn',
                lastUpdatedAt: new Date(),
              }
            : prev,
        );
      } else if (payload.status === 'COMPLETED') {
        isPickedUpOrCompletedRef.current = true;
        setState((prev) => ({
          ...prev,
          journeyStatus: 'COMPLETED',
          progressPercent: 100,
          etaMinutes: 0,
          remainingSeconds: 0,
          distanceMeters: 0,
          distanceKm: 0,
          statusMessage: 'Chuyến đi đã hoàn thành',
          lastUpdatedAt: new Date(),
        }));
      }
      lastFetchMsRef.current = 0;
      void fetchTrackingOverview();
      onImportantStatusChangeRef.current?.();
    };

    const handleTripFrozen = (payload: TripFrozenEventPayload) => {
      if (Number(payload.tripId) !== Number(tripId)) return;
      lastFetchMsRef.current = 0;
      void fetchTrackingOverview();
      onImportantStatusChangeRef.current?.();
    };

    if (socket) {
      socket.on('driver:location', handleDriverLocation);
      socket.on('eta:update', handlePersonalizedEta);
      socket.on('stop:status', handleStopStatus);
      socket.on('trip:status', handleTripStatus);
      socket.on('trip:frozen', handleTripFrozen);
    }

    return () => {
      unsubConn();
      if (socket) {
        socket.off('driver:location', handleDriverLocation);
        socket.off('eta:update', handlePersonalizedEta);
        socket.off('stop:status', handleStopStatus);
        socket.off('trip:status', handleTripStatus);
        socket.off('trip:frozen', handleTripFrozen);
      }
      trackingSocket.unsubscribeTrip(tripId);
    };
  }, [tripId, bookingId, enabled, fetchTrackingOverview]);

  // Ticker đếm ngược 1s cục bộ CHỈ chạy khi xe đang trên đường đến đón hành khách
  useEffect(() => {
    if (
      !enabled ||
      (state.journeyStatus !== 'EN_ROUTE' &&
        state.journeyStatus !== 'APPROACHING')
    ) {
      return;
    }

    const ticker = setInterval(() => {
      setState((prev) => {
        if (
          prev.journeyStatus !== 'EN_ROUTE' &&
          prev.journeyStatus !== 'APPROACHING'
        ) {
          return prev;
        }
        if (prev.remainingSeconds <= 0) return prev;
        const nextSec = Math.max(30, prev.remainingSeconds - 1);
        const nextMin = Math.max(1, Math.ceil(nextSec / 60));

        let nextJourney = prev.journeyStatus;
        if (prev.isNextStop && nextSec <= 300) {
          nextJourney = 'APPROACHING';
          if (!hasTriggeredApproachingHapticRef.current) {
            hasTriggeredApproachingHapticRef.current = true;
            void Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Warning,
            );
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

  // Polling HTTP dự phòng giữ giao diện luôn khớp với Tài xế ngay cả khi 4G chập chờn
  useEffect(() => {
    if (!enabled || !tripId) return;

    const isActivelyWaitingPickup =
      state.journeyStatus === 'EN_ROUTE' ||
      state.journeyStatus === 'APPROACHING' ||
      state.journeyStatus === 'ARRIVED';

    const intervalMs = !state.isConnected
      ? 8000
      : isActivelyWaitingPickup
      ? 12000
      : 25000;

    const pollTimer = setInterval(() => {
      void fetchTrackingOverview();
    }, intervalMs);

    return () => clearInterval(pollTimer);
  }, [enabled, tripId, state.isConnected, state.journeyStatus, fetchTrackingOverview]);

  return {
    ...state,
    refreshOverviewNow: fetchTrackingOverview,
  };
}
