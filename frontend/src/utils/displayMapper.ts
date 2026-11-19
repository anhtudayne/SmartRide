/**
 * SmartRide — Display Mapper
 *
 * Chuyển đổi các mã enum kỹ thuật, trạng thái chuyến xe, và biểu diễn lộ trình
 * thành văn bản tiếng Việt thân thiện và thẩm mỹ trên giao diện người dùng.
 * KHÔNG thay đổi giá trị enum bên dưới dữ liệu/logic.
 */

export interface StatusMeta {
  label: string;
  variant: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  color: string;
  bgColor: string;
}

/**
 * Ánh xạ trạng thái chuyến xe (Trip Status)
 */
export const TRIP_STATUS_MAP: Record<string, StatusMeta> = {
  OPEN_FOR_BOOKING: {
    label: 'Đang nhận khách',
    variant: 'success',
    color: '#065F46',
    bgColor: '#ECFDF5',
  },
  AUTO_ACCEPT: {
    label: 'Tự động nhận',
    variant: 'info',
    color: '#1E40AF',
    bgColor: '#EFF6FF',
  },
  PARTIALLY_BOOKED: {
    label: 'Đã có khách',
    variant: 'warning',
    color: '#92400E',
    bgColor: '#FFFBEB',
  },
  FULLY_BOOKED: {
    label: 'Đã kín chỗ',
    variant: 'neutral',
    color: '#475569',
    bgColor: '#F1F5F9',
  },
  IN_PROGRESS: {
    label: 'Đang di chuyển',
    variant: 'info',
    color: '#1E40AF',
    bgColor: '#EFF6FF',
  },
  COMPLETED: {
    label: 'Đã hoàn thành',
    variant: 'neutral',
    color: '#475569',
    bgColor: '#F1F5F9',
  },
  CANCELLED: {
    label: 'Đã huỷ',
    variant: 'danger',
    color: '#991B1B',
    bgColor: '#FEF2F2',
  },
  FREEZE: {
    label: 'Tạm dừng nhận khách',
    variant: 'warning',
    color: '#92400E',
    bgColor: '#FFFBEB',
  },
  PENDING: {
    label: 'Chờ duyệt',
    variant: 'warning',
    color: '#92400E',
    bgColor: '#FFFBEB',
  },
  CONFIRMED: {
    label: 'Đã xác nhận',
    variant: 'success',
    color: '#065F46',
    bgColor: '#ECFDF5',
  },
};

/**
 * Lấy nhãn hiển thị thân thiện cho mã trạng thái bất kỳ
 */
export function getStatusMeta(status: string | null | undefined): StatusMeta {
  if (!status) {
    return {
      label: 'Chưa xác định',
      variant: 'neutral',
      color: '#64748B',
      bgColor: '#F1F5F9',
    };
  }
  return (
    TRIP_STATUS_MAP[status] || {
      label: status,
      variant: 'neutral',
      color: '#475569',
      bgColor: '#F1F5F9',
    }
  );
}

/**
 * Ánh xạ trạng thái tài xế
 */
export const DRIVER_STATUS_MAP: Record<string, string> = {
  ACTIVE: 'Đang hoạt động',
  INACTIVE: 'Tạm nghỉ',
  SUSPENDED: 'Tạm khoá',
  PENDING_APPROVAL: 'Chờ duyệt hồ sơ',
};

export function getDriverStatusLabel(status: string | null | undefined): string {
  if (!status) return 'Đang hoạt động';
  return DRIVER_STATUS_MAP[status] || status;
}

/**
 * Phân tích và định dạng chuỗi lộ trình 3 pha kỹ thuật
 * Ví dụ: "S → 0 điểm đón Pha 1 (G) → Cao tốc (25km) → 0 điểm trả Pha 3 (H) → B"
 * Trở thành định dạng người dùng dễ hiểu: "Đón khách → Cao tốc (25km) → Trả khách"
 */
export function formatRouteSummary(rawRoute: string | null | undefined): string {
  if (!rawRoute) return 'Lộ trình tối ưu';

  // Nếu chứa ký hiệu kỹ thuật 3 pha (S -> Pha 1 -> Cao tốc -> Pha 3 -> B)
  if (rawRoute.includes('Pha 1') || rawRoute.includes('Cao tốc') || rawRoute.includes('Pha 3')) {
    return rawRoute
      .replace(/S\s*→/g, 'Xuất phát →')
      .replace(/0 điểm đón Pha 1\s*\(G\)/g, 'Pha 1 (Đón khách)')
      .replace(/(\d+)\s*điểm đón Pha 1\s*\(G\)/g, '$1 điểm đón (Pha 1)')
      .replace(/0 điểm trả Pha 3\s*\(H\)/g, 'Pha 3 (Trả khách)')
      .replace(/(\d+)\s*điểm trả Pha 3\s*\(H\)/g, '$1 điểm trả (Pha 3)')
      .replace(/→\s*B$/g, '→ Điểm đến');
  }

  return rawRoute;
}

export interface RoutePhaseStep {
  title: string;
  subtitle: string;
  type: 'pickup' | 'highway' | 'dropoff';
}

/**
 * Tách lộ trình thành danh sách các bước phục vụ hiển thị Timeline/Stepper
 */
export function parseRoutePhases(rawRoute: string | null | undefined): RoutePhaseStep[] {
  return [
    {
      title: 'Pha 1: Thu gom khách',
      subtitle: 'Đón hành khách theo thứ tự tối ưu tại điểm hẹn nội đô',
      type: 'pickup',
    },
    {
      title: 'Pha 2: Cao tốc liên tỉnh',
      subtitle: 'Di chuyển chặng chính qua trục cao tốc kết nối',
      type: 'highway',
    },
    {
      title: 'Pha 3: Trả khách',
      subtitle: 'Trả từng hành khách đến điểm kết thúc hành trình',
      type: 'dropoff',
    },
  ];
}
