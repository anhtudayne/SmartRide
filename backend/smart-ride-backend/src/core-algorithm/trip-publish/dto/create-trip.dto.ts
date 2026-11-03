/**
 * DTO — Create Trip (Đăng chuyến)
 *
 * Contract theo Mục 7.2 thiết kế:
 * - Toạ độ + địa chỉ điểm đi/đến
 * - Polyline tuyến đã chọn (encoded)
 * - Thời gian khởi hành
 * - Tham số thuật toán: T_A, T_B, Q, optimizationMode, cutoff, luggage
 * - Xe, giá, ghi chú
 */

import {
  IsString,
  IsNumber,
  IsOptional,
  IsDateString,
  IsEnum,
  IsInt,
  Min,
  Max,
  MinLength,
} from 'class-validator';

export enum OptimizationModeDto {
  FAST = 'FAST',
  BALANCED = 'BALANCED',
  PASSENGER_FIRST = 'PASSENGER_FIRST',
}

export enum LuggagePolicyDto {
  NONE = 'NONE',
  SMALL_ONLY = 'SMALL_ONLY',
  ANY = 'ANY',
}

export enum AcceptanceStrategyDto {
  AUTO_ACCEPT = 'AUTO_ACCEPT',
}

export class CreateTripDto {
  // ── Điểm đi ──
  @IsString()
  @MinLength(1)
  originAddress: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  originLat: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  originLng: number;

  // ── Điểm đến ──
  @IsString()
  @MinLength(1)
  destinationAddress: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  destinationLat: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  destinationLng: number;

  // ── Tuyến đường ──
  @IsString()
  @MinLength(10)
  encodedPolyline: string;

  @IsNumber()
  @Min(0)
  routeDistanceM: number;

  @IsNumber()
  @Min(0)
  routeDurationSec: number;

  // ── Thời gian khởi hành ──
  @IsDateString()
  departureTime: string;

  // ── Xe ──
  @IsInt()
  @Min(1)
  vehicleId: number;

  // ── Thuật toán parameters ──
  @IsInt()
  @Min(5)
  @Max(60)
  pickupTimeLimitMin: number; // T_A (phút lái tới vùng đón)

  @IsInt()
  @Min(5)
  @Max(60)
  dropoffTimeLimitMin: number; // T_B (phút lái vùng trả)

  @IsInt()
  @Min(1)
  @Max(8)
  seatsOffered: number; // Q — số ghế mở bán

  @IsNumber()
  @Min(10000)
  pricePerSeat: number;

  @IsEnum(OptimizationModeDto)
  optimizationMode: OptimizationModeDto;

  @IsOptional()
  @IsEnum(AcceptanceStrategyDto)
  acceptanceStrategy?: AcceptanceStrategyDto;

  @IsOptional()
  @IsInt()
  @Min(120)
  @Max(120)
  bookingCutoffMin?: number; // Cố định 120 phút (T-2h) theo quyết định nghiệp vụ GĐ1

  @IsOptional()
  @IsInt()
  @Min(120)
  @Max(120)
  freezeBeforeMin?: number; // Cố định 120 phút (T-2h) đồng bộ với Cutoff

  @IsOptional()
  @IsEnum(LuggagePolicyDto)
  luggagePolicy?: LuggagePolicyDto;

  @IsOptional()
  @IsString()
  driverNote?: string;
}

// ── Response ──
export class CreateTripResponseDto {
  tripId: number;
  status: string;
  originAddress: string;
  destinationAddress: string;
  departureTime: string;
  seatsOffered: number;
  pricePerSeat: number;
  pickupTimeLimitMin: number;
  dropoffTimeLimitMin: number;
  exitPoint?: { lat: number; lng: number };
  entryPoint?: { lat: number; lng: number };
  highwaySegmentPolyline?: string;
  message: string;
}
