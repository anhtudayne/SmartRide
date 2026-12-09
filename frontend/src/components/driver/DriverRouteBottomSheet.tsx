/**
 * SmartRide — Driver Route Bottom Sheet (Artifact 4 UI/UX Refactor)
 *
 * Giao diện chuyên dụng cho Tài xế chạy thực tế — Tách biệt 100% khỏi công cụ Test Simulator:
 * - 2 nấc chiều cao tinh gọn (PanResponder + Animated):
 *   + Nấc 0 (Thu gọn ~114px + safeBottom): Mở rộng >74% không gian bản đồ khi chạy đường dài.
 *   + Nấc 1 (Tiêu chuẩn): Vừa khít StopActionCard + thanh mở Popup Thứ tự đón/trả + cụm nút SOS / Báo trễ / Kết thúc (không cắt mép).
 * - Báo chiều cao thực tế qua `onSheetHeightChange` để `DriverMapView` neo động các nút điều khiển ngay trên mép Sheet.
 * - Tích hợp thanh bấm 1 chạm mở Popup Modal Danh sách thứ tự đón/trả (`onOpenItineraryPopup`).
 * - Bỏ nút đỏ "Thoát" gây hiểu nhầm (đã đưa nút Quay lại `←` lên góc trái Top HUD).
 */

