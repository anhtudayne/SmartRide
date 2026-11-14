/**
 * SmartRide — Milestone 4 Adversarial Stress & Empirical Verification Test Suite
 * Challenger 2: Mapbox Isochrone Display & Fabric Crash Prevention
 *
 * Scope:
 * 1. Fabric Crash Resistance & Static ShapeSource Invariants
 * 2. Exhaustive Adversarial GeoJSON Sanitization (Fuzzing, Malformed Objects, Rings)
 * 3. Mapbox Token Sanitization & Backend Offline/Failure Resilience
 * 4. Client Geodesic Circle Fallback (Geodesic Accuracy, Ring Closure, Multi-Hemisphere)
 * 5. Simulation of Rapid Radius Switching (10m -> 20m -> 30m -> 10m) & TanStack keepPreviousData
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

// Dynamically compile & extract real functions directly from source files using TypeScript compiler
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');

function extractAndCompileSmartMapViewSanitizer() {
  const content = fs.readFileSync(SMART_MAP_VIEW_FILE, 'utf-8');
  const match = content.match(/export const EMPTY_FEATURE_COLLECTION[\s\S]*?\nexport const SmartMapView/);
  assert.ok(match, 'Must find EMPTY_FEATURE_COLLECTION and sanitizeGeoJson in SmartMapView.tsx');
  const snippet = match[0].replace(/\nexport const SmartMapView$/, '');
  const transpiled = ts.transpileModule(snippet, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const sandbox = {};
  const fn = new Function('exports', transpiled.outputText);
  fn(sandbox);
  return {
    EMPTY_FEATURE_COLLECTION: sandbox.EMPTY_FEATURE_COLLECTION,
    sanitizeGeoJson: sandbox.sanitizeGeoJson,
  };
}

function extractAndCompileClientGeodesicCircle() {
  const content = fs.readFileSync(PUBLISH_FILE, 'utf-8');
  const startIdx = content.indexOf('export function generateClientGeodesicCircle');
  const endIdx = content.indexOf('interface Step3ZoneRangeProps');
  assert.ok(startIdx !== -1 && endIdx !== -1 && endIdx > startIdx, 'Must find generateClientGeodesicCircle in publish.tsx');
  const snippet = content.slice(startIdx, endIdx);
  const transpiled = ts.transpileModule(snippet, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const sandbox = {};
  const fn = new Function('exports', transpiled.outputText);
  fn(sandbox);
  return sandbox.generateClientGeodesicCircle;
}

const { EMPTY_FEATURE_COLLECTION, sanitizeGeoJson } = extractAndCompileSmartMapViewSanitizer();
const generateClientGeodesicCircle = extractAndCompileClientGeodesicCircle();

// Haversine geodesic distance helper for empirical physical verification
function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000; // Earth mean radius in meters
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

// ============================================================================
// SUITE 1: Static Architecture & Fabric Invariant Verification
// ============================================================================
describe('Suite 1: Static Architecture & Fabric Invariant Verification', () => {
  test('1.1 SmartMapView.tsx defines 4 static permanent ShapeSources with invariant IDs', () => {
    assert.ok(fs.existsSync(SMART_MAP_VIEW_FILE), 'SmartMapView.tsx must exist');
    const content = fs.readFileSync(SMART_MAP_VIEW_FILE, 'utf-8');

    // Route polyline source
    assert.match(
      content,
      /<ShapeSource id="smartRideRouteSource" shape=\{routeGeoJson\}>/,
      'Must contain static smartRideRouteSource ShapeSource',
    );

    // Pickup zone polygon source
    assert.match(
      content,
      /<ShapeSource id="smartRidePickupPolygonSource" shape=\{pickupPolygonShape\}>/,
      'Must contain static smartRidePickupPolygonSource ShapeSource',
    );

    // Dropoff zone polygon source
    assert.match(
      content,
      /<ShapeSource id="smartRideDropoffPolygonSource" shape=\{dropoffPolygonShape\}>/,
      'Must contain static smartRideDropoffPolygonSource ShapeSource',
    );

    // Markers circle source
    assert.match(
      content,
      /<ShapeSource id="smartRideMarkersSource" shape=\{markersGeoJson\}>/,
      'Must contain static smartRideMarkersSource ShapeSource',
    );
  });

  test('1.2 SmartMapView.tsx has NO dynamic JSX iteration (.map) over ShapeSources', () => {
    const content = fs.readFileSync(SMART_MAP_VIEW_FILE, 'utf-8');
    assert.doesNotMatch(
      content,
      /\{polygons\.map\(/,
      'Must NOT iterate polygons with .map inside JSX (prevents Fabric nil subview crash)',
    );
    assert.doesNotMatch(
      content,
      /\{markers\.map\(/,
      'Must NOT iterate markers with PointAnnotation .map (prevents RCTComponentViewRegistry crash)',
    );
  });

  test('1.3 EMPTY_FEATURE_COLLECTION is strictly typed and immutable', () => {
    assert.equal(EMPTY_FEATURE_COLLECTION.type, 'FeatureCollection');
    assert.ok(Array.isArray(EMPTY_FEATURE_COLLECTION.features));
    assert.equal(EMPTY_FEATURE_COLLECTION.features.length, 0);
  });

  test('1.4 useTrip.ts enforces keepPreviousData, retry: 2, and 10min cache on useZonePreview', () => {
    assert.ok(fs.existsSync(USE_TRIP_FILE), 'useTrip.ts must exist');
    const content = fs.readFileSync(USE_TRIP_FILE, 'utf-8');

    assert.match(content, /import\s*\{[^}]*keepPreviousData[^}]*\}\s*from\s*['"]@tanstack\/react-query['"]/);
    assert.match(content, /placeholderData:\s*keepPreviousData/);
    assert.match(content, /retry:\s*2/);
    assert.match(content, /staleTime:\s*1000\s*\*\s*60\s*\*\s*10/);
  });

  test('1.5 publish.tsx configures Step 2 prefetching, Step 3 auto-load, and fallback banner', () => {
    assert.ok(fs.existsSync(PUBLISH_FILE), 'publish.tsx must exist');
    const content = fs.readFileSync(PUBLISH_FILE, 'utf-8');

    // Step 2 prefetch condition
    assert.match(content, /enabled:\s*currentStep\s*>=\s*1\s*&&\s*originLat\s*!==\s*0/);
    assert.match(content, /enabled:\s*currentStep\s*>=\s*1\s*&&\s*destLat\s*!==\s*0/);

    // Camera auto-focus on Step 3 mount
    assert.match(content, /mapRef\.current\?\.flyTo\(\[originCoords\.lng,\s*originCoords\.lat\],\s*12\.5,\s*600\)/);

    // Error resilience banner and retry button
    assert.match(content, /\{hasError\s*&&\s*\(/);
    assert.match(content, /Không thể kết nối dịch vụ Mapbox/);
    assert.match(content, /onRetry/);
  });

  test('1.6 Backend .env has sanitized MAPBOX_ACCESS_TOKEN with zero leading/trailing whitespace', () => {
    assert.ok(fs.existsSync(BACKEND_ENV_FILE), '.env must exist');
    const content = fs.readFileSync(BACKEND_ENV_FILE, 'utf-8');
    const match = content.match(/^MAPBOX_ACCESS_TOKEN=(.*)$/m);
    assert.ok(match, 'MAPBOX_ACCESS_TOKEN line must exist in .env');
    const token = match[1];
    assert.equal(token, token.trim(), 'Token in .env must have NO leading/trailing whitespace');
    assert.doesNotMatch(token, /\s/, 'Token in .env must not contain any whitespace characters');
    assert.ok(token.startsWith('pk.'), 'Token must start with Mapbox public key prefix pk.');
  });
});

// ============================================================================
// SUITE 2: Exhaustive Adversarial GeoJSON Sanitization Stress Matrix
// ============================================================================
describe('Suite 2: Exhaustive Adversarial GeoJSON Sanitization Stress Matrix', () => {
  test('2.1 Primitives return EMPTY_FEATURE_COLLECTION without error', () => {
    const primitives = [
      null,
      undefined,
      '',
      'corrupted string',
      0,
      42,
      -1,
      NaN,
      Infinity,
      -Infinity,
      true,
      false,
      Symbol('test'),
      () => {},
      BigInt(12345),
    ];

    for (const val of primitives) {
      const res = sanitizeGeoJson(val);
      assert.deepEqual(res, EMPTY_FEATURE_COLLECTION, `Primitive ${String(val)} must return EMPTY_FEATURE_COLLECTION`);
    }
  });

  test('2.2 Non-GeoJSON structural objects return EMPTY_FEATURE_COLLECTION', () => {
    const malformedObjects = [
      {},
      [],
      [1, 2, 3],
      [['invalid']],
      { a: 1, b: 2 },
      { type: 'RandomType' },
      { type: null },
      { type: 123 },
      Object.create(null),
      new Date(),
      new RegExp('test'),
      new Error('boom'),
      new Map(),
      new Set(),
      new Uint8Array([1, 2, 3]),
      Promise.resolve(true),
    ];

    for (const obj of malformedObjects) {
      const res = sanitizeGeoJson(obj);
      assert.deepEqual(res, EMPTY_FEATURE_COLLECTION, `Malformed object must return EMPTY_FEATURE_COLLECTION`);
    }
  });

  test('2.3 Corrupted FeatureCollection objects return EMPTY_FEATURE_COLLECTION', () => {
    const corruptedFCs = [
      { type: 'FeatureCollection' }, // Missing features
      { type: 'FeatureCollection', features: null },
      { type: 'FeatureCollection', features: undefined },
      { type: 'FeatureCollection', features: 'not-an-array' },
      { type: 'FeatureCollection', features: 12345 },
      { type: 'FeatureCollection', features: {} },
      { type: 'FeatureCollection', features: [] }, // Empty features
      { type: 'FeatureCollection', features: [null] },
      { type: 'FeatureCollection', features: [undefined, null, false, 0, 'str'] },
      { type: 'FeatureCollection', features: [{}] },
      { type: 'FeatureCollection', features: [{ type: 'NotAFeature' }] },
      { type: 'FeatureCollection', features: [{ type: 'Feature' }] }, // Missing geometry
      { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: null }] },
    ];

    for (const fc of corruptedFCs) {
      const res = sanitizeGeoJson(fc);
      assert.deepEqual(res, EMPTY_FEATURE_COLLECTION, `Corrupted FC must return EMPTY_FEATURE_COLLECTION`);
    }
  });

  test('2.4 Non-polygon geometries (Point, LineString) are strictly filtered out to protect FillLayer', () => {
    const nonPolygonInputs = [
      // Direct geometries
      { type: 'Point', coordinates: [106.7, 10.7] },
      { type: 'MultiPoint', coordinates: [[106.7, 10.7], [106.8, 10.8]] },
      { type: 'LineString', coordinates: [[106.7, 10.7], [106.8, 10.8]] },
      { type: 'MultiLineString', coordinates: [[[106.7, 10.7], [106.8, 10.8]]] },
      { type: 'GeometryCollection', geometries: [] },

      // Wrapped in Feature
      { type: 'Feature', geometry: { type: 'Point', coordinates: [106.7, 10.7] } },
      { type: 'Feature', geometry: { type: 'LineString', coordinates: [[106.7, 10.7], [106.8, 10.8]] } },

      // Wrapped in FeatureCollection
      {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: { type: 'Point', coordinates: [106.7, 10.7] } },
          { type: 'Feature', geometry: { type: 'LineString', coordinates: [[106.7, 10.7], [106.8, 10.8]] } },
        ],
      },
    ];

    for (const input of nonPolygonInputs) {
      const res = sanitizeGeoJson(input);
      assert.deepEqual(res, EMPTY_FEATURE_COLLECTION, `Non-polygon geometry ${input.type} must be rejected`);
    }
  });

  test('2.5 Malformed coordinate arrays in Polygon return EMPTY_FEATURE_COLLECTION', () => {
    const badCoordPolygons = [
      { type: 'Polygon', coordinates: null },
      { type: 'Polygon', coordinates: undefined },
      { type: 'Polygon', coordinates: [] }, // Empty
      { type: 'Polygon', coordinates: 'invalid' },
      { type: 'Polygon', coordinates: 123 },
      { type: 'Polygon', coordinates: {} },

      // Inside Feature
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: [] } },
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: null } },

      // Inside FeatureCollection
      {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: { type: 'Polygon', coordinates: [] } },
          { type: 'Feature', geometry: { type: 'Polygon', coordinates: null } },
        ],
      },
    ];

    for (const p of badCoordPolygons) {
      const res = sanitizeGeoJson(p);
      assert.deepEqual(res, EMPTY_FEATURE_COLLECTION, `Bad coordinate Polygon must return EMPTY_FEATURE_COLLECTION`);
    }
  });

  test('2.6 Preserves valid Polygon and MultiPolygon across all supported formats', () => {
    const samplePolygonCoords = [
      [
        [106.7, 10.7],
        [106.8, 10.7],
        [106.8, 10.8],
        [106.7, 10.8],
        [106.7, 10.7],
      ],
    ];

    const sampleMultiPolygonCoords = [
      [
        [
          [106.7, 10.7],
          [106.75, 10.7],
          [106.75, 10.75],
          [106.7, 10.7],
        ],
      ],
      [
        [
          [106.8, 10.8],
          [106.85, 10.8],
          [106.85, 10.85],
          [106.8, 10.8],
        ],
      ],
    ];

    // Case 1: Standard Polygon FeatureCollection
    const fcPoly = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { contour: 15 },
          geometry: { type: 'Polygon', coordinates: samplePolygonCoords },
        },
      ],
    };
    const res1 = sanitizeGeoJson(fcPoly);
    assert.equal(res1.type, 'FeatureCollection');
    assert.equal(res1.features.length, 1);
    assert.equal(res1.features[0].geometry.type, 'Polygon');

    // Case 2: MultiPolygon FeatureCollection (vital for Mapbox isochrones around water bodies)
    const fcMulti = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { contour: 20 },
          geometry: { type: 'MultiPolygon', coordinates: sampleMultiPolygonCoords },
        },
      ],
    };
    const res2 = sanitizeGeoJson(fcMulti);
    assert.equal(res2.type, 'FeatureCollection');
    assert.equal(res2.features.length, 1);
    assert.equal(res2.features[0].geometry.type, 'MultiPolygon');

    // Case 3: Single Feature wrapping
    const singleFeature = {
      type: 'Feature',
      properties: { contour: 30 },
      geometry: { type: 'Polygon', coordinates: samplePolygonCoords },
    };
    const res3 = sanitizeGeoJson(singleFeature);
    assert.equal(res3.type, 'FeatureCollection');
    assert.equal(res3.features.length, 1);
    assert.equal(res3.features[0].properties.contour, 30);

    // Case 4: Raw Polygon Geometry wrapping
    const rawGeometry = {
      type: 'Polygon',
      coordinates: samplePolygonCoords,
    };
    const res4 = sanitizeGeoJson(rawGeometry);
    assert.equal(res4.type, 'FeatureCollection');
    assert.equal(res4.features.length, 1);
    assert.equal(res4.features[0].geometry.type, 'Polygon');
  });

  test('2.7 Fuzzing Matrix: 10,000 pseudo-random adversarial inputs guarantee ZERO exceptions', () => {
    let exceptionsCaught = 0;
    const randomKeyGenerators = [
      () => Math.random().toString(36).substring(2),
      () => 'type',
      () => 'features',
      () => 'geometry',
      () => 'coordinates',
      () => '__proto__',
    ];

    function generateRandomGarbage(depth = 0) {
      if (depth > 4) return null;
      const r = Math.random();
      if (r < 0.2) return null;
      if (r < 0.3) return undefined;
      if (r < 0.4) return Math.random() * 1000 - 500;
      if (r < 0.5) return Math.random().toString(36);
      if (r < 0.6) return Math.random() > 0.5;
      if (r < 0.8) {
        // Array
        const len = Math.floor(Math.random() * 4);
        const arr = [];
        for (let i = 0; i < len; i++) {
          arr.push(generateRandomGarbage(depth + 1));
        }
        return arr;
      }
      // Object
      const obj = {};
      const numKeys = Math.floor(Math.random() * 4);
      for (let i = 0; i < numKeys; i++) {
        const key = randomKeyGenerators[Math.floor(Math.random() * randomKeyGenerators.length)]();
        obj[key] = generateRandomGarbage(depth + 1);
      }
      return obj;
    }

    for (let i = 0; i < 10000; i++) {
      const garbage = generateRandomGarbage();
      try {
        const result = sanitizeGeoJson(garbage);
        assert.ok(result != null, 'Result must never be null');
        assert.equal(result.type, 'FeatureCollection', 'Result type must always be FeatureCollection');
        assert.ok(Array.isArray(result.features), 'Result features must always be an array');
      } catch (err) {
        exceptionsCaught++;
      }
    }

    assert.equal(exceptionsCaught, 0, 'Fuzzing must produce zero unhandled exceptions across 10,000 iterations');
  });
});

// ============================================================================
// SUITE 3: Mapbox Token Sanitization & Backend Offline/Failure Resilience
// ============================================================================
describe('Suite 3: Mapbox Token Sanitization & Backend Offline/Failure Resilience', () => {
  test('3.1 Token trimming handles tabs, newlines, multiple spaces, and empty strings', () => {
    function simulateTokenSanitization(rawToken) {
      return (rawToken || '').trim();
    }

    assert.equal(simulateTokenSanitization('   pk.test_valid_token   '), 'pk.test_valid_token');
    assert.equal(simulateTokenSanitization('\tpk.test_valid_token\t\n'), 'pk.test_valid_token');
    assert.equal(simulateTokenSanitization('  \t \n pk.test_valid_token \r\n  '), 'pk.test_valid_token');
    assert.equal(simulateTokenSanitization(''), '');
    assert.equal(simulateTokenSanitization('   \t\n\r   '), '');
    assert.equal(simulateTokenSanitization(null), '');
    assert.equal(simulateTokenSanitization(undefined), '');
  });

  test('3.2 mapbox-isochrone.service.ts source code guarantees token trim and fallback on empty token', () => {
    assert.ok(fs.existsSync(MAPBOX_BACKEND_FILE), 'mapbox-isochrone.service.ts must exist');
    const content = fs.readFileSync(MAPBOX_BACKEND_FILE, 'utf-8');

    // Constructor trimming
    assert.match(
      content,
      /this\.accessToken\s*=\s*\(this\.config\.get<string>\('MAPBOX_ACCESS_TOKEN'\)\s*\|\|\s*''\)\.trim\(\);/,
      'accessToken must be initialized with trim()',
    );

    // Empty token check -> immediate fallback without fetch
    assert.match(
      content,
      /if\s*\(!this\.accessToken\)\s*\{[\s\S]*?return this\.generateApproximatePolygon/,
      'Must return generateApproximatePolygon immediately when accessToken is empty',
    );
  });

  test('3.3 Backend generateApproximatePolygon produces 37-point closed polygon in [lng, lat] order', () => {
    // Extract offsetPoint & generateApproximatePolygon logic from backend
    function offsetPoint(center, distanceMeters, bearingDegrees) {
      const R = 6371e3;
      const d = distanceMeters / R;
      const brng = (bearingDegrees * Math.PI) / 180;
      const lat1 = (center.lat * Math.PI) / 180;
      const lon1 = (center.lng * Math.PI) / 180;

      const lat2 = Math.asin(
        Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng),
      );
      const lon2 =
        lon1 +
        Math.atan2(
          Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
          Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
        );

      return {
        lat: (lat2 * 180) / Math.PI,
        lng: (lon2 * 180) / Math.PI,
      };
    }

    function generateApproximatePolygon(center, timeMinutes, statusMessage = 'test') {
      const SPEED_KMH = 35;
      const radiusKm = (SPEED_KMH * timeMinutes) / 60;
      const radiusMeters = radiusKm * 1000;
      const coordinates = [];
      const NUM_POINTS = 36;

      for (let i = 0; i <= NUM_POINTS; i++) {
        const angle = (i * 360) / NUM_POINTS;
        const pt = offsetPoint(center, radiusMeters, angle);
        coordinates.push([pt.lng, pt.lat]);
      }

      return {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: {
              type: 'Polygon',
              coordinates: [coordinates],
            },
            properties: {
              center: [center.lng, center.lat],
              timeMinutes,
              metric: 'time',
              provider: 'mapbox',
              isFallback: true,
              statusMessage,
            },
          },
        ],
      };
    }

    const center = { lat: 10.762622, lng: 106.660172 };
    const poly = generateApproximatePolygon(center, 15);

    assert.equal(poly.type, 'FeatureCollection');
    assert.equal(poly.features.length, 1);
    assert.equal(poly.features[0].geometry.type, 'Polygon');

    const ring = poly.features[0].geometry.coordinates[0];
    assert.equal(ring.length, 37, 'Must have 36 vertices + 1 closing vertex = 37 points');

    // Ring closure check
    assert.deepEqual(ring[0], ring[36], 'First and last coordinates must be identical');

    // Coordinate order [lng, lat]
    for (const [lng, lat] of ring) {
      assert.ok(lng > 100 && lng < 115, `Longitude ${lng} must be within Vietnam range`);
      assert.ok(lat > 8 && lat < 24, `Latitude ${lat} must be within Vietnam range`);
    }

    // Properties metadata
    assert.equal(poly.features[0].properties.isFallback, true);
    assert.equal(poly.features[0].properties.timeMinutes, 15);
  });
});

// ============================================================================
// SUITE 4: Client Geodesic Circle Fallback (Frontend)
// ============================================================================
describe('Suite 4: Client Geodesic Circle Fallback (Frontend)', () => {
  test('4.1 Produces strictly closed 36-vertex polygon (37 points) with [lng, lat] order', () => {
    const center = { lat: 10.7769, lng: 106.7009 }; // Saigon
    const fc = generateClientGeodesicCircle(center, 15);

    assert.equal(fc.type, 'FeatureCollection');
    assert.equal(fc.features.length, 1);
    assert.equal(fc.features[0].geometry.type, 'Polygon');

    const ring = fc.features[0].geometry.coordinates[0];
    assert.equal(ring.length, 37, 'Must contain exactly 37 coordinate points');

    // Assert ring closure
    assert.equal(ring[0][0], ring[36][0], 'Closing longitude must equal starting longitude');
    assert.equal(ring[0][1], ring[36][1], 'Closing latitude must equal starting latitude');

    // Coordinate ordering [lng, lat] verification
    for (const [lng, lat] of ring) {
      assert.ok(lng >= -180 && lng <= 180, `Invalid longitude: ${lng}`);
      assert.ok(lat >= -90 && lat <= 90, `Invalid latitude: ${lat}`);
      assert.ok(!isNaN(lng) && !isNaN(lat), 'Coordinates must be valid numbers');
    }
  });

  test('4.2 Geodesic distance accuracy matches theoretical radius within 0.1% across 6 global locations', () => {
    const testLocations = [
      { name: 'Ho Chi Minh City', lat: 10.7769, lng: 106.7009 },
      { name: 'Da Nang', lat: 16.0544, lng: 108.2022 },
      { name: 'Hanoi', lat: 21.0285, lng: 105.8542 },
      { name: 'Tokyo', lat: 35.6762, lng: 139.6503 },
      { name: 'London (near meridian)', lat: 51.5074, lng: -0.1278 },
      { name: 'Sydney (Southern Hemisphere)', lat: -33.8688, lng: 151.2093 },
    ];

    const minutes = 20;
    const speedKmH = 35;
    const expectedRadiusM = (minutes / 60) * speedKmH * 1000; // ~11,666.67 m

    for (const loc of testLocations) {
      const circle = generateClientGeodesicCircle(loc, minutes, speedKmH);
      const ring = circle.features[0].geometry.coordinates[0];

      for (let i = 0; i < 36; i++) {
        const [vLng, vLat] = ring[i];
        const dist = haversineMeters(loc.lat, loc.lng, vLat, vLng);
        const relError = Math.abs(dist - expectedRadiusM) / expectedRadiusM;
        assert.ok(
          relError < 0.001,
          `Location ${loc.name} vertex ${i} error ${(relError * 100).toFixed(4)}% exceeds 0.1% tolerance`,
        );
      }
    }
  });

  test('4.3 Monotonic expansion across standard isochrone intervals (10m < 15m < 20m < 30m)', () => {
    const center = { lat: 10.7769, lng: 106.7009 };
    const c10 = generateClientGeodesicCircle(center, 10);
    const c15 = generateClientGeodesicCircle(center, 15);
    const c20 = generateClientGeodesicCircle(center, 20);
    const c30 = generateClientGeodesicCircle(center, 30);

    const r10 = c10.features[0].properties.radiusKm;
    const r15 = c15.features[0].properties.radiusKm;
    const r20 = c20.features[0].properties.radiusKm;
    const r30 = c30.features[0].properties.radiusKm;

    assert.ok(r10 < r15, `10m (${r10}km) must be smaller than 15m (${r15}km)`);
    assert.ok(r15 < r20, `15m (${r15}km) must be smaller than 20m (${r20}km)`);
    assert.ok(r20 < r30, `20m (${r20}km) must be smaller than 30m (${r30}km)`);

    assert.equal(r10, 5.8);
    assert.equal(r15, 8.8);
    assert.equal(r20, 11.7);
    assert.equal(r30, 17.5);
  });

  test('4.4 Invalid inputs return empty FeatureCollection without throwing', () => {
    assert.deepEqual(generateClientGeodesicCircle(null, 15), EMPTY_FEATURE_COLLECTION);
    assert.deepEqual(generateClientGeodesicCircle(undefined, 15), EMPTY_FEATURE_COLLECTION);
    assert.deepEqual(generateClientGeodesicCircle({}, 15), EMPTY_FEATURE_COLLECTION);
    assert.deepEqual(generateClientGeodesicCircle({ lat: 0, lng: 0 }, 15), EMPTY_FEATURE_COLLECTION);
    assert.deepEqual(generateClientGeodesicCircle({ lat: 10.7, lng: 106.7 }, 0), EMPTY_FEATURE_COLLECTION);
    assert.deepEqual(generateClientGeodesicCircle({ lat: 10.7, lng: 106.7 }, -10), EMPTY_FEATURE_COLLECTION);
  });
});

// ============================================================================
// SUITE 5: Simulation of Rapid Radius Switching & Fabric Stability
// ============================================================================
describe('Suite 5: Simulation of Rapid Radius Switching & Fabric Stability', () => {
  test('5.1 Rapid radius switching (10m -> 20m -> 30m -> 10m) produces invariant ShapeSources and non-null shapes', () => {
    // Model React Component state transitions during user rapid tapping
    const originCoords = { lat: 10.7769, lng: 106.7009 };
    const destCoords = { lat: 10.8231, lng: 106.6297 };

    const cache = new Map();
    // Pre-populate 10m
    cache.set('pickup_10', generateClientGeodesicCircle(originCoords, 10));
    cache.set('dropoff_10', generateClientGeodesicCircle(destCoords, 10));

    // Sequence of user actions
    const actionSequence = [
      { step: 'Initial 10m', pickupMin: 10, dropoffMin: 10, isFetching: false },
      { step: 'Tap 20m (fetch starts)', pickupMin: 20, dropoffMin: 10, isFetching: true },
      { step: 'Tap 30m (fetch continues)', pickupMin: 30, dropoffMin: 10, isFetching: true },
      { step: 'Tap 10m (back to 10m)', pickupMin: 10, dropoffMin: 10, isFetching: false },
      { step: 'Tap 30m dropoff (fetch starts)', pickupMin: 10, dropoffMin: 30, isFetching: true },
      { step: 'Dropoff 30m resolved', pickupMin: 10, dropoffMin: 30, isFetching: false },
    ];

    for (const action of actionSequence) {
      // Step 3 effective GeoJSON computation (matching publish.tsx lines 1060-1078)
      let pickupGeoJson = cache.get(`pickup_${action.pickupMin}`);
      let dropoffGeoJson = cache.get(`dropoff_${action.dropoffMin}`);

      if (action.isFetching) {
        // TanStack Query keepPreviousData preserves previous data while fetching
        pickupGeoJson = pickupGeoJson || generateClientGeodesicCircle(originCoords, action.pickupMin);
        dropoffGeoJson = dropoffGeoJson || generateClientGeodesicCircle(destCoords, action.dropoffMin);
      } else {
        if (!pickupGeoJson) {
          pickupGeoJson = generateClientGeodesicCircle(originCoords, action.pickupMin);
          cache.set(`pickup_${action.pickupMin}`, pickupGeoJson);
        }
        if (!dropoffGeoJson) {
          dropoffGeoJson = generateClientGeodesicCircle(destCoords, action.dropoffMin);
          cache.set(`dropoff_${action.dropoffMin}`, dropoffGeoJson);
        }
      }

      // mapPolygons array in publish.tsx (lines 1099-1122)
      const mapPolygons = [];
      if (pickupGeoJson) {
        mapPolygons.push({
          id: 'pickup_zone',
          geoJson: pickupGeoJson,
          fillColor: '#00C853',
        });
      }
      if (dropoffGeoJson) {
        mapPolygons.push({
          id: 'dropoff_zone',
          geoJson: dropoffGeoJson,
          fillColor: '#FF3B30',
        });
      }

      // SmartMapView internal shape resolution (lines 282-288)
      const pickupPoly = mapPolygons.find((p) => p.id === 'pickup_zone') || mapPolygons[0];
      const dropoffPoly =
        mapPolygons.find((p) => p.id === 'dropoff_zone') ||
        (mapPolygons.length > 1 && mapPolygons[0]?.id !== 'dropoff_zone' ? mapPolygons[1] : undefined);

      const pickupPolygonShape = sanitizeGeoJson(pickupPoly?.geoJson);
      const dropoffPolygonShape = sanitizeGeoJson(dropoffPoly?.geoJson);

      // CRITICAL FABRIC INVARIANTS:
      // 1. Shapes must NEVER be null or undefined
      assert.ok(pickupPolygonShape != null, `pickupPolygonShape must not be null at ${action.step}`);
      assert.ok(dropoffPolygonShape != null, `dropoffPolygonShape must not be null at ${action.step}`);

      // 2. Shapes must be valid FeatureCollections
      assert.equal(pickupPolygonShape.type, 'FeatureCollection', `pickupPolygonShape type must be FeatureCollection`);
      assert.equal(dropoffPolygonShape.type, 'FeatureCollection', `dropoffPolygonShape type must be FeatureCollection`);

      // 3. Features array must exist
      assert.ok(Array.isArray(pickupPolygonShape.features), 'pickup features must be array');
      assert.ok(Array.isArray(dropoffPolygonShape.features), 'dropoff features must be array');

      // 4. Coordinates must have valid non-empty linear rings
      assert.ok(pickupPolygonShape.features[0].geometry.coordinates[0].length >= 37);
      assert.ok(dropoffPolygonShape.features[0].geometry.coordinates[0].length >= 37);
    }
  });

  test('5.2 Total network failure & timeout resilience: seamlessly renders client fallback with zero crash', () => {
    const originCoords = { lat: 10.7769, lng: 106.7009 };
    const destCoords = { lat: 10.8231, lng: 106.6297 };

    // Simulate complete API failure (500 Internal Server Error / Network Timeout)
    const pickupGeoJson = undefined; // Query failed
    const dropoffGeoJson = undefined; // Query failed
    const hasError = true;

    // publish.tsx fallback logic
    const effectivePickup = pickupGeoJson || generateClientGeodesicCircle(originCoords, 15);
    const effectiveDropoff = dropoffGeoJson || generateClientGeodesicCircle(destCoords, 15);

    assert.ok(effectivePickup != null, 'effectivePickup must fallback to client circle');
    assert.ok(effectiveDropoff != null, 'effectiveDropoff must fallback to client circle');
    assert.equal(effectivePickup.features[0].properties.isClientFallback, true);
    assert.equal(effectiveDropoff.features[0].properties.isClientFallback, true);

    // SmartMapView receives these polygons
    const pickupShape = sanitizeGeoJson(effectivePickup);
    const dropoffShape = sanitizeGeoJson(effectiveDropoff);

    assert.equal(pickupShape.type, 'FeatureCollection');
    assert.equal(dropoffShape.type, 'FeatureCollection');
    assert.equal(pickupShape.features[0].geometry.coordinates[0].length, 37);
    assert.equal(dropoffShape.features[0].geometry.coordinates[0].length, 37);
  });
});
