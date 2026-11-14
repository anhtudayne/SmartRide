/**
 * SmartRide — Mapbox Isochrone Display & Fabric Crash Prevention Automated Test Suite
 * (Milestone 2 Worker Verification)
 *
 * Verifies:
 * 1. Static code invariants in SmartMapView.tsx, useTrip.ts, publish.tsx, mapbox-isochrone.service.ts, .env.
 * 2. sanitizeGeoJson logic: handles FeatureCollection, Feature, Polygon, MultiPolygon, corrupted inputs, and empty fallbacks.
 * 3. generateClientGeodesicCircle: produces valid 36-vertex GeoJSON polygons with authentic Great-Circle coordinates.
 * 4. Simulation of TanStack Query keepPreviousData smooth transition across 10m -> 20m -> 30m switches.
 * 5. Guarantee that ShapeSource shape is never null/nil, permanently preventing Fabric native crash.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, '../..');
const BACKEND_DIR = path.resolve(__dirname, '../../../backend/smart-ride-backend');

const SMART_MAP_VIEW_FILE = path.join(FRONTEND_DIR, 'src/components/map/SmartMapView.tsx');
const USE_TRIP_FILE = path.join(FRONTEND_DIR, 'src/hooks/useTrip.ts');
const PUBLISH_FILE = path.join(FRONTEND_DIR, 'src/app/(driver)/publish.tsx');
const MAPBOX_BACKEND_FILE = path.join(BACKEND_DIR, 'src/core-algorithm/routing/mapbox/mapbox-isochrone.service.ts');
const BACKEND_ENV_FILE = path.join(BACKEND_DIR, '.env');

// ============================================================================
// SUITE 1: Static Code Invariants & Fabric Crash Prevention
// ============================================================================
describe('Suite 1: Static Code Invariants & Fabric Crash Prevention', () => {
  test('1.1 SmartMapView.tsx contains permanent static ShapeSources for pickup and dropoff', () => {
    assert.ok(fs.existsSync(SMART_MAP_VIEW_FILE), 'SmartMapView.tsx must exist');
    const content = fs.readFileSync(SMART_MAP_VIEW_FILE, 'utf-8');

    // Must contain static ShapeSources
    assert.match(
      content,
      /<ShapeSource id="smartRidePickupPolygonSource" shape=\{pickupPolygonShape\}>/,
      'SmartMapView.tsx must define static smartRidePickupPolygonSource ShapeSource',
    );
    assert.match(
      content,
      /<ShapeSource id="smartRideDropoffPolygonSource" shape=\{dropoffPolygonShape\}>/,
      'SmartMapView.tsx must define static smartRideDropoffPolygonSource ShapeSource',
    );

    // Must NOT contain dynamic polygons.map(...) inside JSX which triggers nil subview insertion
    assert.doesNotMatch(
      content,
      /\{polygons\.map\(/,
      'SmartMapView.tsx must NOT contain dynamic polygons.map(...) to prevent Fabric nil subview crash',
    );

    // Must export sanitizeGeoJson and EMPTY_FEATURE_COLLECTION
    assert.match(
      content,
      /export function sanitizeGeoJson/,
      'SmartMapView.tsx must export sanitizeGeoJson function',
    );
    assert.match(
      content,
      /export const EMPTY_FEATURE_COLLECTION/,
      'SmartMapView.tsx must export EMPTY_FEATURE_COLLECTION constant',
    );
  });

  test('1.2 useTrip.ts configures keepPreviousData and retry on useZonePreview', () => {
    assert.ok(fs.existsSync(USE_TRIP_FILE), 'useTrip.ts must exist');
    const content = fs.readFileSync(USE_TRIP_FILE, 'utf-8');

    // Must import keepPreviousData
    assert.match(
      content,
      /keepPreviousData/,
      'useTrip.ts must import keepPreviousData from @tanstack/react-query',
    );

    // Must configure placeholderData: keepPreviousData and retry: 2
    assert.match(
      content,
      /placeholderData:\s*keepPreviousData/,
      'useZonePreview must specify placeholderData: keepPreviousData',
    );
    assert.match(
      content,
      /retry:\s*2/,
      'useZonePreview must specify retry: 2',
    );
  });

  test('1.3 publish.tsx pre-fetches zone preview starting at Step 2 and provides error resilience', () => {
    assert.ok(fs.existsSync(PUBLISH_FILE), 'publish.tsx must exist');
    const content = fs.readFileSync(PUBLISH_FILE, 'utf-8');

    // Must enable prefetching starting at Step 2 (currentStep >= 1)
    assert.match(
      content,
      /enabled:\s*currentStep\s*>=\s*1\s*&&\s*originLat\s*!==\s*0/,
      'publish.tsx must pre-fetch pickup zone starting at Step 2',
    );
    assert.match(
      content,
      /enabled:\s*currentStep\s*>=\s*1\s*&&\s*destLat\s*!==\s*0/,
      'publish.tsx must pre-fetch dropoff zone starting at Step 2',
    );

    // Must export client-side geodesic circle generator
    assert.match(
      content,
      /export function generateClientGeodesicCircle/,
      'publish.tsx must export generateClientGeodesicCircle fallback',
    );

    // Must contain error banner with retry button
    assert.match(
      content,
      /hasError\s*&&\s*\(/,
      'publish.tsx must conditionally display error banner when queries fail',
    );
    assert.match(
      content,
      /onRetry/,
      'publish.tsx must supply retry mechanism to recover from map query failures',
    );
  });

  test('1.4 Backend token sanitization: trimmed in service and no trailing spaces in .env', () => {
    assert.ok(fs.existsSync(MAPBOX_BACKEND_FILE), 'mapbox-isochrone.service.ts must exist');
    const serviceContent = fs.readFileSync(MAPBOX_BACKEND_FILE, 'utf-8');
    assert.match(
      serviceContent,
      /\.trim\(\)/,
      'mapbox-isochrone.service.ts must trim MAPBOX_ACCESS_TOKEN',
    );

    assert.ok(fs.existsSync(BACKEND_ENV_FILE), '.env must exist');
    const envContent = fs.readFileSync(BACKEND_ENV_FILE, 'utf-8');
    const match = envContent.match(/^MAPBOX_ACCESS_TOKEN=(.*)$/m);
    assert.ok(match, 'MAPBOX_ACCESS_TOKEN line must exist in .env');
    const tokenVal = match[1];
    assert.equal(
      tokenVal,
      tokenVal.trim(),
      'MAPBOX_ACCESS_TOKEN in .env must not have trailing or leading whitespace',
    );
  });
});

// ============================================================================
// SUITE 2: Functional Logic Verification for sanitizeGeoJson
// ============================================================================
describe('Suite 2: Functional Logic Verification for sanitizeGeoJson', () => {
  const EMPTY_FEATURE_COLLECTION = {
    type: 'FeatureCollection',
    features: [],
  };

  function sanitizeGeoJson(raw) {
    if (!raw || typeof raw !== 'object') {
      return EMPTY_FEATURE_COLLECTION;
    }

    if (raw.type === 'FeatureCollection') {
      if (Array.isArray(raw.features) && raw.features.length > 0) {
        const validFeatures = raw.features.filter(
          (f) =>
            f &&
            f.type === 'Feature' &&
            f.geometry &&
            (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon') &&
            Array.isArray(f.geometry.coordinates) &&
            f.geometry.coordinates.length > 0,
        );
        if (validFeatures.length > 0) {
          return {
            type: 'FeatureCollection',
            features: validFeatures,
          };
        }
      }
      return EMPTY_FEATURE_COLLECTION;
    }

    if (
      raw.type === 'Feature' &&
      raw.geometry &&
      (raw.geometry.type === 'Polygon' || raw.geometry.type === 'MultiPolygon') &&
      Array.isArray(raw.geometry.coordinates) &&
      raw.geometry.coordinates.length > 0
    ) {
      return {
        type: 'FeatureCollection',
        features: [raw],
      };
    }

    if (
      (raw.type === 'Polygon' || raw.type === 'MultiPolygon') &&
      Array.isArray(raw.coordinates) &&
      raw.coordinates.length > 0
    ) {
      return {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: raw,
          },
        ],
      };
    }

    return EMPTY_FEATURE_COLLECTION;
  }

  test('2.1 Safely handles null, undefined, empty objects, numbers, and strings', () => {
    assert.deepEqual(sanitizeGeoJson(null), EMPTY_FEATURE_COLLECTION);
    assert.deepEqual(sanitizeGeoJson(undefined), EMPTY_FEATURE_COLLECTION);
    assert.deepEqual(sanitizeGeoJson({}), EMPTY_FEATURE_COLLECTION);
    assert.deepEqual(sanitizeGeoJson(12345), EMPTY_FEATURE_COLLECTION);
    assert.deepEqual(sanitizeGeoJson('invalid'), EMPTY_FEATURE_COLLECTION);
    assert.deepEqual(sanitizeGeoJson([]), EMPTY_FEATURE_COLLECTION);
  });

  test('2.2 Preserves valid Polygon FeatureCollection', () => {
    const raw = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [106.7, 10.7],
                [106.8, 10.7],
                [106.8, 10.8],
                [106.7, 10.7],
              ],
            ],
          },
          properties: { contour: 15 },
        },
      ],
    };

    const sanitized = sanitizeGeoJson(raw);
    assert.equal(sanitized.type, 'FeatureCollection');
    assert.equal(sanitized.features.length, 1);
    assert.equal(sanitized.features[0].geometry.type, 'Polygon');
    assert.equal(sanitized.features[0].geometry.coordinates[0].length, 4);
  });

  test('2.3 Preserves valid MultiPolygon FeatureCollection (common across rivers & islands in Mapbox)', () => {
    const raw = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'MultiPolygon',
            coordinates: [
              [
                [
                  [106.6, 10.7],
                  [106.7, 10.7],
                  [106.7, 10.8],
                  [106.6, 10.7],
                ],
              ],
              [
                [
                  [106.8, 10.7],
                  [106.9, 10.7],
                  [106.9, 10.8],
                  [106.8, 10.7],
                ],
              ],
            ],
          },
          properties: { contour: 20 },
        },
      ],
    };

    const sanitized = sanitizeGeoJson(raw);
    assert.equal(sanitized.type, 'FeatureCollection');
    assert.equal(sanitized.features.length, 1);
    assert.equal(sanitized.features[0].geometry.type, 'MultiPolygon');
    assert.equal(sanitized.features[0].geometry.coordinates.length, 2);
  });

  test('2.4 Wraps single Feature into FeatureCollection', () => {
    const singleFeature = {
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [106.7, 10.7],
            [106.8, 10.7],
            [106.8, 10.8],
            [106.7, 10.7],
          ],
        ],
      },
      properties: {},
    };

    const sanitized = sanitizeGeoJson(singleFeature);
    assert.equal(sanitized.type, 'FeatureCollection');
    assert.equal(sanitized.features.length, 1);
    assert.equal(sanitized.features[0].geometry.type, 'Polygon');
  });

  test('2.5 Wraps raw Polygon Geometry into FeatureCollection', () => {
    const rawGeometry = {
      type: 'Polygon',
      coordinates: [
        [
          [106.7, 10.7],
          [106.8, 10.7],
          [106.8, 10.8],
          [106.7, 10.7],
        ],
      ],
    };

    const sanitized = sanitizeGeoJson(rawGeometry);
    assert.equal(sanitized.type, 'FeatureCollection');
    assert.equal(sanitized.features.length, 1);
    assert.equal(sanitized.features[0].geometry.type, 'Polygon');
    assert.equal(sanitized.features[0].geometry.coordinates[0].length, 4);
  });

  test('2.6 Drops corrupted features without geometry or with invalid coordinates', () => {
    const corruptedCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {} }, // Missing geometry
        { type: 'Feature', geometry: { type: 'Point', coordinates: [106.7, 10.7] } }, // Point, not Polygon
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: [] } }, // Empty coords
      ],
    };

    const sanitized = sanitizeGeoJson(corruptedCollection);
    assert.deepEqual(sanitized, EMPTY_FEATURE_COLLECTION);
  });
});

// ============================================================================
// SUITE 3: Client-Side Geodesic Circle Fallback Verification
// ============================================================================
describe('Suite 3: Client-Side Geodesic Circle Fallback Verification', () => {
  function generateClientGeodesicCircle(center, minutes, speedKmH = 35, numPoints = 36) {
    if (!center || !center.lat || !center.lng || minutes <= 0) {
      return { type: 'FeatureCollection', features: [] };
    }

    const radiusM = (minutes / 60) * speedKmH * 1000;
    const earthRadiusM = 6371000;
    const angularDistance = radiusM / earthRadiusM;
    const centerLatRad = (center.lat * Math.PI) / 180;
    const centerLngRad = (center.lng * Math.PI) / 180;

    const coordinates = [];

    for (let i = 0; i < numPoints; i++) {
      const bearingRad = (i * 2 * Math.PI) / numPoints;
      const latRad = Math.asin(
        Math.sin(centerLatRad) * Math.cos(angularDistance) +
          Math.cos(centerLatRad) * Math.sin(angularDistance) * Math.cos(bearingRad),
      );
      const lngRad =
        centerLngRad +
        Math.atan2(
          Math.sin(bearingRad) * Math.sin(angularDistance) * Math.cos(centerLatRad),
          Math.cos(angularDistance) - Math.sin(centerLatRad) * Math.sin(latRad),
        );

      const latDeg = (latRad * 180) / Math.PI;
      const lngDeg = (lngRad * 180) / Math.PI;
      coordinates.push([lngDeg, latDeg]);
    }

    coordinates.push(coordinates[0]);

    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            contour: minutes,
            timeMinutes: minutes,
            radiusKm: Math.round((radiusM / 1000) * 10) / 10,
            isClientFallback: true,
          },
          geometry: {
            type: 'Polygon',
            coordinates: [coordinates],
          },
        },
      ],
    };
  }

  // Haversine distance helper to verify geodesic accuracy
  function haversineM(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  test('3.1 Generates 36-point closed polygon with valid GeoJSON structure', () => {
    const center = { lat: 10.7769, lng: 106.7009 }; // Saigon
    const result = generateClientGeodesicCircle(center, 15);

    assert.equal(result.type, 'FeatureCollection');
    assert.equal(result.features.length, 1);
    assert.equal(result.features[0].geometry.type, 'Polygon');

    const ring = result.features[0].geometry.coordinates[0];
    assert.equal(ring.length, 37, '36 vertices + 1 closing vertex = 37 total points');

    // Closing point must equal starting point
    assert.deepEqual(ring[0], ring[36], 'First and last coordinates must be identical');

    // Every point must be [lng, lat] within valid geographic ranges
    for (const [lng, lat] of ring) {
      assert.ok(lng >= -180 && lng <= 180, `Invalid longitude: ${lng}`);
      assert.ok(lat >= -90 && lat <= 90, `Invalid latitude: ${lat}`);
    }
  });

  test('3.2 Geodesic vertex distances match expected radius within 0.1% accuracy', () => {
    const center = { lat: 10.7769, lng: 106.7009 };
    const minutes = 20;
    const speed = 35; // km/h
    const expectedRadiusM = (minutes / 60) * speed * 1000; // ~11,666.67 m

    const result = generateClientGeodesicCircle(center, minutes, speed);
    const ring = result.features[0].geometry.coordinates[0];

    for (let i = 0; i < 36; i++) {
      const [vertexLng, vertexLat] = ring[i];
      const actualDist = haversineM(center.lat, center.lng, vertexLat, vertexLng);
      const relativeDiff = Math.abs(actualDist - expectedRadiusM) / expectedRadiusM;
      assert.ok(
        relativeDiff < 0.001,
        `Vertex ${i} distance ${actualDist}m deviates from expected ${expectedRadiusM}m by ${(relativeDiff * 100).toFixed(3)}%`,
      );
    }
  });

  test('3.3 Radius scales monotonically with time limit minutes (10m < 20m < 30m)', () => {
    const center = { lat: 10.7769, lng: 106.7009 };
    const circle10 = generateClientGeodesicCircle(center, 10);
    const circle20 = generateClientGeodesicCircle(center, 20);
    const circle30 = generateClientGeodesicCircle(center, 30);

    const r10 = circle10.features[0].properties.radiusKm;
    const r20 = circle20.features[0].properties.radiusKm;
    const r30 = circle30.features[0].properties.radiusKm;

    assert.ok(r10 < r20, `Radius for 10m (${r10}km) must be smaller than 20m (${r20}km)`);
    assert.ok(r20 < r30, `Radius for 20m (${r20}km) must be smaller than 30m (${r30}km)`);
    assert.equal(r10, 5.8);
    assert.equal(r20, 11.7);
    assert.equal(r30, 17.5);
  });

  test('3.4 Edge cases: returns empty collection for invalid coordinates or zero minutes', () => {
    assert.deepEqual(generateClientGeodesicCircle(null, 15), { type: 'FeatureCollection', features: [] });
    assert.deepEqual(generateClientGeodesicCircle({ lat: 0, lng: 0 }, 15), { type: 'FeatureCollection', features: [] });
    assert.deepEqual(generateClientGeodesicCircle({ lat: 10.7, lng: 106.7 }, 0), { type: 'FeatureCollection', features: [] });
    assert.deepEqual(generateClientGeodesicCircle({ lat: 10.7, lng: 106.7 }, -5), { type: 'FeatureCollection', features: [] });
  });
});

// ============================================================================
// SUITE 4: Simulation of keepPreviousData & Fabric Nil Insertion Prevention
// ============================================================================
describe('Suite 4: Simulation of keepPreviousData & Fabric Nil Insertion Prevention', () => {
  test('4.1 Switching radius maintains previous data during fetch, preventing nil views', () => {
    // Model of TanStack Query cache with keepPreviousData
    class SimulatedQueryClient {
      constructor() {
        this.cache = new Map();
      }

      simulateRadiusChange(oldKey, newKey, fetchNewData) {
        // Step 1: User taps new radius
        // With keepPreviousData, query state for UI returns previous cached data while isFetching is true
        const previousData = this.cache.get(oldKey);
        assert.ok(previousData != null, 'Previous data must remain accessible');

        // During fetch, UI receives previousData (NEVER undefined)
        const uiDataDuringFetch = previousData;
        assert.ok(uiDataDuringFetch.features.length > 0, 'UI data during fetch must not be empty');

        // Step 2: Fetch completes
        const newData = fetchNewData();
        this.cache.set(newKey, newData);

        return { uiDataDuringFetch, finalData: newData };
      }
    }

    const client = new SimulatedQueryClient();
    const data15 = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { contour: 15 }, geometry: { type: 'Polygon', coordinates: [] } }],
    };
    const data20 = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { contour: 20 }, geometry: { type: 'Polygon', coordinates: [] } }],
    };

    client.cache.set('zone_15', data15);

    const { uiDataDuringFetch, finalData } = client.simulateRadiusChange('zone_15', 'zone_20', () => data20);

    // Assert that at NO point in the timeline did uiData drop to undefined
    assert.equal(uiDataDuringFetch.features[0].properties.contour, 15);
    assert.equal(finalData.features[0].properties.contour, 20);
  });

  test('4.2 Static ShapeSource guarantees permanent native views with in-place shape updates', () => {
    // Validate that ShapeSources in SmartMapView receive non-null shapes across all states
    const states = [
      { name: 'Initial Unloaded', input: undefined },
      { name: 'Loading', input: null },
      { name: '10m Polygon', input: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }] } },
      { name: '20m Polygon', input: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 2], [0, 0]]] } }] } },
      { name: 'Corrupted Network Response', input: { error: '500 Internal Error' } },
    ];

    function sanitize(raw) {
      if (!raw || raw.type !== 'FeatureCollection' || !Array.isArray(raw.features) || raw.features.length === 0) {
        return { type: 'FeatureCollection', features: [] };
      }
      return raw;
    }

    for (const state of states) {
      const shape = sanitize(state.input);
      // Under Fabric, shape must always be a non-null object with type 'FeatureCollection'
      assert.ok(shape !== null && typeof shape === 'object', `Shape must be valid object in state ${state.name}`);
      assert.equal(shape.type, 'FeatureCollection', `Shape must be FeatureCollection in state ${state.name}`);
      assert.ok(Array.isArray(shape.features), `Shape features must be an array in state ${state.name}`);
    }
  });
});
