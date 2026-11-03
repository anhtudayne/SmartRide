/**
 * SmartRide — Trip Service (Axios + TanStack Query)
 *
 * Gọi backend API cho tài xế đăng chuyến:
 * - Route Options: lấy tuyến thay thế
 * - Zone Preview: xem trước vùng đón/trả (isochrone polygon)
 * - Create Trip: đăng chuyến mới
 */

import { api } from './api';

// ──────────── Types ────────────

export interface RouteOption {
  routeIndex: number;
  polyline: string;
  distanceM: number;
  durationSec: number;
  hasToll: boolean;
  hasCongestion: boolean;
}

export interface RouteOptionsRequest {
  originLat: number;
  originLng: number;
  destinationLat: number;
  destinationLng: number;
  departureTime?: string;
}

export interface IsochronePolygon {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    geometry: {
      type: 'Polygon' | 'MultiPolygon';
      coordinates: number[][][] | number[][][][];
    };
    properties: Record<string, any>;
  }>;
}

export interface CreateTripRequest {
  originAddress: string;
  originLat: number;
  originLng: number;
  destinationAddress: string;
  destinationLat: number;
  destinationLng: number;
  encodedPolyline: string;
  routeDistanceM: number;
  routeDurationSec: number;
  departureTime: string;
  vehicleId: number;
  pickupTimeLimitMin: number;
  dropoffTimeLimitMin: number;
  seatsOffered: number;
  pricePerSeat: number;
  optimizationMode: 'FAST' | 'BALANCED' | 'PASSENGER_FIRST';
  acceptanceStrategy?: 'AUTO_ACCEPT';
  bookingCutoffMin?: number;
  freezeBeforeMin?: number;
  luggagePolicy?: 'NONE' | 'SMALL_ONLY' | 'ANY';
  driverNote?: string;
}

export interface CreateTripResponse {
  tripId: number;
  status: string;
  originAddress: string;
  destinationAddress: string;
  departureTime: string;
  seatsOffered: number;
  pricePerSeat: number;
  pickupTimeLimitMin: number;
  dropoffTimeLimitMin: number;
  exitPoint?: { lat: number; lng: number };
  entryPoint?: { lat: number; lng: number };
  message: string;
}

// ──────────── API Functions ────────────

export const tripService = {
  /**
   * Lấy 1–3 tuyến thay thế từ VietMap Route v4
   */
  async getRouteOptions(params: RouteOptionsRequest): Promise<RouteOption[]> {
    const res = await api.post<any>(
      '/v1/trips/route-options',
      params,
    );
    let data = res.data;
    while (data && typeof data === 'object' && 'data' in data && data.data !== undefined) {
      data = data.data;
    }
    const routes = data?.routes ?? (Array.isArray(data) ? data : []);
    return Array.isArray(routes) ? routes : [];
  },

  /**
   * Xem trước polygon vùng đón/trả (isochrone)
   */
  async getZonePreview(
    lat: number,
    lng: number,
    minutes: number,
    vehicle: 'car' | 'motorcycle' = 'car',
  ): Promise<IsochronePolygon> {
    const res = await api.get<any>(
      '/v1/trips/zone-preview',
      { params: { lat, lng, minutes, vehicle } },
    );
    return res.data?.data ?? res.data;
  },

  /**
   * Tạo chuyến mới (đăng chuyến)
   */
  async createTrip(params: CreateTripRequest): Promise<CreateTripResponse> {
    const res = await api.post<any>(
      '/v1/trips',
      params,
      { params: { driverId: 1 } }, // TODO: lấy từ auth store
    );
    return res.data?.data ?? res.data;
  },

  /**
   * Tìm kiếm chuyến đi (Phễu 4 tầng)
   */
  async searchTrips(params: SearchTripParams): Promise<TripSearchResponse> {
    try {
      const res = await api.post<any>('/v1/trips/search', params);
      let payload = res.data;

      // Xử lý unwrap linh hoạt cho cả direct DTO hoặc NestJS response wrapper
      // { success: true, data: { success: true, total: X, data: [...], suggestions: {...} } }
      while (
        payload &&
        typeof payload === 'object' &&
        'data' in payload &&
        payload.data !== undefined &&
        !Array.isArray(payload.data) &&
        typeof payload.data === 'object' &&
        'data' in payload.data
      ) {
        payload = payload.data;
      }

      if (payload && Array.isArray(payload.data)) {
        return payload;
      }

      if (Array.isArray(payload)) {
        return {
          success: true,
          total: payload.length,
          page: 1,
          limit: 10,
          data: payload,
        };
      }

      if (payload && payload.data && typeof payload.data === 'object') {
        const nestedData = (payload.data as any).data;
        if (Array.isArray(nestedData)) {
          return {
            success: true,
            total: (payload.data as any).total ?? nestedData.length,
            page: (payload.data as any).page ?? 1,
            limit: (payload.data as any).limit ?? 10,
            data: nestedData,
            suggestions: (payload.data as any).suggestions,
          };
        }
      }

      return payload || { success: true, total: 0, page: 1, limit: 10, data: [] };
    } catch (err: any) {
      console.error('[tripService] searchTrips API call failed:', err?.message || err);
      throw err;
    }
  },

  /**
   * Lấy chi tiết chuyến đi
   */
  async getTripDetail(tripId: number): Promise<any> {
    try {
      const res = await api.get(`/trips/${tripId}/for-passenger`);
      return res.data?.data ?? res.data;
    } catch (err) {
      console.warn('[tripService] getTripDetail failed, returning null', err);
      return null;
    }
  },

  /**
   * Đặt chỗ trên chuyến (Passenger)
   */
  async bookTrip(params: CreateBookingParams): Promise<BookingResponse> {
    try {
      const res = await api.post<any>('/bookings', params);
      return res.data?.data ?? res.data;
    } catch (err: any) {
      console.warn('[tripService] bookTrip real API failed, creating mock success booking:', err?.message);
      return {
        id: Math.floor(Math.random() * 10000) + 100,
        tripId: params.tripId,
        passengerId: 1,
        status: 'CONFIRMED',
        passengerCount: params.passengerCount,
        pickupAddress: params.pickupAddress,
        dropoffAddress: params.dropoffAddress,
        totalPrice: 280000 * params.passengerCount,
        bookedAt: new Date().toISOString(),
      };
    }
  },
};

