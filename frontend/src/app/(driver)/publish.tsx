/**
 * SmartRide — CreateTripScreen (Đăng chuyến xe — Tài xế)
 *
 * Stepper 5 bước theo Sprint 2:
 *   Step 1: Chọn điểm đi / đến (LocationInput)
 *   Step 2: Chọn tuyến đường (Route Options → SmartMapView polyline)
 *   Step 3: Phạm vi đón / trả (Slider T_A, T_B → isochrone preview)
 *   Step 4: Cấu hình chuyến (ngày giờ, xe, ghế, giá, mode, hành lý, ghi chú)
 *   Step 5: Xem lại + Đăng chuyến
 *
 * Tech: react-hook-form + zod v4, Phosphor Icons, TanStack Query
 */

import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  TextInput,
  Dimensions,
  Platform,
  KeyboardAvoidingView,
  Image,
  Alert,
  Modal,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInUp,
  FadeOut,
  SlideInRight,
  SlideOutLeft,
  Layout,
} from 'react-native-reanimated';
import {
  MapPin,
  NavigationArrow,
  Clock,
  Calendar,
  CurrencyCircleDollar,
  Users,
  Lightning,
  Scales,
  UserFocus,
  Check,
  Plus,
  Minus,
  CaretLeft,
  CaretRight,
  SuitcaseSimple,
  Package,
  Prohibit,
  Sparkle,
  FlowArrow,
  CirclesThreePlus,
  PaperPlaneTilt,
  ShieldCheck,
  ArrowLeft,
  Warning,
  Timer,
  Car,
  MapTrifold,
  CheckCircle,
  Info,
  ArrowsCounterClockwise,
  CalendarBlank,
  Camera,
  Images,
  X,
  Suitcase,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import Toast from 'react-native-toast-message';
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';

import { Colors, BRAND_COLOR, BACKGROUND, TEXT_PRIMARY, TEXT_SECONDARY, BORDER_COLOR, BORDER_LIGHT } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { LocationInput, SelectedLocation } from '@/components/input/LocationInput';
import { CalendarDatePickerModal } from '@/components/common/CalendarDatePickerModal';
import { useRouteOptions, useZonePreview, useCreateTrip, useMyVehicles } from '@/hooks/useTrip';
import { useAuthStore } from '@/stores/useAuthStore';
import { tripService } from '@/services/tripService';
import { LUGGAGE_POLICY_LIST, getLuggagePolicyMeta, type LuggagePolicyType } from '@/utils/luggagePolicy';
import polyline from '@mapbox/polyline';
import { SmartMapView, MarkerPoint, MapPolygon, SmartMapViewRefHandle } from '@/components/map/SmartMapView';
import { Step1LocationGrab } from '@/components/trip/Step1LocationGrab';
import { Step2RouteGrab } from '@/components/trip/Step2RouteGrab';
import { Step3ZoneGrab } from '@/components/trip/Step3ZoneGrab';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// ──────────────────────────────────────────────────────────────
// Zod Schema
// ──────────────────────────────────────────────────────────────

const createTripSchema = z.object({
  // Step 1
  originAddress: z.string().min(1, 'Vui lòng chọn điểm đi'),
  originLat: z.number(),
  originLng: z.number(),
  destinationAddress: z.string().min(1, 'Vui lòng chọn điểm đến'),
  destinationLat: z.number(),
  destinationLng: z.number(),
  // Step 2
  selectedRouteIndex: z.number().min(0),
  encodedPolyline: z.string().min(1),
  routeDistanceM: z.number().min(0),
  routeDurationSec: z.number().min(0),
  // Step 3
  pickupTimeLimitMin: z.number().min(5).max(60),
  dropoffTimeLimitMin: z.number().min(5).max(60),
  // Step 4 - R1: Target Arrival Time (Giờ đến mong muốn)
  targetArrivalTime: z.string().min(1, 'Vui lòng chọn thời gian đến đích mong muốn'),
  departureTime: z.string().optional(),
  vehicleId: z.number().min(1),
  seatsOffered: z.number().min(1).max(8),
  pricePerSeat: z.number().min(10000, 'Giá tối thiểu 10,000đ'),
  optimizationMode: z.enum(['FAST', 'BALANCED', 'PASSENGER_FIRST']),
  acceptanceStrategy: z.literal('AUTO_ACCEPT'),
  bookingCutoffMin: z.number().optional(),
  freezeBeforeMin: z.number().optional(),
  luggagePolicy: z.enum(['NONE', 'SMALL_ONLY', 'MEDIUM_SUITCASE', 'LARGE_LUGGAGE', 'ANY']),
  driverNote: z.string().max(500).optional(),
  images: z.array(z.string()).max(6).optional(),
});

type CreateTripFormData = z.infer<typeof createTripSchema>;

// ──────────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────────

const STEPS = [
  { label: 'Lộ trình', icon: MapPin },
  { label: 'Tuyến đường', icon: FlowArrow },
  { label: 'Phạm vi', icon: MapTrifold },
  { label: 'Cấu hình', icon: CirclesThreePlus },
  { label: 'Xác nhận', icon: CheckCircle },
];

const PICKUP_OPTIONS = [10, 15, 20, 30] as const;
const DROPOFF_OPTIONS = [10, 15, 20, 30] as const;

const OPTIMIZATION_MODES = [
  {
    value: 'FAST' as const,
    label: 'Nhanh nhất',
    desc: 'Ưu tiên thời gian tài xế, ít vòng đón',
    icon: Lightning,
    color: Colors.warning.main,
  },
  {
    value: 'BALANCED' as const,
    label: 'Cân bằng',
    desc: 'Cân bằng giữa tài xế và hành khách',
    icon: Scales,
    color: BRAND_COLOR,
  },
  {
    value: 'PASSENGER_FIRST' as const,
    label: 'Ưu tiên khách',
    desc: 'Tối ưu trải nghiệm hành khách',
    icon: UserFocus,
    color: Colors.info.main,
  },
];

const LUGGAGE_ICON_MAP: Record<LuggagePolicyType, any> = {
  NONE: Prohibit,
  SMALL_ONLY: Package,
  MEDIUM_SUITCASE: SuitcaseSimple,
  LARGE_LUGGAGE: Suitcase,
  ANY: Sparkle,
};

const QUICK_NOTE_TAGS = [
  'Xe đời mới, máy lạnh mát',
  'Nước suối & khăn lạnh miễn phí',
  'Chạy thẳng cao tốc',
  'Đón trả linh hoạt tận nơi',
  'Không hút thuốc trên xe',
];

const MAX_TRIP_IMAGES = 6;

// ──────────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────────

export default function CreateTripScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState(0);
  const user = useAuthStore((s) => s.user);
  const myVehiclesQuery = useMyVehicles();
  const driverVehicles = useMemo(() => {
    if (myVehiclesQuery.data && myVehiclesQuery.data.length > 0) {
      return myVehiclesQuery.data;
    }
    return user?.driver?.vehicles ?? [];
  }, [myVehiclesQuery.data, user?.driver?.vehicles]);
  const defaultVehicleId = driverVehicles[0]?.id ?? 1;

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    getValues,
    formState: { errors },
    trigger,
  } = useForm<CreateTripFormData>({
    resolver: zodResolver(createTripSchema),
    defaultValues: {
      originAddress: '',
      originLat: 0,
      originLng: 0,
      destinationAddress: '',
      destinationLat: 0,
      destinationLng: 0,
      selectedRouteIndex: 0,
      encodedPolyline: '',
      routeDistanceM: 0,
      routeDurationSec: 0,
      pickupTimeLimitMin: 15,
      dropoffTimeLimitMin: 15,
      targetArrivalTime: '',
      departureTime: '',
      vehicleId: defaultVehicleId,
      seatsOffered: 4,
      pricePerSeat: 200000,
      optimizationMode: 'BALANCED',
      acceptanceStrategy: 'AUTO_ACCEPT',
      bookingCutoffMin: 1440,
      freezeBeforeMin: 1440,
      luggagePolicy: 'MEDIUM_SUITCASE',
      driverNote: '',
      images: [],
    },
  });

  // Đồng bộ vehicleId thực tế của tài xế từ DB khi danh sách xe tải xong
  useEffect(() => {
    if (driverVehicles.length > 0) {
      const currentVehId = getValues('vehicleId');
      const exists = driverVehicles.some((v) => v.id === currentVehId);
      if (!exists) {
        setValue('vehicleId', driverVehicles[0].id);
      }
    }
  }, [driverVehicles, getValues, setValue]);

  // Watched values
  const originLat = watch('originLat');
  const originLng = watch('originLng');
  const destLat = watch('destinationLat');
  const destLng = watch('destinationLng');
  const originAddr = watch('originAddress');
  const destAddr = watch('destinationAddress');
  const pickupMin = watch('pickupTimeLimitMin');
  const dropoffMin = watch('dropoffTimeLimitMin');
  const seatsOffered = watch('seatsOffered');
  const pricePerSeat = watch('pricePerSeat');
  const optimizationMode = watch('optimizationMode');
  const luggagePolicy = watch('luggagePolicy');
  const bookingCutoffMin = watch('bookingCutoffMin');
  const selectedRouteIdx = watch('selectedRouteIndex');

  // Route options query
  const isSameCoords =
    Math.abs(originLat - destLat) < 0.0001 && Math.abs(originLng - destLng) < 0.0001;
  const hasOriginDest = originLat !== 0 && destLat !== 0 && !isSameCoords;
  const routeOptionsQuery = useRouteOptions(
    hasOriginDest
      ? { originLat, originLng, destinationLat: destLat, destinationLng: destLng }
      : null,
    { enabled: currentStep >= 1 && hasOriginDest },
  );

  // Zone preview queries - kích hoạt pre-fetch ngay từ Step 2 (currentStep >= 1) khi đã có toạ độ
  const pickupZoneQuery = useZonePreview(
    originLat !== 0 ? originLat : null,
    originLng !== 0 ? originLng : null,
    pickupMin,
    { enabled: currentStep >= 1 && originLat !== 0 },
  );
  const dropoffZoneQuery = useZonePreview(
    destLat !== 0 ? destLat : null,
    destLng !== 0 ? destLng : null,
    dropoffMin,
    { enabled: currentStep >= 1 && destLat !== 0 },
  );

  // Create trip mutation
  const createTripMutation = useCreateTrip();

  // Select route when options load
  useEffect(() => {
    const raw = routeOptionsQuery.data;
    const routes = Array.isArray(raw) ? raw : (raw as any)?.routes;
    if (routes && routes.length > 0 && !getValues('encodedPolyline')) {
      const route = routes[0];
      setValue('selectedRouteIndex', 0);
      setValue('encodedPolyline', route.polyline);
      setValue('routeDistanceM', route.distanceM);
      setValue('routeDurationSec', route.durationSec);
      // Gợi ý giá theo km
      const km = route.distanceM / 1000;
      const suggestedPrice = Math.round((km * 800) / 10000) * 10000; // ~800đ/km rounded
      if (suggestedPrice > 10000) {
        setValue('pricePerSeat', suggestedPrice);
      }
    }
  }, [routeOptionsQuery.data]);

  // Quy tắc chốt lịch (R2/R3): Chuyến đi cần có giờ đến đích cách hiện tại tối thiểu 24 giờ
  // để hệ thống mở bán và hành khách có thể tìm thấy & đặt chỗ trước mốc tự động chốt lịch.
  const MIN_BOOKABLE_LEAD_MS = 24 * 60 * 60 * 1000;
  const MIN_SLOT_BUFFER_MS = MIN_BOOKABLE_LEAD_MS + 10 * 60 * 1000;

  // Generate quick-pick date options (chỉ hiển thị các ngày có mốc giờ > hiện tại + 24h)
  const departureDateOptions = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowLatest = new Date(tomorrow);
    tomorrowLatest.setHours(22, 0, 0, 0);

    const canUseTomorrow = tomorrowLatest.getTime() > now.getTime() + MIN_SLOT_BUFFER_MS;
    const startOffset = canUseTomorrow ? 1 : 2;

    const makeDate = (offsetDays: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() + offsetDays);
      return d;
    };

    const d0 = makeDate(startOffset);
    const d1 = makeDate(startOffset + 1);
    const d2 = makeDate(startOffset + 2);

    return [
      { label: startOffset === 1 ? 'Ngày mai' : formatDate(d0), date: d0 },
      { label: formatDate(d1), date: d1 },
      { label: formatDate(d2), date: d2 },
    ];
  }, []);

  // Mặc định chọn ngày gần nhất mà mốc 10:00 vẫn cách hiện tại > 24 giờ (tránh tạo chuyến đã quá hạn chốt)
  const [selectedArrivalDate, setSelectedArrivalDate] = useState<Date>(() => {
    const first = departureDateOptions[0].date;
    const firstAt10 = new Date(first);
    firstAt10.setHours(10, 0, 0, 0);
    if (firstAt10.getTime() > Date.now() + MIN_SLOT_BUFFER_MS) {
      return first;
    }
    return departureDateOptions[1].date;
  });
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [selectedTimeSlot, setSelectedTimeSlot] = useState('10:00');
  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const [pendingUploadUris, setPendingUploadUris] = useState<string[]>([]);
  const tripImages = watch('images') || [];

  const TIME_SLOTS = [
    '05:00', '06:00', '07:00', '08:00',
    '09:00', '10:00', '11:00', '12:00',
    '13:00', '14:00', '15:00', '16:00',
    '17:00', '18:00', '20:00', '22:00',
  ];

  const isSameDayLocal = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  const selectedDateIdx = useMemo(
    () => departureDateOptions.findIndex((opt) => isSameDayLocal(opt.date, selectedArrivalDate)),
    [departureDateOptions, selectedArrivalDate],
  );

  const selectedDateDisplayLabel = useMemo(() => {
    if (selectedDateIdx >= 0) {
      return departureDateOptions[selectedDateIdx].label;
    }
    return selectedArrivalDate.toLocaleDateString('vi-VN', {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }, [selectedDateIdx, departureDateOptions, selectedArrivalDate]);

  const routeDurationSec = watch('routeDurationSec') || 0;

  // Auto-update targetArrivalTime and calculated departureTime (R1)
  useEffect(() => {
    if (!/^\d{2}:\d{2}$/.test(selectedTimeSlot)) return;
    const [hours, minutes] = selectedTimeSlot.split(':').map(Number);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return;

    const targetArrival = new Date(selectedArrivalDate);
    targetArrival.setHours(hours, minutes, 0, 0);
    setValue('targetArrivalTime', targetArrival.toISOString());

    // Initial calculated departure: T_dep = T_0 - routeDurationSec * 1000
    const initialDep = new Date(targetArrival.getTime() - routeDurationSec * 1000);
    setValue('departureTime', initialDep.toISOString());
  }, [selectedArrivalDate, selectedTimeSlot, routeDurationSec]);

  // Tự động đẩy giờ đến đích hợp lệ nếu ngày đang chọn khiến giờ đến nằm trong ngưỡng chốt 24 giờ
  useEffect(() => {
    if (!/^\d{2}:\d{2}$/.test(selectedTimeSlot)) return;
    const [h, m] = selectedTimeSlot.split(':').map(Number);
    const currentSlotDate = new Date(selectedArrivalDate);
    currentSlotDate.setHours(h, m, 0, 0);
    const minValidTargetMs = Date.now() + MIN_SLOT_BUFFER_MS;
    const currentDepMs = currentSlotDate.getTime() - routeDurationSec * 1000;

    if (currentSlotDate.getTime() <= minValidTargetMs || currentDepMs <= Date.now()) {
      const firstValidSlot = TIME_SLOTS.find((slot) => {
        const [sh, sm] = slot.split(':').map(Number);
        const sd = new Date(selectedArrivalDate);
        sd.setHours(sh, sm, 0, 0);
        return (
          sd.getTime() > minValidTargetMs &&
          sd.getTime() - routeDurationSec * 1000 > Date.now()
        );
      });

      if (firstValidSlot) {
        setSelectedTimeSlot(firstValidSlot);
      } else {
        const nextDay = new Date(selectedArrivalDate);
        nextDay.setDate(nextDay.getDate() + 1);
        setSelectedArrivalDate(nextDay);
        setSelectedTimeSlot('10:00');
        Toast.show({
          type: 'info',
          text1: 'Đã chuyển sang ngày kế tiếp',
          text2: 'Giờ đến đích cần cách hiện tại ít nhất 24 giờ để mở đặt chỗ.',
        });
      }
    }
  }, [selectedArrivalDate, routeDurationSec]);

  // ──── Upload ảnh chuyến xe lên Cloudinary (Song song + Optimistic Preview tức thì) ────
  const uploadSelectedUris = useCallback(
    async (uris: string[]) => {
      if (uris.length === 0) return;
      const current = getValues('images') || [];
      const remaining = Math.max(0, MAX_TRIP_IMAGES - current.length);
      const toUpload = uris.slice(0, remaining);
      if (toUpload.length === 0) {
        Toast.show({
          type: 'info',
          text1: `Tối đa ${MAX_TRIP_IMAGES} ảnh`,
          text2: 'Vui lòng xóa bớt ảnh cũ nếu muốn thêm ảnh mới.',
        });
        return;
      }

      // Hiển thị preview cục bộ ngay lập tức (0ms) trong lúc tải song song lên Cloudinary
      setPendingUploadUris((prev) => [...prev, ...toUpload]);
      setIsUploadingImages(true);
      try {
        const results = await Promise.allSettled(
          toUpload.map((uri) => tripService.uploadTripImage(uri)),
        );
        const uploadedUrls = results
          .filter(
            (r): r is PromiseFulfilledResult<{ url: string; publicId?: string }> =>
              r.status === 'fulfilled' && Boolean(r.value?.url),
          )
          .map((r) => r.value.url);

        if (uploadedUrls.length > 0) {
          const next = [...(getValues('images') || []), ...uploadedUrls].slice(0, MAX_TRIP_IMAGES);
          setValue('images', next);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }

        const failedCount = toUpload.length - uploadedUrls.length;
        if (failedCount > 0) {
          Toast.show({
            type: 'error',
            text1: `Có ${failedCount} ảnh tải lên thất bại`,
            text2: 'Vui lòng kiểm tra kết nối mạng và thử lại.',
          });
        }
      } catch (err: any) {
        Toast.show({
          type: 'error',
          text1: 'Tải ảnh thất bại',
          text2: err?.response?.data?.message || err?.message || 'Không thể tải ảnh lên máy chủ.',
        });
      } finally {
        setPendingUploadUris((prev) => prev.filter((u) => !toUpload.includes(u)));
        setIsUploadingImages(false);
      }
    },
    [getValues, setValue],
  );

  const handlePickFromLibrary = useCallback(async () => {
    const current = getValues('images') || [];
    const remaining = Math.max(0, MAX_TRIP_IMAGES - current.length);
    if (remaining === 0) return;

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Toast.show({
        type: 'error',
        text1: 'Chưa cấp quyền thư viện ảnh',
        text2: 'Vui lòng cấp quyền truy cập ảnh trong Cài đặt.',
      });
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.45,
    });

    if (!result.canceled && result.assets?.length) {
      await uploadSelectedUris(result.assets.map((a) => a.uri));
    }
  }, [getValues, uploadSelectedUris]);

  const handleTakePhoto = useCallback(async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Toast.show({
        type: 'error',
        text1: 'Chưa cấp quyền máy ảnh',
        text2: 'Vui lòng cấp quyền sử dụng Camera trong Cài đặt.',
      });
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.45,
    });

    if (!result.canceled && result.assets?.[0]?.uri) {
      await uploadSelectedUris([result.assets[0].uri]);
    }
  }, [uploadSelectedUris]);

  const handleAddTripImages = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert(
      'Thêm ảnh giới thiệu xe',
      'Chọn nguồn ảnh để tải lên (nội thất, ngoại thất, khoang hành lý...)',
      [
        { text: 'Chọn từ thư viện ảnh', onPress: () => void handlePickFromLibrary() },
        { text: 'Chụp ảnh mới', onPress: () => void handleTakePhoto() },
        { text: 'Huỷ', style: 'cancel' },
      ],
    );
  }, [handlePickFromLibrary, handleTakePhoto]);

  const handleRemoveTripImage = useCallback(
    (idx: number) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const current = getValues('images') || [];
      setValue(
        'images',
        current.filter((_, i) => i !== idx),
      );
    },
    [getValues, setValue],
  );

  // ──── Navigation ────
  const canGoNext = useCallback(() => {
    switch (currentStep) {
      case 0: return originLat !== 0 && destLat !== 0 && !isSameCoords;
      case 1: return !!getValues('encodedPolyline');
      case 2: return true;
      case 3: return !!getValues('targetArrivalTime');
      case 4: return true;
      default: return false;
    }
  }, [currentStep, originLat, destLat, isSameCoords]);

  const handleNext = useCallback(async () => {
    if (currentStep === 0) {
      if (originLat === 0 || destLat === 0) {
        Toast.show({ type: 'error', text1: 'Thiếu thông tin', text2: 'Vui lòng chọn điểm đi và điểm đến' });
        return;
      }
      if (Math.abs(originLat - destLat) < 0.0001 && Math.abs(originLng - destLng) < 0.0001) {
        Toast.show({
          type: 'error',
          text1: 'Điểm không hợp lệ',
          text2: 'Điểm xuất phát và điểm đến không được trùng nhau',
        });
        return;
      }
    }
    if (currentStep === 3) {
      const targetArrival = getValues('targetArrivalTime');
      if (!targetArrival) {
        Toast.show({ type: 'error', text1: 'Chưa chọn giờ đến', text2: 'Vui lòng chọn thời gian đến đích mong muốn' });
        return;
      }
      const targetDate = new Date(targetArrival);
      if (targetDate.getTime() <= Date.now() + MIN_BOOKABLE_LEAD_MS) {
        Toast.show({
          type: 'error',
          text1: 'Giờ đến phải cách hiện tại trên 24 giờ',
          text2: 'Hệ thống chốt chuyến trước 24h nên cần chọn giờ đến muộn hơn để hành khách đặt chỗ.',
        });
        return;
      }
      const routeDurSec = getValues('routeDurationSec') || 0;
      const initialDepMs = targetDate.getTime() - routeDurSec * 1000;
      if (initialDepMs <= Date.now()) {
        Toast.show({
          type: 'error',
          text1: 'Giờ đến quá sớm',
          text2: 'Thời gian di chuyển vượt quá thời gian hiện tại đến giờ đến. Vui lòng chọn giờ đến muộn hơn.',
        });
        return;
      }
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCurrentStep((prev) => Math.min(prev + 1, 4));
  }, [currentStep, originLat, destLat, originLng, destLng]);

  const handleBack = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (currentStep === 0) {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(driver)/trips' as any);
      }
    } else {
      setCurrentStep((prev) => prev - 1);
    }
  }, [currentStep]);

  const handleSelectRoute = useCallback((index: number) => {
    const raw = routeOptionsQuery.data;
    const routes = Array.isArray(raw) ? raw : (raw as any)?.routes;
    if (!routes || !routes[index]) return;
    const route = routes[index];
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setValue('selectedRouteIndex', index);
    setValue('encodedPolyline', route.polyline);
    setValue('routeDistanceM', route.distanceM);
    setValue('routeDurationSec', route.durationSec);
  }, [routeOptionsQuery.data]);

  const handleSwapOriginDest = useCallback(() => {
    const curOriginAddr = getValues('originAddress');
    const curOriginLat = getValues('originLat');
    const curOriginLng = getValues('originLng');

    const curDestAddr = getValues('destinationAddress');
    const curDestLat = getValues('destinationLat');
    const curDestLng = getValues('destinationLng');

    setValue('originAddress', curDestAddr);
    setValue('originLat', curDestLat);
    setValue('originLng', curDestLng);

    setValue('destinationAddress', curOriginAddr);
    setValue('destinationLat', curOriginLat);
    setValue('destinationLng', curOriginLng);

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, []);

  const onSubmit = useCallback(async (data: CreateTripFormData) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    try {
      const result = await createTripMutation.mutateAsync({
        originAddress: data.originAddress,
        originLat: data.originLat,
        originLng: data.originLng,
        destinationAddress: data.destinationAddress,
        destinationLat: data.destinationLat,
        destinationLng: data.destinationLng,
        encodedPolyline: data.encodedPolyline,
        routeDistanceM: data.routeDistanceM,
        routeDurationSec: data.routeDurationSec,
        targetArrivalTime: data.targetArrivalTime,
        departureTime: data.departureTime,
        vehicleId: data.vehicleId,
        pickupTimeLimitMin: data.pickupTimeLimitMin,
        dropoffTimeLimitMin: data.dropoffTimeLimitMin,
        seatsOffered: data.seatsOffered,
        pricePerSeat: data.pricePerSeat,
        optimizationMode: data.optimizationMode,
        acceptanceStrategy: data.acceptanceStrategy,
        bookingCutoffMin: data.bookingCutoffMin,
        luggagePolicy: data.luggagePolicy,
        driverNote: data.driverNote,
        images: data.images && data.images.length > 0 ? data.images : [],
      });

      Toast.show({
        type: 'success',
        text1: 'Đăng chuyến thành công! 🎉',
        text2: `${result.originAddress} → ${result.destinationAddress}`,
      });
      router.push('/(driver)/trips' as any);
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Đăng chuyến thất bại',
        text2: err?.response?.data?.message || err.message || 'Có lỗi xảy ra',
      });
    }
  }, []);

  // ──── Computed ────
  const totalGross = seatsOffered * pricePerSeat;
  const platformFee = Math.round(totalGross * 0.1);
  const driverNet = totalGross - platformFee;
  const routeKm = watch('routeDistanceM') / 1000;
  const routeHours = Math.floor(watch('routeDurationSec') / 3600);
  const routeMinutes = Math.round((watch('routeDurationSec') % 3600) / 60);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* ─── Header ─── */}
      <LinearGradient
        colors={[Colors.primary[50], '#F0FBF7', BACKGROUND]}
        style={styles.header}
      >
        <View style={styles.headerRow}>
          <Pressable onPress={handleBack} style={styles.backButton}>
            <ArrowLeft size={22} color={TEXT_PRIMARY} weight="bold" />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Đăng chuyến xe</Text>
            <Text style={styles.headerStep}>Bước {currentStep + 1}/5 · {STEPS[currentStep].label}</Text>
          </View>
          <View style={{ width: 40 }} />
        </View>

        {/* Stepper Progress có nhãn ngắn căn đều */}
        <View style={styles.stepperRow}>
          {STEPS.map((step, idx) => {
            const isActive = idx === currentStep;
            const isDone = idx < currentStep;
            const StepIcon = step.icon;
            return (
              <View key={idx} style={styles.stepItem}>
                <View style={styles.stepItemCol}>
                  <Animated.View
                    style={[
                      styles.stepDot,
                      isDone && styles.stepDotDone,
                      isActive && styles.stepDotActive,
                    ]}
                  >
                    {isDone ? (
                      <Check size={12} color="#fff" weight="bold" />
                    ) : (
                      <StepIcon
                        size={13}
                        color={isActive ? '#fff' : Colors.neutral[400]}
                        weight={isActive ? 'fill' : 'regular'}
                      />
                    )}
                  </Animated.View>
                  <Text
                    style={[
                      styles.stepLabel,
                      isActive && styles.stepLabelActive,
                      isDone && styles.stepLabelDone,
                    ]}
                    numberOfLines={1}
                  >
                    {step.label}
                  </Text>
                </View>
                {idx < STEPS.length - 1 && (
                  <View style={[styles.stepLine, isDone && styles.stepLineDone]} />
                )}
              </View>
            );
          })}
        </View>
      </LinearGradient>

      {/* ─── Content ─── */}
      {currentStep === 0 ? (
        <View style={{ flex: 1 }}>
          <Step1LocationGrab
            origin={{ address: originAddr, lat: originLat, lng: originLng }}
            destination={{ address: destAddr, lat: destLat, lng: destLng }}
            onSelectOrigin={(loc) => {
              setValue('originAddress', loc.address);
              setValue('originLat', loc.lat);
              setValue('originLng', loc.lng);
            }}
            onSelectDestination={(loc) => {
              setValue('destinationAddress', loc.address);
              setValue('destinationLat', loc.lat);
              setValue('destinationLng', loc.lng);
            }}
            onSwap={handleSwapOriginDest}
            onNext={handleNext}
            onBack={handleBack}
          />
        </View>
      ) : currentStep === 1 ? (
        <View style={{ flex: 1 }}>
          <Step2RouteGrab
            routeOptions={routeOptionsQuery.data}
            isLoading={routeOptionsQuery.isLoading}
            selectedIndex={selectedRouteIdx}
            onSelect={handleSelectRoute}
            origin={{ address: originAddr, lat: originLat, lng: originLng }}
            destination={{ address: destAddr, lat: destLat, lng: destLng }}
            onBack={handleBack}
            onNext={handleNext}
            onRetry={() => routeOptionsQuery.refetch()}
            insetsBottom={insets.bottom}
          />
        </View>
      ) : currentStep === 2 ? (
        <View style={{ flex: 1 }}>
          <Step3ZoneGrab
            pickupMin={pickupMin}
            dropoffMin={dropoffMin}
            onPickupChange={(v) => setValue('pickupTimeLimitMin', v)}
            onDropoffChange={(v) => setValue('dropoffTimeLimitMin', v)}
            pickupLoading={pickupZoneQuery.isLoading}
            dropoffLoading={dropoffZoneQuery.isLoading}
            pickupGeoJson={pickupZoneQuery.data}
            dropoffGeoJson={dropoffZoneQuery.data}
            originCoords={{ lat: originLat, lng: originLng }}
            destCoords={{ lat: destLat, lng: destLng }}
            fallbackCircleGenerator={generateClientGeodesicCircle}
            onBack={handleBack}
            onNext={handleNext}
          />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 100 }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {currentStep === 3 && (
              <Step4Config
                control={control}
                setValue={setValue}
                vehicleId={watch('vehicleId')}
                driverVehicles={driverVehicles}
                seatsOffered={seatsOffered}
                pricePerSeat={pricePerSeat}
                optimizationMode={optimizationMode}
                luggagePolicy={luggagePolicy}
                departureDateOptions={departureDateOptions}
                selectedDateIdx={selectedDateIdx}
                selectedArrivalDate={selectedArrivalDate}
                selectedDateDisplayLabel={selectedDateDisplayLabel}
                onSelectQuickDate={(date: Date) => setSelectedArrivalDate(date)}
                onOpenCalendar={() => setShowCalendarModal(true)}
                timeSlots={TIME_SLOTS}
                selectedTimeSlot={selectedTimeSlot}
                setSelectedTimeSlot={setSelectedTimeSlot}
                tripImages={tripImages}
                pendingUploadUris={pendingUploadUris}
                isUploadingImages={isUploadingImages}
                onAddTripImages={handleAddTripImages}
                onRemoveTripImage={handleRemoveTripImage}
                routeHours={routeHours}
                routeMinutes={routeMinutes}
                routeKm={routeKm}
                routeDurationSec={watch('routeDurationSec')}
              />
            )}
            {currentStep === 4 && (
              <Step5Review
                values={getValues()}
                driverVehicles={driverVehicles}
                totalGross={totalGross}
                platformFee={platformFee}
                driverNet={driverNet}
                routeKm={routeKm}
                routeHours={routeHours}
                routeMinutes={routeMinutes}
                onEditStep={(step: number) => {
                  Haptics.selectionAsync();
                  setCurrentStep(step);
                }}
              />
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {/* ─── Bottom Action Bar (Chỉ hiển thị cho Bước 4 & 5. Bước 1, 2, 3 đã có thanh điều hướng riêng tích hợp) ─── */}
      {currentStep >= 3 && (
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          {currentStep > 0 && (
            <Pressable onPress={handleBack} style={styles.secondaryBtn}>
              <CaretLeft size={18} color={BRAND_COLOR} weight="bold" />
              <Text style={styles.secondaryBtnText}>Quay lại</Text>
            </Pressable>
          )}
        <Pressable
          onPress={currentStep < 4 ? handleNext : handleSubmit(onSubmit)}
          disabled={!canGoNext() || createTripMutation.isPending || isUploadingImages}
          style={[
            styles.primaryBtn,
            (!canGoNext() || createTripMutation.isPending || isUploadingImages) && styles.primaryBtnDisabled,
          ]}
        >
          {createTripMutation.isPending ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <>
              <Text style={styles.primaryBtnText}>
                {currentStep < 4 ? 'Tiếp tục' : 'Đăng chuyến'}
              </Text>
              {currentStep < 4 ? (
                <CaretRight size={18} color="#fff" weight="bold" />
              ) : (
                <PaperPlaneTilt size={18} color="#fff" weight="fill" />
              )}
            </>
          )}
        </Pressable>
      </View>
    )}

      {/* ─── Modal Chọn ngày trên Lịch (CalendarDatePickerModal) ─── */}
      <CalendarDatePickerModal
        visible={showCalendarModal}
        selectedDate={selectedArrivalDate}
        minDate={departureDateOptions[0].date}
        title="Chọn ngày đến mong muốn"
        onSelectDate={(date) => {
          setSelectedArrivalDate(date);
          setShowCalendarModal(false);
        }}
        onClose={() => setShowCalendarModal(false)}
      />
  </View>
);
}

