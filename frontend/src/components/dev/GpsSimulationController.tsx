/**
 * SmartRide — Bộ Điều Khiển Mô Phỏng GPS Trực Quan (Sprint 6 Task 6.14 - Test Simulator R5)
 *
 * Cho phép QA / Developer kiểm thử toàn diện luồng Realtime Tracking + Dynamic ETA
 * mà không cần lái xe ngoài thực tế:
 * - Giải mã polyline chặng hiện tại (hoặc nội suy giữa các trạm) thành các bước GPS
 * - Điều khiển Play / Pause / Reset với 3 mức tốc độ: 1x (3s), 2x (1.5s), 5x (0.6s)
 * - Các nút Fast-Forward Event Triggers:
 *   + ⚡ Giả lập Còn 5 phút (ETA <= 5m) -> kích hoạt APPROACHING + DRIVER_ARRIVING
 *   + 📍 Giả lập 'Đã đến' (ARRIVED)
 *   + 👥 Giả lập 'Đã đón khách' (PICKED_UP / COMPLETED)
 *   + 🏁 Giả lập 'Đã trả khách' (DROPPED_OFF / COMPLETED)
 *   + 🎉 Giả lập 'Hoàn tất chuyến' (COMPLETED)
 * - 3 Nút Tiện Ích Kiểm Thử Nâng Cao:
 *   1. ⚠️ Giả lập No-Show / Bỏ qua trạm (SKIPPED -> Cascade huỷ vé & tự động skip DROPOFF)
 *   2. 📡 Giả lập Rớt mạng / Mất kết nối (Toggle Offline Socket -> Kiểm thử Polling 10s)
 *   3. 🎯 Nhảy trực tiếp tới Trạm X (Jump to Stop -> Dịch chuyển tới cách trạm bất kỳ ~100m)
 * - Telemetry Inspector theo dõi trực tiếp các gói tin Socket.IO gửi/nhận
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import Toast from 'react-native-toast-message';
import {
  trackingSocket,
  DriverLocationEventPayload,
  PersonalizedEtaEventPayload,
  StopStatusEventPayload,
  TripStatusEventPayload,
} from '@/services/trackingSocket';
import { trackingSocketService } from '@/services/trackingSocketService';
import {
  DriverTrackingOverviewResponse,
  getDriverTrackingOverview,
  startDriverTrip,
  updateDriverStopStatus,
  completeDriverTrip,
  decodeEncodedPolyline,
} from '@/services/driverService';

export interface GpsSimulationControllerProps {
  tripId: number;
  onStateChanged?: () => void;
}

type SpeedMultiplier = 1 | 2 | 5;

interface TelemetryLogItem {
  id: string;
  time: string;
  direction: 'OUT' | 'IN';
  event: string;
  summary: string;
}

const SPEED_INTERVAL_MS: Record<SpeedMultiplier, number> = {
  1: 3000, // 3.0s / bước (nhịp GPS chuẩn)
  2: 1500, // 1.5s / bước
  5: 600,  // 0.6s / bước (tua nhanh cao tốc - kiểm thử Minimum Cooldown 5s)
};

function interpolatePoints(
  start: { latitude: number; longitude: number },
  end: { latitude: number; longitude: number },
  steps = 25,
): Array<{ latitude: number; longitude: number }> {
  const result: Array<{ latitude: number; longitude: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const ratio = i / steps;
    result.push({
      latitude: start.latitude + (end.latitude - start.latitude) * ratio,
      longitude: start.longitude + (end.longitude - start.longitude) * ratio,
    });
  }
  return result;
}

function computeBearing(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export const GpsSimulationController: React.FC<GpsSimulationControllerProps> = ({
  tripId,
  onStateChanged,
}) => {
  const [overview, setOverview] = useState<DriverTrackingOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [actionBusy, setActionBusy] = useState<boolean>(false);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<SpeedMultiplier>(1);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(
    trackingSocket.isSimulatedOffline(),
  );
  const [telemetryLogs, setTelemetryLogs] = useState<TelemetryLogItem[]>([]);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const appendLog = useCallback(
    (direction: 'OUT' | 'IN', event: string, summary: string) => {
      const now = new Date();
      const timeStr = now.toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setTelemetryLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          time: timeStr,
          direction,
          event,
          summary,
        },
        ...prev.slice(0, 29),
      ]);
    },
    [],
  );

  const fetchOverview = useCallback(async () => {
    if (!tripId || Number.isNaN(tripId)) return;
    setLoading(true);
    try {
      const data = await getDriverTrackingOverview(tripId);
      setOverview(data);
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Không tải được dữ liệu chuyến đi',
        text2: err?.response?.data?.message || err?.message || 'Vui lòng kiểm tra Trip ID',
      });
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  // Đăng ký lắng nghe Socket.IO Telemetry
  useEffect(() => {
    if (!tripId || simulatedOffline) return;

    trackingSocket.subscribeTrip(tripId);
    const socket = trackingSocket.getSocket();
    if (!socket) return;

    const handleDriverLocation = (data: DriverLocationEventPayload) => {
      if (Number(data.tripId) !== Number(tripId)) return;
      appendLog(
        'IN',
        'driver:location',
        `(${data.lat.toFixed(5)}, ${data.lng.toFixed(5)}) • ${Math.round(data.speed || 0)} km/h`,
      );
    };

    const handlePersonalizedEta = (data: PersonalizedEtaEventPayload) => {
      if (Number(data.tripId) !== Number(tripId)) return;
      appendLog(
        'IN',
        'eta:update (Private)',
        `Stop #${data.stopOrder} (${data.stopType}): còn ${data.etaMin}p • ${data.progressPercent}% • ${data.journeyStatus}`,
      );
    };

    const handleStopStatus = (data: StopStatusEventPayload) => {
      if (Number(data.tripId) !== Number(tripId)) return;
      appendLog(
        'IN',
        'stop:status',
        `Stop ID ${data.stopId} (${data.stopType}) -> ${data.status}`,
      );
      fetchOverview();
      onStateChanged?.();
    };

    const handleTripStatus = (data: TripStatusEventPayload) => {
      if (Number(data.tripId) !== Number(tripId)) return;
      appendLog('IN', 'trip:status', `Trip #${data.tripId} -> ${data.status}`);
      fetchOverview();
      onStateChanged?.();
    };

    socket.on('driver:location', handleDriverLocation);
    socket.on('eta:update', handlePersonalizedEta);
    socket.on('stop:status', handleStopStatus);
    socket.on('trip:status', handleTripStatus);

    return () => {
      socket.off('driver:location', handleDriverLocation);
      socket.off('eta:update', handlePersonalizedEta);
      socket.off('stop:status', handleStopStatus);
      socket.off('trip:status', handleTripStatus);
    };
  }, [tripId, simulatedOffline, appendLog, fetchOverview, onStateChanged]);

  // Xác định điểm dừng kế tiếp chưa hoàn tất
  const nextActiveStop = useMemo(() => {
    if (!overview?.routeStops?.length) return null;
    return (
      overview.routeStops.find(
        (s) =>
          (s.stopType === 'PICKUP' || s.stopType === 'DROPOFF') &&
          (s.status === 'PENDING' || s.status === 'APPROACHING' || s.status === 'ARRIVED'),
      ) ||
      overview.routeStops.find(
        (s) => s.status === 'PENDING' || s.status === 'APPROACHING' || s.status === 'ARRIVED',
      ) ||
      null
    );
  }, [overview]);

  // Giải mã danh sách toạ độ mô phỏng từ currentLeg.polyline hoặc nội suy giữa các trạm
  const simulationPoints = useMemo(() => {
    if (overview?.currentLeg?.polyline) {
      const decoded = decodeEncodedPolyline(overview.currentLeg.polyline);
      if (decoded.length >= 2) {
        return decoded;
      }
    }

    if (overview?.routeStops && overview.routeStops.length >= 2) {
      const allPts: Array<{ latitude: number; longitude: number }> = [];
      for (let i = 0; i < overview.routeStops.length - 1; i++) {
        const a = overview.routeStops[i];
        const b = overview.routeStops[i + 1];
        const segment = interpolatePoints(
          { latitude: a.lat, longitude: a.lng },
          { latitude: b.lat, longitude: b.lng },
          20,
        );
        if (i > 0) segment.shift();
        allPts.push(...segment);
      }
      if (allPts.length >= 2) return allPts;
    }

    // Fallback toạ độ mặc định nếu chuyến chưa có polyline
    const fallbackStart = overview?.currentLocation
      ? { latitude: overview.currentLocation.lat, longitude: overview.currentLocation.lng }
      : { latitude: 10.7769, longitude: 106.7009 };
    const fallbackEnd = nextActiveStop
      ? { latitude: nextActiveStop.lat, longitude: nextActiveStop.lng }
      : { latitude: 10.7885, longitude: 106.7152 };

    return interpolatePoints(fallbackStart, fallbackEnd, 30);
  }, [overview, nextActiveStop]);

  const totalSteps = Math.max(1, simulationPoints.length);
  const progressPct = Math.min(
    100,
    Math.round(((stepIndex + 1) / totalSteps) * 100),
  );

  // Phát 1 bước toạ độ GPS qua Socket.IO
  const emitStepLocation = useCallback(
    (idx: number) => {
      const pt = simulationPoints[idx];
      if (!pt) return;

      const prevPt = idx > 0 ? simulationPoints[idx - 1] : pt;
      const heading =
        idx > 0
          ? Math.round(
              computeBearing(
                prevPt.latitude,
                prevPt.longitude,
                pt.latitude,
                pt.longitude,
              ),
            )
          : 85;
      const simulatedSpeedKmh = speedMultiplier === 5 ? 65 : speedMultiplier === 2 ? 50 : 42;

      const payload: DriverLocationEventPayload = {
        tripId,
        lat: pt.latitude,
        lng: pt.longitude,
        speed: simulatedSpeedKmh,
        heading,
        timestamp: new Date().toISOString(),
      };

      trackingSocket.emitDriverLocation(payload);
      appendLog(
        'OUT',
        'driver:location',
        `Bước ${idx + 1}/${totalSteps} (${pt.latitude.toFixed(5)}, ${pt.longitude.toFixed(5)}) • ${simulatedSpeedKmh}km/h`,
      );
    },
    [simulationPoints, speedMultiplier, tripId, totalSteps, appendLog],
  );

  // Quản lý bộ đếm chạy tự động theo tốc độ 1x / 2x / 5x
  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (!isPlaying) return;

    const intervalMs = SPEED_INTERVAL_MS[speedMultiplier];
    timerRef.current = setInterval(() => {
      setStepIndex((prev) => {
        const nextIdx = prev + 1;
        if (nextIdx >= simulationPoints.length) {
          setIsPlaying(false);
          return prev;
        }
        emitStepLocation(nextIdx);
        return nextIdx;
      });
    }, intervalMs);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isPlaying, speedMultiplier, simulationPoints.length, emitStepLocation]);

  // ─── Điều khiển cơ bản: Play / Pause / Reset ───
  const handleTogglePlay = () => {
    if (simulatedOffline) {
      Toast.show({
        type: 'info',
        text1: 'Đang ở chế độ Giả lập Mất mạng',
        text2: 'Hãy bật lại kết nối Socket trước khi phát GPS tự động.',
      });
      return;
    }
    if (!isPlaying) {
      emitStepLocation(stepIndex);
    }
    setIsPlaying((prev) => !prev);
  };

  const handleReset = () => {
    setIsPlaying(false);
    setStepIndex(0);
    emitStepLocation(0);
    Toast.show({
      type: 'info',
      text1: 'Đã reset vị trí xe về điểm đầu chặng',
    });
  };

  // ─── Fast-Forward Event Triggers ───

  // 0. Bắt đầu chuyến (nếu chuyến chưa IN_PROGRESS)
  const handleTriggerStartTrip = async () => {
    setActionBusy(true);
    try {
      await startDriverTrip(tripId);
      appendLog('OUT', 'PATCH /start', `Trip #${tripId} -> IN_PROGRESS`);
      Toast.show({
        type: 'success',
        text1: 'Đã bắt đầu chuyến đi (IN_PROGRESS)',
      });
      await fetchOverview();
      onStateChanged?.();
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Lỗi bắt đầu chuyến',
        text2: err?.response?.data?.message || err?.message,
      });
    } finally {
      setActionBusy(false);
    }
  };

  // 1. ⚡ Giả lập vào ngưỡng Còn 5 phút (ETA <= 5m)
  const handleTriggerGeofence = () => {
    if (!nextActiveStop) {
      Toast.show({ type: 'info', text1: 'Không còn điểm dừng nào đang chờ' });
      return;
    }
    // Dịch toạ độ cách điểm dừng ~2,200m (khoảng 0.018 độ vĩ tuyến)
    const nearLat = nextActiveStop.lat - 0.018;
    const nearLng = nextActiveStop.lng;

    trackingSocket.emitDriverLocation({
      tripId,
      lat: nearLat,
      lng: nearLng,
      speed: 36,
      heading: 60,
      timestamp: new Date().toISOString(),
    });

    appendLog(
      'OUT',
      'Còn 5 phút (ETA <= 5m)',
      `Đặt xe cách Trạm #${nextActiveStop.stopOrder} ~2,200m (36 km/h) -> Kích hoạt APPROACHING (ETA <= 5m)`,
    );
    Toast.show({
      type: 'success',
      text1: '⚡ Đã đưa xe vào ngưỡng Còn 5 phút (ETA <= 5m)',
      text2: `Trạm #${nextActiveStop.stopOrder}: ${nextActiveStop.passengerName || nextActiveStop.address}`,
    });
  };

  // 2. 📍 Giả lập 'Đã đến' (ARRIVED)
  const handleTriggerArrived = async () => {
    if (!nextActiveStop) {
      Toast.show({ type: 'info', text1: 'Không còn điểm dừng nào đang chờ' });
      return;
    }
    setActionBusy(true);
    try {
      await updateDriverStopStatus(tripId, nextActiveStop.id, {
        status: 'ARRIVED',
      });
      trackingSocket.emitDriverStopStatus({
        tripId,
        stopId: nextActiveStop.id,
        status: 'ARRIVED',
      });
      appendLog(
        'OUT',
        'PATCH /stops/status',
        `Stop #${nextActiveStop.stopOrder} (ID ${nextActiveStop.id}) -> ARRIVED`,
      );
      Toast.show({
        type: 'success',
        text1: `📍 Đã cập nhật ARRIVED tại Trạm #${nextActiveStop.stopOrder}`,
      });
      await fetchOverview();
      onStateChanged?.();
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Không thể cập nhật ARRIVED',
        text2: err?.response?.data?.message || err?.message,
      });
    } finally {
      setActionBusy(false);
    }
  };

  // 3 & 4. 👥 Giả lập 'Đã đón [Khách]' (PICKED_UP) / 🏁 'Đã trả [Khách]' (DROPPED_OFF)
  const handleTriggerCompleteStop = async (expectedType?: 'PICKUP' | 'DROPOFF') => {
    const targetStop =
      (expectedType
        ? overview?.routeStops?.find(
            (s) =>
              s.stopType === expectedType &&
              (s.status === 'PENDING' ||
                s.status === 'APPROACHING' ||
                s.status === 'ARRIVED'),
          )
        : nextActiveStop) || nextActiveStop;

    if (!targetStop) {
      Toast.show({
        type: 'info',
        text1: 'Không tìm thấy trạm phù hợp để hoàn tất',
      });
      return;
    }

    setActionBusy(true);
    try {
      // Nếu trạm chưa ARRIVED, chuyển sang ARRIVED trước để đảm bảo đúng vòng đời
      if (targetStop.status !== 'ARRIVED') {
        await updateDriverStopStatus(tripId, targetStop.id, {
          status: 'ARRIVED',
        });
      }
      const res = await updateDriverStopStatus(tripId, targetStop.id, {
        status: 'COMPLETED',
      });
      trackingSocket.emitDriverStopStatus({
        tripId,
        stopId: targetStop.id,
        status: 'COMPLETED',
      });
      setStepIndex(0);
      appendLog(
        'OUT',
        'PATCH /stops/status',
        `Stop #${targetStop.stopOrder} (${targetStop.stopType}) -> COMPLETED${
          res.nextLeg ? ` • NextLeg StopID=${res.nextLeg.targetStopId}` : ''
        }`,
      );
      Toast.show({
        type: 'success',
        text1:
          targetStop.stopType === 'PICKUP'
            ? `👥 Đã đón khách: ${targetStop.passengerName || `Trạm #${targetStop.stopOrder}`}`
            : `🏁 Đã trả khách: ${targetStop.passengerName || `Trạm #${targetStop.stopOrder}`}`,
      });
      await fetchOverview();
      onStateChanged?.();
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Không thể hoàn tất điểm dừng',
        text2: err?.response?.data?.message || err?.message,
      });
    } finally {
      setActionBusy(false);
    }
  };

  // 5. 🎉 Giả lập 'Hoàn tất chuyến' (COMPLETED)
  const handleTriggerCompleteTrip = async () => {
    setActionBusy(true);
    try {
      const res = await completeDriverTrip(tripId);
      setIsPlaying(false);
      appendLog(
        'OUT',
        'PATCH /complete',
        `Trip #${tripId} -> COMPLETED • Doanh thu: ${res.totalEarnings?.toLocaleString('vi-VN')}đ`,
      );
      Toast.show({
        type: 'success',
        text1: '🎉 Chuyến đi đã hoàn tất (COMPLETED)!',
        text2: `Hoàn thành: ${res.completedBookingsCount} vé • No-Show: ${res.noShowBookingsCount} vé`,
      });
      await fetchOverview();
      onStateChanged?.();
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Chưa đủ điều kiện hoàn tất chuyến',
        text2: err?.response?.data?.message || err?.message,
      });
    } finally {
      setActionBusy(false);
    }
  };

  // ─── 3 Nút Tiện Ích Kiểm Thử Nâng Cao ───

  // Tiện ích 1: ⚠️ Giả lập No-Show / Bỏ qua trạm (SKIPPED)
  const handleTriggerNoShowSkip = async () => {
    if (!nextActiveStop) {
      Toast.show({ type: 'info', text1: 'Không có trạm đang chờ để bỏ qua' });
      return;
    }
    setActionBusy(true);
    try {
      if (nextActiveStop.status !== 'ARRIVED') {
        await updateDriverStopStatus(tripId, nextActiveStop.id, {
          status: 'ARRIVED',
        });
      }
      const res = await updateDriverStopStatus(tripId, nextActiveStop.id, {
        status: 'SKIPPED',
        note: 'Giả lập khách vắng mặt sau 5 phút chờ (Simulator R5)',
      });
      appendLog(
        'OUT',
        'No-Show Cascade',
        `Stop #${nextActiveStop.stopOrder} -> SKIPPED • Cascaded: [${(res.cascadedStopIds || []).join(', ')}]`,
      );
      Toast.show({
        type: 'info',
        text1: `⚠️ Đã xử lý No-Show tại Trạm #${nextActiveStop.stopOrder}`,
        text2: 'Backend đã tự động huỷ vé (NO_SHOW) và bỏ qua trạm trả tương ứng.',
      });
      await fetchOverview();
      onStateChanged?.();
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: 'Lỗi giả lập No-Show',
        text2: err?.response?.data?.message || err?.message,
      });
    } finally {
      setActionBusy(false);
    }
  };

  // Tiện ích 2: 📡 Giả lập Rớt mạng / Mất kết nối (Toggle Offline Socket)
  const handleToggleOfflineSocket = () => {
    const nextOffline = !simulatedOffline;
    setIsPlaying(false);
    setSimulatedOffline(nextOffline);
    trackingSocket.setSimulatedOffline(nextOffline);
    trackingSocketService.setSimulatedOffline(nextOffline);

    if (!nextOffline && tripId) {
      trackingSocket.subscribeTrip(tripId);
    }

    appendLog(
      'OUT',
      'Socket Network',
      nextOffline
        ? '📡 ĐÃ NGẮT SOCKET (Offline Mode) -> Kích hoạt HTTP Polling 10s'
        : '🟢 ĐÃ KHÔI PHỤC SOCKET (Online Mode) -> Đồng bộ WebSocket realtime',
    );

    Toast.show({
      type: nextOffline ? 'info' : 'success',
      text1: nextOffline
        ? '📡 Đã ngắt WebSocket (Giả lập rớt mạng)'
        : '🟢 Đã kết nối lại WebSocket thành công',
      text2: nextOffline
        ? 'Màn hình Hành khách sẽ tự động chuyển sang HTTP Polling dự phòng mỗi 10s.'
        : 'Luồng sự kiện realtime đã hoạt động trở lại.',
    });
  };

  // Tiện ích 3: 🎯 Nhảy trực tiếp tới Trạm X (Jump to Stop)
  const handleJumpToStop = (stop: DriverTrackingOverviewResponse['routeStops'][number]) => {
    // Dịch chuyển xe tới vị trí cách trạm được chọn ~100m
    const jumpLat = stop.lat - 0.0008;
    const jumpLng = stop.lng - 0.0004;

    trackingSocket.emitDriverLocation({
      tripId,
      lat: jumpLat,
      lng: jumpLng,
      speed: 30,
      heading: 75,
      timestamp: new Date().toISOString(),
    });

    appendLog(
      'OUT',
      'Jump to Stop',
      `🎯 Dịch chuyển tới cách Trạm #${stop.stopOrder} (${stop.stopType}) ~100m`,
    );

    Toast.show({
      type: 'success',
      text1: `🎯 Đã nhảy tới gần Trạm #${stop.stopOrder}`,
      text2: `${stop.passengerName ? `${stop.passengerName} • ` : ''}${stop.address}`,
    });
  };

  return (
    <View style={styles.container}>
      {/* Header Trạng thái Chuyến & Trạm hiện tại */}
      <View style={styles.statusCard}>
        <View style={styles.statusHeaderRow}>
          <View>
            <Text style={styles.tripTitle}>
              Chuyến #{tripId} •{' '}
              <Text style={styles.tripStatusHighlight}>
                {overview?.status || 'ĐANG TẢI...'}
              </Text>
            </Text>
            <Text style={styles.subStatusText}>
              {nextActiveStop
                ? `Trạm kế (#${nextActiveStop.stopOrder} - ${nextActiveStop.stopType}): ${
                    nextActiveStop.passengerName || nextActiveStop.address
                  } [${nextActiveStop.status}]`
                : 'Tất cả điểm dừng đã xử lý xong'}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={fetchOverview}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#00B37E" />
            ) : (
              <Text style={styles.refreshBtnText}>↻ Làm mới</Text>
            )}
          </TouchableOpacity>
        </View>

        {overview?.status && overview.status !== 'IN_PROGRESS' && overview.status !== 'COMPLETED' && (
          <TouchableOpacity
            style={styles.startTripBannerBtn}
            onPress={handleTriggerStartTrip}
            disabled={actionBusy}
          >
            <Text style={styles.startTripBannerText}>
              🚀 Chuyến chưa xuất phát — Bấm để Bắt đầu chuyến (IN_PROGRESS)
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Bộ điều khiển hành trình theo Polyline + Speed Controller */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>1. Bộ phát hành trình Polyline</Text>
          <Text style={styles.stepCounterBadge}>
            Bước {stepIndex + 1}/{totalSteps} ({progressPct}%)
          </Text>
        </View>

        {/* Thanh tiến độ mô phỏng */}
        <View style={styles.simProgressTrack}>
          <View style={[styles.simProgressFill, { width: `${progressPct}%` }]} />
        </View>

        {/* Nút Play / Pause / Reset */}
        <View style={styles.playbackRow}>
          <TouchableOpacity
            style={[
              styles.playButton,
              isPlaying ? styles.pauseButtonActive : styles.playButtonActive,
            ]}
            onPress={handleTogglePlay}
          >
            <Text style={styles.playButtonText}>
              {isPlaying ? '⏸ Tạm dừng' : '▶ Bắt đầu mô phỏng'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.resetButton} onPress={handleReset}>
            <Text style={styles.resetButtonText}>↺ Reset về điểm đầu</Text>
          </TouchableOpacity>
        </View>

        {/* Speed Controller: 1x / 2x / 5x */}
        <View style={styles.speedRow}>
          <Text style={styles.speedLabel}>Tốc độ phát GPS:</Text>
          <View style={styles.speedPills}>
            {([1, 2, 5] as SpeedMultiplier[]).map((spd) => {
              const active = speedMultiplier === spd;
              return (
                <TouchableOpacity
                  key={spd}
                  style={[styles.speedPill, active && styles.speedPillActive]}
                  onPress={() => setSpeedMultiplier(spd)}
                >
                  <Text
                    style={[
                      styles.speedPillText,
                      active && styles.speedPillTextActive,
                    ]}
                  >
                    {spd}x ({SPEED_INTERVAL_MS[spd] / 1000}s)
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        <Text style={styles.cooldownHint}>
          🛡️ Bảo vệ Quota API: Ở mức 5x (0.6s/bước), Backend tự động khoá Minimum Cooldown 5s giữa 2 lần gọi VietMap Route API.
        </Text>
      </View>

      {/* Các nút Trigger Nhanh Sự Kiện Nghiệp Vụ */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>
          2. Trigger Nhanh Sự Kiện Nghiệp Vụ (Fast-Forward)
        </Text>

        <View style={styles.triggersGrid}>
          <TouchableOpacity
            style={[styles.triggerBtn, styles.triggerAmber]}
            onPress={handleTriggerGeofence}
            disabled={actionBusy}
          >
            <Text style={styles.triggerBtnText}>
              ⚡ Còn 5 phút (ETA &lt;= 5m)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.triggerBtn, styles.triggerBlue]}
            onPress={handleTriggerArrived}
            disabled={actionBusy}
          >
            <Text style={styles.triggerBtnText}>
              📍 Giả lập 'Đã đến' (ARRIVED)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.triggerBtn, styles.triggerEmerald]}
            onPress={() => handleTriggerCompleteStop('PICKUP')}
            disabled={actionBusy}
          >
            <Text style={styles.triggerBtnText}>
              👥 Giả lập 'Đã đón' (PICKED_UP)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.triggerBtn, styles.triggerIndigo]}
            onPress={() => handleTriggerCompleteStop('DROPOFF')}
            disabled={actionBusy}
          >
            <Text style={styles.triggerBtnText}>
              🏁 Giả lập 'Đã trả' (DROPPED_OFF)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.triggerBtn, styles.triggerDarkFull]}
            onPress={handleTriggerCompleteTrip}
            disabled={actionBusy}
          >
            <Text style={styles.triggerBtnText}>
              🎉 Giả lập 'Hoàn tất chuyến' (COMPLETED)
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 3 Nút Tiện Ích Kiểm Thử Nâng Cao */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>
          3. Tiện Ích Kiểm Thử Nâng Cao (Edge Cases & Resilience)
        </Text>

        <View style={styles.advancedButtonsRow}>
          <TouchableOpacity
            style={[styles.advancedBtn, styles.noShowBtn]}
            onPress={handleTriggerNoShowSkip}
            disabled={actionBusy}
          >
            <Text style={styles.noShowBtnTitle}>
              ⚠️ Giả lập No-Show / Bỏ qua trạm
            </Text>
            <Text style={styles.noShowBtnSub}>
              Cascade SKIPPED + Huỷ vé NO_SHOW + Tự skip trạm trả
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.advancedBtn,
              simulatedOffline ? styles.offlineBtnActive : styles.offlineBtn,
            ]}
            onPress={handleToggleOfflineSocket}
          >
            <Text style={styles.offlineBtnTitle}>
              📡 {simulatedOffline ? 'Bật lại kết nối Socket' : 'Giả lập Rớt mạng (Offline Socket)'}
            </Text>
            <Text style={styles.offlineBtnSub}>
              {simulatedOffline
                ? 'Đang ngắt Socket — Client đang chạy HTTP Polling 10s'
                : 'Ngắt Socket.IO để test cơ chế Dual-Channel Fallback 10s'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Bộ chọn Nhảy trực tiếp tới Trạm X (Jump to Stop) */}
        <Text style={styles.jumpSectionLabel}>
          🎯 Nhảy trực tiếp tới Trạm X (Jump to Stop ~100m):
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.jumpStopsScroll}
        >
          {(overview?.routeStops || []).map((stop) => {
            const isDone = stop.status === 'COMPLETED' || stop.status === 'SKIPPED';
            const isCurrent = nextActiveStop?.id === stop.id;
            return (
              <TouchableOpacity
                key={stop.id}
                style={[
                  styles.jumpStopChip,
                  isCurrent && styles.jumpStopChipCurrent,
                  isDone && styles.jumpStopChipDone,
                ]}
                onPress={() => handleJumpToStop(stop)}
              >
                <Text style={styles.jumpStopOrder}>
                  Trạm #{stop.stopOrder} • {stop.stopType}
                </Text>
                <Text style={styles.jumpStopName} numberOfLines={1}>
                  {stop.passengerName || stop.address}
                </Text>
                <Text style={styles.jumpStopStatus}>[{stop.status}]</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Telemetry Inspector */}
      <View style={styles.telemetryCard}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.telemetryTitle}>
            📡 Socket.IO Telemetry Inspector
          </Text>
          <TouchableOpacity onPress={() => setTelemetryLogs([])}>
            <Text style={styles.clearLogText}>Xoá log</Text>
          </TouchableOpacity>
        </View>

        {telemetryLogs.length === 0 ? (
          <Text style={styles.emptyLogText}>
            Chưa có gói tin nào. Hãy bấm "▶ Bắt đầu mô phỏng" hoặc các nút Trigger ở trên.
          </Text>
        ) : (
          telemetryLogs.map((log) => (
            <View key={log.id} style={styles.logRow}>
              <Text
                style={[
                  styles.logBadge,
                  log.direction === 'OUT' ? styles.logOut : styles.logIn,
                ]}
              >
                {log.direction}
              </Text>
              <View style={styles.logContent}>
                <Text style={styles.logEvent}>
                  [{log.time}] {log.event}
                </Text>
                <Text style={styles.logSummary}>{log.summary}</Text>
              </View>
            </View>
          ))
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  statusCard: {
    backgroundColor: '#0F172A',
    borderRadius: 14,
    padding: 14,
  },
  statusHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  tripTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  tripStatusHighlight: {
    color: '#34D399',
  },
  subStatusText: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 4,
  },
  refreshBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  refreshBtnText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '600',
  },
  startTripBannerBtn: {
    marginTop: 10,
    backgroundColor: '#059669',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  startTripBannerText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  stepCounterBadge: {
    fontSize: 12,
    fontWeight: '700',
    color: '#047857',
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  simProgressTrack: {
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 12,
  },
  simProgressFill: {
    height: '100%',
    backgroundColor: '#00B37E',
    borderRadius: 999,
  },
  playbackRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  playButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  playButtonActive: {
    backgroundColor: '#00B37E',
  },
  pauseButtonActive: {
    backgroundColor: '#F59E0B',
  },
  playButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  resetButton: {
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  resetButtonText: {
    color: '#334155',
    fontWeight: '600',
    fontSize: 13,
  },
  speedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  speedLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  speedPills: {
    flexDirection: 'row',
    gap: 6,
  },
  speedPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  speedPillActive: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  speedPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  speedPillTextActive: {
    color: '#FFFFFF',
  },
  cooldownHint: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16,
  },
  triggersGrid: {
    gap: 8,
    marginTop: 4,
  },
  triggerBtn: {
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  triggerAmber: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  triggerBlue: {
    backgroundColor: '#DBEAFE',
    borderWidth: 1,
    borderColor: '#3B82F6',
  },
  triggerEmerald: {
    backgroundColor: '#D1FAE5',
    borderWidth: 1,
    borderColor: '#10B981',
  },
  triggerIndigo: {
    backgroundColor: '#E0E7FF',
    borderWidth: 1,
    borderColor: '#6366F1',
  },
  triggerDarkFull: {
    backgroundColor: '#0F172A',
  },
  triggerBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  advancedButtonsRow: {
    gap: 8,
    marginTop: 6,
    marginBottom: 12,
  },
  advancedBtn: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  noShowBtn: {
    backgroundColor: '#FEF2F2',
    borderColor: '#EF4444',
  },
  noShowBtnTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#B91C1C',
  },
  noShowBtnSub: {
    fontSize: 11,
    color: '#991B1B',
    marginTop: 2,
  },
  offlineBtn: {
    backgroundColor: '#F8FAFC',
    borderColor: '#94A3B8',
  },
  offlineBtnActive: {
    backgroundColor: '#FFFBEB',
    borderColor: '#D97706',
  },
  offlineBtnTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  offlineBtnSub: {
    fontSize: 11,
    color: '#475569',
    marginTop: 2,
  },
  jumpSectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 8,
  },
  jumpStopsScroll: {
    gap: 8,
    paddingBottom: 4,
  },
  jumpStopChip: {
    width: 155,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  jumpStopChipCurrent: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  jumpStopChipDone: {
    opacity: 0.6,
  },
  jumpStopOrder: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
  },
  jumpStopName: {
    fontSize: 12,
    color: '#334155',
    marginVertical: 2,
  },
  jumpStopStatus: {
    fontSize: 10,
    fontWeight: '600',
    color: '#059669',
  },
  telemetryCard: {
    backgroundColor: '#0F172A',
    borderRadius: 14,
    padding: 14,
  },
  telemetryTitle: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
  },
  clearLogText: {
    color: '#94A3B8',
    fontSize: 12,
  },
  emptyLogText: {
    color: '#64748B',
    fontSize: 12,
    fontStyle: 'italic',
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1E293B',
  },
  logBadge: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  logOut: {
    backgroundColor: '#0284C7',
    color: '#FFFFFF',
  },
  logIn: {
    backgroundColor: '#059669',
    color: '#FFFFFF',
  },
  logContent: {
    flex: 1,
  },
  logEvent: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },
  logSummary: {
    color: '#94A3B8',
    fontSize: 11,
    marginTop: 1,
  },
});

export default GpsSimulationController;
