import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DriversService } from './drivers.service.js';

describe('DriversService — Completion Rate Normalization', () => {
  let service: DriversService;
  let mockPrisma: any;
  let mockPayos: any;

  beforeEach(() => {
    mockPrisma = {
      driver: {
        findUnique: vi.fn(),
      },
      review: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    mockPayos = {};
    service = new DriversService(mockPrisma, mockPayos);
  });

  const makeDriverMock = (stats: {
    completionRate?: number | null;
    totalTrips?: number;
    cancellationCount?: number;
  }) => ({
    id: 1,
    userId: 10,
    user: {
      id: 10,
      fullname: 'Nguyễn Văn Tài',
      avatarUrl: null,
      gender: 'MALE',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      account: { phone: '0901234567', email: 'driver@smartride.vn' },
    },
    statistics: {
      totalTrips: stats.totalTrips ?? 20,
      totalPassengers: 45,
      totalDistanceKm: 1200,
      completionRate: stats.completionRate,
      cancellationCount: stats.cancellationCount ?? 0,
    },
    vehicles: [],
    documents: [],
    trips: [],
    wallet: null,
    operatingRoutes: [],
  });

  it('multiplies decimal completionRate by 100 before rounding in getDriverPublicProfile (0.98 -> 98)', async () => {
    mockPrisma.driver.findUnique.mockResolvedValue(
      makeDriverMock({ completionRate: 0.98, totalTrips: 50, cancellationCount: 1 }),
    );

    const profile = await service.getDriverPublicProfile(1);
    expect(profile.statistics.completionRate).toBe(98);
  });

  it('rounds decimal completionRate accurately (0.955 -> 96, 1.0 -> 100)', async () => {
    mockPrisma.driver.findUnique.mockResolvedValueOnce(
      makeDriverMock({ completionRate: 0.955, totalTrips: 20, cancellationCount: 1 }),
    );
    const p1 = await service.getDriverPublicProfile(1);
    expect(p1.statistics.completionRate).toBe(96);

    mockPrisma.driver.findUnique.mockResolvedValueOnce(
      makeDriverMock({ completionRate: 1, totalTrips: 10, cancellationCount: 0 }),
    );
    const p2 = await service.getDriverPublicProfile(1);
    expect(p2.statistics.completionRate).toBe(100);
  });

  it('preserves percentage-scale completionRate (> 1) safely without multiplying again (95 -> 95, 100 -> 100)', async () => {
    mockPrisma.driver.findUnique.mockResolvedValueOnce(
      makeDriverMock({ completionRate: 95, totalTrips: 19, cancellationCount: 1 }),
    );
    const p1 = await service.getDriverPublicProfile(1);
    expect(p1.statistics.completionRate).toBe(95);

    mockPrisma.driver.findUnique.mockResolvedValueOnce(
      makeDriverMock({ completionRate: 100, totalTrips: 10, cancellationCount: 0 }),
    );
    const p2 = await service.getDriverPublicProfile(1);
    expect(p2.statistics.completionRate).toBe(100);
  });

  it('defaults brand-new driver (0 trips, 0 cancellations, rate=0) to 100%, but returns 0% when driver only has cancellations', async () => {
    mockPrisma.driver.findUnique.mockResolvedValueOnce(
      makeDriverMock({ completionRate: 0, totalTrips: 0, cancellationCount: 0 }),
    );
    const newDriver = await service.getDriverPublicProfile(1);
    expect(newDriver.statistics.completionRate).toBe(100);

    mockPrisma.driver.findUnique.mockResolvedValueOnce(
      makeDriverMock({ completionRate: 0, totalTrips: 0, cancellationCount: 2 }),
    );
    const cancelledOnly = await service.getDriverPublicProfile(1);
    expect(cancelledOnly.statistics.completionRate).toBe(0);
  });

  it('also returns normalized completionRate in getDriverProfile (0.97 -> 97)', async () => {
    mockPrisma.driver.findUnique.mockResolvedValue(
      makeDriverMock({ completionRate: 0.97, totalTrips: 32, cancellationCount: 1 }),
    );

    const profile = await service.getDriverProfile(10);
    expect(profile.statistics.completionRate).toBe(97);
  });
});