import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  Animated,
  PanResponder,
  Dimensions,
} from 'react-native';
import {
  CaretDown,
  CaretUp,
  CheckCircle,
  ShieldWarning,
  Clock,
  ListNumbers,
  CaretRight,
  Phone,
  ChatCircle,
  MapPin,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { FontFamily } from '@/constants/typography';
import { Shadows } from '@/constants/shadows';
import { StopActionCard } from './StopActionCard';
import type { DriverRouteStop } from '@/services/driverService';
import { parseEnRouteAddress, sanitizePersonName } from '@/utils/enRouteHelper';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

type SnapLevel = 0 | 1; // 0: Thu gọn tối đa cho bản đồ, 1: Đầy đủ thẻ tác vụ + thanh đáy

interface DriverRouteBottomSheetProps {
  bottomInset: number;
  routeStops: DriverRouteStop[];
  nextStop: DriverRouteStop | null;
  clusteredCount: number;
  etaLabel: string;
  distanceToNextMeters?: number;
  durationToNextSec?: number;
  isSubmitting: boolean;
  /** Yêu cầu từ bên ngoài đóng/mở Sheet theo vòng đời chặng (vd. Simulator tới trạm tự mở Nấc 1, sang chặng mới thu về Nấc 0) */
  externalSnapRequest?: { level: SnapLevel; seq: number } | null;
  onSheetHeightChange?: (height: number) => void;
  onOpenItineraryPopup: () => void;
  // Business actions
  onMarkArrived: (stop: DriverRouteStop) => void;
  onConfirmCompleted: (stop: DriverRouteStop) => void;
  onPromptNoShow: (stop: DriverRouteStop) => void;
  onCallPassenger: (phone?: string, name?: string) => void;
  onChatPassenger: (name?: string, bookingId?: number, phone?: string) => void;
  onOpenExternalMap: (stop: DriverRouteStop) => void;
  onPressSOS: () => void;
  onPressBroadcastDelay: () => void;
  onPressCompleteTrip: () => void;
}

export const DriverRouteBottomSheet = React.memo(
  function DriverRouteBottomSheet({
    bottomInset,
    routeStops,
    nextStop,
    clusteredCount,
    etaLabel,
    distanceToNextMeters = 0,
    durationToNextSec = 0,
    isSubmitting,
    externalSnapRequest,
    onSheetHeightChange,
    onOpenItineraryPopup,
    onMarkArrived,
    onConfirmCompleted,
    onPromptNoShow,
    onCallPassenger,
    onChatPassenger,
    onOpenExternalMap,
    onPressSOS,
    onPressBroadcastDelay,
    onPressCompleteTrip,
  }: DriverRouteBottomSheetProps) {
    const safeBottom = Math.max(bottomInset, 14);
    // Chuẩn Grab / Be: Mặc định mở ở Nấc 0 siêu gọn (~172px + safeBottom) để bản đồ chiếm ~65% màn hình!
    // Kéo lên Nấc 1 (~418px + safeBottom, tối đa 52% màn hình) để thao tác Báo đã đến, No-Show, SOS, Báo trễ, Kết thúc.
    const snapHeights = useMemo<[number, number]>(
      () => [
        172 + safeBottom,
        Math.min(Math.round(SCREEN_HEIGHT * 0.52), 424 + safeBottom),
      ],
      [safeBottom],
    );

    const [snapLevel, setSnapLevel] = useState<SnapLevel>(0);
    const snapLevelRef = useRef<SnapLevel>(0);
    const animatedHeight = useRef(new Animated.Value(snapHeights[0])).current;

    useEffect(() => {
      onSheetHeightChange?.(snapHeights[snapLevelRef.current]);
    }, [snapHeights, onSheetHeightChange]);

    const snapToLevel = useCallback(
      (level: SnapLevel) => {
        const targetH = snapHeights[level];
        snapLevelRef.current = level;
        setSnapLevel(level);
        onSheetHeightChange?.(targetH);

        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

        Animated.spring(animatedHeight, {
          toValue: targetH,
          useNativeDriver: false,
          friction: 9,
          tension: 72,
        }).start();
      },
      [animatedHeight, snapHeights, onSheetHeightChange],
    );

    const panResponder = useRef(
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gestureState) =>
          Math.abs(gestureState.dy) > 6,
        onPanResponderMove: (_, gestureState) => {
          const baseH = snapHeights[snapLevelRef.current];
          const nextH = baseH - gestureState.dy;
          const minH = snapHeights[0] - 20;
          const maxH = snapHeights[1] + 24;
          if (nextH >= minH && nextH <= maxH) {
            animatedHeight.setValue(nextH);
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          const curLevel = snapLevelRef.current;
          if (gestureState.dy < -36 || gestureState.vy < -0.35) {
            snapToLevel(1);
          } else if (gestureState.dy > 36 || gestureState.vy > 0.35) {
            snapToLevel(0);
          } else {
            snapToLevel(curLevel);
          }
        },
      }),
    ).current;

    const remainingMinutes = useMemo(() => {
      if (durationToNextSec > 0) {
        return Math.max(1, Math.round(durationToNextSec / 60));
      }
      if (distanceToNextMeters > 0) {
        return Math.max(1, Math.round(distanceToNextMeters / 1000 / 0.7));
      }
      return 1;
    }, [durationToNextSec, distanceToNextMeters]);

    const distanceKmLabel = useMemo(() => {
      if (!Number.isFinite(distanceToNextMeters) || distanceToNextMeters <= 0) {
        return '0.0 km';
      }
      if (distanceToNextMeters < 1000) {
        return `${Math.max(10, Math.round(distanceToNextMeters / 10) * 10)} m`;
      }
      return `${(distanceToNextMeters / 1000).toFixed(1)} km`;
    }, [distanceToNextMeters]);

    const completedCount = useMemo(
      () =>
        routeStops.filter(
          (s) => s.status === 'COMPLETED' || s.status === 'SKIPPED',
        ).length,
      [routeStops],
    );

    const allPassengerStopsDone = useMemo(
      () =>
        !routeStops.some(
          (s) =>
            (s.stopType === 'PICKUP' || s.stopType === 'DROPOFF') &&
            s.status !== 'COMPLETED' &&
            s.status !== 'SKIPPED',
        ),
      [routeStops],
    );

    const roleTheme = useMemo(() => {
      if (!nextStop) {
        return { bg: '#ECFDF5', text: '#059669', label: 'Hoàn tất' };
      }
      const cleanName = sanitizePersonName(nextStop.passengerName, 'Khách');
      if (nextStop.phase === 'ROUTE') {
        return {
          bg: '#F0F9FF',
          text: '#0284C7',
          label:
            nextStop.stopType === 'PICKUP'
              ? `Đón dọc tuyến: ${cleanName}`
              : `Trả dọc tuyến: ${cleanName}`,
        };
      }
      if (nextStop.stopType === 'PICKUP') {
        return { bg: '#ECFDF5', text: '#059669', label: `Đón: ${cleanName}` };
      }
      if (nextStop.stopType === 'DROPOFF') {
        return { bg: '#FFF7ED', text: '#EA580C', label: `Trả: ${cleanName}` };
      }
      return { bg: '#EEF2FF', text: '#4F46E5', label: 'Bến đích' };
    }, [nextStop]);

    const compactParsedAddress = useMemo(() => {
      if (!nextStop) return null;
      return parseEnRouteAddress(nextStop.address, {
        mode: nextStop.phase === 'ROUTE' ? 'EN_ROUTE' : 'DOOR_TO_DOOR',
        forDriver: true,
      });
    }, [nextStop]);

    const compactCleanName = useMemo(
      () => sanitizePersonName(nextStop?.passengerName, 'Hành khách'),
      [nextStop?.passengerName],
    );

    // Tự động mở Nấc 1 khi đã xong hết trạm (hiện nút Kết thúc chuyến) hoặc khi vừa chuyển sang ARRIVED
    useEffect(() => {
      if (!nextStop || nextStop.status === 'ARRIVED') {
        if (snapLevelRef.current !== 1) {
          snapToLevel(1);
        }
      }
    }, [nextStop?.id, nextStop?.status, snapToLevel]);

    // Phản hồi yêu cầu đóng/mở chủ động (vd. Simulator chạy tới đích chặng -> mở Nấc 1 chọn Đón/Trễ/No-Show; sang chặng mới -> thu Nấc 0)
    useEffect(() => {
      if (!externalSnapRequest) return;
      if (snapLevelRef.current !== externalSnapRequest.level) {
        snapToLevel(externalSnapRequest.level);
      }
    }, [externalSnapRequest, snapToLevel]);

    return (
      <Animated.View
        style={[
          styles.bottomSheet,
          {
            height: animatedHeight,
            paddingBottom: safeBottom,
          },
        ]}
      >
        {/* ─── 1. Vùng Handle Kéo Thả & Thanh Tóm Tắt Chặng Hiện Tại ─── */}
        <View {...panResponder.panHandlers} style={styles.dragHeaderZone}>
          <View style={styles.dragHandle} />

          <View style={styles.summaryBar}>
            <Pressable
              onPress={() => snapToLevel(snapLevel === 0 ? 1 : 0)}
              style={styles.metricsCol}
            >
              <View style={styles.minutesRow}>
                <Text style={styles.minutesText}>
                  {nextStop ? `${remainingMinutes} phút` : 'Hoàn tất'}
                </Text>
                <View
                  style={[styles.roleBadge, { backgroundColor: roleTheme.bg }]}
                >
                  <Text
                    style={[styles.roleBadgeText, { color: roleTheme.text }]}
                    numberOfLines={1}
                  >
                    {roleTheme.label}
                  </Text>
                </View>
              </View>

              <Text style={styles.subMetricsText} numberOfLines={1}>
                {nextStop
                  ? `${distanceKmLabel} • ETA ${etaLabel} • Đã qua ${completedCount}/${routeStops.length} trạm`
                  : `Đã hoàn tất toàn bộ ${routeStops.length} điểm dừng`}
              </Text>
            </Pressable>

            {/* Nút mở Popup Danh sách thứ tự đón/trả ngay trên thanh đầu Sheet */}
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                onOpenItineraryPopup();
              }}
              style={styles.itineraryChipBtn}
            >
              <ListNumbers size={16} color="#0084D6" weight="bold" />
              <Text style={styles.itineraryChipText}>
                {completedCount}/{routeStops.length}
              </Text>
            </Pressable>

            {/* Nút thu gọn / mở rộng Sheet */}
            <Pressable
              onPress={() => snapToLevel(snapLevel === 0 ? 1 : 0)}
              style={styles.toggleChevronBtn}
              hitSlop={6}
            >
              {snapLevel === 1 ? (
                <CaretDown size={18} color="#475569" weight="bold" />
              ) : (
                <CaretUp size={18} color="#475569" weight="bold" />
              )}
            </Pressable>
          </View>
        </View>

        {/* ─── 2a. Thanh thao tác nhanh kiểu Grab / Be khi ở Nấc 0 (Mở rộng tối đa diện tích bản đồ) ─── */}
        {snapLevel === 0 && (
          <View style={styles.compactDriveBody}>
            {nextStop ? (
              <>
                <View style={styles.compactAddressRow}>
                  <MapPin size={14} color={roleTheme.text} weight="fill" />
                  <Text style={styles.compactAddressText} numberOfLines={1}>
                    {compactParsedAddress?.cleanAddress || nextStop.address}
                  </Text>
                  {nextStop.passengerPhone && nextStop.stopType !== 'DESTINATION' && (
                    <View style={styles.compactCommBtns}>
                      <Pressable
                        onPress={() =>
                          onCallPassenger(nextStop.passengerPhone, compactCleanName)
                        }
                        style={styles.compactMiniBtn}
                        hitSlop={4}
                      >
                        <Phone size={14} color="#059669" weight="bold" />
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          onChatPassenger(
                            compactCleanName,
                            nextStop.bookingId ? Number(nextStop.bookingId) : undefined,
                            nextStop.passengerPhone,
                          )
                        }
                        style={styles.compactMiniBtn}
                        hitSlop={4}
                      >
                        <ChatCircle size={14} color="#0284C7" weight="bold" />
                      </Pressable>
                    </View>
                  )}
                </View>

                <Pressable
                  disabled={isSubmitting}
                  onPress={() => onConfirmCompleted(nextStop)}
                  style={[
                    styles.compactPrimaryBtn,
                    isSubmitting && { opacity: 0.7 },
                  ]}
                >
                  <CheckCircle size={17} color="#FFFFFF" weight="bold" />
                  <Text style={styles.compactPrimaryBtnText}>
                    {nextStop.stopType === 'PICKUP'
                      ? 'Xác nhận đã đón khách lên xe'
                      : nextStop.stopType === 'DROPOFF'
                      ? 'Xác nhận đã trả khách tới nơi'
                      : 'Xác nhận đã tới bến đích'}
                  </Text>
                </Pressable>
              </>
            ) : (
              <Pressable
                onPress={onPressCompleteTrip}
                disabled={isSubmitting}
                style={[styles.compactPrimaryBtn, styles.completeTripBtnReady]}
              >
                <CheckCircle size={17} color="#FFFFFF" weight="fill" />
                <Text style={styles.compactPrimaryBtnText}>Kết thúc chuyến</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* ─── 2b. Nội Dung Đầy Đủ Khi Kéo Mở Nấc 1 ─── */}
        {snapLevel >= 1 && (
          <ScrollView
            style={styles.sheetScrollArea}
            contentContainerStyle={styles.sheetScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Thẻ thao tác trạm kế tiếp (S_next) */}
            <StopActionCard
              stop={nextStop}
              clusteredCount={clusteredCount}
              etaLabel={etaLabel}
              isSubmitting={isSubmitting}
              onMarkArrived={onMarkArrived}
              onConfirmCompleted={onConfirmCompleted}
              onPromptNoShow={onPromptNoShow}
              onCallPassenger={onCallPassenger}
              onChatPassenger={onChatPassenger}
              onOpenExternalMap={onOpenExternalMap}
            />

            {/* Thanh bấm mở Popup xem toàn bộ danh sách thứ tự đón/trả */}
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                onOpenItineraryPopup();
              }}
              style={({ pressed }) => [
                styles.itineraryPopupBar,
                pressed && { opacity: 0.85 },
              ]}
            >
              <View style={styles.itineraryPopupLeft}>
                <View style={styles.itineraryPopupIconWrap}>
                  <ListNumbers size={16} color="#0084D6" weight="bold" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itineraryPopupTitle}>
                    Xem danh sách thứ tự đón & trả
                  </Text>
                  <Text style={styles.itineraryPopupSub}>
                    Đã qua {completedCount}/{routeStops.length} điểm dừng theo lộ trình đã chốt
                  </Text>
                </View>
              </View>
              <CaretRight size={16} color="#0084D6" weight="bold" />
            </Pressable>

            {/* Thanh tác vụ an toàn & kết thúc chuyến — luôn hiển thị trọn vẹn không bị cắt mép */}
            <View style={styles.bottomActionsRow}>
              <Pressable onPress={onPressSOS} style={styles.sosBtn}>
                <ShieldWarning size={16} color="#DC2626" weight="fill" />
                <Text style={styles.sosBtnText}>SOS</Text>
              </Pressable>

              <Pressable onPress={onPressBroadcastDelay} style={styles.delayBtn}>
                <Clock size={16} color="#B45309" weight="bold" />
                <Text style={styles.delayBtnText}>Báo trễ</Text>
              </Pressable>

              <Pressable
                onPress={onPressCompleteTrip}
                disabled={isSubmitting}
                style={[
                  styles.completeTripBtn,
                  allPassengerStopsDone && styles.completeTripBtnReady,
                  isSubmitting && { opacity: 0.7 },
                ]}
              >
                <CheckCircle size={16} color="#FFFFFF" weight="fill" />
                <Text style={styles.completeTripBtnText}>Kết thúc chuyến</Text>
              </Pressable>
            </View>
          </ScrollView>
        )}
      </Animated.View>
    );
  },
);

