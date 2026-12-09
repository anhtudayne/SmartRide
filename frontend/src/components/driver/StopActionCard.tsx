/**
 * SmartRide — Next Stop Action Card (Sprint 6 Task 6.10b)
 *
 * Thẻ tác vụ điều khiển điểm dừng kế tiếp (S_next) trong Bottom Sheet của Tài xế:
 * - Khớp hoàn toàn với giao diện mẫu của người dùng:
 *   + Header: "ĐIỂM ĐÓN KHÁCH KẾ TIẾP" / "ĐIỂM TRẢ KHÁCH KẾ TIẾP" + "ETA: HH:mm"
 *   + Tên hành khách + Số ghế (`Minh Tuấn (2 ghế)`), địa chỉ chi tiết
 *   + 2 nút tròn Gọi điện & Nhắn tin bên phải
 *   + Nút xanh lá chủ đạo: "Xác nhận đã đón khách lên xe" / "Xác nhận đã trả khách tới nơi"
 * - Bổ sung đầy đủ nghiệp vụ Sprint 6:
 *   + Bước 1: "📍 Đã đến điểm đón/trả" (chuyển trạm sang `ARRIVED`, gửi thông báo nhắc khách ra xe)
 *   + Bước 2: "✅ Xác nhận đã đón khách lên xe" / "✅ Xác nhận đã trả khách tới nơi" (chuyển sang `COMPLETED` và tự động vẽ chặng kế tiếp)
 *   + Nút phụ: "⚠️ Khách vắng mặt (No-Show)" khi đang chờ khách tại điểm đón (`PICKUP`), kèm bộ đếm thời gian chờ
 *   + Hiển thị huy hiệu Gom cụm (`Stop Clustering <= 50m`) nếu có nhiều khách tại cùng toạ độ đón/trả
 */

import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import {
  Users,
  MapPin,
  Phone,
  ChatCircle,
  CheckCircle,
  NavigationArrow,
  WarningCircle,
  Clock,
  FlagCheckered,
} from 'phosphor-react-native';
import { BRAND_COLOR, Colors } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import type { DriverRouteStop } from '@/services/driverService';
import {
  parseEnRouteAddress,
  sanitizePersonName,
} from '@/utils/enRouteHelper';

interface StopActionCardProps {
  stop: DriverRouteStop | null;
  clusteredCount?: number;
  etaLabel: string;
  isSubmitting: boolean;
  onMarkArrived: (stop: DriverRouteStop) => void;
  onConfirmCompleted: (stop: DriverRouteStop) => void;
  onPromptNoShow: (stop: DriverRouteStop) => void;
  onCallPassenger: (phone?: string, name?: string) => void;
  onChatPassenger: (name?: string, bookingId?: number, phone?: string) => void;
  onOpenExternalMap: (stop: DriverRouteStop) => void;
}