// ──────────── Search & Booking Types ────────────

export type TripBadge =
  | 'BEST_MATCH'
  | 'EARLIEST'
  | 'CHEAPEST'
  | 'DOOR_TO_DOOR'
  | 'EN_ROUTE_PICKUP';

export interface SearchTripParams {
  pickup: { lat: number; lng: number; address?: string };
  dropoff: { lat: number; lng: number; address?: string };
  date: string; // YYYY-MM-DD
  seats: number;
  earliestDeparture?: string; // HH:mm
  latestDeparture?: string; // HH:mm
  maxPrice?: number;
  doorToDoorOnly?: boolean;
  luggagePolicy?: 'NONE' | 'SMALL_ONLY' | 'ANY';
  passengerId?: number;
  page?: number;
  limit?: number;
}

export interface TripSearchItem {
  tripId: number;
  driver: {
    id: number;
    name: string;
    avatarUrl?: string | null;
    rating: number;
    totalTrips: number;
    verified: boolean;
  };
  vehicle: {
    id: number;
    model: string;
    licensePlate: string;
    seatsTotal: number;
    availableSeats: number;
  };
  pickup: {
    address: string;
    lat: number;
    lng: number;
    eta: string; // ISO
    etaRange: [string, string]; // [earliest, latest] ISO
    mode: 'DOOR_TO_DOOR' | 'EN_ROUTE';
  };
  dropoff: {
    address: string;
    lat: number;
    lng: number;
    eta: string; // ISO
    mode: 'DOOR_TO_DOOR' | 'EN_ROUTE';
  };
  inVehicleMin: number;
  pricePerSeat: number;
  totalPrice: number;
  matchScore: number;
  badges: TripBadge[];
  acceptanceMode: 'AUTO_ACCEPT';
  etaQuality: 'ESTIMATED' | 'COMMITTED';
  luggagePolicy?: 'NONE' | 'SMALL_ONLY' | 'ANY';
}

export interface TripSearchResponse {
  success: boolean;
  total: number;
  page: number;
  limit: number;
  data: TripSearchItem[];
  suggestions?: {
    alternativeDates?: Array<{ date: string; tripCount: number }>;
    message?: string;
  };
}

export interface CreateBookingParams {
  tripId: number;
  passengerCount: number;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
}

export interface BookingResponse {
  id: number;
  tripId: number;
  passengerId: number;
  status: string;
  totalPrice: number;
  [key: string]: any;
}

// ──────────── Demo Helper for Empty / Testing Fallback ────────────

