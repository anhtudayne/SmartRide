/**
 * SmartRide — SmartMapView Component
 *
 * Wrapper chuẩn hoá VietMap GL cho toàn bộ ứng dụng:
 * - Hỗ trợ camera điều hướng
 * - Bắt sự kiện onMapIdle -> Reverse Geocode tâm bản đồ
 * - Vẽ điểm Marker (Điểm đón, Điểm trả, Vị trí xe)
 * - Vẽ đường Polyline (Tuyến đường chuyến đi)
 */

import React, { useRef, useState, useCallback, forwardRef, useImperativeHandle } from 'react';
import { View, StyleSheet, Text, StyleProp, ViewStyle } from 'react-native';
import {
  MapView,
  Camera,
  ShapeSource,
  LineLayer,
  FillLayer,
  CircleLayer,
  type MapViewRef,
  type CameraRef,
} from '@vietmap/vietmap-gl-react-native';
import { Ionicons } from '@expo/vector-icons';
import { VIETMAP_CONFIG } from '@/constants/config';
import { geoService } from '@/services/geoService';

export interface MarkerPoint {
  id: string;
  lat: number;
  lng: number;
  title?: string;
  type?: 'origin' | 'destination' | 'pickup' | 'dropoff' | 'vehicle' | 'custom';
  color?: string;
}

export interface MapPolygon {
  id: string;
  geoJson: any; // Feature hoặc FeatureCollection hoặc Polygon Geometry
  fillColor?: string;
  fillOpacity?: number;
  strokeColor?: string;
  strokeWidth?: number;
}

