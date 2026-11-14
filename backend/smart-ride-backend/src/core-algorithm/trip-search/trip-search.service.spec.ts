import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TripSearchService } from './trip-search.service.js';
import { SqlFilterService } from './sql-filter.service.js';
import { PostgisFilterService } from './postgis-filter.service.js';
import { MatrixFilterService } from './matrix-filter.service.js';
import { WhatifFilterService } from './whatif-filter.service.js';
import { MatchingScoreService } from '../optimization/matching-score.service.js';
import { SearchTripDto } from './dto/search-trip.dto.js';
import { PhaseDecomposerService } from '../optimization/phase-decomposer.service.js';
import { HeldKarpService } from '../optimization/held-karp.service.js';
import { ConstraintCheckerService } from '../optimization/constraint-checker.service.js';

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

  describe('Expressway Trip Duration (What-If Filter & Funnel)', () => {
    it('should calculate direct 125-130km expressway trip (Quảng Ngãi -> Đà Nẵng) as ~2 hours (110-130 min, strictly < 150 min, NOT 4h02m)', async () => {
      const mockMatrixBuilder = {
        buildSquareMatrix: vi.fn().mockImplementation((points: any[]) => {
          // Return small intra-zone durations (e.g. 60s) between local stops
          const n = points.length;
          const durationsSec = Array.from({ length: n }, () => Array(n).fill(60));
          for (let i = 0; i < n; i++) durationsSec[i][i] = 0;
          return Promise.resolve({
            durationsSec,
            distancesMeters: Array.from({ length: n }, () => Array(n).fill(1000)),
          });
        }),
      };

      const heldKarpService = new HeldKarpService();
      const phaseDecomposerService = new PhaseDecomposerService(heldKarpService);
      const constraintCheckerService = new ConstraintCheckerService();

      const whatifFilterService = new WhatifFilterService(
        mockMatrixBuilder as any,
        phaseDecomposerService,
        constraintCheckerService,
      );

      const mockExpresswayTrip = {
        id: 999,
        driverId: 10,
        pricePerSeat: 150000,
        availableSeats: 4,
        seatsOffered: 4,
        departureTime: new Date('2026-10-20T06:00:00Z'),
        originLat: 15.12,
        originLng: 108.79,
        originAddress: 'Quảng Ngãi',
        destinationLat: 16.06,
        destinationLng: 108.22,
        destinationAddress: 'Đà Nẵng',
        exitPointLat: 15.28,
        exitPointLng: 108.87,
        entryPointLat: 15.98,
        entryPointLng: 108.12,
        routeDetail: {
          totalDurationMin: 120, // Baseline VietMap expressway duration: 120 min (~2 hours)
          totalDistanceKm: 130, // 130 km
        },
        routeStops: [],
        bookings: [],
        isFrozen: false,
      };

      const expresswayCandidate = {
        trip: mockExpresswayTrip,
        isDoorToDoorPickup: true,
        isDoorToDoorDropoff: true,
        isEnRoutePickup: false,
        isEnRouteDropoff: false,
        pickupFraction: 0.0,
        dropoffFraction: 1.0,
        tauOriginToPickupSec: 60,
        tauPickupToExitSec: 600,
        tauEntryToDropoffSec: 600,
        tauDropoffToDestSec: 60,
        pickupDetourSec: 60,
        dropoffDetourSec: 60,
      };

      const searchDto: SearchTripDto = {
        pickup: { lat: 15.12, lng: 108.79, address: 'TP Quảng Ngãi' },
        dropoff: { lat: 16.06, lng: 108.22, address: 'TP Đà Nẵng' },
        date: '2026-10-20',
        seats: 1,
      };

      const whatifResults = await whatifFilterService.filter(
        [expresswayCandidate as any],
        searchDto,
      );

      expect(whatifResults).toHaveLength(1);
      const passed = whatifResults[0];

      // 1. In-vehicle duration must be ~2 hours (~122 min including 2 min pickup stop service)
      // Strictly between 110 and 130 minutes, strictly < 150 minutes (NOT 242 min / 4h02m!)
      expect(passed.inVehicleMin).toBeGreaterThanOrEqual(110);
      expect(passed.inVehicleMin).toBeLessThanOrEqual(130);
      expect(passed.inVehicleMin).toBeLessThan(150);

      // 2. Direct passenger duration must be baseline ~120 min (7200s), NOT 40km/h Haversine (14640s / 244m)
      expect(passed.candidateInput.passengerDirectSec).toBe(120 * 60);

      // 3. Dropoff ETA - Pickup ETA must be ~2 hours
      const diffMs = passed.etaDropoff.getTime() - passed.etaPickup.getTime();
      const diffMin = Math.round(diffMs / (60 * 1000));
      expect(diffMin).toBeGreaterThanOrEqual(110);
      expect(diffMin).toBeLessThanOrEqual(130);
      expect(diffMin).toBeLessThan(150);
    });
  });
});
