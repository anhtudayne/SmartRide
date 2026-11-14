/**
 * SmartRide — Driver Leg-by-Leg VietMap GL Navigation View (Sprint 6 Tasks 6.7 & 6.8)
 *
 * Bản đồ dẫn đường chuyên dụng cho Tài xế Ô tô sử dụng VietMap GL (`@vietmap/vietmap-gl-react-native`):
 * - Sử dụng VietMap Vector Street Map (`VIETMAP_CONFIG.STYLE_URL`) sắc nét, sáng rõ đồng bộ
 *   với màn hình Tìm chuyến của Hành khách và phong cách Google Maps Navigation.
 * - NGUYÊN TẮC SINGLE ACTIVE LEG (Leg-by-leg):
 *   Tại mỗi thời điểm CHỈ hiển thị duy nhất 1 tuyến đường (`activeLegCoordinates`) từ vị trí
 *   hiện tại của Tài xế đến điểm dừng kế tiếp (`nextStop`) lấy từ VietMap Route API.
 * - Đường Polyline 2 lớp chuẩn Google Maps Navigation: Viền đậm `#1E3A8A` + Lõi xanh tím `#3B49DF`.
 * - Render Markers bằng WebGL `ShapeSource` + `CircleLayer` đa lớp siêu mượt, chống crash iOS Fabric.
 * - Tích hợp nút "▲ Về giữa" bên trái và cụm nút tròn bên phải chuẩn giao diện Google Maps.
 */

