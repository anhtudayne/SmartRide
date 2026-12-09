import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  Max,
  Matches,
  ValidateNested,
  IsBoolean,
  IsDateString,
  IsEnum,
} from 'class-validator';
import { Type } from 'class-transformer';
import { LuggagePolicy } from '@prisma/client';
import { TripBadge } from '../../optimization/matching-score.service.js';

export class CoordinateDto {
  @IsNumber()
  @IsNotEmpty()
  @Min(-90)
  @Max(90)
  lat!: number;

  @IsNumber()
  @IsNotEmpty()
  @Min(-180)
  @Max(180)
  lng!: number;

  @IsString()
  @IsOptional()
  address?: string;
}

export class SearchTripDto {
  @ValidateNested()
  @Type(() => CoordinateDto)
  @IsNotEmpty()
  pickup!: CoordinateDto;

  @ValidateNested()
  @Type(() => CoordinateDto)
  @IsNotEmpty()
  dropoff!: CoordinateDto;

  @IsDateString()
  @IsNotEmpty()
  date!: string; // YYYY-MM-DD

  @IsNumber()
  @Min(1)
  @Max(6)
  seats: number = 1;

  @IsString()
  @IsOptional()
  @Matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, {
    message: 'earliestDeparture phải có định dạng HH:mm (00:00 - 23:59)',
  })
  earliestDeparture?: string; // HH:mm

  @IsString()
  @IsOptional()
  @Matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, {
    message: 'latestDeparture phải có định dạng HH:mm (00:00 - 23:59)',
  })
  latestDeparture?: string; // HH:mm

  @IsNumber()
  @IsOptional()
  maxPrice?: number;

  @IsBoolean()
  @IsOptional()
  doorToDoorOnly?: boolean;

  @IsEnum(LuggagePolicy)
  @IsOptional()
  luggagePolicy?: LuggagePolicy;

  @IsNumber()
  @IsOptional()
  passengerId?: number;

  @IsNumber()
  @IsOptional()
  page?: number = 1;

  @IsNumber()
  @IsOptional()
  limit?: number = 10;
}

export interface EnRouteMeetingPointDto {
  name: string;
  address: string;
  lat: number;
  lng: number;
  type: 'GAS_STATION' | 'REST_STOP' | 'ROUTE_PROJECTION';
  walkDistanceMeters: number;
}

export interface TripSearchItemDto {
  tripId: number;
  targetArrivalTime: string; // ISO String mốc T_0 do tài xế công bố
  finalDestinationAddress?: string;
  driver: {
    id: number;
    name: string;
    avatarUrl?: string | null;
    rating: number;
    totalTrips: number;
    verified: boolean;
  };
  vehicle: {
    id: number;
    model: string;
    licensePlate: string;
    seatsTotal: number;
    availableSeats: number;
  };
  pickup: {
    address: string;
    lat: number;
    lng: number;
    eta: string; // ISO String
    etaRange: [string, string]; // [earliest, latest] ISO
    mode: 'DOOR_TO_DOOR' | 'EN_ROUTE';
    walkDistanceMeters?: number;
    meetingPoint?: EnRouteMeetingPointDto;
  };
  dropoff: {
    address: string;
    lat: number;
    lng: number;
    eta: string; // ISO String
    mode: 'DOOR_TO_DOOR' | 'EN_ROUTE';
    walkDistanceMeters?: number;
    meetingPoint?: EnRouteMeetingPointDto;
  };
  inVehicleMin: number;
  pricePerSeat: number;
  totalPrice: number;
  matchScore: number;
  badges: TripBadge[];
  acceptanceMode: 'AUTO_ACCEPT';
  etaQuality: 'ESTIMATED' | 'COMMITTED';
  luggagePolicy?: LuggagePolicy;
  driverNote?: string | null;
  images?: string[];
}

export interface TripSearchResponseDto {
  success: boolean;
  total: number;
  page: number;
  limit: number;
  data: TripSearchItemDto[];
  suggestions?: {
    alternativeDates?: Array<{ date: string; tripCount: number }>;
    message?: string;
  };
}
