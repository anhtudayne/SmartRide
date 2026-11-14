import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { LocationLoggerService } from './location-logger.service';

describe('LocationLoggerService (Sprint 6 Task 6.6)', () => {
  let service: LocationLoggerService;
  let mockPrisma: any;

  beforeEach(() => {
    vi.useFakeTimers();
    mockPrisma = {
      locationHistory: {
        createMany: vi.fn().mockResolvedValue({ count: 6 }),
      },
    };
    service = new LocationLoggerService(mockPrisma);
  });

  afterEach(async () => {
    await service.onModuleDestroy();
    vi.useRealTimers();
  });

  it('buffers up to 5 points without hitting DB, then flushes at 6th point (BATCH_THRESHOLD = 6)', async () => {
    for (let i = 1; i <= 5; i++) {
      await service.recordPoint({
        tripId: 101,
        lat: 10.76 + i * 0.001,
        lng: 106.66 + i * 0.001,
        speed: 45,
        heading: 90,
      });
    }

    expect(mockPrisma.locationHistory.createMany).not.toHaveBeenCalled();
    expect(service.getBufferedCount(101)).toBe(5);

    await service.recordPoint({
      tripId: 101,
      lat: 10.766,
      lng: 106.666,
      speed: 50,
      heading: 95,
    });

    expect(mockPrisma.locationHistory.createMany).toHaveBeenCalledTimes(1);
    const callArg = mockPrisma.locationHistory.createMany.mock.calls[0][0];
    expect(callArg.data).toHaveLength(6);
    expect(service.getBufferedCount(101)).toBe(0);
  });

  it('flushes buffered points periodically after 30 seconds even if below threshold', async () => {
    service.onModuleInit();

    await service.recordPoint({
      tripId: 102,
      lat: 15.12,
      lng: 108.79,
      speed: 60,
      heading: 0,
    });
    expect(service.getBufferedCount(102)).toBe(1);

    await vi.advanceTimersByTimeAsync(30_000);

    expect(mockPrisma.locationHistory.createMany).toHaveBeenCalledTimes(1);
    expect(service.getBufferedCount(102)).toBe(0);
  });

  it('performs Atomic Drain so new points arriving during async DB write are not lost', async () => {
    let resolveDbWrite!: (val: any) => void;
    mockPrisma.locationHistory.createMany.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDbWrite = resolve;
        }),
    );

    await service.recordPoint({
      tripId: 103,
      lat: 10.1,
      lng: 106.1,
    });

    const flushPromise = service.flush(103);

    // Buffer should already be drained to 0 before DB promise resolves
    expect(service.getBufferedCount(103)).toBe(0);

    // Record another point while createMany is still in-flight
    await service.recordPoint({
      tripId: 103,
      lat: 10.2,
      lng: 106.2,
    });
    expect(service.getBufferedCount(103)).toBe(1);

    resolveDbWrite({ count: 1 });
    await flushPromise;

    // The newly recorded point must still be intact in buffer
    expect(service.getBufferedCount(103)).toBe(1);
  });

  it('catches DB errors gracefully without crashing the caller', async () => {
    mockPrisma.locationHistory.createMany.mockRejectedValueOnce(
      new Error('DB connection lost'),
    );

    await service.recordPoint({
      tripId: 104,
      lat: 10.5,
      lng: 106.5,
    });

    const flushed = await service.flush(104);
    expect(flushed).toBe(0);
  });
});