const styles = StyleSheet.create({
  bottomSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: '#E2E8F0',
    ...Shadows.lg,
    elevation: 16,
    zIndex: 35,
  },
  dragHeaderZone: {
    paddingTop: 8,
    paddingBottom: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dragHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    marginBottom: 9,
  },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metricsCol: {
    flex: 1,
    minWidth: 0,
  },
  minutesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  minutesText: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: '#0084D6',
    letterSpacing: -0.4,
  },
  roleBadge: {
    flexShrink: 1,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  roleBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
  },
  subMetricsText: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
  },
  itineraryChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
  },
  itineraryChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#0084D6',
  },
  toggleChevronBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactDriveBody: {
    paddingHorizontal: 14,
    paddingTop: 8,
    gap: 8,
  },
  compactAddressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  compactAddressText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#334155',
  },
  compactCommBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  compactMiniBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#059669',
    paddingVertical: 11,
    borderRadius: 13,
  },
  compactPrimaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },
  sheetScrollArea: {
    flex: 1,
  },
  sheetScrollContent: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 10,
  },
  itineraryPopupBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  itineraryPopupLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  itineraryPopupIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itineraryPopupTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#0369A1',
  },
  itineraryPopupSub: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#475569',
    marginTop: 1,
  },
  bottomActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 2,
  },
  sosBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  sosBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#DC2626',
  },
  delayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  delayBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#B45309',
  },
  completeTripBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#334155',
  },
  completeTripBtnReady: {
    backgroundColor: '#059669',
  },
  completeTripBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
});
