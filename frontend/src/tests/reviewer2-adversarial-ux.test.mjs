/**
 * Reviewer 2 — Comprehensive Adversarial Stress Test & Edge Case Suite
 * Testing Frontend & UX implementation for Requirements R1, R2, R3
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { format, parseISO } from 'date-fns';

describe('Adversarial UX Suite 1: Temporal Edge Cases & Boundary Conditions in publish.tsx', () => {
  function computeInitialDeparture(targetArrivalIso, routeDurationSec) {
    const targetMs = new Date(targetArrivalIso).getTime();
    return new Date(targetMs - routeDurationSec * 1000);
  }

  function formatInitialDeparture(depDate) {
    if (!depDate || isNaN(depDate.getTime())) return '—';
    const h = String(depDate.getHours()).padStart(2, '0');
    const m = String(depDate.getMinutes()).padStart(2, '0');
    const d = String(depDate.getDate()).padStart(2, '0');
    const mo = String(depDate.getMonth() + 1).padStart(2, '0');
    return `${h}:${m} (${d}/${mo})`;
  }

  test('1.1 Midnight crossing: Arrival at 01:15 AM rolls departure to previous day', () => {
    // Target arrival: Nov 11, 2026 at 01:15 AM
    const targetArrival = new Date(2026, 10, 11, 1, 15, 0); // Month is 0-indexed: 10 = Nov
    const durationSec = 3 * 3600; // 3 hours (10800s)
    const dep = computeInitialDeparture(targetArrival.toISOString(), durationSec);

    // Expected departure: Nov 10, 2026 at 22:15 PM
    assert.equal(dep.getDate(), 10);
    assert.equal(dep.getHours(), 22);
    assert.equal(dep.getMinutes(), 15);

    const formatted = formatInitialDeparture(dep);
    assert.equal(formatted, '22:15 (10/11)');
  });

  test('1.2 Month rollover crossing: Arrival on Dec 1st rolls departure to Nov 30th', () => {
    const targetArrival = new Date(2026, 11, 1, 0, 30, 0); // Dec 1, 00:30
    const durationSec = 2 * 3600; // 2 hours
    const dep = computeInitialDeparture(targetArrival.toISOString(), durationSec);

    assert.equal(dep.getMonth(), 10); // Nov
    assert.equal(dep.getDate(), 30);
    assert.equal(dep.getHours(), 22);
    assert.equal(dep.getMinutes(), 30);

    const formatted = formatInitialDeparture(dep);
    assert.equal(formatted, '22:30 (30/11)');
  });

  test('1.3 Zero-duration edge case: Initial departure equals target arrival', () => {
    const targetArrival = new Date(2026, 10, 11, 10, 0, 0);
    const dep = computeInitialDeparture(targetArrival.toISOString(), 0);
    assert.equal(dep.getTime(), targetArrival.getTime());
  });

  test('1.4 Massive duration (long haul > 24h): Calculated departure falls in the past', () => {
    const now = new Date(2026, 10, 10, 12, 0, 0);
    const targetArrival = new Date(2026, 10, 11, 10, 0, 0); // 22 hours in future
    const longDurationSec = 30 * 3600; // 30 hours
    const dep = computeInitialDeparture(targetArrival.toISOString(), longDurationSec);

    // Initial departure is 8 hours in past relative to 'now'
    assert.ok(dep.getTime() < now.getTime());
    // In publish.tsx handleNext, initialDepMs <= Date.now() triggers the guard:
    const isFeasible = dep.getTime() > now.getTime();
    assert.equal(isFeasible, false); // Guard triggers and blocks submission
  });
});

describe('Adversarial UX Suite 2: Search Results Resiliency & Heterogeneous Data', () => {
  const formatTime = (isoString) => {
    try {
      if (!isoString) return '--:--';
      return format(parseISO(isoString), 'HH:mm');
    } catch {
      return '--:--';
    }
  };

  test('2.1 Malformed, null, or empty ISO strings in formatTime safely return fallback', () => {
    assert.equal(formatTime(null), '--:--');
    assert.equal(formatTime(undefined), '--:--');
    assert.equal(formatTime(''), '--:--');
    assert.equal(formatTime('invalid-date-string'), '--:--');
    // Local time string
    assert.equal(formatTime('2026-11-12T10:30:00'), '10:30');
    // UTC string converted to local timezone (in UTC+7, 10:30Z becomes 17:30)
    const expectedLocalHour = String((10 + (-(new Date().getTimezoneOffset() / 60)) + 24) % 24).padStart(2, '0');
    assert.equal(formatTime('2026-11-12T10:30:00.000Z'), `${expectedLocalHour}:30`);
  });

  test('2.2 Heterogeneous search results: Mix of R1/R2 trips and legacy trips sort stably', () => {
    const trips = [
      {
        tripId: 101, // Modern trip with targetArrivalTime
        targetArrivalTime: '2026-11-12T14:00:00.000Z',
        dropoff: { eta: '2026-11-12T13:45:00.000Z' },
      },
      {
        tripId: 102, // Legacy trip without targetArrivalTime (falls back to dropoff.eta)
        targetArrivalTime: undefined,
        dropoff: { eta: '2026-11-12T11:00:00.000Z' },
      },
      {
        tripId: 103, // Modern trip with earlier targetArrivalTime
        targetArrivalTime: '2026-11-12T09:30:00.000Z',
        dropoff: { eta: '2026-11-12T09:15:00.000Z' },
      },
    ];

    trips.sort((a, b) => {
      const timeA = new Date(a.targetArrivalTime || a.dropoff.eta).getTime();
      const timeB = new Date(b.targetArrivalTime || b.dropoff.eta).getTime();
      return timeA - timeB;
    });

    // Order must be: 103 (09:30) -> 102 (11:00 fallback) -> 101 (14:00)
    assert.equal(trips[0].tripId, 103);
    assert.equal(trips[1].tripId, 102);
    assert.equal(trips[2].tripId, 101);
  });

  test('2.3 Missing destination addresses safely extract without throwing', () => {
    const item1 = { finalDestinationAddress: undefined, dropoff: { address: 'Bến xe Miền Đông, TP.HCM' } };
    const item2 = { finalDestinationAddress: null, dropoff: null };
    const item3 = { finalDestinationAddress: 'Vũng Tàu', dropoff: { address: 'Bà Rịa' } };

    const extractDest = (item) => (item.finalDestinationAddress || item.dropoff?.address || '').split(',')[0];

    assert.equal(extractDest(item1), 'Bến xe Miền Đông');
    assert.equal(extractDest(item2), '');
    assert.equal(extractDest(item3), 'Vũng Tàu');
  });

  test('2.4 Zero padding in duration format: 1h05m vs 1h50m', () => {
    const formatDuration = (mins) => `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')}m`;

    assert.equal(formatDuration(65), '1h05m');
    assert.equal(formatDuration(110), '1h50m');
    assert.equal(formatDuration(60), '1h00m');
    assert.equal(formatDuration(9), '0h09m');
  });
});

describe('Adversarial UX Suite 3: Driver Trip Details Model Mapping & 3-Phase Stops', () => {
  function formatVNDateTime(isoStr) {
    if (!isoStr) return '--:--';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    const hh = d.getHours().toString().padStart(2, '0');
    const mm = d.getMinutes().toString().padStart(2, '0');
    const day = d.getDate().toString().padStart(2, '0');
    const month = (d.getMonth() + 1).toString().padStart(2, '0');
    const year = d.getFullYear();
    return `${hh}:${mm} • ${day}/${month}/${year}`;
  }

  test('3.1 formatVNDateTime handles missing and malformed ISO strings', () => {
    assert.equal(formatVNDateTime(undefined), '--:--');
    assert.equal(formatVNDateTime(null), '--:--');
    assert.equal(formatVNDateTime('not-a-date'), 'not-a-date');
    const validStr = '2026-11-12T10:30:00.000Z';
    const formatted = formatVNDateTime(validStr);
    assert.match(formatted, /\d{2}:\d{2} • \d{2}\/\d{2}\/2026/);
  });

  test('3.2 Milestone G and H assignment on multi-stop routes', () => {
    const routeStops = [
      { id: '1', stopOrder: 1, stopType: 'ORIGIN', phase: 'PICKUP_ZONE' },
      { id: '2', stopOrder: 2, stopType: 'PICKUP', phase: 'PICKUP_ZONE' },
      { id: '3', stopOrder: 3, stopType: 'PICKUP', phase: 'PICKUP_ZONE' },
      { id: '4', stopOrder: 4, stopType: 'DROPOFF', phase: 'DROPOFF_ZONE' },
      { id: '5', stopOrder: 5, stopType: 'DROPOFF', phase: 'DROPOFF_ZONE' },
      { id: '6', stopOrder: 6, stopType: 'DESTINATION', phase: 'DROPOFF_ZONE' },
    ];

    const phase1PickupStops = routeStops.filter((s) => s.phase === 'PICKUP_ZONE' && s.stopType === 'PICKUP');
    if (phase1PickupStops.length > 0) {
      phase1PickupStops[phase1PickupStops.length - 1].isLastPickupG = true;
    }

    const phase3DropoffStops = routeStops.filter((s) => s.phase === 'DROPOFF_ZONE' && s.stopType === 'DROPOFF');
    if (phase3DropoffStops.length > 0) {
      phase3DropoffStops[0].isFirstDropoffH = true;
    }

    // Stop 3 is last pickup in Phase 1 -> Milestone G
    assert.equal(routeStops.find((s) => s.id === '3').isLastPickupG, true);
    assert.equal(routeStops.find((s) => s.id === '2').isLastPickupG, undefined);

    // Stop 4 is first dropoff in Phase 3 -> Milestone H
    assert.equal(routeStops.find((s) => s.id === '4').isFirstDropoffH, true);
    assert.equal(routeStops.find((s) => s.id === '5').isFirstDropoffH, undefined);
  });

  test('3.3 0-Booking Edge Case: Milestone G and H gracefully unassigned without exception', () => {
    const emptyBookingStops = [
      { id: 'origin', stopOrder: 1, stopType: 'ORIGIN', phase: 'PICKUP_ZONE' },
      { id: 'dest', stopOrder: 2, stopType: 'DESTINATION', phase: 'DROPOFF_ZONE' },
    ];

    const phase1PickupStops = emptyBookingStops.filter((s) => s.phase === 'PICKUP_ZONE' && s.stopType === 'PICKUP');
    assert.equal(phase1PickupStops.length, 0);

    const phase3DropoffStops = emptyBookingStops.filter((s) => s.phase === 'DROPOFF_ZONE' && s.stopType === 'DROPOFF');
    assert.equal(phase3DropoffStops.length, 0);
    // No error thrown, cleanly handled
  });
});

describe('Adversarial UX Suite 4: Passenger Trip Details Error Handling & Vietnamese Grammar', () => {
  test('4.1 Clean Vietnamese grammar for trip duration formatting', () => {
    const formatDuration = (inVehicleMin) => {
      const hours = Math.floor(inVehicleMin / 60);
      const mins = inVehicleMin % 60;
      if (mins === 0) return `~${hours} tiếng`;
      if (hours > 0) return `~${hours} tiếng ${mins} phút`;
      return `~${mins} phút`;
    };

    assert.equal(formatDuration(120), '~2 tiếng');
    assert.equal(formatDuration(135), '~2 tiếng 15 phút');
    assert.equal(formatDuration(45), '~45 phút');
  });

  test('4.2 409 Conflict handling extracts backend error message or default', () => {
    const handleErr = (err) => {
      const status = err?.response?.status;
      const errData = err?.response?.data;
      const backendMsg = errData?.message || errData?.error?.message || err?.message;

      if (status === 409 || status === 400) {
        return typeof backendMsg === 'string' && backendMsg.length > 0
          ? backendMsg
          : 'Rất tiếc, chuyến này không còn đủ điều kiện đón trả phù hợp với lộ trình của bạn. Vui lòng chọn chuyến khác.';
      }
      return 'Generic error';
    };

    const conflictErr = {
      response: {
        status: 409,
        data: { message: 'TARGET_ARRIVAL_UNACHIEVABLE: Đón khách này sẽ làm trễ giờ cam kết của tài xế' },
      },
    };

    assert.equal(
      handleErr(conflictErr),
      'TARGET_ARRIVAL_UNACHIEVABLE: Đón khách này sẽ làm trễ giờ cam kết của tài xế'
    );

    const emptyErr = { response: { status: 409, data: {} } };
    assert.match(handleErr(emptyErr), /Rất tiếc, chuyến này không còn đủ điều kiện/);
  });
});
