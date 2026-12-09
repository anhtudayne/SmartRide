/**
 * SmartRide — Dedicated Driver GPS Simulator Screen (100% Isolated from REAL Active Trip)
 *
 * Route riêng biệt: `/(driver)/active-trip-simulator`
 * - Tách rời hoàn toàn khỏi `/(driver)/active-trip` (REAL mode) để tuyệt đối không bao giờ
 *   rò rỉ state hay biến màn hình chạy thật thành Simulator khi điều hướng qua lại trong Tabs.
 * - Mô phỏng chuẩn từng chặng: bắt đầu từ điểm xuất phát lúc Đăng chuyến (ORIGIN) -> bấm Chạy chặng ->
 *   tới trạm tự dừng & mở tùy chọn Đón khách / Báo đã đến / Báo trễ / No-Show -> vẽ chặng tiếp theo -> bấm Chạy tiếp.
 */

import React from 'react';
import { ActiveTripScreenBase } from './active-trip';

export default function SimulatorActiveTripScreen() {
  return <ActiveTripScreenBase lockedMode="SIMULATOR" />;
}
