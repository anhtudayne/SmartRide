import { ConstraintViolation } from '../../optimization/optimization.types.js';

export interface RouteStopOutputDto {
  id: number;
  stopOrder: number;
  stopType: string;
  phase: string;
  latitude: number;
  longitude: number;
  address: string | null;
  routePosition: number | null;
  passengerCount: number | null;
  bookingId: number | null;
  plannedArrival: string | null;
  plannedDeparture: string | null;
  estimatedArrival: string | null;
  status: string;
}

export interface BookingResultDto {
  id: number;
  bookingId: number;
  bookingCode: string;
  tripId: number;
  passengerId: number;
  passengerCount: number;
  seats: number;
  status: string;
  acceptanceMode: 'AUTO_ACCEPT';
  etaQuality: 'ESTIMATED' | 'COMMITTED';
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  pickupMode: string;
  dropoffMode: string;
  pickupMeetingPoint?: {
    name: string;
    address: string;
    lat: number;
    lng: number;
    type: 'GAS_STATION' | 'REST_STOP' | 'ROUTE_PROJECTION';
    walkDistanceMeters: number;
  };
  dropoffMeetingPoint?: {
    name: string;
    address: string;
    lat: number;
    lng: number;
    type: 'GAS_STATION' | 'REST_STOP' | 'ROUTE_PROJECTION';
    walkDistanceMeters: number;
  };
  holdMinutes?: number;
  holdExpiresAt?: string | null;
  pricePerSeat: number;
  totalPrice: number;
  estimatedPickupTime: string;
  estimatedDropoffTime: string;
  pickupWindowStart: string;
  pickupWindowEnd: string;
  etaPickupRange: [string, string];
  promisedPickupTime: string | null;
  inVehicleMin: number;
  bookedAt: string;
  trip?: any;
  passenger?: any;
  reoptimization?: {
    lastPickupStopId?: string;
    firstDropoffStopId?: string;
    totalStops: number;
    totalDriverDurationSec: number;
    midRoutePolyline?: string;
    updatedExistingBookingsCount: number;
    routeStops: RouteStopOutputDto[];
  };
}

export interface CancelBookingResultDto {
  message: string;
  bookingId: number;
  tripId: number;
  status: 'CANCELLED';
  refundPercent: number;
  refundAmount: number;
  hasRefundRequest?: boolean;
  refundRequestId?: number;
  cancelledAt: string;
  reoptimization?: {
    remainingBookingsCount: number;
    totalStops: number;
    updatedBookingsCount: number;
    routeStops: RouteStopOutputDto[];
  };
}

export interface BookingFeasibilityErrorPayload {
  code:
    | 'TRIP_NOT_FEASIBLE'
    | 'TRIP_LOCKED_CONCURRENCY'
    | 'TRIP_FROZEN'
    | 'CUTOFF_EXCEEDED'
    | 'INSUFFICIENT_SEATS';
  message: string;
  tripId: number;
  violations?: ConstraintViolation[];
  suggestion?: string;
}

