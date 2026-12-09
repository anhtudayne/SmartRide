/**
 * SmartRide — Tiện ích dùng chung xử lý địa chỉ & nhãn chế độ Đón/Trả Dọc Tuyến (EN_ROUTE 20 km)
 * Đồng bộ hiển thị giữa Backend (`EnRouteMeetingPointService`, `ServiceMode.EN_ROUTE`)
 * và toàn bộ màn hình Hành khách + Tài xế.
 */

export type ServiceModeValue = 'DOOR_TO_DOOR' | 'EN_ROUTE' | string | null | undefined;

export interface ParsedEnRouteAddress {
  cleanAddress: string;
  walkNote?: string;
  walkDistanceText?: string;
  walkMeters?: number;
  isEnRoute: boolean;
  isGasStation: boolean;
}

export interface ServiceModeSummary {
  shortLabel: string;
  detailLabel: string;
  isFullDoorToDoor: boolean;
  hasEnRoutePickup: boolean;
  hasEnRouteDropoff: boolean;
}

/** Định dạng khoảng cách tự di chuyển gọn mắt ("~1.2 km" hoặc "~350m") */
export function formatWalkDistance(meters?: number | null): string {
  if (!meters || !Number.isFinite(meters) || meters <= 0) return '';
  if (meters >= 1000) {
    const kmStr = (meters / 1000).toFixed(1).replace(/\.0$/, '');
    return `~${kmStr} km`;
  }
  return `~${Math.round(meters)}m`;
}

/**
 * Chuẩn hoá địa chỉ đón/trả từ DB (`bookings` / `route_stops`) sang địa chỉ sạch + chip khoảng cách tự di chuyển.
 * Hỗ trợ đầy đủ cả định dạng Trạm Xăng mới lẫn định dạng cũ:
 * - "Cửa hàng Xăng dầu Petrolimex Số 12 — QL51, Bà Rịa (Đón dọc tuyến • khách tự di chuyển ~1.2km)"
 * - "Điểm đón trên tuyến chính (Khách tự di chuyển ~820m): Quốc lộ 1A, Tam Kỳ"
 * - "Điểm trả trên tuyến (Khách tự di chuyển ~4644m): 123 Nguyễn Văn Linh"
 */
export function parseEnRouteAddress(
  raw?: string | null,
  options?: {
    mode?: ServiceModeValue;
    forDriver?: boolean;
  },
): ParsedEnRouteAddress {
  const text = (raw || '').trim();
  const modeIsEnRoute = options?.mode === 'EN_ROUTE';
  if (!text) {
    return {
      cleanAddress: 'Đang cập nhật địa chỉ',
      isEnRoute: modeIsEnRoute,
      isGasStation: false,
    };
  }

  let walkMeters: number | undefined;
  let walkDistanceText: string | undefined;
  const walkMatch = text.match(/khách tự di chuyển\s*~?\s*(\d+(?:\.\d+)?)\s*(km|m)\b/i);
  if (walkMatch) {
    const val = parseFloat(walkMatch[1]);
    const unit = walkMatch[2].toLowerCase();
    if (!Number.isNaN(val)) {
      walkMeters = unit === 'km' ? Math.round(val * 1000) : Math.round(val);
      walkDistanceText = formatWalkDistance(walkMeters);
    }
  }

  const hasEnRouteTextMarker =
    /\(\s*(?:(?:đón|trả)\s+dọc\s+tuyến\s*[•·-]\s*)?khách tự di chuyển[^)]*\)/i.test(text) ||
    /^Điểm\s+(?:đón|trả)\s+trên\s+tuyến/i.test(text);

  const cleanAddress = text
    .replace(/^Điểm\s+(?:đón|trả)\s+trên\s+tuyến(?:\s+chính)?\s*(?:\([^)]*\))?\s*:\s*/i, '')
    .replace(/\s*\(\s*(?:(?:đón|trả)\s+dọc\s+tuyến\s*[•·-]\s*)?khách tự di chuyển[^)]*\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const finalAddress = cleanAddress || text;
  const isEnRoute = modeIsEnRoute || hasEnRouteTextMarker;
  const isGasStation =
    isEnRoute &&
    /(?:trạm xăng|cây xăng|xăng dầu|petrolimex|pvoil|pv oil|comeco|mipec|shell|caltex|totalenergies)/i.test(
      finalAddress,
    );

  const walkNote = walkDistanceText
    ? options?.forDriver
      ? `Khách tự di chuyển ${walkDistanceText}`
      : `Bạn tự di chuyển ${walkDistanceText}`
    : undefined;

  return {
    cleanAddress: finalAddress,
    walkNote,
    walkDistanceText,
    walkMeters,
    isEnRoute,
    isGasStation,
  };
}

