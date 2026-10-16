import axios from 'axios';

export const API_BASE_URL = 'http://localhost:3000/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('smartride_admin_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (
      response.data &&
      typeof response.data === 'object' &&
      'data' in response.data &&
      (response.data as any).success === true
    ) {
      return {
        ...response,
        data: (response.data as any).data,
      };
    }
    return response;
  },
  (error) => Promise.reject(error),
);

/**
 * Tải ảnh giấy tờ bảo mật bằng Bearer token và chuyển thành Blob URL để hiển thị trong <img>
 */
export async function fetchSecureImageBlob(securePath: string): Promise<string> {
  if (!securePath) return '';
  
  // Nếu là URL trực tiếp (Cloudinary CDN, HTTP/HTTPS)
  if (securePath.startsWith('http://') || securePath.startsWith('https://')) {
    return securePath;
  }

  try {
    const token = localStorage.getItem('smartride_admin_token');
    const fullUrl = securePath.startsWith('/') ? `http://localhost:3000${securePath}` : `http://localhost:3000/${securePath}`;
    const response = await fetch(fullUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error('Không thể tải ảnh tài liệu');
    }

    const blob = await response.blob();
    return URL.createObjectURL(blob);
  } catch (error) {
    console.error('Lỗi tải ảnh bảo mật:', error);
    return '';
  }
}
