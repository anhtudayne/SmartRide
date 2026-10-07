/**
 * SmartRide — Booking & Payment Types
 *
 * Khớp với Prisma schema: Booking, Payment, Review
 */

// ─── Enums ───
export type BookingStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DROPPED_OFF'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

export type PaymentStatus = 'PENDING' | 'COMPLETED';

// ─── Booking ───
export interface Booking {
  id: number;
  tripId: number;
  passengerId: number;
  rideRequestId: number | null;
  passengerCount: number;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  totalPrice: number;
  status: BookingStatus;
  bookedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;

  // Relations (populated)
  trip?: import('./trip.types').Trip;
  payment?: Payment;
  review?: Review;
}

// ─── Payment ───
export interface Payment {
  id: number;
  bookingId: number;
  amount: number;
  status: PaymentStatus;
  paidAt: string | null;
  createdAt: string;
}

// ─── Review ───
export interface Review {
  id: number;
  bookingId: number;
  rating: number;
  comment: string | null;
  createdAt: string;
}

// ─── Create Booking Request ───
export interface CreateBookingRequest {
  tripId: number;
  passengerCount: number;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  note?: string;
}

// ─── Create Review Request ───
export interface CreateReviewRequest {
  bookingId: number;
  rating: number;
  comment?: string;
}

/** Human-readable booking status labels */
export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  PICKED_UP: 'Đã đón',
  IN_TRANSIT: 'Đang di chuyển',
  DROPPED_OFF: 'Đã trả',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  NO_SHOW: 'Không đến',
};
