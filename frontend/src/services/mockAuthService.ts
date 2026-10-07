/**
 * SmartRide — Mock Auth Service
 *
 * Giả lập API auth với delay để test UI/UX
 * Khi backend sẵn sàng → thay bằng real API calls
 */

import type { AuthUser, AuthTokens, LoginResponse } from '@/types/user.types';

// ─── Mock delay helper ───
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ─── Mock user data ───
const MOCK_USER: AuthUser = {
  id: 1,
  fullname: 'Nguyễn Văn A',
  dateOfBirth: '1998-05-15',
  gender: 'MALE',
  avatarUrl: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  account: {
    id: 1,
    userId: 1,
    phone: '0912345678',
    email: 'nguyenvana@gmail.com',
    role: 'PASSENGER',
    status: 'ACTIVE',
    lastLoginAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  },
};

const MOCK_DRIVER_USER: AuthUser = {
  id: 2,
  fullname: 'Trần Văn Tài Xế',
  dateOfBirth: '1992-08-20',
  gender: 'MALE',
  avatarUrl: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  account: {
    id: 2,
    userId: 2,
    phone: '0987654321',
    email: 'driver@smartride.vn',
    role: 'DRIVER',
    status: 'ACTIVE',
    lastLoginAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  },
};

const MOCK_TOKENS: AuthTokens = {
  accessToken: 'mock_access_token_' + Date.now(),
  refreshToken: 'mock_refresh_token_' + Date.now(),
};

// ─── Mock OTP (luôn là 123456 trong dev) ───
const MOCK_OTP = '123456';

// ─── Lưu tạm phone khi register ───
let pendingVerifyPhone: string | null = null;

// ═══════════════════════════════════════════
// MOCK API FUNCTIONS
// ═══════════════════════════════════════════

/**
 * Đăng nhập
 * - Mọi email/phone + password đều thành công
 * - Hỗ trợ phân quyền PASSENGER hoặc DRIVER
 * - Delay 1.2s giả lập network
 */
export async function mockLogin(
  phoneOrEmail: string,
  password: string,
  role: 'PASSENGER' | 'DRIVER' = 'PASSENGER'
): Promise<LoginResponse> {
  await delay(1200);

  // Giả lập lỗi nếu password là "error"
  if (password === 'error') {
    throw new Error('Sai mật khẩu. Vui lòng thử lại.');
  }

  const baseUser = role === 'DRIVER' ? MOCK_DRIVER_USER : MOCK_USER;

  return {
    user: {
      ...baseUser,
      account: {
        ...baseUser.account,
        phone: phoneOrEmail.includes('@') ? baseUser.account.phone : (phoneOrEmail || baseUser.account.phone),
        email: phoneOrEmail.includes('@') ? phoneOrEmail : baseUser.account.email,
        role,
      },
    },
    tokens: {
      accessToken: 'mock_access_token_' + Date.now(),
      refreshToken: 'mock_refresh_token_' + Date.now(),
    },
  };
}

/**
 * Đăng ký
 * - Tạo user mới → chuyển sang OTP verify
 * - Delay 1.5s giả lập network
 */
export async function mockRegister(data: {
  fullname: string;
  phone: string;
  email: string;
  password: string;
}): Promise<{ message: string; phone: string }> {
  await delay(1500);

  // Giả lập lỗi trùng SĐT
  if (data.phone === '0999999999') {
    throw new Error('Số điện thoại đã được đăng ký.');
  }

  // Giả lập lỗi trùng email
  if (data.email === 'test@test.com') {
    throw new Error('Email đã được đăng ký.');
  }

  pendingVerifyPhone = data.phone;

  return {
    message: `Mã OTP đã gửi đến ${data.phone}`,
    phone: data.phone,
  };
}

/**
 * Xác thực OTP
 * - OTP đúng: 123456
 * - Delay 1s giả lập
 */
export async function mockVerifyOtp(
  phone: string,
  code: string
): Promise<LoginResponse> {
  await delay(1000);

  if (code !== MOCK_OTP) {
    throw new Error('Mã OTP không đúng. Vui lòng thử lại.');
  }

  pendingVerifyPhone = null;

  return {
    user: {
      ...MOCK_USER,
      account: {
        ...MOCK_USER.account,
        phone,
      },
    },
    tokens: {
      accessToken: 'mock_access_token_' + Date.now(),
      refreshToken: 'mock_refresh_token_' + Date.now(),
    },
  };
}

/**
 * Gửi lại OTP
 */
export async function mockResendOtp(phone: string): Promise<{ message: string }> {
  await delay(800);
  return { message: `Đã gửi lại mã OTP đến ${phone}` };
}

/**
 * Quên mật khẩu
 */
export async function mockForgotPassword(
  phoneOrEmail: string
): Promise<{ message: string }> {
  await delay(1200);
  return {
    message: `Link đặt lại mật khẩu đã gửi đến ${phoneOrEmail}`,
  };
}

/**
 * Refresh Token
 */
export async function mockRefreshToken(
  refreshToken: string
): Promise<AuthTokens> {
  await delay(500);

  if (!refreshToken) {
    throw new Error('Refresh token không hợp lệ');
  }

  return {
    accessToken: 'mock_access_token_' + Date.now(),
    refreshToken: 'mock_refresh_token_' + Date.now(),
  };
}

/**
 * Lấy profile user hiện tại
 */
export async function mockGetProfile(): Promise<AuthUser> {
  await delay(600);
  return MOCK_USER;
}
