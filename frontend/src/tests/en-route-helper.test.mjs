import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Transpile TypeScript utility on the fly so Node built-in test runner executes exact production code
const helperPath = path.resolve(
  import.meta.dirname,
  '../utils/enRouteHelper.ts',
);
const helperSource = fs.readFileSync(helperPath, 'utf8');
const transpiled = ts.transpileModule(helperSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;

const helperExports = {};
const fn = new Function('exports', transpiled);
fn(helperExports);
const {
  parseEnRouteAddress,
  getServiceModeSummary,
  formatHoldRemainingLabel,
  formatWalkDistance,
  sanitizePersonName,
} = helperExports;

describe('Frontend enRouteHelper — All 4 Pickup×Dropoff Combinations & Address Parsing', () => {
  test('parses new Gas Station EN_ROUTE format cleanly without duplicate parentheses (for Driver & Passenger)', () => {
    const raw =
      'Cửa hàng Xăng dầu Petrolimex Số 12 — QL51, Bà Rịa (Đón dọc tuyến • khách tự di chuyển ~1.2km)';
    const forPassenger = parseEnRouteAddress(raw, {
      mode: 'EN_ROUTE',
      forDriver: false,
    });
    assert.equal(
      forPassenger.cleanAddress,
      'Cửa hàng Xăng dầu Petrolimex Số 12 — QL51, Bà Rịa',
    );
    assert.equal(forPassenger.walkNote, 'Bạn tự di chuyển ~1.2 km');
    assert.equal(forPassenger.walkMeters, 1200);
    assert.equal(forPassenger.isEnRoute, true);
    assert.equal(forPassenger.isGasStation, true);

    const forDriver = parseEnRouteAddress(raw, {
      mode: 'EN_ROUTE',
      forDriver: true,
    });
    assert.equal(forDriver.walkNote, 'Khách tự di chuyển ~1.2 km');
  });

  test('parses EN_ROUTE dropoff Gas Station & legacy projection formats cleanly', () => {
    const dropoffGas =
      'Trạm Xăng Dầu Vạn Lợi — Quốc Lộ 1A, Bình Chánh (Trả dọc tuyến • khách tự di chuyển ~650m)';
    const parsedDrop = parseEnRouteAddress(dropoffGas, {
      mode: 'EN_ROUTE',
      forDriver: true,
    });
    assert.equal(
      parsedDrop.cleanAddress,
      'Trạm Xăng Dầu Vạn Lợi — Quốc Lộ 1A, Bình Chánh',
    );
    assert.equal(parsedDrop.walkNote, 'Khách tự di chuyển ~650m');
    assert.equal(parsedDrop.isGasStation, true);

    const legacy =
      'Điểm đón trên tuyến (Khách tự di chuyển ~4644m): 123 Quốc Lộ 1A, Tam Kỳ';
    const parsedLegacy = parseEnRouteAddress(legacy, { forDriver: true });
    assert.equal(parsedLegacy.cleanAddress, '123 Quốc Lộ 1A, Tam Kỳ');
    assert.equal(parsedLegacy.walkNote, 'Khách tự di chuyển ~4.6 km');
    assert.equal(parsedLegacy.isEnRoute, true);
  });

  test('getServiceModeSummary returns accurate labels for ALL 4 combinations', () => {
    // 1. D2D + D2D
    const c1 = getServiceModeSummary('DOOR_TO_DOOR', 'DOOR_TO_DOOR');
    assert.equal(c1.isFullDoorToDoor, true);
    assert.equal(c1.detailLabel, 'Đón trả tận nơi');

    // 2. EN_ROUTE + D2D
    const c2 = getServiceModeSummary('EN_ROUTE', 'DOOR_TO_DOOR');
    assert.equal(c2.isFullDoorToDoor, false);
    assert.equal(c2.shortLabel, 'Đón dọc tuyến');
    assert.equal(c2.detailLabel, 'Đón dọc tuyến • Trả tận nơi');

    // 3. D2D + EN_ROUTE
    const c3 = getServiceModeSummary('DOOR_TO_DOOR', 'EN_ROUTE');
    assert.equal(c3.isFullDoorToDoor, false);
    assert.equal(c3.shortLabel, 'Trả dọc tuyến');
    assert.equal(c3.detailLabel, 'Đón tận nơi • Trả dọc tuyến');

    // 4. EN_ROUTE + EN_ROUTE
    const c4 = getServiceModeSummary('EN_ROUTE', 'EN_ROUTE');
    assert.equal(c4.isFullDoorToDoor, false);
    assert.equal(c4.shortLabel, 'Đón & trả dọc tuyến');
    assert.equal(c4.detailLabel, 'Đón & trả dọc tuyến');
  });

  test('formatHoldRemainingLabel and formatWalkDistance work accurately', () => {
    const now = Date.now();
    const created3MinAgo = new Date(now - 3 * 60 * 1000).toISOString();
    assert.equal(formatHoldRemainingLabel(created3MinAgo, 10, now), 'Giữ chỗ còn 7p');

    const expired = new Date(now - 11 * 60 * 1000).toISOString();
    assert.equal(formatHoldRemainingLabel(expired, 10, now), 'Sắp hết hạn giữ chỗ');

    assert.equal(formatWalkDistance(1250), '~1.3 km');
    assert.equal(formatWalkDistance(18500), '~18.5 km');
    assert.equal(formatWalkDistance(20000), '~20 km');
    assert.equal(formatWalkDistance(450), '~450m');

    const longEnRoute =
      'Cửa hàng Xăng dầu Petrolimex Số 18 — QL1A, Núi Thành (Đón dọc tuyến • khách tự di chuyển ~18.5km)';
    const parsedLong = parseEnRouteAddress(longEnRoute, {
      mode: 'EN_ROUTE',
      forDriver: false,
    });
    assert.equal(parsedLong.walkMeters, 18500);
    assert.equal(parsedLong.walkNote, 'Bạn tự di chuyển ~18.5 km');
    assert.equal(parsedLong.isGasStation, true);

    assert.equal(
      sanitizePersonName('Phạm Minh Đức (Tài xế Sprint 6)', 'Tài xế SmartRide'),
      'Phạm Minh Đức',
    );
    assert.equal(
      sanitizePersonName('Nguyễn Văn A (Tài xế)', 'Tài xế SmartRide'),
      'Nguyễn Văn A',
    );
  });
});
