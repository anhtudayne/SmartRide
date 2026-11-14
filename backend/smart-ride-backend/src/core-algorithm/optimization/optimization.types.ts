/**
 * Types & Interfaces cho Bộ não Tối ưu Lộ trình SmartRide (Sprint 3A)
 * Tham chiếu toán học: seat_weighted_held_karp_algorithm.md
 */

export type StopType = 'ORIGIN' | 'PICKUP' | 'DROPOFF' | 'DESTINATION' | 'EN_ROUTE';
export type StopPhase = 'PICKUP_ZONE' | 'ROUTE' | 'DROPOFF_ZONE';
export type OptimizationMode = 'FAST' | 'BALANCED' | 'PASSENGER_FIRST';

export const ALPHA_VALUES: Record<OptimizationMode, number> = {
  FAST: 0.2,
  BALANCED: 0.5,
  PASSENGER_FIRST: 1.0,
};

/**
 * Một điểm dừng trong bài toán lập lịch
 */
export interface Stop {
  id: string; // ID duy nhất (bookingId hoặc mốc 'ORIGIN', 'DESTINATION', 'EXIT_E', 'ENTRY_K')
  lat: number;
  lng: number;
  type: StopType;
  phase?: StopPhase;
  seats: number; // q_i: +q_i nếu là điểm đón, -q_i nếu là điểm trả
  serviceSec: number; // s_u: Thời gian dừng đón/trả (giây), mặc định 120-180s
  earliestSec?: number; // Cửa sổ thời gian mở (giây tính từ t0, dùng sau Freeze)
  latestSec?: number; // Cửa sổ thời gian đóng (giây tính từ t0, dùng sau Freeze)
  bookingId?: string;
  routePosition?: number; // Vị trí chiếu tuyến tính trên đoạn cao tốc EK (Pha 2)
  directDurationSec?: number; // R_i^dir: Thời gian đi thẳng trực tiếp (dùng cho C4 check)
  address?: string;
}

/**
 * Đầu vào cho thuật toán Seat-weighted Held-Karp
 */
export interface HeldKarpInput {
  matrix: number[][]; // Ma trận vuông thời gian di chuyển (giây) giữa các điểm: tau[u][v]
  distanceMatrix?: number[][]; // Ma trận khoảng cách (mét) d[u][v]
  startNode: number; // Chỉ số đỉnh xuất phát trong ma trận (0)
  endNode: number; // Chỉ số đỉnh kết thúc trong ma trận (n - 1)
  stops: Stop[]; // Danh sách các điểm dừng tương ứng với từng chỉ số [0..n-1]
  vehicleCapacity: number; // Sức chứa tối đa của xe (Q)
  alpha?: number; // Hệ số cân bằng tài xế - khách (mặc định 0.5)
  initialLoad?: number; // Tải trọng ban đầu trên xe (mặc định 0)
  startTimeSec?: number; // Thời điểm bắt đầu xuất phát (giây, mặc định 0)
}

/**
 * Kết quả đầu ra của thuật toán Held-Karp
 */
export interface HeldKarpResult {
  order: number[]; // Thứ tự các đỉnh được ghé thăm [startNode, v1, v2, ..., endNode]
  stops: Stop[]; // Danh sách Stop theo thứ tự tối ưu
  objective: number; // Giá trị hàm mục tiêu J(pi)
  driverDurationSec: number; // T_D: Tổng thời gian lái xe của tài xế (giây)
  totalSeatSeconds: number; // Tổng phút-ghế khách ngồi trên xe (seat-seconds)
  arrivalsSec: number[]; // Thời điểm đến từng điểm dừng (giây tính từ startTimeSec)
  departuresSec: number[]; // Thời điểm rời từng điểm dừng (arrivalsSec + serviceSec)
  feasible: boolean; // Có tìm được phương án thỏa mãn sức chứa và time window hay không
  failureReason?: string; // Lý do không khả thi nếu feasible = false
  lastPickupStop?: Stop; // Điểm đón cuối cùng G (ngay trước lối ra E trong Pha 1)
  firstDropoffStop?: Stop; // Điểm trả đầu tiên H (ngay sau khi vào Pha 3)
}

/**
 * Phân rã 3 pha theo Định lý tách
 */
export interface DecomposedPhases {
  phase1Pickups: Stop[]; // Các điểm đón tận nơi trong vùng xuất phát (PICKUP_ZONE)
  phase2EnRoute: Stop[]; // Các điểm đón/trả dọc đường trên đoạn cao tốc EK (ROUTE)
  phase3Dropoffs: Stop[]; // Các điểm trả tận nơi trong vùng đích (DROPOFF_ZONE)
}

/**
 * Ràng buộc vi phạm
 */
export type ConstraintCode =
  | 'C1_PRECEDENCE'
  | 'C2_CAPACITY'
  | 'C3_TIME_WINDOW'
  | 'C4_DETOUR_FAIRNESS'
  | 'C5_PHASE_BUDGET'
  | 'C6_LINEAR_ORDER'
  | 'C7_TARGET_ARRIVAL';

export interface ConstraintViolation {
  code: ConstraintCode;
  message: string;
  bookingId?: string;
  actualValue?: number;
  allowedValue?: number;
  details?: Record<string, any>;
}

export interface ConstraintCheckResult {
  feasible: boolean;
  violations: ConstraintViolation[];
}

/**
 * Lộ trình thực tế nối 3 pha (Bỏ qua các điểm ảo E, K)
 */
export interface PhysicalRoutePlan {
  feasible: boolean;
  phase1Result?: HeldKarpResult;
  phase2Stops: Stop[];
  phase3Result?: HeldKarpResult;
  lastPickupG?: Stop; // Điểm đón cuối cùng
  firstDropoffH?: Stop; // Điểm trả đầu tiên
  orderedStops: Stop[]; // Toàn bộ chuỗi điểm dừng xe lăn bánh thực tế
  totalDriverDurationSec: number;
  totalObjective: number;
  violations: ConstraintViolation[];
  arrivalsSec?: number[];
  departuresSec?: number[];
}

/**
 * Kết quả What-If Insertion khi tìm chuyến (Tầng 4)
 */
export interface WhatIfResult {
  feasible: boolean;
  score: number;
  etaPickup: Date;
  etaPickupRange: [Date, Date];
  etaDropoff: Date;
  inVehicleMin: number;
  detourMin: number;
  failureReason?: string;
}
