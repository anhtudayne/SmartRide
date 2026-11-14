import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { BookingsController } from '../bookings/bookings.controller.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { TrackingGateway } from './tracking.gateway.js';
import { Role } from '@prisma/client';

describe('Milestone 2 Empirical Challenge Verification (Challenger 2)', () => {

  // =========================================================================
  // SUITE 1: Route Resolution Verification for BookingsController
  // =========================================================================
  describe('1. Controller Route Resolution (/bookings/me & /v1/bookings/me)', () => {
    let app: INestApplication;
    let mockBookingsService: {
      findByPassenger: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      updatePickupPoint: ReturnType<typeof vi.fn>;
      cancel: ReturnType<typeof vi.fn>;
      confirmPickup: ReturnType<typeof vi.fn>;
      acceptBooking: ReturnType<typeof vi.fn>;
      rejectBooking: ReturnType<typeof vi.fn>;
    };

    const mockBookingsList = [
      {
        id: 101,
        tripId: 1,
        passengerId: 12,
        status: 'CONFIRMED',
        pickupStopId: 10,
        dropoffStopId: 11,
      },
      {
        id: 102,
        tripId: 2,
        passengerId: 12,
        status: 'COMPLETED',
        pickupStopId: 20,
        dropoffStopId: 21,
      },
    ];

    beforeEach(async () => {
      mockBookingsService = {
        findByPassenger: vi.fn().mockImplementation((_userId: number) => {
          return Promise.resolve(mockBookingsList);
        }),
        create: vi.fn().mockResolvedValue({ id: 999, status: 'PENDING' }),
        updatePickupPoint: vi.fn().mockResolvedValue({ id: 101, updated: true }),
        cancel: vi.fn().mockResolvedValue({ id: 101, status: 'CANCELLED' }),
        confirmPickup: vi.fn().mockResolvedValue({ id: 101, status: 'PICKED_UP' }),
        acceptBooking: vi.fn().mockResolvedValue({ id: 101, status: 'ACCEPTED' }),
        rejectBooking: vi.fn().mockResolvedValue({ id: 101, status: 'REJECTED' }),
      };

      const moduleRef: TestingModule = await Test.createTestingModule({
        controllers: [BookingsController],
        providers: [
          {
            provide: BookingsService,
            useValue: mockBookingsService,
          },
        ],
      }).compile();

      app = moduleRef.createNestApplication();

      // Configure global prefix 'api', identical to main.ts:10
      app.setGlobalPrefix('api');

      // Middleware to simulate authenticated user
      app.use((req: any, _res: any, next: () => void) => {
        req.user = { userId: 12, driverId: 7, role: 'PASSENGER' };
        next();
      });

      await app.init();
    });

    afterEach(async () => {
      if (app) {
        await app.close();
      }
    });

    it('resolves GET /api/bookings/me and calls bookingsService.findByPassenger(12)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/bookings/me')
        .expect(200);

      expect(res.body).toEqual(mockBookingsList);
      expect(mockBookingsService.findByPassenger).toHaveBeenCalledWith(12);
    });

    it('resolves GET /api/v1/bookings/me and calls bookingsService.findByPassenger(12)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/bookings/me')
        .expect(200);

      expect(res.body).toEqual(mockBookingsList);
      expect(mockBookingsService.findByPassenger).toHaveBeenCalledWith(12);
    });

    it('rejects /bookings/me without global prefix /api with 404', async () => {
      await request(app.getHttpServer())
        .get('/bookings/me')
        .expect(404);
    });

    it('rejects unmapped versions such as /api/v2/bookings/me with 404', async () => {
      await request(app.getHttpServer())
        .get('/api/v2/bookings/me')
        .expect(404);
    });

    it('verifies both aliases produce identical response schemas', async () => {
      const resUnversioned = await request(app.getHttpServer()).get('/api/bookings/me');
      const resVersioned = await request(app.getHttpServer()).get('/api/v1/bookings/me');

      expect(resUnversioned.status).toBe(200);
      expect(resVersioned.status).toBe(200);
      expect(resUnversioned.body).toEqual(resVersioned.body);
    });

    it('verifies POST /api/bookings and /api/v1/bookings create handler delegation', async () => {
      const payload = { tripId: 1, seatsBooked: 2, pickupLat: 15.1, pickupLng: 108.8, dropoffLat: 15.9, dropoffLng: 108.2 };
      
      const res1 = await request(app.getHttpServer())
        .post('/api/bookings')
        .send(payload)
        .expect(201);
      expect(res1.body).toEqual({ id: 999, status: 'PENDING' });
      expect(mockBookingsService.create).toHaveBeenCalledWith(12, payload);

      const res2 = await request(app.getHttpServer())
        .post('/api/v1/bookings')
        .send(payload)
        .expect(201);
      expect(res2.body).toEqual({ id: 999, status: 'PENDING' });
      expect(mockBookingsService.create).toHaveBeenCalledTimes(2);
    });

    it('verifies PATCH /api/bookings/:id/pickup-point and /api/v1/bookings/:id/pickup-point delegation', async () => {
      const payload = { pickupLat: 15.12, pickupLng: 108.82, pickupAddress: 'New Pickup' };

      await request(app.getHttpServer())
        .patch('/api/bookings/101/pickup-point')
        .send(payload)
        .expect(200);
      expect(mockBookingsService.updatePickupPoint).toHaveBeenCalledWith(101, 12, payload);

      await request(app.getHttpServer())
        .patch('/api/v1/bookings/101/pickup-point')
        .send(payload)
        .expect(200);
      expect(mockBookingsService.updatePickupPoint).toHaveBeenCalledTimes(2);
    });

    it('verifies POST /api/bookings/:id/cancel and /api/v1/bookings/:id/cancel delegation', async () => {
      const payload = { reason: 'Schedule change' };

      await request(app.getHttpServer())
        .post('/api/bookings/101/cancel')
        .send(payload)
        .expect(201);
      expect(mockBookingsService.cancel).toHaveBeenCalledWith(101, 12, payload);

      await request(app.getHttpServer())
        .post('/api/v1/bookings/101/cancel')
        .send(payload)
        .expect(201);
      expect(mockBookingsService.cancel).toHaveBeenCalledTimes(2);
    });
  });

  // =========================================================================
  // SUITE 2: Stress-Testing TrackingGateway.handleDriverStopStatus
  // =========================================================================
  describe('2. TrackingGateway.handleDriverStopStatus Stress Tests', () => {
    let gateway: TrackingGateway;
    let mockTrackingService: any;
    let mockRealtimeEtaService: any;
    let mockPrisma: any;
    let mockJwtService: any;
    let mockConfigService: any;
    let broadcastEmissions: Record<string, Array<{ event: string; payload: any }>>;

    beforeEach(() => {
      broadcastEmissions = {};

      mockTrackingService = {
        updateDriverLocation: vi.fn(),
        getLatestLocation: vi.fn(),
      };

      mockRealtimeEtaService = {
        processDriverLocationUpdate: vi.fn(),
      };

      mockPrisma = {
        routeStop: {
          findUnique: vi.fn(),
        },
      };

      mockJwtService = {
        verifyAsync: vi.fn(),
      };

      mockConfigService = {
        get: vi.fn(),
      };

      gateway = new TrackingGateway(
        mockTrackingService,
        mockRealtimeEtaService,
        mockPrisma,
        mockJwtService,
        mockConfigService,
      );

      // Mock Socket.IO server broadcast
      (gateway as any).server = {
        to: vi.fn((room: string) => ({
          emit: vi.fn((event: string, payload: any) => {
            if (!broadcastEmissions[room]) {
              broadcastEmissions[room] = [];
            }
            broadcastEmissions[room].push({ event, payload });
          }),
        })),
      };
    });

    it('Scenario 1: Existing DROPOFF stop with bookingId returns actual stopType and bookingId', async () => {
      mockPrisma.routeStop.findUnique.mockResolvedValueOnce({
        id: 202,
        tripId: 1,
        stopType: 'DROPOFF',
        bookingId: 99,
        status: 'ARRIVED',
      });

      const client: any = {
        id: 'driver-sock-1',
        data: { user: { userId: 5, role: Role.DRIVER, driverId: 10 } },
        emit: vi.fn(),
      };

      const res = await gateway.handleDriverStopStatus(
        {
          tripId: 1,
          stopId: 202,
          status: 'ARRIVED',
          timestamp: '2026-11-09T07:15:00.000Z',
        } as any,
        client,
      );

      expect(res.ok).toBe(true);
      expect(res.tripId).toBe(1);
      expect(res.stopId).toBe(202);
      expect(res.stopType).toBe('DROPOFF');
      expect(res.bookingId).toBe(99);
      expect(res.status).toBe('ARRIVED');
      expect(res.timestamp).toBe('2026-11-09T07:15:00.000Z');

      // Verify broadcast to room trip:1
      const tripEmits = broadcastEmissions['trip:1'] || [];
      expect(tripEmits).toHaveLength(1);
      expect(tripEmits[0].event).toBe('stop:status');
      expect(tripEmits[0].payload.stopType).toBe('DROPOFF');
      expect(tripEmits[0].payload.bookingId).toBe(99);
      expect(tripEmits[0].payload.status).toBe('ARRIVED');
    });

    it('Scenario 2: Existing PICKUP stop returns actual stopType and bookingId', async () => {
      mockPrisma.routeStop.findUnique.mockResolvedValueOnce({
        id: 101,
        tripId: 1,
        stopType: 'PICKUP',
        bookingId: 77,
        status: 'COMPLETED',
      });

      const client: any = {
        id: 'driver-sock-2',
        data: { user: { userId: 5, role: Role.DRIVER, driverId: 10 } },
        emit: vi.fn(),
      };

      const res = await gateway.handleDriverStopStatus(
        {
          tripId: 1,
          stopId: 101,
          status: 'COMPLETED',
        } as any,
        client,
      );

      expect(res.ok).toBe(true);
      expect(res.stopType).toBe('PICKUP');
      expect(res.bookingId).toBe(77);
      expect(res.status).toBe('COMPLETED');
      expect(res.timestamp).toBeDefined();

      const tripEmits = broadcastEmissions['trip:1'] || [];
      expect(tripEmits[0].payload.bookingId).toBe(77);
      expect(tripEmits[0].payload.stopType).toBe('PICKUP');
    });

    it('Scenario 3: Non-existent stop ID (returns null from DB) falls back gracefully without crashing', async () => {
      mockPrisma.routeStop.findUnique.mockResolvedValueOnce(null);

      const client: any = {
        id: 'driver-sock-3',
        data: { user: { userId: 5, role: Role.DRIVER, driverId: 10 } },
        emit: vi.fn(),
      };

      const res = await gateway.handleDriverStopStatus(
        {
          tripId: 1,
          stopId: 999999,
          status: 'ARRIVED',
        } as any,
        client,
      );

      expect(res.ok).toBe(true);
      expect(res.stopId).toBe(999999);
      expect(res.stopType).toBe('PICKUP'); // Fallback default
      expect(res.bookingId).toBeUndefined(); // Fallback undefined

      // In broadcast payload, bookingId should be coalesced to null
      const tripEmits = broadcastEmissions['trip:1'] || [];
      expect(tripEmits).toHaveLength(1);
      expect(tripEmits[0].payload.bookingId).toBeNull();
      expect(tripEmits[0].payload.stopType).toBe('PICKUP');
    });

    it('Scenario 4: Prisma database error / timeout is caught and falls back gracefully', async () => {
      mockPrisma.routeStop.findUnique.mockRejectedValueOnce(
        new Error('Database connection lost: Connection pool timeout (ETIMEDOUT)'),
      );

      const client: any = {
        id: 'driver-sock-4',
        data: { user: { userId: 5, role: Role.DRIVER, driverId: 10 } },
        emit: vi.fn(),
      };

      const res = await gateway.handleDriverStopStatus(
        {
          tripId: 1,
          stopId: 505,
          status: 'ARRIVED',
        } as any,
        client,
      );

      // Must NOT reject/crash, returns graceful fallback
      expect(res.ok).toBe(true);
      expect(res.stopId).toBe(505);
      expect(res.stopType).toBe('PICKUP');
      expect(res.bookingId).toBeUndefined();

      const tripEmits = broadcastEmissions['trip:1'] || [];
      expect(tripEmits).toHaveLength(1);
      expect(tripEmits[0].payload.bookingId).toBeNull();
    });

    it('Scenario 5: Gateway instantiated without Prisma service (optional dependency is undefined)', async () => {
      const gatewayNoPrisma = new TrackingGateway(
        mockTrackingService,
        mockRealtimeEtaService,
        undefined, // prisma is undefined
        mockJwtService,
        mockConfigService,
      );
      (gatewayNoPrisma as any).server = (gateway as any).server;

      const client: any = {
        id: 'driver-sock-5',
        data: { user: { userId: 5, role: Role.DRIVER, driverId: 10 } },
        emit: vi.fn(),
      };

      const res = await gatewayNoPrisma.handleDriverStopStatus(
        {
          tripId: 2,
          stopId: 303,
          status: 'COMPLETED',
        } as any,
        client,
      );

      expect(res.ok).toBe(true);
      expect(res.stopId).toBe(303);
      expect(res.stopType).toBe('PICKUP');
      expect(res.bookingId).toBeUndefined();
    });

    it('Scenario 6: Forbidden non-driver client (PASSENGER) is rejected with error event', async () => {
      const client: any = {
        id: 'passenger-sock',
        data: { user: { userId: 99, role: Role.PASSENGER } },
        emit: vi.fn(),
      };

      const res = await gateway.handleDriverStopStatus(
        {
          tripId: 1,
          stopId: 101,
          status: 'COMPLETED',
        } as any,
        client,
      );

      expect(res.ok).toBe(false);
      expect(res.error).toBe('FORBIDDEN');
      expect(client.emit).toHaveBeenCalledWith('tracking:error', {
        code: 'FORBIDDEN',
        message: expect.stringContaining('Chỉ tài xế'),
      });
      // Ensure nothing was broadcasted
      expect(broadcastEmissions['trip:1']).toBeUndefined();
    });

    it('Scenario 7: String coercion for tripId and stopId handles numeric strings', async () => {
      mockPrisma.routeStop.findUnique.mockResolvedValueOnce({
        id: 42,
        tripId: 7,
        stopType: 'DROPOFF',
        bookingId: 88,
      });

      const client: any = {
        id: 'driver-sock-7',
        data: { user: { userId: 5, role: Role.ADMIN } }, // ADMIN is also allowed
        emit: vi.fn(),
      };

      const res = await gateway.handleDriverStopStatus(
        {
          tripId: '7' as any,
          stopId: '42' as any,
          status: 'ARRIVED',
        } as any,
        client,
      );

      expect(res.ok).toBe(true);
      expect(typeof res.tripId).toBe('number');
      expect(res.tripId).toBe(7);
      expect(typeof res.stopId).toBe('number');
      expect(res.stopId).toBe(42);
      expect(res.stopType).toBe('DROPOFF');
      expect(res.bookingId).toBe(88);
    });

    it('Scenario 8: ORIGIN and DESTINATION stops without bookingId resolve accurately', async () => {
      // ORIGIN stop
      mockPrisma.routeStop.findUnique.mockResolvedValueOnce({
        id: 1,
        tripId: 10,
        stopType: 'ORIGIN',
        bookingId: null,
      });

      const client: any = {
        id: 'driver-sock-8',
        data: { user: { userId: 5, role: Role.DRIVER } },
        emit: vi.fn(),
      };

      const resOrigin = await gateway.handleDriverStopStatus(
        {
          tripId: 10,
          stopId: 1,
          status: 'COMPLETED',
        } as any,
        client,
      );

      expect(resOrigin.ok).toBe(true);
      expect(resOrigin.stopType).toBe('ORIGIN');
      expect(resOrigin.bookingId).toBeNull();

      // DESTINATION stop
      mockPrisma.routeStop.findUnique.mockResolvedValueOnce({
        id: 99,
        tripId: 10,
        stopType: 'DESTINATION',
        bookingId: null,
      });

      const resDest = await gateway.handleDriverStopStatus(
        {
          tripId: 10,
          stopId: 99,
          status: 'ARRIVED',
        } as any,
        client,
      );

      expect(resDest.ok).toBe(true);
      expect(resDest.stopType).toBe('DESTINATION');
      expect(resDest.bookingId).toBeNull();
    });

    it('Scenario 9: Malformed stopId (NaN / non-numeric string) safely caught by try-catch fallback', async () => {
      mockPrisma.routeStop.findUnique.mockRejectedValueOnce(
        new Error('Prisma Client validation error: Invalid `prisma.routeStop.findUnique()` invocation. Expected Int, provided NaN.'),
      );

      const client: any = {
        id: 'driver-sock-9',
        data: { user: { userId: 5, role: Role.DRIVER } },
        emit: vi.fn(),
      };

      const res = await gateway.handleDriverStopStatus(
        {
          tripId: 1,
          stopId: 'not-a-number' as any,
          status: 'ARRIVED',
        } as any,
        client,
      );

      // Must not throw unhandled exception
      expect(res.ok).toBe(true);
      expect(res.stopType).toBe('PICKUP');
      expect(res.bookingId).toBeUndefined();
    });
  });
});