export interface SmartMapViewProps {
  styleURL?: string;
  initialCenter?: [number, number]; // [lng, lat]
  initialZoom?: number;
  markers?: MarkerPoint[];
  routeCoordinates?: [number, number][]; // Mảng các điểm [lng, lat]
  routeColor?: string;
  polygons?: MapPolygon[];
  showCenterPin?: boolean;
  centerPinColor?: string;
  onCenterChange?: (location: { lat: number; lng: number; address?: string }) => void;
  onPressMap?: (coords: { lat: number; lng: number }) => void;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export interface SmartMapViewRefHandle {
  setCamera: (center: [number, number], zoomLevel?: number, duration?: number) => void;
  flyTo: (center: [number, number], zoomLevel?: number, duration?: number) => void;
  fitBounds: (ne: [number, number], sw: [number, number], padding?: number | number[], duration?: number) => void;
}

export const SmartMapView = forwardRef<SmartMapViewRefHandle, SmartMapViewProps>(
  (
    {
      styleURL,
      initialCenter = [106.7009, 10.7769], // Mặc định TP.HCM [lng, lat]
      initialZoom = 14,
      markers = [],
      routeCoordinates = [],
      routeColor = '#0066FF',
      polygons = [],
      showCenterPin = false,
      centerPinColor = '#FF3B30',
      onCenterChange,
      onPressMap,
      children,
      style,
    },
    ref,
  ) => {
    const mapRef = useRef<MapViewRef>(null);
    const cameraRef = useRef<CameraRef>(null);
    const lockedInitialCenterRef = useRef<[number, number]>(initialCenter);
    const lockedInitialZoomRef = useRef<number>(initialZoom);
    const onCenterChangeRef = useRef(onCenterChange);
    onCenterChangeRef.current = onCenterChange;
    const onPressMapRef = useRef(onPressMap);
    onPressMapRef.current = onPressMap;
    const lastReverseCoordRef = useRef<{ lat: number; lng: number } | null>(null);
    const [isReverseLoading, setIsReverseLoading] = useState(false);

    useImperativeHandle(ref, () => ({
      setCamera: (center: [number, number], zoomLevel = 15, duration = 800) => {
        cameraRef.current?.setCamera({
          centerCoordinate: center,
          zoomLevel,
          animationDuration: duration,
          animationMode: 'flyTo',
        });
      },
      flyTo: (center: [number, number], zoomLevel = 15, duration = 1000) => {
        cameraRef.current?.setCamera({
          centerCoordinate: center,
          zoomLevel,
          animationDuration: duration,
          animationMode: 'flyTo',
        });
      },
      fitBounds: (ne: [number, number], sw: [number, number], padding = 50, duration = 1000) => {
        cameraRef.current?.fitBounds(ne, sw, padding, duration);
      },
    }));

    const activeStyleURL =
      styleURL ||
      `https://maps.vietmap.vn/api/maps/light/styles.json?apikey=${VIETMAP_CONFIG.TILEMAP_KEY}`;

    const handleMapIdle = useCallback(async (event: any) => {
      if (!onCenterChangeRef.current) return;

      let centerCoords = event?.geometry?.coordinates || event?.properties?.center;
      if ((!centerCoords || centerCoords.length < 2) && mapRef.current && (mapRef.current as any).getCenter) {
        try {
          centerCoords = await (mapRef.current as any).getCenter();
        } catch {
          // ignore
        }
      }
      if (!centerCoords || centerCoords.length < 2) return;

      const [lng, lat] = centerCoords;
      if (!lat || !lng || isNaN(lat) || isNaN(lng) || lat < 7 || lat > 25 || lng < 100 || lng > 112) {
        onCenterChangeRef.current({ lat: lat || 0, lng: lng || 0 });
        return;
      }

      // Chống gọi lặp Reverse Geocode ở cùng 1 toạ độ gây vòng lặp re-render
      if (
        lastReverseCoordRef.current &&
        Math.abs(lastReverseCoordRef.current.lat - lat) < 0.00003 &&
        Math.abs(lastReverseCoordRef.current.lng - lng) < 0.00003
      ) {
        return;
      }
      lastReverseCoordRef.current = { lat, lng };

      setIsReverseLoading(true);

      try {
        const rev = await geoService.reverseGeocode(lat, lng, 2);
        onCenterChangeRef.current?.({ lat, lng, address: rev.address });
      } catch {
        onCenterChangeRef.current?.({ lat, lng });
      } finally {
        setIsReverseLoading(false);
      }
    }, []);

    const handleMapPress = useCallback((feature: any) => {
      const coords = feature?.geometry?.coordinates;
      if (coords && coords.length >= 2 && onPressMapRef.current) {
        onPressMapRef.current({ lng: coords[0], lat: coords[1] });
      }
    }, []);

    // Chuẩn bị GeoJSON Route Line (luôn giữ ShapeSource cố định để tránh lỗi Fabric recycle view)
    const routeGeoJson: any = {
      type: 'FeatureCollection',
      features:
        routeCoordinates.length > 1
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: routeCoordinates,
                },
              },
            ]
          : [],
    };

    // Chuẩn bị GeoJSON Markers bằng CircleLayer (không dùng PointAnnotation để tránh crash RCTComponentViewRegistry trên iOS Fabric)
    const markersGeoJson: any = {
      type: 'FeatureCollection',
      features: markers
        .filter((m) => m.lat && m.lng)
        .map((m) => ({
          type: 'Feature',
          id: m.id,
          properties: {
            id: m.id,
            color: m.color || '#0066FF',
            title: m.title || '',
          },
          geometry: {
            type: 'Point',
            coordinates: [m.lng, m.lat],
          },
        })),
    };

    return (
      <View style={[styles.container, style]}>
        <MapView
          ref={mapRef}
          style={styles.map}
          mapStyle={activeStyleURL}
          onRegionDidChange={handleMapIdle}
          onPress={handleMapPress}
          pitchEnabled={false}
        >
          <Camera
            ref={cameraRef}
            centerCoordinate={lockedInitialCenterRef.current}
            zoomLevel={lockedInitialZoomRef.current}
            animationMode="flyTo"
            pitch={0}
          />

          {/* Vẽ Polyline tuyến đường */}
          <ShapeSource id="smartRideRouteSource" shape={routeGeoJson}>
            <LineLayer
              id="smartRideRouteLayer"
              style={{
                lineColor: routeColor,
                lineWidth: 5,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
          </ShapeSource>

          {/* Vẽ Polygons (ví dụ vùng Isochrone Đón/Trả) */}
          {polygons.map((poly) => {
            if (!poly.geoJson) return null;
            const shape =
              poly.geoJson.type === 'FeatureCollection' || poly.geoJson.type === 'Feature'
                ? poly.geoJson
                : { type: 'Feature', geometry: poly.geoJson, properties: {} };
            return (
              <ShapeSource key={poly.id} id={`shape_${poly.id}`} shape={shape}>
                <FillLayer
                  id={`fill_${poly.id}`}
                  style={{
                    fillColor: poly.fillColor || '#00C853',
                    fillOpacity: poly.fillOpacity ?? 0.25,
                  }}
                />
                <LineLayer
                  id={`line_${poly.id}`}
                  style={{
                    lineColor: poly.strokeColor || poly.fillColor || '#00C853',
                    lineWidth: poly.strokeWidth ?? 2,
                  }}
                />
              </ShapeSource>
            );
          })}

          {/* Render Markers bằng 2 lớp WebGL CircleLayer (viền trắng + chấm màu) siêu mượt và hợp lệ 100% với VietMap GL */}
          <ShapeSource id="smartRideMarkersSource" shape={markersGeoJson}>
            <CircleLayer
              id="smartRideMarkersHaloLayer"
              style={{
                circleRadius: 11,
                circleColor: '#FFFFFF',
              }}
            />
            <CircleLayer
              id="smartRideMarkersLayer"
              style={{
                circleRadius: 8,
                circleColor: ['get', 'color'],
              }}
            />
          </ShapeSource>

          {children as any}
        </MapView>

        {/* Ghim giữa màn hình khi chế độ chọn điểm (luôn giữ cấu trúc View ổn định, dùng opacity thay vì mount/unmount) */}
        <View
          style={[styles.centerPinWrapper, { opacity: showCenterPin ? 1 : 0 }]}
          pointerEvents="none"
        >
          <View style={styles.centerPinInner}>
            <Ionicons name="location" size={38} color={centerPinColor} />
            <View style={styles.centerPinShadow} />
          </View>
          <View style={[styles.loadingBubble, { opacity: isReverseLoading ? 1 : 0 }]}>
            <Text style={styles.loadingText}>Đang nhận diện vị trí...</Text>
          </View>
        </View>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
  },
  map: {
    flex: 1,
  },
  markerBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  centerPinWrapper: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerPinInner: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -19, // Đầu kim chạm chuẩn xác vào tâm toạ độ bản đồ
  },
  centerPinShadow: {
    width: 10,
    height: 4,
    borderRadius: 5,
    backgroundColor: 'rgba(0,0,0,0.3)',
    marginTop: -4,
  },
  loadingBubble: {
    position: 'absolute',
    top: -45,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  loadingText: {
    fontSize: 12,
    color: '#333',
    marginLeft: 6,
    fontWeight: '500',
  },
});
