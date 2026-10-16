/**
 * SmartRide — Driver Service & TanStack Query Hooks
 *
 * Giao tiếp API thực tế với Backend NestJS:
 * - Hồ sơ tài xế: GET /drivers/me
 * - Số dư ví: GET /drivers/wallet
 * - Lịch sử giao dịch: GET /drivers/wallet/transactions
 * - Nạp tiền vào ví: POST /drivers/wallet/topup (Dev-only)
 * - Thống kê doanh thu: GET /drivers/statistics
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import Toast from 'react-native-toast-message';

export interface DriverProfileResponse {
  id: number;
  userId: number;
  acceptanceStrategy: 'AUTO_ACCEPT' | 'DRIVER_APPROVAL';
  user: {
    fullname: string;
    avatarUrl: string | null;
    gender: string | null;
    dateOfBirth: string | null;
    account: {
      phone: string;
      email: string;
      status: string;
    };
  };
  statistics: {
    totalTrips: number;
    totalEarnings: number;
    totalPassengers: number;
    totalDistanceKm: number;
    totalReviews: number;
    completionRate: number;
    cancellationCount: number;
  } | null;
  wallet: {
    id: number;
    balance: number;
    minimumBalance: number;
  } | null;
  vehicles: Array<{
    id: number;
    brand: string;
    model: string;
    licensePlate: string;
    color: string;
    seatCapacity: number;
    manufactureYear: number;
    photoFrontUrl?: string | null;
    photoBackUrl?: string | null;
    registrationPaperUrl?: string | null;
    insurancePaperUrl?: string | null;
    isActive: boolean;
  }>;
  documents: Array<{
    id: number;
    documentType: string;
    documentNumber: string;
    imageFrontUrl?: string | null;
    imageBackUrl?: string | null;
    expiryDate: string | null;
    verification?: {
      status: 'PENDING' | 'APPROVED' | 'REJECTED';
      rejectionReason?: string;
    };
  }>;
}

export interface DriverWalletResponse {
  walletId: number;
  balance: number | string;
  minimumBalance: number | string;
  pendingBalance: number | string;
  updatedAt: string;
}

export interface WalletTransactionItem {
  id: number;
  type: 'TOP_UP' | 'PLATFORM_FEE';
  amount: number | string;
  balanceAfter: number | string;
  description: string;
  transactionRef: string;
  createdAt: string;
}

export interface DriverStatsResponse {
  overall: {
    totalTrips: number;
    totalEarnings: number;
    totalPassengers: number;
    totalDistanceKm: number;
    completionRate: number;
    cancellationCount: number;
  };
  weeklyEarnings: Array<{
    day: string;
    date: string;
    amount: number;
  }>;
}

export interface MonthlyStatsDayItem {
  day: number;
  date: string;
  amount: number;
}

export interface MonthlyStatsResponse {
  year: number;
  month: number;
  totalMonth: number;
  dailyData: MonthlyStatsDayItem[];
}

// ─── API Methods ───

export async function fetchDriverProfile(): Promise<DriverProfileResponse> {
  const response = await api.get<DriverProfileResponse>('/drivers/me');
  return response.data;
}

export async function fetchDriverWallet(): Promise<DriverWalletResponse> {
  const response = await api.get<DriverWalletResponse>('/drivers/wallet');
  return response.data;
}

export async function fetchWalletTransactions(
  page = 1,
  limit = 10,
): Promise<{ data: WalletTransactionItem[]; meta: any }> {
  const response = await api.get('/drivers/wallet/transactions', {
    params: { page, limit },
  });
  return response.data;
}

export async function topUpWalletApi(params: {
  amount: number;
  idempotencyKey?: string;
}): Promise<{ message: string; transaction: any }> {
  const headers = params.idempotencyKey
    ? { 'X-Idempotency-Key': params.idempotencyKey }
    : {};
  const response = await api.post(
    '/drivers/wallet/topup',
    { amount: params.amount },
    { headers },
  );
  return response.data;
}

export async function fetchDriverStatistics(): Promise<DriverStatsResponse> {
  const response = await api.get<DriverStatsResponse>('/drivers/statistics');
  return response.data;
}

export async function fetchMonthlyStatistics(year: number, month: number): Promise<MonthlyStatsResponse> {
  const response = await api.get<MonthlyStatsResponse>('/drivers/statistics/monthly', {
    params: { year, month },
  });
  return response.data;
}

// ─── TanStack Query Hooks ───

export function useDriverProfileQuery() {
  return useQuery({
    queryKey: ['driver', 'profile'],
    queryFn: fetchDriverProfile,
    staleTime: 1000 * 60 * 5,
  });
}

export function useDriverWalletQuery() {
  return useQuery({
    queryKey: ['driver', 'wallet'],
    queryFn: fetchDriverWallet,
    staleTime: 1000 * 30, // 30s
  });
}

export function useDriverTransactionsQuery(page = 1, limit = 10) {
  return useQuery({
    queryKey: ['driver', 'transactions', page, limit],
    queryFn: () => fetchWalletTransactions(page, limit),
  });
}

export function useDriverStatsQuery() {
  return useQuery({
    queryKey: ['driver', 'statistics'],
    queryFn: fetchDriverStatistics,
    staleTime: 1000 * 60 * 5,
  });
}

export function useDriverMonthlyStatsQuery(year: number, month: number) {
  return useQuery({
    queryKey: ['driver', 'statistics', 'monthly', year, month],
    queryFn: () => fetchMonthlyStatistics(year, month),
    staleTime: 1000 * 60 * 10,
  });
}

export function useTopUpWalletMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: topUpWalletApi,
    onSuccess: (data) => {
      Toast.show({
        type: 'success',
        text1: 'Nạp tiền thành công',
        text2: data.message,
      });
      queryClient.invalidateQueries({ queryKey: ['driver', 'wallet'] });
      queryClient.invalidateQueries({ queryKey: ['driver', 'transactions'] });
    },
    onError: (error: any) => {
      const msg = error.response?.data?.message || 'Nạp tiền thất bại';
      Toast.show({
        type: 'error',
        text1: 'Lỗi nạp tiền',
        text2: Array.isArray(msg) ? msg[0] : msg,
      });
    },
  });
}

export interface UpdateVehicleParams {
  vehicleId: number;
  brand?: string;
  model?: string;
  licensePlate?: string;
  color?: string;
  seatCapacity?: number;
  manufactureYear?: number;
  photoFrontUrl?: string;
  photoBackUrl?: string;
  registrationPaperUrl?: string;
  insurancePaperUrl?: string;
  insuranceExpiryDate?: string;
}

export interface UpdateDocumentParams {
  documentType: 'DRIVER_LICENSE' | 'ID_CARD' | 'VEHICLE_REGISTRATION';
  documentNumber?: string;
  imageFrontUrl?: string;
  imageBackUrl?: string;
  expiryDate?: string;
}

export async function updateDriverVehicleApi(params: UpdateVehicleParams): Promise<any> {
  const { vehicleId, ...body } = params;
  const response = await api.patch(`/drivers/vehicle/${vehicleId}`, body);
  return response.data;
}

export async function updateDriverDocumentApi(params: UpdateDocumentParams): Promise<any> {
  const response = await api.put('/drivers/documents', params);
  return response.data;
}

export function useUpdateDriverVehicleMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateDriverVehicleApi,
    onSuccess: () => {
      Toast.show({
        type: 'success',
        text1: 'Cập nhật thành công',
        text2: 'Thông tin phương tiện đã được lưu!',
      });
      queryClient.invalidateQueries({ queryKey: ['driver', 'profile'] });
    },
    onError: (error: any) => {
      const msg = error.response?.data?.message || 'Cập nhật phương tiện thất bại';
      Toast.show({
        type: 'error',
        text1: 'Lỗi cập nhật xe',
        text2: Array.isArray(msg) ? msg[0] : msg,
      });
    },
  });
}

export function useUpdateDriverDocumentMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateDriverDocumentApi,
    onSuccess: () => {
      Toast.show({
        type: 'success',
        text1: 'Gửi giấy tờ thành công',
        text2: 'Hồ sơ đã cập nhật và đang chờ Admin duyệt!',
      });
      queryClient.invalidateQueries({ queryKey: ['driver', 'profile'] });
    },
    onError: (error: any) => {
      const msg = error.response?.data?.message || 'Cập nhật giấy tờ thất bại';
      Toast.show({
        type: 'error',
        text1: 'Lỗi cập nhật giấy tờ',
        text2: Array.isArray(msg) ? msg[0] : msg,
      });
    },
  });
}
