/**
 * SmartRide — Step3ZoneGrab Component (Bước 3/5: Phạm vi đón & trả khách)
 *
 * Thiết kế đồng bộ chuẩn Grab/Be cùng Step1LocationGrab:
 * - Bản đồ 2D toàn màn hình tối đa diện tích hiển thị vùng phục vụ
 * - Chia làm 2 bước nhỏ tuần tự rõ ràng (không có chế độ "Cả hai"):
 *   + 1/2 · Phạm vi đón khách (vùng xanh lá quanh Điểm xuất phát)
 *   + 2/2 · Phạm vi trả khách (vùng đỏ quanh Điểm đến)
 * - Không hiển thị thuật ngữ kỹ thuật nội bộ (Mapbox, Isochrone, T_A, T_B)
 * - Bottom Sheet gọn gàng, ôm khít nội dung: 3 mốc nhanh (10p, 15p, 20p) + nút icon nhập tuỳ chỉnh (5–60 phút)
 */

import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  NavigationArrow,
  MapPin,
  PencilSimple,
  Minus,
  Plus,
  X,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Colors,
  BRAND_COLOR,
  TEXT_PRIMARY,
  TEXT_SECONDARY,
  BORDER_COLOR,
} from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Shadows } from '@/constants/shadows';
import { VIETMAP_CONFIG } from '@/constants/config';
import {
  SmartMapView,
  SmartMapViewRefHandle,
  MarkerPoint,
  MapPolygon,
} from '@/components/map/SmartMapView';

const QUICK_MINUTE_OPTIONS = [10, 15, 20] as const;
const MIN_MINUTES = 5;
const MAX_MINUTES = 60;

export interface Step3ZoneGrabProps {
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
  fallbackCircleGenerator: (center: { lat: number; lng: number }, minutes: number) => any;
  onBack: () => void;
  onNext: () => void;
}

function getZoomForMinutes(minutes: number): number {
  if (minutes <= 10) return 12.6;
  if (minutes <= 15) return 12.1;
  if (minutes <= 25) return 11.4;
  if (minutes <= 40) return 10.8;
  return 10.2;
}

