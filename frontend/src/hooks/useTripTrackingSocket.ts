/**
 * SmartRide — Passenger Trip Tracking Socket & Dual-Channel Fallback Hook (Artifact 5 — 2 Giai Đoạn Liền Mạch)
 *
 * Theo dõi hành trình của Hành khách theo thời gian thực qua 2 giai đoạn liền mạch:
 * - Giai đoạn 1 (Trước khi lên xe — `targetStopType = 'PICKUP'`):
 *   Đếm ngược + thanh tiến trình 0% -> 100% tới Điểm đón (`ARRIVED` = 100%)
 * - Giai đoạn 2 (Đã lên xe — `targetStopType = 'DROPOFF'`):
 *   Tiếp tục theo dõi ETA + khoảng cách + thanh tiến trình 0% -> 100% tới Điểm trả,
 *   cảnh báo `APPROACHING` trước 5 phút (hỗ trợ chuẩn cho Trạm xăng trả dọc tuyến)
 * - Ngắt theo dõi trực tiếp với các vé chưa hợp lệ (`PENDING`, `NO_SHOW`, `CANCELLED`)
 * - Lắng nghe thêm sự kiện báo trễ giờ `trip:delayed` từ tài xế
 * - Kênh dự phòng HTTP `GET /v1/trips/:id/tracking-overview` khi khởi tạo hoặc rớt mạng
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { api } from '@/services/api';
import {
  trackingSocket,
  type DriverLocationEventPayload,
  type PersonalizedEtaEventPayload,
  type StopStatusEventPayload,
  type TripDelayedEventPayload,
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

export interface PassengerDelayNotice {
  delayMinutes: number;
  reason: string;
  reportedAt: string;
}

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
  delayNotice: PassengerDelayNotice | null;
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
 * Công thức kẹp % tiến trình cho cả 2 giai đoạn (Đón khách & Về điểm trả):
 * - ARRIVED / COMPLETED -> 100%
 * - NOT_STARTED -> 0%
 * - Đang di chuyển (EN_ROUTE / APPROACHING / IN_TRANSIT) -> [5%, 95%]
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
  if (
    rawPercent === undefined ||
    rawPercent === null ||
    !Number.isFinite(rawPercent)
  ) {
    return 5;
  }
  return Math.max(5, Math.min(95, Math.round(rawPercent)));
}

function isRestrictedBookingStatus(bookingStatus?: string): boolean {
  return (
    bookingStatus === 'PENDING' ||
    bookingStatus === 'NO_SHOW' ||
    bookingStatus === 'CANCELLED'
  );
}

function deriveJourneyFromProps(
  tripStatus?: string,
  bookingStatus?: string,
): PassengerJourneyStatus {
  if (isRestrictedBookingStatus(bookingStatus)) {
    return 'NOT_STARTED';
  }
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
  const isBookingRestricted = isRestrictedBookingStatus(bookingStatus);
  const effectiveEnabled = Boolean(enabled && !isBookingRestricted);
  const initialJourney = deriveJourneyFromProps(tripStatus, bookingStatus);

  const [state, setState] = useState<PassengerTrackingState>({
    isConnected: trackingSocket.isConnected(),
    isOfflineFallback: false,
    journeyStatus: initialJourney,
    statusMessage:
      initialJourney === 'COMPLETED'
        ? 'Chuyến đi đã hoàn thành'
        : initialJourney === 'IN_TRANSIT'
        ? 'Đang trên xe về điểm trả'
        : initialJourney === 'EN_ROUTE'
        ? 'Tài xế đang trên đường đến đón bạn'
        : 'Chuyến xe chưa khởi hành',
    etaMinutes: 0,
    remainingSeconds: 0,
    distanceMeters: 0,
    distanceKm: 0,
    progressPercent: clampSafeProgressPercent(
      initialJourney === 'EN_ROUTE' || initialJourney === 'IN_TRANSIT' ? 5 : 0,
      initialJourney,
    ),
    isNextStop: initialJourney !== 'IN_TRANSIT',
    targetStopType:
      initialJourney === 'IN_TRANSIT' || initialJourney === 'COMPLETED'
        ? 'DROPOFF'
        : 'PICKUP',
    delayNotice: null,
    driverLocation: null,
    myPickupStop: null,
    myDropoffStop: null,
    lastUpdatedAt: new Date(),
  });

  const hasTriggeredApproachingPickupHapticRef = useRef<boolean>(false);
  const hasTriggeredApproachingDropoffHapticRef = useRef<boolean>(false);
  const activeTargetStopIdRef = useRef<number | null>(null);
  const isFetchingRef = useRef<boolean>(false);
  const lastFetchMsRef = useRef<number>(0);
  const onImportantStatusChangeRef = useRef(onImportantStatusChange);
  onImportantStatusChangeRef.current = onImportantStatusChange;

  const isCompletedRef = useRef<boolean>(initialJourney === 'COMPLETED');

  // Đồng bộ trạng thái khi props tripStatus / bookingStatus thay đổi bất đồng bộ sau lần mount đầu
  useEffect(() => {
    const derived = deriveJourneyFromProps(tripStatus, bookingStatus);
    if (derived === 'COMPLETED') {
      isCompletedRef.current = true;
      setState((prev) => ({
        ...prev,
        journeyStatus: 'COMPLETED',
        progressPercent: 100,
        etaMinutes: 0,
        remainingSeconds: 0,
        distanceMeters: 0,
        distanceKm: 0,
        targetStopType: 'DROPOFF',
        statusMessage: 'Chuyến đi đã hoàn thành',
      }));
    } else if (derived === 'IN_TRANSIT') {
      isCompletedRef.current = false;
      setState((prev) =>
        prev.targetStopType !== 'DROPOFF'
          ? {
              ...prev,
              journeyStatus: 'IN_TRANSIT',
              targetStopType: 'DROPOFF',
              progressPercent: clampSafeProgressPercent(5, 'IN_TRANSIT'),
              statusMessage: 'Đang trên xe về điểm trả',
            }
          : prev,
      );
    } else if (derived === 'EN_ROUTE') {
      isCompletedRef.current = false;
      setState((prev) =>
        prev.journeyStatus === 'NOT_STARTED'
          ? {
              ...prev,
              journeyStatus: 'EN_ROUTE',
              targetStopType: 'PICKUP',
              progressPercent: Math.max(5, prev.progressPercent),
              statusMessage: 'Tài xế đang trên đường đến đón bạn',
            }
          : prev,
      );
    } else {
      isCompletedRef.current = false;
    }
  }, [tripStatus, bookingStatus]);

  /**
   * Tải trạng thái tức thì từ `GET /api/v1/trips/:id/tracking-overview`
   */
  const fetchTrackingOverview = useCallback(async () => {
    if (!tripId || !effectiveEnabled) return;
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
      const incomingDelay: PassengerDelayNotice | null = data.delayNotice
        ? {
            delayMinutes: Number(data.delayNotice.delayMinutes || 15),
            reason: data.delayNotice.reason || '',
            reportedAt: data.delayNotice.reportedAt || new Date().toISOString(),
          }
        : null;

      if (trackingSource) {
        const isCompleted =
          data.status === 'COMPLETED' ||
          myBooking?.status === 'COMPLETED' ||
          myBooking?.status === 'DROPPED_OFF' ||
          myBooking?.dropoffStop?.status === 'COMPLETED' ||
          trackingSource.journeyStatus === 'COMPLETED';

        const isPickedUp =
          !isCompleted &&
          (myBooking?.status === 'PICKED_UP' ||
            myBooking?.status === 'IN_TRANSIT' ||
            myBooking?.pickupStop?.status === 'COMPLETED' ||
            trackingSource.targetStopType === 'DROPOFF' ||
            trackingSource.journeyStatus === 'IN_TRANSIT');

        const targetStopType: 'PICKUP' | 'DROPOFF' =
          isPickedUp || isCompleted ? 'DROPOFF' : 'PICKUP';

        let nextJourney: PassengerJourneyStatus;
        if (isCompleted) {
          nextJourney = 'COMPLETED';
        } else if (trackingSource.journeyStatus) {
          nextJourney = trackingSource.journeyStatus as PassengerJourneyStatus;
        } else if (isPickedUp) {
          nextJourney = 'IN_TRANSIT';
        } else if (data.status === 'IN_PROGRESS') {
          nextJourney = 'EN_ROUTE';
        } else {
          nextJourney = 'NOT_STARTED';
        }

        isCompletedRef.current = isCompleted;

        const isStationaryAtTarget =
          nextJourney === 'ARRIVED' ||
          nextJourney === 'COMPLETED' ||
          nextJourney === 'NOT_STARTED';

        const safeEtaMin = isStationaryAtTarget
          ? 0
          : Math.max(1, Number(trackingSource.etaMin || 1));
        const safeDistM = isStationaryAtTarget
          ? 0
          : Math.max(0, Number(trackingSource.distanceM || 0));
        const safeProgress = clampSafeProgressPercent(
          trackingSource.progressPercent,
          nextJourney,
        );

        const activeStop =
          targetStopType === 'DROPOFF'
            ? myBooking?.dropoffStop
            : myBooking?.pickupStop;
        if (activeStop?.id) {
          activeTargetStopIdRef.current = activeStop.id;
        }

        if (nextJourney === 'APPROACHING') {
          if (
            targetStopType === 'DROPOFF' &&
            !hasTriggeredApproachingDropoffHapticRef.current
          ) {
            hasTriggeredApproachingDropoffHapticRef.current = true;
            void Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Warning,
            );
          } else if (
            targetStopType === 'PICKUP' &&
            !hasTriggeredApproachingPickupHapticRef.current
          ) {
            hasTriggeredApproachingPickupHapticRef.current = true;
            void Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Warning,
            );
          }
        }

        const isNextStop =
          typeof trackingSource.isNextStop === 'boolean'
            ? trackingSource.isNextStop
            : data.currentLeg?.targetStopId && activeStop?.id
            ? data.currentLeg.targetStopId === activeStop.id
            : isStationaryAtTarget ||
              nextJourney === 'APPROACHING' ||
              !trackingSource.statusMessage?.includes('trạm trước');

        setState((prev) => ({
          ...prev,
          journeyStatus: nextJourney,
          statusMessage:
            nextJourney === 'COMPLETED'
              ? 'Chuyến đi đã hoàn thành'
              : trackingSource.statusMessage || prev.statusMessage,
          etaMinutes: safeEtaMin,
          remainingSeconds: isStationaryAtTarget ? 0 : safeEtaMin * 60,
          distanceMeters: safeDistM,
          distanceKm: Number((safeDistM / 1000).toFixed(1)),
          progressPercent: safeProgress,
          isNextStop,
          targetStopType,
          delayNotice: incomingDelay ?? prev.delayNotice,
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
        isCompletedRef.current = true;
        setState((prev) => ({
          ...prev,
          journeyStatus: 'COMPLETED',
          targetStopType: 'DROPOFF',
          statusMessage: 'Chuyến đi đã hoàn thành',
          etaMinutes: 0,
          remainingSeconds: 0,
          distanceMeters: 0,
          distanceKm: 0,
          progressPercent: 100,
          delayNotice: incomingDelay ?? prev.delayNotice,
          lastUpdatedAt: new Date(),
        }));
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời trong lúc polling ngầm
    } finally {
      isFetchingRef.current = false;
    }
  }, [tripId, bookingId, effectiveEnabled]);

  // Kết nối Socket.IO `/tracking` và lắng nghe sự kiện thời gian thực
  useEffect(() => {
    if (!tripId || !effectiveEnabled) return;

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
      if (isCompletedRef.current) return;

      activeTargetStopIdRef.current = payload.targetStopId;
      const targetStopType: 'PICKUP' | 'DROPOFF' =
        payload.stopType === 'DROPOFF' ? 'DROPOFF' : 'PICKUP';
      const nextJourney: PassengerJourneyStatus =
        payload.journeyStatus ||
        (targetStopType === 'DROPOFF' ? 'IN_TRANSIT' : 'EN_ROUTE');

      if (nextJourney === 'APPROACHING') {
        if (
          targetStopType === 'DROPOFF' &&
          !hasTriggeredApproachingDropoffHapticRef.current
        ) {
          hasTriggeredApproachingDropoffHapticRef.current = true;
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Warning,
          );
        } else if (
          targetStopType === 'PICKUP' &&
          !hasTriggeredApproachingPickupHapticRef.current
        ) {
          hasTriggeredApproachingPickupHapticRef.current = true;
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Warning,
          );
        }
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
        targetStopType,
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
            targetStopType: 'PICKUP',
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
          // Chuyển mượt từ Giai đoạn 1 (Đón) -> Giai đoạn 2 (Đang trên xe về Điểm trả)
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success,
          );
          setState((prev) => ({
            ...prev,
            journeyStatus: 'IN_TRANSIT',
            targetStopType: 'DROPOFF',
            progressPercent: 5,
            statusMessage: 'Đang trên xe về điểm trả',
            lastUpdatedAt: new Date(),
          }));
        } else if (
          payload.status === 'ARRIVED' &&
          payload.stopType === 'DROPOFF'
        ) {
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success,
          );
          setState((prev) => ({
            ...prev,
            journeyStatus: 'ARRIVED',
            targetStopType: 'DROPOFF',
            progressPercent: 100,
            etaMinutes: 0,
            remainingSeconds: 0,
            distanceMeters: 0,
            distanceKm: 0,
            statusMessage: 'Bạn đã đến điểm trả an toàn!',
            lastUpdatedAt: new Date(),
          }));
        } else if (
          payload.status === 'COMPLETED' &&
          payload.stopType === 'DROPOFF'
        ) {
          isCompletedRef.current = true;
          void Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success,
          );
          setState((prev) => ({
            ...prev,
            journeyStatus: 'COMPLETED',
            targetStopType: 'DROPOFF',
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
                targetStopType: 'PICKUP',
                progressPercent: 5,
                statusMessage: 'Tài xế đã xuất phát và đang đến đón bạn',
                lastUpdatedAt: new Date(),
              }
            : prev,
        );
      } else if (payload.status === 'COMPLETED') {
        isCompletedRef.current = true;
        setState((prev) => ({
          ...prev,
          journeyStatus: 'COMPLETED',
          targetStopType: 'DROPOFF',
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

    const handleTripDelayed = (payload: TripDelayedEventPayload) => {
      if (Number(payload.tripId) !== Number(tripId)) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setState((prev) => ({
        ...prev,
        delayNotice: {
          delayMinutes: Number(payload.delayMinutes || 15),
          reason:
            payload.reason || 'Tài xế thông báo xe di chuyển chậm hơn dự kiến',
          reportedAt: payload.reportedAt || payload.timestamp || new Date().toISOString(),
        },
        lastUpdatedAt: new Date(),
      }));
    };

    if (socket) {
      socket.on('driver:location', handleDriverLocation);
      socket.on('eta:update', handlePersonalizedEta);
      socket.on('stop:status', handleStopStatus);
      socket.on('trip:status', handleTripStatus);
      socket.on('trip:frozen', handleTripFrozen);
      socket.on('trip:delayed', handleTripDelayed);
    }

    return () => {
      unsubConn();
      if (socket) {
        socket.off('driver:location', handleDriverLocation);
        socket.off('eta:update', handlePersonalizedEta);
        socket.off('stop:status', handleStopStatus);
        socket.off('trip:status', handleTripStatus);
        socket.off('trip:frozen', handleTripFrozen);
        socket.off('trip:delayed', handleTripDelayed);
      }
      trackingSocket.unsubscribeTrip(tripId);
    };
  }, [tripId, bookingId, effectiveEnabled, fetchTrackingOverview]);

  // Ticker đếm ngược 1s cục bộ chạy mượt cho cả Giai đoạn 1 (EN_ROUTE/APPROACHING) & Giai đoạn 2 (IN_TRANSIT/APPROACHING)
  useEffect(() => {
    const isActivelyMoving =
      state.journeyStatus === 'EN_ROUTE' ||
      state.journeyStatus === 'APPROACHING' ||
      state.journeyStatus === 'IN_TRANSIT';
    if (!effectiveEnabled || !isActivelyMoving) {
      return;
    }

    const ticker = setInterval(() => {
      setState((prev) => {
        if (
          prev.journeyStatus !== 'EN_ROUTE' &&
          prev.journeyStatus !== 'APPROACHING' &&
          prev.journeyStatus !== 'IN_TRANSIT'
        ) {
          return prev;
        }
        if (prev.remainingSeconds <= 0) return prev;
        const nextSec = Math.max(30, prev.remainingSeconds - 1);
        const nextMin = Math.max(1, Math.ceil(nextSec / 60));

        let nextJourney = prev.journeyStatus;
        if (prev.isNextStop && nextSec <= 300) {
          nextJourney = 'APPROACHING';
          if (
            prev.targetStopType === 'DROPOFF' &&
            !hasTriggeredApproachingDropoffHapticRef.current
          ) {
            hasTriggeredApproachingDropoffHapticRef.current = true;
            void Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Warning,
            );
          } else if (
            prev.targetStopType === 'PICKUP' &&
            !hasTriggeredApproachingPickupHapticRef.current
          ) {
            hasTriggeredApproachingPickupHapticRef.current = true;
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
  }, [effectiveEnabled, state.journeyStatus]);

  // Polling HTTP dự phòng giữ giao diện luôn khớp với Tài xế ngay cả khi 4G chập chờn
  useEffect(() => {
    if (!effectiveEnabled || !tripId) return;

    const isActivelyTracking =
      state.journeyStatus === 'EN_ROUTE' ||
      state.journeyStatus === 'APPROACHING' ||
      state.journeyStatus === 'ARRIVED' ||
      state.journeyStatus === 'IN_TRANSIT';

    const intervalMs = !state.isConnected
      ? 8000
      : isActivelyTracking
      ? 12000
      : 25000;

    const pollTimer = setInterval(() => {
      void fetchTrackingOverview();
    }, intervalMs);

    return () => clearInterval(pollTimer);
  }, [
    effectiveEnabled,
    tripId,
    state.isConnected,
    state.journeyStatus,
    fetchTrackingOverview,
  ]);

  return {
    ...state,
    refreshOverviewNow: fetchTrackingOverview,
  };
}
