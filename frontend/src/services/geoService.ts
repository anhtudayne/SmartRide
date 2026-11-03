/**
 * SmartRide — Geo Service (Frontend)
 *
 * Gọi backend proxy:
 * - /api/v1/geo/autocomplete
 * - /api/v1/geo/place
 * - /api/v1/geo/reverse
 * - /api/v1/geo/geocode
 */

import { api } from './api';

export interface PlaceSuggestion {
  refid: string;
  name: string;
  address: string;
  display: string;
  distance?: number;
}

export interface PlaceDetail {
  refid: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  city?: string;
  district?: string;
  ward?: string;
  display?: string;
  hs_num?: string;
  street?: string;
}

export interface ReverseResult {
  address: string;
  lat: number;
  lng: number;
  name?: string;
  display?: string;
  ref_id?: string;
  city?: string;
  district?: string;
  ward?: string;
  data_old?: {
    address: string;
    lat: number;
    lng: number;
    name?: string;
    display?: string;
    ref_id?: string;
  } | null;
}

export const geoService = {
  /**
   * Gợi ý địa chỉ theo từ khoá (VietMap Autocomplete v4 - tối đa 10 kết quả)
   * Hỗ trợ focus toạ độ, hoặc chọn điểm trên bản đồ với circleCenter & circleRadius.
   */
  async autocomplete(
    text: string,
    focusLat?: number,
    focusLng?: number,
    circleCenter?: string,
    circleRadius?: number,
    displayType: number = 2,
  ): Promise<PlaceSuggestion[]> {
    const params: Record<string, any> = { displayType };
    if (text) {
      params.text = text.trim();
    }
    if (focusLat !== undefined && focusLng !== undefined) {
      params.focusLat = focusLat;
      params.focusLng = focusLng;
    }
    if (circleCenter) {
      params.circleCenter = circleCenter;
      params.circleRadius = circleRadius || 500;
    }

    if (!params.text && !params.circleCenter) {
      return [];
    }

    const res = await api.get<any>('/v1/geo/autocomplete', { params });
    const payload = res.data?.data ?? res.data;
    return Array.isArray(payload) ? payload : [];
  },

  /**
   * Lấy toạ độ chi tiết từ refid
   */
  async placeDetail(refid: string): Promise<PlaceDetail> {
    const res = await api.get<any>('/v1/geo/place', {
      params: { refid },
    });
    return res.data?.data ?? res.data;
  },

  /**
   * Giải mã toạ độ GPS thành địa chỉ đường (VietMap Reverse v4 theo chuẩn cũ 3 cấp)
   */
  async reverseGeocode(
    lat: number,
    lng: number,
    displayType: number = 2,
  ): Promise<ReverseResult> {
    const res = await api.get<any>('/v1/geo/reverse', {
      params: { lat, lng, displayType },
    });
    return res.data?.data ?? res.data;
  },

  /**
   * Tìm kiếm toạ độ từ địa chỉ chuỗi
   */
  async geocode(address: string): Promise<PlaceDetail[]> {
    const res = await api.get<any>('/v1/geo/geocode', {
      params: { address },
    });
    const payload = res.data?.data ?? res.data;
    return Array.isArray(payload) ? payload : [];
  },
};
