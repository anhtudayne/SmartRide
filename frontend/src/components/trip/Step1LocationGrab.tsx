/**
 * SmartRide — Step1LocationGrab Component
 *
 * Tách Bước 1 thành 2 màn hình rõ ràng theo trải nghiệm chuẩn Be / Grab:
 *
 * 1. MÀN HÌNH TÌM KIẾM (Search Screen — chuẩn giao diện Be):
 *    - Tự động lấy GPS vị trí hiện tại điền vào Điểm đi ngay khi mở màn hình.
 *    - 2 ô nhập: Điểm đi (icon xanh) & Điểm đến (icon đỏ/vàng) kèm nút Đảo chiều Swap ⇅.
 *    - Nút "Chọn từ bản đồ" ở góc trên bên phải.
 *    - Các chip nhanh ("Thêm nhà", "Thêm công ty", "Thêm địa điểm...").
 *    - Danh sách "Điểm đến phổ biến" (Vinhomes, Bến xe Miền Đông, Bến xe Miền Tây, Aeon Mall, v.v.).
 *    - Danh sách gợi ý Autocomplete từ VietMap phong phú khi người dùng gõ.
 *
 * 2. MÀN HÌNH BẢN ĐỒ 2D XÁC NHẬN & ĐIỀU CHỈNH (Map Confirm Screen):
 *    - Bản đồ 2D toàn màn hình (thuần 2D, pitch=0).
 *    - Ghim tâm (Center Pin) với nhận diện địa chỉ tự động (Reverse Geocode).
 *    - Segmented Tabs: Cho phép Driver chuyển đổi xác nhận/tinh chỉnh Điểm đi hoặc Điểm đến.
 *    - Đảm bảo độ chính xác 100% trước khi qua Bước 2.
 *    - Hiển thị cự ly ước tính và cảnh báo chuẩn xe ghép (≥ 20km).
 *    - Nút "Tiếp tục sang bước chọn tuyến đường".
 */

import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Keyboard,
  Dimensions,
  ScrollView,
  Platform,
} from 'react-native';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Colors,
  BRAND_COLOR,
  TEXT_PRIMARY,
  TEXT_SECONDARY,
  BORDER_LIGHT,
} from '@/constants/colors';
import { Shadows } from '@/constants/shadows';
import { SmartMapView, SmartMapViewRefHandle, MarkerPoint } from '@/components/map/SmartMapView';
import { geoService, PlaceSuggestion } from '@/services/geoService';
import { VIETMAP_CONFIG } from '@/constants/config';
import { CustomBottomSheet } from '@/components/common/CustomBottomSheet';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Snap points cho Bottom Sheet chọn toạ độ & gợi ý lân cận
const SHEET_COLLAPSED_HEIGHT = 315;
const SHEET_EXPANDED_HEIGHT = Math.min(Math.round(SCREEN_HEIGHT * 0.65), 500);

export interface LocationItem {
  address: string;
  lat: number;
  lng: number;
  name?: string;
}

export interface Step1LocationGrabProps {
  origin: LocationItem;
  destination: LocationItem;
  onSelectOrigin: (loc: LocationItem) => void;
  onSelectDestination: (loc: LocationItem) => void;
  onSwap: () => void;
  onNext?: () => void;
  onBack?: () => void;
}

// Danh sách các điểm đến phổ biến (tham khảo giao diện Be)
const POPULAR_DESTINATIONS = [
  {
    name: 'Bến Xe Miền Đông Mới',
    address: '501 Hoàng Hữu Nam, Phường Long Bình, TP. Thủ Đức, TP. Hồ Chí Minh',
    lat: 10.8753,
    lng: 106.8285,
    distanceText: '4km',
  },
  {
    name: 'Vinhomes Central Park',
    address: '208 Nguyễn Hữu Cảnh, Phường 22, Quận Bình Thạnh, TP. Hồ Chí Minh',
    lat: 10.7952,
    lng: 106.7218,
    distanceText: '12km',
  },
  {
    name: 'Nhà Thờ Đức Bà',
    address: '01 Công Xã Paris, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
    lat: 10.7798,
    lng: 106.6990,
    distanceText: '15km',
  },
  {
    name: 'Aeon Mall Tân Phú Celadon',
    address: '30 Tân Thắng, Phường Sơn Kỳ, Quận Tân Phú, TP. Hồ Chí Minh',
    lat: 10.8015,
    lng: 106.6173,
    distanceText: '20km',
  },
  {
    name: 'Bến Xe Miền Tây',
    address: '395 Kinh Dương Vương, Phường An Lạc, Quận Bình Tân, TP. Hồ Chí Minh',
    lat: 10.7413,
    lng: 106.6186,
    distanceText: '24km',
  },
  {
    name: 'Aeon Mall Bình Tân',
    address: '01 Đường Số 17A, Phường Bình Trị Đông B, Quận Bình Tân, TP. Hồ Chí Minh',
    lat: 10.7438,
    lng: 106.6121,
    distanceText: '24km',
  },
  {
    name: 'Sân Bay Quốc Tế Tân Sơn Nhất',
    address: 'Trường Sa, Phường 2, Quận Tân Bình, TP. Hồ Chí Minh',
    lat: 10.8185,
    lng: 106.6588,
    distanceText: '18km',
  },
];

