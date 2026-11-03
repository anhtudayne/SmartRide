import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TripSearchService } from './trip-search.service.js';
import { SqlFilterService } from './sql-filter.service.js';
import { PostgisFilterService } from './postgis-filter.service.js';
import { MatrixFilterService } from './matrix-filter.service.js';
import { WhatifFilterService } from './whatif-filter.service.js';
import { MatchingScoreService } from '../optimization/matching-score.service.js';
import { SearchTripDto } from './dto/search-trip.dto.js';

describe('TripSearchService (4-Layer Search Funnel Orchestrator)', () => {
  let tripSearchService: TripSearchService;
  let mockPrisma: any;
  let mockSqlFilter: any;
  let mockPostgisFilter: any;
  let mockMatrixFilter: any;
  let mockWhatifFilter: any;
  let matchingScoreService: MatchingScoreService;

  beforeEach(() => {
    mockPrisma = {
      trip: {
        findMany: vi.fn(),
      },
    };

    mockSqlFilter = {
      filter: vi.fn(),
    };

    mockPostgisFilter = {
      filter: vi.fn(),
    };

    mockMatrixFilter = {
      filter: vi.fn(),
    };

    mockWhatifFilter = {
      filter: vi.fn(),
    };

    matchingScoreService = new MatchingScoreService();

    tripSearchService = new TripSearchService(
      mockPrisma,
      mockSqlFilter,
      mockPostgisFilter,
      mockMatrixFilter,
      mockWhatifFilter,
      matchingScoreService,
    );
  });

  const sampleSearchDto: SearchTripDto = {
    pickup: { lat: 15.12, lng: 108.79, address: 'Bến xe Quảng Ngãi' },
    dropoff: { lat: 16.06, lng: 108.22, address: 'Bến xe Đà Nẵng' },
    date: '2026-10-20',
    seats: 2,
  };

  it('should return empty result with alternative date suggestions when Layer 1 (SQL) returns 0 trips', async () => {
    mockSqlFilter.filter.mockResolvedValue([]);
    mockPrisma.trip.findMany.mockResolvedValue([
      { departureTime: new Date('2026-10-21T07:00:00Z') },
      { departureTime: new Date('2026-10-21T09:00:00Z') },
      { departureTime: new Date('2026-10-22T08:00:00Z') },
    ]);

    const result = await tripSearchService.searchTrips(sampleSearchDto);

    expect(result.success).toBe(true);
    expect(result.total).toBe(0);
    expect(result.data).toHaveLength(0);
    expect(result.suggestions).toBeDefined();
    expect(result.suggestions?.alternativeDates).toEqual([
      { date: '2026-10-21', tripCount: 2 },
      { date: '2026-10-22', tripCount: 1 },
    ]);
  });

  it('should successfully filter trips through all 4 layers and return scored & ranked trips with badges', async () => {
    // Giả lập Layer 1
    const mockTrip1 = {
      id: 101,
      driverId: 1,
      pricePerSeat: 120000,
      availableSeats: 3,
      departureTime: new Date('2026-10-20T07:00:00Z'),
      driver: {
        user: { fullName: 'Nguyễn Văn Tài' },
        rating: 4.9,
        totalTripsCompleted: 30,
        verifiedAt: new Date(),
      },
      vehicle: {
        id: 1,
        brand: 'Toyota',
        model: 'Vios',
        licensePlate: '92A-888.88',
        seatCount: 4,
      },
      isFrozen: false,
    };
    mockSqlFilter.filter.mockResolvedValue([mockTrip1]);

    // Giả lập Layer 2
    mockPostgisFilter.filter.mockResolvedValue([
      {
        trip: mockTrip1,
        isDoorToDoorPickup: true,
        isDoorToDoorDropoff: true,
        isEnRoutePickup: false,
        isEnRouteDropoff: false,
        pickupFraction: 0.1,
        dropoffFraction: 0.9,
      },
    ]);

    // Giả lập Layer 3
    mockMatrixFilter.filter.mockResolvedValue([
      {
        trip: mockTrip1,
        isDoorToDoorPickup: true,
        isDoorToDoorDropoff: true,
        isEnRoutePickup: false,
        isEnRouteDropoff: false,
        pickupFraction: 0.1,
        dropoffFraction: 0.9,
        tauOriginToPickupSec: 300,
        tauPickupToExitSec: 600,
        tauEntryToDropoffSec: 400,
        tauDropoffToDestSec: 500,
        pickupDetourSec: 180,
        dropoffDetourSec: 200,
      },
    ]);

    // Giả lập Layer 4
    const etaPickup = new Date('2026-10-20T07:15:00Z');
    const etaDropoff = new Date('2026-10-20T08:45:00Z');

    mockWhatifFilter.filter.mockResolvedValue([
      {
        candidateInput: {
          tripId: '101',
          driverDetourSec: 360,
          passengerInVehicleSec: 5400,
          passengerDirectSec: 5000,
          price: 240000,
          isDoorToDoorPickup: true,
          isDoorToDoorDropoff: true,
          isEnRoute: false,
          driverRating: 4.9,
          driverCompletedTrips: 30,
          estimatedPickupTime: etaPickup,
          desiredDepartureTime: new Date('2026-10-20T07:00:00Z'),
          estimatedArrivalTime: etaDropoff,
          occupiedSeatsAfter: 3,
          vehicleCapacity: 4,
        },
        matrixTrip: {
          trip: mockTrip1,
          isDoorToDoorPickup: true,
          isDoorToDoorDropoff: true,
          isEnRoutePickup: false,
          isEnRouteDropoff: false,
        },
        etaPickup,
        etaPickupRange: [
          new Date('2026-10-20T07:05:00Z'),
          new Date('2026-10-20T07:30:00Z'),
        ],
        etaDropoff,
        inVehicleMin: 90,
      },
    ]);

    const response = await tripSearchService.searchTrips(sampleSearchDto);

    expect(response.success).toBe(true);
    expect(response.total).toBe(1);
    expect(response.data).toHaveLength(1);

    const tripItem = response.data[0];
    expect(tripItem.tripId).toBe(101);
    expect(tripItem.driver.name).toBe('Nguyễn Văn Tài');
    expect(tripItem.pricePerSeat).toBe(120000);
    expect(tripItem.totalPrice).toBe(240000);
    expect(tripItem.pickup.mode).toBe('DOOR_TO_DOOR');
    expect(tripItem.dropoff.mode).toBe('DOOR_TO_DOOR');
    expect(tripItem.etaQuality).toBe('ESTIMATED');
    expect(tripItem.badges).toContain('BEST_MATCH');
    expect(tripItem.badges).toContain('DOOR_TO_DOOR');
    expect(tripItem.pickup.etaRange).toEqual([
      new Date('2026-10-20T07:05:00Z').toISOString(),
      new Date('2026-10-20T07:30:00Z').toISOString(),
    ]);
  });

  it('should handle ISO date strings with timestamps without NaN or parsing errors in handleEmptyResults', async () => {
    mockSqlFilter.filter.mockResolvedValue([]);
    mockPrisma.trip.findMany.mockResolvedValue([
      { departureTime: new Date('2026-10-21T07:00:00Z') },
      { departureTime: new Date('2026-10-22T08:00:00Z') },
    ]);

    const isoDateDto: SearchTripDto = {
      ...sampleSearchDto,
      date: '2026-10-20T00:00:00.000Z',
    };

    const result = await tripSearchService.searchTrips(isoDateDto);
    expect(result.success).toBe(true);
    expect(result.suggestions?.alternativeDates).toEqual([
      { date: '2026-10-21', tripCount: 1 },
      { date: '2026-10-22', tripCount: 1 },
    ]);
  });
});
