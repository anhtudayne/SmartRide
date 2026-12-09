/**
 * SmartRide — Driver Leg-by-Leg VietMap GL Navigation View (Grab / Be 3D Follow-Car Navigation)
 *
 * Bản đồ dẫn đường chuyên dụng cho Tài xế Ô tô sử dụng VietMap GL (`@vietmap/vietmap-gl-react-native`):
 * - NGUYÊN TẮC SINGLE ACTIVE LEG (Leg-by-leg):
 *   Tại mỗi thời điểm CHỈ hiển thị duy nhất 1 tuyến đường (`activeLegCoordinates`) bám theo đường phố
 *   từ vị trí hiện tại của Tài xế đến điểm dừng kế tiếp (`nextStop`) lấy từ VietMap Route API.
 * - CHẾ ĐỘ BÁM XE 3D CHUẨN GRAB / BE (`FOLLOW_VEHICLE` mặc định):
 *   + Camera tự động bám sát xe, xoay bản đồ theo hướng di chuyển (`heading`), nghiêng 3D (`pitch: 42`),
 *     zoom cận phố (`16.2`) và bù trừ padding Top HUD / Bottom Sheet để xe luôn ở vị trí dễ nhìn nhất.
 *   + Nếu tài xế kéo bản đồ thủ công -> tự nhả sang chế độ `FREE` không giật camera, bấm "Về giữa" để bám lại.
 * - Đường Polyline 2 lớp SmartRide: Viền `#0369A1` + Lõi Cyan `#0EA5E9`.
 * - Render Markers bằng WebGL `ShapeSource` + `CircleLayer` đa lớp siêu mượt, chống crash iOS Fabric.
 */

