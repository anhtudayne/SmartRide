import { describe, it, expect, beforeEach } from 'vitest';
import { EtaCalculatorService } from './eta-calculator.service.js';
import { Stop } from '../optimization/optimization.types.js';

describe('EtaCalculatorService (Sprint 4 - Task 4.1)', () => {
  let service: EtaCalculatorService;

  beforeEach(() => {
    service = new EtaCalculatorService();
  });

  const makeStop = (
    id: string,
    type: Stop['type'],
    phase: Stop['phase'],
    bookingId?: string,
    earliestSec?: number,
    serviceSec = type === 'ORIGIN' || type === 'DESTINATION' ? 0 : 120,
  ): Stop => ({
    id,
    lat: 15.12,
    lng: 108.79,
    type,
    phase,
    bookingId,
    seats: type === 'PICKUP' ? 1 : type === 'DROPOFF' ? -1 : 0,
    earliestSec,
    serviceSec,
  });

  describe('propagateEta', () => {
    it('should propagate ETA sequentially using T_{k+1} = max(e_{k+1}, T_k + s_k + tau_{k,k+1})', async () => {
      // Departure: 2026-11-10T08:00:00.000Z
      const departureTime = new Date('2026-11-10T08:00:00.000Z');

      const S = makeStop('S', 'ORIGIN', 'PICKUP_ZONE', undefined, undefined, 0);
      const P1 = makeStop('P_1', 'PICKUP', 'PICKUP_ZONE', 'B_1', undefined, 120);
      const P2 = makeStop('P_2', 'PICKUP', 'PICKUP_ZONE', 'B_2', undefined, 120);
      const D1 = makeStop('D_1', 'DROPOFF', 'DROPOFF_ZONE', 'B_1', undefined, 120);
      const D2 = makeStop('D_2', 'DROPOFF', 'DROPOFF_ZONE', 'B_2', undefined, 120);
      const B = makeStop('B', 'DESTINATION', 'DROPOFF_ZONE', undefined, undefined, 0);

      const orderedStops = [S, P1, P2, D1, D2, B];
      // Durations:
      // S -> P1: 300s (5m) => arrive P1 at +300s (08:05), depart P1 at +420s (08:07)
      // P1 -> P2: 480s (8m) => arrive P2 at +900s (08:15), depart P2 at +1020s (08:17)
      // P2 -> D1 (G->H highway): 3600s (60m) => arrive D1 at +4620s (09:17), depart D1 at +4740s (09:19)
      // D1 -> D2: 300s (5m) => arrive D2 at +5040s (09:24), depart D2 at +5160s (09:26)
      // D2 -> B: 240s (4m) => arrive B at +5400s (09:30)
      const legDurationsSec = [300, 480, 3600, 300, 240];

      const result = await service.propagateEta({
        orderedStops,
        departureTime,
        legDurationsSec,
        isFrozen: false,
      });

      expect(result.stopEtas).toHaveLength(6);
      expect(result.relativeArrivalsSec).toEqual([0, 300, 900, 4620, 5040, 5400]);
      expect(result.relativeDeparturesSec).toEqual([0, 420, 1020, 4740, 5160, 5400]);
      expect(result.totalDriverDurationSec).toBe(300 + 480 + 3600 + 300 + 240);
      expect(result.totalTripDurationSec).toBe(5400);
    });

    it('should respect earliest time window e_{v_{k+1}} when driver arrives early', async () => {
      const departureTime = new Date('2026-11-10T08:00:00.000Z');
      const S = makeStop('S', 'ORIGIN', 'PICKUP_ZONE', undefined, undefined, 0);
      // Passenger 1 earliest pickup is +600s (10 min after departure), but travel time is only 180s
      const P1 = makeStop('P_1', 'PICKUP', 'PICKUP_ZONE', 'B_1', 600, 120);
      const D1 = makeStop('D_1', 'DROPOFF', 'DROPOFF_ZONE', 'B_1', undefined, 120);
      const B = makeStop('B', 'DESTINATION', 'DROPOFF_ZONE', undefined, undefined, 0);

      const result = await service.propagateEta({
        orderedStops: [S, P1, D1, B],
        departureTime,
        legDurationsSec: [180, 1800, 300],
        isFrozen: false,
      });

      // Driver arrives at 180s but waits until earliestSec = 600s
      expect(result.relativeArrivalsSec[1]).toBe(600);
      expect(result.relativeDeparturesSec[1]).toBe(720); // 600 + 120s service
    });

    it('should compute ESTIMATED pickup window [ETA - 10m, ETA + 15m] before Freeze', async () => {
      const departureTime = new Date('2026-11-10T08:00:00.000Z');
      const S = makeStop('S', 'ORIGIN', 'PICKUP_ZONE', undefined, undefined, 0);
      const P1 = makeStop('P_1', 'PICKUP', 'PICKUP_ZONE', 'B_101', undefined, 120);
      const D1 = makeStop('D_1', 'DROPOFF', 'DROPOFF_ZONE', 'B_101', undefined, 120);
      const B = makeStop('B', 'DESTINATION', 'DROPOFF_ZONE', undefined, undefined, 0);

      const result = await service.propagateEta({
        orderedStops: [S, P1, D1, B],
        departureTime,
        legDurationsSec: [900, 3600, 300], // P1 at +15m (900s)
        isFrozen: false,
      });

      const b101 = result.bookingEtas.get('B_101');
      expect(b101).toBeDefined();
      expect(b101!.etaQuality).toBe('ESTIMATED');
      expect(b101!.promisedPickupTime).toBeNull();

      const expectedPickupMs = departureTime.getTime() + 900 * 1000;
      expect(b101!.estimatedPickupTime.getTime()).toBe(expectedPickupMs);
      expect(b101!.pickupWindowStart.getTime()).toBe(
        expectedPickupMs - 10 * 60 * 1000,
      );
      expect(b101!.pickupWindowEnd.getTime()).toBe(
        expectedPickupMs + 15 * 60 * 1000,
      );
    });

    it('should compute COMMITTED pickup window [ETA - 10m, ETA + 10m] and promisedPickupTime after Freeze', async () => {
      const departureTime = new Date('2026-11-10T08:00:00.000Z');
      const S = makeStop('S', 'ORIGIN', 'PICKUP_ZONE', undefined, undefined, 0);
      const P1 = makeStop('P_1', 'PICKUP', 'PICKUP_ZONE', 'B_101', undefined, 120);
      const D1 = makeStop('D_1', 'DROPOFF', 'DROPOFF_ZONE', 'B_101', undefined, 120);
      const B = makeStop('B', 'DESTINATION', 'DROPOFF_ZONE', undefined, undefined, 0);

      const result = await service.propagateEta({
        orderedStops: [S, P1, D1, B],
        departureTime,
        legDurationsSec: [900, 3600, 300],
        isFrozen: true,
      });

      const b101 = result.bookingEtas.get('B_101');
      expect(b101).toBeDefined();
      expect(b101!.etaQuality).toBe('COMMITTED');

      const expectedPickupMs = departureTime.getTime() + 900 * 1000;
      expect(b101!.promisedPickupTime?.getTime()).toBe(expectedPickupMs);
      expect(b101!.pickupWindowStart.getTime()).toBe(
        expectedPickupMs - 10 * 60 * 1000,
      );
      expect(b101!.pickupWindowEnd.getTime()).toBe(
        expectedPickupMs + 10 * 60 * 1000,
      );
    });

    it('should NOT add driver detour buffers (T_A, T_B) to direct passenger in-vehicle duration', async () => {
      // Direct trip Quảng Ngãi -> Đà Nẵng: 2 hours (7200s) on expressway
      const departureTime = new Date('2026-11-10T06:00:00.000Z');
      const S = makeStop('ORIGIN_1', 'ORIGIN', 'PICKUP_ZONE', undefined, undefined, 0);
      const P1 = makeStop('NEW_PICKUP', 'PICKUP', 'PICKUP_ZONE', 'NEW_BOOKING', undefined, 120);
      const D1 = makeStop('NEW_DROPOFF', 'DROPOFF', 'DROPOFF_ZONE', 'NEW_BOOKING', undefined, 120);
      const B = makeStop('DEST_1', 'DESTINATION', 'DROPOFF_ZONE', undefined, undefined, 0);

      const orderedStops = [S, P1, D1, B];
      // Leg durations: S->P1: 60s, P1->D1 (direct expressway): 7200s (120m), D1->B: 60s
      const legDurationsSec = [60, 7200, 60];

      const result = await service.propagateEta({
        orderedStops,
        departureTime,
        legDurationsSec,
        isFrozen: false,
      });

      const bookingEta = result.bookingEtas.get('NEW_BOOKING');
      expect(bookingEta).toBeDefined();

      // In-vehicle duration = dropoff arrival - pickup arrival = 120s (pickup service) + 7200s (expressway) = 7320s (~122 min)
      // Strictly around 2 hours (~122 min), NOT 4 hours (242 min) and NOT inflated by T_A/T_B buffers (15-20 min each)
      expect(bookingEta!.inVehicleDurationMin).toBeGreaterThanOrEqual(115);
      expect(bookingEta!.inVehicleDurationMin).toBeLessThanOrEqual(130);
      expect(bookingEta!.inVehicleDurationMin).toBeLessThan(150); // strictly < 150 min
    });
  });

  describe('estimateLegDurationSec (Piecewise Model)', () => {
    it('should estimate expressway leg (~125km) at 80 km/h with 1.15 detour factor (between 5400s and 7200s, NOT > 14000s)', () => {
      const from = { lat: 15.12, lng: 108.79 }; // Quảng Ngãi
      const to = { lat: 16.06, lng: 108.22 }; // Đà Nẵng

      const durationSec = service.estimateLegDurationSec(from, to);

      expect(durationSec).toBeGreaterThanOrEqual(5400); // >= 1.5h
      expect(durationSec).toBeLessThanOrEqual(7200); // <= 2.0h
      expect(durationSec).toBeLessThan(150 * 60); // < 150 min
      expect(durationSec).not.toBeGreaterThan(14000); // NOT 4 hours
    });

    it('should estimate urban leg (<= 15km) at 35 km/h with 1.3 detour factor', () => {
      const from = { lat: 15.12, lng: 108.79 };
      const to = { lat: 15.16, lng: 108.81 }; // ~5 km

      const durationSec = service.estimateLegDurationSec(from, to);

      expect(durationSec).toBeGreaterThanOrEqual(60);
      expect(durationSec).toBeLessThan(900); // < 15 min
    });
  });
});
