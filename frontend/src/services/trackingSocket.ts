/**
 * SmartRide — Tracking Socket.IO Singleton Service (Sprint 6 Tasks 6.9 & 6.12)
 *
 * Kết nối tới WebSocket Namespace `/tracking` của NestJS Backend:
 * - Tự động đính kèm JWT token vào `auth.token` khi handshake
 * - Quản lý đăng ký phòng 4 tầng (`trip:subscribe` / `trip:unsubscribe`)
 * - Phát sự kiện `driver:location` (mỗi 3-5s) và `driver:stop_status`
 * - Lắng nghe `driver:location`, `eta:update` (phòng riêng tư), `stop:status`, `trip:status`
 * - Hỗ trợ chế độ giả lập ngắt kết nối (`setSimulatedOffline`) phục vụ Test Simulator R5
 */

import { io, Socket } from 'socket.io-client';
import { API_CONFIG } from '@/constants/config';
import { useAuthStore } from '@/stores/useAuthStore';

export interface DriverLocationEventPayload {
  tripId: number;
  lat: number;
  lng: number;
  speed?: number;
  heading?: number;
  timestamp?: string;
  isSimulated?: boolean;
}

export interface PersonalizedEtaEventPayload {
  tripId: number;
  nextStopId: number;
  targetStopId: number;
  targetBookingId: number;
  passengerId: number;
  stopType: 'PICKUP' | 'DROPOFF';
  stopOrder: number;
  distanceM: number;
  durationSec: number;
  etaMin: number;
  progressPercent: number;
  journeyStatus:
    | 'NOT_STARTED'
    | 'EN_ROUTE'
    | 'APPROACHING'
    | 'ARRIVED'
    | 'IN_TRANSIT'
    | 'COMPLETED';
  statusMessage: string;
  isNextStop: boolean;
  timestamp: string;
}

export interface StopStatusEventPayload {
  tripId: number;
  stopId: number;
  bookingId?: number | null;
  stopType: string;
  status: 'PENDING' | 'APPROACHING' | 'ARRIVED' | 'COMPLETED' | 'SKIPPED';
  actualArrival?: string | null;
  actualDeparture?: string | null;
  timestamp: string;
  nextLeg?: {
    targetStopId: number;
    stopOrder: number;
    stopType: string;
    address: string;
    lat: number;
    lng: number;
    polyline: string;
    distanceM: number;
    durationSec: number;
    isZeroOrNearDistance?: boolean;
    clusteredStopIds?: number[];
  } | null;
}

export interface TripStatusEventPayload {
  tripId: number;
  status: string;
  timestamp: string;
}

export interface TripFrozenEventPayload {
  tripId: number;
  isFrozen: boolean;
  frozenAt: string;
  timestamp: string;
}

export interface TripDelayedEventPayload {
  tripId: number;
  delayMinutes: number;
  reason: string;
  reportedAt: string;
  timestamp: string;
}

class TrackingSocketManager {
  private socket: Socket | null = null;
  private currentToken: string | null = null;
  private simulatedOffline = false;
  private connectionListeners = new Set<(connected: boolean) => void>();
  private activeSubscriptions = new Map<
    number,
    { tripId: number; bookingId?: number; refCount: number }
  >();

  public connect(): Socket | null {
    if (this.simulatedOffline) {
      return null;
    }

    const token = useAuthStore.getState().accessToken;
    if (!token) {
      return null;
    }

    if (this.socket && this.socket.connected && this.currentToken === token) {
      return this.socket;
    }

    if (this.socket && this.currentToken !== token) {
      this.socket.disconnect();
      this.socket = null;
    }

    if (!this.socket) {
      const wsBase = API_CONFIG.WS_URL.replace(/\/$/, '');
      this.currentToken = token;
      this.socket = io(`${wsBase}/tracking`, {
        transports: ['websocket', 'polling'],
        // Dynamic auth callback: luôn lấy JWT mới nhất từ store mỗi lần reconnect (tránh stale token khi chuyến dài 3-5h)
        auth: (cb) => {
          const freshToken = useAuthStore.getState().accessToken || this.currentToken;
          this.currentToken = freshToken;
          cb({ token: freshToken });
        },
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1500,
        reconnectionDelayMax: 5000,
      });

      this.socket.on('connect', () => {
        this.notifyConnectionChange(true);
        // Tự động đăng ký lại toàn bộ phòng đang theo dõi khi Socket.IO kết nối lại
        for (const sub of this.activeSubscriptions.values()) {
          this.socket?.emit('trip:subscribe', {
            tripId: sub.tripId,
            ...(sub.bookingId !== undefined ? { bookingId: sub.bookingId } : {}),
          });
        }
      });

      this.socket.on('disconnect', () => {
        this.notifyConnectionChange(false);
      });

      this.socket.on('connect_error', () => {
        this.notifyConnectionChange(false);
      });
    } else if (!this.socket.connected) {
      this.socket.connect();
    }

    return this.socket;
  }

