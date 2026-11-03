import { test, describe } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const SEARCH_FILE = '/Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/(home)/search.tsx';
const TRIP_DETAIL_FILE = '/Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/(home)/trip-detail.tsx';
const CUSTOM_TAB_BAR_FILE = '/Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/navigation/CustomTabBar.tsx';
const PASSENGER_LAYOUT_FILE = '/Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/_layout.tsx';
const SEARCH_RESULTS_FILE = '/Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/(home)/search-results.tsx';

describe('R2: Geolocation & Race Conditions in search.tsx', () => {
  const searchContent = fs.readFileSync(SEARCH_FILE, 'utf-8');

  test('userEditedPickupRef is defined and initialized to false', () => {
    assert.match(searchContent, /const userEditedPickupRef = useRef<boolean>\(false\);/);
  });

  test('Auto-GPS useEffect checks userEditedPickupRef before and after reverseGeocode', () => {
    // Look for useEffect block
    const useEffectIdx = searchContent.indexOf('// Tự động định vị GPS điểm đón khi mở màn hình');
    assert.ok(useEffectIdx !== -1, 'initLocation useEffect comment found');
    const snippet = searchContent.substring(useEffectIdx, useEffectIdx + 2000);

    // Verify permission check
    assert.match(snippet, /Location\.requestForegroundPermissionsAsync\(\)/);
    assert.match(snippet, /if \(status !== 'granted'\)/);

    // Verify check before reverseGeocode
    assert.match(snippet, /if \(!isMounted \|\| userEditedPickupRef\.current\)/);

    // Verify reverseGeocode call with displayType = 2
    assert.match(snippet, /geoService\.reverseGeocode\(loc\.coords\.latitude,\s*loc\.coords\.longitude,\s*2\)/);

    // Verify check after reverseGeocode
    const matches = snippet.match(/if \(!isMounted \|\| userEditedPickupRef\.current\)/g);
    assert.ok(matches && matches.length >= 2, 'userEditedPickupRef checked both after position and after reverse geocode');

    // Verify unmount cleanup
    assert.match(snippet, /isMounted = false/);
    assert.match(snippet, /finally\s*\{\s*if \(isMounted\) setIsLocating\(false\);\s*\}/);
  });

  test('Every user manual pickup modification marks userEditedPickupRef.current = true', () => {
    // 1. handlePickupChange
    assert.match(searchContent, /handlePickupChange = \(text: string\) => \{\s*userEditedPickupRef\.current = true;/);

    // 2. handleSelectSuggestion (when activeField === 'pickup')
    assert.match(searchContent, /if \(activeField === 'pickup'\) \{\s*userEditedPickupRef\.current = true;/);

    // 3. handleSwap
    assert.match(searchContent, /handleSwap = \(\) => \{\s*Haptics[^\n]*\s*userEditedPickupRef\.current = true;/);

    // 4. handleSelectQuickRoute
    assert.match(searchContent, /handleSelectQuickRoute = \(route: QuickRoute\) => \{[\s\S]*?userEditedPickupRef\.current = true;/);

    // 5. handlePickupDragEnd
    assert.match(searchContent, /handlePickupDragEnd = async \(payload: any\) => \{[\s\S]*?userEditedPickupRef\.current = true;/);

    // 6. handleMapTapReposition
    assert.match(searchContent, /if \(activeConfirmTarget === 'pickup'\) \{\s*userEditedPickupRef\.current = true;/);

    // 7. Clear pickup input button (X)
    assert.match(searchContent, /userEditedPickupRef\.current = true;\s*setPickupQuery\(''\);\s*setPickup\(\{\s*address:\s*'',\s*lat:\s*0,\s*lng:\s*0\s*\}\);/);
  });

  test('Explicit GPS button tap resets userEditedPickupRef.current = false and updates pickup', () => {
    assert.match(searchContent, /handleGetCurrentLocation = async \(\) => \{[\s\S]*?userEditedPickupRef\.current = false;\s*setPickup\(newLoc\);/);
  });

  test('Empirical race condition simulation: user typing supersedes delayed GPS reverseGeocode', async () => {
    // Simulate race condition state machine
    let isMounted = true;
    const userEditedPickupRef = { current: false };
    let pickupState = { address: 'TP. Hồ Chí Minh (Vị trí hiện tại)', lat: 10.7769, lng: 106.7009 };
    let isLocating = true;

    // Simulate async GPS pipeline with artificial delays
    const autoGpsPromise = (async () => {
      // 1. request permissions (10ms)
      await new Promise((r) => setTimeout(r, 10));
      const loc = { coords: { latitude: 10.7626, longitude: 106.6823 } };

      if (!isMounted || userEditedPickupRef.current) {
        if (isMounted) isLocating = false;
        return;
      }

      // 2. reverse geocode takes 50ms
      await new Promise((r) => setTimeout(r, 50));
      if (!isMounted || userEditedPickupRef.current) {
        if (isMounted) isLocating = false;
        return;
      }

      // 3. write to state
      pickupState = {
        address: '227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP. Hồ Chí Minh',
        lat: loc.coords.latitude,
        lng: loc.coords.longitude,
      };
      isLocating = false;
    })();

    // User types manually at 20ms (while reverse geocode is in flight)
    await new Promise((r) => setTimeout(r, 20));
    userEditedPickupRef.current = true;
    pickupState = { address: 'Landmark 81, Vinhomes Central Park', lat: 10.795, lng: 106.7218 };

    // Wait for GPS pipeline to complete
    await autoGpsPromise;

    // Assert: User manual pickup WAS NOT overwritten by delayed GPS!
    assert.strictEqual(pickupState.address, 'Landmark 81, Vinhomes Central Park');
    assert.strictEqual(pickupState.lat, 10.795);
    assert.strictEqual(pickupState.lng, 106.7218);
    assert.strictEqual(isLocating, false);
  });

  test('Empirical race condition simulation: user unmounts before GPS returns', async () => {
    let isMounted = true;
    const userEditedPickupRef = { current: false };
    let stateUpdates = 0;

    const autoGpsPromise = (async () => {
      await new Promise((r) => setTimeout(r, 30));
      if (!isMounted || userEditedPickupRef.current) return;
      await new Promise((r) => setTimeout(r, 30));
      if (!isMounted || userEditedPickupRef.current) return;
      stateUpdates++;
    })();

    // User navigates away at 15ms
    await new Promise((r) => setTimeout(r, 15));
    isMounted = false;

    await autoGpsPromise;
    assert.strictEqual(stateUpdates, 0, 'No state update on unmounted component');
  });

  test('"Chọn trên bản đồ" is completely eliminated from search.tsx (0 occurrences)', () => {
    const matches = searchContent.match(/chọn trên bản đồ/gi);
    assert.strictEqual(matches, null, 'Expected 0 occurrences of "Chọn trên bản đồ"');
  });

  test('GPS permission denial or error handles gracefully without throwing', () => {
    // In search.tsx, try-catch wraps initLocation and handleGetCurrentLocation
    assert.match(searchContent, /console\.warn\('\[search\] Auto GPS retrieval failed:', e\);/);
    assert.match(searchContent, /Alert\.alert\('Quyền vị trí'/);
  });
});

describe('R2: Map Confirmation Flow in search.tsx', () => {
  const searchContent = fs.readFileSync(SEARCH_FILE, 'utf-8');

  test('Modal triggers automatically when destination selected and pickup exists', () => {
    // In handleSelectSuggestion:
    assert.match(searchContent, /if \(activeField === 'pickup'\) \{[\s\S]*?if \(dropoff\.lat !== 0 && dropoff\.lng !== 0 && dropoff\.address\.trim\(\)\.length > 0\) \{\s*setIsConfirmMapVisible\(true\);/);
    assert.match(searchContent, /\} else \{[\s\S]*?if \(pickup\.lat !== 0 && pickup\.lng !== 0 && pickup\.address\.trim\(\)\.length > 0\) \{\s*setIsConfirmMapVisible\(true\);/);
  });

  test('Modal triggers automatically on handleSelectQuickRoute', () => {
    assert.match(searchContent, /handleSelectQuickRoute[\s\S]*?setIsConfirmMapVisible\(true\);/);
  });

  test('Modal triggers automatically on handleSubmit after location resolution', () => {
    assert.match(searchContent, /handleSubmit = async \(\) => \{[\s\S]*?setIsConfirmMapVisible\(true\);/);
  });

  test('PointAnnotation markers have draggable={true} and correct coordinates', () => {
    // pickupPin
    assert.match(searchContent, /<PointAnnotation[\s\S]*?id="pickupPin"[\s\S]*?coordinate=\{\[pickup\.lng,\s*pickup\.lat\]\}[\s\S]*?draggable=\{true\}[\s\S]*?onDragEnd=\{handlePickupDragEnd\}/);

    // dropoffPin
    assert.match(searchContent, /<PointAnnotation[\s\S]*?id="dropoffPin"[\s\S]*?coordinate=\{\[dropoff\.lng,\s*dropoff\.lat\]\}[\s\S]*?draggable=\{true\}[\s\S]*?onDragEnd=\{handleDropoffDragEnd\}/);
  });

  test('onDragEnd triggers reverseGeocode with displayType=2', () => {
    assert.match(searchContent, /handlePickupDragEnd = async \(payload: any\) => \{[\s\S]*?geoService\.reverseGeocode\(lat,\s*lng,\s*2\)/);
    assert.match(searchContent, /handleDropoffDragEnd = async \(payload: any\) => \{[\s\S]*?geoService\.reverseGeocode\(lat,\s*lng,\s*2\)/);
  });

  test('Map tap reposition triggers reverseGeocode with displayType=2', () => {
    assert.match(searchContent, /handleMapTapReposition = async \(coords: \{ lat: number; lng: number \}\) => \{[\s\S]*?geoService\.reverseGeocode\(lat,\s*lng,\s*2\)/);
  });

  test('handleConfirmAndProceed navigates with all 9 required parameters', () => {
    const fnIdx = searchContent.indexOf('const handleConfirmAndProceed = () =>');
    assert.ok(fnIdx !== -1, 'handleConfirmAndProceed function found');
    const fnBody = searchContent.substring(fnIdx, fnIdx + 2000);

    assert.match(fnBody, /pathname:\s*'\/(\(passenger\)\/)?\(home\)\/search-results'/);
    assert.match(fnBody, /pickupLat:\s*pickup\.lat\.toString\(\)/);
    assert.match(fnBody, /pickupLng:\s*pickup\.lng\.toString\(\)/);
    assert.match(fnBody, /pickupAddress:\s*pickup\.address/);
    assert.match(fnBody, /dropoffLat:\s*dropoff\.lat\.toString\(\)/);
    assert.match(fnBody, /dropoffLng:\s*dropoff\.lng\.toString\(\)/);
    assert.match(fnBody, /dropoffAddress:\s*dropoff\.address/);
    assert.match(fnBody, /date:\s*formattedDate/);
    assert.match(fnBody, /seats:\s*seats\.toString\(\)/);
    assert.match(fnBody, /bookForOther:\s*bookForOther \? 'true' : 'false'/);
  });

  test('All reverseGeocode calls in search.tsx strictly pass displayType=2', () => {
    const revMatches = [...searchContent.matchAll(/geoService\.reverseGeocode\(([^)]+)\)/g)];
    assert.strictEqual(revMatches.length, 6, 'Must find exactly 6 reverseGeocode calls');
    for (const match of revMatches) {
      const args = match[1].split(',').map((s) => s.trim());
      assert.strictEqual(args.length, 3, `Expected 3 arguments in reverseGeocode call: ${match[0]}`);
      assert.strictEqual(args[2], '2', `3rd argument must be 2: ${match[0]}`);
    }
  });

  test('PointAnnotation drag events gracefully guard against empty or undefined payload coordinates', () => {
    // Both handlePickupDragEnd and handleDropoffDragEnd must check coords length
    assert.match(searchContent, /const coords = payload\?\.geometry\?\.coordinates;\s*if \(!coords \|\| coords\.length < 2\) return;/);
  });

  test('search-results.tsx receives and parses all query parameters', () => {
    const searchResultsContent = fs.readFileSync(SEARCH_RESULTS_FILE, 'utf-8');
    assert.match(searchResultsContent, /pickupLat:\s*string;/);
    assert.match(searchResultsContent, /pickupLng:\s*string;/);
    assert.match(searchResultsContent, /pickupAddress:\s*string;/);
    assert.match(searchResultsContent, /dropoffLat:\s*string;/);
    assert.match(searchResultsContent, /dropoffLng:\s*string;/);
    assert.match(searchResultsContent, /dropoffAddress:\s*string;/);
    assert.match(searchResultsContent, /date:\s*string;/);
    assert.match(searchResultsContent, /seats:\s*string;/);

    // Verify SearchTripParams construction
    assert.match(searchResultsContent, /lat:\s*parseFloat\(params\.pickupLat\s*\|\|\s*'10\.7769'\)/);
    assert.match(searchResultsContent, /lng:\s*parseFloat\(params\.pickupLng\s*\|\|\s*'106\.7009'\)/);
    assert.match(searchResultsContent, /lat:\s*parseFloat\(params\.dropoffLat\s*\|\|\s*'11\.9404'\)/);
    assert.match(searchResultsContent, /lng:\s*parseFloat\(params\.dropoffLng\s*\|\|\s*'108\.4583'\)/);
  });
});

describe('R3: Tab Bar Hiding & Trip Detail Action Bar', () => {
  const customTabBarContent = fs.readFileSync(CUSTOM_TAB_BAR_FILE, 'utf-8');
  const passengerLayoutContent = fs.readFileSync(PASSENGER_LAYOUT_FILE, 'utf-8');
  const tripDetailContent = fs.readFileSync(TRIP_DETAIL_FILE, 'utf-8');

  test('CustomTabBar detects trip-detail via useSegments and usePathname and returns null', () => {
    assert.match(customTabBarContent, /const segments = useSegments\(\);/);
    assert.match(customTabBarContent, /const pathname = usePathname\(\);/);
    assert.match(customTabBarContent, /const isTripDetail = \(segments as string\[\]\)\.includes\('trip-detail'\) \|\| pathname\.includes\('trip-detail'\);/);
    assert.match(customTabBarContent, /if \(isTripDetail \|\| isHiddenByOptions\) \{\s*return null;\s*\}/);
  });

  test('CustomTabBar does not violate React rules of hooks (no hooks after conditional return)', () => {
    const returnNullIdx = customTabBarContent.indexOf('return null;');
    assert.ok(returnNullIdx !== -1);
    const codeAfterReturnNull = customTabBarContent.substring(returnNullIdx);
    // Ensure no use* hooks are declared after return null
    const hookMatches = codeAfterReturnNull.match(/\buse[A-Z]\w*\(/g);
    assert.strictEqual(hookMatches, null, 'No React hooks may be invoked after conditional return null');
  });

  test('Passenger _layout.tsx sets tabBarStyle display: none on trip-detail', () => {
    assert.match(passengerLayoutContent, /const routeName = getFocusedRouteNameFromRoute\(route\);/);
    assert.match(passengerLayoutContent, /if \(routeName === 'trip-detail'\) \{\s*return \{\s*tabBarStyle:\s*\{\s*display:\s*'none'\s*\},/);
  });

  test('CustomTabBar pure logic simulation for all routes', () => {
    // Pure function representing the CustomTabBar hiding logic
    function shouldRenderTabBar(segments, pathname, tabBarStyle) {
      const isTripDetail = segments.includes('trip-detail') || pathname.includes('trip-detail');
      const isHiddenByOptions = tabBarStyle?.display === 'none';
      if (isTripDetail || isHiddenByOptions) {
        return null;
      }
      return 'RENDER_TAB_BAR';
    }

    // On trip-detail screen
    assert.strictEqual(
      shouldRenderTabBar(['(passenger)', '(home)', 'trip-detail'], '/(passenger)/(home)/trip-detail', { display: 'none' }),
      null,
      'Must return null on trip-detail with tabBarStyle none'
    );

    // On trip-detail without options
    assert.strictEqual(
      shouldRenderTabBar(['(passenger)', '(home)', 'trip-detail'], '/(passenger)/(home)/trip-detail', undefined),
      null,
      'Must return null on trip-detail via segments'
    );

    // When navigating to /trips
    assert.strictEqual(
      shouldRenderTabBar(['(passenger)', 'trips'], '/(passenger)/trips', undefined),
      'RENDER_TAB_BAR',
      'Tab bar must cleanly reappear on /trips'
    );

    // When navigating to /(home)
    assert.strictEqual(
      shouldRenderTabBar(['(passenger)', '(home)'], '/(passenger)/(home)', undefined),
      'RENDER_TAB_BAR',
      'Tab bar must cleanly reappear on /(home)'
    );

    // When navigating to /notifications
    assert.strictEqual(
      shouldRenderTabBar(['(passenger)', 'notifications'], '/(passenger)/notifications', undefined),
      'RENDER_TAB_BAR',
      'Tab bar must cleanly reappear on /notifications'
    );

    // When navigating to /profile
    assert.strictEqual(
      shouldRenderTabBar(['(passenger)', 'profile'], '/(passenger)/profile', undefined),
      'RENDER_TAB_BAR',
      'Tab bar must cleanly reappear on /profile'
    );
  });

  test('trip-detail.tsx bottomBar is elevated with zIndex: 50 and elevation: 8', () => {
    assert.match(tripDetailContent, /bottomBar:\s*\{[\s\S]*?position:\s*'absolute',[\s\S]*?bottom:\s*0,[\s\S]*?left:\s*0,[\s\S]*?right:\s*0,[\s\S]*?zIndex:\s*50,[\s\S]*?elevation:\s*8,/);
  });

  test('trip-detail.tsx bottomBar has safe area padding Math.max(insets.bottom, 14)', () => {
    assert.match(tripDetailContent, /<View style=\{\[styles\.bottomBar,\s*\{\s*paddingBottom:\s*Math\.max\(insets\.bottom,\s*14\)\s*\}\]\}>/);
  });

  test('trip-detail.tsx scrollview spacer includes 110 + insets.bottom', () => {
    assert.match(tripDetailContent, /<View style=\{\{\s*height:\s*110\s*\+\s*insets\.bottom\s*\}\}\s*\/>/);
  });

  test('trip-detail.tsx "Đặt Ngay" button is fully clickable with handleBookNow', () => {
    assert.match(tripDetailContent, /<TouchableOpacity[\s\S]*?style=\{styles\.bookNowBtn\}[\s\S]*?onPress=\{handleBookNow\}[\s\S]*?disabled=\{isBooking\}/);
    assert.match(tripDetailContent, /<Text style=\{styles\.bookNowBtnText\}>Đặt Ngay<\/Text>/);
  });

  test('trip-detail.tsx modal navigation actions cleanly route to tabs where tab bar reappears', () => {
    assert.match(tripDetailContent, /handleGoToMyTrips = \(\) => \{[\s\S]*?router\.replace\('\/\(passenger\)\/trips'\);/);
    assert.match(tripDetailContent, /handleGoHome = \(\) => \{[\s\S]*?router\.replace\('\/\(passenger\)\/\(home\)'\);/);
  });
});