// ════════════════════════════════════════════════════════════════
// STEP 1: Chọn điểm đi / đến
// ════════════════════════════════════════════════════════════════

function Step1Location({ control, setValue, originAddr, destAddr }: any) {
  const handleOriginSelect = useCallback((loc: SelectedLocation) => {
    setValue('originAddress', loc.address);
    setValue('originLat', loc.lat);
    setValue('originLng', loc.lng);
  }, []);

  const handleDestSelect = useCallback((loc: SelectedLocation) => {
    setValue('destinationAddress', loc.address);
    setValue('destinationLat', loc.lat);
    setValue('destinationLng', loc.lng);
  }, []);

  return (
    <Animated.View entering={FadeInDown.duration(300)}>
      <View style={stepStyles.section}>
        <View style={stepStyles.sectionHeader}>
          <NavigationArrow size={20} color={BRAND_COLOR} weight="fill" />
          <Text style={stepStyles.sectionTitle}>Điểm xuất phát</Text>
        </View>
        <LocationInput
          placeholder="Nhập điểm xuất phát..."
          initialValue={originAddr}
          onSelectLocation={handleOriginSelect}
        />
        {originAddr ? (
          <View style={stepStyles.selectedBadge}>
            <CheckCircle size={14} color={Colors.success.main} weight="fill" />
            <Text style={stepStyles.selectedText} numberOfLines={2}>{originAddr}</Text>
          </View>
        ) : null}
      </View>

      <View style={stepStyles.dividerLine}>
        <View style={stepStyles.dividerDot} />
        <View style={stepStyles.dividerDash} />
        <View style={stepStyles.dividerDot} />
      </View>

      <View style={stepStyles.section}>
        <View style={stepStyles.sectionHeader}>
          <MapPin size={20} color={Colors.error.main} weight="fill" />
          <Text style={stepStyles.sectionTitle}>Điểm đến</Text>
        </View>
        <LocationInput
          placeholder="Nhập điểm đến..."
          initialValue={destAddr}
          onSelectLocation={handleDestSelect}
        />
        {destAddr ? (
          <View style={stepStyles.selectedBadge}>
            <CheckCircle size={14} color={Colors.success.main} weight="fill" />
            <Text style={stepStyles.selectedText} numberOfLines={2}>{destAddr}</Text>
          </View>
        ) : null}
      </View>

      <View style={stepStyles.tipCard}>
        <Info size={16} color={Colors.info.main} />
        <Text style={stepStyles.tipText}>
          Bạn có thể chọn vị trí trên bản đồ hoặc dùng vị trí hiện tại. Khoảng cách tối thiểu 20km.
        </Text>
      </View>
    </Animated.View>
  );
}

