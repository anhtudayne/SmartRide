import axios from 'axios';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api'
).replace(/\/+$/, '');
export const API_ORIGIN = API_BASE_URL.replace(/\/api$/, '');
export const ADMIN_TOKEN_STORAGE_KEY = 'smartride_admin_token';
export const ADMIN_UNAUTHORIZED_EVENT = 'smartride:admin-unauthorized';

/**
 * Đọc thời điểm hết hạn (ms) từ JWT access token; trả về null nếu không parse được.
 */
export function getTokenExpiryMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded));
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string): boolean {
  const expiryMs = getTokenExpiryMs(token);
  return expiryMs !== null && expiryMs <= Date.now();
}

export function notifyUnauthorized() {
  if (localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)) {
    localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  }
  window.dispatchEvent(new CustomEvent(ADMIN_UNAUTHORIZED_EVENT));
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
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
  (error) => {
    const status = error?.response?.status;
    const requestUrl = String(error?.config?.url || '');
    if (status === 401 && !requestUrl.includes('/auth/login')) {
      notifyUnauthorized();
    }
    return Promise.reject(error);
  },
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
    const token = localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
    const fullUrl = securePath.startsWith('/')
      ? `${API_ORIGIN}${securePath}`
      : `${API_ORIGIN}/${securePath}`;
    const response = await fetch(fullUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (response.status === 401) {
      notifyUnauthorized();
      return '';
    }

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
