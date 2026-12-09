/**
 * SmartRide — Trip Service (Axios + TanStack Query)
 *
 * Gọi backend API cho tài xế đăng chuyến:
 * - Route Options: lấy tuyến thay thế
 * - Zone Preview: xem trước vùng đón/trả (isochrone polygon)
 * - Create Trip: đăng chuyến mới
 */

import { Platform } from 'react-native';
import { api } from './api';
import { useAuthStore } from '@/stores/useAuthStore';
import type { DriverVehicleSummary } from '@/types/user.types';
import type { LuggagePolicyType } from '@/utils/luggagePolicy';

// ──────────── Types ────────────

export interface RouteOption {
  routeIndex: number;
  polyline: string;
  distanceM: number;
  durationSec: number;
  hasToll: boolean;
  hasCongestion: boolean;
  tollCost?: number;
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
  targetArrivalTime?: string; // R1: Target Arrival Time
  departureTime?: string;    // Calculated initial departure time
  vehicleId: number;
  pickupTimeLimitMin: number;
  dropoffTimeLimitMin: number;
  seatsOffered: number;
  pricePerSeat: number;
  optimizationMode: 'FAST' | 'BALANCED' | 'PASSENGER_FIRST';
  acceptanceStrategy?: 'AUTO_ACCEPT';
  bookingCutoffMin?: number;
  freezeBeforeMin?: number;
  luggagePolicy?: LuggagePolicyType;
  driverNote?: string;
  images?: string[];
}

export interface CreateTripResponse {
  tripId: number;
  status: string;
  originAddress: string;
  destinationAddress: string;
  targetArrivalTime?: string;
  departureTime: string;
  estimatedArrival?: string;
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
   * Lấy danh sách phương tiện thật của tài xế đang đăng nhập từ Backend (GET /api/vehicles)
   */
  async getMyVehicles(): Promise<DriverVehicleSummary[]> {
    const res = await api.get<any>('/vehicles');
    let data = res.data;
    while (data && typeof data === 'object' && 'data' in data && data.data !== undefined) {
      data = data.data;
    }
    return Array.isArray(data) ? data : [];
  },

  /**
   * Tạo chuyến mới (đăng chuyến — dùng JWT token thật và vehicleId thật của tài xế)
   */
  async createTrip(params: CreateTripRequest): Promise<CreateTripResponse> {
    const authUser = useAuthStore.getState().user;
    const realVehicleId = authUser?.driver?.vehicles?.[0]?.id;
    const payload: CreateTripRequest = {
      ...params,
      vehicleId: params.vehicleId || realVehicleId || 1,
    };

    const res = await api.post<any>('/v1/trips', payload);
    return res.data?.data ?? res.data;
  },

