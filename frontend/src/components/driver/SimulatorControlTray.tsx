/**
 * SmartRide — Dedicated Floating Test Simulator Control Tray (Artifact 4)
 *
 * Chỉ render khi màn hình ActiveTrip được mở ở `executionMode === 'SIMULATOR'`.
 * Tách biệt 100% khỏi giao diện chạy thực tế (`REAL MODE`) của Tài xế:
 * - Thanh cảnh báo màu hổ phách trên cùng: "CHẾ ĐỘ MÔ PHỎNG GPS — KHÔNG DÙNG LÁI XE THẬT"
 * - Khay điều khiển có thể thu gọn/mở rộng: Chạy/Dừng, 1x/2x/5x, Còn 5 phút (1 icon duy nhất), R5, Đặt lại test
 */

import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import {
  Play,
  Pause,
  Lightning,
  ArrowCounterClockwise,
  Flask,
  CaretDown,
  CaretUp,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { FontFamily } from '@/constants/typography';
import { Shadows } from '@/constants/shadows';
import type { SimSpeedMultiplier } from '@/hooks/useDriverLocationTracking';

interface SimulatorControlTrayProps {
  topInset: number;
  hasNextStop: boolean;
  isSimulating: boolean;
  hasReachedLegEnd?: boolean;
  currentStopNumber?: number;
  totalStopsCount?: number;
  simSpeed: SimSpeedMultiplier;
  onToggleSimulation: () => void;
  onChangeSimSpeed: (speed: SimSpeedMultiplier) => void;
  onJumpNearStop: () => void;
  onOpenSimulatorR5?: () => void;
  onResetTripTest?: () => void;
  onSwitchToRealMode?: () => void;
  onHeightChange?: (height: number) => void;
}

export const SIMULATOR_BANNER_HEIGHT = 38;
export const SIMULATOR_EXPANDED_EXTRA_HEIGHT = 48;

export const SimulatorControlTray = React.memo(function SimulatorControlTray({
  topInset,
  hasNextStop,
  isSimulating,
  hasReachedLegEnd = false,
  currentStopNumber,
  totalStopsCount,
  simSpeed,
  onToggleSimulation,
  onChangeSimSpeed,
  onJumpNearStop,
  onOpenSimulatorR5,
  onResetTripTest,
  onSwitchToRealMode,
  onHeightChange,
}: SimulatorControlTrayProps) {
  // Mặc định thu gọn thành 1 thanh siêu mảnh (38px) tích hợp sẵn nút Chạy chặng này / Tạm dừng để mở rộng bản đồ tối đa
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    onHeightChange?.(
      SIMULATOR_BANNER_HEIGHT + (expanded ? SIMULATOR_EXPANDED_EXTRA_HEIGHT : 0),
    );
  }, [expanded, onHeightChange]);

  const stopStepHint =
    currentStopNumber && totalStopsCount
      ? `trạm ${currentStopNumber}/${totalStopsCount}`
      : 'chặng này';

  return (
    <View
      style={[styles.wrapper, { paddingTop: Math.max(topInset, 6) }]}
      pointerEvents="box-none"
    >
      {/* Dải banner 1 dòng siêu gọn: Nhận diện TEST + Nút đẩy chạy từng chặng + Mở rộng */}
      <View style={styles.bannerBar}>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            setExpanded((v) => !v);
          }}
          style={styles.bannerLeft}
        >
          <Flask size={13} color="#78350F" weight="fill" />
          <Text style={styles.bannerText} numberOfLines={1}>
            CHẾ ĐỘ MÔ PHỎNG GPS
          </Text>
          {expanded ? (
            <CaretUp size={13} color="#78350F" weight="bold" />
          ) : (
            <CaretDown size={13} color="#78350F" weight="bold" />
          )}
        </Pressable>

        {hasNextStop && (
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onToggleSimulation();
            }}
            style={[
              styles.inlinePlayBtn,
              isSimulating && styles.inlinePlayBtnActive,
              hasReachedLegEnd && !isSimulating && styles.inlinePlayBtnArrived,
            ]}
          >
            {isSimulating ? (
              <Pause size={11} color="#FFFFFF" weight="fill" />
            ) : (
              <Play size={11} color="#FFFFFF" weight="fill" />
            )}
            <Text style={styles.inlinePlayText} numberOfLines={1}>
              {isSimulating
                ? 'Tạm dừng'
                : hasReachedLegEnd
                ? 'Đã tới trạm'
                : `Chạy ${stopStepHint}`}
            </Text>
          </Pressable>
        )}

        {onSwitchToRealMode && (
          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              onSwitchToRealMode();
            }}
            style={styles.realModeBtn}
          >
            <Text style={styles.realModeBtnText}>GPS thật</Text>
          </Pressable>
        )}
      </View>

      {/* Khay điều khiển Simulator mở rộng khi cần chỉnh tốc độ 1x/2x/5x, nhảy 5p, R5, Đặt lại */}
      {expanded && (
        <View style={styles.controlsCard}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.controlsRow}
          >
            {hasNextStop && (
              <>
                <View style={styles.speedWrap}>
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
                          styles.speedText,
                          simSpeed === spd && styles.speedTextActive,
                        ]}
                      >
                        {spd}x
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    onJumpNearStop();
                  }}
                  style={styles.nearBtn}
                >
                  <Lightning size={13} color="#B45309" weight="fill" />
                  <Text style={styles.nearBtnText}>Còn 5 phút</Text>
                </Pressable>
              </>
            )}

            {onOpenSimulatorR5 && (
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  onOpenSimulatorR5();
                }}
                style={styles.nearBtn}
              >
                <Flask size={13} color="#0369A1" weight="fill" />
                <Text style={[styles.nearBtnText, { color: '#0369A1' }]}>
                  R5 Offline
                </Text>
              </Pressable>
            )}

            {onResetTripTest && (
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
                  onResetTripTest();
                }}
                style={styles.resetBtn}
              >
                <ArrowCounterClockwise size={13} color="#DC2626" weight="bold" />
                <Text style={styles.resetBtnText}>Đặt lại test</Text>
              </Pressable>
            )}
          </ScrollView>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 60,
  },
  bannerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    backgroundColor: '#FDE68A',
    paddingHorizontal: 10,
    height: SIMULATOR_BANNER_HEIGHT,
    borderBottomWidth: 1,
    borderBottomColor: '#F59E0B',
  },
  bannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  bannerText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#78350F',
    letterSpacing: 0.2,
  },
  inlinePlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0F172A',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  inlinePlayBtnActive: {
    backgroundColor: '#059669',
  },
  inlinePlayBtnArrived: {
    backgroundColor: '#D97706',
  },
  inlinePlayText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#FFFFFF',
  },
  realModeBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#D97706',
  },
  realModeBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#92400E',
  },
  controlsCard: {
    marginHorizontal: 10,
    marginTop: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 12,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#FDE68A',
    ...Shadows.md,
    elevation: 8,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 7,
  },
  speedWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    padding: 2,
  },
  speedPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  speedPillActive: {
    backgroundColor: '#FFFFFF',
  },
  speedText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#64748B',
  },
  speedTextActive: {
    color: '#0F172A',
    fontFamily: FontFamily.bold,
  },
  nearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  nearBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#B45309',
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  resetBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#DC2626',
  },
});
