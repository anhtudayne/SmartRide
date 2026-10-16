/**
 * SmartRide — User & Passenger Profile Service
 *
 * Giao tiếp API thực tế với Backend NestJS:
 * - Lấy profile cá nhân: GET /users/me
 * - Cập nhật profile cá nhân: PATCH /users/me
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/useAuthStore';
import Toast from 'react-native-toast-message';

export interface UserProfileResponse {
  id: number;
  fullname: string;
  avatarUrl: string | null;
  gender: 'MALE' | 'FEMALE' | 'OTHER' | null;
  dateOfBirth: string | null;
  createdAt: string;
  updatedAt: string;
  account: {
    id: number;
    phone: string;
    email: string;
    role: 'PASSENGER' | 'DRIVER' | 'ADMIN';
    status: 'ACTIVE' | 'INACTIVE' | 'BANNED';
    lastLoginAt: string | null;
  };
  driver?: {
    id: number;
    wallet?: { balance: number };
  } | null;
}

export interface UpdateProfileParams {
  fullname?: string;
  avatarUrl?: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER';
  dateOfBirth?: string;
}

// ─── API Methods ───

export async function fetchUserProfile(): Promise<UserProfileResponse> {
  const response = await api.get<UserProfileResponse>('/users/me');
  return response.data;
}

export async function updateUserProfile(
  data: UpdateProfileParams,
): Promise<UserProfileResponse> {
  const response = await api.patch<UserProfileResponse>('/users/me', data);
  return response.data;
}

// ─── TanStack Query Hooks ───

export function useUserProfileQuery() {
  return useQuery({
    queryKey: ['user', 'profile'],
    queryFn: fetchUserProfile,
    staleTime: 1000 * 60 * 5,
  });
}

export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();
  const { updateUser } = useAuthStore();

  return useMutation({
    mutationFn: (data: UpdateProfileParams) => updateUserProfile(data),
    onSuccess: (updatedData) => {
      updateUser({
        fullname: updatedData.fullname,
        avatarUrl: updatedData.avatarUrl,
        gender: updatedData.gender,
        dateOfBirth: updatedData.dateOfBirth,
      });
      queryClient.invalidateQueries({ queryKey: ['user', 'profile'] });
      Toast.show({
        type: 'success',
        text1: 'Thành công',
        text2: 'Thông tin hồ sơ đã được cập nhật',
      });
    },
    onError: (error: any) => {
      const msg = error.response?.data?.message || 'Cập nhật hồ sơ thất bại';
      Toast.show({
        type: 'error',
        text1: 'Lỗi cập nhật',
        text2: Array.isArray(msg) ? msg[0] : msg,
      });
    },
  });
}