export const Step3ZoneGrab: React.FC<Step3ZoneGrabProps> = ({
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
  fallbackCircleGenerator,
  onBack,
  onNext,
}) => {
  const insets = useSafeAreaInsets();
  const mapRef = useRef<SmartMapViewRefHandle>(null);

  // 2 bước nhỏ tuần tự: 'pickup' (1/2) -> 'dropoff' (2/2)
  const [subStep, setSubStep] = useState<'pickup' | 'dropoff'>('pickup');
  const [customModalVisible, setCustomModalVisible] = useState(false);
  const [customInputText, setCustomInputText] = useState('');
  const [customInputError, setCustomInputError] = useState<string | null>(null);

  const isPickup = subStep === 'pickup';
  const activeMin = isPickup ? pickupMin : dropoffMin;
  const activeLoading = isPickup ? pickupLoading : dropoffLoading;
  const activeCoords = isPickup ? originCoords : destCoords;
  const activeColor = isPickup ? '#00B37D' : '#EF4444';
  const activeSoftBg = isPickup ? '#ECFDF5' : '#FEF2F2';
  const activeApproxKm = Math.max(1, Math.round((activeMin * 35) / 60));
  const isCustomActive = !QUICK_MINUTE_OPTIONS.includes(activeMin as any);

  // Đa giác hiện tại (ưu tiên đa giác đường thực tế, fallback vòng tròn ước lượng khi mất mạng)
  const effectiveActiveGeoJson = useMemo(() => {
    const raw = isPickup ? pickupGeoJson : dropoffGeoJson;
    if (raw && Array.isArray(raw.features) && raw.features.length > 0) {
      return raw;
    }
    if (activeCoords.lat && activeCoords.lng && activeMin > 0) {
      return fallbackCircleGenerator(activeCoords, activeMin);
    }
    return null;
  }, [isPickup, pickupGeoJson, dropoffGeoJson, activeCoords, activeMin, fallbackCircleGenerator]);

  // Chỉ hiển thị 1 vùng phục vụ tương ứng với bước nhỏ hiện tại
  const mapPolygons: MapPolygon[] = useMemo(() => {
    if (!effectiveActiveGeoJson) return [];
    return [
      {
        id: isPickup ? 'pickup_zone_active' : 'dropoff_zone_active',
        geoJson: effectiveActiveGeoJson,
        fillColor: activeColor,
        fillOpacity: 0.22,
        strokeColor: activeColor,
        strokeWidth: 2.2,
      },
    ];
  }, [effectiveActiveGeoJson, isPickup, activeColor]);

  // Chỉ hiển thị 1 marker tâm tương ứng
  const mapMarkers: MarkerPoint[] = useMemo(() => {
    if (!activeCoords.lat || !activeCoords.lng) return [];
    return [
      {
        id: isPickup ? 'origin_zone_pin' : 'dest_zone_pin',
        lat: activeCoords.lat,
        lng: activeCoords.lng,
        title: isPickup ? 'Điểm xuất phát' : 'Điểm đến',
        type: isPickup ? 'origin' : 'destination',
        color: activeColor,
      },
    ];
  }, [activeCoords, isPickup, activeColor]);

  const initialCenter: [number, number] = useMemo(() => {
    if (originCoords.lng && originCoords.lat) {
      return [originCoords.lng, originCoords.lat];
    }
    return [106.7009, 10.7769];
  }, [originCoords.lng, originCoords.lat]);

  // Tự động di chuyển & căn zoom bản đồ mỗi khi đổi bước 1/2 <-> 2/2 hoặc đổi số phút
  useEffect(() => {
    if (!activeCoords.lat || !activeCoords.lng) return;
    const zoom = getZoomForMinutes(activeMin);
    const timer = setTimeout(() => {
      mapRef.current?.flyTo([activeCoords.lng, activeCoords.lat], zoom, 600);
    }, 150);
    return () => clearTimeout(timer);
  }, [subStep, activeMin, activeCoords.lat, activeCoords.lng]);

  const handleRecenter = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (activeCoords.lat && activeCoords.lng) {
      mapRef.current?.flyTo([activeCoords.lng, activeCoords.lat], getZoomForMinutes(activeMin), 500);
    }
  };

  const handleSelectMinutes = (val: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (isPickup) {
      onPickupChange(val);
    } else {
      onDropoffChange(val);
    }
  };

  const openCustomModal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCustomInputText(String(activeMin));
    setCustomInputError(null);
    setCustomModalVisible(true);
  };

  const handleApplyCustomMinutes = () => {
    const parsed = parseInt(customInputText.replace(/\D/g, ''), 10);
    if (isNaN(parsed) || parsed < MIN_MINUTES || parsed > MAX_MINUTES) {
      setCustomInputError(`Vui lòng nhập từ ${MIN_MINUTES} đến ${MAX_MINUTES} phút`);
      return;
    }
    handleSelectMinutes(parsed);
    setCustomModalVisible(false);
  };

  const adjustCustomModalValue = (delta: number) => {
    Haptics.selectionAsync();
    const cur = parseInt(customInputText.replace(/\D/g, ''), 10) || activeMin;
    const next = Math.max(MIN_MINUTES, Math.min(MAX_MINUTES, cur + delta));
    setCustomInputText(String(next));
    setCustomInputError(null);
  };

  const handleTopOrFooterBack = () => {
    Haptics.selectionAsync();
    if (!isPickup) {
      setSubStep('pickup');
    } else {
      onBack();
    }
  };

  const handlePrimaryNext = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (isPickup) {
      setSubStep('dropoff');
    } else {
      onNext();
    }
  };

  const bottomSafe = Math.max(insets.bottom, 12);
  const sheetHeight = 204 + bottomSafe;

  return (
    <View style={styles.container}>
      {/* ─── 1. BẢN ĐỒ 2D TOÀN MÀN HÌNH ─── */}
      <View style={[styles.mapWrapper, { marginBottom: sheetHeight - 16 }]}>
        <SmartMapView
          ref={mapRef}
          styleURL={VIETMAP_CONFIG.STYLE_URL}
          initialCenter={initialCenter}
          initialZoom={getZoomForMinutes(pickupMin)}
          polygons={mapPolygons}
          markers={mapMarkers}
        />

        {/* Nút định vị lại tâm vùng phục vụ ở góc phải dưới bản đồ */}
        <TouchableOpacity
          style={styles.recenterBtn}
          onPress={handleRecenter}
          activeOpacity={0.85}
        >
          <Ionicons name="locate" size={20} color={activeColor} />
        </TouchableOpacity>
      </View>

      {/* ─── 2. THANH ĐIỀU HƯỚNG NỔI GỌN NHẸ PHÍA TRÊN (ĐỒNG BỘ BƯỚC 1) ─── */}
      <View style={styles.topBar} pointerEvents="box-none">
        <TouchableOpacity
          style={styles.backCircleBtn}
          onPress={handleTopOrFooterBack}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={20} color={TEXT_PRIMARY} />
        </TouchableOpacity>

        <View style={styles.stepPill}>
          <View style={[styles.stepPillDot, { backgroundColor: activeColor }]} />
          <Text style={styles.stepPillText}>
            {isPickup ? '1/2 · Phạm vi đón khách' : '2/2 · Phạm vi trả khách'}
          </Text>
        </View>

        <View style={{ width: 40 }} />
      </View>

      {/* ─── 3. BOTTOM SHEET GỌN GÀNG, ÔM KHÍT NỘI DUNG ─── */}
      <View style={[styles.bottomSheet, { height: sheetHeight, paddingBottom: bottomSafe }]}>
        <View style={styles.handleWrap}>
          <View style={styles.handleBar} />
        </View>

        {/* Header thông tin phạm vi hiện tại */}
        <View style={styles.sheetHeaderRow}>
          <View style={[styles.iconBadge, { backgroundColor: activeSoftBg }]}>
            {isPickup ? (
              <NavigationArrow size={19} color={activeColor} weight="fill" />
            ) : (
              <MapPin size={19} color={activeColor} weight="fill" />
            )}
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.sheetTitle}>
              {isPickup ? 'Thời gian đón tối đa' : 'Thời gian trả tối đa'}
            </Text>
            <Text style={styles.sheetSubtitle} numberOfLines={1}>
              Bán kính ~{activeApproxKm} km quanh {isPickup ? 'điểm xuất phát' : 'điểm đến'}
            </Text>
          </View>

          <View style={[styles.valueBadge, { backgroundColor: activeSoftBg }]}>
            {activeLoading ? (
              <ActivityIndicator size="small" color={activeColor} />
            ) : (
              <Text style={[styles.valueBadgeText, { color: activeColor }]}>
                {activeMin} phút
              </Text>
            )}
          </View>
        </View>

        {/* Hàng 3 option nhanh + 1 icon nhập phạm vi tuỳ chỉnh */}
        <View style={styles.optionsRow}>
          {QUICK_MINUTE_OPTIONS.map((val) => {
            const isSelected = activeMin === val;
            return (
              <Pressable
                key={val}
                onPress={() => handleSelectMinutes(val)}
                style={[
                  styles.optionChip,
                  isSelected && {
                    borderColor: activeColor,
                    backgroundColor: activeSoftBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.optionChipText,
                    isSelected && { color: activeColor, fontFamily: FontFamily.bold },
                  ]}
                >
                  {val} phút
                </Text>
              </Pressable>
            );
          })}

          {/* Nút icon nhập phạm vi tuỳ chỉnh */}
          <Pressable
            onPress={openCustomModal}
            style={[
              styles.customIconBtn,
              isCustomActive
                ? { backgroundColor: activeColor, borderColor: activeColor }
                : { borderColor: activeColor, backgroundColor: activeSoftBg },
            ]}
            accessibilityLabel="Nhập phạm vi tuỳ chỉnh"
          >
            <PencilSimple
              size={20}
              color={isCustomActive ? '#FFFFFF' : activeColor}
              weight="bold"
            />
          </Pressable>
        </View>

        {/* Nút điều hướng đáy */}
        <View style={styles.actionRow}>
          {!isPickup && (
            <TouchableOpacity
              style={styles.secondaryActionBtn}
              onPress={handleTopOrFooterBack}
              activeOpacity={0.8}
            >
              <Ionicons name="arrow-back" size={16} color="#374151" />
              <Text style={styles.secondaryActionText}>Sửa</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.primaryActionBtn}
            onPress={handlePrimaryNext}
            activeOpacity={0.88}
          >
            <Text style={styles.primaryActionText}>
              {isPickup ? 'Xác nhận & Tiếp tục' : 'Tiếp tục cấu hình'}
            </Text>
            <Ionicons
              name="arrow-forward"
              size={18}
              color="#FFFFFF"
              style={{ marginLeft: 6 }}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* ─── 4. MODAL NHẬP PHẠM VI TUỲ CHỈNH (5–60 PHÚT) ─── */}
      <Modal
        visible={customModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCustomModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {isPickup ? 'Nhập phạm vi đón khách' : 'Nhập phạm vi trả khách'}
              </Text>
              <TouchableOpacity
                onPress={() => setCustomModalVisible(false)}
                style={styles.modalCloseBtn}
                hitSlop={8}
              >
                <X size={18} color={TEXT_SECONDARY} weight="bold" />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalHint}>
              Nhập thời gian lái xe tối đa từ {MIN_MINUTES} đến {MAX_MINUTES} phút
            </Text>

            <View style={styles.modalInputRow}>
              <TouchableOpacity
                style={styles.modalStepBtn}
                onPress={() => adjustCustomModalValue(-5)}
                activeOpacity={0.75}
              >
                <Minus size={18} color={TEXT_PRIMARY} weight="bold" />
              </TouchableOpacity>

              <View
                style={[
                  styles.modalInputWrap,
                  customInputError && { borderColor: Colors.error.main },
                ]}
              >
                <TextInput
                  style={styles.modalTextInput}
                  value={customInputText}
                  onChangeText={(t) => {
                    setCustomInputText(t.replace(/\D/g, '').slice(0, 2));
                    setCustomInputError(null);
                  }}
                  keyboardType="number-pad"
                  maxLength={2}
                  autoFocus
                  selectTextOnFocus
                />
                <Text style={styles.modalUnitText}>phút</Text>
              </View>

              <TouchableOpacity
                style={styles.modalStepBtn}
                onPress={() => adjustCustomModalValue(5)}
                activeOpacity={0.75}
              >
                <Plus size={18} color={TEXT_PRIMARY} weight="bold" />
              </TouchableOpacity>
            </View>

            {customInputError ? (
              <Text style={styles.modalErrorText}>{customInputError}</Text>
            ) : (
              <Text style={styles.modalApproxText}>
                Bán kính tương đương: ~
                {Math.max(
                  1,
                  Math.round(
                    ((parseInt(customInputText || '0', 10) || activeMin) * 35) / 60,
                  ),
                )}{' '}
                km
              </Text>
            )}

            <TouchableOpacity
              style={[styles.modalApplyBtn, { backgroundColor: BRAND_COLOR }]}
              onPress={handleApplyCustomMinutes}
              activeOpacity={0.88}
            >
              <Text style={styles.modalApplyText}>Áp dụng</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#F9FAFB',
  },
  mapWrapper: {
    flex: 1,
    position: 'relative',
  },
  recenterBtn: {
    position: 'absolute',
    right: 14,
    bottom: 24,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.md,
    zIndex: 10,
  },
  topBar: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 20,
  },
  backCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.md,
  },
  stepPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 22,
    gap: 8,
    ...Shadows.md,
  },
  stepPillDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  stepPillText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: TEXT_PRIMARY,
  },
  bottomSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    ...Shadows.lg,
    zIndex: 30,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 10,
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 14,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: TEXT_PRIMARY,
  },
  sheetSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: TEXT_SECONDARY,
    marginTop: 2,
  },
  valueBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    minWidth: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
  },
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  optionChip: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: BORDER_COLOR,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionChipText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: TEXT_SECONDARY,
  },
  customIconBtn: {
    width: 46,
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 16,
    height: 46,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  secondaryActionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  primaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    borderRadius: 13,
    backgroundColor: BRAND_COLOR,
    ...Shadows.sm,
  },
  primaryActionText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  // ── Custom Minutes Modal ──
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    ...Shadows.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  modalTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: TEXT_PRIMARY,
  },
  modalCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHint: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: TEXT_SECONDARY,
    marginBottom: 16,
  },
  modalInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 10,
  },
  modalStepBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: BRAND_COLOR,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 50,
    minWidth: 120,
    gap: 6,
  },
  modalTextInput: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: TEXT_PRIMARY,
    textAlign: 'center',
    minWidth: 42,
    paddingVertical: 0,
  },
  modalUnitText: {
    fontFamily: FontFamily.medium,
    fontSize: 14,
    color: TEXT_SECONDARY,
  },
  modalApproxText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: BRAND_COLOR,
    textAlign: 'center',
    marginBottom: 16,
  },
  modalErrorText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.error.main,
    textAlign: 'center',
    marginBottom: 16,
  },
  modalApplyBtn: {
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalApplyText: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
});