/**
 * Trả về bộ nhãn chính xác cho cả 4 tổ hợp Đón × Trả:
 * 1. DOOR_TO_DOOR + DOOR_TO_DOOR -> "Đón trả tận nơi"
 * 2. EN_ROUTE     + DOOR_TO_DOOR -> "Đón dọc tuyến • Trả tận nơi"
 * 3. DOOR_TO_DOOR + EN_ROUTE     -> "Đón tận nơi • Trả dọc tuyến"
 * 4. EN_ROUTE     + EN_ROUTE     -> "Đón & trả dọc tuyến"
 */
export function getServiceModeSummary(
  pickupMode?: ServiceModeValue,
  dropoffMode?: ServiceModeValue,
  fallback?: { pickupEnRoute?: boolean; dropoffEnRoute?: boolean },
): ServiceModeSummary {
  const hasEnRoutePickup =
    pickupMode === 'EN_ROUTE' || Boolean(fallback?.pickupEnRoute);
  const hasEnRouteDropoff =
    dropoffMode === 'EN_ROUTE' || Boolean(fallback?.dropoffEnRoute);

  if (!hasEnRoutePickup && !hasEnRouteDropoff) {
    return {
      shortLabel: 'Đón trả tận nơi',
      detailLabel: 'Đón trả tận nơi',
      isFullDoorToDoor: true,
      hasEnRoutePickup: false,
      hasEnRouteDropoff: false,
    };
  }

  if (hasEnRoutePickup && hasEnRouteDropoff) {
    return {
      shortLabel: 'Đón & trả dọc tuyến',
      detailLabel: 'Đón & trả dọc tuyến',
      isFullDoorToDoor: false,
      hasEnRoutePickup: true,
      hasEnRouteDropoff: true,
    };
  }

  if (hasEnRoutePickup) {
    return {
      shortLabel: 'Đón dọc tuyến',
      detailLabel: 'Đón dọc tuyến • Trả tận nơi',
      isFullDoorToDoor: false,
      hasEnRoutePickup: true,
      hasEnRouteDropoff: false,
    };
  }

  return {
    shortLabel: 'Trả dọc tuyến',
    detailLabel: 'Đón tận nơi • Trả dọc tuyến',
    isFullDoorToDoor: false,
    hasEnRoutePickup: false,
    hasEnRouteDropoff: true,
  };
}

/** Tính thời gian giữ chỗ còn lại cho vé PENDING (mặc định 10 phút) */
export function formatHoldRemainingLabel(
  createdAt?: string | null,
  holdMinutes = 10,
  nowMs = Date.now(),
): string {
  if (!createdAt) return `Giữ chỗ ${holdMinutes}p`;
  const createdMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdMs)) return `Giữ chỗ ${holdMinutes}p`;
  const expiresMs = createdMs + holdMinutes * 60 * 1000;
  const remainingSec = Math.floor((expiresMs - nowMs) / 1000);
  if (remainingSec <= 0) return 'Sắp hết hạn giữ chỗ';
  const mins = Math.ceil(remainingSec / 60);
  return `Giữ chỗ còn ${mins}p`;
}

/**
 * Làm sạch tên người dùng (xoá các hậu tố vai trò như "(Tài xế)", "(Tài xế Sprint 6)", "(Hành khách)", "(Driver)")
 */
export function sanitizePersonName(
  raw?: string | null,
  fallback = 'Khách hàng',
): string {
  const cleaned = (raw || '')
    .replace(
      /\s*\(\s*(?:tài xế|hành khách|driver|passenger|admin|quản trị viên)(?:\s+[^)]*)?\s*\)\s*/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

/**
 * Định dạng đồng hồ `HH:mm` luôn chuẩn múi giờ Việt Nam (`Asia/Ho_Chi_Minh` / UTC+7),
 * tránh lệch múi giờ khi thiết bị/giả lập không đặt theo giờ Việt Nam.
 */
export function formatVNClockHHMM(input?: Date | string | null): string {
  if (!input) return '--:--';
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '--:--';
  try {
    const parts = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const hh = parts.find((p) => p.type === 'hour')?.value;
    const mm = parts.find((p) => p.type === 'minute')?.value;
    if (hh && mm) return `${hh}:${mm}`;
  } catch {
    // Fallback UTC+7
  }
  const vn = new Date(d.getTime() + 7 * 3600 * 1000);
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const mm = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
