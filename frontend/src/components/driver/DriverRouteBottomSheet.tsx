/**
 * SmartRide — Driver Route Bottom Sheet & Timeline (Sprint 6 Task 6.10b — Google Maps Draggable Sheet)
 *
 * Hỗ trợ kéo lên / kéo xuống mượt mà (PanResponder + Animated) với 3 nấc chiều cao:
 * 1. Nấc 0 — THU GỌN (`COLLAPSED` ~148px, chuẩn Google Maps Navigation ảnh 2):
 *    Mở rộng tối đa không gian bản đồ VietMap cho Tài xế lái xe.
 *    Hiển thị số phút lớn màu cam (VD: "14 phút"), khoảng cách & giờ đến ("8.2 km • 08:15"),
 *    nút tròn mở danh sách trạm và nút đỏ "Thoát".
 * 2. Nấc 1 — VỪA (`MEDIUM` ~410px):
 *    Hiển thị thẻ thao tác `StopActionCard` của điểm dừng kế tiếp (Gọi/Chat, Đã đến trạm,
 *    Xác nhận đã đón/trả, Báo vắng mặt No-Show) + thanh mô phỏng GPS nhanh.
 * 3. Nấc 2 — MỞ RỘNG (`EXPANDED` ~78% màn hình):
 *    Hiển thị toàn bộ danh sách thứ tự đón/trả của tất cả hành khách từ điểm bắt đầu (S)
 *    đến điểm kết thúc (B), kèm các nút SOS, Báo trễ giờ, Kết thúc chuyến.
 */

import React, { useState, useRef, useCallback, useMemo } from 'react';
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
  Play,
  Pause,
  Lightning,
  Prohibit,
  GitFork,
  ArrowCounterClockwise,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { BRAND_COLOR, Colors } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { StopActionCard } from './StopActionCard';
import type { DriverRouteStop } from '@/services/driverService';
import type { SimSpeedMultiplier } from '@/hooks/useDriverLocationTracking';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

type SnapLevel = 0 | 1 | 2; // 0: Google Maps Collapsed, 1: Stop Card Medium, 2: Full Route List Expanded

interface DriverRouteBottomSheetProps {
  bottomInset: number;
  routeStops: DriverRouteStop[];
  nextStop: DriverRouteStop | null;
  clusteredCount: number;
  etaLabel: string;
  distanceToNextMeters?: number;
  durationToNextSec?: number;
  isSubmitting: boolean;
  // Simulator controls
  isSimulatorMode?: boolean;
  isSimulating: boolean;
  simSpeed: SimSpeedMultiplier;
  onToggleSimulation: () => void;
  onChangeSimSpeed: (speed: SimSpeedMultiplier) => void;
  onJumpNearStop: () => void;
  onJumpToStopCoordinate: (stop: DriverRouteStop) => void;
  // Business actions
  onMarkArrived: (stop: DriverRouteStop) => void;
  onConfirmCompleted: (stop: DriverRouteStop) => void;
  onPromptNoShow: (stop: DriverRouteStop) => void;
  onCallPassenger: (phone?: string, name?: string) => void;
  onChatPassenger: (name?: string) => void;
  onOpenExternalMap: (stop: DriverRouteStop) => void;
  onPressSOS: () => void;
  onPressBroadcastDelay: () => void;
  onPressCompleteTrip: () => void;
  onPressExit?: () => void;
  onOpenSimulator?: () => void;
  onResetTripTest?: () => void;
}

