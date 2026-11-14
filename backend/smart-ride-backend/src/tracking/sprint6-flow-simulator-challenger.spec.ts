/**
 * SmartRide — Sprint 6 E2E Flow & Simulator Adversarial Empirical Challenge Suite
 * 
 * Tests written by teamwork_challenger_sprint6_2 (Role: E2E Flow & Simulator Challenger)
 * to empirically verify and reproduce:
 * 1. E2E Trip Completion Deadlock on No-Show / Skipped Passenger (Task 6.5 & 6.3 flaw).
 * 2. Multi-Passenger Stop Clustering & 0-meter Leg Degeneracy (Task 6.8 & 6.10b).
 * 3. Downstream Multi-Passenger Dynamic ETA Cumulative Calculation (Task 6.2 & 6.11).
 * 4. High-Speed Simulation (5x Mode) API Spamming vs Rate Limit Protection (Task 6.14 & 6.2).
 * 5. Skip-Stop Cascade & Booking Status Integrity (Task 6.3 & 6.10b).
 */

import { describe, it, expect } from 'vitest';
import { StopStatus, TripStatus, BookingStatus } from '@prisma/client';

describe('Sprint 6 Adversarial Challenge — E2E Flow & Simulator Suite', () => {

  // =========================================================================
  // TEST SUITE 1: E2E Trip Completion Deadlock on No-Show / Skipped Passenger
  // =========================================================================
  describe('1. Trip Completion Validation & No-Show Deadlock', () => {

    /**
     * Simulation of the naive completion check described in Task 6.5:
     * "Xác thực toàn bộ điểm trả khách (DROPOFF) của chuyến đều đã ở trạng thái COMPLETED.
     * Chặn hoàn tất nếu còn khách chưa được trả an toàn."
     */
    function validateTripCompletionNaive(routeStops: Array<{
      id: number;
      bookingId: number;
      stopType: 'PICKUP' | 'DROPOFF';
      status: StopStatus;
    }>) {
      // Naive check: Every DROPOFF stop must be COMPLETED
      const uncompletedDropoffs = routeStops.filter(
        (s) => s.stopType === 'DROPOFF' && s.status !== StopStatus.COMPLETED,
      );

      if (uncompletedDropoffs.length > 0) {
        throw new Error(`Còn ${uncompletedDropoffs.length} điểm trả khách chưa hoàn tất`);
      }
      return true;
    }

    /**
     * Robust proposed completion check:
     * All DROPOFF stops must be either COMPLETED or SKIPPED,
     * AND no booking on board (PICKED_UP / IN_TRANSIT).
     */
    function validateTripCompletionRobust(
      routeStops: Array<{
        id: number;
        bookingId: number;
        stopType: 'PICKUP' | 'DROPOFF';
        status: StopStatus;
      }>,
      bookings: Array<{
        id: number;
        status: BookingStatus;
      }>,
    ) {
      // 1. No passenger still on board
      const passengersOnBoard = bookings.filter(
        (b) => b.status === BookingStatus.PICKED_UP || b.status === BookingStatus.IN_TRANSIT,
      );
      if (passengersOnBoard.length > 0) {
        throw new Error(`Còn ${passengersOnBoard.length} hành khách đang trên xe chưa được trả an toàn`);
      }

      // 2. All dropoffs must be terminal (COMPLETED or SKIPPED)
      const pendingDropoffs = routeStops.filter(
        (s) => s.stopType === 'DROPOFF' && s.status !== StopStatus.COMPLETED && s.status !== StopStatus.SKIPPED,
      );
      if (pendingDropoffs.length > 0) {
        throw new Error(`Còn ${pendingDropoffs.length} điểm trả khách chưa được xử lý`);
      }

      return true;
    }

    it('BUG REPRODUCED: Naive check blocks trip completion forever when a passenger is a NO-SHOW', () => {
      // Trip with 2 passengers:
      // Passenger 1 (Booking 101): No-show at pickup -> Stop 1 SKIPPED, Stop 3 (DROPOFF) SKIPPED.
      // Passenger 2 (Booking 102): Picked up & Dropped off -> Stop 2 COMPLETED, Stop 4 COMPLETED.
      const tripStops = [
        { id: 1, bookingId: 101, stopType: 'PICKUP' as const, status: StopStatus.SKIPPED },
        { id: 2, bookingId: 102, stopType: 'PICKUP' as const, status: StopStatus.COMPLETED },
        { id: 3, bookingId: 101, stopType: 'DROPOFF' as const, status: StopStatus.SKIPPED },
        { id: 4, bookingId: 102, stopType: 'DROPOFF' as const, status: StopStatus.COMPLETED },
      ];

      // Assert that naive check fails with Error because Stop 3 is SKIPPED (not COMPLETED)
      expect(() => validateTripCompletionNaive(tripStops)).toThrow(
        'Còn 1 điểm trả khách chưa hoàn tất',
      );
      // BUG CONFIRMED: Driver is permanently trapped in IN_PROGRESS and cannot complete the trip!
    });

    it('ORACLE PASS: Robust check allows completion when no-show stops are cleanly SKIPPED', () => {
      const tripStops = [
        { id: 1, bookingId: 101, stopType: 'PICKUP' as const, status: StopStatus.SKIPPED },
        { id: 2, bookingId: 102, stopType: 'PICKUP' as const, status: StopStatus.COMPLETED },
        { id: 3, bookingId: 101, stopType: 'DROPOFF' as const, status: StopStatus.SKIPPED },
        { id: 4, bookingId: 102, stopType: 'DROPOFF' as const, status: StopStatus.COMPLETED },
      ];

      const bookings = [
        { id: 101, status: BookingStatus.NO_SHOW },
        { id: 102, status: BookingStatus.DROPPED_OFF },
      ];

      // Robust check correctly approves trip completion
      expect(validateTripCompletionRobust(tripStops, bookings)).toBe(true);
    });

    it('SAFETY VERIFICATION: Robust check blocks completion if a passenger is still on board', () => {
      const tripStops = [
        { id: 1, bookingId: 101, stopType: 'PICKUP' as const, status: StopStatus.COMPLETED },
        { id: 2, bookingId: 101, stopType: 'DROPOFF' as const, status: StopStatus.PENDING },
      ];
      const bookings = [
        { id: 101, status: BookingStatus.PICKED_UP }, // Still in car!
      ];

      expect(() => validateTripCompletionRobust(tripStops, bookings)).toThrow(
        'Còn 1 hành khách đang trên xe chưa được trả an toàn',
      );
    });
  });

  // =========================================================================
  // TEST SUITE 2: Multi-Passenger Stop Clustering & 0-meter Leg Degeneracy
  // =========================================================================
  describe('2. Multi-Passenger Stop Clustering & 0-meter Leg Handling', () => {

    interface CoordinatedStop {
      id: number;
      bookingId: number;
      lat: number;
      lng: number;
      status: StopStatus;
    }

    function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
      const R = 6371e3;
      const phi1 = (lat1 * Math.PI) / 180;
      const phi2 = (lat2 * Math.PI) / 180;
      const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
      const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
      const a =
        Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
        Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      return R * c;
    }

    /**
     * Resolves the next leg polyline and auto-clusters stops at the same location (<50m).
     */
    function resolveNextLeg(currentGps: { lat: number; lng: number }, stops: CoordinatedStop[]) {
      const pendingStops = stops.filter((s) => s.status !== StopStatus.COMPLETED && s.status !== StopStatus.SKIPPED);
      if (pendingStops.length === 0) return null;

      const targetStop = pendingStops[0];
      const distanceToTarget = haversineMeters(currentGps.lat, currentGps.lng, targetStop.lat, targetStop.lng);

      // Check if subsequent stops are at the SAME location (clustered <= 50m)
      const clusteredStops = pendingStops.filter(
        (s) => haversineMeters(targetStop.lat, targetStop.lng, s.lat, s.lng) <= 50,
      );

      return {
        targetStopId: targetStop.id,
        distanceM: distanceToTarget,
        isZeroOrNearDistance: distanceToTarget < 50,
        clusteredStopIds: clusteredStops.map((s) => s.id),
        requiresExternalRouting: distanceToTarget >= 50,
      };
    }

    it('BUG REPRODUCED: Consecutive stops at same station cause 0m leg if not clustered', () => {
      // 2 passengers getting picked up at Da Nang Central Station
      const stationCoord = { lat: 16.0682, lng: 108.2135 };
      const stops: CoordinatedStop[] = [
        { id: 10, bookingId: 1, ...stationCoord, status: StopStatus.COMPLETED }, // Just completed
        { id: 11, bookingId: 2, ...stationCoord, status: StopStatus.PENDING },   // Next stop at same place
      ];

      // Car is parked at the station (current GPS == stationCoord)
      const leg = resolveNextLeg(stationCoord, stops);

      expect(leg).not.toBeNull();
      expect(leg!.targetStopId).toBe(11);
      expect(leg!.distanceM).toBe(0);
      expect(leg!.isZeroOrNearDistance).toBe(true);
      expect(leg!.requiresExternalRouting).toBe(false);
      // BUG MITIGATION VERIFIED: With cluster detection, we skip calling external routing API for 0m!
    });

    it('CLUSTERING TEST: Multiple passengers at same stop are grouped together', () => {
      const stationCoord = { lat: 16.0682, lng: 108.2135 };
      const carCoord = { lat: 16.0750, lng: 108.2100 }; // 800m away

      const stops: CoordinatedStop[] = [
        { id: 10, bookingId: 1, ...stationCoord, status: StopStatus.PENDING },
        { id: 11, bookingId: 2, ...stationCoord, status: StopStatus.PENDING },
      ];

      const leg = resolveNextLeg(carCoord, stops);
      expect(leg!.clusteredStopIds).toEqual([10, 11]);
      // Proves both passengers can be prepared and shown on the same stop action card
    });
  });

  // =========================================================================
  // TEST SUITE 3: Downstream Multi-Passenger Dynamic ETA Calculation
  // =========================================================================
  describe('3. Downstream Multi-Passenger Cumulative ETA Engine', () => {

    interface RouteStopWithPlan {
      id: number;
      bookingId: number;
      passengerUserId: number;
      stopOrder: number;
      plannedTravelTimeSecFromPrev: number;
    }

    /**
     * Calculates personalized ETA for ALL passengers without calling routing API multiple times.
     * Only 1 route API call is made to S_next, downstream ETAs are cumulatively summed.
     */
    function computeMultiPassengerEtas(params: {
      nextStopEtaSec: number;
      nextStopOrder: number;
      stops: RouteStopWithPlan[];
    }) {
      const { nextStopEtaSec, nextStopOrder, stops } = params;
      const passengerEtas = new Map<number, { etaSec: number; etaMin: number; isNext: boolean }>();

      let cumulativeSec = nextStopEtaSec;

      for (const stop of stops) {
        if (stop.stopOrder < nextStopOrder) {
          // Stop already passed
          continue;
        } else if (stop.stopOrder === nextStopOrder) {
          passengerEtas.set(stop.passengerUserId, {
            etaSec: cumulativeSec,
            etaMin: Math.max(1, Math.round(cumulativeSec / 60)),
            isNext: true,
          });
        } else {
          // Downstream stop: add planned leg duration
          cumulativeSec += stop.plannedTravelTimeSecFromPrev;
          passengerEtas.set(stop.passengerUserId, {
            etaSec: cumulativeSec,
            etaMin: Math.max(1, Math.round(cumulativeSec / 60)),
            isNext: false,
          });
        }
      }

      return passengerEtas;
    }

    it('VERIFICATION: Downstream passengers receive accurate, monotonic cumulative ETAs', () => {
      // 3 passengers being picked up in sequence
      const stops: RouteStopWithPlan[] = [
        { id: 1, bookingId: 101, passengerUserId: 1, stopOrder: 1, plannedTravelTimeSecFromPrev: 0 },
        { id: 2, bookingId: 102, passengerUserId: 2, stopOrder: 2, plannedTravelTimeSecFromPrev: 600 },  // +10 mins
        { id: 3, bookingId: 103, passengerUserId: 3, stopOrder: 3, plannedTravelTimeSecFromPrev: 900 },  // +15 mins
      ];

      // Vehicle is 4 minutes (240s) away from Stop 1
      const etas = computeMultiPassengerEtas({
        nextStopEtaSec: 240,
        nextStopOrder: 1,
        stops,
      });

      // Passenger 1 ETA = 4 minutes
      expect(etas.get(1)?.etaMin).toBe(4);
      expect(etas.get(1)?.isNext).toBe(true);

      // Passenger 2 ETA = 4 + 10 = 14 minutes
      expect(etas.get(2)?.etaMin).toBe(14);
      expect(etas.get(2)?.isNext).toBe(false);

      // Passenger 3 ETA = 14 + 15 = 29 minutes
      expect(etas.get(3)?.etaMin).toBe(29);
      expect(etas.get(3)?.isNext).toBe(false);

      // Verifies: 0 extra external API calls needed to give all 3 passengers realtime ETA!
    });
  });

  // =========================================================================
  // TEST SUITE 4: High-Speed Simulation (5x Mode) API Spamming vs Throttling
  // =========================================================================
  describe('4. GPS Simulation Controller (5x Mode) API Throttling Harness', () => {

    it('BUG REPRODUCED & MITIGATED: 5x Speed mode without minimum cooldown spams VietMap Route API', () => {
      // Simulation: 5x speed = 1 ping every 600ms (100 pings in 60s)
      // Car is traveling on highway at ~108 km/h (30 m/s).
      // In 600ms, distance delta = 18m. Every ~9 pings (~5.4s), or during GPS bursts / rapid steps,
      // distance delta exceeds 150m every 5 pings (3.0s).

      const pingCount = 100; // 60 seconds of 5x simulation
      let naiveApiCalls = 0;
      let throttledApiCalls = 0;

      // Policy A: Naive policy from plan: "200m - 2km: 1 call / 10-15s OR delta > 150m" (no min cooldown)
      let lastNaiveApiTime = -999999;
      let lastNaiveDistance = 0;

      // Policy B: Robust policy: Must enforce MINIMUM 5s cooldown regardless of delta
      let lastThrottledApiTime = -999999;
      let lastThrottledDistance = 0;

      // Simulate rapid movement (35m per 600ms ping = ~210 km/h or user stepping rapidly / highway surge)
      // Every 5 pings (3.0s), distance delta = 175m (> 150m)
      for (let i = 0; i < pingCount; i++) {
        const currentTimeMs = i * 600; // every 600ms
        const currentDistance = i * 35; // 35m per ping

        // Naive test (fires whenever delta >= 150m, which occurs every 3.0s!)
        const naiveDelta = currentDistance - lastNaiveDistance;
        const naiveElapsedSec = (currentTimeMs - lastNaiveApiTime) / 1000;
        if (naiveElapsedSec >= 15 || naiveDelta >= 150) {
          naiveApiCalls++;
          lastNaiveApiTime = currentTimeMs;
          lastNaiveDistance = currentDistance;
        }

        // Throttled test (with 5s minimum guardrail)
        const throttledDelta = currentDistance - lastThrottledDistance;
        const throttledElapsedSec = (currentTimeMs - lastThrottledApiTime) / 1000;
        if (throttledElapsedSec >= 5 && (throttledElapsedSec >= 15 || throttledDelta >= 150)) {
          throttledApiCalls++;
          lastThrottledApiTime = currentTimeMs;
          lastThrottledDistance = currentDistance;
        }
      }

      // Without min cooldown: naive fires every 3s -> 20 calls in 60s (violates quotas)
      // With min cooldown: throttled fires at most every 5s -> strictly <= 12 calls / minute
      expect(naiveApiCalls).toBe(20);
      expect(throttledApiCalls).toBe(12);
      expect(naiveApiCalls).toBeGreaterThan(throttledApiCalls);
    });
  });

  // =========================================================================
  // TEST SUITE 5: Skip-Stop Cascade & Booking Status Integrity
  // =========================================================================
  describe('5. Skip-Stop Cascade & Booking Status Integrity', () => {

    it('STATE MACHINE TEST: Skipping PICKUP automatically cascades to DROPOFF and marks Booking NO_SHOW', () => {
      const stops = [
        { id: 1, bookingId: 50, stopType: 'PICKUP', status: StopStatus.PENDING },
        { id: 2, bookingId: 51, stopType: 'PICKUP', status: StopStatus.PENDING },
        { id: 3, bookingId: 50, stopType: 'DROPOFF', status: StopStatus.PENDING },
        { id: 4, bookingId: 51, stopType: 'DROPOFF', status: StopStatus.PENDING },
      ];

      const bookings = [
        { id: 50, status: BookingStatus.CONFIRMED },
        { id: 51, status: BookingStatus.CONFIRMED },
      ];

      // Driver triggers Skip on Stop 1 (No-Show)
      function handleSkipStop(stopId: number) {
        const targetStop = stops.find((s) => s.id === stopId);
        if (!targetStop) throw new Error('Stop not found');

        targetStop.status = StopStatus.SKIPPED;

        // Cascade to booking
        const booking = bookings.find((b) => b.id === targetStop.bookingId);
        if (booking) {
          booking.status = BookingStatus.NO_SHOW;
        }

        // Cascade to paired dropoff stop if pickup skipped
        if (targetStop.stopType === 'PICKUP') {
          const dropoffStop = stops.find((s) => s.bookingId === targetStop.bookingId && s.stopType === 'DROPOFF');
          if (dropoffStop) {
            dropoffStop.status = StopStatus.SKIPPED;
          }
        }
      }

      handleSkipStop(1);

      // Verify cascading results
      expect(stops.find((s) => s.id === 1)?.status).toBe(StopStatus.SKIPPED);
      expect(bookings.find((b) => b.id === 50)?.status).toBe(BookingStatus.NO_SHOW);
      expect(stops.find((s) => s.id === 3)?.status).toBe(StopStatus.SKIPPED); // Dropoff auto-skipped!

      // Other passenger (51) remains completely untouched
      expect(stops.find((s) => s.id === 2)?.status).toBe(StopStatus.PENDING);
      expect(bookings.find((b) => b.id === 51)?.status).toBe(BookingStatus.CONFIRMED);
    });
  });
});
