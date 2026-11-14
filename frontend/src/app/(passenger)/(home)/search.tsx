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
  Sparkle,
  Compass,
  X,
  Check,
  NavigationArrow,
} from 'phosphor-react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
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
  to: string;
  fromCoord: { lat: number; lng: number };
  toCoord: { lat: number; lng: number };
  priceTag: string;
}

const QUICK_ROUTES: QuickRoute[] = [
  {
    id: '1',
    from: 'TP. Hồ Chí Minh',
    to: 'TP. Đà Lạt',
    fromCoord: { lat: 10.7769, lng: 106.7009 },
    toCoord: { lat: 11.9404, lng: 108.4583 },
    priceTag: 'từ 250k',
  },
  {
    id: '2',
    from: 'TP. Hồ Chí Minh',
    to: 'TP. Vũng Tàu',
    fromCoord: { lat: 10.7769, lng: 106.7009 },
    toCoord: { lat: 10.3460, lng: 107.0843 },
    priceTag: 'từ 120k',
  },
  {
    id: '3',
    from: 'TP. Hồ Chí Minh',
    to: 'TP. Cần Thơ',
    fromCoord: { lat: 10.7769, lng: 106.7009 },
    toCoord: { lat: 10.0452, lng: 105.7469 },
    priceTag: 'từ 160k',
  },
  {
    id: '4',
    from: 'TP. Hồ Chí Minh',
    to: 'TP. Phan Thiết',
    fromCoord: { lat: 10.7769, lng: 106.7009 },
    toCoord: { lat: 10.9804, lng: 108.2615 },
    priceTag: 'từ 180k',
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

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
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

  // Quick Date Chips + Calendar Modal state
  const [isCalendarModalVisible, setIsCalendarModalVisible] = useState(false);
  const dateOptions = useMemo(
    () => [
      { label: 'Hôm nay', date: new Date() },
      { label: 'Ngày mai', date: addDays(new Date(), 1) },
      { label: 'Ngày kia', date: addDays(new Date(), 2) },
    ],
    [],
  );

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
      <View style={[styles.modalContainer, { paddingTop: insets.top }]}>
        {/* Header */}
        <View style={styles.modalHeader}>
          <TouchableOpacity
            style={styles.modalBackBtn}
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
            <ArrowLeft size={22} color={Colors.neutral[800]} weight="bold" />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.modalHeaderTitle}>
              {isStepPickup
                ? 'Bước 1/2: Xác nhận Điểm đón'
                : 'Bước 2/2: Xác định Điểm đến'}
            </Text>
            <Text style={styles.modalHeaderSub}>
              {isStepPickup
                ? 'Kéo bản đồ để đặt thanh ghim màu xanh vào đúng nơi đón'
                : 'Kéo bản đồ để đặt thanh ghim màu đỏ vào đúng nơi đến'}
            </Text>
          </View>
        </View>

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
              colors={['#00C48C', '#009A6B']}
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
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* ─── Top Ambient Gradient ─── */}
      <LinearGradient colors={['#E6F9F2', '#F4FBF8', '#FFFFFF']} style={styles.ambientTop} />

      {/* ─── Header ─── */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <ArrowLeft size={22} color={Colors.neutral[800]} weight="bold" />
        </TouchableOpacity>
        <View style={styles.headerTitles}>
          <Text style={styles.headerTitle}>Tìm chuyến đi</Text>
          <Text style={styles.headerSubtitle}>Ghép chuyến liên tỉnh SmartRide</Text>
        </View>
        <TouchableOpacity style={styles.gpsBtn} onPress={handleGetCurrentLocation} disabled={isLocating}>
          {isLocating ? (
            <ActivityIndicator size="small" color={BRAND_COLOR} />
          ) : (
            <Crosshair size={20} color={BRAND_COLOR} weight="bold" />
          )}
        </TouchableOpacity>
      </View>

      {/* ─── Book For Other Banner ─── */}
      {bookForOther && (
        <View style={styles.bookForOtherBanner}>
          <Users size={16} color={BRAND_COLOR} weight="fill" />
          <Text style={styles.bookForOtherText}>Bạn đang tìm chuyến đặt hộ người thân</Text>
          <TouchableOpacity onPress={() => setBookForOther(false)} hitSlop={8}>
            <X size={16} color={Colors.neutral[500]} />
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ─── Search Form Card ─── */}
        <View style={styles.formCard}>
          {/* Pickup & Dropoff Inputs Container */}
          <View style={styles.locationsContainer}>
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
                    placeholder="Nhập điểm đón..."
                    placeholderTextColor={Colors.neutral[400]}
                    value={pickupQuery}
                    onChangeText={handlePickupChange}
                    onFocus={() => {
                      setActiveField('pickup');
                      if (pickupQuery.length >= 2) fetchAutocomplete(pickupQuery, pickup.lat, pickup.lng);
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
                      <X size={16} color={Colors.neutral[400]} />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    onPress={handleGetCurrentLocation}
                    style={styles.inlineGpsBtn}
                    hitSlop={8}
                  >
                    <NavigationArrow size={16} color={BRAND_COLOR} weight="fill" />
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
                    placeholderTextColor={Colors.neutral[400]}
                    value={dropoffQuery}
                    onChangeText={handleDropoffChange}
                    onFocus={() => {
                      setActiveField('dropoff');
                      if (dropoffQuery.length >= 2) fetchAutocomplete(dropoffQuery, pickup.lat, pickup.lng);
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
                      <X size={16} color={Colors.neutral[400]} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </View>

            {/* Swap Button (Cleanly positioned on the right) */}
            <TouchableOpacity style={styles.swapButton} onPress={handleSwap} activeOpacity={0.8}>
              <ArrowsDownUp size={18} color={BRAND_COLOR} weight="bold" />
            </TouchableOpacity>
          </View>

          {/* ─── Autocomplete Suggestions List (Floating dropdown) ─── */}
          {activeField && (
            <View style={styles.suggestionsContainer}>
              {/* Shortcut buttons */}
              {activeField === 'pickup' && (
                <View style={styles.shortcutRow}>
                  <TouchableOpacity
                    style={styles.shortcutBtn}
                    onPress={handleGetCurrentLocation}
                  >
                    <Ionicons name="navigate" size={16} color={BRAND_COLOR} />
                    <Text style={styles.shortcutBtnText}>Vị trí hiện tại của bạn</Text>
                  </TouchableOpacity>
                </View>
              )}

              {isSearching ? (
                <View style={styles.searchingRow}>
                  <ActivityIndicator size="small" color={BRAND_COLOR} />
                  <Text style={styles.searchingText}>Đang tìm địa điểm từ VietMap v4...</Text>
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
                        <Ionicons name="location-outline" size={18} color={Colors.neutral[600]} />
                      </View>
                      <View style={styles.suggestionInfo}>
                        <View style={styles.suggestionTitleRow}>
                          <Text style={styles.suggestionName} numberOfLines={1}>
                            {item.name || item.display}
                          </Text>
                          {typeof item.distance === 'number' && (
                            <Text style={styles.suggestionDistance}>{item.distance} km</Text>
                          )}
                        </View>
                        <Text style={styles.suggestionAddress} numberOfLines={1}>
                          {item.address}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (activeField === 'pickup' ? pickupQuery : dropoffQuery).trim().length >= 2 ? (
                <View style={styles.emptySuggestions}>
                  <Text style={styles.emptySuggestionsText}>Không tìm thấy địa điểm phù hợp</Text>
                </View>
              ) : null}
            </View>
          )}

          {/* ─── Date Selector (Calendar Input Box + Quick Chips) ─── */}
          <View style={styles.fieldSection}>
            <View style={styles.fieldHeader}>
              <CalendarBlank size={18} color={Colors.neutral[700]} weight="bold" />
              <Text style={styles.fieldTitle}>Ngày khởi hành</Text>
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  setIsCalendarModalVisible(true);
                }}
                style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4 }}
              >
                <Text style={styles.fieldValueText}>
                  {format(selectedDate, "EEEE, dd 'thg' MM", { locale: vi })}
                </Text>
                <CalendarBlank size={14} color={BRAND_COLOR} weight="bold" />
              </TouchableOpacity>
            </View>

            {/* Ô Text chọn ngày kèm biểu tượng Calendar */}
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
                  {format(selectedDate, "EEEE, dd/MM/yyyy", { locale: vi })}
                </Text>
              </View>
              <View style={styles.dateInputIconBox}>
                <CalendarBlank size={20} color={BRAND_COLOR} weight="bold" />
                <Text style={styles.dateInputIconText}>Chọn lịch</Text>
              </View>
            </TouchableOpacity>

            <View style={styles.dateChipsRow}>
              {dateOptions.map((opt, idx) => {
                const isSelected =
                  format(selectedDate, 'yyyy-MM-dd') === format(opt.date, 'yyyy-MM-dd');
                return (
                  <TouchableOpacity
                    key={idx}
                    style={[styles.dateChip, isSelected && styles.dateChipActive]}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setSelectedDate(opt.date);
                    }}
                  >
                    <Text style={[styles.dateChipText, isSelected && styles.dateChipTextActive]}>
                      {opt.label}
                    </Text>
                    <Text style={[styles.dateChipSub, isSelected && styles.dateChipSubActive]}>
                      {format(opt.date, 'dd/MM')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* ─── Seats Stepper ─── */}
          <View style={styles.fieldSection}>
            <View style={styles.fieldHeader}>
              <Users size={18} color={Colors.neutral[700]} weight="bold" />
              <Text style={styles.fieldTitle}>Số người đi</Text>
              <Text style={styles.seatsSubtitle}>(Tối đa 6 ghế)</Text>
            </View>

            <View style={styles.stepperRow}>
              <TouchableOpacity
                style={[styles.stepperBtn, seats <= 1 && styles.stepperBtnDisabled]}
                onPress={() => handleSeatChange(-1)}
                disabled={seats <= 1}
              >
                <Text style={styles.stepperBtnText}>−</Text>
              </TouchableOpacity>

              <View style={styles.seatBadge}>
                <Text style={styles.seatCount}>{seats}</Text>
                <Text style={styles.seatUnit}>người</Text>
              </View>

              <TouchableOpacity
                style={[styles.stepperBtn, seats >= 6 && styles.stepperBtnDisabled]}
                onPress={() => handleSeatChange(1)}
                disabled={seats >= 6}
              >
                <Text style={styles.stepperBtnText}>+</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ─── Submit Search Button ─── */}
          <TouchableOpacity
            style={styles.submitBtnContainer}
            onPress={handleSubmit}
            activeOpacity={0.88}
          >
            <LinearGradient
              colors={['#00C48C', '#009A6B']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.submitBtnGradient}
            >
              <MagnifyingGlass size={20} color="#FFFFFF" weight="bold" />
              <Text style={styles.submitBtnText}>Tìm Chuyến Đi</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>

        {/* ─── Section: Tuyến đường phổ biến & gần đây ─── */}
        <View style={styles.extraSection}>
          <View style={styles.sectionHeaderRow}>
            <Clock size={18} color={Colors.neutral[700]} weight="bold" />
            <Text style={styles.sectionTitle}>Tuyến đường phổ biến & gần đây</Text>
          </View>

          <View style={styles.quickRoutesGrid}>
            {QUICK_ROUTES.map((route) => (
              <TouchableOpacity
                key={route.id}
                style={styles.quickRouteCard}
                onPress={() => handleSelectQuickRoute(route)}
                activeOpacity={0.8}
              >
                <View style={styles.quickRouteHeader}>
                  <Text style={styles.quickRoutePrice}>{route.priceTag}</Text>
                </View>
                <View style={styles.quickRouteBody}>
                  <Text style={styles.quickRouteFrom}>{route.from}</Text>
                  <Ionicons name="arrow-forward" size={14} color={BRAND_COLOR} style={{ marginHorizontal: 4 }} />
                  <Text style={styles.quickRouteTo}>{route.to}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* ─── Section: Ưu đãi & cam kết ─── */}
        <View style={styles.extraSection}>
          <View style={styles.sectionHeaderRow}>
            <Sparkle size={18} color={BRAND_COLOR} weight="fill" />
            <Text style={styles.sectionTitle}>Cam kết dịch vụ SmartRide</Text>
          </View>

          <View style={styles.promoCardsRow}>
            <View style={styles.promoCard}>
              <View style={styles.promoIconBox}>
                <Tag size={20} color="#008055" weight="fill" />
              </View>
              <View style={styles.promoContent}>
                <Text style={styles.promoTitle}>Giảm 30% chuyến đầu</Text>
                <Text style={styles.promoSub}>Áp dụng tự động khi đặt chỗ thành công</Text>
              </View>
            </View>

            <View style={styles.promoCard}>
              <View style={[styles.promoIconBox, { backgroundColor: '#E8F2FF' }]}>
                <Compass size={20} color="#0066FF" weight="fill" />
              </View>
              <View style={styles.promoContent}>
                <Text style={styles.promoTitle}>Cam kết đón tận nơi</Text>
                <Text style={styles.promoSub}>Chốt giờ đón chính xác trước 24 tiếng</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Modal chọn ngày trên Lịch (Calendar) */}
      <CalendarDatePickerModal
        visible={isCalendarModalVisible}
        selectedDate={selectedDate}
        onSelectDate={(newDate) => setSelectedDate(newDate)}
        onClose={() => setIsCalendarModalVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAF9',
  },
  ambientTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 220,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  headerTitles: {
    flex: 1,
    marginLeft: Spacing.sm,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.neutral[900],
  },
  headerSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
    marginTop: 1,
  },
  gpsBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  bookForOtherBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E6F9F2',
    marginHorizontal: Spacing.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    gap: 8,
    marginBottom: 6,
  },
  bookForOtherText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#008055',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.xl,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: Spacing.md,
    shadowColor: '#004D33',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.07,
    shadowRadius: 16,
    elevation: 4,
    borderWidth: 1,
    borderColor: 'rgba(0, 179, 125, 0.1)',
  },
  locationsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAF9',
    borderRadius: 16,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: '#E8F0EC',
  },
  routeIndicator: {
    width: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  dotOrigin: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: BRAND_COLOR,
  },
  dashedLine: {
    width: 2,
    height: 40,
    backgroundColor: '#C8E6D9',
    marginVertical: 4,
  },
  dotDestination: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FF5252',
  },
  inputsColumn: {
    flex: 1,
    paddingHorizontal: Spacing.xs,
  },
  inputWrapper: {
    minHeight: 46,
    justifyContent: 'center',
  },
  inputLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    color: Colors.neutral[400],
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: FontFamily.medium,
    color: Colors.neutral[900],
    paddingVertical: 2,
  },
  clearBtn: {
    padding: 4,
    marginRight: 4,
  },
  inlineGpsBtn: {
    padding: 4,
  },
  inputDivider: {
    height: 1,
    backgroundColor: '#EBEBEB',
    marginVertical: 4,
  },
  swapButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#D4EBE2',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
    marginLeft: 6,
  },
  suggestionsContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  shortcutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    backgroundColor: '#F8FAF9',
    borderBottomWidth: 1,
    borderBottomColor: '#EEF2F6',
    gap: 8,
  },
  shortcutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  shortcutBtnText: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[700],
  },
  searchingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 8,
  },
  searchingText: {
    fontSize: 13,
    color: Colors.neutral[500],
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
    borderBottomColor: '#F0F0F0',
  },
  suggestionIconBox: {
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
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[900],
    flex: 1,
  },
  suggestionDistance: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#008055',
    marginLeft: 6,
  },
  suggestionAddress: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: Colors.neutral[500],
  },
  emptySuggestions: {
    padding: 14,
    alignItems: 'center',
  },
  emptySuggestionsText: {
    fontSize: 13,
    color: Colors.neutral[400],
  },
  fieldSection: {
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: '#F0F2F1',
  },
  fieldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  fieldTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
    marginLeft: 6,
  },
  fieldValueText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: BRAND_COLOR,
    marginLeft: 'auto',
  },
  dateInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAF9',
    borderWidth: 1.5,
    borderColor: '#D1FAE5',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
  },
  dateInputTextCol: {
    flex: 1,
  },
  dateInputLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  dateInputValue: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: Colors.neutral[900],
    textTransform: 'capitalize',
    marginTop: 2,
  },
  dateInputIconBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  dateInputIconText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#008055',
  },
  seatsSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[400],
    marginLeft: 6,
  },
  dateChipsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  dateChip: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#F5F7F6',
    borderWidth: 1,
    borderColor: '#E8EBEA',
    alignItems: 'center',
  },
  dateChipActive: {
    backgroundColor: '#E6F9F2',
    borderColor: BRAND_COLOR,
  },
  dateChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Colors.neutral[700],
  },
  dateChipTextActive: {
    color: '#008055',
    fontFamily: FontFamily.bold,
  },
  dateChipSub: {
    fontFamily: FontFamily.regular,
    fontSize: 10,
    color: Colors.neutral[400],
    marginTop: 2,
  },
  dateChipSubActive: {
    color: '#008055',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    gap: 16,
  },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D4EBE2',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
  },
  stepperBtnDisabled: {
    opacity: 0.4,
    backgroundColor: '#F5F5F5',
    borderColor: '#E0E0E0',
  },
  stepperBtnText: {
    fontSize: 22,
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
  },
  seatBadge: {
    alignItems: 'center',
    minWidth: 80,
  },
  seatCount: {
    fontFamily: FontFamily.bold,
    fontSize: 24,
    color: Colors.neutral[900],
  },
  seatUnit: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: -2,
  },
  submitBtnContainer: {
    marginTop: Spacing.lg,
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: BRAND_COLOR,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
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
    fontSize: FontSize.bodyMd,
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  extraSection: {
    marginTop: Spacing.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.sm,
    gap: 6,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[800],
  },
  quickRoutesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickRouteCard: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E8F0EC',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  quickRouteHeader: {
    marginBottom: 4,
  },
  quickRoutePrice: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#008055',
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: 'flex-start',
  },
  quickRouteBody: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  quickRouteFrom: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Colors.neutral[800],
    flex: 1,
  },
  quickRouteTo: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Colors.neutral[800],
    flex: 1,
  },
  promoCardsRow: {
    gap: 8,
  },
  promoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E8F0EC',
    gap: 12,
  },
  promoIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E6F9F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoContent: {
    flex: 1,
  },
  promoTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: Colors.neutral[900],
  },
  promoSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 1,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  modalBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeaderTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: Colors.neutral[900],
  },
  modalHeaderSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Colors.neutral[500],
    marginTop: 1,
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