function formatStopTimeShort(isoStr?: string | null): string {
  if (!isoStr) return '--:--';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${hh}:${mm}`;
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
    isSimulatorMode = false,
    isSimulating,
    simSpeed,
    onToggleSimulation,
    onChangeSimSpeed,
    onJumpNearStop,
    onJumpToStopCoordinate,
    onMarkArrived,
    onConfirmCompleted,
    onPromptNoShow,
    onCallPassenger,
    onChatPassenger,
    onOpenExternalMap,
    onPressSOS,
    onPressBroadcastDelay,
    onPressCompleteTrip,
    onPressExit,
    onOpenSimulator,
    onResetTripTest,
  }: DriverRouteBottomSheetProps) {
    const safeBottom = Math.max(bottomInset, 14);
    const snapHeights = useMemo<[number, number, number]>(
      () => [
        142 + safeBottom, // Nấc 0: Thu gọn chuẩn Google Maps (mở rộng bản đồ tối đa)
        420 + safeBottom, // Nấc 1: Vừa (Hiển thị thẻ thao tác đón/trả trạm hiện tại)
        Math.min(Math.round(SCREEN_HEIGHT * 0.78), 680), // Nấc 2: Mở rộng toàn bộ danh sách điểm dừng
      ],
      [safeBottom],
    );

    const [snapLevel, setSnapLevel] = useState<SnapLevel>(1);
    const snapLevelRef = useRef<SnapLevel>(1);
    const currentHeightRef = useRef<number>(snapHeights[1]);
    const animatedHeight = useRef(new Animated.Value(snapHeights[1])).current;

    const snapToLevel = useCallback(
      (level: SnapLevel) => {
        const targetH = snapHeights[level];
        snapLevelRef.current = level;
        setSnapLevel(level);
        currentHeightRef.current = targetH;

        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

        Animated.spring(animatedHeight, {
          toValue: targetH,
          useNativeDriver: false,
          friction: 8,
          tension: 68,
        }).start();
      },
      [animatedHeight, snapHeights],
    );

    // PanResponder cho phép kéo lên / kéo xuống mượt mà giữa 3 nấc
    const panResponder = useRef(
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gestureState) =>
          Math.abs(gestureState.dy) > 5,
        onPanResponderMove: (_, gestureState) => {
          const baseH = snapHeights[snapLevelRef.current];
          const nextH = baseH - gestureState.dy;
          const minH = snapHeights[0] - 25;
          const maxH = snapHeights[2] + 30;
          if (nextH >= minH && nextH <= maxH) {
            animatedHeight.setValue(nextH);
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          const curLevel = snapLevelRef.current;
          const dy = gestureState.dy;
          const vy = gestureState.vy;

          if (dy < -40 || vy < -0.35) {
            // Kéo lên -> tăng nấc
            const nextLvl = Math.min(2, curLevel + 1) as SnapLevel;
            snapToLevel(nextLvl);
          } else if (dy > 40 || vy > 0.35) {
            // Kéo xuống -> giảm nấc (thu gọn mở rộng bản đồ)
            const nextLvl = Math.max(0, curLevel - 1) as SnapLevel;
            snapToLevel(nextLvl);
          } else {
            snapToLevel(curLevel);
          }
        },
      }),
    ).current;

    // Tính số phút và km hiển thị chuẩn Google Maps Navigation (ảnh 2)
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
        {/* ─── 1. Vùng Handle Kéo Thả & Thanh Tóm Tắt Google Maps Navigation ─── */}
        <View {...panResponder.panHandlers} style={styles.dragHeaderZone}>
          <View style={styles.dragHandle} />

          {/* Hàng tóm tắt chuẩn Google Maps Navigation (Ảnh đính kèm 2):
              "44 phút" (màu cam nổi bật) | "20 km • 10:28" | Nút nhánh lộ trình | Nút Thoát */}
          <View style={styles.googleSummaryBar}>
            <Pressable
              onPress={() => snapToLevel(snapLevel === 0 ? 1 : 0)}
              style={styles.googleMetricsColumn}
            >
              <View style={styles.googleMinutesRow}>
                <Text style={styles.googleMinutesText}>
                  {nextStop ? `${remainingMinutes} phút` : 'Hoàn tất'}
                </Text>
                {nextStop && (
                  <View
                    style={[
                      styles.stopRoleBadge,
                      nextStop.stopType === 'PICKUP'
                        ? styles.stopRolePickup
                        : nextStop.stopType === 'DROPOFF'
                        ? styles.stopRoleDropoff
                        : styles.stopRoleDest,
                    ]}
                  >
                    <Text
                      style={[
                        styles.stopRoleBadgeText,
                        nextStop.stopType === 'PICKUP'
                          ? { color: '#047857' }
                          : nextStop.stopType === 'DROPOFF'
                          ? { color: '#B91C1C' }
                          : { color: '#1D4ED8' },
                      ]}
                      numberOfLines={1}
                    >
                      {nextStop.stopType === 'PICKUP'
                        ? `Đón: ${nextStop.passengerName || 'Khách'}`
                        : nextStop.stopType === 'DROPOFF'
                        ? `Trả: ${nextStop.passengerName || 'Khách'}`
                        : 'Bến đích'}
                    </Text>
                  </View>
                )}
              </View>

              <Text style={styles.googleSubMetricsText} numberOfLines={1}>
                {nextStop
                  ? `${distanceKmLabel} • ${etaLabel} • Đã qua ${completedCount}/${routeStops.length} trạm`
                  : `Đã hoàn thành toàn bộ ${routeStops.length} trạm dừng`}
              </Text>
            </Pressable>

            {/* Nút tròn mở danh sách toàn bộ lộ trình (giống icon ngã rẽ của Google Maps) */}
            <Pressable
              onPress={() => snapToLevel(snapLevel === 2 ? 1 : 2)}
              style={[
                styles.routeForkCircleBtn,
                snapLevel === 2 && styles.routeForkCircleBtnActive,
              ]}
            >
              <GitFork
                size={20}
                color={snapLevel === 2 ? '#FFFFFF' : '#1E293B'}
                weight="bold"
              />
            </Pressable>

            {/* Nút đỏ "Thoát" chuẩn Google Maps Navigation */}
            <Pressable
              onPress={onPressExit || onPressCompleteTrip}
              style={styles.googleExitRedBtn}
            >
              <Text style={styles.googleExitRedText}>Thoát</Text>
            </Pressable>
          </View>
        </View>

        {/* ─── 2. Phần Nội Dung Khi Sheet Ở Nấc 1 (Vừa) hoặc Nấc 2 (Mở rộng) ─── */}
        {snapLevel >= 1 && (
          <ScrollView
            style={styles.sheetScrollArea}
            contentContainerStyle={styles.sheetScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Thanh điều khiển mô phỏng GPS vuốt ngang mượt mà */}
            {nextStop && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.simBarScrollView}
                contentContainerStyle={styles.simBarScrollContent}
              >
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    onToggleSimulation();
                  }}
                  style={[
                    styles.simPlayBtn,
                    (isSimulating || isSimulatorMode) && styles.simPlayBtnActive,
                  ]}
                >
                  {isSimulating ? (
                    <Pause size={13} color="#FFFFFF" weight="fill" />
                  ) : (
                    <Play size={13} color="#FFFFFF" weight="fill" />
                  )}
                  <Text style={styles.simPlayText}>
                    {isSimulating
                      ? 'Tạm dừng'
                      : isSimulatorMode
                      ? 'Tiếp tục'
                      : 'Chạy thử GPS'}
                  </Text>
                </Pressable>

                {/* Tốc độ 1x / 2x / 5x */}
                <View style={styles.speedPillsWrap}>
                  {([1, 2, 5] as SimSpeedMultiplier[]).map((spd) => (
                    <Pressable
                      key={spd}
                      onPress={() => {
                        Haptics.selectionAsync();
                        onChangeSimSpeed(spd);
                      }}
                      style={[
                        styles.speedPill,
                        simSpeed === spd && styles.speedPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.speedPillText,
                          simSpeed === spd && styles.speedPillTextActive,
                        ]}
                      >
                        {spd}x
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {/* Nút nhảy nhanh vào ngưỡng Còn 5 phút (ETA <= 5m) */}
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    onJumpNearStop();
                  }}
                  style={styles.geofenceJumpBtn}
                >
                  <Lightning size={13} color="#B45309" weight="fill" />
                  <Text style={styles.geofenceJumpText}>⚡ Còn 5 phút</Text>
                </Pressable>

                {onOpenSimulator && (
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      onOpenSimulator();
                    }}
                    style={styles.geofenceJumpBtn}
                  >
                    <Text style={styles.geofenceJumpText}>🧪 R5</Text>
                  </Pressable>
                )}

                {onResetTripTest && (
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
                      onResetTripTest();
                    }}
                    style={[
                      styles.geofenceJumpBtn,
                      { backgroundColor: '#FEE2E2', borderColor: '#FECACA' },
                    ]}
                  >
                    <ArrowCounterClockwise size={13} color="#DC2626" weight="bold" />
                    <Text style={[styles.geofenceJumpText, { color: '#DC2626', fontWeight: '700' }]}>
                      ↺ Đặt lại test
                    </Text>
                  </Pressable>
                )}
              </ScrollView>
            )}

            {/* Thẻ điểm dừng kế tiếp (S_next) */}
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

            {/* Nút mở rộng / thu gọn danh sách toàn bộ điểm dừng từ S -> B */}
            <View style={styles.timelineToggleRow}>
              <Pressable
                onPress={() => snapToLevel(snapLevel === 2 ? 1 : 2)}
                style={styles.timelineToggleBtn}
              >
                <Text style={styles.timelineToggleText}>
                  Danh sách toàn bộ điểm dừng ({routeStops.length} trạm)
                </Text>
                {snapLevel === 2 ? (
                  <CaretDown size={16} color={Colors.neutral[600]} weight="bold" />
                ) : (
                  <CaretUp size={16} color={Colors.neutral[600]} weight="bold" />
                )}
              </Pressable>
            </View>

            {/* Danh sách thứ tự đón/trả toàn bộ hành khách từ điểm bắt đầu (S) đến điểm kết thúc (B) */}
            {snapLevel === 2 && (
              <View style={styles.expandedTimeline}>
                {routeStops.map((stop, idx) => {
                  const isCompleted = stop.status === 'COMPLETED';
                  const isSkipped = stop.status === 'SKIPPED';
                  const isCurrentNext = nextStop?.id === stop.id;

                  const titleLabel =
                    stop.stopType === 'ORIGIN'
                      ? `Xuất phát (S): ${stop.address}`
                      : stop.stopType === 'DESTINATION'
                      ? `Điểm đích (B): ${stop.address}`
                      : stop.stopType === 'PICKUP'
                      ? `Đón: ${stop.passengerName || 'Hành khách'} (${stop.passengerCount || 1} ghế)`
                      : `Trả: ${stop.passengerName || 'Hành khách'} (${stop.passengerCount || 1} ghế)`;

                  return (
                    <Pressable
                      key={stop.id}
                      onPress={() => onJumpToStopCoordinate(stop)}
                      style={styles.timelineItemRow}
                    >
                      <View style={styles.timelineTrack}>
                        <View
                          style={[
                            styles.timelineBullet,
                            isCompleted && styles.timelineBulletDone,
                            isSkipped && styles.timelineBulletSkipped,
                            isCurrentNext && styles.timelineBulletActive,
                          ]}
                        >
                          {isCompleted ? (
                            <CheckCircle size={12} color="#FFFFFF" weight="bold" />
                          ) : isSkipped ? (
                            <Prohibit size={12} color="#FFFFFF" weight="bold" />
                          ) : (
                            <Text
                              style={[
                                styles.timelineOrderNum,
                                isCurrentNext && { color: BRAND_COLOR },
                              ]}
                            >
                              {stop.stopOrder}
                            </Text>
                          )}
                        </View>
                        {idx < routeStops.length - 1 && (
                          <View
                            style={[
                              styles.timelineLine,
                              isCompleted && styles.timelineLineDone,
                            ]}
                          />
                        )}
                      </View>

                      <View style={styles.timelineContentBox}>
                        <View style={styles.timelineTitleRow}>
                          <Text
                            style={[
                              styles.timelineTitle,
                              isCurrentNext && {
                                color: BRAND_COLOR,
                                fontFamily: FontFamily.bold,
                              },
                              isSkipped && {
                                textDecorationLine: 'line-through',
                                color: Colors.neutral[400],
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {titleLabel}
                          </Text>
                          <Text style={styles.timelineTime}>
                            {isSkipped
                              ? 'Vắng mặt'
                              : formatStopTimeShort(
                                  stop.actualArrival ||
                                    stop.plannedArrival ||
                                    stop.estimatedArrival,
                                )}
                          </Text>
                        </View>
                        <Text style={styles.timelineAddress} numberOfLines={1}>
                          {stop.address}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* Thanh tiện ích dưới cùng: SOS + Báo trễ giờ + Kết thúc chuyến */}
            <View style={styles.bottomUtilitiesRow}>
              <Pressable onPress={onPressSOS} style={styles.sosBtn}>
                <ShieldWarning size={18} color={Colors.error.main} weight="fill" />
                <Text style={styles.sosText}>SOS</Text>
              </Pressable>

              <Pressable
                onPress={onPressBroadcastDelay}
                style={styles.delayReportBtn}
              >
                <Clock size={16} color={Colors.neutral[700]} weight="bold" />
                <Text style={styles.delayReportText}>Báo trễ giờ</Text>
              </Pressable>

              <Pressable
                onPress={onPressCompleteTrip}
                style={styles.finishTripBtn}
              >
                <Text style={styles.finishTripText}>Kết thúc chuyến</Text>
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
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: Spacing.base,
    ...Shadows.xl,
    elevation: 22,
    zIndex: 35,
    overflow: 'hidden',
  },
  dragHeaderZone: {
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
  },
  dragHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 10,
  },
  googleSummaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  googleMetricsColumn: {
    flex: 1,
  },
  googleMinutesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  googleMinutesText: {
    fontFamily: FontFamily.bold,
    fontSize: 24,
    color: '#D97706', // Màu cam hổ phách nổi bật chuẩn Google Maps Navigation (ảnh 2)
    letterSpacing: -0.4,
  },
  stopRoleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: 165,
  },
  stopRolePickup: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  stopRoleDropoff: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  stopRoleDest: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  stopRoleBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
  },
  googleSubMetricsText: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  routeForkCircleBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  routeForkCircleBtnActive: {
    backgroundColor: '#0D6847',
    borderColor: '#0D6847',
  },
  googleExitRedBtn: {
    backgroundColor: '#DC2626', // Nút đỏ "Thoát" chuẩn Google Maps Navigation
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleExitRedText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  sheetScrollArea: {
    flex: 1,
  },
  sheetScrollContent: {
    paddingTop: 4,
    paddingBottom: 12,
  },
  simBarScrollView: {
    marginBottom: 10,
  },
  simBarScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  simPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.neutral[800],
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  simPlayBtnActive: {
    backgroundColor: BRAND_COLOR,
  },
  simPlayText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  speedPillsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E2E8F0',
    padding: 2,
    borderRadius: Radius.full,
  },
  speedPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  speedPillActive: {
    backgroundColor: '#FFFFFF',
    ...Shadows.sm,
  },
  speedPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: Colors.neutral[600],
  },
  speedPillTextActive: {
    color: Colors.neutral[900],
  },
  geofenceJumpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  geofenceJumpText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#B45309',
  },
  timelineToggleRow: {
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  timelineToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  timelineToggleText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
  },
  expandedTimeline: {
    marginBottom: 10,
    backgroundColor: Colors.neutral[50],
    borderRadius: Radius.md,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  timelineItemRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  timelineTrack: {
    width: 24,
    alignItems: 'center',
  },
  timelineBullet: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: Colors.neutral[300],
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineBulletDone: {
    backgroundColor: BRAND_COLOR,
    borderColor: BRAND_COLOR,
  },
  timelineBulletSkipped: {
    backgroundColor: Colors.neutral[400],
    borderColor: Colors.neutral[400],
  },
  timelineBulletActive: {
    borderColor: BRAND_COLOR,
    backgroundColor: '#E6F9F2',
  },
  timelineOrderNum: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: Colors.neutral[600],
  },
  timelineLine: {
    flex: 1,
    width: 2,
    backgroundColor: Colors.neutral[200],
    marginVertical: 2,
  },
  timelineLineDone: {
    backgroundColor: BRAND_COLOR,
  },
  timelineContentBox: {
    flex: 1,
    paddingBottom: 12,
  },
  timelineTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  timelineTitle: {
    flex: 1,
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[800],
  },
  timelineTime: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: Colors.neutral[600],
  },
  timelineAddress: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  bottomUtilitiesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: 4,
  },
  sosBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.error.light,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  sosText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.error.main,
  },
  delayReportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.neutral[100],
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  delayReportText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  finishTripBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.neutral[900],
    paddingVertical: 12,
    borderRadius: Radius.md,
  },
  finishTripText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: '#FFFFFF',
  },
});