export const StopActionCard = React.memo(function StopActionCard({
  stop,
  clusteredCount = 0,
  etaLabel,
  isSubmitting,
  onMarkArrived,
  onConfirmCompleted,
  onPromptNoShow,
  onCallPassenger,
  onChatPassenger,
  onOpenExternalMap,
}: StopActionCardProps) {
  const [waitSeconds, setWaitSeconds] = useState<number>(0);

  // Bộ đếm thời gian chờ tại trạm khi tài xế đã bấm "Đã đến điểm đón" (ARRIVED)
  useEffect(() => {
    if (!stop || stop.status !== 'ARRIVED') {
      setWaitSeconds(0);
      return;
    }

    const arrivalMs = stop.actualArrival
      ? new Date(stop.actualArrival).getTime()
      : Date.now();
    const initialSec = Math.max(0, Math.floor((Date.now() - arrivalMs) / 1000));
    setWaitSeconds(initialSec);

    const timer = setInterval(() => {
      setWaitSeconds((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [stop?.id, stop?.status, stop?.actualArrival]);

  if (!stop) {
    return (
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.typeBadge}>
            <CheckCircle size={15} color={BRAND_COLOR} weight="bold" />
            <Text style={styles.typeText}>HOÀN TẤT TOÀN BỘ ĐIỂM DỪNG</Text>
          </View>
        </View>
        <Text style={styles.completedHint}>
          Tất cả hành khách trên chuyến đã được đón/trả hoàn tất. Vui lòng bấm{' '}
          <Text style={{ fontFamily: FontFamily.bold, color: Colors.neutral[900] }}>
            "Kết thúc chuyến"
          </Text>{' '}
          bên dưới để chốt doanh thu vào ví tài xế.
        </Text>
      </View>
    );
  }

  const isPickup = stop.stopType === 'PICKUP';
  const isDropoff = stop.stopType === 'DROPOFF';
  const isDestination = stop.stopType === 'DESTINATION';
  const isEnRoutePhase = stop.phase === 'ROUTE';
  const parsedStopAddr = parseEnRouteAddress(stop.address, {
    mode: isEnRoutePhase ? 'EN_ROUTE' : 'DOOR_TO_DOOR',
    forDriver: true,
  });
  const cleanPassengerName = sanitizePersonName(
    stop.passengerName,
    `Hành khách`,
  );
  const roleAccentColor = isEnRoutePhase
    ? '#0284C7'
    : isPickup
    ? '#059669'
    : isDropoff
    ? '#EA580C'
    : '#4F46E5';
  const roleSoftBg = isEnRoutePhase
    ? '#F0F9FF'
    : isPickup
    ? '#ECFDF5'
    : isDropoff
    ? '#FFF7ED'
    : '#EEF2FF';
  const isArrived = stop.status === 'ARRIVED';
  const isApproaching = stop.status === 'APPROACHING';

  const waitMin = Math.floor(waitSeconds / 60);
  const waitRemSec = waitSeconds % 60;
  const formattedWait = `${waitMin.toString().padStart(2, '0')}:${waitRemSec
    .toString()
    .padStart(2, '0')}`;

  return (
    <View style={styles.card}>
      {/* Hàng 1: Loại điểm dừng kế tiếp + ETA */}
      <View style={styles.headerRow}>
        <View style={styles.typeBadge}>
          {isPickup ? (
            <>
              <Users size={15} color={roleAccentColor} weight="bold" />
              <Text style={[styles.typeText, { color: roleAccentColor }]}>
                {isEnRoutePhase
                  ? 'ĐÓN DỌC TUYẾN (TRẠM HẸN)'
                  : 'ĐIỂM ĐÓN KHÁCH KẾ TIẾP'}
              </Text>
            </>
          ) : isDropoff ? (
            <>
              <MapPin size={15} color={roleAccentColor} weight="bold" />
              <Text style={[styles.typeText, { color: roleAccentColor }]}>
                {isEnRoutePhase
                  ? 'TRẢ DỌC TUYẾN (TRẠM HẸN)'
                  : 'ĐIỂM TRẢ KHÁCH KẾ TIẾP'}
              </Text>
            </>
          ) : (
            <>
              <FlagCheckered size={15} color={roleAccentColor} weight="bold" />
              <Text style={[styles.typeText, { color: roleAccentColor }]}>
                ĐIỂM ĐÍCH CUỐI HÀNH TRÌNH (B)
              </Text>
            </>
          )}
        </View>

        <Text style={styles.etaText}>ETA: {etaLabel}</Text>
      </View>

      {/* Badge Gom cụm khách cùng điểm dừng (Stop Clustering <= 50m) hoặc trạng thái đã đến */}
      {(clusteredCount > 0 || isArrived || isApproaching) && (
        <View style={styles.subBadgesRow}>
          {isArrived && (
            <View style={styles.arrivedPill}>
              <Clock size={12} color="#B45309" weight="bold" />
              <Text style={styles.arrivedPillText}>
                Đã đến điểm hẹn • Đang chờ {formattedWait}
              </Text>
            </View>
          )}
          {!isArrived && isApproaching && (
            <View style={styles.approachingPill}>
              <Text style={styles.approachingPillText}>
                ⚡ Sắp tới điểm hẹn (≤ 5 phút)
              </Text>
            </View>
          )}
          {clusteredCount > 0 && (
            <View style={styles.clusterPill}>
              <Text style={styles.clusterPillText}>
                📍 Cùng điểm dừng (+{clusteredCount} trạm kế tiếp ≤ 50m)
              </Text>
            </View>
          )}
        </View>
      )}

      {/* Hàng 2a: Tên hành khách + Số ghế + Nút Gọi / Chat / Bản đồ ngoài */}
      <View style={styles.passengerHeaderRow}>
        <View style={{ flex: 1, marginRight: 10 }}>
          <Text style={styles.passengerName} numberOfLines={1}>
            {isDestination
              ? 'Bến đích kết thúc chuyến'
              : cleanPassengerName}
          </Text>
          {!isDestination && (
            <View style={styles.passengerBadgesRow}>
              {stop.passengerCount ? (
                <View style={styles.seatBadge}>
                  <Users size={12} color="#059669" weight="bold" />
                  <Text style={styles.seatBadgeText}>
                    {stop.passengerCount} ghế
                  </Text>
                </View>
              ) : null}
              {stop.passengerPhone ? (
                <Text style={styles.passengerPhoneText}>
                  {stop.passengerPhone}
                </Text>
              ) : null}
            </View>
          )}
        </View>

        <View style={styles.commActionsRow}>
          {stop.passengerPhone && !isDestination && (
            <>
              <Pressable
                onPress={() =>
                  onCallPassenger(stop.passengerPhone, cleanPassengerName)
                }
                style={styles.commBtn}
              >
                <Phone size={17} color="#059669" weight="bold" />
              </Pressable>
              <Pressable
                onPress={() =>
                  onChatPassenger(
                    cleanPassengerName,
                    stop.bookingId ? Number(stop.bookingId) : undefined,
                    stop.passengerPhone,
                  )
                }
                style={styles.commBtn}
              >
                <ChatCircle size={17} color="#0284C7" weight="bold" />
              </Pressable>
            </>
          )}
          <Pressable
            onPress={() => onOpenExternalMap(stop)}
            style={[styles.commBtn, styles.mapMiniBtn]}
          >
            <NavigationArrow size={16} color="#0F172A" weight="bold" />
          </Pressable>
        </View>
      </View>

      {/* Hàng 2b: Hộp Địa chỉ rộng rãi 100% bề ngang — Không bị bóp nghẹt, hiển thị đầy đủ */}
      <View style={styles.addressBox}>
        <View
          style={[
            styles.addressIconWrap,
            { backgroundColor: roleSoftBg },
          ]}
        >
          <MapPin
            size={16}
            color={roleAccentColor}
            weight="fill"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.addressTitle}>
            {isPickup
              ? isEnRoutePhase
                ? parsedStopAddr.isGasStation
                  ? '⛽ Trạm xăng đón dọc tuyến (xe chạy thẳng trên trục)'
                  : '📍 Điểm đón dọc tuyến (xe không rẽ ngõ)'
                : 'Điểm đón khách'
              : isDropoff
              ? isEnRoutePhase
                ? parsedStopAddr.isGasStation
                  ? '⛽ Trạm xăng trả dọc tuyến (xe chạy thẳng trên trục)'
                  : '📍 Điểm trả dọc tuyến (trên trục chính)'
                : 'Điểm trả khách'
              : 'Điểm bến đích'}
          </Text>
          <Text style={styles.passengerAddress} numberOfLines={3} selectable>
            {parsedStopAddr.cleanAddress}
          </Text>
          {parsedStopAddr.walkNote && (
            <View style={styles.enRouteWalkChip}>
              <Text style={styles.enRouteWalkChipText}>{parsedStopAddr.walkNote}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Hàng 3: Nút Hành Động Chính */}
      <View style={styles.actionsContainer}>
        {/* Nút xác nhận chính: Luôn hiển thị nổi bật màu xanh lá giống ảnh mẫu */}
        <Pressable
          disabled={isSubmitting}
          onPress={() => onConfirmCompleted(stop)}
          style={[
            styles.confirmPrimaryBtn,
            isDropoff && { backgroundColor: '#059669' },
            isSubmitting && { opacity: 0.7 },
          ]}
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <CheckCircle size={20} color="#FFFFFF" weight="bold" />
          )}
          <Text style={styles.confirmPrimaryText}>
            {isPickup
              ? 'Xác nhận đã đón khách lên xe'
              : isDropoff
              ? 'Xác nhận đã trả khách tới nơi'
              : 'Xác nhận đã tới bến đích'}
          </Text>
        </Pressable>

        {/* Hàng nút phụ: Bước 1 "Báo đã đến điểm hẹn" (nếu chưa ARRIVED) HOẶC "Khách vắng mặt (No-Show)" (khi đón khách) */}
        {!isDestination && (
          <View style={styles.secondaryActionsRow}>
            {!isArrived ? (
              <Pressable
                disabled={isSubmitting}
                onPress={() => onMarkArrived(stop)}
                style={styles.arrivedSecondaryBtn}
              >
                <MapPin size={15} color="#0284C7" weight="bold" />
                <Text style={styles.arrivedSecondaryText}>
                  Báo đã đến điểm hẹn (Nhắc khách ra xe)
                </Text>
              </Pressable>
            ) : null}

            {isPickup && (
              <Pressable
                disabled={isSubmitting}
                onPress={() => onPromptNoShow(stop)}
                style={styles.noShowBtn}
              >
                <WarningCircle size={15} color="#DC2626" weight="bold" />
                <Text style={styles.noShowBtnText}>
                  Khách vắng mặt (No-Show)
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#F8FAFC',
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  typeText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: BRAND_COLOR,
    letterSpacing: 0.4,
  },
  etaText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.xs,
    color: Colors.neutral[700],
  },
  subBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  arrivedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  arrivedPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#B45309',
  },
  approachingPill: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  approachingPillText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#1D4ED8',
  },
  clusterPill: {
    backgroundColor: '#E6F9F2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  clusterPillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#008055',
  },
  passengerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  passengerName: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: Colors.neutral[900],
    letterSpacing: -0.2,
  },
  passengerBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  seatBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  seatBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: '#047857',
  },
  passengerPhoneText: {
    fontFamily: FontFamily.medium,
    fontSize: 12,
    color: Colors.neutral[500],
  },
  addressBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  addressIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  addressTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: Colors.neutral[400],
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  passengerAddress: {
    fontFamily: FontFamily.medium,
    fontSize: 13,
    color: Colors.neutral[800],
    lineHeight: 18,
  },
  commActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  commBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapMiniBtn: {
    backgroundColor: '#F1F5F9',
  },
  actionsContainer: {
    gap: 8,
  },
  confirmPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: BRAND_COLOR,
    paddingVertical: 14,
    borderRadius: Radius.md,
  },
  confirmPrimaryText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.sm,
    color: '#FFFFFF',
  },
  secondaryActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  arrivedSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#E0F2FE',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: Radius.md,
  },
  arrivedSecondaryText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#0369A1',
  },
  noShowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#FEE2E2',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: Radius.md,
  },
  noShowBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#DC2626',
  },
  completedHint: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.xs,
    color: Colors.neutral[600],
    lineHeight: 18,
  },
  enRouteWalkChip: {
    alignSelf: 'flex-start',
    marginTop: 5,
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Radius.full,
  },
  enRouteWalkChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#0369A1',
  },
});

