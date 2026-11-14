/**
 * SmartRide — Trip Publishing Hooks (TanStack Query)
 *
 * Hooks cho tài xế đăng chuyến:
 * - useRouteOptions: lấy tuyến thay thế
 * - useZonePreview: xem trước polygon isochrone
 * - useCreateTrip: mutation tạo chuyến
 */

import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import {
  tripService,
  RouteOption,
  RouteOptionsRequest,
  IsochronePolygon,
  CreateTripRequest,
  CreateTripResponse,
} from '@/services/tripService';
import type { DriverVehicleSummary } from '@/types/user.types';

// ─── Query Keys ───
export const tripKeys = {
  all: ['trips'] as const,
  myVehicles: ['vehicles', 'my'] as const,
  routeOptions: (origin: { lat: number; lng: number }, dest: { lat: number; lng: number }) =>
    ['trips', 'routeOptions', origin.lat, origin.lng, dest.lat, dest.lng] as const,
  zonePreview: (lat: number, lng: number, minutes: number) =>
    ['trips', 'zonePreview', lat, lng, minutes] as const,
};

// ─── 0. Hook lấy danh sách xe thật của tài xế từ DB ───
export function useMyVehicles(options?: { enabled?: boolean }) {
  return useQuery<DriverVehicleSummary[], Error>({
    queryKey: tripKeys.myVehicles,
    queryFn: () => tripService.getMyVehicles(),
    enabled: options?.enabled ?? true,
    staleTime: 1000 * 60 * 5,
  });
}

// ─── 1. Hook lấy tuyến thay thế ───
export function useRouteOptions(
  params: RouteOptionsRequest | null,
  options?: { enabled?: boolean },
) {
  return useQuery<RouteOption[], Error>({
    queryKey: params
      ? tripKeys.routeOptions(
          { lat: params.originLat, lng: params.originLng },
          { lat: params.destinationLat, lng: params.destinationLng },
        )
      : ['trips', 'routeOptions', 'disabled'],
    queryFn: () => tripService.getRouteOptions(params!),
    enabled: Boolean(params) && (options?.enabled ?? true),
    staleTime: 1000 * 60 * 5, // Cache 5 phút
  });
}

// ─── 2. Hook xem trước vùng đón/trả ───
export function useZonePreview(
  lat: number | null,
  lng: number | null,
  minutes: number,
  options?: { enabled?: boolean },
) {
  return useQuery<IsochronePolygon, Error>({
    queryKey: lat && lng ? tripKeys.zonePreview(lat, lng, minutes) : ['trips', 'zonePreview', 'disabled'],
    queryFn: () => tripService.getZonePreview(lat!, lng!, minutes, 'car'),
    enabled: lat != null && lng != null && minutes > 0 && (options?.enabled ?? true),
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 10,
    retry: 2,
  });
}

// ─── 3. Mutation tạo chuyến ───
export function useCreateTrip() {
  const queryClient = useQueryClient();

  return useMutation<CreateTripResponse, Error, CreateTripRequest>({
    mutationFn: (params) => tripService.createTrip(params),
    onSuccess: () => {
      // Invalidate trips list cache khi tạo thành công
      queryClient.invalidateQueries({ queryKey: tripKeys.all });
    },
  });
}
