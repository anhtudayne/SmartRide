/**
 * SmartRide — Upload Service & TanStack Query Hooks
 *
 * Hỗ trợ upload:
 * 1. Ảnh công khai (Avatar, ảnh xe) -> POST /upload/public
 * 2. Tài liệu nhạy cảm PII (CCCD, GPLX, Cavet) -> POST /upload/secure (bảo vệ quyền truy cập)
 */

import { useMutation } from '@tanstack/react-query';
import { api } from '@/services/api';
import Toast from 'react-native-toast-message';

export interface UploadResponse {
  /** Cloudinary CDN URL */
  url: string;
  /** Cloudinary public_id — dùng để xoá hoặc transform ảnh */
  publicId: string;
  originalName: string;
  size: number;
  mimeType: string;
}

export interface UploadImageParams {
  uri: string;
  name?: string;
  type?: string;
}

/**
 * Đóng gói file thành FormData tương thích chuẩn React Native
 */
function createFormData(params: UploadImageParams): FormData {
  const formData = new FormData();
  const filename = params.name || params.uri.split('/').pop() || 'photo.jpg';
  const match = /\.(\w+)$/.exec(filename);
  const type = params.type || (match ? `image/${match[1]}` : 'image/jpeg');

  formData.append('file', {
    uri: params.uri,
    name: filename,
    type,
  } as unknown as Blob);

  return formData;
}

// ─── API Methods ───

/**
 * Upload ảnh công khai (Avatar, ảnh ngoại quan xe)
 */
export async function uploadPublicImage(params: UploadImageParams): Promise<UploadResponse> {
  const formData = createFormData(params);

  const response = await api.post<UploadResponse>('/upload/public', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });

  return response.data;
}

/**
 * Upload tài liệu nhạy cảm PII (GPLX, CCCD, cavet)
 */
export async function uploadSecureDocument(params: UploadImageParams): Promise<UploadResponse> {
  const formData = createFormData(params);

  const response = await api.post<UploadResponse>('/upload/secure', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });

  return response.data;
}

// ─── TanStack Query Hooks ───

/**
 * Hook Mutation upload ảnh công khai (dùng cho Avatar, ảnh xe)
 */
export function useUploadPublicImage() {
  return useMutation({
    mutationFn: (params: UploadImageParams) => uploadPublicImage(params),
    onError: (error: any) => {
      const message = error.response?.data?.message || 'Tải ảnh lên thất bại';
      Toast.show({
        type: 'error',
        text1: 'Lỗi tải ảnh',
        text2: Array.isArray(message) ? message[0] : message,
      });
    },
  });
}

/**
 * Hook Mutation upload giấy tờ bảo mật (dùng cho CCCD, bằng lái)
 */
export function useUploadSecureDocument() {
  return useMutation({
    mutationFn: (params: UploadImageParams) => uploadSecureDocument(params),
    onError: (error: any) => {
      const message = error.response?.data?.message || 'Tải giấy tờ lên thất bại';
      Toast.show({
        type: 'error',
        text1: 'Lỗi tải giấy tờ',
        text2: Array.isArray(message) ? message[0] : message,
      });
    },
  });
}
