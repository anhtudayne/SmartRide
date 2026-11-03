/**
 * SmartRide — VietMap Test Screen
 *
 * Màn hình thử nghiệm đầy đủ các tính năng VietMap GL & VietMap REST APIs:
 * 1. Hiển thị bản đồ VietMap (Sáng / Tối / Vệ tinh)
 * 2. Lấy vị trí hiện tại của người dùng (GPS với fallback thông minh)
 * 3. Ô tìm kiếm điểm đón (Pickup) & điểm đến (Destination)
 * 4. Gợi ý địa điểm theo thời gian thực (VietMap Autocomplete API & Place Detail API)
 * 5. Quick chips các địa danh phổ biến TP.HCM (Sân bay, Bến Thành, Landmark 81...)
 * 6. Vẽ đường đi giữa 2 điểm (VietMap Routing API + ShapeSource / LineLayer)
 * 7. Hiển thị thông tin lộ trình (Khoảng cách km, thời gian phút, giá cước ước tính)
 * 8. Chuyển đổi phương tiện: 🚗 Ô tô / 🏍️ Xe máy
 * 9. Danh sách chỉ dẫn đường đi từng bước (Turn-by-turn navigation steps)
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Pressable,
  TextInput,
  FlatList,
  Alert,
  ActivityIndicator,
  ScrollView,
  Keyboard,
  TouchableOpacity,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Colors,
  BRAND_COLOR,
  TEXT_PRIMARY,
  TEXT_SECONDARY,
  TEXT_DISABLED,
} from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { VIETMAP_CONFIG } from '@/constants/config';

// ─── VietMap GL imports ───
import {
  MapView,
  Camera,
  PointAnnotation,
  ShapeSource,
  LineLayer,
  type MapViewRef,
  type CameraRef,
} from '@vietmap/vietmap-gl-react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// ─── Map Styles ───
const MAP_STYLES = {
  light: `https://maps.vietmap.vn/api/maps/light/styles.json?apikey=${VIETMAP_CONFIG.TILEMAP_KEY}`,
  dark: `https://maps.vietmap.vn/api/maps/dark/styles.json?apikey=${VIETMAP_CONFIG.TILEMAP_KEY}`,
  raster: `https://maps.vietmap.vn/api/maps/raster/styles.json?apikey=${VIETMAP_CONFIG.TILEMAP_KEY}`,
};
type MapStyleKey = keyof typeof MAP_STYLES;

// ─── Default TP.HCM coordinates ───
const DEFAULT_COORDS: [number, number] = [106.7009, 10.7769]; // [lng, lat]

// ─── Popular Destinations in TP.HCM ───
interface PopularPlace {
  id: string;
  name: string;
  address: string;
  coordinate: [number, number];
  icon: string;
}

const POPULAR_PLACES: PopularPlace[] = [
  {
    id: 'tan-son-nhat',
    name: 'Sân bay Tân Sơn Nhất',
    address: 'Đường Trường Sơn, P.2, Q.Tân Bình',
    coordinate: [106.6611, 10.8188],
    icon: 'airplane',
  },
  {
    id: 'ben-thanh',
    name: 'Chợ Bến Thành',
    address: 'Lê Lợi, P.Bến Thành, Q.1',
    coordinate: [106.698, 10.7725],
    icon: 'cart',
  },
  {
    id: 'landmark-81',
    name: 'Landmark 81',
    address: '720A Điện Biên Phủ, P.22, Q.Bình Thạnh',
    coordinate: [106.7218, 10.7952],
    icon: 'business',
  },
  {
    id: 'nha-tho-duc-ba',
    name: 'Nhà thờ Đức Bà',
    address: '01 Công Xã Paris, P.Bến Nghé, Q.1',
    coordinate: [106.6991, 10.7797],
    icon: 'bonfire',
  },
  {
    id: 'dinh-doc-lap',
    name: 'Dinh Độc Lập',
    address: '135 Nam Kỳ Khởi Nghĩa, P.Bến Thành, Q.1',
    coordinate: [106.6953, 10.7774],
    icon: 'library',
  },
  {
    id: 'dai-hoc-bach-khoa',
    name: 'ĐH Bách Khoa (CS1)',
    address: '268 Lý Thường Kiệt, P.14, Q.10',
    coordinate: [106.6578, 10.7721],
    icon: 'school',
  },
];

// ─── Location Point Interface ───
interface LocationPoint {
  name: string;
  address: string;
  coordinate: [number, number]; // [lng, lat]
}

// ─── Autocomplete Result Interface ───
interface AutocompleteItem {
  ref_id: string;
  name: string;
  address: string;
  display: string;
  distance?: number;
}

// ─── Route Info Interface ───
interface RouteInfo {
  distanceKm: number;
  timeMinutes: number;
  coordinates: [number, number][]; // [lng, lat][]
  bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  instructions: Array<{
    text: string;
    distance: number;
    street_name: string;
  }>;
}

/**
 * Thuật toán giải mã chuỗi mã hoá polyline của VietMap/Google sang danh sách toạ độ [lng, lat]
 */
function decodePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;

  while (index < len) {
    let b;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push([lng * 1e-5, lat * 1e-5]);
  }
  return points;
}

export default function VietMapTestScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapViewRef>(null);
  const cameraRef = useRef<CameraRef>(null);

  // Map state
  const [mapStyle, setMapStyle] = useState<MapStyleKey>('light');
  const [mapReady, setMapReady] = useState(false);

  // User location
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [isLoadingLocation, setIsLoadingLocation] = useState(false);
  const [locationNote, setLocationNote] = useState<string | null>(null);

  // Search points
  const [origin, setOrigin] = useState<LocationPoint | null>(null);
  const [destination, setDestination] = useState<LocationPoint | null>(null);

  // Text inputs
  const [originText, setOriginText] = useState('');
  const [destText, setDestText] = useState('');

  // Active searching mode ('origin' | 'destination' | null)
  const [activeSearchType, setActiveSearchType] = useState<'origin' | 'destination' | null>(null);
  const [suggestions, setSuggestions] = useState<AutocompleteItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Routing state
  const [vehicle, setVehicle] = useState<'car' | 'motorcycle'>('motorcycle');
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  // ─── 1. Get Current User Location ───
  const fetchUserLocation = useCallback(async () => {
    setIsLoadingLocation(true);
    setLocationNote(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationNote('Chưa cấp quyền GPS. Dùng toạ độ TP.HCM');
        const defaultPoint: LocationPoint = {
          name: 'Vị trí mặc định (TP.HCM)',
          address: 'Quận 1, TP. Hồ Chí Minh',
          coordinate: DEFAULT_COORDS,
        };
        setUserLocation(DEFAULT_COORDS);
        setOrigin(defaultPoint);
        setOriginText('📍 ' + defaultPoint.name);
        return;
      }

      // Thử lấy vị trí gần nhất trước (nhanh nhất)
      let loc = await Location.getLastKnownPositionAsync({});
      if (!loc) {
        // Lấy vị trí thời gian thực với balanced accuracy
        loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
      }

      if (loc) {
        const coords: [number, number] = [loc.coords.longitude, loc.coords.latitude];
        setUserLocation(coords);
        const userPoint: LocationPoint = {
          name: 'Vị trí hiện tại của tôi',
          address: `${coords[1].toFixed(5)}, ${coords[0].toFixed(5)}`,
          coordinate: coords,
        };
        setOrigin(userPoint);
        setOriginText('📍 Vị trí của tôi');
        setLocationNote(null);
        cameraRef.current?.flyTo(coords, 1200);
      }
    } catch (error) {
      console.warn('Lỗi lấy vị trí GPS:', error);
      setLocationNote('Không bắt được GPS (máy ảo). Dùng toạ độ TP.HCM');
      // Fallback vị trí mặc định TP.HCM
      const defaultPoint: LocationPoint = {
        name: 'Vị trí mặc định (TP.HCM)',
        address: 'Quận 1, TP. Hồ Chí Minh',
        coordinate: DEFAULT_COORDS,
      };
      setUserLocation(DEFAULT_COORDS);
      setOrigin(defaultPoint);
      setOriginText('📍 ' + defaultPoint.name);
    } finally {
      setIsLoadingLocation(false);
    }
  }, []);

  useEffect(() => {
    fetchUserLocation();
  }, [fetchUserLocation]);

  // ─── 2. Search Autocomplete (VietMap API) ───
  useEffect(() => {
    const query = activeSearchType === 'origin' ? originText : destText;

    if (!activeSearchType || !query || query.trim().length < 2 || query.startsWith('📍')) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const focusParam = userLocation
          ? `&focus=${userLocation[1]},${userLocation[0]}`
          : '';
        const url = `https://maps.vietmap.vn/api/autocomplete/v3?apikey=${VIETMAP_CONFIG.API_KEY}&text=${encodeURIComponent(
          query.trim()
        )}${focusParam}`;

        const res = await fetch(url);
        const data = await res.json();
        if (Array.isArray(data)) {
          setSuggestions(data);
        } else {
          setSuggestions([]);
        }
      } catch (err) {
        console.warn('Autocomplete fetch error:', err);
        setSuggestions([]);
      } finally {
        setIsSearching(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [originText, destText, activeSearchType, userLocation]);

  // ─── 3. Select Place from Suggestion ───
  const selectSuggestion = async (item: AutocompleteItem) => {
    Keyboard.dismiss();
    setSuggestions([]);
    try {
      // Gọi VietMap Place Detail v4 API để lấy toạ độ chính xác
      const placeUrl = `https://maps.vietmap.vn/api/place/v4?apikey=${VIETMAP_CONFIG.API_KEY}&refid=${encodeURIComponent(
        item.ref_id
      )}`;
      const res = await fetch(placeUrl);
      const detail = await res.json();

      if (detail && detail.lat && detail.lng) {
        const point: LocationPoint = {
          name: item.name || detail.name || 'Địa điểm đã chọn',
          address: item.display || detail.display || item.address || '',
          coordinate: [detail.lng, detail.lat],
        };

        if (activeSearchType === 'origin') {
          setOrigin(point);
          setOriginText(point.name);
        } else {
          setDestination(point);
          setDestText(point.name);
        }

        cameraRef.current?.flyTo([detail.lng, detail.lat], 1200);
      }
    } catch (err) {
      console.warn('Place detail fetch error:', err);
      Alert.alert('Lỗi', 'Không lấy được thông tin toạ độ địa điểm này.');
    } finally {
      setActiveSearchType(null);
    }
  };

  // ─── 4. Select Popular Place ───
  const selectPopularPlace = (place: PopularPlace) => {
    Keyboard.dismiss();
    setSuggestions([]);
    setActiveSearchType(null);
    const point: LocationPoint = {
      name: place.name,
      address: place.address,
      coordinate: place.coordinate,
    };
    setDestination(point);
    setDestText(place.name);
    cameraRef.current?.flyTo(place.coordinate, 1200);
  };

  // ─── 5. Calculate Route (VietMap Routing API) ───
  const calculateRoute = useCallback(
    async (startPt: LocationPoint, endPt: LocationPoint, vehicleType: 'car' | 'motorcycle') => {
      setIsLoadingRoute(true);
      try {
        const start = startPt.coordinate;
        const end = endPt.coordinate;

        // vehicle: 'car' | 'motorcycle' (hoặc 'bike')
        const vehicleParam = vehicleType === 'car' ? 'car' : 'motorcycle';
        const routeUrl = `https://maps.vietmap.vn/api/route/v3?apikey=${VIETMAP_CONFIG.API_KEY}&point=${start[1]},${start[0]}&point=${end[1]},${end[0]}&vehicle=${vehicleParam}`;

        const res = await fetch(routeUrl);
        const data = await res.json();

        if (data.code === 'OK' && data.paths && data.paths.length > 0) {
          const path = data.paths[0];
          const coords = decodePolyline(path.points);

          const distanceKm = Math.round((path.distance / 1000) * 10) / 10;
          const timeMinutes = Math.round(path.time / 60000);

          setRouteInfo({
            distanceKm,
            timeMinutes,
            coordinates: coords,
            bbox: path.bbox,
            instructions: path.instructions || [],
          });

          // Fit Camera to route bounds
          if (path.bbox && path.bbox.length === 4) {
            const [minLng, minLat, maxLng, maxLat] = path.bbox;
            cameraRef.current?.fitBounds(
              [maxLng, maxLat],
              [minLng, minLat],
              [140, 50, 240, 50],
              1000
            );
          }
        } else {
          Alert.alert('Không tìm thấy đường đi', 'VietMap không tìm được tuyến đường giữa 2 điểm này.');
        }
      } catch (err) {
        console.warn('Lỗi tìm đường VietMap:', err);
        Alert.alert('Lỗi tìm đường', 'Không thể kết nối đến máy chủ VietMap Routing.');
      } finally {
        setIsLoadingRoute(false);
      }
    },
    []
  );

  // Tự động vẽ đường khi có cả 2 điểm
  useEffect(() => {
    if (origin && destination) {
      calculateRoute(origin, destination, vehicle);
    }
  }, [origin, destination, vehicle, calculateRoute]);

  // Hoán đổi điểm đi / điểm đến
  const swapLocations = () => {
    const tempOrigin = origin;
    const tempOriginText = originText;
    setOrigin(destination);
    setOriginText(destText);
    setDestination(tempOrigin);
    setDestText(tempOriginText);
  };

  // Đổi Map Style
  const cycleMapStyle = useCallback(() => {
    const allStyles: MapStyleKey[] = ['light', 'dark', 'raster'];
    const currentIdx = allStyles.indexOf(mapStyle);
    const nextIdx = (currentIdx + 1) % allStyles.length;
    setMapStyle(allStyles[nextIdx]);
  }, [mapStyle]);

  // Bay về vị trí hiện tại
  const flyToUserLocation = useCallback(() => {
    if (userLocation) {
      cameraRef.current?.flyTo(userLocation, 1200);
    } else {
      fetchUserLocation();
    }
  }, [userLocation, fetchUserLocation]);

  // Xoá lộ trình
  const clearRoute = () => {
    setDestination(null);
    setDestText('');
    setRouteInfo(null);
    setShowInstructions(false);
    if (origin) {
      cameraRef.current?.flyTo(origin.coordinate, 1200);
    }
  };

  // Tạo GeoJSON cho LineLayer
  const routeGeoJSON: any = routeInfo
    ? {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: routeInfo.coordinates,
            },
          },
        ],
      }
    : null;

  // Tính tiền ước tính
  const calculateFare = (distanceKm: number, vehicleType: 'car' | 'motorcycle') => {
    if (vehicleType === 'motorcycle') {
      const base = 12000;
      return Math.round(base + distanceKm * 6000);
    } else {
      const base = 25000;
      return Math.round(base + distanceKm * 13000);
    }
  };

  return (
    <View style={styles.container}>
      {/* ─── Bản đồ VietMap GL ─── */}
      <MapView
        ref={mapRef}
        style={styles.map}
        mapStyle={MAP_STYLES[mapStyle]}
        onDidFinishLoadingMap={() => setMapReady(true)}
      >
        <Camera
          ref={cameraRef}
          defaultSettings={{
            centerCoordinate: DEFAULT_COORDS,
            zoomLevel: 13,
          }}
        />

        {/* Tuyến đường (Route Line) */}
        {routeGeoJSON && (
          <ShapeSource id="vietmapRouteSource" shape={routeGeoJSON}>
            {/* Lớp viền shadow của line */}
            <LineLayer
              id="vietmapRouteShadow"
              style={{
                lineColor: '#1E3A8A',
                lineWidth: 8,
                lineOpacity: 0.3,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
            {/* Lớp màu chính của line */}
            <LineLayer
              id="vietmapRouteLine"
              style={{
                lineColor: vehicle === 'car' ? '#2563EB' : BRAND_COLOR,
                lineWidth: 5,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
          </ShapeSource>
        )}

        {/* Điểm đón (Origin Marker) */}
        {origin && (
          <PointAnnotation id="originMarker" coordinate={origin.coordinate}>
            <View style={styles.originMarkerContainer}>
              <View style={styles.originMarkerDot} />
            </View>
          </PointAnnotation>
        )}

        {/* Điểm đến (Destination Marker) */}
        {destination && (
          <PointAnnotation id="destMarker" coordinate={destination.coordinate}>
            <View style={styles.destMarkerContainer}>
              <Ionicons name="location-sharp" size={26} color="#EF4444" />
            </View>
          </PointAnnotation>
        )}
      </MapView>

      {/* ─── Header: Nút back & Style button ─── */}
      <View style={[styles.headerBar, { top: insets.top + Spacing.sm }]}>
        <TouchableOpacity
          style={styles.circleBtn}
          onPress={() => router.back()}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={22} color={TEXT_PRIMARY} />
        </TouchableOpacity>

        <View style={styles.headerTitleBox}>
          <Text style={styles.headerTitleText}>🗺️ VietMap Navigation</Text>
          <Text style={styles.headerSubtitleText}>
            Style: {mapStyle === 'light' ? 'Sáng' : mapStyle === 'dark' ? 'Tối' : 'Vệ tinh'}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.circleBtn}
          onPress={cycleMapStyle}
          activeOpacity={0.8}
        >
          <Ionicons name="layers" size={20} color={BRAND_COLOR} />
        </TouchableOpacity>
      </View>

      {/* ─── Search Inputs Card (Origin & Destination) ─── */}
      <View style={[styles.searchCard, { top: insets.top + 60 }]}>
        {locationNote && (
          <View style={styles.locationBanner}>
            <Ionicons name="information-circle" size={14} color="#D97706" />
            <Text style={styles.locationBannerText} numberOfLines={1}>
              {locationNote}
            </Text>
          </View>
        )}

        <View style={styles.inputsRow}>
          {/* Cột icon nối (origin dot -> dest pin) */}
          <View style={styles.iconColumn}>
            <View style={styles.greenDot} />
            <View style={styles.dashedLine} />
            <View style={styles.redDot} />
          </View>

          {/* Cột 2 text input */}
          <View style={styles.inputWrapper}>
            {/* Input điểm đi */}
            <View style={styles.inputFieldBox}>
              <TextInput
                style={styles.textInput}
                placeholder="Nhập điểm đón..."
                placeholderTextColor={TEXT_DISABLED}
                value={originText}
                onChangeText={(text) => {
                  setOriginText(text);
                  setActiveSearchType('origin');
                }}
                onFocus={() => setActiveSearchType('origin')}
                clearButtonMode="while-editing"
              />
              {originText.length > 0 && (
                <TouchableOpacity
                  onPress={() => {
                    setOriginText('');
                    setOrigin(null);
                    setRouteInfo(null);
                  }}
                  style={styles.clearBtn}
                >
                  <Ionicons name="close-circle" size={16} color={TEXT_DISABLED} />
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.inputDivider} />

            {/* Input điểm đến */}
            <View style={styles.inputFieldBox}>
              <TextInput
                style={styles.textInput}
                placeholder="Bạn muốn đi đâu? (Tìm địa điểm...)"
                placeholderTextColor={TEXT_DISABLED}
                value={destText}
                onChangeText={(text) => {
                  setDestText(text);
                  setActiveSearchType('destination');
                }}
                onFocus={() => setActiveSearchType('destination')}
                clearButtonMode="while-editing"
              />
              {destText.length > 0 && (
                <TouchableOpacity
                  onPress={() => {
                    setDestText('');
                    setDestination(null);
                    setRouteInfo(null);
                  }}
                  style={styles.clearBtn}
                >
                  <Ionicons name="close-circle" size={16} color={TEXT_DISABLED} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Nút hoán đổi */}
          <TouchableOpacity
            style={styles.swapBtn}
            onPress={swapLocations}
            activeOpacity={0.7}
          >
            <Ionicons name="swap-vertical" size={20} color={BRAND_COLOR} />
          </TouchableOpacity>
        </View>

        {/* Quick Chips địa điểm nổi tiếng */}
        {!activeSearchType && !routeInfo && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipsScroll}
            contentContainerStyle={styles.chipsContainer}
          >
            {POPULAR_PLACES.map((place) => (
              <TouchableOpacity
                key={place.id}
                style={styles.placeChip}
                onPress={() => selectPopularPlace(place)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={place.icon as any}
                  size={14}
                  color={TEXT_SECONDARY}
                  style={{ marginRight: 4 }}
                />
                <Text style={styles.placeChipText}>{place.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </View>

      {/* ─── Dropdown Suggestions (Gợi ý VietMap Autocomplete) ─── */}
      {activeSearchType && (
        <View style={[styles.suggestionsOverlay, { top: insets.top + 185 }]}>
          {isSearching ? (
            <View style={styles.suggestionLoading}>
              <ActivityIndicator size="small" color={BRAND_COLOR} />
              <Text style={styles.suggestionLoadingText}>Đang tìm gợi ý từ VietMap...</Text>
            </View>
          ) : suggestions.length > 0 ? (
            <FlatList
              data={suggestions}
              keyExtractor={(item) => item.ref_id}
              keyboardShouldPersistTaps="always"
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.suggestionItem}
                  onPress={() => selectSuggestion(item)}
                  activeOpacity={0.7}
                >
                  <View style={styles.suggestionIcon}>
                    <Ionicons name="location-outline" size={20} color={BRAND_COLOR} />
                  </View>
                  <View style={styles.suggestionTextBox}>
                    <View style={styles.suggestionTitleRow}>
                      <Text style={styles.suggestionName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {item.distance !== undefined && item.distance > 0 && (
                        <Text style={styles.suggestionDist}>
                          {item.distance < 1
                            ? `${Math.round(item.distance * 1000)}m`
                            : `${item.distance.toFixed(1)}km`}
                        </Text>
                      )}
                    </View>
                    <Text style={styles.suggestionAddress} numberOfLines={1}>
                      {item.display || item.address}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}
            />
          ) : (
            <View style={styles.noSuggestionBox}>
              <Text style={styles.noSuggestionText}>
                {destText.length < 2 && originText.length < 2
                  ? 'Gõ từ 2 ký tự để tìm kiếm địa điểm'
                  : 'Không tìm thấy địa điểm phù hợp'}
              </Text>
            </View>
          )}

          {/* Nút đóng dropdown */}
          <TouchableOpacity
            style={styles.closeOverlayBtn}
            onPress={() => {
              Keyboard.dismiss();
              setActiveSearchType(null);
            }}
          >
            <Text style={styles.closeOverlayText}>Đóng gợi ý ✕</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ─── Floating Action Buttons (Góc phải) ─── */}
      <View style={[styles.floatingControls, { bottom: routeInfo ? 260 : 30 }]}>
        <TouchableOpacity
          style={styles.fabBtn}
          onPress={flyToUserLocation}
          activeOpacity={0.8}
        >
          {isLoadingLocation ? (
            <ActivityIndicator size="small" color={BRAND_COLOR} />
          ) : (
            <Ionicons name="navigate" size={20} color={BRAND_COLOR} />
          )}
        </TouchableOpacity>

        {routeInfo && (
          <TouchableOpacity
            style={[styles.fabBtn, styles.fabDanger]}
            onPress={clearRoute}
            activeOpacity={0.8}
          >
            <Ionicons name="close" size={22} color="#EF4444" />
          </TouchableOpacity>
        )}
      </View>

      {/* ─── Loading Indicator khi tính đường ─── */}
      {isLoadingRoute && (
        <View style={styles.routeLoadingCard}>
          <ActivityIndicator size="small" color="#FFFFFF" />
          <Text style={styles.routeLoadingText}>VietMap đang tìm đường đi...</Text>
        </View>
      )}

      {/* ─── Bottom Card: Thông tin lộ trình & Chi tiết ─── */}
      {routeInfo && (
        <View style={[styles.bottomCard, { paddingBottom: insets.bottom + Spacing.sm }]}>
          {/* Vehicle selector */}
          <View style={styles.vehicleRow}>
            <TouchableOpacity
              style={[
                styles.vehicleTab,
                vehicle === 'motorcycle' && styles.vehicleTabActive,
              ]}
              onPress={() => setVehicle('motorcycle')}
              activeOpacity={0.8}
            >
              <Ionicons
                name="bicycle"
                size={18}
                color={vehicle === 'motorcycle' ? BRAND_COLOR : TEXT_DISABLED}
              />
              <Text
                style={[
                  styles.vehicleTabText,
                  vehicle === 'motorcycle' && styles.vehicleTabTextActive,
                ]}
              >
                Xe máy
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.vehicleTab,
                vehicle === 'car' && styles.vehicleTabActive,
              ]}
              onPress={() => setVehicle('car')}
              activeOpacity={0.8}
            >
              <Ionicons
                name="car"
                size={18}
                color={vehicle === 'car' ? '#2563EB' : TEXT_DISABLED}
              />
              <Text
                style={[
                  styles.vehicleTabText,
                  vehicle === 'car' && { color: '#2563EB', fontFamily: FontFamily.semiBold },
                ]}
              >
                Ô tô
              </Text>
            </TouchableOpacity>
          </View>

          {/* Stats: Distance, Time, Fare */}
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Khoảng cách</Text>
              <Text style={styles.statValue}>{routeInfo.distanceKm} km</Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Thời gian đi</Text>
              <Text style={styles.statValue}>{routeInfo.timeMinutes} phút</Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Giá ước tính</Text>
              <Text style={[styles.statValue, { color: BRAND_COLOR }]}>
                {calculateFare(routeInfo.distanceKm, vehicle).toLocaleString('vi-VN')}đ
              </Text>
            </View>
          </View>

          {/* Nút xem chỉ dẫn rẽ & Xoá */}
          <View style={styles.actionBtnRow}>
            <TouchableOpacity
              style={styles.instructionToggleBtn}
              onPress={() => setShowInstructions(!showInstructions)}
              activeOpacity={0.8}
            >
              <Ionicons
                name={showInstructions ? 'chevron-down' : 'navigate-circle-outline'}
                size={18}
                color={TEXT_PRIMARY}
              />
              <Text style={styles.instructionToggleText}>
                {showInstructions
                  ? 'Ẩn chỉ dẫn đường'
                  : `Xem chỉ dẫn (${routeInfo.instructions.length} bước)`}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.clearRouteBtn}
              onPress={clearRoute}
              activeOpacity={0.8}
            >
              <Text style={styles.clearRouteText}>Xoá tuyến</Text>
            </TouchableOpacity>
          </View>

          {/* Turn-by-turn instructions list */}
          {showInstructions && (
            <ScrollView style={styles.instructionsList} nestedScrollEnabled>
              {routeInfo.instructions.map((step, idx) => (
                <View key={idx} style={styles.stepItem}>
                  <View style={styles.stepNumberBadge}>
                    <Text style={styles.stepNumberText}>{idx + 1}</Text>
                  </View>
                  <View style={styles.stepTextBox}>
                    <Text style={styles.stepText}>{step.text}</Text>
                    {step.distance > 0 && (
                      <Text style={styles.stepDistText}>
                        {step.distance >= 1000
                          ? `${(step.distance / 1000).toFixed(1)} km`
                          : `${Math.round(step.distance)} m`}
                      </Text>
                    )}
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      )}
    </View>
  );
}

// ─── Styles ───
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  map: {
    ...StyleSheet.absoluteFill,
  },

  // Markers
  originMarkerContainer: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0, 179, 125, 0.25)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  originMarkerDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: BRAND_COLOR,
  },
  destMarkerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Header Bar
  headerBar: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  headerTitleBox: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  headerTitleText: {
    fontSize: FontSize.bodyMd,
    fontFamily: FontFamily.bold,
    color: TEXT_PRIMARY,
  },
  headerSubtitleText: {
    fontSize: 11,
    fontFamily: FontFamily.medium,
    color: TEXT_SECONDARY,
  },

  // Search Card
  searchCard: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: Spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
    zIndex: 9,
  },
  locationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: 8,
    marginBottom: Spacing.xs,
    gap: 4,
  },
  locationBannerText: {
    fontSize: 11,
    fontFamily: FontFamily.medium,
    color: '#92400E',
    flex: 1,
  },
  inputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconColumn: {
    alignItems: 'center',
    width: 20,
    marginRight: 6,
  },
  greenDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: BRAND_COLOR,
  },
  dashedLine: {
    width: 2,
    height: 22,
    backgroundColor: '#D1D5DB',
    marginVertical: 2,
  },
  redDot: {
    width: 10,
    height: 10,
    borderRadius: 2,
    backgroundColor: '#EF4444',
  },
  inputWrapper: {
    flex: 1,
  },
  inputFieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
  },
  textInput: {
    flex: 1,
    fontSize: FontSize.bodySm,
    fontFamily: FontFamily.medium,
    color: TEXT_PRIMARY,
    paddingVertical: 0,
  },
  clearBtn: {
    padding: 4,
  },
  inputDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 2,
  },
  swapBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 6,
  },

  // Popular Chips
  chipsScroll: {
    marginTop: Spacing.xs,
  },
  chipsContainer: {
    paddingVertical: 2,
    gap: 6,
  },
  placeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  placeChipText: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: TEXT_SECONDARY,
  },

  // Suggestions Overlay
  suggestionsOverlay: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    maxHeight: 280,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 8,
    zIndex: 20,
    overflow: 'hidden',
  },
  suggestionLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.md,
    gap: 8,
  },
  suggestionLoadingText: {
    fontSize: FontSize.bodySm,
    fontFamily: FontFamily.medium,
    color: TEXT_SECONDARY,
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  suggestionIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E6F7F2',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.sm,
  },
  suggestionTextBox: {
    flex: 1,
  },
  suggestionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  suggestionName: {
    fontSize: FontSize.bodySm,
    fontFamily: FontFamily.semiBold,
    color: TEXT_PRIMARY,
    flex: 1,
  },
  suggestionDist: {
    fontSize: 11,
    fontFamily: FontFamily.medium,
    color: BRAND_COLOR,
    marginLeft: 6,
  },
  suggestionAddress: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: TEXT_SECONDARY,
    marginTop: 2,
  },
  noSuggestionBox: {
    padding: Spacing.md,
    alignItems: 'center',
  },
  noSuggestionText: {
    fontSize: FontSize.bodySm,
    fontFamily: FontFamily.regular,
    color: TEXT_DISABLED,
  },
  closeOverlayBtn: {
    paddingVertical: 8,
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  closeOverlayText: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: TEXT_SECONDARY,
  },

  // Floating Controls (Right)
  floatingControls: {
    position: 'absolute',
    right: Spacing.md,
    alignItems: 'center',
    gap: 10,
    zIndex: 8,
  },
  fabBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  fabDanger: {
    backgroundColor: '#FEE2E2',
  },

  // Route Loading
  routeLoadingCard: {
    position: 'absolute',
    top: '50%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: 24,
    gap: 8,
    zIndex: 15,
  },
  routeLoadingText: {
    color: '#FFFFFF',
    fontSize: FontSize.bodySm,
    fontFamily: FontFamily.medium,
  },

  // Bottom Card
  bottomCard: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    bottom: 0,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
    zIndex: 10,
  },
  vehicleRow: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 3,
    marginBottom: Spacing.sm,
  },
  vehicleTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 9,
    gap: 6,
  },
  vehicleTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  vehicleTabText: {
    fontSize: FontSize.bodySm,
    fontFamily: FontFamily.medium,
    color: TEXT_DISABLED,
  },
  vehicleTabTextActive: {
    color: BRAND_COLOR,
    fontFamily: FontFamily.semiBold,
  },

  // Stats
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  statItem: {
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 11,
    fontFamily: FontFamily.regular,
    color: TEXT_SECONDARY,
    marginBottom: 2,
  },
  statValue: {
    fontSize: FontSize.bodyLg,
    fontFamily: FontFamily.bold,
    color: TEXT_PRIMARY,
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: '#E2E8F0',
  },

  // Action Buttons
  actionBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.sm,
  },
  instructionToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  instructionToggleText: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: TEXT_PRIMARY,
  },
  clearRouteBtn: {
    paddingVertical: 6,
    paddingHorizontal: Spacing.sm,
  },
  clearRouteText: {
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#EF4444',
  },

  // Instructions
  instructionsList: {
    maxHeight: 150,
    marginTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: Spacing.xs,
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 6,
  },
  stepNumberBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
    marginTop: 2,
  },
  stepNumberText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: TEXT_SECONDARY,
  },
  stepTextBox: {
    flex: 1,
  },
  stepText: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: TEXT_PRIMARY,
  },
  stepDistText: {
    fontSize: 11,
    fontFamily: FontFamily.regular,
    color: TEXT_DISABLED,
    marginTop: 1,
  },
});