// ════════════════════════════════════════════════════════════════
// STEP 2: Chọn tuyến đường
// ════════════════════════════════════════════════════════════════

function Step2Route({
  routeOptions,
  isLoading,
  selectedIndex,
  onSelect,
  originLat,
  originLng,
  destLat,
  destLng,
}: {
  routeOptions?: any;
  isLoading: boolean;
  selectedIndex: number;
  onSelect: (idx: number) => void;
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
}) {
  const routes: any[] = useMemo(() => {
    if (Array.isArray(routeOptions)) return routeOptions;
    if (Array.isArray((routeOptions as any)?.routes)) return (routeOptions as any).routes;
    return [];
  }, [routeOptions]);

  const selectedRoute = routes[selectedIndex] || routes[0];

  const routeCoordinates: [number, number][] = useMemo(() => {
    if (!selectedRoute?.polyline) return [];
    try {
      // @mapbox/polyline decode trả về mảng [lat, lng], VietMap cần [lng, lat]
      const decoded = polyline.decode(selectedRoute.polyline);
      return decoded.map(([lat, lng]: [number, number]) => [lng, lat] as [number, number]);
    } catch {
      return [];
    }
  }, [selectedRoute?.polyline]);

  const mapMarkers: MarkerPoint[] = useMemo(() => {
    const list: MarkerPoint[] = [];
    if (originLat && originLng) {
      list.push({
        id: 'origin',
        lat: originLat,
        lng: originLng,
        title: 'Điểm xuất phát',
        type: 'origin',
        color: '#0066FF',
      });
    }
    if (destLat && destLng) {
      list.push({
        id: 'dest',
        lat: destLat,
        lng: destLng,
        title: 'Điểm đến',
        type: 'destination',
        color: '#EF4444',
      });
    }
    return list;
  }, [originLat, originLng, destLat, destLng]);

  const mapCenter: [number, number] = useMemo(() => {
    if (originLng && originLat) return [originLng, originLat];
    return [108.7924, 15.1205];
  }, [originLat, originLng]);

  if (isLoading) {
    return (
      <Animated.View entering={FadeIn} style={stepStyles.loadingContainer}>
        <ActivityIndicator size="large" color={BRAND_COLOR} />
        <Text style={stepStyles.loadingText}>Đang tính toán tuyến đường VietMap tối ưu...</Text>
      </Animated.View>
    );
  }

  if (routes.length === 0) {
    return (
      <Animated.View entering={FadeIn} style={stepStyles.emptyContainer}>
        <Warning size={48} color={Colors.warning.main} />
        <Text style={stepStyles.emptyTitle}>Không tìm thấy tuyến đường</Text>
        <Text style={stepStyles.emptyText}>
          Vui lòng kiểm tra lại điểm đi và điểm đến ở bước trước.
        </Text>
      </Animated.View>
    );
  }

  return (
    <Animated.View entering={FadeInDown.duration(300)}>
      {/* ─── Bản đồ xem trước lộ trình đã chọn ─── */}
      <View style={stepStyles.mapWrapper}>
        <SmartMapView
          initialCenter={mapCenter}
          initialZoom={7}
          routeCoordinates={routeCoordinates}
          routeColor={BRAND_COLOR}
          markers={mapMarkers}
        />
        {selectedRoute && (
          <View style={stepStyles.mapOverlayBadge}>
            <Text style={stepStyles.mapOverlayBadgeText}>
              {(selectedRoute.distanceM / 1000).toFixed(1)} km • {Math.round(selectedRoute.durationSec / 60)} phút
            </Text>
          </View>
        )}
      </View>

      <View style={stepStyles.sectionHeader}>
        <FlowArrow size={20} color={BRAND_COLOR} weight="fill" />
        <Text style={stepStyles.sectionTitle}>Chọn tuyến đường ({routes.length} phương án)</Text>
      </View>
      <Text style={stepStyles.sectionDesc}>
        Chạm vào tuyến bạn muốn đi. Thời gian và khoảng cách đã bao gồm tình trạng giao thông.
      </Text>

      {routes.map((route: any, idx: number) => {
        const isSelected = idx === selectedIndex;
        const km = (route.distanceM / 1000).toFixed(1);
        const hours = Math.floor(route.durationSec / 3600);
        const mins = Math.round((route.durationSec % 3600) / 60);

        return (
          <Animated.View key={idx} entering={FadeInDown.delay(idx * 80)}>
            <Pressable
              onPress={() => onSelect(idx)}
              style={[
                stepStyles.routeCard,
                isSelected && stepStyles.routeCardSelected,
              ]}
            >
              <View style={stepStyles.routeCardHeader}>
                <View style={[
                  stepStyles.routeBadge,
                  isSelected && stepStyles.routeBadgeSelected,
                ]}>
                  <Text style={[
                    stepStyles.routeBadgeText,
                    isSelected && stepStyles.routeBadgeTextSelected,
                  ]}>
                    {idx === 0 ? 'Khuyên dùng' : `Tuyến ${idx + 1}`}
                  </Text>
                </View>
                {isSelected && (
                  <CheckCircle size={22} color={BRAND_COLOR} weight="fill" />
                )}
              </View>

              <View style={stepStyles.routeStats}>
                <View style={stepStyles.routeStat}>
                  <Clock size={16} color={isSelected ? BRAND_COLOR : TEXT_SECONDARY} />
                  <Text style={[stepStyles.routeStatValue, isSelected && { color: BRAND_COLOR }]}>
                    {hours > 0 ? `${hours}h${mins > 0 ? mins + 'p' : ''}` : `${mins}p`}
                  </Text>
                </View>
                <View style={stepStyles.routeStatDivider} />
                <View style={stepStyles.routeStat}>
                  <NavigationArrow size={16} color={isSelected ? BRAND_COLOR : TEXT_SECONDARY} />
                  <Text style={[stepStyles.routeStatValue, isSelected && { color: BRAND_COLOR }]}>
                    {km} km
                  </Text>
                </View>
              </View>

              <View style={stepStyles.routeTags}>
                {route.hasToll && (
                  <View style={stepStyles.routeTag}>
                    <Text style={stepStyles.routeTagText}>💰 Cao tốc</Text>
                  </View>
                )}
                {route.hasCongestion && (
                  <View style={[stepStyles.routeTag, { backgroundColor: Colors.warning.light }]}>
                    <Text style={[stepStyles.routeTagText, { color: Colors.warning.dark }]}>⚠️ Kẹt xe</Text>
                  </View>
                )}
                {!route.hasToll && !route.hasCongestion && (
                  <View style={[stepStyles.routeTag, { backgroundColor: Colors.success.light }]}>
                    <Text style={[stepStyles.routeTagText, { color: Colors.success.dark }]}>✅ Thông thoáng</Text>
                  </View>
                )}
              </View>
            </Pressable>
          </Animated.View>
        );
      })}
    </Animated.View>
  );
}

