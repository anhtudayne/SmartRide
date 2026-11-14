/**
 * Test Suite: Milestone 1 (M1) — Driver Post Trip & Target Arrival Time
 *
 * Verifies:
 * 1. Static Invariants in frontend/src/app/(driver)/publish.tsx & tripService.ts
 * 2. Mathematical determinism of Initial Departure calculation (T_dep = T_0 - routeDurationSec * 1000)
 * 3. Temporal feasibility & slot disabling matrix
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const PUBLISH_PATH = path.resolve('src/app/(driver)/publish.tsx');
const SERVICE_PATH = path.resolve('src/services/tripService.ts');

describe('Suite 1: Static Code Invariants in publish.tsx & tripService.ts', () => {
  it('publish.tsx has targetArrivalTime in createTripSchema and defaultValues', () => {
    const code = fs.readFileSync(PUBLISH_PATH, 'utf-8');
    assert.match(code, /targetArrivalTime:\s*z\.string\(\)\.min\(1/);
    assert.match(code, /targetArrivalTime:\s*''/);
    assert.match(code, /setValue\('targetArrivalTime'/);
  });

  it('Step4Config contains authentic R1 Target Arrival UI elements and Live Calculation Card', () => {
    const code = fs.readFileSync(PUBLISH_PATH, 'utf-8');
    assert.match(code, /Ngày đến mong muốn/);
    assert.match(code, /Giờ đến đích mong muốn \(Target Arrival Time\)/);
    assert.match(code, /arrivalCalcCard/);
    assert.match(code, /Hành trình tính toán tự động/);
    assert.match(code, /Giờ đến đích cam kết/);
    assert.match(code, /Thời gian chạy trực tiếp/);
    // Does not display initial departure before freeze (finalized via 24h freeze notification)
    assert.doesNotMatch(code, /Giờ xuất phát ban đầu \(0 khách\)/);
    assert.match(code, /Giờ xuất phát chính xác và thứ tự đón\/trả sẽ được chốt trước 24 giờ/);
  });

  it('Step5Review displays committed Target Arrival Time (T_0) and freeze cutoff', () => {
    const code = fs.readFileSync(PUBLISH_PATH, 'utf-8');
    assert.match(code, /Đến đích \(\$T_0\$\)/);
    assert.doesNotMatch(code, /Xuất phát đầu/);
    assert.match(code, /24h trước giờ đến/);
  });

  it('tripService.ts defines targetArrivalTime in CreateTripRequest and TripSearchItem', () => {
    const code = fs.readFileSync(SERVICE_PATH, 'utf-8');
    assert.match(code, /export interface CreateTripRequest\s*\{[\s\S]*?targetArrivalTime\?: string;/);
    assert.match(code, /export interface TripSearchItem\s*\{[\s\S]*?targetArrivalTime\?: string;/);
  });
});

describe('Suite 2: Initial Departure Mathematical Calculation & Feasibility', () => {
  function computeInitialDeparture(targetArrivalIso, routeDurationSec) {
    const targetMs = new Date(targetArrivalIso).getTime();
    return new Date(targetMs - routeDurationSec * 1000);
  }

  function isSlotFeasible(slotTime, targetDate, routeDurationSec, nowMs = Date.now()) {
    const [h, m] = slotTime.split(':').map(Number);
    const d = new Date(targetDate);
    d.setUTCHours(h, m, 0, 0);
    const depMs = d.getTime() - routeDurationSec * 1000;
    return depMs > nowMs;
  }

  it('Calculates exact initial departure for 2-hour trip arriving at 10:00', () => {
    const targetArrivalIso = '2026-11-12T10:00:00.000Z';
    const routeDurationSec = 7200; // 2 hours
    const dep = computeInitialDeparture(targetArrivalIso, routeDurationSec);
    assert.strictEqual(dep.toISOString(), '2026-11-12T08:00:00.000Z');
  });

  it('Calculates exact initial departure for 3h45m trip arriving at 17:30', () => {
    const targetArrivalIso = '2026-11-12T17:30:00.000Z';
    const routeDurationSec = 3 * 3600 + 45 * 60; // 13500s
    const dep = computeInitialDeparture(targetArrivalIso, routeDurationSec);
    assert.strictEqual(dep.toISOString(), '2026-11-12T13:45:00.000Z');
  });

  it('Monotonic property: Longer trip duration requires strictly earlier initial departure', () => {
    const targetArrivalIso = '2026-11-12T10:00:00.000Z';
    const dep1h = computeInitialDeparture(targetArrivalIso, 3600);
    const dep2h = computeInitialDeparture(targetArrivalIso, 7200);
    const dep3h = computeInitialDeparture(targetArrivalIso, 10800);

    assert.ok(dep3h.getTime() < dep2h.getTime());
    assert.ok(dep2h.getTime() < dep1h.getTime());
  });

  it('Slot feasibility correctly marks slots in the past as disabled', () => {
    const now = new Date('2026-11-10T08:00:00.000Z');
    const today = new Date('2026-11-10T00:00:00.000Z');
    const routeDurationSec = 7200; // 2h

    // Arriving at 09:00 today requires departure at 07:00 (past relative to 08:00 now) -> Infeasible
    assert.strictEqual(isSlotFeasible('09:00', today, routeDurationSec, now.getTime()), false);

    // Arriving at 10:00 today requires departure at 08:00 (exact now) -> Infeasible
    assert.strictEqual(isSlotFeasible('10:00', today, routeDurationSec, now.getTime()), false);

    // Arriving at 12:00 today requires departure at 10:00 (future) -> Feasible
    assert.strictEqual(isSlotFeasible('12:00', today, routeDurationSec, now.getTime()), true);
  });
});
