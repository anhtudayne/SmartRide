/**
 * SmartRide — Geo Queries & Mutations (TanStack Query + Axios)
 *
 * Quản lý state server, caching, deduplication và refetch tự động
 * cho các tác vụ bản đồ: gợi ý địa chỉ, toạ độ chi tiết, reverse geocode.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  geoService,
  PlaceSuggestion,
  PlaceDetail,
  ReverseResult,
} from '@/services/geoService';

// ─── Query Keys Factory ───
export const geoKeys = {
  all: ['geo'] as const,
  autocomplete: (
    text: string,
    focusLat?: number,
    focusLng?: number,
    circleCenter?: string,
    circleRadius?: number,
  ) =>
    [
      'geo',
      'autocomplete',
      text.trim(),
      focusLat ?? null,
      focusLng ?? null,
      circleCenter ?? null,
      circleRadius ?? null,
    ] as const,
  place: (refid: string) => ['geo', 'place', refid] as const,
  reverse: (lat: number, lng: number) =>
    ['geo', 'reverse', Number(lat.toFixed(5)), Number(lng.toFixed(5))] as const,
  geocode: (address: string) => ['geo', 'geocode', address.trim()] as const,
};

// ─── 1. Hook Autocomplete v4 (Gợi ý địa chỉ có cache - tối đa 10 kết quả) ───
export function useAutocomplete(
  text: string,
  focusLat?: number,
  focusLng?: number,
  circleCenter?: string,
  circleRadius?: number,
  options?: { enabled?: boolean },
) {
  const trimmed = text.trim();
  const isEnabled = (options?.enabled ?? true) && (trimmed.length >= 2 || Boolean(circleCenter));

  return useQuery<PlaceSuggestion[], Error>({
    queryKey: geoKeys.autocomplete(trimmed, focusLat, focusLng, circleCenter, circleRadius),
    queryFn: () => geoService.autocomplete(trimmed, focusLat, focusLng, circleCenter, circleRadius),
    enabled: isEnabled,
    staleTime: 1000 * 60 * 5, // Cache 5 phút
    gcTime: 1000 * 60 * 30, // Lưu trong bộ nhớ 30 phút
    placeholderData: (previousData) => previousData,
  });
}

// ─── 2. Hook Chi tiết địa điểm theo refid ───
export function usePlaceDetail(
  refid: string,
  options?: { enabled?: boolean },
) {
  return useQuery<PlaceDetail, Error>({
    queryKey: geoKeys.place(refid),
    queryFn: () => geoService.placeDetail(refid),
    enabled: Boolean(refid) && (options?.enabled ?? true),
    staleTime: Infinity, // Toạ độ của refid không bao giờ đổi -> cache vĩnh viễn trong session
    gcTime: 1000 * 60 * 60, // 1 tiếng
  });
}

// ─── 3. Hook Reverse Geocode (Toạ độ -> Địa chỉ) ───
export function useReverseGeocode(
  lat?: number,
  lng?: number,
  options?: { enabled?: boolean },
) {
  const hasCoords = lat !== undefined && lng !== undefined;

  return useQuery<ReverseResult, Error>({
    queryKey: hasCoords ? geoKeys.reverse(lat!, lng!) : ['geo', 'reverse', null, null],
    queryFn: () => geoService.reverseGeocode(lat!, lng!),
    enabled: hasCoords && (options?.enabled ?? true),
    staleTime: 1000 * 60 * 10, // Cache 10 phút
  });
}

// ─── 4. Mutation lấy PlaceDetail theo sự kiện click ───
export function useFetchPlaceDetailMutation() {
  const queryClient = useQueryClient();

  return useMutation<PlaceDetail, Error, string>({
    mutationFn: (refid: string) => geoService.placeDetail(refid),
    onSuccess: (data, refid) => {
      // Tự động ghi vào query cache của usePlaceDetail
      queryClient.setQueryData(geoKeys.place(refid), data);
    },
  });
}

// ─── 5. Mutation ReverseGeocode theo sự kiện thả ghim ───
export function useReverseGeocodeMutation() {
  const queryClient = useQueryClient();

  return useMutation<ReverseResult, Error, { lat: number; lng: number }>({
    mutationFn: ({ lat, lng }) => geoService.reverseGeocode(lat, lng),
    onSuccess: (data, variables) => {
      queryClient.setQueryData(geoKeys.reverse(variables.lat, variables.lng), data);
    },
  });
}