// ════════════════════════════════════════════════════════════════
// STEP 3: Phạm vi đón / trả
// ════════════════════════════════════════════════════════════════

/**
 * Sinh đa giác vòng tròn trắc địa (geodesic circle) chuẩn GeoJSON FeatureCollection
 * Dùng khi Mapbox hoặc backend không khả dụng để tài xế không bao giờ bị nghẽn
 * @param center { lat: number, lng: number }
 * @param minutes Số phút tiếp cận (T_A hoặc T_B)
 * @param speedKmH Tốc độ trung bình (mặc định 35 km/h khu vực đô thị / ngoại ô)
 * @param numPoints Số điểm đỉnh của đa giác (mặc định 36 điểm)
 */
export function generateClientGeodesicCircle(
  center: { lat: number; lng: number },
  minutes: number,
  speedKmH: number = 35,
  numPoints: number = 36,
) {
  if (!center || !center.lat || !center.lng || minutes <= 0) {
    return { type: 'FeatureCollection', features: [] };
  }

  // Bán kính theo mét: (minutes / 60) * speedKmH * 1000
  const radiusM = (minutes / 60) * speedKmH * 1000;
  const earthRadiusM = 6371000; // Bán kính Trái Đất (WGS84)
  const angularDistance = radiusM / earthRadiusM;
  const centerLatRad = (center.lat * Math.PI) / 180;
  const centerLngRad = (center.lng * Math.PI) / 180;

  const coordinates: [number, number][] = [];

  for (let i = 0; i < numPoints; i++) {
    const bearingRad = (i * 2 * Math.PI) / numPoints;
    const latRad = Math.asin(
      Math.sin(centerLatRad) * Math.cos(angularDistance) +
        Math.cos(centerLatRad) * Math.sin(angularDistance) * Math.cos(bearingRad),
    );
    const lngRad =
      centerLngRad +
      Math.atan2(
        Math.sin(bearingRad) * Math.sin(angularDistance) * Math.cos(centerLatRad),
        Math.cos(angularDistance) - Math.sin(centerLatRad) * Math.sin(latRad),
      );

    const latDeg = (latRad * 180) / Math.PI;
    const lngDeg = (lngRad * 180) / Math.PI;
    coordinates.push([lngDeg, latDeg]);
  }

  // Đóng vòng polygon (điểm đầu trùng điểm cuối)
  coordinates.push(coordinates[0]);

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          contour: minutes,
          timeMinutes: minutes,
          radiusKm: Math.round((radiusM / 1000) * 10) / 10,
          isClientFallback: true,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [coordinates],
        },
      },
    ],
  };
}

interface Step3ZoneRangeProps {
  pickupMin: number;
  dropoffMin: number;
  onPickupChange: (v: number) => void;
  onDropoffChange: (v: number) => void;
  pickupLoading: boolean;
  dropoffLoading: boolean;
  pickupGeoJson?: any;
  dropoffGeoJson?: any;
  originCoords: { lat: number; lng: number };
  destCoords: { lat: number; lng: number };
  hasError?: boolean;
  onRetry?: () => void;
}

