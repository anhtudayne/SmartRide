/**
 * SmartRide — Screen 3.12: Màn tìm chuyến — Form
 *
 * Form tìm kiếm chuyến đi đường dài tích hợp VietMap Autocomplete API v4:
 * - Điểm đón & Điểm đến dùng VietMap Autocomplete v4 (hiển thị 10 search results có khoảng cách)
 * - Tự động định vị GPS điểm đón khi mở màn hình (chuẩn 3 cấp administrative format)
 * - Nút hoán đổi (Swap) 2 chiều đón - trả mượt mà, không bị che khuất
 * - Ngày khởi hành (chips nhanh: Hôm nay, Ngày mai, Ngày kia)
 * - Số ghế cần đặt (stepper 1 - 6)
 * - Modal xác nhận bản đồ 2 ghim kéo thả (Điểm đón & Điểm đến) trực quan
 * - Tuyến đường phổ biến & Ưu đãi nổi bật
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  Keyboard,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  ArrowsDownUp,
  MapPin,
  CalendarBlank,
  Users,
  MagnifyingGlass,
  Clock,
  Tag,
  Crosshair,
  ShieldCheck,
  Compass,
  X,
  NavigationArrow,
  ArrowRight,
  Minus,
  Plus,
} from 'phosphor-react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  FadeInDown,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { format, addDays } from 'date-fns';
import { vi } from 'date-fns/locale';

import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { SmartMapView, SmartMapViewRefHandle, MarkerPoint } from '@/components/map/SmartMapView';
import { CalendarDatePickerModal } from '@/components/common/CalendarDatePickerModal';
import { geoService, PlaceSuggestion } from '@/services/geoService';
import { VIETMAP_CONFIG } from '@/constants/config';

export interface SelectedLocation {
  address: string;
  lat: number;
  lng: number;
  name?: string;
}

interface QuickRoute {
  id: string;
  from: string;
  fromShort: string;
  to: string;
  toShort: string;
  fromCoord: { lat: number; lng: number };
  toCoord: { lat: number; lng: number };
  priceTag: string;
}

const QUICK_ROUTES: QuickRoute[] = [
  {
    id: '1',
    from: 'TP. Hồ Chí Minh',
    fromShort: 'TP. HCM',
    to: 'TP. Đà Lạt',
    toShort: 'Đà Lạt',
    fromCoord: { lat: 10.7769, lng: 106.7009 },
    toCoord: { lat: 11.9404, lng: 108.4583 },
    priceTag: 'Từ 250k',
  },
  {
    id: '2',
    from: 'TP. Hồ Chí Minh',
    fromShort: 'TP. HCM',
    to: 'TP. Vũng Tàu',
    toShort: 'Vũng Tàu',
    fromCoord: { lat: 10.7769, lng: 106.7009 },
    toCoord: { lat: 10.3460, lng: 107.0843 },
    priceTag: 'Từ 120k',
  },
  {
    id: '3',
    from: 'TP. Hồ Chí Minh',
    fromShort: 'TP. HCM',
    to: 'TP. Cần Thơ',
    toShort: 'Cần Thơ',
    fromCoord: { lat: 10.7769, lng: 106.7009 },
    toCoord: { lat: 10.0452, lng: 105.7469 },
    priceTag: 'Từ 160k',
  },
  {
    id: '4',
    from: 'TP. Hồ Chí Minh',
    fromShort: 'TP. HCM',
    to: 'TP. Phan Thiết',
    toShort: 'Phan Thiết',
    fromCoord: { lat: 10.7769, lng: 106.7009 },
    toCoord: { lat: 10.9804, lng: 108.2615 },
    priceTag: 'Từ 180k',
  },
];

export default function SearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ destination?: string; bookForOther?: string }>();

  // Form State
  const [pickup, setPickup] = useState<SelectedLocation>({
    address: 'TP. Hồ Chí Minh (Vị trí hiện tại)',
    lat: 10.7769,
    lng: 106.7009,
    name: 'TP. Hồ Chí Minh',
  });

  const [dropoff, setDropoff] = useState<SelectedLocation>({
    address: params.destination || '',
    lat: params.destination ? 11.9404 : 0,
    lng: params.destination ? 108.4583 : 0,
    name: params.destination || '',
  });

  // Mặc định chọn Ngày mai (chuyến đi chốt lịch trước 24h nên hôm nay không còn chuyến mở bán)
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d;
  });
  const [seats, setSeats] = useState<number>(1);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [bookForOther, setBookForOther] = useState<boolean>(params.bookForOther === 'true');

  // Ref theo dõi việc người dùng đã tự chỉnh sửa điểm đón (tránh GPS ghi đè sau đó)
  const userEditedPickupRef = useRef<boolean>(false);

  // Active Input & Autocomplete State
  const [activeField, setActiveField] = useState<'pickup' | 'dropoff' | null>(null);
  const [pickupQuery, setPickupQuery] = useState<string>('TP. Hồ Chí Minh (Vị trí hiện tại)');
  const [dropoffQuery, setDropoffQuery] = useState<string>(params.destination || '');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const searchDebounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Map Confirmation State (Luồng 2 bước tuần tự: Điểm đón -> Điểm đến)
  const [isConfirmMapVisible, setIsConfirmMapVisible] = useState<boolean>(false);
  const [activeConfirmTarget, setActiveConfirmTarget] = useState<'pickup' | 'dropoff'>('pickup');
  const [isOverviewMode, setIsOverviewMode] = useState<boolean>(false);
  const [isGeocodingPickup, setIsGeocodingPickup] = useState<boolean>(false);
  const [isGeocodingDropoff, setIsGeocodingDropoff] = useState<boolean>(false);
  const confirmMapRef = useRef<SmartMapViewRefHandle>(null);
  const isProgrammaticMoveRef = useRef<boolean>(false);
  const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Refs giữ state mới nhất cho callback ổn định tuyệt đối (tránh re-render loop trên Fabric)
  const pickupRef = useRef(pickup);
  pickupRef.current = pickup;
  const dropoffRef = useRef(dropoff);
  dropoffRef.current = dropoff;
  const activeConfirmTargetRef = useRef(activeConfirmTarget);
  activeConfirmTargetRef.current = activeConfirmTarget;
  const isOverviewModeRef = useRef(isOverviewMode);
  isOverviewModeRef.current = isOverviewMode;

  const markProgrammaticMove = useCallback((durationMs = 950) => {
    isProgrammaticMoveRef.current = true;
    if (programmaticTimerRef.current) {
      clearTimeout(programmaticTimerRef.current);
    }
    programmaticTimerRef.current = setTimeout(() => {
      isProgrammaticMoveRef.current = false;
    }, durationMs);
  }, []);

  // Quick Date Chips + Calendar Modal state (bỏ Hôm nay vì chuyến chốt lịch trước 24h)
  const [isCalendarModalVisible, setIsCalendarModalVisible] = useState(false);

  // Animations cho nút Swap & nút Tìm chuyến đi
  const swapRotation = useSharedValue(0);
  const submitScale = useSharedValue(1);
  const swapIconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${swapRotation.value}deg` }],
  }));
  const submitBtnAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: submitScale.value }],
  }));
  const minSelectableDate = useMemo(() => {
    const d = addDays(new Date(), 1);
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);
  const dateOptions = useMemo(() => {
    const d1 = addDays(new Date(), 1);
    const d2 = addDays(new Date(), 2);
    const d3 = addDays(new Date(), 3);
    const d3Label = format(d3, 'EEEE', { locale: vi });
    const d3Title = d3Label.charAt(0).toUpperCase() + d3Label.slice(1);
    return [
      { label: 'Ngày mai', date: d1 },
      { label: 'Ngày kia', date: d2 },
      { label: d3Title, date: d3 },
    ];
  }, []);

  // Tự động định vị GPS điểm đón khi mở màn hình
  useEffect(() => {
    let isMounted = true;
    const initLocation = async () => {
      try {
        setIsLocating(true);
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          if (isMounted) setIsLocating(false);
          return;
        }
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!isMounted || userEditedPickupRef.current) {
          if (isMounted) setIsLocating(false);
          return;
        }
        const rev = await geoService.reverseGeocode(loc.coords.latitude, loc.coords.longitude, 2);
        if (!isMounted || userEditedPickupRef.current) {
          if (isMounted) setIsLocating(false);
          return;
        }
        const newLoc: SelectedLocation = {
          address: rev.address || 'Vị trí hiện tại của bạn',
          lat: loc.coords.latitude,
          lng: loc.coords.longitude,
          name: rev.name || 'Vị trí hiện tại',
        };
        setPickup(newLoc);
        setPickupQuery(newLoc.address);
      } catch (e) {
        console.warn('[search] Auto GPS retrieval failed:', e);
      } finally {
        if (isMounted) setIsLocating(false);
      }
    };

    initLocation();
    return () => {
      isMounted = false;
    };
  }, []);

  // Di chuyển camera đến ghim đang chọn để chỉnh tâm (Center Pin kiểu Grab/Be)
  const focusTargetOnMap = useCallback(
    (target: 'pickup' | 'dropoff', customCoord?: { lat: number; lng: number }) => {
      setIsOverviewMode(false);
      setActiveConfirmTarget(target);
      const loc = customCoord || (target === 'pickup' ? pickup : dropoff);
      if (loc.lat && loc.lng) {
        markProgrammaticMove(950);
        confirmMapRef.current?.flyTo([loc.lng, loc.lat], 16, 700);
      }
    },
    [pickup, dropoff, markProgrammaticMove],
  );

  // Tự động căn khung hình chứa cả 2 điểm đón và trả (Chế độ Toàn cảnh)
  const frameRoute = useCallback(() => {
    if (!confirmMapRef.current || pickup.lat === 0 || dropoff.lat === 0) return;
    setIsOverviewMode(true);
    markProgrammaticMove(1000);
    const minLng = Math.min(pickup.lng, dropoff.lng);
    const maxLng = Math.max(pickup.lng, dropoff.lng);
    const minLat = Math.min(pickup.lat, dropoff.lat);
    const maxLat = Math.max(pickup.lat, dropoff.lat);

    if (Math.abs(maxLng - minLng) < 0.001 && Math.abs(maxLat - minLat) < 0.001) {
      confirmMapRef.current.flyTo([(minLng + maxLng) / 2, (minLat + maxLat) / 2], 15, 600);
      return;
    }

    confirmMapRef.current.fitBounds(
      [maxLng, maxLat],
      [minLng, minLat],
      [100, 60, 240, 60],
      800,
    );
  }, [pickup.lat, pickup.lng, dropoff.lat, dropoff.lng, markProgrammaticMove]);

  // Chỉ chạy 1 lần khi mở Modal xác nhận: zoom thẳng vào điểm đang cần chỉnh để kéo bản đồ ngay
  useEffect(() => {
    if (isConfirmMapVisible) {
      const timer = setTimeout(() => {
        focusTargetOnMap(activeConfirmTarget);
      }, 350);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConfirmMapVisible]);

  // Khi có destination từ param, tự động geocode lấy toạ độ chính xác
  useEffect(() => {
    if (params.destination) {
      setDropoffQuery(params.destination);
      geoService.geocode(params.destination).then((results) => {
        if (results && results.length > 0) {
          setDropoff({
            address: results[0].address || params.destination!,
            lat: results[0].lat,
            lng: results[0].lng,
            name: results[0].name || params.destination!,
          });
        }
      }).catch(() => {});
    }
  }, [params.destination]);

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (searchDebounceTimer.current) {
        clearTimeout(searchDebounceTimer.current);
      }
    };
  }, []);

  // Autocomplete debounce khi gõ tìm kiếm
  const fetchAutocomplete = (text: string, lat?: number, lng?: number) => {
    if (searchDebounceTimer.current) {
      clearTimeout(searchDebounceTimer.current);
    }

    if (!text || text.trim().length < 2) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    searchDebounceTimer.current = setTimeout(async () => {
      try {
        const results = await geoService.autocomplete(text, lat, lng);
        setSuggestions(results.slice(0, 10));
      } catch (err) {
        setSuggestions([]);
      } finally {
        setIsSearching(false);
      }
    }, 300);
  };

  const handlePickupChange = (text: string) => {
    userEditedPickupRef.current = true;
    setPickupQuery(text);
    setActiveField('pickup');
    fetchAutocomplete(text, pickup.lat, pickup.lng);
  };

  const handleDropoffChange = (text: string) => {
    setDropoffQuery(text);
    setActiveField('dropoff');
    fetchAutocomplete(text, pickup.lat, pickup.lng);
  };

  // Chọn gợi ý Autocomplete
  const handleSelectSuggestion = async (item: PlaceSuggestion) => {
    Keyboard.dismiss();
    Haptics.selectionAsync();

    let lat = 10.7769;
    let lng = 106.7009;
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

    const loc: SelectedLocation = { address, lat, lng, name };

    if (activeField === 'pickup') {
      userEditedPickupRef.current = true;
      setPickup(loc);
      setPickupQuery(address);
    } else {
      setDropoff(loc);
      setDropoffQuery(address);
    }

    setActiveField(null);
    setSuggestions([]);
  };

  // Lấy vị trí GPS hiện tại
  const handleGetCurrentLocation = async () => {
    try {
      Haptics.selectionAsync();
      setIsLocating(true);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Quyền vị trí', 'Vui lòng cấp quyền vị trí để SmartRide tìm điểm đón chính xác.');
        setIsLocating(false);
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const rev = await geoService.reverseGeocode(loc.coords.latitude, loc.coords.longitude, 2);
      const newLoc: SelectedLocation = {
        address: rev.address || 'Vị trí hiện tại của bạn',
        lat: loc.coords.latitude,
        lng: loc.coords.longitude,
        name: rev.name || 'Vị trí hiện tại',
      };
      userEditedPickupRef.current = false;
      setPickup(newLoc);
      setPickupQuery(newLoc.address);
      setActiveField(null);
      setSuggestions([]);
      setIsLocating(false);
    } catch {
      setIsLocating(false);
    }
  };

  // Đảo 2 chiều điểm đón - điểm đến
  const handleSwap = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    swapRotation.value = withTiming(swapRotation.value + 180, { duration: 240 });
    userEditedPickupRef.current = true;
    const tempLoc = { ...pickup };
    const tempQuery = pickupQuery;

    setPickup({ ...dropoff });
    setPickupQuery(dropoffQuery);

    setDropoff(tempLoc);
    setDropoffQuery(tempQuery);

    setActiveField(null);
    setSuggestions([]);
  };

  // Chọn tuyến đường phổ biến
  const handleSelectQuickRoute = (route: QuickRoute) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const newPickup: SelectedLocation = {
      address: route.from,
      lat: route.fromCoord.lat,
      lng: route.fromCoord.lng,
      name: route.from,
    };
    const newDropoff: SelectedLocation = {
      address: route.to,
      lat: route.toCoord.lat,
      lng: route.toCoord.lng,
      name: route.to,
    };
    userEditedPickupRef.current = true;
    setPickup(newPickup);
    setPickupQuery(route.from);

    setDropoff(newDropoff);
    setDropoffQuery(route.to);

    setActiveField(null);
    setSuggestions([]);
  };

  // Kéo bản đồ với Ghim cố định ở tâm (Center Pin kiểu Grab/Be) - Ổn định tuyệt đối với Ref
  const handleCenterPinChange = useCallback(
    (loc: { lat: number; lng: number; address?: string }) => {
      if (isOverviewModeRef.current || isProgrammaticMoveRef.current) return;
      if (!loc.lat || !loc.lng) return;

      const target = activeConfirmTargetRef.current;
      const currentTarget = target === 'pickup' ? pickupRef.current : dropoffRef.current;
      const dLat = Math.abs(loc.lat - currentTarget.lat);
      const dLng = Math.abs(loc.lng - currentTarget.lng);
      // Bỏ qua nếu dịch chuyển quá nhỏ (< 4 mét) để không ghi đè địa chỉ gốc khi vừa bay camera tới
      if (dLat < 0.00004 && dLng < 0.00004) return;

      Haptics.selectionAsync();
      const resolvedAddress = loc.address || `Toạ độ (${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)})`;

      if (target === 'pickup') {
        userEditedPickupRef.current = true;
        setPickup({
          lat: loc.lat,
          lng: loc.lng,
          address: resolvedAddress,
          name: resolvedAddress.split(',')[0],
        });
        setPickupQuery(resolvedAddress);
      } else {
        setDropoff({
          lat: loc.lat,
          lng: loc.lng,
          address: resolvedAddress,
          name: resolvedAddress.split(',')[0],
        });
        setDropoffQuery(resolvedAddress);
      }
    },
    [],
  );

  // Danh sách điểm WebGL CircleLayer hiển thị trên bản đồ xác nhận
  const confirmMarkers: MarkerPoint[] = useMemo(() => {
    const list: MarkerPoint[] = [];
    if ((isOverviewMode || activeConfirmTarget !== 'pickup') && pickup.lat !== 0 && pickup.lng !== 0) {
      list.push({
        id: 'pickup_marker',
        lat: pickup.lat,
        lng: pickup.lng,
        title: 'Điểm đón',
        type: 'pickup',
        color: '#00B37D',
      });
    }
    if ((isOverviewMode || activeConfirmTarget !== 'dropoff') && dropoff.lat !== 0 && dropoff.lng !== 0) {
      list.push({
        id: 'dropoff_marker',
        lat: dropoff.lat,
        lng: dropoff.lng,
        title: 'Điểm đến',
        type: 'dropoff',
        color: '#EF4444',
      });
    }
    return list;
  }, [activeConfirmTarget, dropoff.lat, dropoff.lng, isOverviewMode, pickup.lat, pickup.lng]);

  // Kéo ghim Điểm đón trên bản đồ xác nhận
  const handlePickupDragEnd = async (payload: any) => {
    const coords = payload?.geometry?.coordinates;
    if (!coords || coords.length < 2) return;
    const [lng, lat] = coords;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    userEditedPickupRef.current = true;
    setPickup((prev) => ({ ...prev, lat, lng }));
    setIsGeocodingPickup(true);
    try {
      const rev = await geoService.reverseGeocode(lat, lng, 2);
      const address = rev.address || `Toạ độ (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
      setPickup({
        lat,
        lng,
        address,
        name: rev.name || address.split(',')[0],
      });
      setPickupQuery(address);
    } catch (e) {
      console.warn('[search] Reverse geocode pickup drag failed:', e);
    } finally {
      setIsGeocodingPickup(false);
    }
  };

  // Kéo ghim Điểm đến trên bản đồ xác nhận
  const handleDropoffDragEnd = async (payload: any) => {
    const coords = payload?.geometry?.coordinates;
    if (!coords || coords.length < 2) return;
    const [lng, lat] = coords;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setDropoff((prev) => ({ ...prev, lat, lng }));
    setIsGeocodingDropoff(true);
    try {
      const rev = await geoService.reverseGeocode(lat, lng, 2);
      const address = rev.address || `Toạ độ (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
      setDropoff({
        lat,
        lng,
        address,
        name: rev.name || address.split(',')[0],
      });
      setDropoffQuery(address);
    } catch (e) {
      console.warn('[search] Reverse geocode dropoff drag failed:', e);
    } finally {
      setIsGeocodingDropoff(false);
    }
  };

  // Chạm bản đồ để di chuyển điểm đang chọn (activeConfirmTarget)
  const handleMapTapReposition = async (coords: { lat: number; lng: number }) => {
    const { lat, lng } = coords;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsOverviewMode(false);
    markProgrammaticMove(850);
    confirmMapRef.current?.flyTo([lng, lat], 16, 550);

    if (activeConfirmTarget === 'pickup') {
      userEditedPickupRef.current = true;
      setPickup((prev) => ({ ...prev, lat, lng }));
      setIsGeocodingPickup(true);
      try {
        const rev = await geoService.reverseGeocode(lat, lng, 2);
        const address = rev.address || `Toạ độ (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
        setPickup({
          lat,
          lng,
          address,
          name: rev.name || address.split(',')[0],
        });
        setPickupQuery(address);
      } catch (e) {
        console.warn('[search] Reverse geocode pickup tap failed:', e);
      } finally {
        setIsGeocodingPickup(false);
      }
    } else {
      setDropoff((prev) => ({ ...prev, lat, lng }));
      setIsGeocodingDropoff(true);
      try {
        const rev = await geoService.reverseGeocode(lat, lng, 2);
        const address = rev.address || `Toạ độ (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
        setDropoff({
          lat,
          lng,
          address,
          name: rev.name || address.split(',')[0],
        });
        setDropoffQuery(address);
      } catch (e) {
        console.warn('[search] Reverse geocode dropoff tap failed:', e);
      } finally {
        setIsGeocodingDropoff(false);
      }
    }
  };

  // Xác nhận từ bản đồ và chuyển sang màn search-results
  const handleConfirmAndProceed = () => {
    if (!pickup.address || pickup.lat === 0) {
      Alert.alert('Chưa có điểm đón', 'Vui lòng xác định vị trí điểm đón trên bản đồ.');
      return;
    }
    if (!dropoff.address || dropoff.lat === 0) {
      Alert.alert('Chưa có điểm đến', 'Vui lòng xác định vị trí điểm đến trên bản đồ.');
      return;
    }

    setIsConfirmMapVisible(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const formattedDate = format(selectedDate, 'yyyy-MM-dd');

    router.push({
      pathname: '/(passenger)/(home)/search-results' as any,
      params: {
        pickupLat: pickup.lat.toString(),
        pickupLng: pickup.lng.toString(),
        pickupAddress: pickup.address,
        dropoffLat: dropoff.lat.toString(),
        dropoffLng: dropoff.lng.toString(),
        dropoffAddress: dropoff.address,
        date: formattedDate,
        seats: seats.toString(),
        bookForOther: bookForOther ? 'true' : 'false',
      },
    });
  };

  // Số lượng ghế (1 - 6)
  const handleSeatChange = (delta: number) => {
    const next = seats + delta;
    if (next >= 1 && next <= 6) {
      Haptics.selectionAsync();
      setSeats(next);
    }
  };

  // Bấm Tìm chuyến đi -> Tự động xác thực và mở modal xác nhận bản đồ
  const handleSubmit = async () => {
    Keyboard.dismiss();
    setActiveField(null);

    let finalPickup = { ...pickup };
    let finalDropoff = { ...dropoff };

    // Resolve pickup if query text differs or coordinates missing
    const trimmedPickupQuery = pickupQuery.trim();
    if (trimmedPickupQuery && (trimmedPickupQuery !== finalPickup.address || finalPickup.lat === 0)) {
      try {
        const geoResults = await geoService.geocode(trimmedPickupQuery);
        if (geoResults && geoResults.length > 0) {
          finalPickup = {
            address: geoResults[0].address || trimmedPickupQuery,
            lat: geoResults[0].lat,
            lng: geoResults[0].lng,
            name: geoResults[0].name || trimmedPickupQuery,
          };
          setPickup(finalPickup);
        }
      } catch (err) {
        console.warn('[search] Geocoding pickup query failed:', err);
      }
    }

    if (!finalPickup.address || finalPickup.lat === 0) {
      Alert.alert('Chưa có điểm đón', 'Vui lòng chọn hoặc nhập điểm đón của bạn.');
      return;
    }

    // Resolve dropoff if query text differs or coordinates missing
    const trimmedDropoffQuery = dropoffQuery.trim();
    if (trimmedDropoffQuery && (trimmedDropoffQuery !== finalDropoff.address || finalDropoff.lat === 0)) {
      try {
        const geoResults = await geoService.geocode(trimmedDropoffQuery);
        if (geoResults && geoResults.length > 0) {
          finalDropoff = {
            address: geoResults[0].address || trimmedDropoffQuery,
            lat: geoResults[0].lat,
            lng: geoResults[0].lng,
            name: geoResults[0].name || trimmedDropoffQuery,
          };
          setDropoff(finalDropoff);
        }
      } catch (err) {
        console.warn('[search] Geocoding dropoff query failed:', err);
      }
    }

    if (!finalDropoff.address || finalDropoff.lat === 0) {
      Alert.alert('Chưa có điểm đến', 'Vui lòng chọn hoặc nhập điểm bạn muốn đến.');
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setActiveConfirmTarget('pickup');
    setIsOverviewMode(false);
    setIsConfirmMapVisible(true);
  };

  // ─── MÀN HÌNH BẢN ĐỒ XÁC NHẬN 2 BƯỚC TUẦN TỰ (1. Điểm đón -> 2. Điểm đến) ───
  if (isConfirmMapVisible) {
    const isStepPickup = activeConfirmTarget === 'pickup';
    const isUpdating = isStepPickup ? isGeocodingPickup : isGeocodingDropoff;

    return (
      <View style={styles.modalContainer}>
        {/* Header Gradient bo góc đồng bộ */}
        <LinearGradient
          colors={['#009EFD', '#12C9B4', '#2AF598']}
          locations={[0, 0.55, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.modalHeaderGradient, { paddingTop: insets.top + Spacing.xs }]}
        >
          <View style={styles.modalHeaderRow}>
            <TouchableOpacity
              style={styles.headerCircleBtn}
              onPress={() => {
                if (!isStepPickup) {
                  Haptics.selectionAsync();
                  focusTargetOnMap('pickup');
                } else {
                  setIsConfirmMapVisible(false);
                }
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <ArrowLeft size={20} color="#FFFFFF" weight="bold" />
            </TouchableOpacity>

            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={styles.modalStepRow}>
                <View style={styles.modalStepPill}>
                  <Text style={styles.modalStepPillText}>
                    {isStepPickup ? 'Bước 1/2' : 'Bước 2/2'}
                  </Text>
                </View>
                <Text style={styles.modalHeaderTitle}>
                  {isStepPickup ? 'Xác nhận điểm đón' : 'Xác nhận điểm đến'}
                </Text>
              </View>
              <Text style={styles.modalHeaderSub} numberOfLines={1}>
                {isStepPickup
                  ? 'Kéo bản đồ đặt ghim xanh vào đúng nơi đón'
                  : 'Kéo bản đồ đặt ghim đỏ vào đúng điểm đến'}
              </Text>
            </View>
          </View>
        </LinearGradient>

        {/* Map Area */}
        <View style={styles.modalMapBox}>
          <SmartMapView
            ref={confirmMapRef}
            styleURL={VIETMAP_CONFIG.STYLE_URL}
            initialCenter={[
              isStepPickup ? (pickup.lng || 106.7009) : (dropoff.lng || 108.2022),
              isStepPickup ? (pickup.lat || 10.7769) : (dropoff.lat || 16.0544),
            ]}
            initialZoom={16}
            markers={[]}
            showCenterPin={true}
            centerPinColor={isStepPickup ? '#00B37D' : '#EF4444'}
            onCenterChange={handleCenterPinChange}
            routeCoordinates={[]}
            routeColor="#00B37D"
            onPressMap={handleMapTapReposition}
          />
        </View>

        {/* Bottom Sequential Confirmation Panel */}
        <View style={[styles.confirmBottomBar, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <Text style={styles.confirmHintText}>
            {isStepPickup
              ? 'Bước 1/2: Kéo bản đồ để đặt thanh ghim màu xanh vào đúng vị trí đón của bạn'
              : 'Bước 2/2: Kéo bản đồ để đặt thanh ghim màu đỏ vào đúng vị trí điểm đến'}
          </Text>

          <View style={styles.confirmAddressCards}>
            {isStepPickup ? (
              /* Bước 1: CHỈ hiển thị duy nhất card Điểm đón */
              <View
                style={[
                  styles.confirmAddressCard,
                  styles.confirmAddressCardActivePickup,
                ]}
              >
                <View style={[styles.confirmCardIconBox, { backgroundColor: '#E6F9F2' }]}>
                  <Ionicons name="location" size={20} color="#00B37D" />
                </View>
                <View style={styles.confirmCardContent}>
                  <View style={styles.confirmCardHeaderRow}>
                    <Text style={[styles.confirmCardLabel, { color: '#008055' }]}>
                      VỊ TRÍ ĐIỂM ĐÓN CỦA BẠN
                    </Text>
                    <Text
                      style={[
                        styles.confirmCardBadge,
                        { color: '#008055', backgroundColor: '#E6F9F2' },
                      ]}
                    >
                      {isUpdating ? 'Đang cập nhật...' : 'Đang chỉnh ghim'}
                    </Text>
                  </View>
                  <Text style={styles.confirmCardAddress} numberOfLines={2}>
                    {pickup.address || 'Chưa xác định điểm đón'}
                  </Text>
                </View>
              </View>
            ) : (
              /* Bước 2: Hiển thị tóm tắt điểm đón đã chốt + card Điểm đến */
              <>
                <TouchableOpacity
                  style={styles.confirmedPickupSummary}
                  onPress={() => {
                    Haptics.selectionAsync();
                    focusTargetOnMap('pickup');
                  }}
                  activeOpacity={0.7}
                >
                  <Ionicons name="checkmark-circle" size={16} color="#00B37D" />
                  <Text style={styles.confirmedPickupSummaryText} numberOfLines={1}>
                    Đón tại: <Text style={{ fontFamily: FontFamily.semiBold, color: Colors.neutral[800] }}>{pickup.address}</Text>
                  </Text>
                  <Text style={styles.confirmedPickupEditText}>Sửa lại</Text>
                </TouchableOpacity>

                <View
                  style={[
                    styles.confirmAddressCard,
                    styles.confirmAddressCardActiveDropoff,
                  ]}
                >
                  <View style={[styles.confirmCardIconBox, { backgroundColor: '#FEE2E2' }]}>
                    <Ionicons name="flag" size={18} color="#EF4444" />
                  </View>
                  <View style={styles.confirmCardContent}>
                    <View style={styles.confirmCardHeaderRow}>
                      <Text style={[styles.confirmCardLabel, { color: '#EF4444' }]}>
                        VỊ TRÍ ĐIỂM ĐẾN CỦA BẠN
                      </Text>
                      <Text
                        style={[
                          styles.confirmCardBadge,
                          { color: '#DC2626', backgroundColor: '#FEE2E2' },
                        ]}
                      >
                        {isUpdating ? 'Đang cập nhật...' : 'Đang chỉnh ghim'}
                      </Text>
                    </View>
                    <Text style={styles.confirmCardAddress} numberOfLines={2}>
                      {dropoff.address || 'Chưa xác định điểm đến'}
                    </Text>
                  </View>
                </View>
              </>
            )}
          </View>

          <TouchableOpacity
            style={styles.confirmSubmitBtn}
            onPress={() => {
              if (isStepPickup) {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                focusTargetOnMap('dropoff');
              } else {
                handleConfirmAndProceed();
              }
            }}
            activeOpacity={0.88}
          >
            <LinearGradient
              colors={['#009EFD', '#00C896']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.confirmSubmitGradient}
            >
              <Text style={styles.confirmSubmitText}>
                {isStepPickup ? 'Xác nhận Điểm đón • Tiếp tục' : 'Xác nhận Điểm đến & Tìm chuyến'}
              </Text>
              <Ionicons
                name={isStepPickup ? 'arrow-forward' : 'checkmark-circle'}
                size={20}
                color="#FFFFFF"
              />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 40 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ─── Header Gradient bo góc đồng bộ SmartRide ─── */}
        <LinearGradient
          colors={['#009EFD', '#12C9B4', '#2AF598']}
          locations={[0, 0.55, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.headerGradient, { paddingTop: insets.top + Spacing.xs }]}
        >
          <View style={styles.headerOrbTopRight} pointerEvents="none" />
          <View style={styles.headerOrbBottomLeft} pointerEvents="none" />

          <View style={styles.headerRow}>
            <TouchableOpacity
              style={styles.headerCircleBtn}
              onPress={() => router.back()}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <ArrowLeft size={20} color="#FFFFFF" weight="bold" />
            </TouchableOpacity>

            <View style={styles.headerTitles}>
              <Text style={styles.headerTitle}>Tìm chuyến đi</Text>
              <Text style={styles.headerSubtitle}>
                Xe ghép liên tỉnh đón trả tận nơi
              </Text>
            </View>

            <TouchableOpacity
              style={styles.headerCircleBtn}
              onPress={handleGetCurrentLocation}
              disabled={isLocating}
              accessibilityLabel="Định vị vị trí hiện tại"
            >
              {isLocating ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Crosshair size={20} color="#FFFFFF" weight="bold" />
              )}
            </TouchableOpacity>
          </View>
        </LinearGradient>

        {/* ─── Khối nội dung chính gối nhẹ lên Header ─── */}
        <View style={styles.bodyWrapper}>
          {/* Book For Other Banner */}
          {bookForOther && (
            <Animated.View
              entering={FadeInDown.duration(300)}
              style={styles.bookForOtherBanner}
            >
              <Users size={15} color="#047857" weight="fill" />
              <Text style={styles.bookForOtherText}>
                Bạn đang tìm chuyến đặt hộ người thân
              </Text>
              <TouchableOpacity
                onPress={() => setBookForOther(false)}
                hitSlop={8}
              >
                <X size={15} color="#047857" weight="bold" />
              </TouchableOpacity>
            </Animated.View>
          )}

          {/* ─── Search Form Card ─── */}
          <Animated.View
            entering={FadeInDown.duration(400).delay(60)}
            style={styles.formCard}
          >
            {/* Pickup & Dropoff Inputs Container */}
            <View
              style={[
                styles.locationsContainer,
                activeField !== null && styles.locationsContainerFocused,
              ]}
            >
              {/* Visual Route Indicator Line */}
              <View style={styles.routeIndicator}>
                <View style={styles.dotOrigin} />
                <View style={styles.dashedLine} />
                <View style={styles.dotDestination} />
              </View>

              {/* Inputs Column */}
              <View style={styles.inputsColumn}>
                {/* Pickup Input */}
                <View style={styles.inputWrapper}>
                  <Text style={styles.inputLabel}>ĐIỂM ĐÓN</Text>
                  <View style={styles.inputRow}>
                    <TextInput
                      style={styles.textInput}
                      placeholder="Nhập điểm đón của bạn..."
                      placeholderTextColor="#94A3B8"
                      value={pickupQuery}
                      onChangeText={handlePickupChange}
                      onFocus={() => {
                        setActiveField('pickup');
                        if (pickupQuery.length >= 2)
                          fetchAutocomplete(pickupQuery, pickup.lat, pickup.lng);
                      }}
                    />
                    {pickupQuery.length > 0 && (
                      <TouchableOpacity
                        onPress={() => {
                          userEditedPickupRef.current = true;
                          setPickupQuery('');
                          setPickup({ address: '', lat: 0, lng: 0 });
                          setSuggestions([]);
                        }}
                        style={styles.clearBtn}
                        hitSlop={8}
                      >
                        <X size={15} color="#94A3B8" weight="bold" />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      onPress={handleGetCurrentLocation}
                      style={styles.inlineGpsBtn}
                      hitSlop={8}
                    >
                      <NavigationArrow
                        size={15}
                        color="#059669"
                        weight="fill"
                      />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.inputDivider} />

                {/* Dropoff Input */}
                <View style={styles.inputWrapper}>
                  <Text style={styles.inputLabel}>ĐIỂM ĐẾN</Text>
                  <View style={styles.inputRow}>
                    <TextInput
                      style={styles.textInput}
                      placeholder="Bạn muốn đi tới đâu?"
                      placeholderTextColor="#94A3B8"
                      value={dropoffQuery}
                      onChangeText={handleDropoffChange}
                      onFocus={() => {
                        setActiveField('dropoff');
                        if (dropoffQuery.length >= 2)
                          fetchAutocomplete(dropoffQuery, pickup.lat, pickup.lng);
                      }}
                    />
                    {dropoffQuery.length > 0 && (
                      <TouchableOpacity
                        onPress={() => {
                          setDropoffQuery('');
                          setDropoff({ address: '', lat: 0, lng: 0 });
                          setSuggestions([]);
                        }}
                        style={styles.clearBtn}
                        hitSlop={8}
                      >
                        <X size={15} color="#94A3B8" weight="bold" />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </View>

              {/* Swap Button xoay mượt 180° */}
              <TouchableOpacity
                style={styles.swapButton}
                onPress={handleSwap}
                activeOpacity={0.85}
              >
                <Animated.View style={swapIconStyle}>
                  <ArrowsDownUp size={17} color="#047857" weight="bold" />
                </Animated.View>
              </TouchableOpacity>
            </View>

            {/* ─── Autocomplete Suggestions Dropdown ─── */}
            {activeField && (
              <View style={styles.suggestionsContainer}>
                {activeField === 'pickup' && (
                  <View style={styles.shortcutRow}>
                    <TouchableOpacity
                      style={styles.shortcutBtn}
                      onPress={handleGetCurrentLocation}
                    >
                      <NavigationArrow size={14} color="#059669" weight="fill" />
                      <Text style={styles.shortcutBtnText}>
                        Dùng vị trí hiện tại của bạn
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {isSearching ? (
                  <View style={styles.searchingRow}>
                    <ActivityIndicator size="small" color={BRAND_COLOR} />
                    <Text style={styles.searchingText}>
                      Đang tìm địa điểm...
                    </Text>
                  </View>
                ) : suggestions.length > 0 ? (
                  <View style={styles.suggestionsList}>
                    {suggestions.map((item, idx) => (
                      <TouchableOpacity
                        key={`${item.refid}_${idx}`}
                        style={styles.suggestionItem}
                        onPress={() => handleSelectSuggestion(item)}
                      >
                        <View style={styles.suggestionIconBox}>
                          <MapPin size={16} color="#64748B" weight="duotone" />
                        </View>
                        <View style={styles.suggestionInfo}>
                          <View style={styles.suggestionTitleRow}>
                            <Text
                              style={styles.suggestionName}
                              numberOfLines={1}
                            >
                              {item.name || item.display}
                            </Text>
                            {typeof item.distance === 'number' && (
                              <Text style={styles.suggestionDistance}>
                                {item.distance} km
                              </Text>
                            )}
                          </View>
                          <Text
                            style={styles.suggestionAddress}
                            numberOfLines={1}
                          >
                            {item.address}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : (activeField === 'pickup' ? pickupQuery : dropoffQuery).trim()
                    .length >= 2 ? (
                  <View style={styles.emptySuggestions}>
                    <Text style={styles.emptySuggestionsText}>
                      Không tìm thấy địa điểm phù hợp
                    </Text>
                  </View>
                ) : null}
              </View>
            )}

            {/* ─── Ngày khởi hành (Tinh gọn, không lặp ngày 2 lần) ─── */}
            <View style={styles.fieldSection}>
              <View style={styles.fieldHeader}>
                <View style={styles.fieldTitleGroup}>
                  <CalendarBlank size={17} color="#0F172A" weight="duotone" />
                  <Text style={styles.fieldTitle}>Ngày khởi hành</Text>
                </View>
                <View style={styles.leadTimePill}>
                  <Text style={styles.leadTimePillText}>Chốt lịch trước 24h</Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.dateInputBox}
                activeOpacity={0.8}
                onPress={() => {
                  Haptics.selectionAsync();
                  setIsCalendarModalVisible(true);
                }}
              >
                <View style={styles.dateInputTextCol}>
                  <Text style={styles.dateInputLabel}>Ngày đi đã chọn</Text>
                  <Text style={styles.dateInputValue}>
                    {format(selectedDate, 'EEEE, dd/MM/yyyy', { locale: vi })}
                  </Text>
                </View>
                <View style={styles.dateInputIconBox}>
                  <CalendarBlank size={16} color="#047857" weight="bold" />
                  <Text style={styles.dateInputIconText}>Chọn lịch</Text>
                </View>
              </TouchableOpacity>

              <View style={styles.dateChipsRow}>
                {dateOptions.map((opt, idx) => {
                  const isSelected =
                    format(selectedDate, 'yyyy-MM-dd') ===
                    format(opt.date, 'yyyy-MM-dd');
                  return (
                    <TouchableOpacity
                      key={idx}
                      style={[
                        styles.dateChip,
                        isSelected && styles.dateChipActive,
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setSelectedDate(opt.date);
                      }}
                    >
                      <Text
                        style={[
                          styles.dateChipText,
                          isSelected && styles.dateChipTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                      <Text
                        style={[
                          styles.dateChipSub,
                          isSelected && styles.dateChipSubActive,
                        ]}
                      >
                        {format(opt.date, 'dd/MM')}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* ─── Số hành khách (1 hàng ngang gọn gàng, tối ưu không gian) ─── */}
            <View style={styles.seatsInlineSection}>
              <View style={styles.seatsLeftCol}>
                <View style={styles.seatsIconBox}>
                  <Users size={17} color="#047857" weight="duotone" />
                </View>
                <View>
                  <Text style={styles.seatsRowTitle}>Số hành khách</Text>
                  <Text style={styles.seatsRowSub}>Tối đa 6 ghế mỗi lượt đặt</Text>
                </View>
              </View>

              <View style={styles.stepperCapsule}>
                <TouchableOpacity
                  style={[
                    styles.stepperCircleBtn,
                    seats <= 1 && styles.stepperCircleBtnDisabled,
                  ]}
                  onPress={() => handleSeatChange(-1)}
                  disabled={seats <= 1}
                >
                  <Minus
                    size={15}
                    color={seats <= 1 ? '#CBD5E1' : '#047857'}
                    weight="bold"
                  />
                </TouchableOpacity>

                <Text style={styles.seatCount}>{seats}</Text>

                <TouchableOpacity
                  style={[
                    styles.stepperCircleBtn,
                    seats >= 6 && styles.stepperCircleBtnDisabled,
                  ]}
                  onPress={() => handleSeatChange(1)}
                  disabled={seats >= 6}
                >
                  <Plus
                    size={15}
                    color={seats >= 6 ? '#CBD5E1' : '#047857'}
                    weight="bold"
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* ─── Submit Search Button (Gradient đồng bộ + Spring press) ─── */}
            <Animated.View style={submitBtnAnimStyle}>
              <TouchableOpacity
                style={styles.submitBtnContainer}
                onPress={handleSubmit}
                onPressIn={() => {
                  submitScale.value = withSpring(0.97, { damping: 16 });
                }}
                onPressOut={() => {
                  submitScale.value = withSpring(1, { damping: 16 });
                }}
                activeOpacity={0.9}
              >
                <LinearGradient
                  colors={['#009EFD', '#00C896']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.submitBtnGradient}
                >
                  <MagnifyingGlass size={19} color="#FFFFFF" weight="bold" />
                  <Text style={styles.submitBtnText}>Tìm Chuyến Đi</Text>
                </LinearGradient>
              </TouchableOpacity>
            </Animated.View>
          </Animated.View>

          {/* ─── Section: Tuyến đường phổ biến ─── */}
          <Animated.View
            entering={FadeInDown.duration(420).delay(150)}
            style={styles.extraSection}
          >
            <View style={styles.sectionHeaderRow}>
              <Clock size={17} color="#0F172A" weight="duotone" />
              <Text style={styles.sectionTitle}>Tuyến phổ biến</Text>
            </View>

            <View style={styles.quickRoutesGrid}>
              {QUICK_ROUTES.map((route) => (
                <TouchableOpacity
                  key={route.id}
                  style={styles.quickRouteCard}
                  onPress={() => handleSelectQuickRoute(route)}
                  activeOpacity={0.82}
                >
                  <View style={styles.quickRouteTop}>
                    <View style={styles.quickRoutePricePill}>
                      <Text style={styles.quickRoutePrice}>
                        {route.priceTag}
                      </Text>
                    </View>
                    <ArrowRight size={13} color="#94A3B8" weight="bold" />
                  </View>
                  <View style={styles.quickRouteBody}>
                    <Text style={styles.quickRouteCity} numberOfLines={1}>
                      {route.fromShort}
                    </Text>
                    <ArrowRight size={12} color="#059669" weight="bold" />
                    <Text style={styles.quickRouteCity} numberOfLines={1}>
                      {route.toShort}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </Animated.View>

          {/* ─── Section: Cam kết dịch vụ SmartRide ─── */}
          <Animated.View
            entering={FadeInDown.duration(420).delay(220)}
            style={styles.extraSection}
          >
            <View style={styles.sectionHeaderRow}>
              <ShieldCheck size={17} color="#059669" weight="fill" />
              <Text style={styles.sectionTitle}>Cam kết dịch vụ SmartRide</Text>
            </View>

            <View style={styles.promoCardsRow}>
              <View style={styles.promoCard}>
                <View style={styles.promoIconBox}>
                  <Tag size={18} color="#059669" weight="duotone" />
                </View>
                <View style={styles.promoContent}>
                  <Text style={styles.promoTitle}>Đi chung tiết kiệm đến 40%</Text>
                  <Text style={styles.promoSub}>
                    Giá minh bạch trọn gói, không phát sinh phụ phí
                  </Text>
                </View>
              </View>

              <View style={styles.promoCard}>
                <View
                  style={[styles.promoIconBox, { backgroundColor: '#F0F9FF' }]}
                >
                  <Compass size={18} color="#0284C7" weight="duotone" />
                </View>
                <View style={styles.promoContent}>
                  <Text style={styles.promoTitle}>Đón tận nơi • Đúng giờ đích</Text>
                  <Text style={styles.promoSub}>
                    Chốt khung giờ đón chính xác trước 24 tiếng
                  </Text>
                </View>
              </View>
            </View>
          </Animated.View>
        </View>
      </ScrollView>

      {/* Modal chọn ngày trên Lịch (Calendar) */}
      <CalendarDatePickerModal
        visible={isCalendarModalVisible}
        selectedDate={selectedDate}
        minDate={minSelectableDate}
        onSelectDate={(newDate) => setSelectedDate(newDate)}
        onClose={() => setIsCalendarModalVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F7F6',
  },
  headerGradient: {
    paddingHorizontal: Spacing.base,
    paddingBottom: 52,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#005F73',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 6,
  },
  headerOrbTopRight: {
    position: 'absolute',
    top: -32,
    right: -24,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  headerOrbBottomLeft: {
    position: 'absolute',
    bottom: -44,
    left: -24,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
  },
  headerCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitles: {
    flex: 1,
    marginLeft: 12,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 1,
  },
  bodyWrapper: {
    paddingHorizontal: Spacing.base,
    marginTop: -36,
  },
  bookForOtherBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    gap: 8,
    marginBottom: 10,
  },
  bookForOtherText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: '#047857',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 15,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.09,
    shadowRadius: 18,
    elevation: 5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  locationsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
  },
  locationsContainerFocused: {
    borderColor: '#6EE7B7',
    backgroundColor: '#FFFFFF',
  },
  routeIndicator: {
    width: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  dotOrigin: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: '#059669',
    borderWidth: 2,
    borderColor: '#D1FAE5',
  },
  dashedLine: {
    width: 1.5,
    height: 40,
    backgroundColor: '#CBD5E1',
    marginVertical: 4,
  },
  dotDestination: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: '#EF4444',
    borderWidth: 2,
    borderColor: '#FEE2E2',
  },
  inputsColumn: {
    flex: 1,
    paddingHorizontal: 6,
  },
  inputWrapper: {
    minHeight: 46,
    justifyContent: 'center',
  },
  inputLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 9.5,
    color: '#94A3B8',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  textInput: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: FontFamily.semiBold,
    color: '#0F172A',
    paddingVertical: 2,
  },
  clearBtn: {
    padding: 4,
    marginRight: 2,
  },
  inlineGpsBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 5,
  },
  swapButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
    marginLeft: 6,
  },
  suggestionsContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  shortcutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  shortcutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: '#ECFDF5',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    gap: 6,
  },
  shortcutBtnText: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#047857',
  },
  searchingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 8,
  },
  searchingText: {
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
    color: '#64748B',
  },
  suggestionsList: {
    maxHeight: 260,
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1F5F9',
  },
  suggestionIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  suggestionInfo: {
    flex: 1,
  },
  suggestionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  suggestionName: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    flex: 1,
  },
  suggestionDistance: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#059669',
    marginLeft: 6,
  },
  suggestionAddress: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  emptySuggestions: {
    padding: 14,
    alignItems: 'center',
  },
  emptySuggestionsText: {
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
    color: '#94A3B8',
  },
  fieldSection: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  fieldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 9,
  },
  fieldTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fieldTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  leadTimePill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  leadTimePillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10.5,
    color: '#475569',
  },
  dateInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.2,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginBottom: 9,
  },
  dateInputTextCol: {
    flex: 1,
  },
  dateInputLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 10.5,
    color: '#64748B',
  },
  dateInputValue: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#0F172A',
    textTransform: 'capitalize',
    marginTop: 1,
  },
  dateInputIconBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  dateInputIconText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#047857',
  },
  dateChipsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  dateChip: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  dateChipActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
    borderWidth: 1.5,
  },
  dateChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#334155',
  },
  dateChipTextActive: {
    color: '#047857',
    fontFamily: FontFamily.bold,
  },
  dateChipSub: {
    fontFamily: FontFamily.medium,
    fontSize: 10.5,
    color: '#94A3B8',
    marginTop: 1,
  },
  dateChipSubActive: {
    color: '#059669',
    fontFamily: FontFamily.semiBold,
  },
  seatsInlineSection: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  seatsLeftCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  seatsIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seatsRowTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  seatsRowSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  stepperCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 4,
    gap: 12,
  },
  stepperCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  stepperCircleBtnDisabled: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
    shadowOpacity: 0,
    elevation: 0,
  },
  seatCount: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: '#0F172A',
    minWidth: 18,
    textAlign: 'center',
  },
  submitBtnContainer: {
    marginTop: 16,
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#009EFD',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 12,
    elevation: 4,
  },
  submitBtnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  submitBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  extraSection: {
    marginTop: 18,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 6,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  quickRoutesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  quickRouteCard: {
    width: '48.6%',
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 7,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  quickRouteTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quickRoutePricePill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  quickRoutePrice: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#059669',
  },
  quickRouteBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  quickRouteCity: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#0F172A',
    flexShrink: 1,
  },
  promoCardsRow: {
    gap: 10,
  },
  promoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  promoIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoContent: {
    flex: 1,
  },
  promoTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
  },
  promoSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  modalHeaderGradient: {
    paddingHorizontal: Spacing.base,
    paddingBottom: 14,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    shadowColor: '#005F73',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 5,
    zIndex: 10,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 6,
  },
  modalStepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  modalStepPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  modalStepPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#FFFFFF',
  },
  modalHeaderTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: '#FFFFFF',
  },
  modalHeaderSub: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 2,
  },
  modalMapBox: {
    flex: 1,
    position: 'relative',
  },
  cameraControlsRow: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 4,
    gap: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 5,
    zIndex: 10,
  },
  cameraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 16,
    gap: 5,
    backgroundColor: 'transparent',
  },
  cameraBtnActive: {
    backgroundColor: '#E6F9F2',
  },
  cameraBtnText: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[600],
  },
  cameraBtnTextActive: {
    color: '#008055',
    fontFamily: FontFamily.bold,
  },
  cameraDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  pinWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinCallout: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1.5,
    marginBottom: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  pinCalloutText: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: Colors.neutral[800],
  },
  pinBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  confirmBottomBar: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  confirmHintText: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: Colors.neutral[500],
    textAlign: 'center',
    marginBottom: 10,
  },
  confirmAddressCards: {
    gap: 8,
    marginBottom: 14,
  },
  confirmedPickupSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 4,
    gap: 8,
  },
  confirmedPickupSummaryText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: Colors.neutral[600],
  },
  confirmedPickupEditText: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#008055',
    textDecorationLine: 'underline',
  },
  confirmAddressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAF9',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E8F0EC',
  },
  confirmAddressCardActivePickup: {
    borderColor: '#00B37D',
    backgroundColor: '#F0FBF7',
  },
  confirmAddressCardActiveDropoff: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  confirmCardIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  confirmCardContent: {
    flex: 1,
  },
  confirmCardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  confirmCardLabel: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.6,
  },
  confirmCardBadge: {
    fontSize: 10,
    fontFamily: FontFamily.medium,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
  confirmCardAddress: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[900],
  },
  confirmSubmitBtn: {
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: BRAND_COLOR,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  confirmSubmitGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  confirmSubmitText: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
});
