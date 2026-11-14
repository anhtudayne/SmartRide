import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { BookingEngineService } from './booking-engine.service.js';
import { EtaCalculatorService } from './eta-calculator.service.js';
import { HeldKarpService } from '../optimization/held-karp.service.js';
import { PhaseDecomposerService } from '../optimization/phase-decomposer.service.js';
import { ConstraintCheckerService } from '../optimization/constraint-checker.service.js';

describe('Multi-Passenger Dynamic Re-routing & Backward Scheduling (M2 Integration)', () => {
  let service: BookingEngineService;
  let mockPrisma: any;
  let mockSysConfig: any;
  let mockMatrixBuilder: any;
  let mockRouteProvider: any;
  let heldKarp: HeldKarpService;
  let phaseDecomposer: PhaseDecomposerService;
  let constraintChecker: ConstraintCheckerService;
  let etaCalculator: EtaCalculatorService;

  // Driver published Target Arrival Time: +30 hours from now
  const targetArrival = new Date(Date.now() + 30 * 3600 * 1000);
  // Initial baseline departure for direct trip (90 min direct highway travel time): T_0 - 90 min
  const initialDeparture = new Date(targetArrival.getTime() - 90 * 60 * 1000);

  // In-memory state tracking to simulate real database persistence across consecutive bookings
  let dbTrip: any;
  let dbRouteStops: any[] = [];
  let dbBookings: any[] = [];
  let bookingIdCounter = 100;
  let stopIdCounter = 1;

  beforeEach(() => {
    bookingIdCounter = 100;
    stopIdCounter = 1;
    dbRouteStops = [];
    dbBookings = [];

    dbTrip = {
      id: 200,
      driverId: 1,
      vehicleId: 5,
      originAddress: 'Bến xe Quảng Ngãi',
      originLat: 15.12,
      originLng: 108.79,
      destinationAddress: 'Bến xe Trung tâm Đà Nẵng',
      destinationLat: 16.05,
      destinationLng: 108.2,
      exitPointLat: 15.22,
      exitPointLng: 108.72,
      entryPointLat: 15.96,
      entryPointLng: 108.25,
      targetArrivalTime: targetArrival,
      departureTime: initialDeparture,
      estimatedArrival: targetArrival,
      availableSeats: 4,
      seatsOffered: 4,
      pricePerSeat: 150000,
      pickupTimeLimitMin: 30,
      dropoffTimeLimitMin: 30,
      bookingCutoffMin: 1440,
      freezeBeforeMin: 1440,
      isFrozen: false,
      optimizationMode: 'BALANCED',
      status: 'OPEN_FOR_BOOKING',
      driver: {
        id: 1,
        userId: 99,
        user: { id: 99, fullname: 'Tài xế Minh', avatarUrl: null },
      },
      vehicle: {
        id: 5,
        brand: 'Toyota',
        model: 'Innova Cross',
        licensePlate: '76A-123.45',
        seatCapacity: 7,
      },
      routeDetail: {
        tripId: 200,
        totalDistanceKm: 135,
        totalDurationMin: 120,
        polyline: 'base_expressway_polyline',
      },
      routeStops: [],
      bookings: [],
    };

    mockSysConfig = {
      getNumber: vi.fn().mockImplementation(async (key: string) => {
        const defaults: Record<string, number> = {
          BOOKING_CUTOFF_MIN: 1440,
          FREEZE_BEFORE_MIN: 1440,
          SERVICE_TIME_SEC: 120,
          DETOUR_FACTOR_MAX: 1.5,
          RHO: 1.5,
          SIGMA: 25,
          MAX_DETOUR_WAIT_MIN: 20,
          DELTA_A_FACTOR: 1.5,
          H_A_MIN: 45,
          H_A_FACTOR: 5,
          H_B_DEFAULT: 45,
          D_CORRIDOR_MAX_M: 3000,
          EPSILON_MINUS: 10,
          EPSILON_PLUS: 15,
        };
        return defaults[key] ?? 45;
      }),
    };

    heldKarp = new HeldKarpService();
    phaseDecomposer = new PhaseDecomposerService(heldKarp);
    constraintChecker = new ConstraintCheckerService(mockSysConfig);
    etaCalculator = new EtaCalculatorService(mockSysConfig);

    // Matrix builder: 240s duration between zone stops
    mockMatrixBuilder = {
      buildSquareMatrix: vi.fn().mockImplementation(async (coords: any[]) => {
        const n = coords.length;
        const durationsSec = Array.from({ length: n }, (_, i) =>
          Array.from({ length: n }, (__, j) => (i === j ? 0 : 240)),
        );
        const distancesM = Array.from({ length: n }, (_, i) =>
          Array.from({ length: n }, (__, j) => (i === j ? 0 : 2000)),
        );
        return { durationsSec, distancesM, cacheHitCount: n * n, apiFetchCount: 0 };
      }),
    };

    // Route provider: highway leg G -> H takes 5400s (90 min)
    mockRouteProvider = {
      route: vi.fn().mockResolvedValue({
        polyline: 'highway_corridor_polyline_G_to_H',
        distanceM: 115000,
        durationSec: 5400,
        hasToll: true,
        hasCongestion: false,
        legs: [{ distanceM: 115000, durationSec: 5400 }],
      }),
    };

    // Interactive Prisma mock that updates dbTrip, dbRouteStops, and dbBookings
    mockPrisma = {
      $queryRawUnsafe: vi.fn().mockResolvedValue([
        {
          in_pickup_zone: true,
          in_dropoff_zone: true,
          in_pickup_in_origin: true,
          in_dropoff_in_origin: false,
          near_route_pickup: true,
          near_route_dropoff: true,
          pickup_fraction: 0.05,
          dropoff_fraction: 0.95,
          pickup_walk_m: 50,
          dropoff_walk_m: 60,
          closest_pickup_lat: 15.125,
          closest_pickup_lng: 108.795,
          closest_dropoff_lat: 16.045,
          closest_dropoff_lng: 108.205,
        },
      ]),
      trip: {
        findUnique: vi.fn().mockImplementation(async ({ where }: any) => {
          if (where.id === dbTrip.id) {
            return {
              ...dbTrip,
              routeStops: [...dbRouteStops],
              bookings: [...dbBookings],
            };
          }
          return null;
        }),
        update: vi.fn().mockImplementation(async ({ where, data }: any) => {
          if (where.id === dbTrip.id) {
            Object.assign(dbTrip, data);
            return dbTrip;
          }
          return null;
        }),
      },
      booking: {
        findUnique: vi.fn().mockImplementation(async ({ where }: any) => {
          return dbBookings.find((b) => b.id === where.id) || null;
        }),
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          const newBooking = {
            id: ++bookingIdCounter,
            ...data,
            trip: dbTrip,
            passenger: { id: data.passengerId, fullname: `Khách ${data.passengerId}` },
          };
          dbBookings.push(newBooking);
          return newBooking;
        }),
        update: vi.fn().mockImplementation(async ({ where, data }: any) => {
          const b = dbBookings.find((item) => item.id === where.id);
          if (b) {
            Object.assign(b, data);
            return b;
          }
          return null;
        }),
      },
      routeStop: {
        deleteMany: vi.fn().mockImplementation(async () => {
          dbRouteStops = [];
          return { count: 0 };
        }),
        createMany: vi.fn().mockImplementation(async ({ data }: any) => {
          const inserted = data.map((d: any) => ({
            id: ++stopIdCounter,
            ...d,
          }));
          dbRouteStops = inserted;
          return { count: inserted.length };
        }),
        findMany: vi.fn().mockImplementation(async () => {
          return [...dbRouteStops];
        }),
      },
      notification: {
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      $transaction: vi.fn().mockImplementation(async (fn: any) => {
        return fn(mockPrisma);
      }),
    };

    service = new BookingEngineService(
      mockPrisma,
      mockMatrixBuilder,
      mockRouteProvider,
      phaseDecomposer,
      constraintChecker,
      etaCalculator,
      mockSysConfig,
    );
  });

  it('1. Booking Passenger 1: shifts departure backwards from T_0 and guarantees T_final <= T_0', async () => {
    const res1 = await service.createBooking(101, {
      tripId: 200,
      seats: 1,
      pickup: { lat: 15.125, lng: 108.795, address: 'Điểm đón Khách 1' },
      dropoff: { lat: 16.045, lng: 108.205, address: 'Điểm trả Khách 1' },
    });

    expect(res1.status).toBe('CONFIRMED');
    expect(res1.bookingId).toBe(101);

    // Trip departureTime should be backward-scheduled from targetArrival
    const newDepartureTime = new Date(dbTrip.departureTime);
    expect(newDepartureTime.getTime()).toBeLessThan(initialDeparture.getTime());

    // Final arrival must not exceed targetArrival
    const estimatedArrival = new Date(dbTrip.estimatedArrival);
    expect(estimatedArrival.getTime()).toBeLessThanOrEqual(targetArrival.getTime());

    // RouteStops should contain 4 stops: Origin -> P1 -> D1 -> Dest
    expect(dbRouteStops).toHaveLength(4);
    expect(dbRouteStops[0].stopType).toBe('ORIGIN');
    expect(dbRouteStops[1].stopType).toBe('PICKUP');
    expect(dbRouteStops[2].stopType).toBe('DROPOFF');
    expect(dbRouteStops[3].stopType).toBe('DESTINATION');
  });

  it('2. Multi-Passenger Dynamic Re-routing: Passenger 2 booking triggers Held-Karp reordering, further departure shift, and updates ETAs for ALL passengers', async () => {
    // Step 1: Book Passenger 1
    const res1 = await service.createBooking(101, {
      tripId: 200,
      seats: 1,
      pickup: { lat: 15.125, lng: 108.795, address: 'Điểm đón Khách 1' },
      dropoff: { lat: 16.045, lng: 108.205, address: 'Điểm trả Khách 1' },
    });
    expect(res1.status).toBe('CONFIRMED');

    const p1DepAfterB1 = new Date(dbTrip.departureTime).getTime();
    const p1EtaAfterB1 = new Date(res1.estimatedPickupTime).getTime();

    // Step 2: Book Passenger 2 (multi-passenger)
    const res2 = await service.createBooking(102, {
      tripId: 200,
      seats: 1,
      pickup: { lat: 15.13, lng: 108.798, address: 'Điểm đón Khách 2' },
      dropoff: { lat: 16.04, lng: 108.202, address: 'Điểm trả Khách 2' },
    });
    expect(res2.status).toBe('CONFIRMED');
    expect(res2.bookingId).toBe(102);

    // Dynamic re-routing: Total stops now = 6 (Origin, P1, P2, D1, D2, Dest)
    expect(dbRouteStops).toHaveLength(6);
    expect(dbTrip.availableSeats).toBe(2); // 4 - 1 - 1 = 2 seats left

    // Departure time must have shifted further backwards to accommodate the additional passenger detour
    const p1DepAfterB2 = new Date(dbTrip.departureTime).getTime();
    expect(p1DepAfterB2).toBeLessThan(p1DepAfterB1);

    // Guaranteed target arrival invariant: T_final <= T_0
    expect(new Date(dbTrip.estimatedArrival).getTime()).toBeLessThanOrEqual(
      targetArrival.getTime(),
    );

    // Passenger 1's pickup ETA in the database was updated automatically!
    const updatedB1 = dbBookings.find((b) => b.id === 101);
    expect(updatedB1).toBeDefined();
    expect(new Date(updatedB1.estimatedPickupTime).getTime()).not.toBe(p1EtaAfterB1);

    // Both passengers have valid confirmed pickup and dropoff ETAs
    expect(new Date(res2.estimatedPickupTime).getTime()).toBeGreaterThan(p1DepAfterB2);
    expect(new Date(res2.estimatedDropoffTime).getTime()).toBeLessThanOrEqual(
      targetArrival.getTime(),
    );
  });

  it('3. Three Passengers sequential order and capacity constraint preservation', async () => {
    // Book Passenger 1
    await service.createBooking(101, {
      tripId: 200,
      seats: 1,
      pickup: { lat: 15.125, lng: 108.795, address: 'Đón 1' },
      dropoff: { lat: 16.045, lng: 108.205, address: 'Trả 1' },
    });

    // Book Passenger 2
    await service.createBooking(102, {
      tripId: 200,
      seats: 1,
      pickup: { lat: 15.13, lng: 108.798, address: 'Đón 2' },
      dropoff: { lat: 16.04, lng: 108.202, address: 'Trả 2' },
    });

    // Book Passenger 3
    const res3 = await service.createBooking(103, {
      tripId: 200,
      seats: 1,
      pickup: { lat: 15.135, lng: 108.8, address: 'Đón 3' },
      dropoff: { lat: 16.035, lng: 108.2, address: 'Trả 3' },
    });

    expect(res3.status).toBe('CONFIRMED');
    expect(dbTrip.availableSeats).toBe(1); // 4 - 3 = 1 seat left

    // Total 8 stops: Origin, 3 Pickups, 3 Dropoffs, Destination
    expect(dbRouteStops).toHaveLength(8);

    // Stop order must be strictly continuous: 1, 2, 3, 4, 5, 6, 7, 8
    const stopOrders = dbRouteStops.map((s) => s.stopOrder);
    expect(stopOrders).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    // Final arrival guaranteed <= targetArrival
    expect(new Date(dbTrip.estimatedArrival).getTime()).toBeLessThanOrEqual(
      targetArrival.getTime(),
    );
  });

  it('4. Rejects booking within 24 hours of target arrival time (T_0 - 24h freeze cutoff)', async () => {
    // Target arrival is only 20 hours ahead (< 24 hours freeze cutoff)
    dbTrip.targetArrivalTime = new Date(Date.now() + 20 * 3600 * 1000);

    await expect(
      service.createBooking(104, {
        tripId: 200,
        seats: 1,
        pickup: { lat: 15.125, lng: 108.795, address: 'Đón muộn' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'Trả muộn' },
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('5. Rejects booking with ConflictException when required departure would be in the past', async () => {
    // Target arrival is 25 hours ahead, but route requires 30 hours of driving
    dbTrip.targetArrivalTime = new Date(Date.now() + 25 * 3600 * 1000);

    // Mock matrix with excessive durations (e.g. 50000s per leg = 14h)
    mockMatrixBuilder.buildSquareMatrix.mockImplementation(async (coords: any[]) => {
      const n = coords.length;
      const durationsSec = Array.from({ length: n }, (_, i) =>
        Array.from({ length: n }, (__, j) => (i === j ? 0 : 50000)),
      );
      return { durationsSec, distancesM: [], cacheHitCount: 0, apiFetchCount: 1 };
    });

    await expect(
      service.createBooking(105, {
        tripId: 200,
        seats: 1,
        pickup: { lat: 15.125, lng: 108.795, address: 'Đón bất khả thi' },
        dropoff: { lat: 16.045, lng: 108.205, address: 'Trả bất khả thi' },
      }),
    ).rejects.toThrow(ConflictException);
  });
});