// Hàm tính khoảng cách đường chim bay (Haversine)
function calcDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  if (!lat1 || !lon1 || !lat2 || !lon2) return 0;
  const R = 6371; // km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export const Step1LocationGrab: React.FC<Step1LocationGrabProps> = ({
  origin,
  destination,
  onSelectOrigin,
  onSelectDestination,
  onSwap,
  onNext,
  onBack,
}) => {
  const insets = useSafeAreaInsets();
  const sheetCollapsedHeight = useMemo(() => Math.max(340 + insets.bottom, 380), [insets.bottom]);
  const sheetExpandedHeight = useMemo(() => Math.min(Math.round(SCREEN_HEIGHT * 0.72), 560), []);

  // Trạng thái màn hình con: 'search' (Tìm kiếm kiểu Be) hoặc 'map' (Bản đồ 2D xác nhận)
  const [stepMode, setStepMode] = useState<'search' | 'map'>('search');

  // Trạng thái chỉnh sửa trên bản đồ: đang chỉnh 'origin' hay 'dest' (Luôn bắt đầu từ Bước 1: Điểm đón)
  const [mapAdjustTarget, setMapAdjustTarget] = useState<'origin' | 'dest'>('origin');

  const mapRef = useRef<SmartMapViewRefHandle>(null);

  // Trạng thái tìm kiếm
  const [activeInput, setActiveInput] = useState<'origin' | 'dest'>('dest');
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Trạng thái lấy GPS thiết bị
  const [isLocating, setIsLocating] = useState(false);

  // Vị trí tâm bản đồ khi đang kéo bản đồ ở màn hình 'map'
  const [centerLocation, setCenterLocation] = useState<{
    lat: number;
    lng: number;
    address?: string;
  } | null>(null);

  // Danh sách gợi ý Autocomplete v4 xung quanh vị trí tâm marker (tối đa 10 kết quả)
  const [nearbySuggestions, setNearbySuggestions] = useState<PlaceSuggestion[]>([]);
  const [isFetchingNearby, setIsFetchingNearby] = useState(false);

  // Khi kéo tâm bản đồ hoặc thay đổi mục tiêu điều chỉnh -> Gọi Autocomplete v4 theo toạ độ circle_center
  useEffect(() => {
    if (stepMode !== 'map') return;
    const currentLat = centerLocation?.lat || (mapAdjustTarget === 'origin' ? origin.lat : destination.lat);
    const currentLng = centerLocation?.lng || (mapAdjustTarget === 'origin' ? origin.lng : destination.lng);
    if (!currentLat || !currentLng) return;

    const timer = setTimeout(async () => {
      setIsFetchingNearby(true);
      try {
        const results = await geoService.autocomplete(
          '',
          undefined,
          undefined,
          `${currentLat},${currentLng}`,
          500,
        );
        // Chỉ lấy tối đa 5 vị trí gợi ý theo yêu cầu
        setNearbySuggestions(results.slice(0, 5));
      } catch {
        setNearbySuggestions([]);
      } finally {
        setIsFetchingNearby(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [centerLocation?.lat, centerLocation?.lng, mapAdjustTarget, stepMode]);

  // 1. Tự động lấy vị trí hiện tại của Driver khi vừa click vào màn hình Đăng Chuyến
  useEffect(() => {
    const autoFetchCurrentLocation = async () => {
      // Nếu đã có điểm đi rồi thì không ghi đè
      if (origin.address && origin.lat && origin.lng) return;

      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;

        setIsLocating(true);
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });

        const { latitude, longitude } = loc.coords;
        const rev = await geoService.reverseGeocode(latitude, longitude);

        onSelectOrigin({
          address: rev.address,
          lat: latitude,
          lng: longitude,
          name: rev.name || 'Vị trí hiện tại của bạn',
        });
      } catch {
        // ignore
      } finally {
        setIsLocating(false);
      }
    };

    autoFetchCurrentLocation();
  }, []);

  // Tính khoảng cách ước lượng
  const distanceKm = useMemo(() => {
    return calcDistanceKm(origin.lat, origin.lng, destination.lat, destination.lng);
  }, [origin, destination]);

  // Chuẩn bị markers cho bản đồ 2D
  const mapMarkers: MarkerPoint[] = useMemo(() => {
    const list: MarkerPoint[] = [];
    if (stepMode === 'map') {
      // Khi đang điều chỉnh mục tiêu nào trên bản đồ, điểm đó đã được hiển thị bằng Center Pin di động
      // Chỉ vẽ marker cố định cho điểm đối diện để tránh bị chồng đè 2 marker lên nhau
      if (mapAdjustTarget === 'dest' && origin.lat && origin.lng) {
        list.push({
          id: 'origin_pin',
          lat: origin.lat,
          lng: origin.lng,
          title: origin.name || 'Điểm xuất phát',
          type: 'origin',
          color: '#10B981',
        });
      } else if (mapAdjustTarget === 'origin' && destination.lat && destination.lng) {
        list.push({
          id: 'dest_pin',
          lat: destination.lat,
          lng: destination.lng,
          title: destination.name || 'Điểm đến',
          type: 'destination',
          color: '#EF4444',
        });
      }
      return list;
    }

    if (origin.lat && origin.lng) {
      list.push({
        id: 'origin_pin',
        lat: origin.lat,
        lng: origin.lng,
        title: origin.name || 'Điểm xuất phát',
        type: 'origin',
        color: '#10B981',
      });
    }
    if (destination.lat && destination.lng) {
      list.push({
        id: 'dest_pin',
        lat: destination.lat,
        lng: destination.lng,
        title: destination.name || 'Điểm đến',
        type: 'destination',
        color: '#EF4444',
      });
    }
    return list;
  }, [origin, destination, stepMode, mapAdjustTarget]);

  // Hàm căn chỉnh camera hiển thị toàn bộ lộ trình giữa 2 điểm
  const fitRouteOverview = useCallback(() => {
    if (!origin.lat || !origin.lng || !destination.lat || !destination.lng || !mapRef.current) return;
    const dist = calcDistanceKm(origin.lat, origin.lng, destination.lat, destination.lng);
    if (dist < 0.3) {
      mapRef.current.flyTo([origin.lng, origin.lat], 14.5, 900);
      return;
    }
    const ne: [number, number] = [
      Math.max(origin.lng, destination.lng),
      Math.max(origin.lat, destination.lat),
    ];
    const sw: [number, number] = [
      Math.min(origin.lng, destination.lng),
      Math.min(origin.lat, destination.lat),
    ];
    mapRef.current.fitBounds(ne, sw, [150, 70, 200, 70], 1000);
  }, [origin.lat, origin.lng, destination.lat, destination.lng]);

  // Khi chuyển sang màn hình Bản đồ 2D -> Bay camera đến điểm đang điều chỉnh
  useEffect(() => {
    if (stepMode === 'map') {
      const timer = setTimeout(() => {
        const targetLoc = mapAdjustTarget === 'origin' ? origin : destination;
        if (targetLoc.lat && targetLoc.lng) {
          mapRef.current?.flyTo([targetLoc.lng, targetLoc.lat], 15, 800);
        } else if (origin.lat && origin.lng) {
          mapRef.current?.flyTo([origin.lng, origin.lat], 15, 800);
        }
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [stepMode, mapAdjustTarget]);

  // Tìm kiếm địa điểm Autocomplete
  const handleQueryChange = (text: string) => {
    setSearchQuery(text);

    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    if (text.trim().length < 2) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    debounceTimer.current = setTimeout(async () => {
      try {
        const results = await geoService.autocomplete(
          text.trim(),
          origin.lat || undefined,
          origin.lng || undefined,
        );
        setSuggestions(results.slice(0, 10));
      } catch {
        setSuggestions([]);
      } finally {
        setIsSearching(false);
      }
    }, 400);
  };

  // Chọn địa điểm từ gợi ý Autocomplete
  const handleSelectSuggestion = async (item: PlaceSuggestion) => {
    Keyboard.dismiss();
    setIsSearching(true);

    try {
      let lat = 0;
      let lng = 0;
      let address = item.address || item.display || item.name;
      let name = item.name || item.display;

      if (item.refid) {
        const detail = await geoService.placeDetail(item.refid);
        lat = detail.lat;
        lng = detail.lng;
        address = detail.address || address;
        name = detail.name || name;
      } else {
        const geocoded = await geoService.geocode(address);
        if (geocoded.length > 0) {
          lat = geocoded[0].lat;
          lng = geocoded[0].lng;
        }
      }

      if (lat && lng) {
        const locationData: LocationItem = { address, lat, lng, name };
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

        if (activeInput === 'origin') {
          onSelectOrigin(locationData);
          // Nếu chưa có điểm đến, chuyển sang focus điểm đến
          if (!destination.address) {
            setActiveInput('dest');
            setSearchQuery('');
            setSuggestions([]);
            return;
          }
        } else {
          onSelectDestination(locationData);
        }

        // Sau khi chọn điểm đến (hoặc cả 2 đã có) -> Chuyển sang màn hình Bản đồ 2D để xác nhận tinh chỉnh từ Bước 1
        setMapAdjustTarget('origin');
        setStepMode('map');
      }
    } catch {
      // ignore
    } finally {
      setIsSearching(false);
      setSearchQuery('');
      setSuggestions([]);
    }
  };

  // Chọn địa điểm phổ biến
  const handleSelectPopular = (item: (typeof POPULAR_DESTINATIONS)[0]) => {
    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const locationData: LocationItem = {
      address: item.address,
      lat: item.lat,
      lng: item.lng,
      name: item.name,
    };

    if (activeInput === 'origin') {
      onSelectOrigin(locationData);
      if (!destination.address) {
        setActiveInput('dest');
        return;
      }
    } else {
      onSelectDestination(locationData);
    }

    // Chuyển sang màn hình Bản đồ 2D để xác nhận tinh chỉnh từ Bước 1
    setMapAdjustTarget('origin');
    setStepMode('map');
  };

  // Lấy vị trí GPS hiện tại của thiết bị
  const handleUseCurrentLocation = async (target: 'origin' | 'dest' = 'origin') => {
    Keyboard.dismiss();
    setIsLocating(true);

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        alert('Vui lòng cấp quyền truy cập vị trí để sử dụng tính năng này.');
        setIsLocating(false);
        return;
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const { latitude, longitude } = loc.coords;
      const rev = await geoService.reverseGeocode(latitude, longitude);

      const locationData: LocationItem = {
        address: rev.address,
        lat: latitude,
        lng: longitude,
        name: rev.name || 'Vị trí hiện tại của bạn',
      };

      if (target === 'origin') {
        onSelectOrigin(locationData);
      } else {
        onSelectDestination(locationData);
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setSearchQuery('');
      setSuggestions([]);
    } catch (err: any) {
      alert('Không thể xác định vị trí hiện tại: ' + (err.message || 'Lỗi GPS'));
    } finally {
      setIsLocating(false);
    }
  };

  // Xác nhận vị trí từ tâm bản đồ vào điểm đang điều chỉnh
  const handleConfirmCenterToTarget = () => {
    if (!centerLocation) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const locationData: LocationItem = {
      address: centerLocation.address || `Toạ độ (${centerLocation.lat.toFixed(4)}, ${centerLocation.lng.toFixed(4)})`,
      lat: centerLocation.lat,
      lng: centerLocation.lng,
      name: centerLocation.address?.split(',')[0] || 'Vị trí đã chọn',
    };

    if (mapAdjustTarget === 'origin') {
      onSelectOrigin(locationData);
      // Nếu chưa điều chỉnh điểm đến, tự động chuyển tab sang điểm đến
      if (destination.lat && destination.lng) {
        setMapAdjustTarget('dest');
      }
    } else {
      onSelectDestination(locationData);
    }
  };

  // Chọn gợi ý địa điểm từ Autocomplete v4 lân cận vị trí marker
  const handleSelectNearbySuggestion = async (item: PlaceSuggestion) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    let lat = centerLocation?.lat || (mapAdjustTarget === 'origin' ? origin.lat : destination.lat);
    let lng = centerLocation?.lng || (mapAdjustTarget === 'origin' ? origin.lng : destination.lng);
    let address = item.address || item.display || item.name;
    let name = item.name || item.display;

    if (item.refid) {
      try {
        const detail = await geoService.placeDetail(item.refid);
        lat = detail.lat;
        lng = detail.lng;
        address = detail.address || address;
        name = detail.name || name;
      } catch {
        // fallback
      }
    }

    const locationData: LocationItem = { address, lat, lng, name };
    if (mapAdjustTarget === 'origin') {
      onSelectOrigin(locationData);
    } else {
      onSelectDestination(locationData);
    }

    mapRef.current?.flyTo([lng, lat], 16, 600);
  };

  // Chuyển sang Bước 2 (Tuyến đường)
  const handleProceedToStep2 = () => {
    let effectiveOrigin = { ...origin };
    let effectiveDest = { ...destination };

    // Nếu Driver đang ở chế độ bản đồ và tâm marker đã di chuyển mà chưa bấm lưu gợi ý,
    // tự động lấy toạ độ chính xác của tâm marker!
    if (stepMode === 'map' && centerLocation?.lat && centerLocation?.lng) {
      const locData: LocationItem = {
        address: centerLocation.address || `Toạ độ (${centerLocation.lat.toFixed(4)}, ${centerLocation.lng.toFixed(4)})`,
        lat: centerLocation.lat,
        lng: centerLocation.lng,
        name: centerLocation.address?.split(',')[0] || 'Vị trí đã chọn',
      };
      if (mapAdjustTarget === 'origin') {
        effectiveOrigin = locData;
        onSelectOrigin(locData);
      } else {
        // Không được ghi đè destination bằng toạ độ của origin nếu vô tình trùng
        const isSameAsOrigin =
          Math.abs(locData.lat - effectiveOrigin.lat) < 0.0001 &&
          Math.abs(locData.lng - effectiveOrigin.lng) < 0.0001;
        if (!isSameAsOrigin) {
          effectiveDest = locData;
          onSelectDestination(locData);
        }
      }
    }

    if (!effectiveOrigin.lat || !effectiveDest.lat) {
      alert('Vui lòng chọn đầy đủ Điểm đi và Điểm đến!');
      return;
    }

    // Kiểm tra hai điểm trùng nhau (hoặc quá gần < 100m)
    const isSameCoords =
      Math.abs(effectiveOrigin.lat - effectiveDest.lat) < 0.0001 &&
      Math.abs(effectiveOrigin.lng - effectiveDest.lng) < 0.0001;

    if (isSameCoords) {
      alert('Điểm xuất phát và điểm đến không được trùng nhau! Vui lòng chọn điểm đến khác.');
      return;
    }

    // Tính toán khoảng cách tức thì dựa trên trạng thái mới nhất trước khi chuyển bước
    const freshDistanceKm = calcDistanceKm(
      effectiveOrigin.lat,
      effectiveOrigin.lng,
      effectiveDest.lat,
      effectiveDest.lng,
    );

    if (freshDistanceKm < 20) {
      alert(`Khoảng cách chuyến đi hiện tại là ${freshDistanceKm} km. Chuyến xe ghép liên tỉnh yêu cầu tối thiểu 20 km.`);
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    onNext?.();
  };

  // =========================================================================
  // MÀN HÌNH 1: GIAO DIỆN TÌM KIẾM / NHẬP ĐỊA ĐIỂM (CHUẨN BE)
  // =========================================================================
  if (stepMode === 'search') {
    return (
      <View style={styles.searchContainer}>
        {/* Khung nhập Điểm đi và Điểm đến (Chuẩn giao diện Be) */}
        <View style={styles.beCardWrapper}>
          <View style={styles.beInputBox}>
            {/* Cột các ô nhập */}
            <View style={styles.beInputsColumn}>
              {/* Ô 1: Điểm xuất phát (Điểm đi) */}
              <View
                style={[
                  styles.beInputRow,
                  activeInput === 'origin' && styles.beInputRowFocused,
                ]}
              >
                <View style={styles.originIconCircle}>
                  <Ionicons name="navigate" size={14} color="#FFFFFF" />
                </View>

                <TextInput
                  style={styles.beTextInput}
                  placeholder="Nhập điểm đón..."
                  placeholderTextColor="#9CA3AF"
                  value={activeInput === 'origin' ? searchQuery : origin.address}
                  onFocus={() => {
                    setActiveInput('origin');
                    setSearchQuery(origin.address || '');
                  }}
                  onChangeText={handleQueryChange}
                />

                {origin.address.length > 0 && activeInput !== 'origin' ? (
                  <TouchableOpacity
                    onPress={() => onSelectOrigin({ address: '', lat: 0, lng: 0 })}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close-circle" size={18} color="#9CA3AF" />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => handleUseCurrentLocation('origin')}
                    style={styles.inputActionIcon}
                  >
                    {isLocating ? (
                      <ActivityIndicator size="small" color={BRAND_COLOR} />
                    ) : (
                      <Ionicons name="locate" size={18} color={BRAND_COLOR} />
                    )}
                  </TouchableOpacity>
                )}
              </View>

              {/* Đường kẻ ngang ngăn cách giữa 2 ô */}
              <View style={styles.beInputDivider} />

              {/* Ô 2: Điểm đến */}
              <View
                style={[
                  styles.beInputRow,
                  activeInput === 'dest' && styles.beInputRowFocused,
                ]}
              >
                <View style={styles.destIconCircle}>
                  <Ionicons name="location" size={14} color="#FFFFFF" />
                </View>

                <TextInput
                  style={styles.beTextInput}
                  placeholder="Nhập điểm đến..."
                  placeholderTextColor="#9CA3AF"
                  value={activeInput === 'dest' ? searchQuery : destination.address}
                  autoFocus={true}
                  onFocus={() => {
                    setActiveInput('dest');
                    setSearchQuery(destination.address || '');
                  }}
                  onChangeText={handleQueryChange}
                />

                {destination.address.length > 0 && activeInput !== 'dest' ? (
                  <TouchableOpacity
                    onPress={() => onSelectDestination({ address: '', lat: 0, lng: 0 })}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close-circle" size={18} color="#9CA3AF" />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {/* Nút đảo chiều Swap ⇅ bên phải */}
            <TouchableOpacity
              style={styles.beSwapBtn}
              onPress={onSwap}
              activeOpacity={0.7}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Ionicons name="swap-vertical" size={18} color={BRAND_COLOR} />
            </TouchableOpacity>
          </View>

          {/* Hàng các chip nhanh bên dưới ô nhập */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            <TouchableOpacity
              style={[styles.chipItem, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0', borderWidth: 1 }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setStepMode('map');
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="map-outline" size={14} color={BRAND_COLOR} />
              <Text style={[styles.chipText, { color: BRAND_COLOR, fontWeight: '600' }]}>Chọn từ bản đồ</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.chipItem} activeOpacity={0.7}>
              <Ionicons name="home-outline" size={14} color="#4B5563" />
              <Text style={styles.chipText}>Thêm nhà</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.chipItem} activeOpacity={0.7}>
              <Ionicons name="briefcase-outline" size={14} color="#4B5563" />
              <Text style={styles.chipText}>Thêm công ty</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        {/* Danh sách kết quả: Khi đang gõ -> Autocomplete; Khi chưa gõ -> Điểm đến phổ biến */}
        <ScrollView
          style={styles.beListContainer}
          contentContainerStyle={styles.beListContent}
          keyboardShouldPersistTaps="handled"
        >
          {searchQuery.trim().length >= 2 ? (
            /* Danh sách Autocomplete từ VietMap */
            <View>
              <Text style={styles.sectionHeaderTitle}>GỢI Ý ĐỊA ĐIỂM VIETMAP</Text>
              {isSearching && (
                <View style={styles.searchLoadingRow}>
                  <ActivityIndicator size="small" color={BRAND_COLOR} />
                  <Text style={styles.searchLoadingText}>Đang tìm kiếm gợi ý địa chỉ...</Text>
                </View>
              )}

              {suggestions.map((item, idx) => (
                <TouchableOpacity
                  key={`${item.refid}_${idx}`}
                  style={styles.suggestionRow}
                  onPress={() => handleSelectSuggestion(item)}
                  activeOpacity={0.75}
                >
                  <View style={styles.itemIconCircle}>
                    <Ionicons name="location-outline" size={18} color="#4B5563" />
                  </View>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.itemTitle} numberOfLines={1}>
                      {item.name || item.display}
                    </Text>
                    <Text style={styles.itemSubtitle} numberOfLines={2}>
                      {item.address || item.display}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#D1D5DB" />
                </TouchableOpacity>
              ))}

              {!isSearching && suggestions.length === 0 && (
                <View style={styles.emptySearchBox}>
                  <Ionicons name="search-outline" size={28} color="#9CA3AF" />
                  <Text style={styles.emptySearchText}>
                    Không tìm thấy địa điểm khớp. Bạn có thể nhấn "Chọn từ bản đồ" ở góc trên để ghim vị trí.
                  </Text>
                </View>
              )}
            </View>
          ) : (
            /* Danh sách Điểm đến phổ biến (Chuẩn phong cách Be) */
            <View>
              <Text style={styles.sectionHeaderTitle}>Điểm đến phổ biến</Text>
              {POPULAR_DESTINATIONS.map((item, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.popularRow}
                  onPress={() => handleSelectPopular(item)}
                  activeOpacity={0.75}
                >
                  <View style={styles.itemIconCircle}>
                    <Ionicons name="location" size={18} color="#6B7280" />
                  </View>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.itemTitle} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.itemSubtitle} numberOfLines={1}>
                      <Text style={{ fontWeight: '600', color: TEXT_PRIMARY }}>{item.distanceText} • </Text>
                      {item.address}
                    </Text>
                  </View>
                  <TouchableOpacity hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Ionicons name="bookmark-outline" size={18} color="#9CA3AF" />
                  </TouchableOpacity>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>

        {/* Nút nổi tiếp tục nếu cả 2 điểm đã có toạ độ */}
        {origin.lat > 0 && destination.lat > 0 && (
          <View style={styles.searchBottomBar}>
            <TouchableOpacity
              style={styles.viewOnMapBtn}
              onPress={() => setStepMode('map')}
              activeOpacity={0.85}
            >
              <Ionicons name="map" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={styles.viewOnMapBtnText}>
                Xem & Xác nhận trên bản đồ ({distanceKm} km)
              </Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 6 }} />
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  }

  // =========================================================================
  // MÀN HÌNH 2: BẢN ĐỒ 2D XÁC NHẬN & ĐIỀU CHỈNH 2 BƯỚC TUẦN TỰ (1. ĐIỂM ĐÓN -> 2. ĐIỂM ĐẾN)
  // =========================================================================
  const isStepPickup = mapAdjustTarget === 'origin';
  const activeAdjustLoc = isStepPickup ? origin : destination;

  // Xử lý chuyển sang Bước 2: Xác định Điểm đến
  const handleConfirmPickupAndNext = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (centerLocation?.lat && centerLocation?.lng) {
      onSelectOrigin({
        address: centerLocation.address || origin.address || `Toạ độ (${centerLocation.lat.toFixed(4)}, ${centerLocation.lng.toFixed(4)})`,
        lat: centerLocation.lat,
        lng: centerLocation.lng,
        name: centerLocation.address?.split(',')[0] || origin.name || 'Điểm đón',
      });
    }
    // Reset tâm bản đồ để tránh rò rỉ toạ độ điểm đón sang điểm đến
    setCenterLocation(null);
    setMapAdjustTarget('dest');
    if (destination.lat && destination.lng) {
      mapRef.current?.flyTo([destination.lng, destination.lat], 15, 800);
    }
  };

  // Xử lý quay lại Bước 1: Sửa lại Điểm đón
  const handleBackToPickupStep = () => {
    Haptics.selectionAsync();
    setCenterLocation(null);
    setMapAdjustTarget('origin');
    if (origin.lat && origin.lng) {
      mapRef.current?.flyTo([origin.lng, origin.lat], 15, 800);
    }
  };

  return (
    <View style={styles.mapScreenContainer}>
      {/* ─── 1. BẢN ĐỒ 2D VIETMAP TOÀN MÀN HÌNH ─── */}
      <View style={styles.mapWrapper}>
        <SmartMapView
          ref={mapRef}
          styleURL={VIETMAP_CONFIG.STYLE_URL}
          initialCenter={
            isStepPickup
              ? (origin.lng && origin.lat ? [origin.lng, origin.lat] : [108.7924, 15.1205])
              : (destination.lng && destination.lat ? [destination.lng, destination.lat] : [108.2022, 16.0544])
          }
          initialZoom={15}
          markers={[]}
          showCenterPin={true}
          centerPinColor={isStepPickup ? '#00B37D' : '#EF4444'}
          onCenterChange={(loc) => setCenterLocation(loc)}
          routeCoordinates={[]}
        />

        {/* Nút nổi bên phải: Định vị GPS & Toàn cảnh lộ trình */}
        <View style={styles.mapFloatingActions}>
          <TouchableOpacity
            style={styles.floatingActionBtn}
            onPress={() => handleUseCurrentLocation(mapAdjustTarget)}
            activeOpacity={0.8}
          >
            {isLocating ? (
              <ActivityIndicator size="small" color={BRAND_COLOR} />
            ) : (
              <Ionicons name="locate" size={20} color={BRAND_COLOR} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.floatingActionBtn}
            onPress={fitRouteOverview}
            activeOpacity={0.8}
          >
            <Ionicons name="expand-outline" size={20} color="#374151" />
          </TouchableOpacity>
        </View>
      </View>

      {/* ─── 2. HEADER NỔI PHÍA TRÊN ─── */}
      <View style={styles.mapTopFloatingCard}>
        {/* Hàng Header */}
        <View style={styles.mapTopHeader}>
          <TouchableOpacity
            style={styles.mapBackToSearchBtn}
            onPress={() => {
              if (!isStepPickup) {
                handleBackToPickupStep();
              } else {
                setStepMode('search');
              }
            }}
            activeOpacity={0.75}
          >
            <Ionicons name="arrow-back" size={20} color={TEXT_PRIMARY} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={styles.mapTopTitle}>
              {isStepPickup ? 'Bước 1/2: Xác nhận Điểm đón' : 'Bước 2/2: Xác định Điểm đến'}
            </Text>
            <Text style={styles.mapTopSub}>
              {isStepPickup
                ? 'Kéo bản đồ để đặt thanh ghim màu xanh vào đúng nơi đón'
                : 'Kéo bản đồ để đặt thanh ghim màu đỏ vào đúng nơi đến'}
            </Text>
          </View>
        </View>
      </View>

      {/* ─── 3. BOTTOM SHEET XÁC NHẬN VỊ TRÍ & 5 GỢI Ý CUỘN DỌC ─── */}
      <CustomBottomSheet
        snapPoints={[sheetCollapsedHeight, sheetExpandedHeight]}
        initialIndex={0}
        renderHeader={(isExpanded, toggleSnap) => (
          <View style={styles.sheetHeaderWrapper}>
            {/* Nếu đang ở Bước 2: Hiển thị dòng tóm tắt Điểm đón đã chốt có nút (Sửa lại) */}
            {!isStepPickup && (
              <TouchableOpacity
                style={styles.confirmedOriginSummary}
                onPress={handleBackToPickupStep}
                activeOpacity={0.7}
              >
                <Ionicons name="checkmark-circle" size={16} color="#00B37D" />
                <Text style={styles.confirmedOriginSummaryText} numberOfLines={1}>
                  Đón tại: <Text style={{ fontWeight: '600', color: '#1F2937' }}>{origin.address || 'Đã chọn điểm đón'}</Text>
                </Text>
                <Text style={styles.confirmedOriginEditText}>Sửa lại</Text>
              </TouchableOpacity>
            )}

            {/* Thông tin địa chỉ tâm bản đồ đang trỏ */}
            <View style={styles.pinAddressRow}>
              <Ionicons
                name="location"
                size={22}
                color={isStepPickup ? '#00B37D' : '#EF4444'}
              />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.pinAddressTarget, { color: isStepPickup ? '#008055' : '#EF4444' }]}>
                  {isStepPickup ? 'VỊ TRÍ ĐIỂM ĐÓN CỦA BẠN (XUẤT PHÁT)' : 'VỊ TRÍ ĐIỂM ĐẾN CỦA BẠN (TRẢ KHÁCH)'}
                </Text>
                <Text style={styles.pinAddressText} numberOfLines={2}>
                  {centerLocation?.address || activeAdjustLoc.address || 'Đang xác định địa chỉ tâm bản đồ...'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.savePinBtn}
                onPress={handleConfirmCenterToTarget}
                activeOpacity={0.8}
              >
                <Text style={styles.savePinBtnText}>Lưu vị trí</Text>
              </TouchableOpacity>
            </View>

            {/* Thông báo cự ly ước tính & Chuẩn xe ghép (chỉ hiển thị ở Bước 2) */}
            {!isStepPickup && distanceKm > 0 && (
              <View style={styles.distanceAlertRow}>
                <Ionicons
                  name={distanceKm >= 20 ? 'checkmark-circle' : 'alert-circle'}
                  size={16}
                  color={distanceKm >= 20 ? '#10B981' : '#F59E0B'}
                />
                <Text style={styles.distanceAlertText}>
                  Cự ly: <Text style={{ fontWeight: '700' }}>{distanceKm} km</Text>
                  {distanceKm >= 20 ? ' • Đạt chuẩn xe ghép (≥ 20km)' : ' • Chưa đạt yêu cầu tối thiểu 20km'}
                </Text>
              </View>
            )}
          </View>
        )}
        renderFooter={() => (
          <View style={styles.mapActionRow}>
            {isStepPickup ? (
              /* Bước 1: Nút Xác nhận Điểm đón • Tiếp tục → */
              <TouchableOpacity
                style={styles.confirmPickupFullBtn}
                onPress={handleConfirmPickupAndNext}
                activeOpacity={0.88}
              >
                <Text style={styles.mapProceedBtnText}>Xác nhận Điểm đón • Tiếp tục</Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 6 }} />
              </TouchableOpacity>
            ) : (
              /* Bước 2: Nút sửa điểm đón & Nút tiếp tục sang Tuyến đường */
              <>
                <TouchableOpacity
                  style={styles.mapSwitchBtn}
                  onPress={handleBackToPickupStep}
                  activeOpacity={0.8}
                >
                  <Text style={styles.mapSwitchBtnText}>← Sửa điểm đón</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.mapProceedBtn,
                    (!origin.lat || !destination.lat || distanceKm < 20) && styles.mapProceedBtnDisabled,
                  ]}
                  onPress={handleProceedToStep2}
                  activeOpacity={0.85}
                >
                  <Text style={styles.mapProceedBtnText}>Tiếp tục sang Tuyến đường</Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 4 }} />
                </TouchableOpacity>
              </>
            )}
          </View>
        )}
      >
        {/* Danh sách 5 kết quả Autocomplete v4 theo vị trí tâm ghim (dạng danh sách đứng gọn gàng) */}
        {(nearbySuggestions.length > 0 || isFetchingNearby) && (
          <View style={styles.nearbyContainer}>
            <View style={styles.nearbyHeaderRow}>
              <Text style={styles.nearbyHeaderTitle}>
                Gợi ý địa điểm lân cận {nearbySuggestions.length > 0 ? `(${nearbySuggestions.length})` : ''}
              </Text>
              {isFetchingNearby && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <ActivityIndicator size="small" color={BRAND_COLOR} />
                  <Text style={{ fontSize: 11, color: '#6B7280' }}>Đang tìm...</Text>
                </View>
              )}
            </View>

            {isFetchingNearby && nearbySuggestions.length === 0 ? (
              <View style={styles.nearbyLoadingRow}>
                <ActivityIndicator size="small" color={BRAND_COLOR} />
                <Text style={styles.nearbyLoadingText}>
                  Đang tìm kiếm địa điểm xung quanh...
                </Text>
              </View>
            ) : (
              <View style={styles.nearbyListContainer}>
                <ScrollView
                  style={styles.nearbyListScroll}
                  showsVerticalScrollIndicator={true}
                  nestedScrollEnabled={true}
                >
                  {nearbySuggestions.map((item, idx) => (
                    <TouchableOpacity
                      key={`${item.refid}_${idx}`}
                      style={[
                        styles.nearbyListItem,
                        idx === nearbySuggestions.length - 1 && { borderBottomWidth: 0 },
                      ]}
                      onPress={() => handleSelectNearbySuggestion(item)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.nearbyIndexCircle}>
                        <Text style={styles.nearbyIndexText}>{idx + 1}</Text>
                      </View>

                      <View style={styles.nearbyInfoCol}>
                        <View style={styles.nearbyNameRow}>
                          <Text style={styles.nearbyItemName} numberOfLines={1}>
                            {item.name || item.display}
                          </Text>
                          {typeof item.distance === 'number' && (
                            <Text style={styles.nearbyItemDist}>{item.distance} km</Text>
                          )}
                        </View>
                        <Text style={styles.nearbyItemAddress} numberOfLines={1}>
                          {item.address}
                        </Text>
                      </View>

                      <Ionicons name="chevron-forward" size={15} color="#CBD5E1" />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>
        )}
      </CustomBottomSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  // ==================== STYLES MÀN HÌNH TÌM KIẾM (SEARCH SCREEN) ====================
  searchContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  // Hộp thẻ nhập
  beCardWrapper: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  beInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 10,
  },
  beInputsColumn: {
    flex: 1,
  },
  beInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 8,
  },
  beInputRowFocused: {
    backgroundColor: '#FFFFFF',
  },
  originIconCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  destIconCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  beTextInput: {
    flex: 1,
    fontSize: 15,
    color: TEXT_PRIMARY,
    paddingVertical: 6,
  },
  inputActionIcon: {
    padding: 6,
  },
  beInputDivider: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginVertical: 4,
    marginLeft: 32,
  },
  beSwapBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
    ...Shadows.sm,
  },

  // Hàng Chips nhanh
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 10,
    gap: 8,
  },
  chipItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    gap: 4,
  },
  chipText: {
    fontSize: 13,
    color: '#374151',
    fontWeight: '500',
  },

  // Danh sách
  beListContainer: {
    flex: 1,
  },
  beListContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 90,
  },
  sectionHeaderTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  popularRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  itemIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  itemTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: TEXT_PRIMARY,
    marginBottom: 2,
  },
  itemSubtitle: {
    fontSize: 13,
    color: TEXT_SECONDARY,
    lineHeight: 18,
  },
  searchLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 8,
  },
  searchLoadingText: {
    fontSize: 13,
    color: TEXT_SECONDARY,
  },
  emptySearchBox: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
  },
  emptySearchText: {
    marginTop: 8,
    fontSize: 13,
    color: TEXT_SECONDARY,
    textAlign: 'center',
    lineHeight: 18,
  },
  searchBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    ...Shadows.md,
  },
  viewOnMapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLOR,
    height: 48,
    borderRadius: 12,
  },
  viewOnMapBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // ==================== STYLES MÀN HÌNH BẢN ĐỒ (MAP SCREEN) ====================
  mapScreenContainer: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#F9FAFB',
  },
  mapWrapper: {
    flex: 1,
    position: 'relative',
    marginBottom: SHEET_COLLAPSED_HEIGHT - 24, // Dừng chân bản đồ ngay mép bo cong của Bottom Sheet để tâm ghim và marker không bị lệch xuống dưới
  },
  mapFloatingActions: {
    position: 'absolute',
    right: 16,
    top: 120,
    gap: 10,
    zIndex: 10,
  },
  floatingActionBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    ...Shadows.md,
  },

  // Top Floating Card
  mapTopFloatingCard: {
    position: 'absolute',
    top: 10,
    left: 14,
    right: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 18,
    padding: 12,
    ...Shadows.md,
    zIndex: 20,
  },
  mapTopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  mapBackToSearchBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapTopTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: TEXT_PRIMARY,
  },
  mapTopSub: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 1,
  },
  segmentedTabsRow: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    padding: 3,
    gap: 4,
  },
  segmentedTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  segmentedTabActiveOrigin: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#10B981',
  },
  segmentedTabActiveDest: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  tabDotOrigin: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
    marginRight: 6,
  },
  tabDotDest: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    marginRight: 6,
  },
  segmentedTabText: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '500',
  },
  segmentedTabTextActive: {
    fontWeight: '700',
    color: TEXT_PRIMARY,
  },

  // Bottom Card
  mapBottomCard: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: Platform.OS === 'ios' ? 24 : 16,
    ...Shadows.lg,
    zIndex: 25,
  },
  confirmedOriginSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 8,
    gap: 8,
  },
  confirmedOriginSummaryText: {
    flex: 1,
    fontSize: 12,
    color: '#374151',
  },
  confirmedOriginEditText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#008055',
    textDecorationLine: 'underline',
  },
  pinAddressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  pinAddressTarget: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6B7280',
    letterSpacing: 0.5,
  },
  pinAddressText: {
    fontSize: 14,
    fontWeight: '600',
    color: TEXT_PRIMARY,
    marginTop: 2,
  },
  savePinBtn: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  savePinBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: BRAND_COLOR,
  },
  distanceAlertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 12,
    gap: 6,
  },
  distanceAlertText: {
    fontSize: 12,
    color: TEXT_PRIMARY,
  },
  mapActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  mapSwitchBtn: {
    paddingHorizontal: 16,
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapSwitchBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  confirmPickupFullBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: 14,
    backgroundColor: '#00B37D',
    ...Shadows.sm,
  },
  mapProceedBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: 14,
    backgroundColor: BRAND_COLOR,
    ...Shadows.sm,
  },
  mapProceedBtnDisabled: {
    backgroundColor: '#9CA3AF',
  },
  mapProceedBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sheetHeaderWrapper: {
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 2,
  },
  nearbyContainer: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 2,
  },
  nearbyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  nearbyHeaderTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4B5563',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  nearbyLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  nearbyLoadingText: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '500',
  },
  nearbyListContainer: {
    height: 104,
    overflow: 'hidden',
  },
  nearbyListScroll: {
    height: 104,
  },
  nearbyListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  nearbyIndexCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  nearbyIndexText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#374151',
  },
  nearbyInfoCol: {
    flex: 1,
    marginRight: 6,
  },
  nearbyNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  nearbyItemName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#111827',
  },
  nearbyItemDist: {
    fontSize: 11,
    fontWeight: '600',
    color: '#059669',
    marginLeft: 6,
  },
  nearbyItemAddress: {
    fontSize: 11.5,
    color: '#6B7280',
  },
});
