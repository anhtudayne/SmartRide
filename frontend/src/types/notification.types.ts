/**
 * SmartRide — Notification Types
 *
 * Dùng cho Notifications Screen + Home Badge count
 */

// ─── Enums ───
export type NotificationType =
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_CANCELLED'
  | 'TRIP_FROZEN'
  | 'TRIP_REMINDER'
  | 'DRIVER_ARRIVING'
  | 'TRIP_STARTED'
  | 'TRIP_COMPLETED'
  | 'PROMOTION'
  | 'SYSTEM'
  | 'REVIEW_RECEIVED';

// ─── Notification ───
export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, any>;
  isRead: boolean;
  createdAt: string;
}

// ─── Home Screen specific types ───
export interface PopularRoute {
  id: string;
  origin: string;
  destination: string;
  minPrice: number;
  tripCount: number;
  emoji: string;
}

export interface RecentTrip {
  id: string;
  destination: string;
  price: number;
  date: string;
}

export interface ActiveTrip {
  id: string;
  driverName: string;
  driverAvatar?: string;
  vehicleName: string;
  licensePlate: string;
  etaMinutes: number;
  origin: string;
  destination: string;
  status: 'DRIVER_ARRIVING' | 'IN_PROGRESS';
}

export interface Promotion {
  id: string;
  title: string;
  description: string;
  discountPercent?: number;
  route?: string;
  validUntil: string;
  gradient: [string, string];
}
