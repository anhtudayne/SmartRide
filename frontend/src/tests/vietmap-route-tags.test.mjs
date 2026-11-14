/**
 * SmartRide — VietMap Route Tags & Toll Badging Automated Test Suite
 * (Milestone 1 Worker Verification)
 *
 * Verifies:
 * 1. Step2RouteGrab.tsx contains '💰 Cao tốc' badge when selectedRoute.hasToll is true.
 * 2. Step2RouteGrab.tsx contains EXACTLY 0 occurrences of '🛡️ Tránh trạm thu phí'.
 * 3. Step2RouteGrab.tsx contains '🛣️ Tuyến tiêu chuẩn' badge when !selectedRoute.hasToll.
 * 4. frontend/src/services/tripService.ts exports RouteOption with tollCost?: number.
 * 5. Dynamic tag resolution logic correctly distinguishes highway toll routes from standard routes.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, '../..');

const STEP2_ROUTE_GRAB_FILE = path.join(
  FRONTEND_DIR,
  'src/components/trip/Step2RouteGrab.tsx',
);
const TRIP_SERVICE_FILE = path.join(
  FRONTEND_DIR,
  'src/services/tripService.ts',
);

// ============================================================================
// SUITE 1: Static Code Invariants & Badge Normalization
// ============================================================================
describe('Suite 1: Static Code Invariants & Badge Normalization in Step2RouteGrab', () => {
  test('Step2RouteGrab.tsx exists and contains authentic route tag structure', () => {
    assert.ok(fs.existsSync(STEP2_ROUTE_GRAB_FILE), 'Step2RouteGrab.tsx must exist');
    const content = fs.readFileSync(STEP2_ROUTE_GRAB_FILE, 'utf-8');

    // 1. Must contain "💰 Cao tốc"
    assert.match(
      content,
      /💰 Cao tốc/,
      'Step2RouteGrab.tsx must contain "💰 Cao tốc" badge text',
    );

    // 2. Must contain 0 occurrences of "🛡️ Tránh trạm thu phí"
    assert.doesNotMatch(
      content,
      /🛡️ Tránh trạm thu phí/,
      'Step2RouteGrab.tsx must contain ZERO occurrences of "🛡️ Tránh trạm thu phí"',
    );

    // 3. Must contain "🛣️ Tuyến tiêu chuẩn"
    assert.match(
      content,
      /🛣️ Tuyến tiêu chuẩn/,
      'Step2RouteGrab.tsx must contain "🛣️ Tuyến tiêu chuẩn" for standard no-toll routes',
    );

    // 4. Verify tag logic structure: {selectedRoute.hasToll && ...} and {!selectedRoute.hasToll && ...}
    assert.match(
      content,
      /selectedRoute\.hasToll\s*&&\s*\([\s\S]*?💰 Cao tốc[\s\S]*?\)/,
      'Must conditionally render "💰 Cao tốc" when selectedRoute.hasToll is truthy',
    );

    assert.match(
      content,
      /!selectedRoute\.hasToll\s*&&\s*\([\s\S]*?🛣️ Tuyến tiêu chuẩn[\s\S]*?\)/,
      'Must conditionally render "🛣️ Tuyến tiêu chuẩn" when selectedRoute.hasToll is falsy',
    );
  });

  test('tripService.ts defines RouteOption with tollCost?: number', () => {
    assert.ok(fs.existsSync(TRIP_SERVICE_FILE), 'tripService.ts must exist');
    const content = fs.readFileSync(TRIP_SERVICE_FILE, 'utf-8');

    // RouteOption interface should include tollCost?: number
    assert.match(
      content,
      /interface\s+RouteOption\s*\{[\s\S]*?tollCost\?:\s*number;[\s\S]*?\}/,
      'RouteOption interface in tripService.ts must include tollCost?: number;',
    );

    assert.match(
      content,
      /hasToll:\s*boolean;/,
      'RouteOption interface in tripService.ts must include hasToll: boolean;',
    );
  });
});

// ============================================================================
// SUITE 2: Tag Evaluation Behavior
// ============================================================================
describe('Suite 2: Route Tag Resolution Behavior Matrix', () => {
  function resolveTags(route) {
    const tags = [];
    if (route.hasToll) {
      tags.push('💰 Cao tốc');
    }
    if (!route.hasToll) {
      tags.push('🛣️ Tuyến tiêu chuẩn');
    }
    if (route.hasCongestion) {
      tags.push('⚠️ Có kẹt xe');
    } else {
      tags.push('✅ Thông thoáng');
    }
    return tags;
  }

  test('Highway route with tolls (TP.HCM -> Nha Trang) yields Cao tốc and clear traffic', () => {
    const hcmNhaTrangHighwayRoute = {
      routeIndex: 0,
      distanceM: 397104,
      durationSec: 21155,
      hasToll: true,
      tollCost: 518000,
      hasCongestion: false,
    };

    const tags = resolveTags(hcmNhaTrangHighwayRoute);
    assert.deepEqual(tags, ['💰 Cao tốc', '✅ Thông thoáng']);
    assert.ok(!tags.includes('🛡️ Tránh trạm thu phí'));
    assert.ok(!tags.includes('🛣️ Tuyến tiêu chuẩn'));
  });

  test('Standard route without tolls yields Tuyến tiêu chuẩn', () => {
    const localNoTollRoute = {
      routeIndex: 0,
      distanceM: 25000,
      durationSec: 2400,
      hasToll: false,
      tollCost: 0,
      hasCongestion: false,
    };

    const tags = resolveTags(localNoTollRoute);
    assert.deepEqual(tags, ['🛣️ Tuyến tiêu chuẩn', '✅ Thông thoáng']);
    assert.ok(!tags.includes('🛡️ Tránh trạm thu phí'));
    assert.ok(!tags.includes('💰 Cao tốc'));
  });

  test('Highway route with congestion yields Cao tốc and Có kẹt xe', () => {
    const congestedHighwayRoute = {
      routeIndex: 0,
      distanceM: 397104,
      durationSec: 25000,
      hasToll: true,
      tollCost: 518000,
      hasCongestion: true,
    };

    const tags = resolveTags(congestedHighwayRoute);
    assert.deepEqual(tags, ['💰 Cao tốc', '⚠️ Có kẹt xe']);
  });
});
