import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  BookingStatus,
  StopStatus,
  StopType,
  TripStatus,
} from '@prisma/client';
import { TripsService } from './trips.service.js';
import { TripsController } from './trips.controller.js';

describe('TripsService Empirical Challenger — Sprint 6 Invariants & Boundary Stress Tests', () => {
  let service: TripsService;
  let mockPrisma: any;
  let mockDriversService: any;
  let mockSchedulerService: any;
  let mockTrackingService: any;
  let mockTrackingGateway: any;
  let mockRealtimeEta: any;
  let mockNotifications: any;
  let mockRoutingProvider: any;

  let stopsState: any[];
  let bookingsState: any[];
  let tripState: any;

  // Helper to calculate exact lat offset in degrees for a given distance in meters
  // d = R * dLat_rad * 1000 => dLat = d * 180 / (6371000 * Math.PI)
  const getLatOffsetForMeters = (meters: number): number => {
    return (meters * 180) / (6371000 * Math.PI);
  };

  const ORIGIN_LAT = 20.976000;
  const ORIGIN_LNG = 105.845000;

  beforeEach(() => {
    const now = new Date();
    // Default departure time: 10 minutes in the future (within [-20m, 0m])
    const defaultDepartureTime = new Date(now.getTime() + 10 * 60 * 1000);

    stopsState = [
      {
        id: 1,
        tripId: 10,
        bookingId: null,
        stopOrder: 1,
        stopType: StopType.ORIGIN,
        status: StopStatus.PENDING,
        latitude: ORIGIN_LAT,
        longitude: ORIGIN_LNG,
        address: 'Bến xe Nước Ngầm, Hà Nội',
        actualArrival: null,
        actualDeparture: null,
        booking: null,
      },
      {
        id: 2,
        tripId: 10,
        bookingId: 101,
        stopOrder: 2,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 20.995000,
        longitude: 105.868000,
        address: '458 Minh Khai (Khách 1)',
        actualArrival: null,
        actualDeparture: null,
        booking: {
          id: 101,
          passengerId: 501,
          status: BookingStatus.CONFIRMED,
        },
      },
      {
        id: 3,
        tripId: 10,
        bookingId: 102,
        stopOrder: 3,
        stopType: StopType.PICKUP,
        status: StopStatus.PENDING,
        latitude: 21.018000,
        longitude: 105.902000,
        address: 'Nút giao Cổ Linh (Khách 2)',
        actualArrival: null,
        actualDeparture: null,
        booking: {
          id: 102,
          passengerId: 502,
          status: BookingStatus.CONFIRMED,
        },
      },
      {
        id: 4,
        tripId: 10,
        bookingId: 101,
        stopOrder: 4,
        stopType: StopType.DROPOFF,
        status: StopStatus.PENDING,
        latitude: 20.852000,
        longitude: 106.698000,
        address: 'Vincom Lê Hồng Phong, Hải Phòng (Khách 1)',
        actualArrival: null,
        actualDeparture: null,
        booking: {
          id: 101,
          passengerId: 501,
          status: BookingStatus.CONFIRMED,
        },
      },
      {
        id: 5,
        tripId: 10,
        bookingId: 102,
        stopOrder: 5,
        stopType: StopType.DROPOFF,
        status: StopStatus.PENDING,
        latitude: 20.835000,
        longitude: 106.755000,
        address: 'Cảng Đình Vũ, Hải Phòng (Khách 2)',
        actualArrival: null,
        actualDeparture: null,
        booking: {
          id: 102,
          passengerId: 502,
          status: BookingStatus.CONFIRMED,
        },
      },
      {
        id: 6,
        tripId: 10,
        bookingId: null,
        stopOrder: 6,
        stopType: StopType.DESTINATION,
        status: StopStatus.PENDING,
        latitude: 20.871000,
        longitude: 106.658000,
        address: 'Bến xe Thượng Lý, Hải Phòng',
        actualArrival: null,
        actualDeparture: null,
        booking: null,
      },
    ];

    bookingsState = [
      {
        id: 101,
        tripId: 10,
        passengerId: 501,
        status: BookingStatus.CONFIRMED,
      },
      {
        id: 102,
        tripId: 10,
        passengerId: 502,
        status: BookingStatus.CONFIRMED,
      },
    ];

    tripState = {
      id: 10,
      driverId: 20,
      originLat: ORIGIN_LAT,
      originLng: ORIGIN_LNG,
      destinationLat: 20.871000,
      destinationLng: 106.658000,
      departureTime: defaultDepartureTime,
      status: TripStatus.PARTIALLY_BOOKED,
      isFrozen: true,
      frozenAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      startedAt: null,
      completedAt: null,
      routeStops: stopsState,
      bookings: bookingsState,
    };

    mockPrisma = {
      trip: {
        findUnique: vi.fn(async () => ({
          ...tripState,
          routeStops: [...stopsState].sort((a, b) => a.stopOrder - b.stopOrder),
          bookings: bookingsState,
        })),
        update: vi.fn(async ({ data }) => {
          Object.assign(tripState, data);
          return {
            ...tripState,
            routeStops: [...stopsState].sort((a, b) => a.stopOrder - b.stopOrder),
            bookings: bookingsState,
          };
        }),
      },
      routeStop: {
        findMany: vi.fn(async () =>
          [...stopsState].sort((a, b) => a.stopOrder - b.stopOrder),
        ),
        update: vi.fn(async ({ where, data }) => {
          const s = stopsState.find((item) => item.id === where.id);
          if (s) Object.assign(s, data);
          return s;
        }),
        updateMany: vi.fn(async ({ where, data }) => {
          for (const s of stopsState) {
            if (where.id?.in && where.id.in.includes(s.id)) {
              Object.assign(s, data);
            } else if (where.stopType === s.stopType) {
              Object.assign(s, data);
            }
          }
          return { count: 1 };
        }),
      },
      booking: {
        update: vi.fn(async ({ where, data }) => {
          const b = bookingsState.find((item) => item.id === where.id);
          if (b) Object.assign(b, data);
          return b;
        }),
      },
    };

    mockDriversService = {};
    mockSchedulerService = {};
    mockTrackingService = {
      markTripStarted: vi.fn().mockResolvedValue(undefined),
      getLatestLocation: vi.fn().mockResolvedValue({
        lat: ORIGIN_LAT,
        lng: ORIGIN_LNG,
        speed: 0,
        heading: 0,
        updatedAt: new Date().toISOString(),
      }),
      clearTripTracking: vi.fn().mockResolvedValue(undefined),
    };

    mockTrackingGateway = {
      broadcastTripStatus: vi.fn(),
      broadcastStopStatus: vi.fn(),
      emitPersonalizedEtaUpdate: vi.fn(),
    };

    mockRealtimeEta = {
      processDriverLocationUpdate: vi.fn().mockResolvedValue({
        tripId: 10,
        activeStopId: 2,
        tier: 'TIER_1_FAR',
        calledExternalApi: false,
        discardedStale: false,
        autoTransitionedApproaching: false,
        passengerUpdates: [
          {
            passengerId: 501,
            targetBookingId: 101,
            etaMin: 12,
            distanceM: 3500,
            journeyStatus: 'EN_ROUTE',
          },
          {
            passengerId: 502,
            targetBookingId: 102,
            etaMin: 25,
            distanceM: 8000,
            journeyStatus: 'EN_ROUTE',
          },
        ],
      }),
      notifyStopAdvanced: vi.fn(),
      clearTripState: vi.fn(),
    };

    mockNotifications = {
      create: vi.fn().mockResolvedValue({}),
    };

    mockRoutingProvider = {
      route: vi.fn().mockResolvedValue({
        distanceM: 3500,
        durationSec: 720,
        polyline: 'encoded_mock_polyline',
        legs: [{ distanceM: 3500, durationSec: 720 }],
      }),
    };

    service = new TripsService(
      mockPrisma,
      mockDriversService,
      mockSchedulerService,
      mockTrackingService,
      mockTrackingGateway,
      mockRealtimeEta,
      mockNotifications,
      mockRoutingProvider,
    );
  });

  // =========================================================================
  // 1. START WINDOW BOUNDARIES STRESS TESTS
  // =========================================================================
  describe('Adversarial 1: Start Window Boundaries [-20 min, 0 min]', () => {
    it('ALLOWS startTrip exactly at departure - 20 minutes boundary (diffMinutes = 20.0)', async () => {
      // departureTime is exactly 20.0 minutes in the future from now
      const now = Date.now();
      tripState.departureTime = new Date(now + 20 * 60 * 1000);

      const res = await service.startTrip(10, 20);
      expect(res.status).toBe(TripStatus.IN_PROGRESS);
      expect(tripState.status).toBe(TripStatus.IN_PROGRESS);
    });

    it('ALLOWS startTrip at departure - 19 minutes 59 seconds (within window)', async () => {
      const now = Date.now();
      tripState.departureTime = new Date(now + (19 * 60 + 59) * 1000);

      const res = await service.startTrip(10, 20);
      expect(res.status).toBe(TripStatus.IN_PROGRESS);
    });

    it('REJECTS startTrip at departure - 20 minutes 1 second (diffMinutes ≈ 20.016 > 20) with START_TRIP_TOO_EARLY', async () => {
      const now = Date.now();
      tripState.departureTime = new Date(now + (20 * 60 + 1) * 1000);

      await expect(service.startTrip(10, 20)).rejects.toThrow(BadRequestException);
      try {
        await service.startTrip(10, 20);
      } catch (err: any) {
        expect(err.response?.code).toBe('START_TRIP_TOO_EARLY');
        expect(err.response?.statusCode).toBe(400);
      }
    });

    it('REJECTS startTrip at departure - 21 minutes (diffMinutes = 21.0 > 20) with START_TRIP_TOO_EARLY', async () => {
      const now = Date.now();
      tripState.departureTime = new Date(now + 21 * 60 * 1000);

      await expect(service.startTrip(10, 20)).rejects.toThrow(BadRequestException);
      try {
        await service.startTrip(10, 20);
      } catch (err: any) {
        expect(err.response?.code).toBe('START_TRIP_TOO_EARLY');
        expect(err.response?.diffMinutes).toBeCloseTo(21, 0);
      }
    });

    it('ALLOWS startTrip at departure - 0 minutes (exact departure time, diffMinutes = 0)', async () => {
      const now = Date.now();
      tripState.departureTime = new Date(now);

      const res = await service.startTrip(10, 20);
      expect(res.status).toBe(TripStatus.IN_PROGRESS);
    });

    it('REJECTS startTrip at departure + 1 second (diffMinutes < 0) with START_TRIP_EXPIRED', async () => {
      const now = Date.now();
      tripState.departureTime = new Date(now - 1000);

      await expect(service.startTrip(10, 20)).rejects.toThrow(BadRequestException);
      try {
        await service.startTrip(10, 20);
      } catch (err: any) {
        expect(err.response?.code).toBe('START_TRIP_EXPIRED');
        expect(err.response?.statusCode).toBe(400);
      }
    });

    it('REJECTS startTrip at departure + 1 minute (diffMinutes = -1.0 < 0) with START_TRIP_EXPIRED', async () => {
      const now = Date.now();
      tripState.departureTime = new Date(now - 60 * 1000);

      await expect(service.startTrip(10, 20)).rejects.toThrow(BadRequestException);
      try {
        await service.startTrip(10, 20);
      } catch (err: any) {
        expect(err.response?.code).toBe('START_TRIP_EXPIRED');
        expect(err.response?.diffMinutes).toBeCloseTo(-1, 0);
      }
    });

    it('REJECTS startTrip by non-owner driver with 403 Forbidden', async () => {
      await expect(service.startTrip(10, 999)).rejects.toThrow(ForbiddenException);
    });

    it('REJECTS startTrip on non-existent trip with 404 NotFound', async () => {
      mockPrisma.trip.findUnique.mockResolvedValueOnce(null);
      await expect(service.startTrip(9999, 20)).rejects.toThrow(NotFoundException);
    });
  });

  // =========================================================================
  // 2. DRIVER GPS RADIUS BOUNDARY STRESS TESTS
  // =========================================================================
  describe('Adversarial 2: Driver GPS Radius Boundary (<= 5,000m)', () => {
    it('ALLOWS startTrip when driver is at 4,990m from origin terminal', async () => {
      const latOffset = getLatOffsetForMeters(4990);
      const dto = { lat: ORIGIN_LAT + latOffset, lng: ORIGIN_LNG };

      const res = await service.startTrip(10, 20, dto);
      expect(res.status).toBe(TripStatus.IN_PROGRESS);
    });

    it('ALLOWS startTrip when driver is at exactly 5,000m from origin terminal', async () => {
      const latOffset = getLatOffsetForMeters(5000);
      const dto = { lat: ORIGIN_LAT + latOffset, lng: ORIGIN_LNG };

      const res = await service.startTrip(10, 20, dto);
      expect(res.status).toBe(TripStatus.IN_PROGRESS);
    });

    it('REJECTS startTrip when driver is at 5,010m from origin terminal with DRIVER_LOCATION_TOO_FAR', async () => {
      const latOffset = getLatOffsetForMeters(5010);
      const dto = { lat: ORIGIN_LAT + latOffset, lng: ORIGIN_LNG };

      await expect(service.startTrip(10, 20, dto)).rejects.toThrow(BadRequestException);
      try {
        await service.startTrip(10, 20, dto);
      } catch (err: any) {
        expect(err.response?.code).toBe('DRIVER_LOCATION_TOO_FAR');
        expect(err.response?.statusCode).toBe(400);
        expect(err.response?.distanceMeters).toBeGreaterThanOrEqual(5009);
        expect(err.response?.maxAllowedM).toBe(5000);
      }
    });

    it('REJECTS startTrip when driver sends currentLat/currentLng aliases at 5,010m', async () => {
      const latOffset = getLatOffsetForMeters(5010);
      const dto = { currentLat: ORIGIN_LAT + latOffset, currentLng: ORIGIN_LNG };

      await expect(service.startTrip(10, 20, dto as any)).rejects.toThrow(BadRequestException);
      try {
        await service.startTrip(10, 20, dto as any);
      } catch (err: any) {
        expect(err.response?.code).toBe('DRIVER_LOCATION_TOO_FAR');
      }
    });

    it('ALLOWS startTrip using Redis tracking cache when DTO coordinates omitted and cache is at 4,990m', async () => {
      const latOffset = getLatOffsetForMeters(4990);
      mockTrackingService.getLatestLocation.mockResolvedValueOnce({
        lat: ORIGIN_LAT + latOffset,
        lng: ORIGIN_LNG,
      });

      const res = await service.startTrip(10, 20);
      expect(res.status).toBe(TripStatus.IN_PROGRESS);
    });

    it('REJECTS startTrip using Redis tracking cache when DTO omitted and cache is at 5,010m', async () => {
      const latOffset = getLatOffsetForMeters(5010);
      mockTrackingService.getLatestLocation.mockResolvedValueOnce({
        lat: ORIGIN_LAT + latOffset,
        lng: ORIGIN_LNG,
      });

      await expect(service.startTrip(10, 20)).rejects.toThrow(BadRequestException);
      try {
        await service.startTrip(10, 20);
      } catch (err: any) {
        expect(err.response?.code).toBe('DRIVER_LOCATION_TOO_FAR');
      }
    });

    it('ALLOWS startTrip when neither DTO nor Redis cache has coordinates (fallbacks to trip origin terminal)', async () => {
      mockTrackingService.getLatestLocation.mockResolvedValueOnce(null);

      const res = await service.startTrip(10, 20);
      expect(res.status).toBe(TripStatus.IN_PROGRESS);
    });
  });

  // =========================================================================
  // 3. STOP SEQUENCE JUMPING & SKIPPING ENFORCEMENT
  // =========================================================================
  describe('Adversarial 3: Stop Sequence Jumping and Skipping Enforcement', () => {
    beforeEach(() => {
      stopsState[0].status = StopStatus.COMPLETED;
      tripState.status = TripStatus.IN_PROGRESS;
    });

    it('REJECTS jumping from Stop 2 (PENDING) to Stop 3 with APPROACHING', async () => {
      await expect(
        service.updateStopStatus(10, 3, 20, { status: StopStatus.APPROACHING }),
      ).rejects.toThrow(BadRequestException);

      try {
        await service.updateStopStatus(10, 3, 20, { status: StopStatus.APPROACHING });
      } catch (err: any) {
        expect(err.response?.code).toBe('INVALID_STOP_SEQUENCE');
        expect(err.response?.currentRequiredStopId).toBe(2);
        expect(err.response?.currentRequiredStopOrder).toBe(2);
      }
    });

    it('REJECTS jumping from Stop 2 (PENDING) to Stop 4 (DROPOFF) with COMPLETED', async () => {
      await expect(
        service.updateStopStatus(10, 4, 20, { status: StopStatus.COMPLETED }),
      ).rejects.toThrow(BadRequestException);

      try {
        await service.updateStopStatus(10, 4, 20, { status: StopStatus.COMPLETED });
      } catch (err: any) {
        expect(err.response?.code).toBe('INVALID_STOP_SEQUENCE');
        expect(err.response?.currentRequiredStopId).toBe(2);
      }
    });

    it('REJECTS skipping Stop 3 while Stop 2 is still PENDING', async () => {
      await expect(
        service.updateStopStatus(10, 3, 20, { status: StopStatus.SKIPPED }),
      ).rejects.toThrow(BadRequestException);
    });

    it('HANDLES No-Show correctly: skipping Stop 2 marks paired dropoff Stop 4 as SKIPPED and unlocks Stop 3', async () => {
      // Driver marks Stop 2 as SKIPPED (No-Show)
      const resSkipped = await service.updateStopStatus(10, 2, 20, {
        status: StopStatus.SKIPPED,
        note: 'Hành khách vắng mặt quá 5 phút',
      });

      expect(resSkipped.status).toBe(StopStatus.SKIPPED);
      // Paired booking #101 must be NO_SHOW
      expect(bookingsState.find((b) => b.id === 101).status).toBe(BookingStatus.NO_SHOW);
      // Paired dropoff Stop #4 must be SKIPPED
      expect(stopsState.find((s) => s.id === 4).status).toBe(StopStatus.SKIPPED);

      // Next required stop is now Stop 3 (Khách 2 PICKUP)
      const resStop3 = await service.updateStopStatus(10, 3, 20, {
        status: StopStatus.ARRIVED,
      });
      expect(resStop3.status).toBe(StopStatus.ARRIVED);
    });

    it('REJECTS modifying already COMPLETED stop to ARRIVED (Terminal status lock)', async () => {
      await service.updateStopStatus(10, 2, 20, { status: StopStatus.COMPLETED });

      await expect(
        service.updateStopStatus(10, 2, 20, { status: StopStatus.ARRIVED }),
      ).rejects.toThrow(BadRequestException);
    });

    it('ALLOWS idempotent double-tap on COMPLETED stop without throwing error', async () => {
      await service.updateStopStatus(10, 2, 20, { status: StopStatus.COMPLETED });

      const doubleTap = await service.updateStopStatus(10, 2, 20, {
        status: StopStatus.COMPLETED,
      });

      expect(doubleTap.idempotent).toBe(true);
      expect(doubleTap.status).toBe(StopStatus.COMPLETED);
    });
  });

  // =========================================================================
  // 4. CO-LOCATED STOP <= 50m CLUSTERING EXCEPTION
  // =========================================================================
  describe('Adversarial 4: Co-located Stop <= 50m Clustering Exception', () => {
    beforeEach(() => {
      stopsState[0].status = StopStatus.COMPLETED;
      tripState.status = TripStatus.IN_PROGRESS;
    });

    it('ALLOWS updating Stop 3 when Stop 2 and Stop 3 are at 49.5m apart (<= 50m clustering exception)', async () => {
      const latOffset49_5m = getLatOffsetForMeters(49.5);
      // Stop 2 and Stop 3 co-located within 49.5m
      stopsState[1].latitude = ORIGIN_LAT + 0.01;
      stopsState[1].longitude = ORIGIN_LNG + 0.01;

      stopsState[2].latitude = stopsState[1].latitude + latOffset49_5m;
      stopsState[2].longitude = stopsState[1].longitude;

      // While Stop 2 is PENDING, driver can service Stop 3 directly
      const res = await service.updateStopStatus(10, 3, 20, {
        status: StopStatus.ARRIVED,
      });
      expect(res.status).toBe(StopStatus.ARRIVED);
    });

    it('ALLOWS updating Stop 3 when Stop 2 and Stop 3 are at 49.99m apart (within <= 50.0m boundary)', async () => {
      const latOffset49_99m = getLatOffsetForMeters(49.99);
      stopsState[1].latitude = ORIGIN_LAT + 0.01;
      stopsState[1].longitude = ORIGIN_LNG + 0.01;

      stopsState[2].latitude = stopsState[1].latitude + latOffset49_99m;
      stopsState[2].longitude = stopsState[1].longitude;

      const res = await service.updateStopStatus(10, 3, 20, {
        status: StopStatus.ARRIVED,
      });
      expect(res.status).toBe(StopStatus.ARRIVED);
    });

    it('REJECTS updating Stop 3 when Stop 2 and Stop 3 are at 50.5m apart (> 50m)', async () => {
      const latOffset50_5m = getLatOffsetForMeters(50.5);
      stopsState[1].latitude = ORIGIN_LAT + 0.01;
      stopsState[1].longitude = ORIGIN_LNG + 0.01;

      stopsState[2].latitude = stopsState[1].latitude + latOffset50_5m;
      stopsState[2].longitude = stopsState[1].longitude;

      await expect(
        service.updateStopStatus(10, 3, 20, { status: StopStatus.ARRIVED }),
      ).rejects.toThrow(BadRequestException);

      try {
        await service.updateStopStatus(10, 3, 20, { status: StopStatus.ARRIVED });
      } catch (err: any) {
        expect(err.response?.code).toBe('INVALID_STOP_SEQUENCE');
      }
    });

    it('STRESS-TESTS 3-stop cluster: updating Stop 4 is ALLOWED only if ALL prior pending stops (2 and 3) are <= 50m from Stop 4', async () => {
      const latOffset30m = getLatOffsetForMeters(30.0);
      const latOffset45m = getLatOffsetForMeters(45.0);

      // Base location for Stop 4
      stopsState[3].latitude = ORIGIN_LAT + 0.02;
      stopsState[3].longitude = ORIGIN_LNG + 0.02;

      // Stop 3 is 30m away from Stop 4 (<= 50m)
      stopsState[2].latitude = stopsState[3].latitude + latOffset30m;
      stopsState[2].longitude = stopsState[3].longitude;

      // Stop 2 is 45m away from Stop 4 (<= 50m)
      stopsState[1].latitude = stopsState[3].latitude + latOffset45m;
      stopsState[1].longitude = stopsState[3].longitude;

      // Both Stop 2 and 3 are <= 50m from Stop 4: must SUCCEED
      const resSuccess = await service.updateStopStatus(10, 4, 20, {
        status: StopStatus.ARRIVED,
      });
      expect(resSuccess.status).toBe(StopStatus.ARRIVED);

      // Now reset Stop 4 to PENDING and move Stop 2 to 60m away from Stop 4
      stopsState[3].status = StopStatus.PENDING;
      const latOffset60m = getLatOffsetForMeters(60.0);
      stopsState[1].latitude = stopsState[3].latitude + latOffset60m;

      // Since Stop 2 is 60m away (> 50m), updating Stop 4 must be REJECTED!
      await expect(
        service.updateStopStatus(10, 4, 20, { status: StopStatus.ARRIVED }),
      ).rejects.toThrow(BadRequestException);
    });

    it('AUTO-TRANSITIONS adjacent co-located stop <= 50m to ARRIVED when current stop is completed', async () => {
      // Set Stop 2 and Stop 3 to co-located position (20m apart)
      const latOffset20m = getLatOffsetForMeters(20.0);
      stopsState[1].latitude = ORIGIN_LAT + 0.01;
      stopsState[1].longitude = ORIGIN_LNG + 0.01;
      stopsState[2].latitude = stopsState[1].latitude + latOffset20m;
      stopsState[2].longitude = stopsState[1].longitude;

      // Complete Stop 2 with current GPS at Stop 2
      await service.updateStopStatus(10, 2, 20, {
        status: StopStatus.COMPLETED,
        currentLat: stopsState[1].latitude,
        currentLng: stopsState[1].longitude,
      });

      // Stop 3 should now be automatically transitioned to ARRIVED!
      expect(stopsState.find((s) => s.id === 3).status).toBe(StopStatus.ARRIVED);
    });

    it('DOES NOT auto-transition adjacent stop to ARRIVED when next stop is > 50m away', async () => {
      // Set Stop 2 and Stop 3 at 100m apart
      const latOffset100m = getLatOffsetForMeters(100.0);
      stopsState[1].latitude = ORIGIN_LAT + 0.01;
      stopsState[1].longitude = ORIGIN_LNG + 0.01;
      stopsState[2].latitude = stopsState[1].latitude + latOffset100m;
      stopsState[2].longitude = stopsState[1].longitude;

      // Complete Stop 2
      await service.updateStopStatus(10, 2, 20, {
        status: StopStatus.COMPLETED,
        currentLat: stopsState[1].latitude,
        currentLng: stopsState[1].longitude,
      });

      // Stop 3 should remain PENDING because distance > 50m
      expect(stopsState.find((s) => s.id === 3).status).toBe(StopStatus.PENDING);
    });
  });

  // =========================================================================
  // 5. IMMEDIATE DYNAMIC ETA EMISSION UPON TRIP START
  // =========================================================================
  describe('Adversarial 5: Immediate Dynamic ETA Emission upon Trip Start', () => {
    it('calls realtimeEtaService.processDriverLocationUpdate and broadcasts personalized eta:update to all confirmed passengers', async () => {
      const startDto = { lat: ORIGIN_LAT, lng: ORIGIN_LNG };

      const res = await service.startTrip(10, 20, startDto);

      expect(res.status).toBe(TripStatus.IN_PROGRESS);
      expect(mockRealtimeEta.processDriverLocationUpdate).toHaveBeenCalledWith({
        tripId: 10,
        lat: ORIGIN_LAT,
        lng: ORIGIN_LNG,
        speed: 0,
        nowMs: expect.any(Number),
      });

      // 2 passengers (501 and 502) must receive personalized eta:update
      expect(mockTrackingGateway.emitPersonalizedEtaUpdate).toHaveBeenCalledTimes(2);
      expect(mockTrackingGateway.emitPersonalizedEtaUpdate).toHaveBeenCalledWith(
        501,
        101,
        expect.objectContaining({ passengerId: 501, etaMin: 12 }),
      );
      expect(mockTrackingGateway.emitPersonalizedEtaUpdate).toHaveBeenCalledWith(
        502,
        102,
        expect.objectContaining({ passengerId: 502, etaMin: 25 }),
      );
    });

    it('broadcasts stop:status if autoTransitionedApproaching is triggered upon startTrip', async () => {
      mockRealtimeEta.processDriverLocationUpdate.mockResolvedValueOnce({
        tripId: 10,
        activeStopId: 2,
        tier: 'TIER_3_VERY_CLOSE',
        autoTransitionedApproaching: true,
        approachingStopPayload: {
          tripId: 10,
          stopId: 2,
          bookingId: 101,
          stopType: StopType.PICKUP,
          status: StopStatus.APPROACHING,
          timestamp: new Date().toISOString(),
        },
        passengerUpdates: [
          {
            passengerId: 501,
            targetBookingId: 101,
            etaMin: 4,
            distanceM: 1800,
            journeyStatus: 'APPROACHING',
          },
        ],
      });

      await service.startTrip(10, 20);

      expect(mockTrackingGateway.broadcastStopStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          tripId: 10,
          stopId: 2,
          status: StopStatus.APPROACHING,
        }),
      );
    });

    it('RESILIENCE: startTrip succeeds even if realtimeEtaService throws an exception during initial ETA calculation', async () => {
      mockRealtimeEta.processDriverLocationUpdate.mockRejectedValueOnce(
        new Error('Redis connection timeout during initial ETA calculation'),
      );

      // startTrip must NOT crash or fail
      const res = await service.startTrip(10, 20);

      expect(res.status).toBe(TripStatus.IN_PROGRESS);
      expect(tripState.status).toBe(TripStatus.IN_PROGRESS);
      expect(tripState.isFrozen).toBe(true);
    });
  });

  // =========================================================================
  // 6. CONTROLLER DELEGATION, IDEMPOTENCY & STATUS INVARIANTS
  // =========================================================================
  describe('Adversarial 6: Controller Delegation, Idempotency & Status Invariants', () => {
    let controller: TripsController;

    beforeEach(() => {
      controller = new TripsController(service);
    });

    it('TripsController.startTripPatch properly delegates StartTripDto with GPS coordinates', async () => {
      const dto = { lat: ORIGIN_LAT, lng: ORIGIN_LNG };
      const res = await controller.startTripPatch(10, 20, dto);

      expect(res.status).toBe(TripStatus.IN_PROGRESS);
    });

    it('TripsController.startTrip (POST alias) operates idempotently when called with DTO', async () => {
      const dto = { lat: ORIGIN_LAT, lng: ORIGIN_LNG };
      const res1 = await controller.startTrip(10, 20, dto);
      expect(res1.status).toBe(TripStatus.IN_PROGRESS);

      const res2 = await controller.startTrip(10, 20, dto);
      expect(res2.status).toBe(TripStatus.IN_PROGRESS);
    });

    it('REJECTS startTrip when trip status is CANCELLED', async () => {
      tripState.status = TripStatus.CANCELLED;

      await expect(service.startTrip(10, 20)).rejects.toThrow(BadRequestException);
    });

    it('REJECTS startTrip when trip status is COMPLETED', async () => {
      tripState.status = TripStatus.COMPLETED;

      await expect(service.startTrip(10, 20)).rejects.toThrow(BadRequestException);
    });
  });
});
