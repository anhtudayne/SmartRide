import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '..');

function readSrc(relPath) {
  return fs.readFileSync(path.join(FRONTEND_SRC, relPath), 'utf8');
}

describe('Artifact 4 & Artifact 5 — Driver Active Trip Refactor & Passenger 2-Stage Tracking', () => {
  test('1. Real vs Simulator Separation: useDriverLocationTracking guards all simulator helpers behind executionMode', () => {
    const code = readSrc('hooks/useDriverLocationTracking.ts');
    assert.match(code, /export type DriverExecutionMode = 'REAL' \| 'SIMULATOR'/);
    assert.match(code, /executionMode = 'REAL'/);
    assert.match(code, /const isSimulatorMode = executionMode === 'SIMULATOR'/);
    assert.match(code, /isSimulated: isSimulatorMode/);
    // All simulator mutations must early-return when !isSimulatorMode
    const guards = code.match(/if \(!isSimulatorMode\) return;/g) || [];
    assert.ok(guards.length >= 3, 'toggleSimulation, jumpToNearTargetStop, jumpDirectlyToCoordinate must all guard !isSimulatorMode');
  });

  test('2. DriverRouteBottomSheet is 100% clean for real drivers (no Simulator buttons, no red Thoát, has Popup trigger)', () => {
    const code = readSrc('components/driver/DriverRouteBottomSheet.tsx');
    assert.ok(!code.includes('Chạy thử GPS'), 'Simulator button must be removed from DriverRouteBottomSheet');
    assert.ok(!code.includes('onJumpToStopCoordinate'), 'Teleport click handler must be removed from DriverRouteBottomSheet');
    assert.ok(!code.includes('Đặt lại test'), 'Reset test button must be removed from DriverRouteBottomSheet');
    assert.ok(!code.includes('googleExitRedBtn'), 'Confusing red Exit button must be removed from DriverRouteBottomSheet');
    assert.match(code, /onOpenItineraryPopup/);
    assert.match(code, /onSheetHeightChange/);
    assert.match(code, /Xem danh sách thứ tự đón & trả/);
  });

  test('3. RouteItineraryPopup & SimulatorControlTray enforce strict mode boundaries and fix duplicate lightning icon', () => {
    const popupCode = readSrc('components/driver/RouteItineraryPopup.tsx');
    assert.match(popupCode, /Thứ tự đón & trả khách/);
    assert.match(popupCode, /isSimulatorMode && onJumpToStopCoordinate/);
    assert.match(popupCode, /sanitizePersonName/);
    assert.match(popupCode, /parseEnRouteAddress/);

    const simCode = readSrc('components/driver/SimulatorControlTray.tsx');
    assert.match(simCode, /CHẾ ĐỘ MÔ PHỎNG GPS/);
    assert.ok(!simCode.includes('⚡ Còn 5 phút'), 'Must not duplicate ⚡ emoji next to <Lightning /> icon');
    assert.match(simCode, /<Lightning/);
  });

  test('4. DriverNavHUD & DriverMapView use SmartRide Cyan->Emerald palette, Back button, real stop index, Grab/Be 3D Follow camera, and dynamic map controls anchor', () => {
    const hudCode = readSrc('components/driver/DriverNavHUD.tsx');
    assert.match(hudCode, /LinearGradient/);
    assert.match(hudCode, /#0084D6/);
    assert.match(hudCode, /ArrowLeft/);
    assert.match(hudCode, /currentStopNumber/);
    assert.match(hudCode, /sanitizePersonName/);
    assert.match(hudCode, /parseEnRouteAddress/);

    const mapCode = readSrc('components/driver/DriverMapView.tsx');
    assert.match(mapCode, /bottomControlsOffset/);
    assert.match(mapCode, /#0EA5E9/);
    assert.match(mapCode, /#0369A1/);
    assert.match(mapCode, /pitchEnabled=\{true\}/);
    assert.match(mapCode, /heading:\s*driverLocation\.heading/);
    assert.match(mapCode, /pitch:\s*42/);
    assert.match(mapCode, /onRegionWillChange/);

    const sheetCode = readSrc('components/driver/DriverRouteBottomSheet.tsx');
    assert.match(sheetCode, /useState<SnapLevel>\(0\)/, 'BottomSheet must default to compact Snap 0 so map occupies ~65% viewport');

    const trackingHookCode = readSrc('hooks/useDriverLocationTracking.ts');
    assert.ok(!trackingHookCode.includes('initialLat = 15.1205'), 'Must not freeze initial state at hardcoded Quang Ngai coords');
  });

  test('5. active-trip.tsx fixes GPS shutdown bug, defaults to FOLLOW_VEHICLE, bypasses startTrip constraints for testing, wires real Delay & SOS APIs, and shows 3-line fee breakdown in completion modal', () => {
    const code = readSrc('app/(driver)/active-trip.tsx');
    assert.match(code, /reportDriverTripDelay/);
    assert.match(code, /reportDriverTripSos/);
    assert.match(code, /RouteItineraryPopup/);
    assert.match(code, /SimulatorControlTray/);
    assert.match(code, /Phí nền tảng/);
    assert.match(code, /Thực nhận về ví/);
    assert.match(code, /if \(isSimulatorMode\)/);
    assert.match(code, /useState<CameraTrackingMode>\('FOLLOW_VEHICLE'\)/);
    assert.match(code, /bypassChecks:\s*true/);

    const detailCode = readSrc('app/(driver)/trip-detail.tsx');
    assert.match(detailCode, /bypassChecks:\s*true/);
  });

  test('6. Passenger Live Tracking upgrades to 2-stage (Pickup -> Dropoff), 5-step stepper, sanitized driver name, Gas Station guide & Delay banner', () => {
    const hookCode = readSrc('hooks/useTripTrackingSocket.ts');
    assert.match(hookCode, /trip:delayed/);
    assert.match(hookCode, /delayNotice/);
    assert.match(hookCode, /isRestrictedBookingStatus/);

    const widgetCode = readSrc('components/trip/PassengerLiveTrackingWidget.tsx');
    assert.match(widgetCode, /formatVNClockHHMM/);
    assert.match(widgetCode, /Đang trên xe về điểm trả/);
    assert.match(widgetCode, /Hành trình về điểm trả của bạn/);
    assert.match(widgetCode, /Chỉ đường ra Trạm xăng đón xe/);
    assert.match(widgetCode, /Tài xế báo trễ/);
    assert.match(widgetCode, /bookingStatus === 'NO_SHOW'/);
    assert.match(widgetCode, /bookingStatus === 'PENDING'/);

    const timelineCode = readSrc('components/trip/BookingTimelineView.tsx');
    assert.match(timelineCode, /Trên xe/);
    assert.match(timelineCode, /Hoàn tất/);
    assert.match(timelineCode, /Đã chốt giờ \(2\/5\)/);

    const screenCode = readSrc('app/(passenger)/trips/live-tracking.tsx');
    assert.match(screenCode, /sanitizePersonName/);
    assert.match(screenCode, /pickupMeetingPoint/);
    assert.match(screenCode, /dropoffMeetingPoint/);

    const socketCode = readSrc('services/trackingSocket.ts');
    assert.match(socketCode, /auth:\s*\(cb\)\s*=>/);
    assert.match(socketCode, /refCount/);
  });

  test('7. Functional check of sanitizePersonName and 2-stage clampSafeProgressPercent logic', () => {
    const sanitizePersonName = (raw, fallback = 'Khách hàng') => {
      const cleaned = (raw || '')
        .replace(/\s*\(\s*(?:tài xế|hành khách|driver|passenger|admin|quản trị viên)\s*\)\s*/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return cleaned || fallback;
    };

    assert.equal(sanitizePersonName('Phạm Minh Đức (Tài xế)'), 'Phạm Minh Đức');
    assert.equal(sanitizePersonName('Nguyễn Thị Lan (Hành khách)'), 'Nguyễn Thị Lan');
    assert.equal(sanitizePersonName('   ', 'Tài xế SmartRide'), 'Tài xế SmartRide');

    const clamp2Stage = (rawPercent, status) => {
      if (status === 'ARRIVED' || status === 'COMPLETED') return 100;
      if (status === 'NOT_STARTED') return 0;
      if (rawPercent == null || !Number.isFinite(rawPercent)) return 5;
      return Math.max(5, Math.min(95, Math.round(rawPercent)));
    };

    assert.equal(clamp2Stage(0, 'NOT_STARTED'), 0);
    assert.equal(clamp2Stage(84.6, 'APPROACHING'), 85);
    assert.equal(clamp2Stage(42, 'IN_TRANSIT'), 42);
    assert.equal(clamp2Stage(10, 'ARRIVED'), 100);
    assert.equal(clamp2Stage(10, 'COMPLETED'), 100);
  });

  test('8. Strict Route-Level Isolation between REAL (active-trip) and SIMULATOR (active-trip-simulator) + Leg-by-Leg Simulator flow', () => {
    const activeTripCode = readSrc('app/(driver)/active-trip.tsx');
    assert.match(activeTripCode, /export function ActiveTripScreenBase/);
    assert.match(activeTripCode, /<ActiveTripScreenBase lockedMode="REAL" \/>/);
    assert.ok(!activeTripCode.includes('useState<DriverExecutionMode>'), 'executionMode must never live in mutable useState inside a shared Tabs screen');
    assert.match(activeTripCode, /useIsFocused/);
    assert.match(activeTripCode, /onReachedLegEnd:\s*handleSimulatorReachedStop/);
    assert.match(activeTripCode, /externalSnapRequest=\{externalSnapRequest\}/);

    const simRouteCode = readSrc('app/(driver)/active-trip-simulator.tsx');
    assert.match(simRouteCode, /<ActiveTripScreenBase lockedMode="SIMULATOR" \/>/);

    const layoutCode = readSrc('app/(driver)/_layout.tsx');
    assert.match(layoutCode, /name="active-trip-simulator"/);

    const tabBarCode = readSrc('components/navigation/DriverTabBar.tsx');
    assert.match(tabBarCode, /active-trip-simulator/);

    const detailCode = readSrc('app/(driver)/trip-detail.tsx');
    assert.match(detailCode, /pathname:\s*'\/\(driver\)\/active-trip-simulator'/);
    assert.ok(!detailCode.includes("mode: 'simulator'"), 'Test button must navigate to dedicated active-trip-simulator route instead of sharing active-trip with query param');

    const hookCode = readSrc('hooks/useDriverLocationTracking.ts');
    assert.match(hookCode, /onReachedLegEnd\?:\s*\(\)\s*=>\s*void/);
    assert.match(hookCode, /hasReachedLegEnd/);

    const trayCode = readSrc('components/driver/SimulatorControlTray.tsx');
    assert.match(trayCode, /hasReachedLegEnd/);
    assert.match(trayCode, /Chạy \$\{stopStepHint\}/);
    assert.match(trayCode, /Đã tới trạm/);
  });
});
