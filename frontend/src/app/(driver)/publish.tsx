/**
 * SmartRide — Driver Publish Trip Screen (Đăng chuyến xe)
 *
 * Màn hình đăng chuyến xe đường dài / liên tỉnh dành cho Tài xế đối tác:
 * - Khớp nghiệp vụ Class Diagram:
 *   + Driver.publishTrip()
 *   + acceptance_strategy: 'AUTO_ACCEPT' | 'DRIVER_APPROVAL'
 * - Nhập điểm đón / điểm đến với gợi ý tuyến phổ biến
 * - Chọn thời gian khởi hành, số ghế mở bán & giá vé mỗi ghế
 * - Chọn chiến lược phê duyệt hành khách
 * - Tiện ích chuyến xe & ghi chú lộ trình
 * - Tự động tính toán & preview doanh thu ước tính
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  MapPin,
  Clock,
  Calendar,
  CurrencyCircleDollar,
  Users,
  Lightning,
  UserCheck,
  Check,
  Plus,
  Minus,
  Sparkle,
  SuitcaseSimple,
  Wind,
  WifiHigh,
  CigaretteSlash,
  ArrowRight,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';

type AcceptanceStrategy = 'AUTO_ACCEPT' | 'DRIVER_APPROVAL';

const POPULAR_ROUTES = [
  { origin: 'TP. Hồ Chí Minh', destination: 'Đà Lạt', price: 220000 },
  { origin: 'TP. Hồ Chí Minh', destination: 'Vũng Tàu', price: 150000 },
  { origin: 'TP. Hồ Chí Minh', destination: 'Phan Thiết', price: 180000 },
  { origin: 'Đà Lạt', destination: 'Nha Trang', price: 160000 },
];

const TIME_SLOTS = ['06:00', '08:30', '13:00', '16:30', '19:00', '21:30'];

const AMENITIES = [
  { id: 'ac', label: 'Máy lạnh', icon: Wind },
  { id: 'wifi', label: 'Wifi', icon: WifiHigh },
  { id: 'luggage', label: 'Cốp rộng', icon: SuitcaseSimple },
  { id: 'no_smoking', label: 'Không khói thuốc', icon: CigaretteSlash },
];

export default function DriverPublishTripScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // Form states
  const [originCity, setOriginCity] = useState('TP. Hồ Chí Minh');
  const [originDetail, setOriginDetail] = useState('Bến xe Miền Đông mới / Quận 1');
  const [destCity, setDestCity] = useState('Đà Lạt');
  const [destDetail, setDestDetail] = useState('Nội thành Đà Lạt / Bến xe liên tỉnh');
  const [departureDate, setDepartureDate] = useState<'today' | 'tomorrow' | 'after'>('today');
  const [departureTime, setDepartureTime] = useState('18:30');
  const [seats, setSeats] = useState(4);
  const [pricePerSeat, setPricePerSeat] = useState('220000');
  const [strategy, setStrategy] = useState<AcceptanceStrategy>('AUTO_ACCEPT');
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>(['ac', 'luggage', 'no_smoking']);
  const [notes, setNotes] = useState('Xe 7 chỗ mới đẹp, đón trả linh hoạt, chạy cao tốc Dầu Giây.');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Calculations
  const numericPrice = parseInt(pricePerSeat.replace(/\D/g, ''), 10) || 0;
  const totalGross = numericPrice * seats;
  const platformFee = Math.round(totalGross * 0.1);
  const driverNet = totalGross - platformFee;

  const handleSelectPopularRoute = (route: typeof POPULAR_ROUTES[0]) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setOriginCity(route.origin);
    setDestCity(route.destination);
    setPricePerSeat(route.price.toString());
  };

  const toggleAmenity = (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedAmenities((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSeatChange = (delta: number) => {
    const next = seats + delta;
    if (next >= 1 && next <= 6) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setSeats(next);
    }
  };

  const handleSubmit = () => {
    if (!originCity.trim() || !destCity.trim()) {
      Toast.show({
        type: 'error',
        text1: 'Thiếu thông tin lộ trình',
        text2: 'Vui lòng nhập điểm xuất phát và điểm đến',
      });
      return;
    }

    if (numericPrice <= 0) {
      Toast.show({
        type: 'error',
        text1: 'Giá vé không hợp lệ',
        text2: 'Vui lòng nhập giá vé cho mỗi ghế',
      });
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setIsSubmitting(true);

    setTimeout(() => {
      setIsSubmitting(false);
      Toast.show({
        type: 'success',
        text1: 'Đăng chuyến xe thành công! 🎉',
        text2: `${originCity} → ${destCity} (${seats} chỗ mở bán)`,
      });
      router.push('/(driver)/trips' as any);
    }, 700);
  };

  return (
    <View style={styles.container}>
      {/* ─── Ambient Aura Gradient Header ─── */}
      <LinearGradient
        colors={['#E6F9F2', '#F0FBF7', '#F8FAF9']}
        style={[styles.headerGradient, { paddingTop: Math.max(insets.top, 16) }]}
      >
        <View style={styles.headerContent}>
          <View>
            <Text style={styles.headerTitle}>Đăng chuyến xe</Text>
            <Text style={styles.headerSubtitle}>Tạo chuyến đi và nhận khách đồng hành</Text>
          </View>
          <View style={styles.badgeWrapper}>
            <Sparkle size={16} color={BRAND_COLOR} weight="fill" />
            <Text style={styles.badgeText}>Ghép xe thông minh</Text>
          </View>
        </View>
      </LinearGradient>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ─── Quick Route Selection ─── */}
        <Animated.View entering={FadeInDown.duration(350).delay(50)}>
          <Text style={styles.sectionTitle}>Tuyến phổ biến đề xuất</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.popularRoutesRow}
          >
            {POPULAR_ROUTES.map((route, idx) => {
              const isSelected = originCity === route.origin && destCity === route.destination;
              return (
                <Pressable
                  key={idx}
                  onPress={() => handleSelectPopularRoute(route)}
                  style={[
                    styles.popularRouteChip,
                    isSelected && styles.popularRouteChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.popularRouteText,
                      isSelected && styles.popularRouteTextActive,
                    ]}
                  >
                    {route.origin} → {route.destination}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </Animated.View>

        {/* ─── Route Card ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(100)} style={styles.card}>
          <Text style={styles.cardHeader}>1. Lộ trình di chuyển</Text>

          {/* Origin */}
          <View style={styles.inputGroup}>
            <View style={styles.inputLabelRow}>
              <View style={[styles.dot, { backgroundColor: BRAND_COLOR }]} />
              <Text style={styles.inputLabel}>Điểm xuất phát (Tỉnh / Thành phố)</Text>
            </View>
            <TextInput
              style={styles.textInput}
              value={originCity}
              onChangeText={setOriginCity}
              placeholder="Ví dụ: TP. Hồ Chí Minh"
              placeholderTextColor={Colors.neutral[400]}
            />
            <TextInput
              style={[styles.textInput, styles.detailInput]}
              value={originDetail}
              onChangeText={setOriginDetail}
              placeholder="Điểm đón cụ thể (Bến xe, quận, địa chỉ đón...)"
              placeholderTextColor={Colors.neutral[400]}
            />
          </View>

          {/* Divider */}
          <View style={styles.routeDividerContainer}>
            <View style={styles.routeDashedLine} />
            <View style={styles.routeSwapIcon}>
              <ArrowRight size={14} color={BRAND_COLOR} weight="bold" />
            </View>
          </View>

          {/* Destination */}
          <View style={styles.inputGroup}>
            <View style={styles.inputLabelRow}>
              <View style={[styles.dot, { backgroundColor: Colors.error.main }]} />
              <Text style={styles.inputLabel}>Điểm đến (Tỉnh / Thành phố)</Text>
            </View>
            <TextInput
              style={styles.textInput}
              value={destCity}
              onChangeText={setDestCity}
              placeholder="Ví dụ: Đà Lạt, Lâm Đồng"
              placeholderTextColor={Colors.neutral[400]}
            />
            <TextInput
              style={[styles.textInput, styles.detailInput]}
              value={destDetail}
              onChangeText={setDestDetail}
              placeholder="Điểm trả cụ thể (Nội thành, bến xe, địa chỉ...)"
              placeholderTextColor={Colors.neutral[400]}
            />
          </View>
        </Animated.View>

        {/* ─── Departure Time ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(150)} style={styles.card}>
          <Text style={styles.cardHeader}>2. Thời gian xuất phát</Text>

          {/* Date Selector */}
          <View style={styles.dateRow}>
            {[
              { id: 'today', label: 'Hôm nay' },
              { id: 'tomorrow', label: 'Ngày mai' },
              { id: 'after', label: 'Ngày kia' },
            ].map((d) => {
              const active = departureDate === d.id;
              return (
                <Pressable
                  key={d.id}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setDepartureDate(d.id as any);
                  }}
                  style={[styles.dateChip, active && styles.dateChipActive]}
                >
                  <Calendar size={16} color={active ? '#FFFFFF' : Colors.neutral[600]} />
                  <Text style={[styles.dateChipText, active && styles.dateChipTextActive]}>
                    {d.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Time Slots */}
          <Text style={[styles.inputLabel, { marginTop: Spacing.md }]}>Chọn giờ khởi hành</Text>
          <View style={styles.timeSlotsGrid}>
            {TIME_SLOTS.map((slot) => {
              const active = departureTime === slot;
              return (
                <Pressable
                  key={slot}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setDepartureTime(slot);
                  }}
                  style={[styles.timeChip, active && styles.timeChipActive]}
                >
                  <Clock size={15} color={active ? BRAND_COLOR : Colors.neutral[600]} weight={active ? 'fill' : 'regular'} />
                  <Text style={[styles.timeChipText, active && styles.timeChipTextActive]}>
                    {slot}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>

        {/* ─── Seats & Pricing ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(200)} style={styles.card}>
          <Text style={styles.cardHeader}>3. Ghế & Giá cước</Text>

          {/* Seat Stepper */}
          <View style={styles.stepperRow}>
            <View>
              <Text style={styles.stepperTitle}>Số ghế mở bán</Text>
              <Text style={styles.stepperSub}>Tối đa 6 ghế trên xe Innova Cross</Text>
            </View>
            <View style={styles.stepperControls}>
              <Pressable
                onPress={() => handleSeatChange(-1)}
                disabled={seats <= 1}
                style={[styles.stepperBtn, seats <= 1 && styles.stepperBtnDisabled]}
              >
                <Minus size={18} color={seats <= 1 ? Colors.neutral[300] : Colors.neutral[800]} weight="bold" />
              </Pressable>
              <Text style={styles.stepperValue}>{seats}</Text>
              <Pressable
                onPress={() => handleSeatChange(1)}
                disabled={seats >= 6}
                style={[styles.stepperBtn, seats >= 6 && styles.stepperBtnDisabled]}
              >
                <Plus size={18} color={seats >= 6 ? Colors.neutral[300] : Colors.neutral[800]} weight="bold" />
              </Pressable>
            </View>
          </View>

          <View style={styles.cardInnerDivider} />

          {/* Price Input */}
          <View>
            <Text style={styles.inputLabel}>Giá cước cho 1 ghế (VNĐ)</Text>
            <View style={styles.priceInputWrapper}>
              <CurrencyCircleDollar size={22} color={BRAND_COLOR} weight="bold" />
              <TextInput
                style={styles.priceInput}
                keyboardType="numeric"
                value={numericPrice.toLocaleString('vi-VN')}
                onChangeText={(val) => setPricePerSeat(val.replace(/\D/g, ''))}
                placeholder="220.000"
                placeholderTextColor={Colors.neutral[400]}
              />
              <Text style={styles.currencySuffix}>đ / ghế</Text>
            </View>
          </View>
        </Animated.View>

        {/* ─── Acceptance Strategy (Class Diagram: acceptance_strategy) ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(250)} style={styles.card}>
          <Text style={styles.cardHeader}>4. Chiến lược nhận khách</Text>
          <Text style={styles.strategySub}>
            Lựa chọn cách thức xác nhận yêu cầu từ hành khách
          </Text>

          {/* Strategy Option 1: AUTO_ACCEPT */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setStrategy('AUTO_ACCEPT');
            }}
            style={[
              styles.strategyCard,
              strategy === 'AUTO_ACCEPT' && styles.strategyCardActive,
            ]}
          >
            <View style={[styles.strategyIconBox, strategy === 'AUTO_ACCEPT' && styles.strategyIconBoxActive]}>
              <Lightning size={22} color={strategy === 'AUTO_ACCEPT' ? '#FFFFFF' : BRAND_COLOR} weight="fill" />
            </View>
            <View style={styles.strategyContent}>
              <View style={styles.strategyTitleRow}>
                <Text style={styles.strategyTitle}>Tự động nhận (Auto-accept)</Text>
                {strategy === 'AUTO_ACCEPT' && (
                  <View style={styles.checkBadge}>
                    <Check size={12} color="#FFFFFF" weight="bold" />
                  </View>
                )}
              </View>
              <Text style={styles.strategyDesc}>
                Hệ thống xác nhận ngay lập tức khi khách đặt ghế, giúp chuyến nhanh chóng được lấp đầy chỗ.
              </Text>
            </View>
          </Pressable>

          {/* Strategy Option 2: DRIVER_APPROVAL */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setStrategy('DRIVER_APPROVAL');
            }}
            style={[
              styles.strategyCard,
              strategy === 'DRIVER_APPROVAL' && styles.strategyCardActive,
              { marginTop: Spacing.sm },
            ]}
          >
            <View
              style={[
                styles.strategyIconBox,
                strategy === 'DRIVER_APPROVAL' && styles.strategyIconBoxActive,
              ]}
            >
              <UserCheck
                size={22}
                color={strategy === 'DRIVER_APPROVAL' ? '#FFFFFF' : Colors.warning.dark}
                weight="fill"
              />
            </View>
            <View style={styles.strategyContent}>
              <View style={styles.strategyTitleRow}>
                <Text style={styles.strategyTitle}>Duyệt từng yêu cầu (Driver Approval)</Text>
                {strategy === 'DRIVER_APPROVAL' && (
                  <View style={styles.checkBadge}>
                    <Check size={12} color="#FFFFFF" weight="bold" />
                  </View>
                )}
              </View>
              <Text style={styles.strategyDesc}>
                Bạn sẽ xem thông tin đánh giá và điểm đón trả của khách trước khi bấm Đồng ý hoặc Từ chối.
              </Text>
            </View>
          </Pressable>
        </Animated.View>

        {/* ─── Amenities & Notes ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(300)} style={styles.card}>
          <Text style={styles.cardHeader}>5. Tiện ích & Ghi chú</Text>

          <View style={styles.amenitiesRow}>
            {AMENITIES.map((am) => {
              const IconComp = am.icon;
              const isSelected = selectedAmenities.includes(am.id);
              return (
                <Pressable
                  key={am.id}
                  onPress={() => toggleAmenity(am.id)}
                  style={[
                    styles.amenityChip,
                    isSelected && styles.amenityChipActive,
                  ]}
                >
                  <IconComp
                    size={16}
                    color={isSelected ? BRAND_COLOR : Colors.neutral[600]}
                    weight={isSelected ? 'fill' : 'regular'}
                  />
                  <Text
                    style={[
                      styles.amenityText,
                      isSelected && styles.amenityTextActive,
                    ]}
                  >
                    {am.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.inputLabel, { marginTop: Spacing.md }]}>Ghi chú cho hành khách</Text>
          <TextInput
            style={[styles.textInput, styles.notesInput]}
            multiline
            numberOfLines={3}
            value={notes}
            onChangeText={setNotes}
            placeholder="Ví dụ: Xe đón tận nơi quận 1, chạy cao tốc không dừng đỗ linh tinh..."
            placeholderTextColor={Colors.neutral[400]}
          />
        </Animated.View>

        {/* ─── Revenue Calculation Summary ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(350)} style={styles.summaryCard}>
          <Text style={styles.summaryTitle}>Dự tính thu nhập chuyến xe</Text>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>
              Tổng tiền thu từ khách ({seats} ghế × {numericPrice.toLocaleString('vi-VN')}đ)
            </Text>
            <Text style={styles.summaryValue}>{totalGross.toLocaleString('vi-VN')} đ</Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Phí nền tảng SmartRide (10%)</Text>
            <Text style={[styles.summaryValue, { color: Colors.error.main }]}>
              -{platformFee.toLocaleString('vi-VN')} đ
            </Text>
          </View>

          <View style={styles.summaryDivider} />

          <View style={styles.summaryRowHighlight}>
            <View>
              <Text style={styles.netEarningsTitle}>Thực nhận của tài xế</Text>
              <Text style={styles.netEarningsSub}>Tự động chuyển vào Ví sau khi hoàn thành</Text>
            </View>
            <Text style={styles.netEarningsValue}>{driverNet.toLocaleString('vi-VN')} đ</Text>
          </View>
        </Animated.View>

        {/* ─── Submit Button ─── */}
        <Animated.View entering={FadeInDown.duration(400).delay(400)}>
          <Pressable
            onPress={handleSubmit}
            disabled={isSubmitting}
            style={({ pressed }) => [
              styles.submitButton,
              pressed && styles.submitButtonPressed,
              isSubmitting && styles.submitButtonDisabled,
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.submitButtonText}>Đăng chuyến xe ngay</Text>
                <ArrowRight size={18} color="#FFFFFF" weight="bold" />
              </>
            )}
          </Pressable>
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAF9',
  },
  headerGradient: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.base,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize['2xl'],
    color: Colors.neutral[900],
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.sm,
    color: Colors.neutral[600],
    marginTop: 2,
  },
  badgeWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.primary[100],
  },
  badgeText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.primary[700],
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    gap: Spacing.base,
  },
  sectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[700],
    marginBottom: Spacing.sm,
  },
  popularRoutesRow: {
    gap: Spacing.sm,
  },
  popularRouteChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  popularRouteChipActive: {
    backgroundColor: Colors.primary[50],
    borderColor: BRAND_COLOR,
  },
  popularRouteText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  popularRouteTextActive: {
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg, // 16px natural radius
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.sm,
  },
  cardHeader: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.base,
    color: Colors.neutral[900],
    marginBottom: Spacing.md,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  inputLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  textInput: {
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontFamily: FontFamily.medium,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  detailInput: {
    backgroundColor: '#FFFFFF',
    fontSize: FontSize.xs,
  },
  routeDividerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: Spacing.sm,
    position: 'relative',
  },
  routeDashedLine: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    height: 1,
    backgroundColor: Colors.neutral[200],
  },
  routeSwapIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.primary[50],
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.primary[200],
    zIndex: 1,
  },
  dateRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  dateChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  dateChipActive: {
    backgroundColor: BRAND_COLOR,
    borderColor: BRAND_COLOR,
  },
  dateChipText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  dateChipTextActive: {
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  timeSlotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: 6,
  },
  timeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  timeChipActive: {
    backgroundColor: Colors.primary[50],
    borderColor: BRAND_COLOR,
  },
  timeChipText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  timeChipTextActive: {
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepperTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  stepperSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  stepperBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.neutral[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    opacity: 0.4,
  },
  stepperValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.lg,
    color: Colors.neutral[900],
    minWidth: 20,
    textAlign: 'center',
  },
  cardInnerDivider: {
    height: 1,
    backgroundColor: Colors.neutral[100],
    marginVertical: Spacing.md,
  },
  priceInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    height: 48,
    marginTop: 6,
    gap: Spacing.sm,
  },
  priceInput: {
    flex: 1,
    fontFamily: FontFamily.bold,
    fontSize: FontSize.lg,
    color: Colors.neutral[900],
  },
  currencySuffix: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.sm,
    color: Colors.neutral[500],
  },
  strategySub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginBottom: Spacing.md,
  },
  strategyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.neutral[50],
    borderWidth: 1.5,
    borderColor: Colors.neutral[200],
  },
  strategyCardActive: {
    backgroundColor: Colors.primary[50],
    borderColor: BRAND_COLOR,
  },
  strategyIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primary[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  strategyIconBoxActive: {
    backgroundColor: BRAND_COLOR,
  },
  strategyContent: {
    flex: 1,
  },
  strategyTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  strategyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  checkBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: BRAND_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strategyDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
    lineHeight: 18,
  },
  amenitiesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  amenityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: Colors.neutral[50],
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  amenityChipActive: {
    backgroundColor: Colors.primary[50],
    borderColor: BRAND_COLOR,
  },
  amenityText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  amenityTextActive: {
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
  },
  notesInput: {
    height: 72,
    textAlignVertical: 'top',
    paddingTop: 10,
    marginTop: 6,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    ...Shadows.sm,
  },
  summaryTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.base,
    color: Colors.neutral[900],
    marginBottom: Spacing.md,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  summaryLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
    flex: 1,
  },
  summaryValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.neutral[900],
  },
  summaryDivider: {
    height: 1,
    backgroundColor: Colors.neutral[200],
    marginVertical: Spacing.sm,
  },
  summaryRowHighlight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  netEarningsTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: Colors.neutral[900],
  },
  netEarningsSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  netEarningsValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.lg,
    color: BRAND_COLOR,
  },
  submitButton: {
    backgroundColor: BRAND_COLOR,
    height: 52,
    borderRadius: Radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    ...Shadows.md,
  },
  submitButtonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.base,
    color: '#FFFFFF',
  },
});