  public getSocket(): Socket | null {
    if (this.simulatedOffline) return null;
    return this.socket ?? this.connect();
  }

  public isConnected(): boolean {
    if (this.simulatedOffline) return false;
    return Boolean(this.socket?.connected);
  }

  public subscribeTrip(tripId: number | string, bookingId?: number | string) {
    const numericTripId = Number(tripId);
    const numericBookingId =
      bookingId !== undefined && bookingId !== null ? Number(bookingId) : undefined;

    const existing = this.activeSubscriptions.get(numericTripId);
    const nextRefCount = (existing?.refCount ?? 0) + 1;
    const finalBookingId = numericBookingId ?? existing?.bookingId;

    this.activeSubscriptions.set(numericTripId, {
      tripId: numericTripId,
      bookingId: finalBookingId,
      refCount: nextRefCount,
    });

    const payload: { tripId: number; bookingId?: number } = {
      tripId: numericTripId,
      ...(finalBookingId !== undefined ? { bookingId: finalBookingId } : {}),
    };

    const s = this.connect();
    if (!s) return;

    if (s.connected) {
      s.emit('trip:subscribe', payload);
    }
  }

  public unsubscribeTrip(tripId: number | string) {
    const numericTripId = Number(tripId);
    const existing = this.activeSubscriptions.get(numericTripId);
    if (existing && existing.refCount > 1) {
      this.activeSubscriptions.set(numericTripId, {
        ...existing,
        refCount: existing.refCount - 1,
      });
      return;
    }

    this.activeSubscriptions.delete(numericTripId);
    if (!this.socket) return;
    this.socket.emit('trip:unsubscribe', { tripId: numericTripId });
  }

  public emitDriverLocation(payload: DriverLocationEventPayload) {
    if (this.simulatedOffline) return;
    const s = this.connect();
    if (!s) return;
    s.emit('driver:location', {
      ...payload,
      tripId: Number(payload.tripId),
      timestamp: payload.timestamp || new Date().toISOString(),
    });
  }

  public emitDriverStopStatus(payload: {
    tripId: number | string;
    stopId: number | string;
    status: 'ARRIVED' | 'COMPLETED';
  }) {
    if (this.simulatedOffline) return;
    const s = this.connect();
    if (!s) return;
    s.emit('driver:stop_status', {
      tripId: Number(payload.tripId),
      stopId: Number(payload.stopId),
      status: payload.status,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Phục vụ Test Simulator R5 (Task 6.14): Chủ động giả lập rớt mạng WebSocket
   */
  public setSimulatedOffline(offline: boolean) {
    this.simulatedOffline = offline;
    if (offline && this.socket) {
      this.socket.disconnect();
      this.notifyConnectionChange(false);
    } else if (!offline) {
      this.connect();
    }
  }

  public isSimulatedOffline(): boolean {
    return this.simulatedOffline;
  }

  public onConnectionChange(cb: (connected: boolean) => void): () => void {
    this.connectionListeners.add(cb);
    cb(this.isConnected());
    return () => {
      this.connectionListeners.delete(cb);
    };
  }

  private notifyConnectionChange(connected: boolean) {
    for (const listener of this.connectionListeners) {
      try {
        listener(connected);
      } catch {
        // ignore listener error
      }
    }
  }
}

export const trackingSocket = new TrackingSocketManager();

