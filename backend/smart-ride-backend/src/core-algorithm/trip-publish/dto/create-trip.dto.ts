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
  IsArray,
  ArrayMaxSize,
  Min,
  Max,
  MinLength,
  MaxLength,
} from 'class-validator';

export enum OptimizationModeDto {
  FAST = 'FAST',
  BALANCED = 'BALANCED',
  PASSENGER_FIRST = 'PASSENGER_FIRST',
}

export enum LuggagePolicyDto {
  NONE = 'NONE',
  SMALL_ONLY = 'SMALL_ONLY',
  MEDIUM_SUITCASE = 'MEDIUM_SUITCASE',
  LARGE_LUGGAGE = 'LARGE_LUGGAGE',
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

  // ── R1: Thời gian đến đích mong muốn & Thời gian khởi hành ──
  @IsOptional()
  @IsDateString()
  targetArrivalTime?: string;

  @IsOptional()
  @IsDateString()
  departureTime?: string;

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
  @Min(10000, { message: 'Giá mỗi ghế tối thiểu 10.000đ' })
  @Max(2000000, { message: 'Giá mỗi ghế tối đa 2.000.000đ' })
  pricePerSeat: number;

  @IsEnum(OptimizationModeDto)
  optimizationMode: OptimizationModeDto;

  @IsOptional()
  @IsEnum(AcceptanceStrategyDto)
  acceptanceStrategy?: AcceptanceStrategyDto;

  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(1440)
  bookingCutoffMin?: number;

  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(1440)
  freezeBeforeMin?: number;

  @IsOptional()
  @IsEnum(LuggagePolicyDto)
  luggagePolicy?: LuggagePolicyDto;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Ghi chú chuyến đi tối đa 200 ký tự' })
  driverNote?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(6)
  images?: string[];
}

// ── Response ──
export class CreateTripResponseDto {
  tripId: number;
  status: string;
  originAddress: string;
  destinationAddress: string;
  targetArrivalTime?: string;
  departureTime: string;
  estimatedArrival?: string;
  seatsOffered: number;
  pricePerSeat: number;
  pickupTimeLimitMin: number;
  dropoffTimeLimitMin: number;
  exitPoint?: { lat: number; lng: number };
  entryPoint?: { lat: number; lng: number };
  highwaySegmentPolyline?: string;
  message: string;
}