import React, { useRef, useEffect, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import {
  MapView,
  Camera,
  ShapeSource,
  LineLayer,
  CircleLayer,
  PointAnnotation,
  type MapViewRef,
  type CameraRef,
} from '@vietmap/vietmap-gl-react-native';
import {
  NavigationArrow,
  ArrowsOutSimple,
  Compass,
  CarProfile,
  Car,
  MapPin,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { VIETMAP_CONFIG } from '@/constants/config';
import { FontFamily } from '@/constants/typography';
import { Shadows } from '@/constants/shadows';
import type { DriverRouteStop } from '@/services/driverService';
import type { DriverGpsPoint } from '@/hooks/useDriverLocationTracking';
import { computeHaversineMeters } from '@/hooks/useDriverLocationTracking';

export type CameraTrackingMode = 'FOLLOW_VEHICLE' | 'OVERVIEW';

interface DriverMapViewProps {
  driverLocation: DriverGpsPoint;
  licensePlate?: string;
  activeLegCoordinates: Array<{ latitude: number; longitude: number }>;
  nextStop: DriverRouteStop | null;
  previousCompletedStop?: DriverRouteStop | null;
  cameraMode: CameraTrackingMode;
  onChangeCameraMode: (mode: CameraTrackingMode) => void;
  onOpenExternalMaps?: () => void;
  isSimulatorMode?: boolean;
}

export const DriverMapView = React.memo(function DriverMapView({
  driverLocation,
  licensePlate = '76A-123.45',
  activeLegCoordinates,
  nextStop,
  previousCompletedStop,
  cameraMode,
  onChangeCameraMode,
  onOpenExternalMaps,
  isSimulatorMode = false,
}: DriverMapViewProps) {
  const mapRef = useRef<MapViewRef>(null);
  const cameraRef = useRef<CameraRef>(null);

  const initialCenterRef = useRef<[number, number]>([
    driverLocation.longitude || 108.7924,
    driverLocation.latitude || 15.1205,
  ]);

  // Chuyển đổi mảng { latitude, longitude } sang chuẩn GeoJSON [lng, lat] cho VietMap GL
  const routeGeoJsonCoords = useMemo<[number, number][]>(() => {
    const source =
      activeLegCoordinates.length >= 2
        ? activeLegCoordinates
        : nextStop
        ? [
            {
              latitude: driverLocation.latitude,
              longitude: driverLocation.longitude,
            },
            {
              latitude: nextStop.latitude,
              longitude: nextStop.longitude,
            },
          ]
        : [];

    return source
      .filter(
        (pt) =>
          pt &&
          Number.isFinite(pt.latitude) &&
          Number.isFinite(pt.longitude) &&
          Math.abs(pt.latitude) > 0.1,
      )
      .map((pt) => [pt.longitude, pt.latitude] as [number, number]);
  }, [activeLegCoordinates, driverLocation.latitude, driverLocation.longitude, nextStop]);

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
      Number.isFinite(previousCompletedStop.latitude) &&
      Number.isFinite(previousCompletedStop.longitude)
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

    if (
      nextStop &&
      Number.isFinite(nextStop.latitude) &&
      Number.isFinite(nextStop.longitude)
    ) {
      const stopColor =
        nextStop.stopType === 'PICKUP'
          ? '#0D6847'
          : nextStop.stopType === 'DROPOFF'
          ? '#EF4444'
          : '#2563EB';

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

  /**
   * Căn chỉnh camera VietMap GL theo chế độ `FOLLOW_VEHICLE` hoặc `OVERVIEW`
   */
  const syncCamera = useCallback(
    (mode: CameraTrackingMode) => {
      if (!cameraRef.current) return;

      if (mode === 'FOLLOW_VEHICLE' || !nextStop) {
        cameraRef.current.setCamera({
          centerCoordinate: [driverLocation.longitude, driverLocation.latitude],
          zoomLevel: 15.2,
          animationDuration: 700,
          animationMode: 'flyTo',
        });
        return;
      }

      // Chế độ OVERVIEW: căn vừa vặn toàn bộ tuyến đường của chặng hiện tại
      const distMeters = computeHaversineMeters(
        driverLocation.latitude,
        driverLocation.longitude,
        nextStop.latitude,
        nextStop.longitude,
      );

      if (distMeters <= 60) {
        cameraRef.current.setCamera({
          centerCoordinate: [nextStop.longitude, nextStop.latitude],
          zoomLevel: 16.5,
          animationDuration: 600,
          animationMode: 'flyTo',
        });
        return;
      }

      const ptsToFit: [number, number][] =
        routeGeoJsonCoords.length >= 2
          ? routeGeoJsonCoords
          : [
              [driverLocation.longitude, driverLocation.latitude],
              [nextStop.longitude, nextStop.latitude],
            ];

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
        // Thêm đệm tối thiểu để bounding box không quá sát mép
        const lngPad = Math.max(0.002, (maxLng - minLng) * 0.12);
        const latPad = Math.max(0.002, (maxLat - minLat) * 0.12);
        cameraRef.current.fitBounds(
          [maxLng + lngPad, maxLat + latPad],
          [minLng - lngPad, minLat - latPad],
          [165, 48, 250, 48],
          850,
        );
      }
    },
    [
      driverLocation.latitude,
      driverLocation.longitude,
      nextStop,
      routeGeoJsonCoords,
    ],
  );

  // Đồng bộ camera khi đổi chế độ cameraMode hoặc khi chuyển chặng kế tiếp
  useEffect(() => {
    const timer = setTimeout(() => {
      syncCamera(cameraMode);
    }, 150);
    return () => clearTimeout(timer);
  }, [cameraMode, nextStop?.id, syncCamera]);

  // Ở chế độ FOLLOW_VEHICLE, camera nhẹ nhàng bay theo toạ độ xe khi xe di chuyển
  useEffect(() => {
    if (cameraMode === 'FOLLOW_VEHICLE' && cameraRef.current) {
      cameraRef.current.setCamera({
        centerCoordinate: [driverLocation.longitude, driverLocation.latitude],
        zoomLevel: 15.5,
        animationDuration: 650,
        animationMode: 'flyTo',
      });
    }
  }, [cameraMode, driverLocation.latitude, driverLocation.longitude]);

  return (
    <View style={styles.container}>
      {/* Bản đồ 2D Vector VietMap GL sáng rõ chuẩn Google Maps */}
      <MapView
        ref={mapRef}
        style={styles.map}
        mapStyle={VIETMAP_CONFIG.STYLE_URL}
        pitchEnabled={false}
      >
        <Camera
          ref={cameraRef}
          centerCoordinate={initialCenterRef.current}
          zoomLevel={13}
          animationMode="flyTo"
          pitch={0}
        />

        {/* 1. Đường Polyline Chặng Hiện Tại (Viền đậm #1E3A8A + Lõi xanh tím #3B49DF chuẩn Google Maps) */}
        <ShapeSource id="driverActiveLegSource" shape={activeRouteShape}>
          <LineLayer
            id="driverActiveLegCasingLayer"
            style={{
              lineColor: '#1E3A8A',
              lineWidth: 10,
              lineCap: 'round',
              lineJoin: 'round',
            }}
          />
          <LineLayer
            id="driverActiveLegCoreLayer"
            style={{
              lineColor: '#3B49DF',
              lineWidth: 6.5,
              lineCap: 'round',
              lineJoin: 'round',
            }}
          />
        </ShapeSource>

        {/* 2. Marker Điểm Dừng Kế Tiếp (S_next) & Điểm vừa qua */}
        <ShapeSource id="driverStopsSource" shape={stopsShape}>
          <CircleLayer
            id="driverStopsPulseLayer"
            style={{
              circleRadius: 18,
              circleColor: ['get', 'color'],
              circleOpacity: 0.22,
            }}
          />
          <CircleLayer
            id="driverStopsHaloLayer"
            style={{
              circleRadius: 12,
              circleColor: '#FFFFFF',
            }}
          />
          <CircleLayer
            id="driverStopsCoreLayer"
            style={{
              circleRadius: 8.5,
              circleColor: ['get', 'color'],
            }}
          />
        </ShapeSource>

        {/* 2b. Marker Ghim Điểm Dừng Kế Tiếp (Pickup / Dropoff Pin có icon) */}
        {nextStop &&
          Number.isFinite(nextStop.latitude) &&
          Number.isFinite(nextStop.longitude) &&
          Math.abs(nextStop.latitude) > 0.1 && (
            <PointAnnotation
              id={`next_stop_pin_${nextStop.id}`}
              coordinate={[nextStop.longitude, nextStop.latitude]}
              anchor={{ x: 0.5, y: 1.0 }}
            >
              <View style={styles.stopPinContainer}>
                <View
                  style={[
                    styles.stopPinBadge,
                    {
                      backgroundColor:
                        nextStop.stopType === 'PICKUP'
                          ? '#0D6847'
                          : nextStop.stopType === 'DROPOFF'
                          ? '#EF4444'
                          : '#1E3A8A',
                    },
                  ]}
                >
                  <MapPin size={15} color="#FFFFFF" weight="fill" />
                  <Text style={styles.stopPinText} numberOfLines={1}>
                    {nextStop.stopType === 'PICKUP'
                      ? `Đón ${nextStop.passengerName ? `• ${nextStop.passengerName}` : ''}`
                      : nextStop.stopType === 'DROPOFF'
                      ? `Trả ${nextStop.passengerName ? `• ${nextStop.passengerName}` : ''}`
                      : 'Điểm đến'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.stopPinTriangle,
                    {
                      borderTopColor:
                        nextStop.stopType === 'PICKUP'
                          ? '#0D6847'
                          : nextStop.stopType === 'DROPOFF'
                          ? '#EF4444'
                          : '#1E3A8A',
                    },
                  ]}
                />
              </View>
            </PointAnnotation>
          )}

        {/* 3. Marker Xe Ô Tô Tài Xế — Biểu tượng Chuyến xe chuẩn Navigation kèm hướng xoay */}
        {Number.isFinite(driverLocation.latitude) &&
          Number.isFinite(driverLocation.longitude) &&
          Math.abs(driverLocation.latitude) > 0.1 && (
            <PointAnnotation
              id="driverVehicleMarker"
              coordinate={[driverLocation.longitude, driverLocation.latitude]}
              anchor={{ x: 0.5, y: 0.5 }}
            >
              <View style={styles.carMarkerContainer}>
                {/* Vòng hào quang Radar nhấp nháy phát sóng */}
                <View style={styles.carMarkerPulseRing} />

                {/* Huy hiệu Icon Xe Ô tô (Chuyến xe) xoay linh hoạt theo Heading */}
                <View
                  style={[
                    styles.carMarkerBadge,
                    {
                      transform: [
                        { rotate: `${driverLocation.heading || 0}deg` },
                      ],
                    },
                  ]}
                >
                  {/* Mũi tên chỉ hướng đi ở đỉnh đầu xe */}
                  <View style={styles.carHeadingArrow} />
                  <Car size={24} color="#FFFFFF" weight="fill" />
                </View>
              </View>
            </PointAnnotation>
          )}
      </MapView>

      {/* Nút "▲ Về giữa" góc trái dưới (Chuẩn thiết kế Google Maps Navigation ảnh 2) */}
      <View style={styles.leftFloatingControls} pointerEvents="box-none">
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            onChangeCameraMode('FOLLOW_VEHICLE');
            syncCamera('FOLLOW_VEHICLE');
          }}
          style={styles.recenterPillBtn}
        >
          <NavigationArrow size={17} color="#0D6847" weight="fill" />
          <Text style={styles.recenterPillText}>Về giữa</Text>
        </Pressable>

        {/* Nhãn biển số xe tài xế nhỏ gọn */}
        <View style={styles.plateMiniTag}>
          <CarProfile size={13} color="#2563EB" weight="fill" />
          <Text style={styles.plateMiniText}>{licensePlate}</Text>
        </View>
      </View>

      {/* Cụm nút điều khiển nổi góc phải (Chuẩn Google Maps Navigation ảnh 2) */}
      <View style={styles.rightFloatingControls} pointerEvents="box-none">
        {/* Nút 1: La bàn / Bám sát xe */}
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            onChangeCameraMode('FOLLOW_VEHICLE');
            syncCamera('FOLLOW_VEHICLE');
          }}
          style={[
            styles.roundControlBtn,
            cameraMode === 'FOLLOW_VEHICLE' && styles.roundControlBtnActive,
          ]}
        >
          <Compass
            size={22}
            color={cameraMode === 'FOLLOW_VEHICLE' ? '#DC2626' : '#334155'}
            weight="fill"
          />
        </Pressable>

        {/* Nút 2: Xem toàn cảnh chặng đường hiện tại (Overview) */}
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            onChangeCameraMode('OVERVIEW');
            syncCamera('OVERVIEW');
          }}
          style={[
            styles.roundControlBtn,
            cameraMode === 'OVERVIEW' && styles.roundControlBtnActive,
          ]}
        >
          <ArrowsOutSimple
            size={20}
            color={cameraMode === 'OVERVIEW' ? '#0D6847' : '#334155'}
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
            <NavigationArrow size={20} color="#FFFFFF" weight="fill" />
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
    left: 14,
    bottom: 245,
    gap: 8,
    zIndex: 25,
  },
  recenterPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.md,
    elevation: 6,
  },
  recenterPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#0D6847',
  },
  plateMiniTag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  plateMiniText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#1E293B',
  },
  rightFloatingControls: {
    position: 'absolute',
    right: 14,
    bottom: 245,
    gap: 10,
    zIndex: 25,
  },
  roundControlBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.md,
    elevation: 6,
  },
  roundControlBtnActive: {
    borderColor: '#0D6847',
    borderWidth: 2,
  },
  externalMapRoundBtn: {
    backgroundColor: '#0D6847',
    borderColor: '#0D6847',
  },

  // ─── Biểu Tượng Xe Ô Tô Tài Xế (Chuyến xe) ───
  carMarkerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 76,
    height: 76,
  },
  carMarkerPulseRing: {
    position: 'absolute',
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: 'rgba(37, 99, 235, 0.18)',
    borderWidth: 1.5,
    borderColor: 'rgba(37, 99, 235, 0.35)',
  },
  carMarkerBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    ...Shadows.md,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
  },
  carHeadingArrow: {
    position: 'absolute',
    top: -5,
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderBottomWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#1D4ED8',
  },
  carPlateTag: {
    position: 'absolute',
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.6)',
  },
  carPlateText: {
    fontFamily: FontFamily.bold,
    fontSize: 9.5,
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },

  // ─── Biểu Tượng Điểm Dừng (Pickup / Dropoff Pin) ───
  stopPinContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopPinBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    ...Shadows.md,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    maxWidth: 160,
  },
  stopPinText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  stopPinTriangle: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginTop: -1,
  },
});
