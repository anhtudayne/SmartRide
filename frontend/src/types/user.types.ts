/**
 * SmartRide — User & Authentication Types
 *
 * Khớp với Prisma schema: User, UserAccount, Driver, Admin
 */

// ─── Enums ───
export type Gender = 'MALE' | 'FEMALE' | 'OTHER';
export type Role = 'PASSENGER' | 'DRIVER' | 'ADMIN';
export type AccountStatus = 'ACTIVE' | 'INACTIVE' | 'BANNED';

// ─── User ───
export interface User {
  id: number;
  fullname: string;
  dateOfBirth: string | null;
  gender: Gender | null;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

// ─── UserAccount ───
export interface UserAccount {
  id: number;
  userId: number;
  phone: string;
  email: string;
  role: Role;
  status: AccountStatus;
  lastLoginAt: string | null;
  createdAt: string;
}

// ─── Auth Response (from login/register API) ───
export interface AuthUser extends User {
  account: UserAccount;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginResponse {
  user: AuthUser;
  tokens: AuthTokens;
}

export interface RegisterRequest {
  fullname: string;
  phone: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  phoneOrEmail: string;
  password: string;
}

export interface OtpVerifyRequest {
  phone: string;
  code: string;
}

// ─── Driver (extended user) ───
export type RequestAcceptanceStrategy = 'AUTO_ACCEPT' | 'DRIVER_APPROVAL';

export interface Driver {
  id: number;
  userId: number;
  acceptanceStrategy: RequestAcceptanceStrategy;
  user: User;
}

export interface DriverStatistics {
  id: number;
  driverId: number;
  totalTrips: number;
  totalEarnings: number;
  totalPassengers: number;
  totalDistanceKm: number;
  totalReviews: number;
  completionRate: number;
  cancellationCount: number;
  updatedAt: string;
}