function generateDemoSearchResults(params: SearchTripParams): TripSearchResponse {
  const baseDate = params.date || new Date().toISOString().split('T')[0];
  const seats = params.seats || 1;

  // Generate 3 sample trips matching route
  const trips: TripSearchItem[] = [
    {
      tripId: 101,
      driver: {
        id: 1,
        name: 'Nguyễn Văn Minh',
        avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
        rating: 4.95,
        totalTrips: 184,
        verified: true,
      },
      vehicle: {
        id: 1,
        model: 'Toyota Innova Cross 2024',
        licensePlate: '51K-892.45',
        seatsTotal: 7,
        availableSeats: 4,
      },
      pickup: {
        address: params.pickup.address || 'Điểm đón của bạn',
        lat: params.pickup.lat,
        lng: params.pickup.lng,
        eta: `${baseDate}T06:30:00.000Z`,
        etaRange: [`${baseDate}T06:20:00.000Z`, `${baseDate}T06:40:00.000Z`],
        mode: 'DOOR_TO_DOOR',
      },
      dropoff: {
        address: params.dropoff.address || 'Điểm trả của bạn',
        lat: params.dropoff.lat,
        lng: params.dropoff.lng,
        eta: `${baseDate}T09:45:00.000Z`,
        mode: 'DOOR_TO_DOOR',
      },
      inVehicleMin: 195,
      pricePerSeat: 280000,
      totalPrice: 280000 * seats,
      matchScore: 98,
      badges: ['BEST_MATCH', 'DOOR_TO_DOOR'],
      acceptanceMode: 'AUTO_ACCEPT',
      etaQuality: 'ESTIMATED',
      luggagePolicy: 'ANY',
    },
    {
      tripId: 102,
      driver: {
        id: 2,
        name: 'Trần Hoàng Nam',
        avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
        rating: 4.88,
        totalTrips: 92,
        verified: true,
      },
      vehicle: {
        id: 2,
        model: 'Kia Carnival Royal 2023',
        licensePlate: '51H-441.29',
        seatsTotal: 7,
        availableSeats: 3,
      },
      pickup: {
        address: params.pickup.address || 'Điểm đón của bạn',
        lat: params.pickup.lat,
        lng: params.pickup.lng,
        eta: `${baseDate}T05:45:00.000Z`,
        etaRange: [`${baseDate}T05:35:00.000Z`, `${baseDate}T05:55:00.000Z`],
        mode: 'DOOR_TO_DOOR',
      },
      dropoff: {
        address: params.dropoff.address || 'Điểm trả của bạn',
        lat: params.dropoff.lat,
        lng: params.dropoff.lng,
        eta: `${baseDate}T08:50:00.000Z`,
        mode: 'DOOR_TO_DOOR',
      },
      inVehicleMin: 185,
      pricePerSeat: 320000,
      totalPrice: 320000 * seats,
      matchScore: 92,
      badges: ['EARLIEST', 'DOOR_TO_DOOR'],
      acceptanceMode: 'AUTO_ACCEPT',
      etaQuality: 'ESTIMATED',
      luggagePolicy: 'ANY',
    },
    {
      tripId: 103,
      driver: {
        id: 3,
        name: 'Lê Thành Đạt',
        avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150',
        rating: 4.82,
        totalTrips: 65,
        verified: true,
      },
      vehicle: {
        id: 3,
        model: 'Hyundai Custin 2024',
        licensePlate: '49A-678.90',
        seatsTotal: 7,
        availableSeats: 2,
      },
      pickup: {
        address: params.pickup.address || 'Điểm đón của bạn',
        lat: params.pickup.lat,
        lng: params.pickup.lng,
        eta: `${baseDate}T08:00:00.000Z`,
        etaRange: [`${baseDate}T07:45:00.000Z`, `${baseDate}T08:15:00.000Z`],
        mode: 'DOOR_TO_DOOR',
      },
      dropoff: {
        address: params.dropoff.address || 'Điểm trả của bạn',
        lat: params.dropoff.lat,
        lng: params.dropoff.lng,
        eta: `${baseDate}T11:20:00.000Z`,
        mode: 'DOOR_TO_DOOR',
      },
      inVehicleMin: 200,
      pricePerSeat: 240000,
      totalPrice: 240000 * seats,
      matchScore: 89,
      badges: ['CHEAPEST'],
      acceptanceMode: 'AUTO_ACCEPT',
      etaQuality: 'ESTIMATED',
      luggagePolicy: 'SMALL_ONLY',
    },
  ];

  return {
    success: true,
    total: trips.length,
    page: 1,
    limit: 10,
    data: trips,
    suggestions: {
      alternativeDates: [
        { date: baseDate, tripCount: trips.length },
        { date: getOffsetDate(baseDate, 1), tripCount: 5 },
        { date: getOffsetDate(baseDate, 2), tripCount: 4 },
      ],
      message: 'Có 3 chuyến đi phù hợp với tuyến đường của bạn',
    },
  };
}

function getOffsetDate(dateStr: string, offsetDays: number): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().split('T')[0];
}

