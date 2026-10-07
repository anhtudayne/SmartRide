/**
 * SmartRide — API Response Types
 *
 * Wrapper types cho API responses: pagination, error handling
 */

// ─── Generic API Response ───
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

// ─── Paginated Response ───
export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  meta: {
    total: number;
    page: number;
    perPage: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

// ─── API Error ───
export interface ApiError {
  success: false;
  message: string;
  statusCode: number;
  errors?: Record<string, string[]>;
}

// ─── LatLng ───
export interface LatLng {
  latitude: number;
  longitude: number;
}

// ─── Location with Address ───
export interface LocationWithAddress extends LatLng {
  address: string;
}
