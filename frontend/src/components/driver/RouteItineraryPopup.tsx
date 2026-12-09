/**
 * SmartRide — Popup Modal Danh sách Thứ tự Đón / Trả Toàn Tuyến (Artifact 4)
 *
 * Mặc dù bản đồ áp dụng nguyên tắc Single Active Leg (chỉ vẽ 1 chặng tới S_next),
 * Tài xế có thể bấm 1 chạm trên Bottom Sheet để mở Popup xem đầy đủ danh sách
 * thứ tự đón/trả 3 pha đã chốt (Freeze T-24h):
 * - REAL MODE: 100% chỉ đọc (xem thứ tự, trạng thái, địa chỉ Trạm xăng, nút gọi nhanh) — tuyệt đối không dịch chuyển GPS.
 * - SIMULATOR MODE: Có thêm nút nhỏ `Nhảy tới trạm` cho QA/Dev test nhanh từng chặng.
 */

import React from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';
import {
  X,
  CheckCircle,
  Prohibit,
  Phone,
  NavigationArrow,
  MapPin,
  FlagCheckered,
  Users,
  Crosshair,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { FontFamily } from '@/constants/typography';
import type { DriverRouteStop } from '@/services/driverService';
import {
  parseEnRouteAddress,
  sanitizePersonName,
  formatVNClockHHMM,
} from '@/utils/enRouteHelper';

interface RouteItineraryPopupProps {
  visible: boolean;
  onClose: () => void;
  routeStops: DriverRouteStop[];
  nextStop: DriverRouteStop | null;
  isSimulatorMode?: boolean;
  onCallPassenger?: (phone?: string, name?: string) => void;
  onOpenExternalMap?: (stop: DriverRouteStop) => void;
  onJumpToStopCoordinate?: (stop: DriverRouteStop) => void;
}

function getStopVisualTheme(stop: DriverRouteStop) {
  if (stop.stopType === 'ORIGIN') {
    return {
      color: '#0284C7',
      bg: '#F0F9FF',
      roleLabel: 'Xuất phát (S)',
    };
  }
  if (stop.stopType === 'DESTINATION') {
    return {
      color: '#4F46E5',
      bg: '#EEF2FF',
      roleLabel: 'Bến đích (B)',
    };
  }
  if (stop.phase === 'ROUTE') {
    return {
      color: '#0284C7',
      bg: '#F0F9FF',
      roleLabel:
        stop.stopType === 'PICKUP'
          ? 'Đón dọc tuyến'
          : 'Trả dọc tuyến',
    };
  }
  if (stop.stopType === 'PICKUP') {
    return {
      color: '#059669',
      bg: '#ECFDF5',
      roleLabel: 'Đón tận nơi',
    };
  }
  return {
    color: '#EA580C',
    bg: '#FFF7ED',
    roleLabel: 'Trả tận nơi',
  };
}

export const RouteItineraryPopup = React.memo(function RouteItineraryPopup({
  visible,
  onClose,
  routeStops,
  nextStop,
  isSimulatorMode = false,
  onCallPassenger,
  onOpenExternalMap,
  onJumpToStopCoordinate,
}: RouteItineraryPopupProps) {
  const completedOrSkipped = routeStops.filter(
    (s) => s.status === 'COMPLETED' || s.status === 'SKIPPED',
  ).length;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />

        <View style={styles.sheetContainer}>
          {/* Header Gradient đồng bộ SmartRide Cyan -> Emerald */}
          <LinearGradient
            colors={['#0084D6', '#00A896', '#059669']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.headerGradient}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>Thứ tự đón & trả khách</Text>
              <Text style={styles.headerSubtitle}>
                Đã qua {completedOrSkipped}/{routeStops.length} điểm dừng • Thứ tự đã tối ưu
              </Text>
            </View>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                onClose();
              }}
              style={styles.closeBtn}
              hitSlop={8}
            >
              <X size={20} color="#FFFFFF" weight="bold" />
            </Pressable>
          </LinearGradient>

          {/* Danh sách toàn bộ điểm dừng theo đúng thứ tự thực (#1..#N) */}
          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {routeStops.map((stop, idx) => {
              const isCompleted = stop.status === 'COMPLETED';
              const isSkipped = stop.status === 'SKIPPED';
              const isCurrentNext = nextStop?.id === stop.id;
              const isEnRoute = stop.phase === 'ROUTE';
              const theme = getStopVisualTheme(stop);
              const parsed = parseEnRouteAddress(stop.address, {
                mode: isEnRoute ? 'EN_ROUTE' : 'DOOR_TO_DOOR',
                forDriver: true,
              });
              const cleanName = sanitizePersonName(
                stop.passengerName,
                stop.stopType === 'ORIGIN'
                  ? 'Điểm xuất phát'
                  : stop.stopType === 'DESTINATION'
                  ? 'Bến đích cuối'
                  : 'Hành khách',
              );

              const timeDisplay = formatVNClockHHMM(
                stop.actualArrival || stop.plannedArrival || stop.estimatedArrival,
              );

              return (
                <View
                  key={stop.id}
                  style={[
                    styles.stopCard,
                    isCurrentNext && styles.stopCardCurrent,
                    isSkipped && styles.stopCardSkipped,
                  ]}
                >
                  {/* Đường trục số thứ tự bên trái */}
                  <View style={styles.railCol}>
                    <View
                      style={[
                        styles.indexBadge,
                        isCompleted
                          ? { backgroundColor: '#059669' }
                          : isSkipped
                          ? { backgroundColor: '#EF4444' }
                          : isCurrentNext
                          ? { backgroundColor: '#0084D6' }
                          : { backgroundColor: '#F1F5F9', borderWidth: 1.5, borderColor: theme.color },
                      ]}
                    >
                      {isCompleted ? (
                        <CheckCircle size={15} color="#FFFFFF" weight="fill" />
                      ) : isSkipped ? (
                        <Prohibit size={14} color="#FFFFFF" weight="bold" />
                      ) : stop.stopType === 'DESTINATION' ? (
                        <FlagCheckered
                          size={13}
                          color={isCurrentNext ? '#FFFFFF' : theme.color}
                          weight="fill"
                        />
                      ) : (
                        <Text
                          style={[
                            styles.indexText,
                            isCurrentNext
                              ? { color: '#FFFFFF' }
                              : { color: theme.color },
                          ]}
                        >
                          {idx + 1}
                        </Text>
                      )}
                    </View>
                    {idx < routeStops.length - 1 && (
                      <View
                        style={[
                          styles.railLine,
                          isCompleted && { backgroundColor: '#A7F3D0' },
                        ]}
                      />
                    )}
                  </View>

                  {/* Thông tin chi tiết điểm dừng */}
                  <View style={styles.infoCol}>
                    <View style={styles.topMetaRow}>
                      <View
                        style={[styles.roleChip, { backgroundColor: theme.bg }]}
                      >
                        <Text style={[styles.roleChipText, { color: theme.color }]}>
                          {parsed.isGasStation
                            ? `⛽ ${theme.roleLabel}`
                            : theme.roleLabel}
                        </Text>
                      </View>

                      {isCurrentNext && (
                        <View style={styles.nextPill}>
                          <Text style={styles.nextPillText}>● Kế tiếp</Text>
                        </View>
                      )}
                      {isSkipped && (
                        <View style={styles.skippedPill}>
                          <Text style={styles.skippedPillText}>
                            Đã bỏ qua (No-Show)
                          </Text>
                        </View>
                      )}
                      {isCompleted && (
                        <Text style={styles.doneLabel}>Đã xong</Text>
                      )}

                      <Text style={styles.timeText}>{timeDisplay}</Text>
                    </View>

                    <Text
                      style={[
                        styles.nameText,
                        isSkipped && styles.strikeText,
                      ]}
                      numberOfLines={1}
                    >
                      {cleanName}
                      {stop.passengerCount && stop.stopType !== 'ORIGIN' && stop.stopType !== 'DESTINATION'
                        ? ` (${stop.passengerCount} ghế)`
                        : ''}
                    </Text>

                    <View style={styles.addrRow}>
                      <MapPin size={13} color="#64748B" weight="fill" />
                      <Text
                        style={[
                          styles.addrText,
                          isSkipped && styles.strikeText,
                        ]}
                        numberOfLines={2}
                      >
                        {parsed.cleanAddress}
                      </Text>
                    </View>

                    {parsed.walkNote && !isSkipped && (
                      <Text style={styles.walkNoteText}>{parsed.walkNote}</Text>
                    )}

                    {/* Tác vụ nhanh từng trạm (Gọi khách / Mở bản đồ; Nhảy trạm CHỈ hiện ở Simulator Mode) */}
                    {!isSkipped && (
                      <View style={styles.actionsRow}>
                        {stop.passengerPhone &&
                          (stop.stopType === 'PICKUP' ||
                            stop.stopType === 'DROPOFF') &&
                          onCallPassenger && (
                            <Pressable
                              onPress={() => {
                                Haptics.selectionAsync();
                                onCallPassenger(stop.passengerPhone, cleanName);
                              }}
                              style={styles.miniActionBtn}
                            >
                              <Phone size={13} color="#059669" weight="fill" />
                              <Text style={styles.miniActionText}>Gọi</Text>
                            </Pressable>
                          )}

                        {onOpenExternalMap && (
                          <Pressable
                            onPress={() => {
                              Haptics.selectionAsync();
                              onOpenExternalMap(stop);
                            }}
                            style={styles.miniActionBtn}
                          >
                            <NavigationArrow
                              size={13}
                              color="#0284C7"
                              weight="fill"
                            />
                            <Text style={[styles.miniActionText, { color: '#0284C7' }]}>
                              Chỉ đường
                            </Text>
                          </Pressable>
                        )}

                        {isSimulatorMode && onJumpToStopCoordinate && (
                          <Pressable
                            onPress={() => {
                              Haptics.impactAsync(
                                Haptics.ImpactFeedbackStyle.Light,
                              );
                              onJumpToStopCoordinate(stop);
                              onClose();
                            }}
                            style={[styles.miniActionBtn, styles.simJumpBtn]}
                          >
                            <Crosshair size={13} color="#B45309" weight="bold" />
                            <Text style={[styles.miniActionText, { color: '#B45309' }]}>
                              Nhảy tới trạm
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
          </ScrollView>

          <View style={styles.footerWrap}>
            <View style={styles.footerLegend}>
              <Users size={14} color="#64748B" weight="bold" />
              <Text style={styles.footerLegendText}>
                Bản đồ luôn tự động vẽ đường tới trạm kế tiếp theo thứ tự này
              </Text>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
  },
  backdrop: {
    flex: 1,
  },
  sheetContainer: {
    maxHeight: '82%',
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  headerGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 12,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: '#FFFFFF',
  },
  headerSubtitle: {
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: 'rgba(255,255,255,0.9)',
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  listScroll: {
    maxHeight: 500,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
  },
  stopCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  stopCardCurrent: {
    borderColor: '#0EA5E9',
    borderWidth: 1.5,
    backgroundColor: '#F0F9FF',
  },
  stopCardSkipped: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    opacity: 0.78,
  },
  railCol: {
    alignItems: 'center',
    width: 28,
  },
  indexBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
  },
  railLine: {
    width: 2,
    flex: 1,
    minHeight: 16,
    backgroundColor: '#E2E8F0',
    marginTop: 4,
    borderRadius: 1,
  },
  infoCol: {
    flex: 1,
    gap: 5,
  },
  topMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  roleChip: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  roleChipText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
  },
  nextPill: {
    backgroundColor: '#0084D6',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  nextPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#FFFFFF',
  },
  skippedPill: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  skippedPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#DC2626',
  },
  doneLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#059669',
  },
  timeText: {
    marginLeft: 'auto',
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#475569',
  },
  nameText: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#0F172A',
  },
  strikeText: {
    textDecorationLine: 'line-through',
    color: '#94A3B8',
  },
  addrRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
  },
  addrText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 17,
  },
  walkNoteText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#0369A1',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  miniActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  miniActionText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#059669',
  },
  simJumpBtn: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
  },
  footerWrap: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  footerLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerLegendText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: '#64748B',
  },
});