import React, { useRef, useEffect, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import {
  MapView,
  Camera,
  ShapeSource,
  LineLayer,
  CircleLayer,
  type MapViewRef,
  type CameraRef,
} from '@vietmap/vietmap-gl-react-native';
import {
  NavigationArrow,
  ArrowsOutSimple,
  Compass,
  CarProfile,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { VIETMAP_CONFIG } from '@/constants/config';
import { FontFamily } from '@/constants/typography';
import { Shadows } from '@/constants/shadows';
import type { DriverRouteStop } from '@/services/driverService';
import type { DriverGpsPoint } from '@/hooks/useDriverLocationTracking';
import { computeHaversineMeters } from '@/hooks/useDriverLocationTracking';

export type CameraTrackingMode = 'FOLLOW_VEHICLE' | 'OVERVIEW' | 'FREE';

interface DriverMapViewProps {
  driverLocation: DriverGpsPoint;
  licensePlate?: string;
  speedKmh?: number;
  activeLegCoordinates: Array<{ latitude: number; longitude: number }>;
  nextStop: DriverRouteStop | null;
  previousCompletedStop?: DriverRouteStop | null;
  cameraMode: CameraTrackingMode;
  onChangeCameraMode: (mode: CameraTrackingMode) => void;
  onOpenExternalMaps?: () => void;
  isSimulatorMode?: boolean;
  /** Chiều cao thực tế của cụm HUD phía trên để căn padding camera chuẩn Grab/Be */
  topHudOffset?: number;
  /** Chiều cao thực tế của Bottom Sheet để neo động cụm nút điều khiển bản đồ không bao giờ bị che */
  bottomControlsOffset?: number;
}

const isValidCoord = (lat?: number, lng?: number): boolean =>
  typeof lat === 'number' &&
  typeof lng === 'number' &&
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  Math.abs(lat) > 0.1 &&
  Math.abs(lng) > 0.1;

export const DriverMapView = React.memo(function DriverMapView({
  driverLocation,
  licensePlate = '76A-123.45',
  speedKmh,
  activeLegCoordinates,
  nextStop,
  previousCompletedStop,
  cameraMode,
  onChangeCameraMode,
  onOpenExternalMaps,
  isSimulatorMode = false,
  topHudOffset = 120,
  bottomControlsOffset = 195,
}: DriverMapViewProps) {
  const mapRef = useRef<MapViewRef>(null);
  const cameraRef = useRef<CameraRef>(null);

  const hasValidDriverLoc = isValidCoord(
    driverLocation.latitude,
    driverLocation.longitude,
  );

  // Tâm khởi tạo an toàn theo thứ tự ưu tiên: vị trí xe -> đầu chặng -> trạm kế tiếp -> TP.HCM
  const resolvedAnchor = useMemo<[number, number]>(() => {
    if (hasValidDriverLoc) {
      return [driverLocation.longitude, driverLocation.latitude];
    }
    const firstLegPt = activeLegCoordinates.find((p) =>
      isValidCoord(p.latitude, p.longitude),
    );
    if (firstLegPt) {
      return [firstLegPt.longitude, firstLegPt.latitude];
    }
    if (nextStop && isValidCoord(nextStop.latitude, nextStop.longitude)) {
      return [nextStop.longitude, nextStop.latitude];
    }
    return [106.7036, 10.7392];
  }, [
    hasValidDriverLoc,
    driverLocation.longitude,
    driverLocation.latitude,
    activeLegCoordinates,
    nextStop,
  ]);

  const initialCenterRef = useRef<[number, number]>(resolvedAnchor);

  // Chuyển đổi mảng { latitude, longitude } sang chuẩn GeoJSON [lng, lat] cho VietMap GL
  // KHÔNG bao giờ vẽ đường thẳng nối giữa 2 tỉnh khác nhau khi thiếu toạ độ hợp lệ
  const routeGeoJsonCoords = useMemo<[number, number][]>(() => {
    const validLeg = activeLegCoordinates.filter((pt) =>
      isValidCoord(pt?.latitude, pt?.longitude),
    );
    if (validLeg.length >= 2) {
      return validLeg.map((pt) => [pt.longitude, pt.latitude] as [number, number]);
    }

    if (
      hasValidDriverLoc &&
      nextStop &&
      isValidCoord(nextStop.latitude, nextStop.longitude)
    ) {
      const dist = computeHaversineMeters(
        driverLocation.latitude,
        driverLocation.longitude,
        nextStop.latitude,
        nextStop.longitude,
      );
      if (dist <= 100000) {
        return [
          [driverLocation.longitude, driverLocation.latitude],
          [nextStop.longitude, nextStop.latitude],
        ];
      }
    }

    return [];
  }, [
    activeLegCoordinates,
    hasValidDriverLoc,
    driverLocation.latitude,
    driverLocation.longitude,
    nextStop,
  ]);

  // GeoJSON cho đường tuyến 1 chặng duy nhất (Single Active Leg)
  const activeRouteShape: any = useMemo(
    () => ({
      type: 'FeatureCollection',
      features:
        routeGeoJsonCoords.length >= 2
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: routeGeoJsonCoords,
                },
              },
            ]
          : [],
    }),
    [routeGeoJsonCoords],
  );

  // GeoJSON cho Điểm dừng kế tiếp (S_next) và Điểm vừa đi qua (chỉ hiển thị mốc xanh khi bật Chạy thử GPS)
  const stopsShape: any = useMemo(() => {
    const features: any[] = [];

    if (
      isSimulatorMode &&
      previousCompletedStop &&
      isValidCoord(previousCompletedStop.latitude, previousCompletedStop.longitude)
    ) {
      features.push({
        type: 'Feature',
        id: 'prev_stop',
        properties: {
          role: 'previous',
          color: '#10B981',
        },
        geometry: {
          type: 'Point',
          coordinates: [
            previousCompletedStop.longitude,
            previousCompletedStop.latitude,
          ],
        },
      });
    }

    if (nextStop && isValidCoord(nextStop.latitude, nextStop.longitude)) {
      const stopColor =
        nextStop.phase === 'ROUTE'
          ? '#0284C7'
          : nextStop.stopType === 'PICKUP'
          ? '#059669'
          : nextStop.stopType === 'DROPOFF'
          ? '#EA580C'
          : '#4F46E5';

      features.push({
        type: 'Feature',
        id: 'next_stop',
        properties: {
          role: 'next',
          color: stopColor,
        },
        geometry: {
          type: 'Point',
          coordinates: [nextStop.longitude, nextStop.latitude],
        },
      });
    }

    return {
      type: 'FeatureCollection',
      features,
    };
  }, [nextStop, previousCompletedStop, isSimulatorMode]);

  // GeoJSON WebGL cho vị trí Xe Tài xế (thay hoàn toàn PointAnnotation để chống crash RCTComponentViewRegistry trên iOS Fabric)
  const driverVehicleShape: any = useMemo(() => {
    if (!hasValidDriverLoc) {
      return { type: 'FeatureCollection', features: [] };
    }
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'driver_vehicle_point',
          properties: {
            heading: driverLocation.heading || 0,
          },
          geometry: {
            type: 'Point',
            coordinates: [driverLocation.longitude, driverLocation.latitude],
          },
        },
      ],
    };
  }, [
    hasValidDriverLoc,
    driverLocation.latitude,
    driverLocation.longitude,
    driverLocation.heading,
  ]);

  // Mũi tên chỉ hướng di chuyển của xe vẽ thuần WebGL (LineString ngắn theo heading)
  const driverHeadingShape: any = useMemo(() => {
    if (!hasValidDriverLoc) {
      return { type: 'FeatureCollection', features: [] };
    }
    const headingRad = ((driverLocation.heading || 0) * Math.PI) / 180;
    const distDegLat = 0.00038; // ~42m mũi tên dẫn hướng trước đầu xe
    const cosLat = Math.max(
      0.2,
      Math.cos((driverLocation.latitude * Math.PI) / 180),
    );
    const tipLat = driverLocation.latitude + Math.cos(headingRad) * distDegLat;
    const tipLng =
      driverLocation.longitude + (Math.sin(headingRad) * distDegLat) / cosLat;

    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'driver_heading_vec',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [driverLocation.longitude, driverLocation.latitude],
              [tipLng, tipLat],
            ],
          },
        },
      ],
    };
  }, [
    hasValidDriverLoc,
    driverLocation.latitude,
    driverLocation.longitude,
    driverLocation.heading,
  ]);

  /**
   * Căn chỉnh camera VietMap GL chuẩn Grab / Be:
   * - `FOLLOW_VEHICLE`: Bám sát xe, xoay bản đồ theo hướng chạy (`heading`), góc nghiêng 3D (`pitch: 42`),
   *   tự bù trừ padding Top HUD & Bottom Sheet để xe luôn nổi rõ ở vùng bản đồ thoáng phía trên Bottom Sheet.
   * - `OVERVIEW`: Xoay về hướng Bắc (`heading: 0, pitch: 0`) và thu phóng trọn vẹn chặng hiện tại.
   */
  const syncCamera = useCallback(
    (mode: CameraTrackingMode, smooth = true) => {
      if (!cameraRef.current || mode === 'FREE') return;

      const safeTopPad = Math.max(96, Math.min(220, topHudOffset + 18));
      const safeBottomPad = Math.max(
        160,
        Math.min(430, bottomControlsOffset + 22),
      );

      if (mode === 'FOLLOW_VEHICLE' || !nextStop) {
        const center = hasValidDriverLoc
          ? ([driverLocation.longitude, driverLocation.latitude] as [number, number])
          : resolvedAnchor;
        cameraRef.current.setCamera({
          centerCoordinate: center,
          zoomLevel: 16.2,
          heading: driverLocation.heading || 0,
          pitch: 42,
          padding: {
            paddingTop: safeTopPad + 56,
            paddingBottom: safeBottomPad,
            paddingLeft: 0,
            paddingRight: 0,
          },
          animationDuration: smooth ? 550 : 750,
          animationMode: smooth ? 'easeTo' : 'flyTo',
        });
        return;
      }

      // Chế độ OVERVIEW: xoay phẳng 2D (heading 0, pitch 0) để nhìn bao quát toàn bộ chặng hiện tại
      const distMeters = hasValidDriverLoc
        ? computeHaversineMeters(
            driverLocation.latitude,
            driverLocation.longitude,
            nextStop.latitude,
            nextStop.longitude,
          )
        : 0;

      if (distMeters <= 60 && isValidCoord(nextStop.latitude, nextStop.longitude)) {
        cameraRef.current.setCamera({
          centerCoordinate: [nextStop.longitude, nextStop.latitude],
          zoomLevel: 16.5,
          heading: 0,
          pitch: 0,
          padding: {
            paddingTop: safeTopPad,
            paddingBottom: safeBottomPad,
            paddingLeft: 0,
            paddingRight: 0,
          },
          animationDuration: 600,
          animationMode: 'flyTo',
        });
        return;
      }

      const ptsToFit: [number, number][] =
        routeGeoJsonCoords.length >= 2
          ? routeGeoJsonCoords
          : hasValidDriverLoc
          ? [
              [driverLocation.longitude, driverLocation.latitude],
              [nextStop.longitude, nextStop.latitude],
            ]
          : [[nextStop.longitude, nextStop.latitude]];

      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;

      for (const [lng, lat] of ptsToFit) {
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }

      if (
        Number.isFinite(minLng) &&
        Number.isFinite(maxLng) &&
        Number.isFinite(minLat) &&
        Number.isFinite(maxLat)
      ) {
        const lngPad = Math.max(0.0018, (maxLng - minLng) * 0.14);
        const latPad = Math.max(0.0018, (maxLat - minLat) * 0.14);
        cameraRef.current.setCamera({
          bounds: {
            ne: [maxLng + lngPad, maxLat + latPad],
            sw: [minLng - lngPad, minLat - latPad],
          },
          heading: 0,
          pitch: 0,
          padding: {
            paddingTop: safeTopPad + 16,
            paddingBottom: safeBottomPad + 16,
            paddingLeft: 40,
            paddingRight: 40,
          },
          animationDuration: 750,
          animationMode: 'flyTo',
        });
      }
    },
    [
      hasValidDriverLoc,
      driverLocation.latitude,
      driverLocation.longitude,
      driverLocation.heading,
      resolvedAnchor,
      nextStop,
      routeGeoJsonCoords,
      topHudOffset,
      bottomControlsOffset,
    ],
  );

  // Đồng bộ camera khi đổi chế độ cameraMode, khi chuyển chặng kế tiếp, hoặc khi Bottom Sheet đổi chiều cao
  useEffect(() => {
    if (cameraMode === 'FREE') return;
    const timer = setTimeout(() => {
      syncCamera(cameraMode, false);
    }, 120);
    return () => clearTimeout(timer);
  }, [cameraMode, nextStop?.id, bottomControlsOffset, syncCamera]);

  // Ở chế độ FOLLOW_VEHICLE, camera lướt mượt theo từng bước di chuyển + xoay theo hướng xe chạy (Grab / Be)
  useEffect(() => {
    if (
      cameraMode === 'FOLLOW_VEHICLE' &&
      cameraRef.current &&
      hasValidDriverLoc
    ) {
      const safeTopPad = Math.max(96, Math.min(220, topHudOffset + 18));
      const safeBottomPad = Math.max(
        160,
        Math.min(430, bottomControlsOffset + 22),
      );
      cameraRef.current.setCamera({
        centerCoordinate: [driverLocation.longitude, driverLocation.latitude],
        zoomLevel: 16.2,
        heading: driverLocation.heading || 0,
        pitch: 42,
        padding: {
          paddingTop: safeTopPad + 56,
          paddingBottom: safeBottomPad,
          paddingLeft: 0,
          paddingRight: 0,
        },
        animationDuration: 500,
        animationMode: 'easeTo',
      });
    }
  }, [
    cameraMode,
    hasValidDriverLoc,
    driverLocation.latitude,
    driverLocation.longitude,
    driverLocation.heading,
    topHudOffset,
    bottomControlsOffset,
  ]);

  const handleRegionWillChange = useCallback(
    (feature: any) => {
      if (
        feature?.properties?.isUserInteraction &&
        cameraMode === 'FOLLOW_VEHICLE'
      ) {
        onChangeCameraMode('FREE');
      }
    },
    [cameraMode, onChangeCameraMode],
  );

  const displaySpeed = Math.max(
    0,
    Math.round(speedKmh ?? driverLocation.speed ?? 0),
  );

  return (
    <View style={styles.container}>
      {/* Bản đồ dẫn đường 3D Vector VietMap GL chuẩn Grab / Be */}
      <MapView
        ref={mapRef}
        style={styles.map}
        mapStyle={VIETMAP_CONFIG.STYLE_URL}
        pitchEnabled={true}
        rotateEnabled={true}
        compassEnabled={false}
        onRegionWillChange={handleRegionWillChange}
      >
        <Camera
          ref={cameraRef}
          defaultSettings={{
            centerCoordinate: initialCenterRef.current,
            zoomLevel: 15.8,
            pitch: 42,
            heading: 0,
          }}
        />

        {/* 1. Đường Polyline Chặng Hiện Tại (Đồng bộ hệ màu SmartRide: Viền #0369A1 + Lõi Cyan #0EA5E9) */}
        <ShapeSource id="driverActiveLegSource" shape={activeRouteShape}>
          <LineLayer
            id="driverActiveLegCasingLayer"
            style={{
              lineColor: '#0369A1',
              lineWidth: 11,
              lineCap: 'round',
              lineJoin: 'round',
            }}
          />
          <LineLayer
            id="driverActiveLegCoreLayer"
            style={{
              lineColor: '#0EA5E9',
              lineWidth: 7,
              lineCap: 'round',
              lineJoin: 'round',
            }}
          />
        </ShapeSource>

        {/* 2. Marker Điểm Dừng Kế Tiếp (S_next) & Điểm vừa qua — thuần WebGL chống crash Fabric */}
        <ShapeSource id="driverStopsSource" shape={stopsShape}>
          <CircleLayer
            id="driverStopsPulseLayer"
            style={{
              circleRadius: 20,
              circleColor: ['get', 'color'],
              circleOpacity: 0.22,
            }}
          />
          <CircleLayer
            id="driverStopsHaloLayer"
            style={{
              circleRadius: 13,
              circleColor: '#FFFFFF',
            }}
          />
          <CircleLayer
            id="driverStopsCoreLayer"
            style={{
              circleRadius: 9,
              circleColor: ['get', 'color'],
            }}
          />
        </ShapeSource>

        {/* 3. Hướng di chuyển & Marker Xe Tài Xế — 100% WebGL ShapeSource (chống crash iOS Fabric) */}
        <ShapeSource id="driverHeadingSource" shape={driverHeadingShape}>
          <LineLayer
            id="driverHeadingBeamLayer"
            style={{
              lineColor: '#059669',
              lineWidth: 5.5,
              lineCap: 'round',
              lineOpacity: 0.9,
            }}
          />
        </ShapeSource>

        <ShapeSource id="driverVehicleSource" shape={driverVehicleShape}>
          <CircleLayer
            id="driverVehiclePulseLayer"
            style={{
              circleRadius: 26,
              circleColor: '#0EA5E9',
              circleOpacity: 0.22,
            }}
          />
          <CircleLayer
            id="driverVehicleHaloLayer"
            style={{
              circleRadius: 14,
              circleColor: '#FFFFFF',
            }}
          />
          <CircleLayer
            id="driverVehicleCoreLayer"
            style={{
              circleRadius: 10,
              circleColor: '#0284C7',
            }}
          />
          <CircleLayer
            id="driverVehicleDotLayer"
            style={{
              circleRadius: 3.5,
              circleColor: '#FFFFFF',
            }}
          />
        </ShapeSource>
      </MapView>

      {/* Cụm góc trái: Đồng hồ tốc độ gọn kiểu Grab/Be + Nút "Về giữa" (nổi bật khi đang lệch tâm) + Biển số */}
      <View
        style={[
          styles.leftFloatingControls,
          { bottom: bottomControlsOffset + 12 },
        ]}
        pointerEvents="box-none"
      >
        <View style={styles.speedMiniBadge}>
          <Text style={styles.speedMiniNumber}>{displaySpeed}</Text>
          <Text style={styles.speedMiniUnit}>km/h</Text>
        </View>

        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            onChangeCameraMode('FOLLOW_VEHICLE');
            syncCamera('FOLLOW_VEHICLE', false);
          }}
          style={[
            styles.recenterPillBtn,
            cameraMode !== 'FOLLOW_VEHICLE' && styles.recenterPillBtnHighlight,
          ]}
        >
          <NavigationArrow
            size={15}
            color={cameraMode !== 'FOLLOW_VEHICLE' ? '#FFFFFF' : '#0084D6'}
            weight="fill"
          />
          <Text
            style={[
              styles.recenterPillText,
              cameraMode !== 'FOLLOW_VEHICLE' && styles.recenterPillTextHighlight,
            ]}
          >
            Về giữa
          </Text>
        </Pressable>

        <View style={styles.plateMiniTag}>
          <CarProfile size={12} color="#0284C7" weight="fill" />
          <Text style={styles.plateMiniText}>{licensePlate}</Text>
        </View>
      </View>

      {/* Cụm nút điều khiển nổi góc phải — Neo động ngay phía trên Bottom Sheet */}
      <View
        style={[
          styles.rightFloatingControls,
          { bottom: bottomControlsOffset + 12 },
        ]}
        pointerEvents="box-none"
      >
        {/* Nút 1: Bám sát xe 3D (Grab / Be Follow Mode) */}
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            onChangeCameraMode('FOLLOW_VEHICLE');
            syncCamera('FOLLOW_VEHICLE', false);
          }}
          style={[
            styles.roundControlBtn,
            cameraMode === 'FOLLOW_VEHICLE' && styles.roundControlBtnActive,
          ]}
        >
          <Compass
            size={20}
            color={cameraMode === 'FOLLOW_VEHICLE' ? '#0084D6' : '#334155'}
            weight="fill"
          />
        </Pressable>

        {/* Nút 2: Xem toàn cảnh chặng đường hiện tại (Overview) */}
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            onChangeCameraMode('OVERVIEW');
            syncCamera('OVERVIEW', false);
          }}
          style={[
            styles.roundControlBtn,
            cameraMode === 'OVERVIEW' && styles.roundControlBtnActive,
          ]}
        >
          <ArrowsOutSimple
            size={18}
            color={cameraMode === 'OVERVIEW' ? '#059669' : '#334155'}
            weight="bold"
          />
        </Pressable>

        {/* Nút 3: Mở Google Maps / Apple Maps dẫn đường giọng nói */}
        {onOpenExternalMaps && (
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onOpenExternalMaps();
            }}
            style={[styles.roundControlBtn, styles.externalMapRoundBtn]}
          >
            <NavigationArrow size={18} color="#FFFFFF" weight="fill" />
          </Pressable>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  map: {
    flex: 1,
  },
  leftFloatingControls: {
    position: 'absolute',
    left: 12,
    bottom: 205,
    gap: 7,
    zIndex: 25,
  },
  speedMiniBadge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderWidth: 2,
    borderColor: '#0084D6',
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.md,
    elevation: 6,
  },
  speedMiniNumber: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#0F172A',
    lineHeight: 16,
  },
  speedMiniUnit: {
    fontFamily: FontFamily.semiBold,
    fontSize: 8.5,
    color: '#64748B',
  },
  recenterPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.md,
    elevation: 6,
  },
  recenterPillBtnHighlight: {
    backgroundColor: '#0084D6',
    borderColor: '#0084D6',
  },
  recenterPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#0084D6',
  },
  recenterPillTextHighlight: {
    color: '#FFFFFF',
  },
  plateMiniTag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  plateMiniText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#1E293B',
  },
  rightFloatingControls: {
    position: 'absolute',
    right: 12,
    bottom: 205,
    gap: 8,
    zIndex: 25,
  },
  roundControlBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.md,
    elevation: 6,
  },
  roundControlBtnActive: {
    borderColor: '#0084D6',
    borderWidth: 2,
  },
  externalMapRoundBtn: {
    backgroundColor: '#0084D6',
    borderColor: '#0084D6',
  },
});