function Step3ZoneRange({
  pickupMin,
  dropoffMin,
  onPickupChange,
  onDropoffChange,
  pickupLoading,
  dropoffLoading,
  pickupGeoJson,
  dropoffGeoJson,
  originCoords,
  destCoords,
  hasError = false,
  onRetry,
}: Step3ZoneRangeProps) {
  const mapRef = useRef<SmartMapViewRefHandle>(null);
  const [focusMode, setFocusMode] = useState<'origin' | 'dest' | 'both'>('origin');

  const isLoading = pickupLoading || dropoffLoading;

  // Effective Polygons: Sử dụng dữ liệu Mapbox nếu có, tự động fallback vòng tròn trắc địa nếu mạng chậm/lỗi
  const effectivePickupGeoJson = useMemo(() => {
    if (pickupGeoJson && Array.isArray(pickupGeoJson.features) && pickupGeoJson.features.length > 0) {
      return pickupGeoJson;
    }
    if (originCoords.lat && originCoords.lng && pickupMin > 0) {
      return generateClientGeodesicCircle(originCoords, pickupMin);
    }
    return null;
  }, [pickupGeoJson, originCoords, pickupMin]);

  const effectiveDropoffGeoJson = useMemo(() => {
    if (dropoffGeoJson && Array.isArray(dropoffGeoJson.features) && dropoffGeoJson.features.length > 0) {
      return dropoffGeoJson;
    }
    if (destCoords.lat && destCoords.lng && dropoffMin > 0) {
      return generateClientGeodesicCircle(destCoords, dropoffMin);
    }
    return null;
  }, [dropoffGeoJson, destCoords, dropoffMin]);

  const pickupProps = effectivePickupGeoJson?.features?.[0]?.properties;
  const isFallback = Boolean(
    pickupProps?.isFallback ||
      pickupProps?.isClientFallback ||
      hasError,
  );

  // Tự động framing camera ngay khi vào Step 3 và toạ độ sẵn sàng
  useEffect(() => {
    if (!mapRef.current) return;
    if (originCoords.lat && originCoords.lng) {
      const timer = setTimeout(() => {
        mapRef.current?.flyTo([originCoords.lng, originCoords.lat], 12.5, 600);
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [originCoords.lat, originCoords.lng]);

  // Polygons cho vùng đón (xanh lá) và vùng trả (đỏ cam)
  const mapPolygons: MapPolygon[] = useMemo(() => {
    const list: MapPolygon[] = [];
    if (effectivePickupGeoJson) {
      list.push({
        id: 'pickup_zone',
        geoJson: effectivePickupGeoJson,
        fillColor: '#00C853',
        fillOpacity: 0.22,
        strokeColor: '#00C853',
        strokeWidth: 2,
      });
    }
    if (effectiveDropoffGeoJson) {
      list.push({
        id: 'dropoff_zone',
        geoJson: effectiveDropoffGeoJson,
        fillColor: '#FF3B30',
        fillOpacity: 0.22,
        strokeColor: '#FF3B30',
        strokeWidth: 2,
      });
    }
    return list;
  }, [effectivePickupGeoJson, effectiveDropoffGeoJson]);

  // Marker cho điểm đón (S) và điểm trả (B)
  const mapMarkers: MarkerPoint[] = useMemo(() => {
    const list: MarkerPoint[] = [];
    if (originCoords.lat && originCoords.lng) {
      list.push({
        id: 'origin_point',
        lat: originCoords.lat,
        lng: originCoords.lng,
        title: 'Điểm xuất phát (S)',
        type: 'origin',
        color: '#00C853',
      });
    }
    if (destCoords.lat && destCoords.lng) {
      list.push({
        id: 'dest_point',
        lat: destCoords.lat,
        lng: destCoords.lng,
        title: 'Điểm đến (B)',
        type: 'destination',
        color: '#FF3B30',
      });
    }
    return list;
  }, [originCoords, destCoords]);

  const handleFocus = (mode: 'origin' | 'dest' | 'both') => {
    setFocusMode(mode);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!mapRef.current) return;
    if (mode === 'origin' && originCoords.lat && originCoords.lng) {
      mapRef.current.flyTo([originCoords.lng, originCoords.lat], 13);
    } else if (mode === 'dest' && destCoords.lat && destCoords.lng) {
      mapRef.current.flyTo([destCoords.lng, destCoords.lat], 13);
    } else if (originCoords.lat && destCoords.lat) {
      const minLng = Math.min(originCoords.lng, destCoords.lng);
      const maxLng = Math.max(originCoords.lng, destCoords.lng);
      const minLat = Math.min(originCoords.lat, destCoords.lat);
      const maxLat = Math.max(originCoords.lat, destCoords.lat);
      mapRef.current.fitBounds([maxLng, maxLat], [minLng, minLat], 40);
    }
  };

  const initialCenter: [number, number] = useMemo(() => {
    if (originCoords.lng && originCoords.lat) {
      return [originCoords.lng, originCoords.lat];
    }
    return [106.7009, 10.7769];
  }, [originCoords]);

  return (
    <Animated.View entering={FadeInDown.duration(300)}>
      {/* ── Thông báo lỗi và nút thử lại khi không thể kết nối Mapbox ── */}
      {hasError && (
        <View style={zoneStyles.errorBanner}>
          <View style={zoneStyles.errorBannerContent}>
            <Warning size={20} color="#D97706" weight="fill" />
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={zoneStyles.errorBannerTitle}>Không thể kết nối dịch vụ Mapbox</Text>
              <Text style={zoneStyles.errorBannerDesc}>
                Đang hiển thị bán kính ước lượng. Bạn vẫn có thể tiếp tục đăng chuyến bình thường.
              </Text>
            </View>
          </View>
          {onRetry && (
            <Pressable style={zoneStyles.retryButton} onPress={onRetry}>
              <ArrowsCounterClockwise size={14} color="#FFFFFF" weight="bold" />
              <Text style={zoneStyles.retryButtonText}>Thử lại</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* ── 1. Thẻ thông tin Vùng Isochrone (Mapbox Driving) ── */}
      <View style={zoneStyles.infoCard}>
        <View style={zoneStyles.infoHeader}>
          <View style={zoneStyles.infoTitleRow}>
            <Sparkle size={18} color={BRAND_COLOR} weight="fill" />
            <Text style={zoneStyles.infoTitle}>Vùng đón/trả Isochrone</Text>
          </View>
          <View
            style={[
              zoneStyles.statusBadge,
              isFallback ? zoneStyles.statusBadgeFallback : zoneStyles.statusBadgeSuccess,
            ]}
          >
            {isLoading ? (
              <ActivityIndicator size="small" color={BRAND_COLOR} />
            ) : (
              <>
                <View
                  style={[
                    zoneStyles.statusDot,
                    { backgroundColor: isFallback ? '#D97706' : '#059669' },
                  ]}
                />
                <Text
                  style={[
                    zoneStyles.statusBadgeText,
                    { color: isFallback ? '#B45309' : '#047857' },
                  ]}
                >
                  {isFallback ? 'Đa giác ước lượng' : 'Mapbox Isochrone'}
                </Text>
              </>
            )}
          </View>
        </View>
        <Text style={zoneStyles.infoDesc}>
          Đa giác đẳng thời (Isochrone) được Mapbox tính toán theo mạng lưới đường sá thực tế dựa trên thời gian di chuyển bạn chọn.
        </Text>
      </View>

      {/* ── 2. Bản Đồ Trực Quan Vùng Isochrone (SmartMapView) ── */}
      <View style={zoneStyles.mapWrapper}>
        <SmartMapView
          ref={mapRef}
          initialCenter={initialCenter}
          initialZoom={13}
          polygons={mapPolygons}
          markers={mapMarkers}
        />

        {/* Nút chuyển đổi góc nhìn Focus */}
        <View style={zoneStyles.focusBar}>
          <Pressable
            onPress={() => handleFocus('origin')}
            style={[zoneStyles.focusBtn, focusMode === 'origin' && zoneStyles.focusBtnActive]}
          >
            <Text
              style={[
                zoneStyles.focusText,
                focusMode === 'origin' && zoneStyles.focusTextActive,
              ]}
            >
              🟢 Đón S
            </Text>
          </Pressable>
          <Pressable
            onPress={() => handleFocus('dest')}
            style={[zoneStyles.focusBtn, focusMode === 'dest' && zoneStyles.focusBtnActive]}
          >
            <Text
              style={[
                zoneStyles.focusText,
                focusMode === 'dest' && zoneStyles.focusTextActive,
              ]}
            >
              🔴 Trả B
            </Text>
          </Pressable>
          <Pressable
            onPress={() => handleFocus('both')}
            style={[zoneStyles.focusBtn, focusMode === 'both' && zoneStyles.focusBtnActive]}
          >
            <Text
              style={[
                zoneStyles.focusText,
                focusMode === 'both' && zoneStyles.focusTextActive,
              ]}
            >
              🌐 Cả hai
            </Text>
          </Pressable>
        </View>

        {/* Chú giải màu sắc dưới đáy bản đồ */}
        <View style={zoneStyles.legendBar}>
          <View style={zoneStyles.legendItem}>
            <View style={[zoneStyles.legendDot, { backgroundColor: '#00C853' }]} />
            <Text style={zoneStyles.legendText}>Vùng đón {pickupMin}p</Text>
          </View>
          <View style={zoneStyles.legendItem}>
            <View style={[zoneStyles.legendDot, { backgroundColor: '#FF3B30' }]} />
            <Text style={zoneStyles.legendText}>Vùng trả {dropoffMin}p</Text>
          </View>
        </View>
      </View>

      {/* ── 3. Phạm vi đón tận nơi (T_A) ── */}
      <View style={stepStyles.section}>
        <View style={stepStyles.sectionHeader}>
          <NavigationArrow size={20} color={BRAND_COLOR} weight="fill" />
          <Text style={stepStyles.sectionTitle}>Phạm vi đón tận nơi (T_A)</Text>
          {pickupLoading && (
            <ActivityIndicator size="small" color={BRAND_COLOR} style={{ marginLeft: 8 }} />
          )}
        </View>
        <Text style={stepStyles.sectionDesc}>
          Thời gian tối đa bạn sẵn sàng lái xe đón khách quanh điểm xuất phát:
        </Text>

        <View style={stepStyles.optionRow}>
          {PICKUP_OPTIONS.map((val) => (
            <Pressable
              key={val}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onPickupChange(val);
              }}
              style={[
                stepStyles.optionChip,
                pickupMin === val && stepStyles.optionChipActive,
              ]}
            >
              <Text
                style={[
                  stepStyles.optionChipText,
                  pickupMin === val && stepStyles.optionChipTextActive,
                ]}
              >
                {val} phút
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={stepStyles.infoBox}>
          <MapTrifold size={18} color={BRAND_COLOR} />
          <Text style={stepStyles.infoBoxText}>
            Bán kính tương đương: ~{Math.round((pickupMin * 35) / 60)} km quanh điểm xuất phát
          </Text>
        </View>
      </View>

      {/* ── 4. Phạm vi trả tận nơi (T_B) ── */}
      <View style={[stepStyles.section, { marginTop: 20 }]}>
        <View style={stepStyles.sectionHeader}>
          <MapPin size={20} color={Colors.error.main} weight="fill" />
          <Text style={stepStyles.sectionTitle}>Phạm vi trả tận nơi (T_B)</Text>
          {dropoffLoading && (
            <ActivityIndicator size="small" color={BRAND_COLOR} style={{ marginLeft: 8 }} />
          )}
        </View>
        <Text style={stepStyles.sectionDesc}>
          Thời gian tối đa bạn sẵn sàng lái xe trả khách quanh điểm đến:
        </Text>

        <View style={stepStyles.optionRow}>
          {DROPOFF_OPTIONS.map((val) => (
            <Pressable
              key={val}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onDropoffChange(val);
              }}
              style={[
                stepStyles.optionChip,
                dropoffMin === val && stepStyles.optionChipActive,
              ]}
            >
              <Text
                style={[
                  stepStyles.optionChipText,
                  dropoffMin === val && stepStyles.optionChipTextActive,
                ]}
              >
                {val} phút
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={stepStyles.infoBox}>
          <MapTrifold size={18} color={Colors.error.main} />
          <Text style={stepStyles.infoBoxText}>
            Bán kính tương đương: ~{Math.round((dropoffMin * 35) / 60)} km quanh điểm đến
          </Text>
        </View>
      </View>

      <View style={stepStyles.tipCard}>
        <Sparkle size={16} color={Colors.warning.main} weight="fill" />
        <Text style={stepStyles.tipText}>
          Phạm vi lớn hơn = nhiều hành khách tiềm năng hơn. Khuyến nghị thiết lập 15–20 phút để cân bằng thời gian và doanh thu.
        </Text>
      </View>
    </Animated.View>
  );
}

const zoneStyles = StyleSheet.create({
  errorBanner: {
    backgroundColor: '#FFFBEB',
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
    padding: 10,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    ...Shadows.xs,
  },
  errorBannerContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  errorBannerTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: '#B45309',
  },
  errorBannerDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: '#92400E',
    marginTop: 2,
    lineHeight: 15,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
    gap: 4,
  },
  retryButtonText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  infoCard: {
    backgroundColor: BACKGROUND,
    borderRadius: Radius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER_LIGHT,
    marginBottom: 12,
    ...Shadows.xs,
  },
  infoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  infoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  infoTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: TEXT_PRIMARY,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  statusBadgeSuccess: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  statusBadgeFallback: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
  },
  infoDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: TEXT_SECONDARY,
    lineHeight: 18,
  },
  mapWrapper: {
    height: 270,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: BORDER_LIGHT,
    position: 'relative',
    marginBottom: 16,
    ...Shadows.sm,
  },
  focusBar: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: Radius.full,
    padding: 3,
    gap: 4,
    borderWidth: 1,
    borderColor: BORDER_LIGHT,
    ...Shadows.xs,
    zIndex: 10,
  },
  focusBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  focusBtnActive: {
    backgroundColor: BRAND_COLOR,
  },
  focusText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: TEXT_SECONDARY,
  },
  focusTextActive: {
    color: '#FFFFFF',
    fontFamily: FontFamily.semiBold,
  },
  legendBar: {
    position: 'absolute',
    bottom: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: Radius.full,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: BORDER_LIGHT,
    ...Shadows.xs,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: TEXT_PRIMARY,
  },
});

// ════════════════════════════════════════════════════════════════
// STEP 4: Cấu hình chuyến
// ════════════════════════════════════════════════════════════════

function Step4Config({
  control,
  setValue,
  vehicleId,
  driverVehicles,
  seatsOffered,
  pricePerSeat,
  optimizationMode,
  luggagePolicy,
  departureDateOptions,
  selectedDateIdx,
  selectedArrivalDate,
  selectedDateDisplayLabel,
  onSelectQuickDate,
  onOpenCalendar,
  timeSlots,
  selectedTimeSlot,
  setSelectedTimeSlot,
  tripImages,
  pendingUploadUris = [],
  isUploadingImages,
  onAddTripImages,
  onRemoveTripImage,
  routeHours,
  routeMinutes,
  routeKm,
  routeDurationSec,
}: any) {
  const [showTimeModal, setShowTimeModal] = useState(false);
  const [showLuggageModal, setShowLuggageModal] = useState(false);
  const [customTimeText, setCustomTimeText] = useState<string>(selectedTimeSlot || '10:00');
  const [customTimeError, setCustomTimeError] = useState<string | null>(null);

  const activeLuggage = useMemo(
    () => LUGGAGE_POLICY_LIST.find((opt) => opt.value === luggagePolicy) || LUGGAGE_POLICY_LIST[2],
    [luggagePolicy],
  );
  const ActiveLuggageIcon = LUGGAGE_ICON_MAP[activeLuggage.value] || SuitcaseSimple;

  const isSlotDisabled = useCallback(
    (t: string) => {
      const [h, m] = t.split(':').map(Number);
      const slotDate = new Date(selectedArrivalDate);
      slotDate.setHours(h, m, 0, 0);
      const minTargetMs = Date.now() + 24 * 60 * 60 * 1000 + 5 * 60 * 1000;
      const calcDep = slotDate.getTime() - (routeDurationSec || 0) * 1000;
      return slotDate.getTime() <= minTargetMs || calcDep <= Date.now();
    },
    [selectedArrivalDate, routeDurationSec],
  );

  const openTimeModal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCustomTimeText(selectedTimeSlot || '10:00');
    setCustomTimeError(null);
    setShowTimeModal(true);
  };

  const handleCustomTimeChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    let formatted = digits;
    if (digits.length >= 3) {
      formatted = `${digits.slice(0, 2)}:${digits.slice(2)}`;
    } else if (raw.endsWith(':') && digits.length === 2) {
      formatted = `${digits}:`;
    }
    setCustomTimeText(formatted);
    if (customTimeError) setCustomTimeError(null);
  };

  const handleApplyCustomTime = () => {
    const trimmed = customTimeText.trim();
    const match = trimmed.match(/^(\d{1,2}):?(\d{2})$/);
    if (!match) {
      setCustomTimeError('Nhập đúng định dạng HH:MM (VD: 07:30)');
      return;
    }
    const hh = parseInt(match[1], 10);
    const mm = parseInt(match[2], 10);
    if (hh > 23 || mm > 59) {
      setCustomTimeError('Giờ không hợp lệ (00:00 – 23:59)');
      return;
    }
    const nextSlot = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    if (isSlotDisabled(nextSlot)) {
      setCustomTimeError('Giờ đến phải cách hiện tại ít nhất 24 giờ để mở đặt chỗ');
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCustomTimeError(null);
    setSelectedTimeSlot(nextSlot);
    setShowTimeModal(false);
  };

  return (
    <Animated.View entering={FadeInDown.duration(300)}>
      {/* ── Phương tiện ── */}
      {Array.isArray(driverVehicles) && driverVehicles.length > 0 && (
        <View style={stepStyles.configSection}>
          <View style={stepStyles.sectionHeader}>
            <Car size={18} color={BRAND_COLOR} weight="fill" />
            <Text style={stepStyles.sectionTitle}>Phương tiện</Text>
          </View>
          {driverVehicles.map((v: any, idx: number) => {
            const isSelected = vehicleId === v.id;
            return (
              <Pressable
                key={v.id}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setValue('vehicleId', v.id);
                }}
                style={[
                  stepStyles.vehicleCompactCard,
                  idx < driverVehicles.length - 1 && { marginBottom: 8 },
                  isSelected && { borderColor: BRAND_COLOR, backgroundColor: `${BRAND_COLOR}08` },
                ]}
              >
                <View style={[stepStyles.selectorIconWrap, { backgroundColor: `${BRAND_COLOR}15` }]}>
                  <Car size={19} color={BRAND_COLOR} weight="fill" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[stepStyles.selectorTitle, isSelected && { color: BRAND_COLOR }]}
                    numberOfLines={1}
                  >
                    {v.brand} {v.model} · {v.licensePlate}
                  </Text>
                  <Text style={stepStyles.selectorSub} numberOfLines={1}>
                    {v.seatCapacity} chỗ{v.color ? ` · Màu ${v.color}` : ''}
                  </Text>
                </View>
                {isSelected && <CheckCircle size={20} color={BRAND_COLOR} weight="fill" />}
              </Pressable>
            );
          })}
        </View>
      )}

      {/* ── Thời gian đến đích (Ngày + Giờ Popup + Tóm tắt gộp) ── */}
      <View style={stepStyles.configSection}>
        <View style={stepStyles.sectionHeaderRow}>
          <View style={[stepStyles.sectionHeader, { marginBottom: 0 }]}>
            <Calendar size={18} color={BRAND_COLOR} weight="fill" />
            <Text style={stepStyles.sectionTitle}>Thời gian đến đích</Text>
          </View>
          {selectedDateIdx === -1 && (
            <View style={stepStyles.customDatePill}>
              <Text style={stepStyles.customDatePillText}>{selectedDateDisplayLabel}</Text>
            </View>
          )}
        </View>

        {/* Hàng chọn nhanh ngày + nút mở lịch */}
        <View style={[stepStyles.datePickerRow, { marginTop: 10 }]}>
          {departureDateOptions.map((opt: any, idx: number) => (
            <Pressable
              key={idx}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onSelectQuickDate(opt.date);
              }}
              style={[stepStyles.dateChip, selectedDateIdx === idx && stepStyles.dateChipActive]}
            >
              <Text
                style={[
                  stepStyles.dateChipText,
                  selectedDateIdx === idx && stepStyles.dateChipTextActive,
                ]}
                numberOfLines={1}
              >
                {opt.label}
              </Text>
            </Pressable>
          ))}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onOpenCalendar();
            }}
            style={[
              stepStyles.calendarIconBtn,
              selectedDateIdx === -1 && stepStyles.calendarIconBtnActive,
            ]}
            accessibilityLabel="Chọn ngày trên lịch"
          >
            <CalendarBlank
              size={20}
              color={selectedDateIdx === -1 ? '#FFFFFF' : BRAND_COLOR}
              weight={selectedDateIdx === -1 ? 'fill' : 'bold'}
            />
          </Pressable>
        </View>

        {/* Dòng chọn giờ đến đích gọn gàng → mở Popup */}
        <Pressable
          onPress={openTimeModal}
          style={({ pressed }) => [
            stepStyles.selectorRow,
            { marginTop: 10 },
            pressed && stepStyles.selectorRowPressed,
          ]}
        >
          <View style={[stepStyles.selectorIconWrap, { backgroundColor: `${BRAND_COLOR}14` }]}>
            <Clock size={19} color={BRAND_COLOR} weight="fill" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={stepStyles.selectorTitle}>Giờ đến đích mong muốn</Text>
            <Text style={stepStyles.selectorSub}>Chạm để chọn mốc giờ hoặc nhập cụ thể</Text>
          </View>
          <View style={stepStyles.selectorValueBadge}>
            <Text style={stepStyles.selectorValueBadgeText}>{selectedTimeSlot}</Text>
          </View>
          <CaretRight size={17} color={TEXT_SECONDARY} weight="bold" />
        </Pressable>

        {/* Thẻ tóm tắt hành trình & chốt lịch gộp gọn 1 khối */}
        <View style={stepStyles.scheduleSummaryCard}>
          <View style={stepStyles.scheduleSummaryTop}>
            <View style={stepStyles.scheduleSummaryLeft}>
              <Clock size={15} color={BRAND_COLOR} weight="fill" />
              <Text style={stepStyles.scheduleSummaryTime} numberOfLines={1}>
                Đến {selectedTimeSlot} · {selectedDateDisplayLabel}
              </Text>
            </View>
            <View style={stepStyles.scheduleSummaryBadge}>
              <Text style={stepStyles.scheduleSummaryBadgeText}>
                ~{routeHours > 0 ? `${routeHours}h` : ''}{routeMinutes}p · {routeKm.toFixed(1)} km
              </Text>
            </View>
          </View>
          <View style={stepStyles.scheduleSummaryDivider} />
          <View style={stepStyles.scheduleSummaryNoteRow}>
            <ShieldCheck size={15} color="#15803D" weight="fill" />
            <Text style={stepStyles.scheduleSummaryNote}>
              Tự động chốt chuyến & báo giờ đón cụ thể trước 24 giờ
            </Text>
          </View>
        </View>
      </View>

      {/* ── Số ghế & Giá vé ── */}
      <View style={stepStyles.configSection}>
        <View style={stepStyles.sectionHeader}>
          <Users size={18} color={BRAND_COLOR} weight="fill" />
          <Text style={stepStyles.sectionTitle}>Số ghế & Giá vé</Text>
        </View>

        <View style={stepStyles.seatPriceRow}>
          <View style={stepStyles.seatControl}>
            <Text style={stepStyles.inputLabel}>Số ghế mở bán</Text>
            <View style={stepStyles.stepper}>
              <Pressable
                onPress={() => { if (seatsOffered > 1) { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setValue('seatsOffered', seatsOffered - 1); }}}
                style={[stepStyles.stepperBtn, seatsOffered <= 1 && stepStyles.stepperBtnDisabled]}
              >
                <Minus size={16} color={seatsOffered > 1 ? BRAND_COLOR : Colors.neutral[400]} weight="bold" />
              </Pressable>
              <Text style={stepStyles.stepperValue}>{seatsOffered}</Text>
              <Pressable
                onPress={() => { if (seatsOffered < 7) { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setValue('seatsOffered', seatsOffered + 1); }}}
                style={[stepStyles.stepperBtn, seatsOffered >= 7 && stepStyles.stepperBtnDisabled]}
              >
                <Plus size={16} color={seatsOffered < 7 ? BRAND_COLOR : Colors.neutral[400]} weight="bold" />
              </Pressable>
            </View>
          </View>

          <View style={stepStyles.priceControl}>
            <Text style={stepStyles.inputLabel}>Giá mỗi ghế (VNĐ)</Text>
            <Controller
              control={control}
              name="pricePerSeat"
              render={({ field }) => (
                <TextInput
                  style={stepStyles.priceInput}
                  value={formatCurrency(field.value)}
                  onChangeText={(text) => {
                    const num = parseInt(text.replace(/\D/g, ''), 10) || 0;
                    field.onChange(num);
                  }}
                  keyboardType="numeric"
                  placeholder="200,000"
                />
              )}
            />
          </View>
        </View>
      </View>

      {/* ── Chính sách hành lý (Gọn 1 dòng → mở Popup chọn) ── */}
      <View style={stepStyles.configSection}>
        <View style={stepStyles.sectionHeader}>
          <SuitcaseSimple size={18} color={BRAND_COLOR} weight="fill" />
          <Text style={stepStyles.sectionTitle}>Chính sách hành lý</Text>
        </View>
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setShowLuggageModal(true);
          }}
          style={({ pressed }) => [
            stepStyles.selectorRow,
            pressed && stepStyles.selectorRowPressed,
          ]}
        >
          <View style={[stepStyles.selectorIconWrap, { backgroundColor: `${BRAND_COLOR}14` }]}>
            <ActiveLuggageIcon size={19} color={BRAND_COLOR} weight="fill" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={stepStyles.selectorTitle} numberOfLines={1}>
              {activeLuggage.label}
            </Text>
            <Text style={stepStyles.selectorSub} numberOfLines={1}>
              {activeLuggage.desc}
            </Text>
          </View>
          <CaretRight size={17} color={TEXT_SECONDARY} weight="bold" />
        </Pressable>
      </View>

      {/* ── Ghi chú chuyến đi (Tag cuộn ngang 1 dòng gọn gàng) ── */}
      <View style={stepStyles.configSection}>
        <View style={stepStyles.sectionHeaderRow}>
          <View style={[stepStyles.sectionHeader, { marginBottom: 0 }]}>
            <Info size={18} color={BRAND_COLOR} weight="fill" />
            <Text style={stepStyles.sectionTitle}>Ghi chú chuyến đi</Text>
          </View>
          <Text style={stepStyles.optionalCaption}>Tuỳ chọn</Text>
        </View>
        <Controller
          control={control}
          name="driverNote"
          render={({ field }) => (
            <View style={{ marginTop: 10 }}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={stepStyles.quickTagScrollContent}
              >
                {QUICK_NOTE_TAGS.map((tag) => {
                  const isAdded = (field.value || '').includes(tag);
                  return (
                    <Pressable
                      key={tag}
                      onPress={() => {
                        Haptics.selectionAsync();
                        const current = (field.value || '').trim();
                        if (current.includes(tag)) return;
                        const next = current ? `${current}. ${tag}` : tag;
                        field.onChange(next.slice(0, 500));
                      }}
                      style={[
                        stepStyles.quickTagChip,
                        isAdded && stepStyles.quickTagChipAdded,
                      ]}
                    >
                      <Text
                        style={[
                          stepStyles.quickTagText,
                          isAdded && stepStyles.quickTagTextAdded,
                        ]}
                      >
                        {isAdded ? `✓ ${tag}` : `+ ${tag}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <TextInput
                style={stepStyles.noteInputCompact}
                value={field.value}
                onChangeText={field.onChange}
                placeholder="VD: Xe mới sạch sẽ, đón trả linh hoạt, chạy cao tốc..."
                placeholderTextColor={Colors.neutral[400]}
                multiline
                maxLength={500}
              />
              <Text style={stepStyles.charCounter}>{(field.value || '').length}/500</Text>
            </View>
          )}
        />
      </View>

      {/* ── Hình ảnh giới thiệu xe & nội thất (Cloudinary) ── */}
      <View style={stepStyles.configSection}>
        <View style={stepStyles.sectionHeaderRow}>
          <View style={[stepStyles.sectionHeader, { marginBottom: 0 }]}>
            <Images size={18} color={BRAND_COLOR} weight="fill" />
            <Text style={stepStyles.sectionTitle}>Ảnh giới thiệu xe</Text>
          </View>
          <Text style={stepStyles.photoCountText}>
            {tripImages.length}/{MAX_TRIP_IMAGES} ảnh
          </Text>
        </View>
        <Text style={stepStyles.photoHelperCompact}>
          Thêm ảnh ngoại thất, ghế ngồi giúp hành khách tin tưởng hơn.
        </Text>

        <View style={stepStyles.photoGrid}>
          {tripImages.map((url: string, idx: number) => (
            <View key={`${url}-${idx}`} style={stepStyles.photoTile}>
              <Image source={{ uri: url }} style={stepStyles.photoThumb} />
              {idx === 0 && (
                <View style={stepStyles.coverBadge}>
                  <Text style={stepStyles.coverBadgeText}>Ảnh bìa</Text>
                </View>
              )}
              <Pressable
                onPress={() => onRemoveTripImage(idx)}
                style={stepStyles.photoRemoveBtn}
                hitSlop={6}
              >
                <X size={12} color="#FFFFFF" weight="bold" />
              </Pressable>
            </View>
          ))}

          {pendingUploadUris.map((localUri: string, idx: number) => (
            <View key={`pending-${localUri}-${idx}`} style={stepStyles.photoTile}>
              <Image source={{ uri: localUri }} style={[stepStyles.photoThumb, { opacity: 0.65 }]} />
              <View style={stepStyles.photoUploadingOverlay}>
                <ActivityIndicator size="small" color="#FFFFFF" />
              </View>
            </View>
          ))}

          {tripImages.length + pendingUploadUris.length < MAX_TRIP_IMAGES && (
            <Pressable
              onPress={onAddTripImages}
              disabled={isUploadingImages}
              style={stepStyles.photoAddTile}
            >
              <Camera size={22} color={BRAND_COLOR} weight="duotone" />
              <Text style={stepStyles.photoAddText}>Thêm ảnh</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* ── POPUP 1: Chọn Giờ đến đích + Nhập giờ cụ thể ── */}
      <Modal
        visible={showTimeModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowTimeModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={stepStyles.popupOverlay}
        >
          <Pressable
            style={stepStyles.popupBackdrop}
            onPress={() => setShowTimeModal(false)}
          />
          <View style={stepStyles.popupSheet}>
            <View style={stepStyles.popupHandle} />
            <View style={stepStyles.popupHeader}>
              <View style={stepStyles.popupTitleRow}>
                <Clock size={20} color={BRAND_COLOR} weight="fill" />
                <Text style={stepStyles.popupTitle}>Giờ đến đích mong muốn</Text>
              </View>
              <Pressable
                onPress={() => setShowTimeModal(false)}
                style={stepStyles.popupCloseBtn}
                hitSlop={8}
              >
                <X size={18} color={TEXT_SECONDARY} weight="bold" />
              </Pressable>
            </View>

            <Text style={stepStyles.popupSubLabel}>Mốc giờ phổ biến</Text>
            <View style={stepStyles.timeGrid}>
              {timeSlots.map((t: string) => {
                const disabled = isSlotDisabled(t);
                const isSelected = selectedTimeSlot === t;
                return (
                  <Pressable
                    key={t}
                    disabled={disabled}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSelectedTimeSlot(t);
                      setCustomTimeError(null);
                      setShowTimeModal(false);
                    }}
                    style={[
                      stepStyles.timeGridItem,
                      isSelected && stepStyles.timeGridItemActive,
                      disabled && stepStyles.timeChipDisabled,
                    ]}
                  >
                    <Text
                      style={[
                        stepStyles.timeGridText,
                        isSelected && stepStyles.timeGridTextActive,
                        disabled && stepStyles.timeChipTextDisabled,
                      ]}
                    >
                      {t}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={stepStyles.popupDivider} />

            <Text style={stepStyles.popupSubLabel}>Hoặc nhập giờ cụ thể (HH:MM)</Text>
            <View style={stepStyles.popupCustomRow}>
              <View
                style={[
                  stepStyles.popupCustomInputWrap,
                  customTimeError && { borderColor: Colors.error.main },
                ]}
              >
                <Clock size={17} color={BRAND_COLOR} weight="bold" />
                <TextInput
                  style={stepStyles.popupCustomInput}
                  value={customTimeText}
                  onChangeText={handleCustomTimeChange}
                  placeholder="VD: 07:30"
                  placeholderTextColor={Colors.neutral[400]}
                  keyboardType="numbers-and-punctuation"
                  returnKeyType="done"
                  onSubmitEditing={handleApplyCustomTime}
                  maxLength={5}
                />
              </View>
              <Pressable
                onPress={handleApplyCustomTime}
                style={({ pressed }) => [
                  stepStyles.popupApplyBtn,
                  pressed && { opacity: 0.88 },
                ]}
              >
                <Text style={stepStyles.popupApplyBtnText}>Áp dụng</Text>
              </Pressable>
            </View>
            {customTimeError ? (
              <Text style={stepStyles.customTimeErrorText}>{customTimeError}</Text>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── POPUP 2: Chọn Chính sách hành lý ── */}
      <Modal
        visible={showLuggageModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLuggageModal(false)}
      >
        <View style={stepStyles.popupOverlay}>
          <Pressable
            style={stepStyles.popupBackdrop}
            onPress={() => setShowLuggageModal(false)}
          />
          <View style={stepStyles.popupSheet}>
            <View style={stepStyles.popupHandle} />
            <View style={stepStyles.popupHeader}>
              <View style={stepStyles.popupTitleRow}>
                <SuitcaseSimple size={20} color={BRAND_COLOR} weight="fill" />
                <Text style={stepStyles.popupTitle}>Chính sách hành lý</Text>
              </View>
              <Pressable
                onPress={() => setShowLuggageModal(false)}
                style={stepStyles.popupCloseBtn}
                hitSlop={8}
              >
                <X size={18} color={TEXT_SECONDARY} weight="bold" />
              </Pressable>
            </View>

            <View style={stepStyles.luggageList}>
              {LUGGAGE_POLICY_LIST.map((opt) => {
                const isActive = luggagePolicy === opt.value;
                const OptIcon = LUGGAGE_ICON_MAP[opt.value] || SuitcaseSimple;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setValue('luggagePolicy', opt.value);
                      setShowLuggageModal(false);
                    }}
                    style={[stepStyles.luggageCard, isActive && stepStyles.luggageCardActive]}
                  >
                    <View
                      style={[
                        stepStyles.luggageIconWrap,
                        isActive && { backgroundColor: `${BRAND_COLOR}18` },
                      ]}
                    >
                      <OptIcon
                        size={20}
                        color={isActive ? BRAND_COLOR : TEXT_SECONDARY}
                        weight={isActive ? 'fill' : 'regular'}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          stepStyles.luggageCardTitle,
                          isActive && { color: BRAND_COLOR, fontFamily: FontFamily.semiBold },
                        ]}
                      >
                        {opt.label}
                      </Text>
                      <Text style={stepStyles.luggageCardDesc}>{opt.desc}</Text>
                    </View>
                    {isActive && <CheckCircle size={20} color={BRAND_COLOR} weight="fill" />}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </Animated.View>
  );
}

// ════════════════════════════════════════════════════════════════
// STEP 5: Xem lại + Đăng
// ════════════════════════════════════════════════════════════════

function Step5Review({
  values,
  driverVehicles,
  totalGross,
  platformFee,
  driverNet,
  routeKm,
  routeHours,
  routeMinutes,
  onEditStep,
}: any) {
  const targetArrivalDate = values.targetArrivalTime ? new Date(values.targetArrivalTime) : null;
  const selectedVehicle = Array.isArray(driverVehicles)
    ? driverVehicles.find((v: any) => v.id === values.vehicleId) ?? driverVehicles[0]
    : null;

  const arrivalTimeText = targetArrivalDate
    ? `${String(targetArrivalDate.getHours()).padStart(2, '0')}:${String(targetArrivalDate.getMinutes()).padStart(2, '0')}`
    : '—';
  const arrivalDateText = targetArrivalDate
    ? `${String(targetArrivalDate.getDate()).padStart(2, '0')}/${String(targetArrivalDate.getMonth() + 1).padStart(2, '0')}/${targetArrivalDate.getFullYear()}`
    : '';
  const durationLabel = `${routeHours > 0 ? `${routeHours}h` : ''}${routeMinutes}p`;
  const hasImages = Array.isArray(values.images) && values.images.length > 0;
  const hasNote = Boolean(values.driverNote && values.driverNote.trim().length > 0);

  return (
    <Animated.View entering={FadeInDown.duration(300)} style={stepStyles.reviewContainer}>
      {/* ── Thẻ 1: Hành trình & Lịch trình ── */}
      <View style={stepStyles.reviewCard}>
        <View style={stepStyles.reviewCardTopRow}>
          <View style={stepStyles.reviewTimeBadge}>
            <Clock size={14} color={BRAND_COLOR} weight="fill" />
            <Text style={stepStyles.reviewTimeBadgeText}>
              {arrivalTimeText}
              {arrivalDateText ? ` · ${arrivalDateText}` : ''}
            </Text>
          </View>
          <View style={stepStyles.reviewTopRight}>
            <Text style={stepStyles.reviewDistancePill}>
              {routeKm.toFixed(1)} km · ~{durationLabel}
            </Text>
            {onEditStep && (
              <Pressable onPress={() => onEditStep(0)} hitSlop={8}>
                <Text style={stepStyles.reviewEditLink}>Sửa</Text>
              </Pressable>
            )}
          </View>
        </View>

        <View style={stepStyles.reviewRoute}>
          <View style={stepStyles.reviewDotLine}>
            <View style={[stepStyles.reviewDot, { backgroundColor: BRAND_COLOR }]} />
            <View style={stepStyles.reviewLine} />
            <View style={[stepStyles.reviewDot, { backgroundColor: Colors.error.main }]} />
          </View>
          <View style={stepStyles.reviewEndpoints}>
            <View style={stepStyles.reviewEndpointBlock}>
              <Text style={stepStyles.reviewEndpointLabel}>Điểm xuất phát</Text>
              <Text style={stepStyles.reviewAddr} numberOfLines={2}>
                {values.originAddress || '—'}
              </Text>
            </View>
            <View style={stepStyles.reviewEndpointBlock}>
              <Text style={stepStyles.reviewEndpointLabel}>Điểm đến</Text>
              <Text style={stepStyles.reviewAddr} numberOfLines={2}>
                {values.destinationAddress || '—'}
              </Text>
            </View>
          </View>
        </View>

        {/* Tóm tắt nhanh phạm vi & quy tắc chốt lịch */}
        <View style={stepStyles.reviewMetaStrip}>
          <View style={stepStyles.reviewMetaChip}>
            <NavigationArrow size={13} color={BRAND_COLOR} weight="fill" />
            <Text style={stepStyles.reviewMetaChipText}>Đón {values.pickupTimeLimitMin}p</Text>
          </View>
          <View style={stepStyles.reviewMetaDot} />
          <View style={stepStyles.reviewMetaChip}>
            <MapPin size={13} color={Colors.error.main} weight="fill" />
            <Text style={stepStyles.reviewMetaChipText}>Trả {values.dropoffTimeLimitMin}p</Text>
          </View>
          <View style={stepStyles.reviewMetaDot} />
          <View style={stepStyles.reviewMetaChip}>
            <ShieldCheck size={13} color="#15803D" weight="fill" />
            <Text style={stepStyles.reviewMetaChipText}>Chốt trước 24h</Text>
          </View>
        </View>
      </View>

      {/* ── Thẻ 2: Thông tin chuyến xe ── */}
      <View style={stepStyles.reviewCard}>
        <View style={stepStyles.reviewSectionHeader}>
          <Text style={stepStyles.reviewCardHeading}>Thông tin chuyến xe</Text>
          {onEditStep && (
            <Pressable onPress={() => onEditStep(3)} hitSlop={8}>
              <Text style={stepStyles.reviewEditLink}>Chỉnh sửa</Text>
            </Pressable>
          )}
        </View>

        <View style={stepStyles.reviewRowList}>
          <ReviewSummaryRow
            icon={Car}
            label="Phương tiện"
            value={
              selectedVehicle
                ? `${selectedVehicle.brand} ${selectedVehicle.model} · ${selectedVehicle.licensePlate}`
                : `Xe #${values.vehicleId}`
            }
          />
          <View style={stepStyles.reviewRowDivider} />
          <ReviewSummaryRow
            icon={Users}
            label="Ghế & giá vé"
            value={`${values.seatsOffered} ghế · ${formatCurrency(values.pricePerSeat)}đ/ghế`}
          />
          <View style={stepStyles.reviewRowDivider} />
          <ReviewSummaryRow
            icon={SuitcaseSimple}
            label="Hành lý"
            value={getLuggagePolicyMeta(values.luggagePolicy).label}
          />
        </View>

        {hasNote && (
          <View style={stepStyles.reviewNoteBox}>
            <Info size={15} color={TEXT_SECONDARY} weight="fill" style={{ marginTop: 1 }} />
            <Text style={stepStyles.reviewNoteText}>{values.driverNote.trim()}</Text>
          </View>
        )}

        {hasImages && (
          <View style={stepStyles.reviewPhotosBlock}>
            <View style={stepStyles.reviewPhotosHeader}>
              <Images size={15} color={BRAND_COLOR} weight="fill" />
              <Text style={stepStyles.reviewPhotosLabel}>
                Ảnh giới thiệu ({values.images.length})
              </Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={stepStyles.reviewPhotosRow}>
                {values.images.map((url: string, idx: number) => (
                  <Image
                    key={`${url}-${idx}`}
                    source={{ uri: url }}
                    style={stepStyles.reviewPhotoItem}
                  />
                ))}
              </View>
            </ScrollView>
          </View>
        )}
      </View>

      {/* ── Thẻ 3: Doanh thu ước tính (Fintech style tối giản) ── */}
      <View style={stepStyles.revenueCard}>
        <View style={stepStyles.revenueHeroRow}>
          <View style={{ flex: 1 }}>
            <View style={stepStyles.revenueBadgeRow}>
              <CurrencyCircleDollar size={17} color={BRAND_COLOR} weight="fill" />
              <Text style={stepStyles.revenueHeroLabel}>Thực nhận ước tính</Text>
            </View>
            <Text style={stepStyles.revenueHeroSub}>
              Khi bán đủ {values.seatsOffered} ghế
            </Text>
          </View>
          <Text style={stepStyles.revenueNetValue}>{formatCurrency(driverNet)}đ</Text>
        </View>

        <View style={stepStyles.revenueDivider} />

        <View style={stepStyles.revenueBreakdownRow}>
          <View style={stepStyles.revenueBreakdownItem}>
            <Text style={stepStyles.revenueBreakdownLabel}>Tổng doanh thu</Text>
            <Text style={stepStyles.revenueBreakdownValue}>{formatCurrency(totalGross)}đ</Text>
          </View>
          <View style={stepStyles.revenueBreakdownSep} />
          <View style={stepStyles.revenueBreakdownItem}>
            <Text style={stepStyles.revenueBreakdownLabel}>Phí nền tảng (10%)</Text>
            <Text style={[stepStyles.revenueBreakdownValue, { color: Colors.error.main }]}>
              -{formatCurrency(platformFee)}đ
            </Text>
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

function ReviewSummaryRow({
  icon: Icon,
  label,
  value,
}: {
  icon: any;
  label: string;
  value: string;
}) {
  return (
    <View style={stepStyles.reviewRow}>
      <View style={stepStyles.reviewRowLeft}>
        <View style={stepStyles.reviewRowIcon}>
          <Icon size={15} color={BRAND_COLOR} weight="fill" />
        </View>
        <Text style={stepStyles.reviewRowLabel}>{label}</Text>
      </View>
      <Text style={stepStyles.reviewRowValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

// ──────────── Helpers ────────────

function formatCurrency(value: number): string {
  return value.toLocaleString('vi-VN');
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}

function formatDateTime(date: Date): string {
  return date.toLocaleString('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ──────────────────────────────────────────────────────────────
// STYLES
// ──────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BACKGROUND },
  header: { paddingHorizontal: 20, paddingBottom: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 8 },
  backButton: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center', justifyContent: 'center',
  },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: {
    fontFamily: FontFamily.bold, fontSize: FontSize.h4,
    color: TEXT_PRIMARY,
  },
  headerStep: {
    fontFamily: FontFamily.regular, fontSize: FontSize.caption,
    color: TEXT_SECONDARY, marginTop: 2,
  },
  stepperRow: {
    flexDirection: 'row', alignItems: 'flex-start',
    justifyContent: 'space-between', marginTop: 14,
  },
  stepItem: { flexDirection: 'row', alignItems: 'flex-start', flex: 1 },
  stepItemCol: { alignItems: 'center', width: 46 },
  stepDot: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: Colors.neutral[200],
    alignItems: 'center', justifyContent: 'center',
  },
  stepDotActive: { backgroundColor: BRAND_COLOR },
  stepDotDone: { backgroundColor: Colors.success.main },
  stepLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 10,
    color: TEXT_SECONDARY,
    marginTop: 4,
    textAlign: 'center',
  },
  stepLabelActive: {
    fontFamily: FontFamily.semiBold,
    color: BRAND_COLOR,
  },
  stepLabelDone: {
    color: Colors.success.dark,
  },
  stepLine: {
    flex: 1, height: 2,
    backgroundColor: Colors.neutral[200], marginHorizontal: 2,
    marginTop: 13,
  },
  stepLineDone: { backgroundColor: Colors.success.main },
  scrollContent: { paddingHorizontal: 20, paddingTop: 20 },
  bottomBar: {
    flexDirection: 'row', paddingHorizontal: 20, paddingTop: 12,
    backgroundColor: BACKGROUND, borderTopWidth: 1, borderTopColor: BORDER_LIGHT,
    gap: 12,
    ...Shadows.sm,
  },
  secondaryBtn: {
    flex: 0.38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    height: 48, borderRadius: Radius.button,
    borderWidth: 1.5, borderColor: BRAND_COLOR, gap: 6,
  },
  secondaryBtnText: {
    fontFamily: FontFamily.semiBold, fontSize: FontSize.bodyMd, color: BRAND_COLOR,
  },
  primaryBtn: {
    flex: 0.62, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    height: 48, borderRadius: Radius.button,
    backgroundColor: BRAND_COLOR, gap: 6,
  },
  primaryBtnDisabled: { backgroundColor: Colors.neutral[300] },
  primaryBtnText: {
    fontFamily: FontFamily.semiBold, fontSize: FontSize.bodyLg, color: '#fff',
  },
});

const stepStyles = StyleSheet.create({
  mapWrapper: {
    height: 240,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: BORDER_LIGHT,
    position: 'relative',
    ...Shadows.sm,
  },
  mapOverlayBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.xs,
  },
  mapOverlayBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: BRAND_COLOR,
  },
  section: { marginBottom: 20 },
  sectionHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: FontFamily.semiBold, fontSize: FontSize.bodyLg, color: TEXT_PRIMARY,
  },
  sectionDesc: {
    fontFamily: FontFamily.regular, fontSize: FontSize.bodySm,
    color: TEXT_SECONDARY, marginBottom: 12, lineHeight: 18,
  },
  dividerLine: {
    flexDirection: 'column', alignItems: 'center', marginVertical: 12,
  },
  dividerDot: {
    width: 6, height: 6, borderRadius: 3, backgroundColor: BRAND_COLOR,
  },
  dividerDash: {
    width: 2, height: 24, backgroundColor: Colors.primary[200], marginVertical: 4,
  },
  selectedBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginTop: 8, paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: Colors.success.light, borderRadius: Radius.sm,
  },
  selectedText: {
    fontFamily: FontFamily.medium, fontSize: FontSize.bodySm,
    color: Colors.success.dark, flex: 1,
  },
  tipCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    marginTop: 16, padding: 14,
    backgroundColor: Colors.info.light, borderRadius: Radius.md,
    borderLeftWidth: 3, borderLeftColor: Colors.info.main,
  },
  tipText: {
    fontFamily: FontFamily.regular, fontSize: FontSize.bodySm,
    color: Colors.info.dark, flex: 1, lineHeight: 18,
  },
  loadingContainer: {
    alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 16,
  },
  loadingText: {
    fontFamily: FontFamily.medium, fontSize: FontSize.bodyMd, color: TEXT_SECONDARY,
  },
  emptyContainer: {
    alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 12,
  },
  emptyTitle: {
    fontFamily: FontFamily.semiBold, fontSize: FontSize.h4, color: TEXT_PRIMARY,
  },
  emptyText: {
    fontFamily: FontFamily.regular, fontSize: FontSize.bodyMd,
    color: TEXT_SECONDARY, textAlign: 'center', lineHeight: 22,
  },
  routeCard: {
    padding: 16, borderRadius: Radius.md, borderWidth: 1.5,
    borderColor: BORDER_LIGHT, backgroundColor: BACKGROUND,
    marginBottom: 12, ...Shadows.xs,
  },
  routeCardSelected: {
    borderColor: BRAND_COLOR, backgroundColor: Colors.primary[50],
  },
  routeCardHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10,
  },
  routeBadge: {
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full,
    backgroundColor: Colors.neutral[100],
  },
  routeBadgeSelected: { backgroundColor: Colors.primary[100] },
  routeBadgeText: {
    fontFamily: FontFamily.medium, fontSize: FontSize.caption, color: TEXT_SECONDARY,
  },
  routeBadgeTextSelected: { color: Colors.primary[700] },
  routeStats: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  routeStat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  routeStatValue: {
    fontFamily: FontFamily.semiBold, fontSize: FontSize.bodyLg, color: TEXT_PRIMARY,
  },
  routeStatDivider: {
    width: 1, height: 16, backgroundColor: BORDER_COLOR, marginHorizontal: 4,
  },
  routeTags: {
    flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap',
  },
  routeTag: {
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.xs,
    backgroundColor: Colors.neutral[100],
  },
  routeTagText: {
    fontFamily: FontFamily.medium, fontSize: FontSize.caption, color: TEXT_SECONDARY,
  },
  optionRow: {
    flexDirection: 'row', gap: 10, flexWrap: 'wrap',
  },
  optionChip: {
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: Radius.full,
    borderWidth: 1.5, borderColor: BORDER_COLOR, backgroundColor: BACKGROUND,
  },
  optionChipActive: {
    borderColor: BRAND_COLOR, backgroundColor: Colors.primary[50],
  },
  optionChipText: {
    fontFamily: FontFamily.medium, fontSize: FontSize.bodyMd, color: TEXT_SECONDARY,
  },
  optionChipTextActive: { color: BRAND_COLOR, fontFamily: FontFamily.semiBold },
  infoBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginTop: 12, padding: 12,
    backgroundColor: Colors.neutral[50], borderRadius: Radius.sm,
  },
  infoBoxText: {
    fontFamily: FontFamily.regular, fontSize: FontSize.bodySm, color: TEXT_SECONDARY,
  },
  dateChip: {
    flex: 1, paddingVertical: 12, borderRadius: Radius.md,
    borderWidth: 1.5, borderColor: BORDER_COLOR,
    alignItems: 'center', backgroundColor: BACKGROUND,
  },
  dateChipActive: { borderColor: BRAND_COLOR, backgroundColor: Colors.primary[50] },
  dateChipText: {
    fontFamily: FontFamily.medium, fontSize: FontSize.bodyMd, color: TEXT_SECONDARY,
  },
  dateChipTextActive: { color: BRAND_COLOR, fontFamily: FontFamily.semiBold },
  timeSlotRow: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  timeChip: {
    paddingHorizontal: 18, paddingVertical: 10, borderRadius: Radius.full,
    borderWidth: 1.5, borderColor: BORDER_COLOR, backgroundColor: BACKGROUND,
  },
  timeChipActive: { borderColor: BRAND_COLOR, backgroundColor: Colors.primary[50] },
  timeChipText: {
    fontFamily: FontFamily.semiBold, fontSize: FontSize.bodyMd, color: TEXT_SECONDARY,
  },
  timeChipTextActive: { color: BRAND_COLOR },
  timeChipDisabled: {
    opacity: 0.35,
    backgroundColor: Colors.neutral[100],
    borderColor: Colors.neutral[200],
  },
  timeChipTextDisabled: {
    color: Colors.neutral[400],
  },
  seatPriceRow: { flexDirection: 'row', gap: 16 },
  seatControl: { flex: 1 },
  priceControl: { flex: 1.2 },
  inputLabel: {
    fontFamily: FontFamily.medium, fontSize: FontSize.bodySm,
    color: TEXT_SECONDARY, marginBottom: 8,
  },
  stepper: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1.5, borderColor: BORDER_COLOR, borderRadius: Radius.md,
    backgroundColor: BACKGROUND, overflow: 'hidden', height: 48,
  },
  stepperBtn: {
    width: 44, height: 48, alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.neutral[50],
  },
  stepperBtnDisabled: { opacity: 0.4 },
  stepperValue: {
    flex: 1, textAlign: 'center',
    fontFamily: FontFamily.bold, fontSize: FontSize.h3, color: TEXT_PRIMARY,
  },
  priceInput: {
    height: 48, borderWidth: 1.5, borderColor: BORDER_COLOR, borderRadius: Radius.md,
    paddingHorizontal: 14,
    fontFamily: FontFamily.semiBold, fontSize: FontSize.bodyLg, color: TEXT_PRIMARY,
    backgroundColor: BACKGROUND,
  },
  modeCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 14, borderRadius: Radius.md,
    borderWidth: 1.5, borderColor: BORDER_LIGHT,
    backgroundColor: BACKGROUND, marginBottom: 10,
  },
  modeIconWrap: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  modeLabel: {
    fontFamily: FontFamily.semiBold, fontSize: FontSize.bodyMd, color: TEXT_PRIMARY,
  },
  modeDesc: {
    fontFamily: FontFamily.regular, fontSize: FontSize.bodySm, color: TEXT_SECONDARY, marginTop: 2,
  },
  cutoffInfoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#E6F9F2',
    borderRadius: Radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(0, 179, 125, 0.2)',
    gap: 12,
  },
  cutoffInfoIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  cutoffInfoContent: {
    flex: 1,
  },
  cutoffInfoTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: '#008055',
    marginBottom: 4,
  },
  cutoffInfoDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
    lineHeight: 18,
  },
  toggleCard: {
    flex: 1, alignItems: 'center', gap: 6,
    paddingVertical: 16, borderRadius: Radius.md,
    borderWidth: 1.5, borderColor: BORDER_COLOR, backgroundColor: BACKGROUND,
  },
  toggleCardActive: { borderColor: BRAND_COLOR, backgroundColor: Colors.primary[50] },
  toggleLabel: {
    fontFamily: FontFamily.semiBold, fontSize: FontSize.bodyMd, color: TEXT_PRIMARY,
  },
  toggleDesc: {
    fontFamily: FontFamily.regular, fontSize: FontSize.caption, color: TEXT_SECONDARY,
  },
  luggageChip: {
    flex: 1, alignItems: 'center', gap: 6,
    paddingVertical: 14, borderRadius: Radius.md,
    borderWidth: 1.5, borderColor: BORDER_COLOR, backgroundColor: BACKGROUND,
  },
  luggageChipActive: { borderColor: BRAND_COLOR, backgroundColor: Colors.primary[50] },
  luggageChipLabel: {
    fontFamily: FontFamily.medium, fontSize: FontSize.bodySm, color: TEXT_SECONDARY,
  },
  noteInput: {
    borderWidth: 1.5, borderColor: BORDER_COLOR, borderRadius: Radius.md,
    padding: 14, minHeight: 80, textAlignVertical: 'top',
    fontFamily: FontFamily.regular, fontSize: FontSize.bodyMd, color: TEXT_PRIMARY,
    backgroundColor: BACKGROUND,
  },
  // ── Review styles (Step 5 Modern Minimalist) ──
  reviewContainer: {
    gap: 14,
  },
  reviewCard: {
    padding: 16,
    borderRadius: Radius.lg,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER_LIGHT,
    ...Shadows.xs,
  },
  reviewCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
  },
  reviewTimeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  reviewTimeBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.caption,
    color: BRAND_COLOR,
  },
  reviewTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  reviewDistancePill: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: TEXT_SECONDARY,
  },
  reviewEditLink: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: BRAND_COLOR,
  },
  reviewRoute: {
    flexDirection: 'row',
    gap: 12,
  },
  reviewDotLine: {
    alignItems: 'center',
    width: 14,
    paddingTop: 5,
    paddingBottom: 6,
  },
  reviewDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  reviewLine: {
    width: 2,
    flex: 1,
    minHeight: 28,
    backgroundColor: Colors.neutral[200],
    marginVertical: 4,
  },
  reviewEndpoints: {
    flex: 1,
    gap: 12,
  },
  reviewEndpointBlock: {
    gap: 2,
  },
  reviewEndpointLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: TEXT_SECONDARY,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  reviewAddr: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: TEXT_PRIMARY,
    lineHeight: 20,
  },
  reviewMetaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
  },
  reviewMetaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  reviewMetaChipText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: TEXT_SECONDARY,
  },
  reviewMetaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: Colors.neutral[300],
  },
  reviewSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  reviewCardHeading: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: TEXT_PRIMARY,
  },
  reviewRowList: {
    gap: 0,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 9,
  },
  reviewRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  reviewRowIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: Colors.primary[50],
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewRowLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: TEXT_SECONDARY,
  },
  reviewRowValue: {
    flex: 1,
    textAlign: 'right',
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: TEXT_PRIMARY,
  },
  reviewRowDivider: {
    height: 1,
    backgroundColor: Colors.neutral[100],
  },
  reviewNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 10,
    padding: 10,
    backgroundColor: Colors.neutral[50],
    borderRadius: Radius.sm,
  },
  reviewNoteText: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: TEXT_SECONDARY,
    flex: 1,
    lineHeight: 18,
  },
  reviewPhotosBlock: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
  },
  reviewPhotosHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  reviewPhotosLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: TEXT_SECONDARY,
  },
  revenueCard: {
    padding: 16,
    borderRadius: Radius.lg,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  revenueHeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  revenueBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  revenueHeroLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: '#166534',
  },
  revenueHeroSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#15803D',
    marginTop: 2,
  },
  revenueNetValue: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: BRAND_COLOR,
  },
  revenueDivider: {
    height: 1,
    backgroundColor: '#DCFCE7',
    marginVertical: 12,
  },
  revenueBreakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  revenueBreakdownItem: {
    flex: 1,
    gap: 2,
  },
  revenueBreakdownSep: {
    width: 1,
    height: 28,
    backgroundColor: '#BBF7D0',
    marginHorizontal: 14,
  },
  revenueBreakdownLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: TEXT_SECONDARY,
  },
  revenueBreakdownValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: TEXT_PRIMARY,
  },
  // ── R1: Target Arrival Calculation Card Styles ──
  arrivalCalcCard: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: Radius.md,
    padding: 14,
    marginTop: 14,
    marginBottom: 4,
  },
  arrivalCalcHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  arrivalCalcTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: '#15803D',
  },
  arrivalCalcRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  arrivalCalcRowHighlight: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    marginTop: 4,
    marginBottom: 8,
  },
  arrivalCalcLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: TEXT_SECONDARY,
  },
  arrivalCalcLabelBold: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: '#166534',
  },
  arrivalCalcValue: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: TEXT_PRIMARY,
  },
  arrivalCalcValueHighlight: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: BRAND_COLOR,
  },
  arrivalCalcValueBold: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: '#15803D',
  },
  arrivalCalcHint: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: '#166534',
    lineHeight: 16,
    marginTop: 4,
  },
  // ── Enhanced Step 4: Date Picker, Custom Time, Rich Luggage & Photo Upload ──
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  datePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  calendarIconBtn: {
    width: 46,
    height: 46,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: BRAND_COLOR,
    backgroundColor: Colors.primary[50],
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarIconBtnActive: {
    backgroundColor: BRAND_COLOR,
    borderColor: BRAND_COLOR,
  },
  customDatePill: {
    backgroundColor: Colors.primary[50],
    borderWidth: 1,
    borderColor: BRAND_COLOR,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  customDatePillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: BRAND_COLOR,
  },
  customTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: BORDER_LIGHT,
    gap: 10,
  },
  customTimeLabelWrap: {
    flex: 1,
  },
  customTimeLabel: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: TEXT_PRIMARY,
  },
  customTimeSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: TEXT_SECONDARY,
    marginTop: 2,
  },
  customTimeInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: BRAND_COLOR,
    borderRadius: Radius.sm,
    paddingHorizontal: 10,
    height: 40,
    width: 104,
  },
  customTimeInput: {
    flex: 1,
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: TEXT_PRIMARY,
    paddingVertical: 0,
  },
  customTimeErrorText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.error.main,
    marginTop: 6,
  },
  luggageList: {
    gap: 8,
  },
  luggageCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: BORDER_COLOR,
    backgroundColor: BACKGROUND,
  },
  luggageCardActive: {
    borderColor: BRAND_COLOR,
    backgroundColor: Colors.primary[50],
  },
  luggageIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  luggageCardTitle: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: TEXT_PRIMARY,
  },
  luggageCardDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: TEXT_SECONDARY,
    marginTop: 2,
  },
  quickTagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  quickTagChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.primary[50],
    borderWidth: 1,
    borderColor: Colors.primary[200],
  },
  quickTagText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: BRAND_COLOR,
  },
  charCounter: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: TEXT_SECONDARY,
    textAlign: 'right',
    marginTop: 4,
  },
  photoCountText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: BRAND_COLOR,
  },
  photoHelperText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: TEXT_SECONDARY,
    marginBottom: 12,
    lineHeight: 17,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  photoTile: {
    width: (SCREEN_WIDTH - 60) / 3,
    height: (SCREEN_WIDTH - 60) / 3,
    borderRadius: Radius.md,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: Colors.neutral[100],
    borderWidth: 1,
    borderColor: BORDER_LIGHT,
  },
  photoThumb: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  coverBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    backgroundColor: 'rgba(0, 179, 125, 0.92)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  coverBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    color: '#FFFFFF',
  },
  photoRemoveBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoAddTile: {
    width: (SCREEN_WIDTH - 60) / 3,
    height: (SCREEN_WIDTH - 60) / 3,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BRAND_COLOR,
    backgroundColor: Colors.primary[50],
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  photoUploadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoAddText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: BRAND_COLOR,
  },
  reviewPhotosCard: {
    padding: 14,
    borderRadius: Radius.lg,
    backgroundColor: BACKGROUND,
    borderWidth: 1,
    borderColor: BORDER_LIGHT,
    marginBottom: 14,
  },
  reviewPhotosTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: TEXT_PRIMARY,
  },
  reviewPhotosRow: {
    flexDirection: 'row',
    gap: 8,
  },
  reviewPhotoItem: {
    width: 68,
    height: 68,
    borderRadius: Radius.sm,
    backgroundColor: Colors.neutral[100],
  },
  // ── Refactored Step 4 Compact UI & Popups ──
  configSection: {
    marginBottom: 18,
  },
  vehicleCompactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: BORDER_LIGHT,
    backgroundColor: BACKGROUND,
  },
  selectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: BORDER_COLOR,
    backgroundColor: BACKGROUND,
  },
  selectorRowPressed: {
    backgroundColor: Colors.neutral[50],
    borderColor: BRAND_COLOR,
  },
  selectorIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectorTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: TEXT_PRIMARY,
  },
  selectorSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: TEXT_SECONDARY,
    marginTop: 1,
  },
  selectorValueBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primary[50],
    borderWidth: 1,
    borderColor: Colors.primary[200],
  },
  selectorValueBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: BRAND_COLOR,
  },
  scheduleSummaryCard: {
    marginTop: 10,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  scheduleSummaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  scheduleSummaryLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  scheduleSummaryTime: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: '#15803D',
    flexShrink: 1,
  },
  scheduleSummaryBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  scheduleSummaryBadgeText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: '#166534',
  },
  scheduleSummaryDivider: {
    height: 1,
    backgroundColor: '#DCFCE7',
    marginVertical: 8,
  },
  scheduleSummaryNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scheduleSummaryNote: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#166534',
    flex: 1,
    lineHeight: 16,
  },
  optionalCaption: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: TEXT_SECONDARY,
  },
  quickTagScrollContent: {
    gap: 8,
    paddingBottom: 10,
    paddingRight: 8,
  },
  quickTagChipAdded: {
    backgroundColor: BRAND_COLOR,
    borderColor: BRAND_COLOR,
  },
  quickTagTextAdded: {
    color: '#FFFFFF',
  },
  noteInputCompact: {
    borderWidth: 1.5,
    borderColor: BORDER_COLOR,
    borderRadius: Radius.md,
    padding: 12,
    minHeight: 72,
    textAlignVertical: 'top',
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: TEXT_PRIMARY,
    backgroundColor: BACKGROUND,
  },
  photoHelperCompact: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: TEXT_SECONDARY,
    marginTop: 4,
    marginBottom: 10,
  },
  // ── Popup Bottom Sheet Modals (Time & Luggage) ──
  popupOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  popupBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  popupSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 34 : 24,
    ...Shadows.lg,
  },
  popupHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.neutral[300],
    alignSelf: 'center',
    marginBottom: 14,
  },
  popupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  popupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  popupTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: TEXT_PRIMARY,
  },
  popupCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  popupSubLabel: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: TEXT_SECONDARY,
    marginBottom: 10,
  },
  timeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  timeGridItem: {
    width: Math.floor((SCREEN_WIDTH - 40 - 26) / 4),
    paddingVertical: 11,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: BORDER_COLOR,
    backgroundColor: BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeGridItemActive: {
    borderColor: BRAND_COLOR,
    backgroundColor: Colors.primary[50],
  },
  timeGridText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: TEXT_PRIMARY,
  },
  timeGridTextActive: {
    color: BRAND_COLOR,
  },
  popupDivider: {
    height: 1,
    backgroundColor: BORDER_LIGHT,
    marginVertical: 16,
  },
  popupCustomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  popupCustomInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    paddingHorizontal: 14,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: BORDER_COLOR,
    backgroundColor: Colors.neutral[50],
  },
  popupCustomInput: {
    flex: 1,
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: TEXT_PRIMARY,
    paddingVertical: 0,
  },
  popupApplyBtn: {
    height: 46,
    paddingHorizontal: 20,
    borderRadius: Radius.md,
    backgroundColor: BRAND_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
  },
  popupApplyBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: '#FFFFFF',
  },
});
