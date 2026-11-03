import { HeldKarpService } from './held-karp.service.js';
import { HeldKarpInput, Stop } from './optimization.types.js';

describe('HeldKarpService (Seat-weighted Held-Karp Algorithm)', () => {
  let service: HeldKarpService;

  beforeEach(() => {
    service = new HeldKarpService();
  });

  describe('Edge cases', () => {
    it('should return empty result when no stops provided', () => {
      const input: HeldKarpInput = {
        matrix: [],
        startNode: 0,
        endNode: 0,
        stops: [],
        vehicleCapacity: 4,
      };
      const result = service.seatWeightedHeldKarp(input);
      expect(result.feasible).toBe(true);
      expect(result.order).toEqual([]);
    });

    it('should handle single stop (only start)', () => {
      const stop: Stop = {
        id: 'S',
        lat: 15.12,
        lng: 108.79,
        type: 'ORIGIN',
        seats: 0,
        serviceSec: 0,
      };
      const input: HeldKarpInput = {
        matrix: [[0]],
        startNode: 0,
        endNode: 0,
        stops: [stop],
        vehicleCapacity: 4,
      };
      const result = service.seatWeightedHeldKarp(input);
      expect(result.feasible).toBe(true);
      expect(result.order).toEqual([0]);
    });

    it('should handle direct trip from start to end (N=2, no intermediate stops)', () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'E', lat: 15.25, lng: 108.85, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];
      const matrix = [
        [0, 1200],
        [1200, 0],
      ];
      const input: HeldKarpInput = {
        matrix,
        startNode: 0,
        endNode: 1,
        stops,
        vehicleCapacity: 4,
      };
      const result = service.seatWeightedHeldKarp(input);
      expect(result.feasible).toBe(true);
      expect(result.order).toEqual([0, 1]);
      expect(result.driverDurationSec).toBe(1200);
      expect(result.objective).toBe(1200);
    });
  });

  describe('Brute-force verification for small N', () => {
    // Thuật toán vét cạn tất cả hoán vị để so sánh đối chứng
    function bruteForceOptimal(input: HeldKarpInput): { order: number[]; minCost: number } {
      const { matrix, startNode, endNode, stops, vehicleCapacity, alpha = 0.5, initialLoad = 0 } = input;
      const intermediate = stops.map((_: Stop, i: number) => i).filter((i: number) => i !== startNode && i !== endNode);

      function permutations(arr: number[]): number[][] {
        if (arr.length <= 1) return [arr];
        const res: number[][] = [];
        for (let i = 0; i < arr.length; i++) {
          const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
          for (const p of permutations(rest)) {
            res.push([arr[i], ...p]);
          }
        }
        return res;
      }

      const allOrders = permutations(intermediate).map((p) => [startNode, ...p, endNode]);
      let bestCost = Infinity;
      let bestOrder: number[] = [];

      for (const order of allOrders) {
        let cost = 0;
        let load = initialLoad;
        let valid = true;

        for (let i = 1; i < order.length; i++) {
          const from = order[i - 1];
          const to = order[i];
          const d = matrix[from][to];

          // Kiểm tra sức chứa
          if (load > vehicleCapacity) {
            valid = false;
            break;
          }

          cost += d * (1 + alpha * load);
          load += stops[to].seats;
        }

        if (valid && cost < bestCost) {
          bestCost = cost;
          bestOrder = order;
        }
      }

      return { order: bestOrder, minCost: bestCost };
    }

    it('should match brute-force optimal result for 3 intermediate pickup stops', () => {
      const stops: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'P1', lat: 15.14, lng: 108.80, type: 'PICKUP', seats: 1, serviceSec: 0 },
        { id: 'P2', lat: 15.16, lng: 108.82, type: 'PICKUP', seats: 2, serviceSec: 0 },
        { id: 'P3', lat: 15.20, lng: 108.83, type: 'PICKUP', seats: 1, serviceSec: 0 },
        { id: 'E', lat: 15.25, lng: 108.85, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];

      // Ma trận thời gian đối xứng ngẫu nhiên thực tế (giây)
      const matrix = [
        [0, 360, 480, 900, 1080],
        [360, 0, 300, 660, 840],
        [480, 300, 0, 540, 720],
        [900, 660, 540, 0, 240],
        [1080, 840, 720, 240, 0],
      ];

      const input: HeldKarpInput = {
        matrix,
        startNode: 0,
        endNode: 4,
        stops,
        vehicleCapacity: 4,
        alpha: 0.5,
      };

      const hkResult = service.seatWeightedHeldKarp(input);
      const bfResult = bruteForceOptimal(input);

      expect(hkResult.feasible).toBe(true);
      expect(hkResult.objective).toBeCloseTo(bfResult.minCost, 1);
      expect(hkResult.order).toEqual(bfResult.order);
    });
  });

  describe('Numerical Verification: Ví dụ số Mục 5 đặc tả (Quảng Ngãi → Đà Nẵng)', () => {
    // 4 booking đón tại Quảng Ngãi: P1 (Sơn Tịnh, 1 ghế), P2 (Tư Nghĩa, 2 ghế), P3 (Nghĩa Hành, 1 ghế), P4 (Bình Sơn, 1 ghế)
    // S: Bến xe Quảng Ngãi (0), E: Lối ra cao tốc Bắc Quảng Ngãi (5)
    const stops: Stop[] = [
      { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
      { id: 'P1', lat: 15.14, lng: 108.80, type: 'PICKUP', seats: 1, serviceSec: 0 },
      { id: 'P2', lat: 15.11, lng: 108.78, type: 'PICKUP', seats: 2, serviceSec: 0 }, // 2 ghế!
      { id: 'P3', lat: 15.08, lng: 108.75, type: 'PICKUP', seats: 1, serviceSec: 0 },
      { id: 'P4', lat: 15.25, lng: 108.85, type: 'PICKUP', seats: 1, serviceSec: 0 },
      { id: 'E', lat: 15.28, lng: 108.87, type: 'DESTINATION', seats: 0, serviceSec: 0 },
    ];

    // Ma trận thời gian (giây) theo ví dụ thực tế Mục 5
    // Đơn vị phút quy ra giây: S(0), P1(1), P2(2), P3(3), P4(4), E(5)
    const matrixMin = [
      [0, 10, 12, 16, 25, 30],
      [10, 0, 8, 14, 18, 22],
      [12, 8, 0, 10, 24, 28],
      [16, 14, 10, 0, 30, 35],
      [25, 18, 24, 30, 0, 6],
      [30, 22, 28, 35, 6, 0],
    ];
    const matrixSec = matrixMin.map((row) => row.map((m) => m * 60));

    it('should find optimal order P3 -> P2 -> P1 -> P4 with alpha = 0.5', () => {
      const input: HeldKarpInput = {
        matrix: matrixSec,
        startNode: 0,
        endNode: 5,
        stops,
        vehicleCapacity: 5,
        alpha: 0.5,
      };

      const result = service.seatWeightedHeldKarp(input);
      expect(result.feasible).toBe(true);

      // Thứ tự tối ưu bắt đầu từ S(0), qua P3(3) -> P2(2) -> P1(1) -> P4(4), kết thúc tại E(5)
      expect(result.order).toEqual([0, 3, 2, 1, 4, 5]);

      // Người đón cuối cùng G trước khi ra cao tốc E chính là P4
      expect(result.lastPickupStop).toBeDefined();
      expect(result.lastPickupStop?.id).toBe('P4');
    });

    it('should demonstrate seat-weight benefit: alpha=0.5 reduces seat-seconds compared to alpha=0', () => {
      // Chạy với alpha = 0 (TSP thuần túy - chỉ tối ưu lái xe)
      const inputAlpha0: HeldKarpInput = {
        matrix: matrixSec,
        startNode: 0,
        endNode: 5,
        stops,
        vehicleCapacity: 5,
        alpha: 0.0,
      };
      const resultAlpha0 = service.seatWeightedHeldKarp(inputAlpha0);

      // Chạy với alpha = 0.5 (Seat-weighted)
      const inputAlpha05: HeldKarpInput = {
        matrix: matrixSec,
        startNode: 0,
        endNode: 5,
        stops,
        vehicleCapacity: 5,
        alpha: 0.5,
      };
      const resultAlpha05 = service.seatWeightedHeldKarp(inputAlpha05);

      expect(resultAlpha0.feasible).toBe(true);
      expect(resultAlpha05.feasible).toBe(true);

      // Cả 2 đều có thời gian lái xe của tài xế tương đương nhau
      expect(resultAlpha05.driverDurationSec).toBeLessThanOrEqual(resultAlpha0.driverDurationSec * 1.05);

      // Nhưng alpha=0.5 tối ưu tổng số seat-seconds cho hành khách tốt hơn hoặc bằng
      expect(resultAlpha05.totalSeatSeconds).toBeLessThanOrEqual(resultAlpha0.totalSeatSeconds);
    });
  });

  describe('Capacity and Time Window constraints pruning', () => {
    it('should prune and fail when total booked seats exceed vehicle capacity Q', () => {
      const stopsOverCapacity: Stop[] = [
        { id: 'S', lat: 15.12, lng: 108.79, type: 'ORIGIN', seats: 0, serviceSec: 0 },
        { id: 'P1', lat: 15.14, lng: 108.80, type: 'PICKUP', seats: 3, serviceSec: 0 },
        { id: 'P2', lat: 15.16, lng: 108.82, type: 'PICKUP', seats: 2, serviceSec: 0 }, // 3 + 2 = 5 > Q=4!
        { id: 'E', lat: 15.25, lng: 108.85, type: 'DESTINATION', seats: 0, serviceSec: 0 },
      ];
      const matrix = [
        [0, 300, 400, 600],
        [300, 0, 200, 500],
        [400, 200, 0, 400],
        [600, 500, 400, 0],
      ];

      const input: HeldKarpInput = {
        matrix,
        startNode: 0,
        endNode: 3,
        stops: stopsOverCapacity,
        vehicleCapacity: 4, // Xe 4 chỗ
      };

      const result = service.seatWeightedHeldKarp(input);
      expect(result.feasible).toBe(false);
      expect(result.failureReason).toContain('sức chứa (C2)');
    });
  });
});
