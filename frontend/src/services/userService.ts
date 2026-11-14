import { api } from './api';
import { Platform } from 'react-native';

export interface UserProfileResponse {
  id: number;
  fullname: string;
  dateOfBirth?: string | null;
  gender?: string | null;
  avatarUrl?: string | null;
  createdAt: string;
  account: {
    id: number;
    phone: string;
    email: string;
    role: string;
    status: string;
    lastLoginAt?: string | null;
    createdAt: string;
    isEmailVerified: boolean;
    isPhoneVerified: boolean;
  };
  driver?: {
    id: number;
    acceptanceStrategy?: string;
    statistics?: any;
    operatingRoutes?: any;
    vehicles?: Array<{
      id: number;
      licensePlate: string;
      model: string;
      seatCapacity: number;
    }>;
    totalTrips: number;
  } | null;
}

export interface UpdateProfileDto {
  fullname?: string;
  phone?: string;
  email?: string;
  dateOfBirth?: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER';
  avatarUrl?: string;
}

export interface UpdateProfileResponse {
  message: string;
  emailChangePending: boolean;
  user: any;
}

export interface ChangePasswordDto {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface DeleteAccountDto {
  password: string;
}

export const userService = {
  /**
   * UC 2.4.7: Lấy thông tin hồ sơ cá nhân
   */
  async getProfile(): Promise<UserProfileResponse> {
    const response = await api.get<any>('/users/me');
    return response.data?.data ?? response.data;
  },

  /**
   * UC 2.4.8: Cập nhật thông tin hồ sơ cá nhân
   */
  async updateProfile(data: UpdateProfileDto): Promise<UpdateProfileResponse> {
    const response = await api.patch<any>('/users/me', data);
    return response.data?.data ?? response.data;
  },

  /**
   * UC 2.4.8: Tải ảnh đại diện lên Cloudinary (Tối đa 5MB)
   */
  async uploadAvatar(imageUri: string): Promise<{ message: string; avatarUrl: string }> {
    const formData = new FormData();
    const filename = imageUri.split('/').pop() || 'avatar.jpg';
    const match = /\.(\w+)$/.exec(filename);
    const ext = match ? match[1].toLowerCase() : 'jpeg';
    const mimeType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

    formData.append('file', {
      uri: Platform.OS === 'ios' ? imageUri.replace('file://', '') : imageUri,
      name: filename,
      type: mimeType,
    } as any);

    const response = await api.post<any>(
      '/users/me/avatar',
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      },
    );
    return response.data?.data ?? response.data;
  },

  /**
   * UC 2.4.8 (Luồng A1): Xác thực mã OTP đổi email mới
   */
  async verifyChangeEmailOtp(newEmail: string, code: string): Promise<{ message: string; email: string }> {
    const response = await api.post<any>(
      '/users/me/verify-email',
      { newEmail, code },
    );
    return response.data?.data ?? response.data;
  },

  /**
   * UC 2.4.6: Đổi mật khẩu
   */
  async changePassword(data: ChangePasswordDto): Promise<{ message: string }> {
    const response = await api.post<any>('/users/me/change-password', data);
    return response.data?.data ?? response.data;
  },

  /**
   * Xoá tài khoản người dùng (yêu cầu mật khẩu)
   */
  async deleteAccount(data: DeleteAccountDto): Promise<{ message: string }> {
    const response = await api.delete<any>('/users/me', { data });
    return response.data?.data ?? response.data;
  },
};
