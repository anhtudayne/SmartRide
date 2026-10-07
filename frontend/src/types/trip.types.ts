/**
 * SmartRide — Trip & Route Types
 *
 * Khớp với Prisma schema: Trip, RouteStop, RouteDetail, LocationHistory
 */

import type { Vehicle } from './vehicle.types';
import type { Driver } from './user.types';

// ─── Enums ───
export type TripStatus =
  | 'DRAFT'
  | 'PUBLISHED'
  | 'OPEN_FOR_BOOKING'
  | 'PARTIALLY_BOOKED'
  | 'FULL'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

export type StopType = 'ORIGIN' | 'PICKUP' | 'DROPOFF' | 'DESTINATION';
export type StopStatus = 'PENDING' | 'APPROACHING' | 'ARRIVED' | 'COMPLETED' | 'SKIPPED';

// ─── Trip ───
export interface Trip {
  id: number;
  driverId: number;
  vehicleId: number;
  originAddress: string;
  originLat: number;
  originLng: number;
  destinationAddress: string;
  destinationLat: number;
  destinationLng: number;
  departureTime: string;
  estimatedArrival: string | null;
  availableSeats: number;
  pricePerSeat: number;
  pickupRangeKm: number | null;
  status: TripStatus;
  driverNote: string | null;
  createdAt: string;
  updatedAt: string;

  // Relations (populated)
  driver?: Driver & { statistics?: { totalReviews: number; completionRate: number } };
  vehicle?: Vehicle;
  routeDetail?: RouteDetail;
  routeStops?: RouteStop[];
  bookingsCount?: number;
}

// ─── RouteStop ───
export interface RouteStop {
  id: number;
  tripId: number;
  bookingId: number | null;
  stopType: StopType;
  stopOrder: number;
  estimatedArrival: string | null;
  actualArrival: string | null;
  status: StopStatus;
  createdAt: string;
}

// ─── RouteDetail ───
export interface RouteDetail {
  id: number;
  tripId: number;
  encodedPolyline: string;
  totalDistanceKm: number;
  totalDurationMin: number;
  totalDetourMin: number;
  createdAt: string;
  updatedAt: string;
}

// ─── LocationHistory ───
export interface LocationHistory {
  id: number;
  tripId: number;
  latitude: number;
  longitude: number;
  speed: number | null;
  heading: number | null;
  recordedAt: string;
}

// ─── Search / Filter ───
export interface TripSearchFilters {
  originLat: number;
  originLng: number;
  destinationLat: number;
  destinationLng: number;
  originAddress: string;
  destinationAddress: string;
  date: string;
  passengerCount: number;
  vehicleType?: string;
  timeWindowStart?: string;
  timeWindowEnd?: string;
  maxDetourMinutes?: number;
  sortBy?: 'best_match' | 'price_asc' | 'price_desc' | 'departure_time' | 'rating';
}

// ─── Trip with Matching Score (from search results) ───
export interface TripSearchResult extends Trip {
  matchScore: number;
  routeOverlap: number;
  detourMinutes: number;
  pickupDistanceKm: number;
  driverRating: number;
}

// ─── Create Trip (Driver) ───
export interface CreateTripRequest {
  vehicleId: number;
  originAddress: string;
  originLat: number;
  originLng: number;
  destinationAddress: string;
  destinationLat: number;
  destinationLng: number;
  departureTime: string;
  availableSeats: number;
  pricePerSeat: number;
  pickupRangeKm?: number;
  driverNote?: string;
}