  /**
   * Tải ảnh giới thiệu xe / nội thất chuyến đi lên Cloudinary (POST /api/v1/trips/upload-image)
   */
  async uploadTripImage(imageUri: string): Promise<{ url: string; publicId?: string }> {
    const formData = new FormData();
    const filename = imageUri.split('/').pop() || `trip_${Date.now()}.jpg`;
    const match = /\.(\w+)$/.exec(filename);
    const ext = match ? match[1].toLowerCase() : 'jpeg';
    const mimeType =
      ext === 'png'
        ? 'image/png'
        : ext === 'webp'
        ? 'image/webp'
        : ext === 'heic'
        ? 'image/heic'
        : 'image/jpeg';

    formData.append('file', {
      uri: Platform.OS === 'ios' ? imageUri.replace('file://', '') : imageUri,
      name: filename,
      type: mimeType,
    } as any);

    const res = await api.post<any>('/v1/trips/upload-image', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      timeout: 30000,
    });
    return res.data?.data ?? res.data;
  },

  /**
   * Tìm kiếm chuyến đi (Phễu 4 tầng)
   */
  async searchTrips(params: SearchTripParams): Promise<TripSearchResponse> {
    const executeSearch = async () => {
      const res = await api.post<any>('/v1/trips/search', params);
      return res.data;
    };

    try {
      let payload: any;
      try {
        payload = await executeSearch();
      } catch (firstErr: any) {
        const isTransientNetworkErr =
          !firstErr?.response &&
          (firstErr?.message === 'Network Error' ||
            firstErr?.code === 'ERR_NETWORK' ||
            firstErr?.code === 'ECONNABORTED');
        if (!isTransientNetworkErr) {
          throw firstErr;
        }
        // Tự thử lại 1 lần trên socket mới (tránh lỗi đứt keep-alive trên iOS NSURLSession)
        await new Promise((resolve) => setTimeout(resolve, 350));
        payload = await executeSearch();
      }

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
      console.warn('[tripService] searchTrips API call failed:', err?.message || err);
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
   * Đặt chỗ trên chuyến (Passenger) — Gọi trực tiếp BookingEngine (Sprint 4: POST /api/v1/bookings)
   * Tự động chạy Dynamic Re-optimization (Held-Karp 3 Pha) + 100% AUTO_ACCEPT
   */
  async bookTrip(params: CreateBookingParams): Promise<BookingResponse> {
    const payload = {
      tripId: params.tripId,
      seats: params.passengerCount,
      passengerCount: params.passengerCount,
      pickup: {
        lat: params.pickupLat,
        lng: params.pickupLng,
        address: params.pickupAddress,
      },
      dropoff: {
        lat: params.dropoffLat,
        lng: params.dropoffLng,
        address: params.dropoffAddress,
      },
      pickupAddress: params.pickupAddress,
      pickupLat: params.pickupLat,
      pickupLng: params.pickupLng,
      dropoffAddress: params.dropoffAddress,
      dropoffLat: params.dropoffLat,
      dropoffLng: params.dropoffLng,
    };
    const res = await api.post<any>('/v1/bookings', payload);
    return res.data?.data ?? res.data;
  },

  /**
   * Lấy danh sách đặt chỗ của hành khách từ PostgreSQL
   */
  async getMyBookings(): Promise<any[]> {
    const res = await api.get<any>('/bookings/me');
    const data = res.data?.data ?? res.data;
    return Array.isArray(data) ? data : [];
  },

  /**
   * Huỷ đặt chỗ của hành khách + Dynamic Cancellation Re-optimization (Sprint 4: POST /api/v1/bookings/:id/cancel)
   */
  async cancelBooking(
    bookingId: number,
    cancellationReason?: string,
    bankInfo?: {
      bankName?: string;
      bankAccount?: string;
      accountHolder?: string;
      bankBin?: string;
    },
  ): Promise<any> {
    const res = await api.post<any>(`/v1/bookings/${bookingId}/cancel`, {
      cancellationReason: cancellationReason || 'Hành khách chủ động huỷ đặt chỗ',
      bankName: bankInfo?.bankName,
      bankAccount: bankInfo?.bankAccount,
      accountHolder: bankInfo?.accountHolder,
      bankBin: bankInfo?.bankBin,
    });
    return res.data?.data ?? res.data;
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
  targetArrivalTime?: string; // HH:mm or ISO
  earliestDeparture?: string; // HH:mm
  latestDeparture?: string; // HH:mm
  maxPrice?: number;
  doorToDoorOnly?: boolean;
  luggagePolicy?: LuggagePolicyType;
  passengerId?: number;
  page?: number;
  limit?: number;
}

export interface EnRouteMeetingPoint {
  name: string;
  address: string;
  lat: number;
  lng: number;
  type: 'GAS_STATION' | 'REST_STOP' | 'ROUTE_PROJECTION';
  walkDistanceMeters: number;
}

export interface TripSearchItem {
  tripId: number;
  targetArrivalTime?: string; // ISO string representing T_0
  finalDestinationAddress?: string;
  departureTime?: string;     // ISO string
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
    walkDistanceMeters?: number;
    meetingPoint?: EnRouteMeetingPoint;
  };
  dropoff: {
    address: string;
    lat: number;
    lng: number;
    eta: string; // ISO
    mode: 'DOOR_TO_DOOR' | 'EN_ROUTE';
    walkDistanceMeters?: number;
    meetingPoint?: EnRouteMeetingPoint;
  };
  inVehicleMin: number;
  pricePerSeat: number;
  totalPrice: number;
  matchScore: number;
  badges: TripBadge[];
  acceptanceMode: 'AUTO_ACCEPT';
  etaQuality: 'ESTIMATED' | 'COMMITTED';
  luggagePolicy?: LuggagePolicyType;
  driverNote?: string | null;
  images?: string[];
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


