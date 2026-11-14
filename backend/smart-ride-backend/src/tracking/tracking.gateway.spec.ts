import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Role } from '@prisma/client';
import { TrackingGateway } from './tracking.gateway';

describe('TrackingGateway & Privacy Isolation (Sprint 6 Task 6.1)', () => {
  let gateway: TrackingGateway;
  let mockTrackingService: any;
  let mockRealtimeEta: any;
  let mockPrisma: any;
  let mockJwtService: any;
  let roomEmissions: Record<string, Array<{ event: string; payload: any }>>;

  beforeEach(() => {
    roomEmissions = {};

    mockTrackingService = {
      updateDriverLocation: vi.fn().mockResolvedValue(undefined),
      getLatestLocation: vi.fn().mockResolvedValue(null),
    };

    mockRealtimeEta = {
      processDriverLocationUpdate: vi.fn().mockResolvedValue({
        tripId: 10,
        activeStopId: 1,
        tier: 'TIER_2_MID',
        calledExternalApi: false,
        discardedStale: false,
        autoTransitionedApproaching: false,
        passengerUpdates: [
          {
            tripId: 10,
            passengerId: 501,
            targetBookingId: 101,
            targetStopId: 1,
            targetStopType: 'PICKUP',
            stopOrder: 1,
            etaMin: 4,
            durationSec: 240,
            distanceM: 1500,
            progressPercent: 50,
            isApproaching: false,
            tier: 'TIER_2_MID',
            promisedPickupTime: '2026-11-08T00:00:00.000Z',
            pickupWindowStart: '2026-11-07T23:50:00.000Z',
            pickupWindowEnd: '2026-11-08T00:10:00.000Z',
            timestamp: '2026-11-08T00:00:00.000Z',
          },
          {
            tripId: 10,
            passengerId: 502,
            targetBookingId: 102,
            targetStopId: 2,
            targetStopType: 'PICKUP',
            stopOrder: 2,
            etaMin: 10,
            durationSec: 600,
            distanceM: 3500,
            progressPercent: 5,
            isApproaching: false,
            tier: 'TIER_1_FAR',
            promisedPickupTime: '2026-11-08T00:15:00.000Z',
            pickupWindowStart: '2026-11-08T00:05:00.000Z',
            pickupWindowEnd: '2026-11-08T00:25:00.000Z',
            timestamp: '2026-11-08T00:00:00.000Z',
          },
        ],
      }),
    };

    mockPrisma = {
      trip: {
        findUnique: vi.fn().mockResolvedValue({
          id: 10,
          driverId: 20,
        }),
      },
      driver: {
        findUnique: vi.fn().mockResolvedValue({
          id: 20,
          userId: 100,
        }),
      },
    };

    mockJwtService = {
      verifyAsync: vi.fn().mockResolvedValue({
        sub: 100,
        role: Role.DRIVER,
        driverId: 20,
      }),
    };

    gateway = new TrackingGateway(
      mockTrackingService,
      mockRealtimeEta,
      mockPrisma,
      mockJwtService,
    );

    (gateway as any).server = {
      to: vi.fn((room: string) => ({
        emit: vi.fn((event: string, payload: any) => {
          if (!roomEmissions[room]) roomEmissions[room] = [];
          roomEmissions[room].push({ event, payload });
        }),
      })),
    };
  });

  it('authenticates socket handshake with JWT and disconnects unauthenticated sockets', async () => {
    const validClient: any = {
      id: 'sock-1',
      handshake: { auth: { token: 'Bearer valid-jwt' }, headers: {}, query: {} },
      data: {},
      join: vi.fn(),
      emit: vi.fn(),
      disconnect: vi.fn(),
    };

    const ok = await gateway.handleConnection(validClient);
    expect(ok).toBe(true);
    expect(validClient.data.user.userId).toBe(100);
    expect(validClient.join).toHaveBeenCalledWith('passenger:user:100');
    expect(validClient.disconnect).not.toHaveBeenCalled();

    const invalidClient: any = {
      id: 'sock-2',
      handshake: { auth: {}, headers: {}, query: {} },
      data: {},
      join: vi.fn(),
      emit: vi.fn(),
      disconnect: vi.fn(),
    };
    const rejected = await gateway.handleConnection(invalidClient);
    expect(rejected).toBe(false);
    expect(invalidClient.disconnect).toHaveBeenCalledWith(true);
  });

  it('partitions rooms into 4 tiers and enforces strict privacy on eta:update', async () => {
    const driverClient: any = {
      id: 'sock-driver',
      data: { user: { userId: 100, role: Role.DRIVER, driverId: 20 } },
      join: vi.fn(),
      emit: vi.fn(),
    };

    const subRes = await gateway.handleSubscribe(
      { tripId: 10 } as any,
      driverClient,
    );
    expect(subRes.ok).toBe(true);
    expect(driverClient.join).toHaveBeenCalledWith('trip:10');
    expect(driverClient.join).toHaveBeenCalledWith('driver:trip:10');

    await gateway.handleDriverLocation(
      {
        tripId: 10,
        lat: 10.76,
        lng: 106.66,
        speed: 45,
        heading: 180,
      },
      driverClient,
    );

    // Public trip room ONLY gets driver:location, NEVER eta:update
    const publicTripEvents = roomEmissions['trip:10'] ?? [];
    expect(publicTripEvents.some((e) => e.event === 'driver:location')).toBe(
      true,
    );
    expect(publicTripEvents.some((e) => e.event === 'eta:update')).toBe(false);

    // Passenger 1 room ONLY gets Passenger 1's ETA, never Passenger 2's ETA
    const p1Events = roomEmissions['passenger:user:501'] ?? [];
    expect(p1Events).toHaveLength(1);
    expect(p1Events[0].event).toBe('eta:update');
    expect(p1Events[0].payload.passengerId).toBe(501);

    // Passenger 2 room ONLY gets Passenger 2's ETA
    const p2Events = roomEmissions['passenger:user:502'] ?? [];
    expect(p2Events).toHaveLength(1);
    expect(p2Events[0].event).toBe('eta:update');
    expect(p2Events[0].payload.passengerId).toBe(502);
  });
});
