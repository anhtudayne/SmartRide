/**
 * SmartRide — Notification Types
 *
 * Dùng cho Notifications Screen + Home Badge count
 */

// ─── Enums ───
export type NotificationType =
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_REFUND'
  | 'TRIP_FROZEN'
  | 'TRIP_REMINDER'
  | 'DRIVER_ARRIVING'
  | 'TRIP_STARTED'
  | 'TRIP_COMPLETED'
  | 'PROMOTION'
  | 'SYSTEM'
  | 'REVIEW_RECEIVED'
  | 'REVIEW_REMINDER';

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
  imageHint?: 'mountain' | 'beach' | 'city';
}

export interface RecentTrip {
  id: string;
  destination: string;
  rawDestination?: string;
  origin?: string;
  price: number;
  date: string;
  status?: string;
}

export interface ActiveTrip {
  id: string;
  tripId?: string;
  driverName: string;
  driverAvatar?: string;
  vehicleName: string;
  licensePlate: string;
  etaMinutes: number;
  origin: string;
  destination: string;
  isFrozen?: boolean;
  isPickedUp?: boolean;
  departureTimeIso?: string;
  targetArrivalTimeIso?: string;
  status: 'DRIVER_ARRIVING' | 'IN_PROGRESS' | 'PICKED_UP' | 'UPCOMING';
}

export interface Promotion {
  id: string;
  title: string;
  description: string;
  discountPercent?: number;
  badge?: string;
  iconType?: 'discount' | 'clock' | 'users';
  ctaText?: string;
  route?: string;
  validUntil: string;
  gradient: [string, string];
}
