/**
 * SmartRide — Driver Location Tracking & Simulation Hook (Sprint 6 Task 6.9)
 *
 * Kết hợp:
 * 1. Định vị GPS thực tế qua `expo-location` (`Accuracy.BestForNavigation`, chu kỳ 3.5s)
 * 2. Thuật toán nội suy góc xoay xe (Bearing / Heading 0-360°) từ 2 toạ độ liên tiếp
 * 3. Phát sự kiện `driver:location` qua Socket.IO `/tracking` định kỳ 3–5 giây
 * 4. Hỗ trợ bộ điều khiển mô phỏng GPS dọc theo polyline chặng hiện tại (`1x`, `2x`, `5x`,
 *    nhảy vào ngưỡng Còn 5 phút (ETA <= 5m, ~2,200m - 2,500m) hoặc nhảy tới trạm) để kiểm thử dễ dàng trên Simulator/Thiết bị thật.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import * as Location from 'expo-location';
import { trackingSocket } from '@/services/trackingSocket';

export interface DriverGpsPoint {
  latitude: number;
  longitude: number;
  speed: number; // km/h
  heading: number; // 0 - 360 deg
  timestamp: string;
}

export type SimSpeedMultiplier = 1 | 2 | 5;
export type DriverExecutionMode = 'REAL' | 'SIMULATOR';

/**
 * Tính góc phương vị (Bearing 0-360 độ) từ điểm A tới điểm B
 */
export function computeBearingDegrees(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;

  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);

  const brng = toDeg(Math.atan2(y, x));
  return (brng + 360) % 360;
}

/**
 * Tính khoảng cách Haversine (mét) giữa 2 toạ độ
 */
export function computeHaversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Nội suy danh sách điểm dọc theo polyline để xe di chuyển mượt mà khi chạy mô phỏng
 */
function densifyPolyline(
  coords: Array<{ latitude: number; longitude: number }>,
  stepMeters = 60,
): Array<{ latitude: number; longitude: number }> {
  if (coords.length <= 1) return coords;
  const result: Array<{ latitude: number; longitude: number }> = [coords[0]];

  for (let i = 0; i < coords.length - 1; i++) {
    const start = coords[i];
    const end = coords[i + 1];
    const segDist = computeHaversineMeters(
      start.latitude,
      start.longitude,
      end.latitude,
      end.longitude,
    );
    const steps = Math.max(1, Math.min(80, Math.ceil(segDist / stepMeters)));
    for (let s = 1; s <= steps; s++) {
      const ratio = s / steps;
      result.push({
        latitude: start.latitude + (end.latitude - start.latitude) * ratio,
        longitude: start.longitude + (end.longitude - start.longitude) * ratio,
      });
    }
  }

  return result;
}

interface UseDriverLocationTrackingParams {
  tripId?: string | number | null;
  initialLat?: number;
  initialLng?: number;
  activeLegCoordinates: Array<{ latitude: number; longitude: number }>;
  enabled?: boolean;
  /**
   * Artifact 4: Tách biệt tuyệt đối Chế độ Tài xế Chạy Thực Tế ('REAL') và Chế độ Kiểm Thử ('SIMULATOR').
   * - 'REAL' (mặc định): 100% GPS thật qua expo-location; mọi hàm nhảy/mô phỏng bị vô hiệu hoá hoàn toàn.
   * - 'SIMULATOR': 100% mô phỏng dọc polyline VietMap từng chặng; không chạy GPS phần cứng; gắn cờ `isSimulated: true`.
   */
  executionMode?: DriverExecutionMode;
  /** Callback bắn 1 lần khi xe SIMULATOR vừa chạy tới điểm cuối của chặng hiện tại */
  onReachedLegEnd?: () => void;
}

