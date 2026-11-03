import { Injectable, Logger } from '@nestjs/common';
import {
  Stop,
  HeldKarpInput,
  HeldKarpResult,
  ALPHA_VALUES,
} from './optimization.types.js';

@Injectable()
export class HeldKarpService {
  private readonly logger = new Logger(HeldKarpService.name);

  /**
   * Thuật toán Seat-weighted Held-Karp Dynamic Programming O(n²·2ⁿ)
   * Tối ưu hóa thứ tự các điểm dừng với hàm mục tiêu cân bằng tài xế và hành khách
   */
  public seatWeightedHeldKarp(input: HeldKarpInput): HeldKarpResult {
    const {
      matrix,
      startNode,
      endNode,
      stops,
      vehicleCapacity,
      alpha = ALPHA_VALUES.BALANCED,
      initialLoad = 0,
      startTimeSec = 0,
    } = input;

    const n = stops.length;

    // Edge case 1: Không có điểm dừng hoặc chỉ có 1 điểm
    if (n === 0) {
      return this.createEmptyResult(true);
    }
    if (n === 1) {
      return {
        order: [0],
        stops: [stops[0]],
        objective: 0,
        driverDurationSec: 0,
        totalSeatSeconds: 0,
        arrivalsSec: [startTimeSec],
        departuresSec: [startTimeSec + (stops[0].serviceSec || 0)],
        feasible: true,
      };
    }

    // Edge case 2: Chỉ có điểm bắt đầu và điểm kết thúc (không có điểm trung gian)
    if (n === 2) {
      const travelTime = matrix[startNode][endNode] || 0;
      const legCost = travelTime * (1 + alpha * initialLoad);
      const arrStart = startTimeSec;
      const depStart = arrStart + (stops[startNode].serviceSec || 0);
      const arrEnd = depStart + travelTime;
      const depEnd = arrEnd + (stops[endNode].serviceSec || 0);

      return {
        order: [startNode, endNode],
        stops: [stops[startNode], stops[endNode]],
        objective: legCost,
        driverDurationSec: travelTime,
        totalSeatSeconds: initialLoad * travelTime,
        arrivalsSec: [arrStart, arrEnd],
        departuresSec: [depStart, depEnd],
        feasible: true,
      };
    }

    // Tập các điểm trung gian cần sắp xếp thứ tự: k = n - 2 điểm
    // Giả định chuẩn hóa: startNode = 0, endNode = n - 1, các điểm trung gian = [1 .. n - 2]
    const intermediateNodes: number[] = [];
    for (let i = 0; i < n; i++) {
      if (i !== startNode && i !== endNode) {
        intermediateNodes.push(i);
      }
    }
    const k = intermediateNodes.length;
    const numSubsets = 1 << k; // 2^k trạng thái

    // memo[mask][u_idx]: Chi phí nhỏ nhất để thăm tập các điểm trong mask và hiện đang đỗ tại điểm u
    // mask là bitmask đại diện cho tập con của intermediateNodes [0 .. k-1]
    const memo: number[][] = Array.from({ length: numSubsets }, () =>
      Array(k).fill(Infinity),
    );
    const parent: number[][] = Array.from({ length: numSubsets }, () =>
      Array(k).fill(-1),
    );
    const arrivalTime: number[][] = Array.from({ length: numSubsets }, () =>
      Array(k).fill(Infinity),
    );
    const currentLoad: number[][] = Array.from({ length: numSubsets }, () =>
      Array(k).fill(0),
    );

    // 1. Khởi tạo: Đi từ startNode đến từng điểm trung gian đầu tiên v
    for (let i = 0; i < k; i++) {
      const v = intermediateNodes[i];
      const stopV = stops[v];
      const loadAfterV = initialLoad + stopV.seats;

      // Kiểm tra sức chứa (C2): Tải trọng không được vượt quá Q
      if (loadAfterV > vehicleCapacity || loadAfterV < 0) {
        continue; // Nhánh vi phạm tải trọng bị loại bỏ
      }

      const travelTime = matrix[startNode][v] || 0;
      const depStart = startTimeSec + (stops[startNode].serviceSec || 0);
      let arrV = depStart + travelTime;

      // Kiểm tra Time Window (C3) nếu có
      if (stopV.latestSec !== undefined && arrV > stopV.latestSec) {
        continue; // Đến quá muộn so với cửa sổ thời gian
      }
      if (stopV.earliestSec !== undefined && arrV < stopV.earliestSec) {
        arrV = stopV.earliestSec; // Chờ đến giờ mở cửa sổ
      }

      const legDuration = arrV - depStart;
      const legCost = legDuration * (1 + alpha * initialLoad);

      const mask = 1 << i;
      memo[mask][i] = legCost;
      parent[mask][i] = -1; // Đỉnh trước đó là startNode
      arrivalTime[mask][i] = arrV;
      currentLoad[mask][i] = loadAfterV;
    }

    // 2. Quy hoạch động Held-Karp: Duyệt theo kích thước tập con s = 2 .. k
    for (let s = 2; s <= k; s++) {
      for (let mask = 1; mask < numSubsets; mask++) {
        if (this.countBits(mask) !== s) continue;

        // Điểm u đang dừng (thuộc mask)
        for (let uIdx = 0; uIdx < k; uIdx++) {
          if (!(mask & (1 << uIdx))) continue;

          const u = intermediateNodes[uIdx];
          const prevMask = mask ^ (1 << uIdx);
          const stopU = stops[u];

          // Tìm điểm pIdx trong prevMask để chuyển trạng thái tốt nhất sang uIdx
          for (let pIdx = 0; pIdx < k; pIdx++) {
            if (!(prevMask & (1 << pIdx))) continue;
            if (memo[prevMask][pIdx] === Infinity) continue;

            const p = intermediateNodes[pIdx];
            const loadAtP = currentLoad[prevMask][pIdx];
            const loadAfterU = loadAtP + stopU.seats;

            // Kiểm tra sức chứa C2
            if (loadAfterU > vehicleCapacity || loadAfterU < 0) {
              continue;
            }

            const travelTime = matrix[p][u] || 0;
            const depP = arrivalTime[prevMask][pIdx] + (stops[p].serviceSec || 0);
            let arrU = depP + travelTime;

            // Kiểm tra Time Window C3
            if (stopU.latestSec !== undefined && arrU > stopU.latestSec) {
              continue;
            }
            if (stopU.earliestSec !== undefined && arrU < stopU.earliestSec) {
              arrU = stopU.earliestSec;
            }

            const legDuration = arrU - depP;
            const legCost = legDuration * (1 + alpha * loadAtP);
            const totalCost = memo[prevMask][pIdx] + legCost;

            if (totalCost < memo[mask][uIdx]) {
              memo[mask][uIdx] = totalCost;
              parent[mask][uIdx] = pIdx;
              arrivalTime[mask][uIdx] = arrU;
              currentLoad[mask][uIdx] = loadAfterU;
            }
          }
        }
      }
    }

    // 3. Kết thúc: Nối từ điểm dừng trung gian cuối cùng u đến endNode
    const fullMask = numSubsets - 1;
    let minObjective = Infinity;
    let bestLastIntermediateIdx = -1;
    let bestFinalArrival = Infinity;

    for (let uIdx = 0; uIdx < k; uIdx++) {
      if (memo[fullMask][uIdx] === Infinity) continue;

      const u = intermediateNodes[uIdx];
      const loadAtU = currentLoad[fullMask][uIdx];
      const travelTime = matrix[u][endNode] || 0;
      const depU = arrivalTime[fullMask][uIdx] + (stops[u].serviceSec || 0);
      let arrEnd = depU + travelTime;

      const stopEnd = stops[endNode];
      if (stopEnd.latestSec !== undefined && arrEnd > stopEnd.latestSec) {
        continue;
      }
      if (stopEnd.earliestSec !== undefined && arrEnd < stopEnd.earliestSec) {
        arrEnd = stopEnd.earliestSec;
      }

      const legDuration = arrEnd - depU;
      const legCost = legDuration * (1 + alpha * loadAtU);
      const totalObjective = memo[fullMask][uIdx] + legCost;

      if (totalObjective < minObjective) {
        minObjective = totalObjective;
        bestLastIntermediateIdx = uIdx;
        bestFinalArrival = arrEnd;
      }
    }

    // Không tìm thấy phương án khả thi
    if (minObjective === Infinity || bestLastIntermediateIdx === -1) {
      return {
        ...this.createEmptyResult(false),
        failureReason:
          'Không tìm thấy thứ tự đón/trả thoả mãn ràng buộc sức chứa (C2) hoặc cửa sổ thời gian (C3)',
      };
    }

    // 4. Phục dựng thứ tự đi tối ưu (Reconstruct Path)
    const reversedIntermediateOrder: number[] = [];
    let currMask = fullMask;
    let currIdx = bestLastIntermediateIdx;

    while (currIdx !== -1) {
      reversedIntermediateOrder.push(intermediateNodes[currIdx]);
      const prevIdx = parent[currMask][currIdx];
      currMask = currMask ^ (1 << currIdx);
      currIdx = prevIdx;
    }

    const optimalOrder = [
      startNode,
      ...reversedIntermediateOrder.reverse(),
      endNode,
    ];

    // 5. Tính toán chi tiết arrivals, departures và seat-seconds toàn tuyến
    const arrivalsSec: number[] = [];
    const departuresSec: number[] = [];
    let totalDriverDurationSec = 0;
    let totalSeatSeconds = 0;
    let currentOccupancy = initialLoad;

    let currentTime = startTimeSec;
    arrivalsSec.push(currentTime);
    let currentDep = currentTime + (stops[startNode].serviceSec || 0);
    departuresSec.push(currentDep);

    for (let step = 1; step < optimalOrder.length; step++) {
      const from = optimalOrder[step - 1];
      const to = optimalOrder[step];
      const legTravel = matrix[from][to] || 0;
      totalDriverDurationSec += legTravel;

      let arr = currentDep + legTravel;
      const targetStop = stops[to];

      if (targetStop.earliestSec !== undefined && arr < targetStop.earliestSec) {
        arr = targetStop.earliestSec;
      }
      arrivalsSec.push(arr);

      // Tính tổng seat-seconds cho chặng này
      const legDuration = arr - currentDep;
      totalSeatSeconds += currentOccupancy * legDuration;

      // Cập nhật tải trọng trên xe sau khi ghé điểm `to`
      currentOccupancy += targetStop.seats;

      currentDep = arr + (targetStop.serviceSec || 0);
      departuresSec.push(currentDep);
    }

    const orderedStops = optimalOrder.map((idx) => stops[idx]);

    // Trong Pha 1: Điểm ngay trước endNode là người đón cuối cùng G
    const lastPickupStop =
      optimalOrder.length >= 3
        ? stops[optimalOrder[optimalOrder.length - 2]]
        : undefined;

    // Trong Pha 3: Điểm ngay sau startNode là người trả đầu tiên H
    const firstDropoffStop =
      optimalOrder.length >= 3 ? stops[optimalOrder[1]] : undefined;

    return {
      order: optimalOrder,
      stops: orderedStops,
      objective: Math.round(minObjective * 100) / 100,
      driverDurationSec: totalDriverDurationSec,
      totalSeatSeconds,
      arrivalsSec,
      departuresSec,
      feasible: true,
      lastPickupStop,
      firstDropoffStop,
    };
  }

  /**
   * Đếm số bit 1 trong một số nguyên (Hamming Weight / popcount)
   */
  private countBits(n: number): number {
    let count = 0;
    let temp = n;
    while (temp > 0) {
      temp &= temp - 1;
      count++;
    }
    return count;
  }

  private createEmptyResult(feasible: boolean): HeldKarpResult {
    return {
      order: [],
      stops: [],
      objective: Infinity,
      driverDurationSec: 0,
      totalSeatSeconds: 0,
      arrivalsSec: [],
      departuresSec: [],
      feasible,
    };
  }
}
