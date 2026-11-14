# Project: SmartRide Routing, Isochrone & ETA Core Fixes

## Architecture
- **Backend (NestJS)**:
  - `vietmap-routing.provider.ts`: External API integration with VietMap Route v4. Exposes `RouteResult` with duration, distance, polyline, `hasToll`, `tollCost`, `hasCongestion`.
  - `mapbox-isochrone.service.ts`: External API integration with Mapbox Isochrone API. Exposes GeoJSON polygons for reachability zones with backend token sanitization.
  - `whatif-filter.service.ts` & `phase-decomposer.service.ts`: Core optimization algorithms for trip search, stop ordering, and leg arrival estimation.
  - `eta-calculator.service.ts` & `booking-engine.service.ts`: ETA calculations for drivers, passengers, and booking confirmations.
- **Frontend (React Native & Expo)**:
  - `SmartMapView.tsx`: MapLibre / VietMap GL native wrapper on React Native New Architecture (Fabric).
  - `publish.tsx` & `Step2RouteGrab.tsx`, `Step3ZoneRange`: Driver trip publishing multi-step wizard.
  - `search-results.tsx` & `trip-detail.tsx`: Passenger search listings and trip detail view.
  - `useTrip.ts` & `tripService.ts`: TanStack Query hooks and API clients.

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | VietMap Fastest Path Selection | Select shortest duration path among returned paths, ensure no `avoid=toll` | M1 | Survey R1 |
| 2 | VietMap Toll Cost & Station Extraction | Parse `path.toll_cost` and `path.tolls` to set `hasToll` and `tollCost` | M1 | Survey R1 |
| 3 | VietMap Congestion Extraction | Parse `annotations.congestion` for heavy/severe delays | M1 | Survey R1 |
| 4 | Step 2 Route Tag Normalization | Display `💰 Cao tốc` when `hasToll: true`, replace misleading `🛡️ Tránh trạm thu phí` with `🛣️ Tuyến tiêu chuẩn` | M1 | Survey R1 |
| 5 | Mapbox Token Sanitization | Trim whitespace from `MAPBOX_ACCESS_TOKEN` in `.env` and `mapbox-isochrone.service.ts` | M2 | Survey R2 |
| 6 | Static ShapeSource Pre-allocation | Eliminate Fabric `nil` subview crash in `SmartMapView.tsx` by permanently mounting static ShapeSources | M2 | Survey R2 |
| 7 | Smooth Radius Transition | Add `placeholderData: keepPreviousData` in `useZonePreview` (`useTrip.ts`) | M2 | Survey R2 |
| 8 | Step 3 Isochrone Pre-fetching & Auto-load | Pre-fetch zone preview starting at Step 2 (`enabled: currentStep >= 1`) and auto-focus camera on Step 3 mount | M2 | Survey R2 |
| 9 | Isochrone Error Resilience & Fallback | Graceful UI error banner with retry button and client-side geodesic circle fallback | M2 | Survey R2 |
| 10 | Route Corridor Baseline Duration | Derive direct leg travel time from `trip.routeDetail.totalDurationMin` scaled by $(f_H - f_G)$ in `WhatifFilterService` | M3 | Survey R3 |
| 11 | Piecewise Urban/Highway Speed Model | Update `estimateLegDurationSec` in `PhaseDecomposerService` (35 km/h urban vs 80 km/h highway for $>15$km) | M3 | Survey R3 |
| 12 | Direct Trip Buffer Elimination | Ensure no phantom pickup/dropoff buffer times $T_A, T_B$ are added to direct trips in `EtaCalculatorService` | M3 | Survey R3 |
| 13 | Passenger Duration Display Format | Format duration consistently as `XhYYm` (search results) and clean grammar `~X tiếng` (trip detail) | M3 | Survey R3 |
| 14 | Automated Test Suites | Unit tests in backend (`vietmap-routing.provider.spec.ts`, `mapbox-isochrone.service.spec.ts`, `trip-search.service.spec.ts`, `phase-decomposer.service.spec.ts`) and frontend (`isochrone-stability.test.mjs`) | M4 | Survey AC |
| 15 | Adversarial Stress & Forensic Audit | Challenger verification and Forensic Auditor clean verdict across all changed files | M4 | Survey AC |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| 1 | M1: VietMap Routing Optimization | Backend VietMap provider toll/congestion parsing + Frontend Step 2 tag display | none | DONE |
| 2 | M2: Mapbox Isochrone & Crash Prevention | Backend token trimming + Frontend `SmartMapView.tsx` static ShapeSources + `useTrip.ts` + `publish.tsx` Step 3 auto-load | none | DONE |
| 3 | M3: ETA & Duration Calculation | Backend `WhatifFilterService`, `PhaseDecomposerService`, `EtaCalculatorService` + Frontend search & detail duration display | none | DONE |
| 4 | M4: Comprehensive Verification & Audit | Automated test execution, Challenger stress tests, Forensic Auditor integrity check | M1, M2, M3 | DONE |