export function useDriverLocationTracking({
  tripId,
  initialLat = 0,
  initialLng = 0,
  activeLegCoordinates,
  enabled = true,
  executionMode = 'REAL',
  onReachedLegEnd,
}: UseDriverLocationTrackingParams) {
  const isSimulatorMode = executionMode === 'SIMULATOR';

  const hasValidCoords = (lat?: number, lng?: number) =>
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) > 0.1 &&
    Math.abs(lng) > 0.1;

  const [driverLocation, setDriverLocation] = useState<DriverGpsPoint>({
    latitude: hasValidCoords(initialLat, initialLng) ? initialLat : 0,
    longitude: hasValidCoords(initialLat, initialLng) ? initialLng : 0,
    speed: 0,
    heading: 0,
    timestamp: new Date().toISOString(),
  });
  const [isSocketConnected, setIsSocketConnected] = useState<boolean>(false);

  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [simSpeed, setSimSpeed] = useState<SimSpeedMultiplier>(1);
  const [simStepIndex, setSimStepIndex] = useState<number>(0);
  const [hasReachedLegEnd, setHasReachedLegEnd] = useState<boolean>(false);

  const prevPointRef = useRef<{ latitude: number; longitude: number }>({
    latitude: hasValidCoords(initialLat, initialLng) ? initialLat : 0,
    longitude: hasValidCoords(initialLat, initialLng) ? initialLng : 0,
  });
  const hasRealGpsFixRef = useRef<boolean>(false);
  const locationSubRef = useRef<Location.LocationSubscription | null>(null);
  const simPointsRef = useRef<Array<{ latitude: number; longitude: number }>>([]);
  const isSimulatingRef = useRef<boolean>(false);
  isSimulatingRef.current = isSimulating;
  const onReachedLegEndRef = useRef(onReachedLegEnd);
  onReachedLegEndRef.current = onReachedLegEnd;
  const legArrivalFiredRef = useRef<boolean>(false);

  // Khi chuyển về REAL mode hoặc rời màn hình (`enabled === false`), luôn dừng ngay vòng lặp mô phỏng
  useEffect(() => {
    if (!isSimulatorMode || !enabled) {
      setIsSimulating(false);
    }
  }, [isSimulatorMode, enabled]);

  // Reset mốc real GPS fix mỗi khi đổi sang tripId khác
  useEffect(() => {
    hasRealGpsFixRef.current = false;
  }, [tripId]);

  // Đồng bộ toạ độ khởi tạo khi dữ liệu chuyến tải xong (khắc phục lỗi đứng im ở toạ độ mặc định Quảng Ngãi!)
  useEffect(() => {
    if (!hasValidCoords(initialLat, initialLng)) return;
    // Ở SIMULATOR mode hoặc khi chưa có GPS thật nào từ phần cứng -> luôn đồng bộ ngay về toạ độ thật của chuyến
    if (
      isSimulatorMode ||
      !hasRealGpsFixRef.current ||
      !hasValidCoords(prevPointRef.current.latitude, prevPointRef.current.longitude)
    ) {
      prevPointRef.current = { latitude: initialLat, longitude: initialLng };
      setDriverLocation((old) => {
        if (
          hasValidCoords(old.latitude, old.longitude) &&
          computeHaversineMeters(old.latitude, old.longitude, initialLat, initialLng) < 15
        ) {
          return old;
        }
        return {
          ...old,
          latitude: initialLat,
          longitude: initialLng,
          timestamp: new Date().toISOString(),
        };
      });
    }
  }, [initialLat, initialLng, isSimulatorMode]);

  /**
   * Phát toạ độ mới lên cả state cục bộ lẫn Socket.IO `/tracking`
   */
  const publishLocationPoint = useCallback(
    (nextLat: number, nextLng: number, nextSpeedKmh?: number, explicitHeading?: number) => {
      const prev = prevPointRef.current;
      const movedMeters = computeHaversineMeters(
        prev.latitude,
        prev.longitude,
        nextLat,
        nextLng,
      );

      let computedHeading = explicitHeading;
      if (
        (computedHeading === undefined || computedHeading === null || computedHeading < 0) &&
        movedMeters > 1.5
      ) {
        computedHeading = computeBearingDegrees(
          prev.latitude,
          prev.longitude,
          nextLat,
          nextLng,
        );
      }

      prevPointRef.current = { latitude: nextLat, longitude: nextLng };
      const nowIso = new Date().toISOString();

      setDriverLocation((old) => {
        const finalHeading =
          computedHeading !== undefined && computedHeading !== null && computedHeading >= 0
            ? Math.round(computedHeading)
            : old.heading;
        const finalSpeed =
          nextSpeedKmh !== undefined && nextSpeedKmh !== null
            ? Math.max(0, Math.round(nextSpeedKmh))
            : old.speed;

        if (tripId) {
          trackingSocket.emitDriverLocation({
            tripId: Number(tripId),
            lat: nextLat,
            lng: nextLng,
            speed: finalSpeed,
            heading: finalHeading,
            timestamp: nowIso,
            isSimulated: isSimulatorMode,
          });
        }

        return {
          latitude: nextLat,
          longitude: nextLng,
          speed: finalSpeed,
          heading: finalHeading,
          timestamp: nowIso,
        };
      });
    },
    [tripId, isSimulatorMode],
  );

  // Cập nhật mảng điểm mô phỏng mỗi khi chặng hiện tại (activeLegCoordinates) thay đổi
  useEffect(() => {
    const dense = densifyPolyline(activeLegCoordinates, 28);
    simPointsRef.current = dense;
    setSimStepIndex(0);
    setHasReachedLegEnd(false);
    legArrivalFiredRef.current = false;

    // Ở SIMULATOR mode: Mỗi khi vẽ sang chặng mới -> TỰ ĐỘNG DỪNG XE ở đúng điểm đầu chặng (vd. ORIGIN hoặc trạm vừa đón xong)
    // hướng mũi xe dọc theo chặng mới, và CHỜ người test bấm nút Simulator để đẩy xe chạy tiếp chặng này!
    if (isSimulatorMode && dense.length > 0) {
      setIsSimulating(false);
      const first = dense[0];
      const second = dense[1] || first;
      const initialHeading =
        dense.length > 1
          ? computeBearingDegrees(
              first.latitude,
              first.longitude,
              second.latitude,
              second.longitude,
            )
          : 0;

      prevPointRef.current = { latitude: first.latitude, longitude: first.longitude };
      setDriverLocation({
        latitude: first.latitude,
        longitude: first.longitude,
        speed: 0,
        heading: Math.round(initialHeading),
        timestamp: new Date().toISOString(),
      });
    }
  }, [activeLegCoordinates, isSimulatorMode]);

  // Đăng ký kết nối Socket.IO `/tracking`
  useEffect(() => {
    if (!tripId || !enabled) return;

    trackingSocket.subscribeTrip(tripId);
    const unsubConn = trackingSocket.onConnectionChange((connected) => {
      setIsSocketConnected(connected);
    });

    return () => {
      unsubConn();
      trackingSocket.unsubscribeTrip(tripId);
    };
  }, [tripId, enabled]);

  // Bật/tắt chạy mô phỏng (CHỈ có tác dụng ở SIMULATOR mode — hoàn toàn vô hiệu ở REAL mode)
  const toggleSimulation = useCallback(() => {
    if (!isSimulatorMode) return;

    if (!isSimulatingRef.current) {
      const pts = simPointsRef.current;
      // Nếu xe đã ở cuối chặng và người test muốn chạy lại chặng này từ đầu
      if (pts.length > 1 && legArrivalFiredRef.current) {
        legArrivalFiredRef.current = false;
        setHasReachedLegEnd(false);
        setSimStepIndex(0);
        const first = pts[0];
        const second = pts[1] || first;
        const heading = computeBearingDegrees(
          first.latitude,
          first.longitude,
          second.latitude,
          second.longitude,
        );
        publishLocationPoint(first.latitude, first.longitude, 42, heading);
        setIsSimulating(true);
        return;
      }

      setIsSimulating(true);
      if (pts.length > 0 && simStepIndex === 0) {
        const first = pts[0];
        const second = pts[1] || first;
        const initialHeading =
          pts.length > 1
            ? computeBearingDegrees(
                first.latitude,
                first.longitude,
                second.latitude,
                second.longitude,
              )
            : 0;
        publishLocationPoint(first.latitude, first.longitude, 42, initialHeading);
      }
    } else {
      setIsSimulating(false);
    }
  }, [isSimulatorMode, simStepIndex, publishLocationPoint]);

  // Theo dõi GPS thực tế qua expo-location khi CHƯA bật Simulator (isSimulatorMode === false)
  useEffect(() => {
    // Nếu đã ở chế độ Simulator, HUỶ NGAY LẬP TỨC bộ theo dõi GPS phần cứng!
    if (!enabled || isSimulatorMode) {
      if (locationSubRef.current) {
        locationSubRef.current.remove();
        locationSubRef.current = null;
      }
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted' || cancelled) {
          return;
        }

        // Lấy ngay toạ độ GPS thực tế của Driver để hiển thị đúng vị trí thật trên bản đồ
        try {
          const lastKnown = await Location.getLastKnownPositionAsync();
          if (lastKnown && !cancelled && !isSimulatorMode) {
            const distFromAnchor = hasValidCoords(initialLat, initialLng)
              ? computeHaversineMeters(
                  lastKnown.coords.latitude,
                  lastKnown.coords.longitude,
                  initialLat,
                  initialLng,
                )
              : 0;
            // Bỏ qua GPS giả/lệch quá 150km (vd. iOS Simulator mặc định Cupertino/San Francisco)
            if (distFromAnchor <= 150000) {
              hasRealGpsFixRef.current = true;
              const h = lastKnown.coords.heading;
              publishLocationPoint(
                lastKnown.coords.latitude,
                lastKnown.coords.longitude,
                (lastKnown.coords.speed || 0) * 3.6,
                h != null && h >= 0 ? h : undefined,
              );
            }
          }

          const initialPos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          if (!cancelled && !isSimulatorMode) {
            const distFromAnchor = hasValidCoords(initialLat, initialLng)
              ? computeHaversineMeters(
                  initialPos.coords.latitude,
                  initialPos.coords.longitude,
                  initialLat,
                  initialLng,
                )
              : 0;
            if (distFromAnchor <= 150000) {
              hasRealGpsFixRef.current = true;
              const h = initialPos.coords.heading;
              publishLocationPoint(
                initialPos.coords.latitude,
                initialPos.coords.longitude,
                (initialPos.coords.speed || 0) * 3.6,
                h != null && h >= 0 ? h : undefined,
              );
            }
          }
        } catch (posErr) {
          console.warn('[useDriverLocationTracking] get initial pos error:', posErr);
        }

        const sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 2000,
            distanceInterval: 3,
          },
          (loc) => {
            if (cancelled || isSimulatorMode) return;

            const distFromAnchor = hasValidCoords(initialLat, initialLng)
              ? computeHaversineMeters(
                  loc.coords.latitude,
                  loc.coords.longitude,
                  initialLat,
                  initialLng,
                )
              : 0;
            if (distFromAnchor > 150000) return;

            hasRealGpsFixRef.current = true;
            const rawSpeedMs = loc.coords.speed ?? 0;
            const speedKmh = rawSpeedMs > 0 ? Math.round(rawSpeedMs * 3.6) : 0;
            const heading =
              loc.coords.heading !== null &&
              loc.coords.heading !== undefined &&
              loc.coords.heading >= 0
                ? loc.coords.heading
                : undefined;

            publishLocationPoint(
              loc.coords.latitude,
              loc.coords.longitude,
              speedKmh,
              heading,
            );
          },
        );

        if (cancelled || isSimulatorMode) {
          sub.remove();
        } else {
          locationSubRef.current = sub;
        }
      } catch {
        // Trên Simulator chưa cấp quyền GPS
      }
    })();

    return () => {
      cancelled = true;
      if (locationSubRef.current) {
        locationSubRef.current.remove();
        locationSubRef.current = null;
      }
    };
  }, [enabled, isSimulatorMode, publishLocationPoint]);

  // Chạy vòng lặp mô phỏng GPS mượt mà dọc theo đường phố thực tế (1x = 1200ms, 2x = 650ms, 5x = 300ms)
  // Khi tới đích của chặng (nextIdx === pts.length - 1): TỰ ĐỘNG DỪNG XE và gọi `onReachedLegEnd()` để mở các tùy chọn Đón/Trả/Báo trễ/No-Show!
  useEffect(() => {
    if (
      !enabled ||
      !isSimulatorMode ||
      !isSimulating ||
      simPointsRef.current.length === 0
    ) {
      return;
    }

    const intervalMs = simSpeed === 5 ? 300 : simSpeed === 2 ? 650 : 1200;
    const simulatedSpeedKmh = simSpeed === 5 ? 78 : simSpeed === 2 ? 58 : 42;

    const timer = setInterval(() => {
      setSimStepIndex((prevIdx) => {
        const pts = simPointsRef.current;
        if (pts.length === 0) return prevIdx;
        const nextIdx = Math.min(pts.length - 1, prevIdx + 1);
        const pt = pts[nextIdx];
        const reachedEnd = nextIdx >= pts.length - 1;

        publishLocationPoint(
          pt.latitude,
          pt.longitude,
          reachedEnd ? 0 : simulatedSpeedKmh,
        );

        if (reachedEnd && !legArrivalFiredRef.current) {
          legArrivalFiredRef.current = true;
          setHasReachedLegEnd(true);
          setIsSimulating(false);
          setTimeout(() => {
            onReachedLegEndRef.current?.();
          }, 0);
        }

        return nextIdx;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [enabled, isSimulatorMode, isSimulating, simSpeed, publishLocationPoint]);

  /**
   * Tiện ích mô phỏng: Đặt xe vào ngưỡng Còn 5 phút (ETA <= 5m, cách trạm kế tiếp ~2,200m - 2,500m)
   * CHỈ chạy khi đang ở SIMULATOR mode — tuyệt đối không bật Simulator khi tài xế chạy thực tế.
   */
  const jumpToNearTargetStop = useCallback(
    (targetLat: number, targetLng: number) => {
      if (!isSimulatorMode) return;
      const pts = simPointsRef.current;

      // 1. Nếu có đa tuyến chặng hiện tại, dò ngược từ trạm đích về trước khoảng 2,200m - 2,500m
      if (pts.length >= 2) {
        let accumDist = 0;
        let targetIdx = Math.max(0, pts.length - 1);
        for (let i = pts.length - 1; i > 0; i--) {
          const seg = computeHaversineMeters(
            pts[i].latitude,
            pts[i].longitude,
            pts[i - 1].latitude,
            pts[i - 1].longitude,
          );
          accumDist += seg;
          if (accumDist >= 2200) {
            targetIdx = i - 1;
            break;
          }
        }
        if (accumDist < 2200) {
          targetIdx = 0;
        }
        setSimStepIndex(targetIdx);
        const p = pts[targetIdx];
        publishLocationPoint(p.latitude, p.longitude, 36);
        setIsSimulating(true);
        return;
      }

      // 2. Fallback nếu không có đa tuyến: nội suy giật lùi từ toạ độ đích ~2,200m
      const curLat = driverLocation.latitude;
      const curLng = driverLocation.longitude;
      const dist = computeHaversineMeters(curLat, curLng, targetLat, targetLng);

      let nearLat = targetLat - 0.018;
      let nearLng = targetLng;
      if (dist > 10) {
        const ratio = 2200 / dist;
        nearLat = targetLat - (targetLat - curLat) * ratio;
        nearLng = targetLng - (targetLng - curLng) * ratio;
      }

      publishLocationPoint(nearLat, nearLng, 36);
      setIsSimulating(true);
    },
    [isSimulatorMode, driverLocation.latitude, driverLocation.longitude, publishLocationPoint],
  );

  /**
   * Đặt xe tới đúng toạ độ của một trạm dừng (CHỈ có hiệu lực ở SIMULATOR mode)
   */
  const jumpDirectlyToCoordinate = useCallback(
    (lat: number, lng: number, speedKmh = 0) => {
      if (!isSimulatorMode) return;
      publishLocationPoint(lat, lng, speedKmh);
    },
    [isSimulatorMode, publishLocationPoint],
  );

  return {
    executionMode,
    driverLocation,
    isSocketConnected,
    isSimulatorMode,
    isSimulating,
    setIsSimulating,
    simSpeed,
    setSimSpeed,
    simStepIndex,
    totalSimSteps: simPointsRef.current.length,
    hasReachedLegEnd,
    publishLocationPoint,
    toggleSimulation,
    jumpToNearTargetStop,
    jumpDirectlyToCoordinate,
  };
}

