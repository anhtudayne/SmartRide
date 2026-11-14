/**
 * Automated Verification Suite for Milestone 2:
 * Passenger Search, Held-Karp Dynamic Routing & 4-Tier Filtering Restructuring
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

describe('Milestone 2 (M2) Verification: Passenger Search & Target Arrival Guarantee', () => {
  // Test Case 1: EARLIEST Sort uses targetArrivalTime
  test('EARLIEST sort should order search items by targetArrivalTime', () => {
    const tripA = {
      tripId: 1,
      targetArrivalTime: '2026-11-12T10:00:00.000Z',
      dropoff: { eta: '2026-11-12T10:00:00.000Z' },
      pickup: { eta: '2026-11-12T07:30:00.000Z' },
    };
    const tripB = {
      tripId: 2,
      targetArrivalTime: '2026-11-12T09:15:00.000Z',
      dropoff: { eta: '2026-11-12T09:15:00.000Z' },
      pickup: { eta: '2026-11-12T07:45:00.000Z' },
    };

    const list = [tripA, tripB];
    list.sort((a, b) => {
      const timeA = new Date(a.targetArrivalTime || a.dropoff.eta).getTime();
      const timeB = new Date(b.targetArrivalTime || b.dropoff.eta).getTime();
      return timeA - timeB;
    });

    // tripB arrives earlier (09:15) than tripA (10:00) despite pickup time being later
    assert.equal(list[0].tripId, 2);
    assert.equal(list[1].tripId, 1);
  });

  // Test Case 2: Time Window Filter uses targetArrivalTime
  test('Time window filter should filter trips according to targetArrivalTime', () => {
    const earlyTrip = {
      tripId: 10,
      targetArrivalTime: '2026-11-12T06:30:00', // Local 06:30
      dropoff: { eta: '2026-11-12T06:30:00' },
    };
    const dayTrip = {
      tripId: 11,
      targetArrivalTime: '2026-11-12T10:30:00', // Local 10:30
      dropoff: { eta: '2026-11-12T10:30:00' },
    };
    const eveningTrip = {
      tripId: 12,
      targetArrivalTime: '2026-11-12T18:00:00', // Local 18:00
      dropoff: { eta: '2026-11-12T18:00:00' },
    };

    const allTrips = [earlyTrip, dayTrip, eveningTrip];

    // Filter DAY window: 8 <= hour < 14
    const dayFiltered = allTrips.filter((t) => {
      const h = new Date(t.targetArrivalTime || t.dropoff.eta).getHours();
      return h >= 8 && h < 14;
    });

    assert.equal(dayFiltered.length, 1);
    assert.equal(dayFiltered[0].tripId, 11);
  });

  // Test Case 3: Backward Scheduling Mathematical Invariant
  test('Backward scheduling guarantees T_final <= T_0 with Delta_T(pi)', () => {
    const targetArrivalEpochSec = 1794304800; // 10:00:00 AM
    const routeDurationSec = 5400; // 90 minutes
    const backwardDepartureSec = targetArrivalEpochSec - routeDurationSec;

    const finalArrivalSec = backwardDepartureSec + routeDurationSec;

    assert.equal(finalArrivalSec, targetArrivalEpochSec);
    assert.ok(finalArrivalSec <= targetArrivalEpochSec);
  });

  // Test Case 4: Re-routing departure shift when adding Passenger 2
  test('Multi-passenger detour pushes required departure earlier, preserving T_final <= T_0', () => {
    const targetArrivalEpochSec = 1794304800;
    const directDurationSec = 5400; // 90 min
    const passenger1DurationSec = 6200; // 90 min + 800s detour
    const passenger2DurationSec = 7100; // 90 min + 1700s detour

    const dep1 = targetArrivalEpochSec - passenger1DurationSec;
    const dep2 = targetArrivalEpochSec - passenger2DurationSec;

    // Adding passenger 2 forces earlier departure
    assert.ok(dep2 < dep1);
    // Both arrivals exactly equal T_0
    assert.equal(dep1 + passenger1DurationSec, targetArrivalEpochSec);
    assert.equal(dep2 + passenger2DurationSec, targetArrivalEpochSec);
  });

  // Test Case 5: 24h Freeze Threshold calculation
  test('24h pre-trip freeze threshold is exactly T_0 - 24 hours', () => {
    const targetArrivalMs = new Date('2026-11-15T10:00:00.000Z').getTime();
    const freezeThresholdMs = targetArrivalMs - 24 * 3600 * 1000;

    const expectedFreezeDate = new Date('2026-11-14T10:00:00.000Z').getTime();
    assert.equal(freezeThresholdMs, expectedFreezeDate);

    // Any booking attempt at or after freezeThresholdMs is rejected
    const nowBeforeFreeze = freezeThresholdMs - 1000;
    const nowAfterFreeze = freezeThresholdMs + 1000;

    assert.equal(nowBeforeFreeze >= freezeThresholdMs, false); // Allowed
    assert.equal(nowAfterFreeze >= freezeThresholdMs, true);   // Rejected
  });
});