## Interface Contracts

### M1: Backend RouteResult & Frontend RouteOption
- `RouteResult` (backend):
  ```typescript
  export interface RouteResult {
    polyline: string;
    durationSec: number;
    distanceM: number;
    legs: RouteLeg[];
    hasToll?: boolean;
    hasCongestion?: boolean;
    tollCost?: number;
  }
  ```
- `RouteOptionItemDto` (backend) & `RouteOption` (frontend):
  ```typescript
  tollCost?: number;
  hasToll?: boolean;
  hasCongestion?: boolean;
  ```

### M2: SmartMapView Polygon Contract & Isochrone ShapeSource
- `SmartMapView.tsx`:
  - Permanent ShapeSources: `smartRidePickupPolygonSource` and `smartRideDropoffPolygonSource`.
  - Fallback: `EMPTY_FEATURE_COLLECTION = { type: 'FeatureCollection', features: [] }`.
  - GeoJSON types supported: `FeatureCollection`, `Feature`, `Polygon`, `MultiPolygon`.

### M3: What-If Route Duration & ETA Contract
- Direct trip formula:
  $$\tau(G, H) = \text{round}((f_H - f_G) \times \text{trip.routeDetail.totalDurationMin} \times 60)$$
  For direct trips, $f_G \approx 0, f_H \approx 1 \implies \text{inVehicleMin} = \text{totalDurationMin}$.
- Piecewise fallback:
  - $d \le 15\text{ km}$: Urban speed $35\text{ km/h} = 9.72\text{ m/s}$, detour $1.3$.
  - $d > 15\text{ km}$: Highway speed $80\text{ km/h} = 22.22\text{ m/s}$, detour $1.15$.

## Code Layout
- Backend:
  - `backend/smart-ride-backend/src/core-algorithm/routing/interfaces/types.ts`
  - `backend/smart-ride-backend/src/core-algorithm/routing/vietmap/vietmap-routing.provider.ts`
  - `backend/smart-ride-backend/src/core-algorithm/routing/vietmap/vietmap-routing.provider.spec.ts`
  - `backend/smart-ride-backend/src/core-algorithm/routing/mapbox/mapbox-isochrone.service.ts`
  - `backend/smart-ride-backend/src/core-algorithm/routing/mapbox/mapbox-isochrone.service.spec.ts`
  - `backend/smart-ride-backend/src/core-algorithm/trip-publish/dto/route-options.dto.ts`
  - `backend/smart-ride-backend/src/core-algorithm/trip-publish/trip-publish.service.ts`
  - `backend/smart-ride-backend/src/core-algorithm/trip-search/whatif-filter.service.ts`
  - `backend/smart-ride-backend/src/core-algorithm/trip-search/trip-search.service.spec.ts`
  - `backend/smart-ride-backend/src/core-algorithm/optimization/phase-decomposer.service.ts`
  - `backend/smart-ride-backend/src/core-algorithm/optimization/phase-decomposer.service.spec.ts`
  - `backend/smart-ride-backend/src/core-algorithm/booking-engine/eta-calculator.service.ts`
  - `backend/smart-ride-backend/src/core-algorithm/booking-engine/eta-calculator.service.spec.ts`
  - `backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts`
  - `backend/smart-ride-backend/.env`
- Frontend:
  - `frontend/src/components/map/SmartMapView.tsx`
  - `frontend/src/components/trip/Step2RouteGrab.tsx`
  - `frontend/src/app/(driver)/publish.tsx`
  - `frontend/src/app/(passenger)/(home)/search-results.tsx`
  - `frontend/src/app/(passenger)/(home)/trip-detail.tsx`
  - `frontend/src/hooks/useTrip.ts`
  - `frontend/src/services/tripService.ts`
  - `frontend/src/tests/isochrone-stability.test.mjs`
  - `frontend/src/tests/vietmap-route-tags.test.mjs`
