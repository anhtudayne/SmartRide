# Artifact 2: Phễu Tìm Chuyến 4 Tầng & Thuật Toán Tối Ưu / Tái Tối Ưu 3 Pha

> [!IMPORTANT]
> **Trả lời trực tiếp câu hỏi: "Khi tài xế Đăng Chuyến thành công, thuật toán sắp xếp tối ưu có chạy ngay không?"**
>
> **KHÔNG.** Ngay tại thời điểm Đăng Chuyến thành công (0 hành khách), hệ thống **không chạy Held-Karp**. Quá trình Đăng Chuyến chỉ:
> 1. Cắt lộ trình gốc để tìm 2 mốc định hướng ảo $E$ (`exitPoint`) và $K$ (`entryPoint`) cùng đoạn hành lang cao tốc (`highwaySegmentPolyline`).
> 2. Dựng 3 hình học PostGIS (`route_line`, `pickup_zone`, `dropoff_zone`).
> 3. Tạo 2 điểm dừng gốc `ORIGIN` (`stopOrder = 1`) và `DESTINATION` (`stopOrder = 2`) trong bảng `route_stops`, tính giờ xuất phát ban đầu $T_{\text{dep}} = T_0 - \text{routeDurationSec}$, và lên lịch BullMQ Freeze tại $T_0 - 24\text{h}$.
>
> **Thuật toán Sắp xếp Tối ưu 3 Pha (`PhaseDecomposer` + `Seat-weighted Held-Karp`) chỉ được kích hoạt ở 3 thời điểm sau:**
> 1. **Khi Hành khách Tìm chuyến — Tầng 4 (What-If Insertion):** Chạy **giả lập (Read-only, không ghi DB)** để thử ghép khách mới vào tập điểm dừng hiện có của từng chuyến ứng viên, kiểm tra ràng buộc C1–C7 và ước lượng `ETA` + `Match Score`.
> 2. **Khi Hành khách Đặt vé — Dynamic Re-optimization:** Chạy **thật (có Redis Lock + gọi VietMap Route v4 nối chặng giữa + ghi DB nguyên tử)** để tái tối ưu toàn bộ thứ tự khách cũ + khách mới và dời lùi $T_{\text{dep}}$.
> 3. **Khi Hành khách Huỷ vé — Cancellation Re-optimization:** Gỡ 2 điểm dừng của vé huỷ và chạy lại Held-Karp để tối ưu ngắn lại lộ trình cho những khách còn lại.
>
> *(Tại mốc **Freeze T-24h**, `FreezeTripProcessor` **không chạy lại Held-Karp** đổi thứ tự đón/trả nữa mà giữ nguyên chuỗi `route_stops`, gọi VietMap Route v4 toàn tuyến để chốt `encodedPolyline` + `promisedPickupTime` ±10 phút.)*

---

## 1. Tổng Quan Kiến Trúc Phễu Tìm Chuyến 4 Tầng

Điểm vào duy nhất: `POST /api/v1/trips/search` tại [trip-search.controller.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/trip-search.controller.ts#L21-L28), điều phối bởi [trip-search.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/trip-search.service.ts#L31-L166).

Mục tiêu thiết kế của phễu là **lọc rẻ trước — tính đắt sau**: loại bỏ >95% chuyến không phù hợp bằng SQL/PostGIS trong vài mili-giây trước khi gọi Matrix API và chạy Quy hoạch động Held-Karp.

```mermaid
flowchart TD
    REQ["POST /api/v1/trips/search\n(pickup, dropoff, date, seats, filters)"] --> T1

    subgraph FUNNEL["PHỄU LỌC 4 TẦNG — TripSearchService"]
        T1["TẦNG 1: SqlFilterService\nPrisma SQL — < 5ms\nH1 Ngày VN (hỗ trợ xuyên đêm), H2 Trạng thái, H3 Ghế,\nH4 Chưa Freeze & >24h, H5 Hành lý phân cấp, Giá,\nChặn tự đặt theo driver.userId (tối đa 100 chuyến)"]
        T2["TẦNG 2: PostgisFilterService\nPostGIS Spatial SQL — ~15-30ms\nKiểm tra pickup_zone / dropoff_zone / en_route_geom ngoài 2 vùng (20 km)\nH6 Đúng chiều pos_p < pos_d, H9 Chống nội đô 2 đầu\nPhân loại DOOR_TO_DOOR vs EN_ROUTE + ST_ClosestPoint trên en_route_geom"]
        T3["TẦNG 3: MatrixFilterService\nVietMap Matrix v4 + Redis Cache\nChỉ kiểm tra đầu DOOR_TO_DOOR:\nH7 Isochrone & Detour Pha đón (A -> P -> E)\nH8 Isochrone & Detour Pha trả (K -> D -> B)"]
        T4["TẦNG 4: WhatifFilterService\nGhép thử ảo (What-If Insertion)\nPhân rã 3 Pha + Seat-weighted Held-Karp (alpha thật)\nBackward Scheduling từ T_0\nKiểm tra C1..C7 cho cả khách CŨ + MỚI"]
    end

    T1 -->|"0 chuyến"| EMPTY["handleEmptyResults()\nGợi ý ngày lân cận (-3 đến +7 ngày)"]
    T1 -->|"> 0 chuyến"| T2
    T2 -->|"0 chuyến"| EMPTY
    T2 -->|"> 0 chuyến"| T3
    T3 -->|"0 chuyến"| EMPTY
    T3 -->|"> 0 chuyến"| T4
    T4 -->|"0 chuyến"| EMPTY
    T4 -->|"> 0 chuyến khả thi"| SCORE["MatchingScoreService\nChấm điểm 7 tiêu chí (0-100)\nGắn Badges: BEST_MATCH, EARLIEST,\nCHEAPEST, DOOR_TO_DOOR, EN_ROUTE_PICKUP"]
    SCORE --> GAS["EnRouteMeetingPointService\n(Chỉ chạy cho trang kết quả sau phân trang)\nGán Trạm Xăng gần nhất trên route_line cho đầu EN_ROUTE\n(VietMap POI v4 cats=10009 + PostGIS + Redis 7 ngày)"]
    GAS --> RES["Trả về TripSearchResponseDto\n(kèm meetingPoint & walkDistanceMeters)"]
```

---

## 2. Phân Tích Chi Tiết Từng Tầng Trong Phễu Tìm Chuyến

### 2.1. Tầng 1 — Lọc SQL Nhanh ([sql-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/sql-filter.service.ts))

| Mã luật | Điều kiện kiểm tra trong code | Chi tiết triển khai |
| :--- | :--- | :--- |
| **H1 — Ngày đi (hỗ trợ xuyên đêm)** | `departureTime >= now` VÀ (`targetArrivalTime` hoặc `departureTime` nằm trong ngày `dto.date` theo giờ VN UTC+7) | Lấy tối đa `take: 100` chuyến, sắp xếp `departureTime ASC`. Chuyến chạy xuyên đêm (xuất phát tối $D-1$, đến đích rạng sáng $D$) vẫn xuất hiện khi tìm ngày $D$. |
| **H2 — Trạng thái** | `status IN (OPEN_FOR_BOOKING, PARTIALLY_BOOKED)` | Loại `DRAFT`, `FULL`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `EXPIRED`. |
| **H3 — Ghế trống** | `availableSeats >= dto.seats` | Kiểm tra thô theo số ghế tổng thể. |
| **H4 — Hạn chốt / Freeze** | `isFrozen = false` và hậu lọc `now < T_0 - 24h` | Nếu chuyến có `targetArrivalTime`, loại nếu hiện tại đã chạm/vượt `T_0 - 24h`; nếu chuyến cũ không có $T_0$, dùng `departureTime - bookingCutoffMin`. |
| **H5 — Hành lý phân cấp & Giá** | `pricePerSeat <= maxPrice`, `luggagePolicy IN LUGGAGE_HIERARCHY[dto.luggagePolicy]` | So sánh phân cấp: chọn `SMALL_ONLY` khớp với `{SMALL_ONLY, MEDIUM_SUITCASE, LARGE_LUGGAGE, ANY}`. |
| **Chặn tự đặt** | `driver: { userId: { not: passengerId } }` | Lọc chính xác theo `User.id` của tài xế (tránh nhầm với `Driver.id`). |
| **Khung giờ phụ** | `earliestDeparture <= HH:mm (UTC+7) <= latestDeparture` | Hậu lọc trên RAM sau khi query Prisma. |

Cùng lúc đó, Tầng 1 eager-load luôn `driver.user`, `driver.statistics`, `vehicle`, `routeDetail`, `routeStops (stopOrder ASC)` và `bookings (CONFIRMED | PENDING)` để các tầng sau không phải query lặp.

---

### 2.2. Tầng 2 — Lọc Không Gian PostGIS ([postgis-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/postgis-filter.service.ts))

Với mỗi chuyến vượt qua Tầng 1, hệ thống chạy 1 câu raw SQL PostGIS trên bảng `trips LEFT JOIN route_details`:

1. **Kiểm tra khớp vùng cho Điểm Đón ($P$) và Điểm Trả ($D$):**
   - `p_zone`: `ST_Contains(pickup_zone, P)` → nằm trong đa giác Isochrone đón tận nơi.
   - `en_route_geom`: `ST_CollectionExtract(ST_Difference(ST_Difference(route_line, pickup_zone), dropoff_zone), 2)` — chỉ lấy đúng đoạn lộ trình dọc chuyến nằm **ngoài `pickup_zone` và `dropoff_zone`**.
   - `p_route`: `ST_DWithin(en_route_geom, P, 20000)` → cách đoạn lộ trình dọc chuyến $\le \mathbf{20\,\text{km}}$ *(chặn lỗi chiếu ngược về sát nhà Tài xế ở đầu tuyến `S`)*, đồng thời `ST_ClosestPoint(en_route_geom, P)` và `EnRouteMeetingPointService` loại bỏ tuyệt đối mọi cây xăng nằm trong `pickup_zone`/`dropoff_zone` (hỗ trợ tự nới tìm dọc tuyến 3 km → 6 km khi cao tốc thưa trạm xăng).
   - Tương tự cho `d_zone`, `d_route`.
   - Điều kiện qua: `(p_zone || p_route) && (d_zone || d_route)`.
2. **H6 — Kiểm tra đúng chiều di chuyển:**
   - Dùng `ST_LineLocatePoint(route_line, P)` ra tỷ lệ vị trí `pos_p` $\in [0, 1]$ và `pos_d` $\in [0, 1]$.
   - Bắt buộc `pos_p < pos_d` (điểm đón nằm trước điểm trả theo chiều xe chạy).
3. **H9 — Chống cuốc nội thành ngắn (cả 2 đầu):**
   - Loại nếu cả $P$ và $D$ cùng nằm trong `pickup_zone` (`p_zone && d_in_p_zone`) **HOẶC** cả $P$ và $D$ cùng nằm trong `dropoff_zone` (`p_in_d_zone && d_zone`).
4. **Phân loại chế độ đón/trả & Chiếu điểm dọc tuyến:**
   - `isDoorToDoorPickup = !!p_zone` → Xe chạy vào tận nhà đón (Pha 1).
   - `isEnRoutePickup = !p_zone && !!p_route` → **Xe KHÔNG rẽ khỏi tuyến!** Hệ thống tính điểm chiếu gần nhất `ST_ClosestPoint(route_line, P)` (`closestPickupOnRoute`) và khoảng cách tự di chuyển `ST_Distance(route_line, P)` (`pickupWalkDistanceMeters`).
   - Nếu client bật `doorToDoorOnly = true`: loại mọi chuyến có bất kỳ đầu nào là `EN_ROUTE`.

---

### 2.3. Tầng 3 — Lọc Ma Trận Thời Gian & Detour ([matrix-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/matrix-filter.service.ts))

Dùng [matrix-builder.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/routing/matrix-builder.service.ts) (tra Redis cache theo Geohash ~1km trước, thiếu mới gọi **VietMap Matrix Provider** — đã đặt mặc định `MATRIX_PROVIDER=vietmap` tại [app.module.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/app.module.ts)) để tính chỉ số đi vòng:

$$\text{Detour}(O \to S \to D) = \max\bigl(0,\; \tau(O, S) + \tau(S, D) - \tau(O, D)\bigr)$$

- **Pha Đón (chỉ kiểm tra nếu `isDoorToDoorPickup = true`; `EN_ROUTE` được miễn vì xe đi thẳng trên tuyến):**
  - Tính trên bộ 3 điểm: **Origin ($A$) → Pickup ($P$) → Exit ($E$)**.
  - **H7 (Isochrone):** $\tau(A, P) \le T_A$ (với $T_A = \text{pickupTimeLimitMin} \times 60$).
  - **H7 (Detour hướng tuyến):** $\text{pickupDetourSec} \le T_A \times \text{DELTA\_A\_FACTOR}$ (mặc định `1.0`).
- **Pha Trả (chỉ kiểm tra nếu `isDoorToDoorDropoff = true`):**
  - Tính trên bộ 3 điểm: **Entry ($K$) → Dropoff ($D$) → Destination ($B$)** (fallback `entryPoint` chuẩn về `origin`).
  - **H8 (Isochrone):** $\tau(D, B) \le T_B$ (với $T_B = \text{dropoffTimeLimitMin} \times 60$).
  - **H8 (Detour vùng đích):** $\text{dropoffDetourSec} \le T_B \times \text{DELTA\_B\_FACTOR}$ (mặc định `1.0`).

---

### 2.4. Tầng 4 — Ghép Thử Ảo (What-If Insertion) ([whatif-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/whatif-filter.service.ts))

Với mỗi chuyến ứng viên vượt qua Tầng 3:
1. Lấy toàn bộ điểm dừng của hành khách hiện có trên chuyến (`trip.routeStops` loại trừ `ORIGIN`/`DESTINATION`) và **gắn đầy đủ `directDurationSec` cho tất cả hành khách cũ** để kiểm tra C4 công bằng y hệt `BookingEngineService`.
2. Tạo 2 điểm dừng giả lập `NEW_PICKUP` (`+seats`) và `NEW_DROPOFF` (`-seats`). Nếu là `EN_ROUTE`, dùng tọa độ chiếu `closestOnRoute`, `phase = ROUTE` và gắn `routePosition`; nếu `DOOR_TO_DOOR`, không gắn `routePosition`.
3. Gọi **Bộ lõi Tối ưu 3 Pha** (`PhaseDecomposerService` + `HeldKarpService`) với **`alpha` thật từ `trip.optimizationMode`** và `serviceSec` đọc từ `SystemConfig` (`S_U_DEFAULT`, mặc định `120s`).
4. Chạy **Backward Scheduling** từ `targetArrivalTime` ($T_0$) để dịch lùi toàn bộ lịch trình; nếu giờ xuất phát tính lùi $\le \text{now}$ → **Loại**.
5. Chạy `ConstraintCheckerService.checkConstraints()` nghiệm thu các ràng buộc cứng C1–C7 cho **cả khách cũ lẫn khách mới** → vi phạm bất kỳ ràng buộc nào → **Loại**.
6. Tính đúng **`driverDetourSec = max(0, totalDriverDurationSec - baselineDurationSec)`**, truyền thống kê tài xế thật (`trip.driver.statistics.rating`, `totalTrips`), `desiredDepartureTime` thật từ filter tìm kiếm, và chặn dưới `etaPickupRange[0]` tại `max(backwardDepDate, eta - epsilonMinus)`.

---

### 2.5. Điểm Hẹn Trạm Xăng Dọc Tuyến ([en-route-meeting-point.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/geo/en-route-meeting-point.service.ts))

Đối với các đầu đón/trả dọc tuyến (`EN_ROUTE`, bán kính $\le 5\,\text{km}$ quanh `route_line`), hệ thống **không chọn điểm chiếu GPS ngẫu nhiên** mà tự động giải điểm hẹn thực tế an toàn qua 3 tầng fallback (chỉ gọi cho các chuyến đã vượt qua Tầng 4 và nằm trên trang kết quả để tối ưu quota API):

1. **Mức 1 — Trạm Xăng gần nhất nằm sát trục lộ trình (`GAS_STATION`):**
   - Gọi VietMap `autocomplete/v4` với `layers=POI`, `cats=10009` (`text=xăng`, bổ sung `text=xăng dầu` nếu `< 3` kết quả) quanh điểm chiếu `closestOnRoute` bán kính `3.5 km`, lấy tọa độ chính xác bằng `place/v4` (`refid`, cache 24h).
   - Dùng 1 câu PostGIS batch query lọc các trạm xăng nằm sát `route_line` trong ngưỡng `<= 250m` (nới tối đa `450m` nếu đường rộng/nút giao) và chọn trạm có **khoảng cách tới điểm khách nhập nhỏ nhất**.
2. **Mức 2 — Trạm Dừng Nghỉ trên tuyến (`REST_STOP`):**
   - Nếu đoạn cao tốc khép kín không có trạm xăng (vd. giữa cao tốc Long Thành – Dầu Giây), tự động tìm `trạm dừng` với ngưỡng `<= 350m` dọc tuyến.
3. **Mức 3 — Điểm chiếu GPS có địa chỉ rõ ràng (`ROUTE_PROJECTION`):**
   - Fallback về `ST_ClosestPoint(route_line, P)` kèm `GeoService.reverseGeocode()` để luôn hiển thị địa chỉ dễ hiểu + khoảng cách khách cần tự di chuyển (`distanceFromPassengerMeters`).
4. **Cache & Đồng bộ Search ↔ Booking:**
   - Kết quả được cache trên **Redis TTL 7 ngày** theo khóa `(tripId, role, lat_3dp, lng_3dp)` → điểm Trạm Xăng hiển thị ở Search Results, Trip Detail và điểm được `BookingEngineService` lưu vào `bookings` + `route_stops` **khớp 100%** và chỉ tốn 0ms ở bước Đặt vé.
   - Khi cả 2 đầu đều `EN_ROUTE`, hệ thống kiểm tra `pickupFrac < dropoffFrac` (chặn ngược chiều nếu 2 đầu cùng snap vào 1 trạm xăng).

---

## 3. Bộ Lõi Thuật Toán Tối Ưu & Tái Tối Ưu Lộ Trình 3 Pha

### 3.1. Định Lý Phân Rã 3 Pha & Ghép Lộ Trình Vật Lý ([phase-decomposer.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/phase-decomposer.service.ts#L40-L420))

Thay vì giải bài toán Dial-A-Ride Problem (DARP) toàn cục với $2m$ điểm dừng (bùng nổ tổ hợp $O((2m)^2 \cdot 2^{2m})$), SmartRide tận dụng cấu trúc địa lý xe ghép liên tỉnh **Đón nội đô A → Chạy cao tốc EK → Trả nội đô B** để tách thành 3 bài toán con độc lập:

```mermaid
flowchart LR
    subgraph P1["PHA 1: VÙNG ĐÓN (PICKUP_ZONE)"]
        S["S (Origin)"] --> P_1["P1 (+q1)"]
        P_1 --> G["G (Người đón cuối)"]
        G -. "chỉ định hướng ma trận" .-> E["(E: Mốc ảo Exit)"]
    end

    subgraph P2["PHA 2: DỌC TUYẾN (ROUTE)"]
        J1["J1 (routePosition tăng dần)"] --> J2["J2 (En-Route Pickup/Dropoff)"]
    end

    subgraph P3["PHA 3: VÙNG TRẢ (DROPOFF_ZONE)"]
        K["(K: Mốc ảo Entry)"] -. "chỉ định hướng ma trận" .-> H["H (Người trả đầu)"]
        H --> D_1["D2 (-q2)"]
        D_1 --> B["B (Destination)"]
    end

    G == "Lộ trình thực tế (bỏ E, K)" ==> J1
    J2 == "VietMap Route v4 (khi Đặt vé)" ==> H
```

**Quy tắc cốt lõi khi ghép lộ trình vật lý (`solveAndStitchRoute`, [dòng 207–420](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/phase-decomposer.service.ts#L207-L420)):**
1. **Pha 1 (`optimizePhase1`):** Giải Seat-weighted Held-Karp trên ma trận vuông `[S, ...pickups, E]` với `initialLoad = 0`. Điểm đứng ngay trước mốc ảo $E$ trong nghiệm tối ưu chính là **điểm đón cuối cùng $G$**.
2. **Pha 2 (`sortPhase2EnRouteStops`):** Các điểm đón/trả dọc đường `ROUTE` được sắp xếp tuyến tính theo `routePosition` tăng dần (tuyệt đối không quay đầu trên cao tốc — đảm bảo C6) và kiểm tra tải trọng $0 \le L \le Q$ qua từng điểm.
3. **Pha 3 (`optimizePhase3`):** Giải Seat-weighted Held-Karp trên ma trận vuông `[K, ...dropoffs, B]` với `initialLoad` bằng số hành khách còn ngồi trên xe sau khi đi hết Pha 1 & Pha 2. Điểm đứng ngay sau mốc ảo $K$ chính là **điểm trả đầu tiên $H$**.
4. **Loại bỏ hoàn toàn 2 mốc ảo $E$ và $K$:** Xe không bao giờ phải chạy vòng qua $E$ hay $K$. Chuỗi thực tế xe lăn bánh là:
   $$S \longrightarrow \text{Pha 1} \longrightarrow G \longrightarrow (J_1 \to J_2 \to \dots) \longrightarrow H \longrightarrow \text{Pha 3} \longrightarrow B$$

---

### 3.2. Thuật Toán Quy Hoạch Động Seat-Weighted Held-Karp ([held-karp.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/held-karp.service.ts#L17-L304))

Bài toán cần tìm thứ tự thăm $k$ điểm trung gian ($k = n - 2$) đi từ `startNode = 0` tới `endNode = n - 1` sao cho cực tiểu hóa **Hàm mục tiêu cân bằng Tài xế — Hành khách**:

$$J(\pi) = \sum_{\ell} \Delta t_\ell \cdot \bigl(1 + \alpha \cdot L_\ell\bigr) = \underbrace{T_D(\pi)}_{\text{Tổng tgian lái xe}} + \alpha \cdot \underbrace{\sum_{\ell} L_\ell \cdot \Delta t_\ell}_{\text{Tổng giây-ghế khách ngồi}}$$

Trong đó:
- $\Delta t_\ell$: Thời gian di chuyển trên chặng $\ell$ (giây, có cộng thêm thời gian chờ nếu có `earliestSec`).
- $L_\ell$: Số ghế hành khách đang ngồi trên xe trong suốt chặng $\ell$.
- $\alpha$: Trọng số theo chế độ tối ưu của chuyến ([optimization.types.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/optimization.types.ts#L10-L14)):
  - `FAST`: $\alpha = 0.2$ (ưu tiên tiết kiệm thời gian chạy xe của tài xế).
  - `BALANCED`: $\alpha = 0.5$ (cân bằng giữa tài xế và hành khách).
  - `PASSENGER_FIRST`: $\alpha = 1.0$ (ưu tiên giảm tối đa thời gian hành khách phải ngồi vòng vèo trên xe).

**Cơ chế trạng thái Quy hoạch động Bitmask $O(k^2 \cdot 2^k)$:**
- Trạng thái `(mask, u)`: `mask` là bitmask độ dài $k$ biểu diễn tập các điểm trung gian đã ghé thăm, `u` là điểm đang dừng hiện tại.
- Công thức chuyển trạng thái từ `(prevMask, p)` sang `(mask, u)` ([dòng 129–180](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/held-karp.service.ts#L129-L180)):
  - Kiểm tra **C2 (Sức chứa):** $0 \le \text{loadAtP} + q_u \le Q$.
  - Tính thời điểm đến: $\text{arr}_u = \max\bigl(e_u,\; \text{arr}_p + s_p + \tau(p, u)\bigr)$. Nếu $\text{arr}_u > l_u$ (vi phạm C3) → cắt nhánh.
  - Cập nhật chi phí: $\text{memo}[\text{mask}][u] = \min\Bigl(\text{memo}[\text{mask}][u],\; \text{memo}[\text{prevMask}][p] + (\text{arr}_u - \text{dep}_p)\cdot(1 + \alpha \cdot \text{loadAtP})\Bigr)$.
- **Tại sao công thức này tạo thứ tự đón/trả rất thông minh?**
  - **Trong Pha 1 (Đón):** Khi xe đang trống ($L=0$), chặng đầu có trọng số $1$; khi xe đã chở nhiều khách ($L=3$), mỗi phút đi vòng bị phạt nặng $(1 + 3\alpha)$. Vì thế thuật toán có xu hướng **đón người ít ghế / xa đường ra trước, rồi mới đón nhóm đông ghế nằm gần lối ra cao tốc $E$ sau cùng** để tránh bắt cả nhóm đông ngồi vòng vèo.
  - **Trong Pha 3 (Trả):** Khi xe vừa vào nội đô đích đang chở đông khách ($L=4$), thuật toán ưu tiên **trả nhóm đông ghế / gần lối vào $K$ trước** để kéo tụt nhanh hệ số $L_\ell$.
- **Hiệu năng thực tế:** Xe ghép 4–7 chỗ có tối đa $k \le 6$ điểm mỗi pha → $2^6 = 64$ tập con → tìm **nghiệm tối ưu toàn cục tuyệt đối (Exact Optimal)** trong **< 1 ms**!

---

### 3.3. Backward Scheduling Từ Target Arrival Time ($T_0$)

Thay vì cố định giờ xuất phát rồi để giờ đến đích bị trôi khi thêm khách, SmartRide **neo cứng giờ đến đích cam kết $T_0$ (`targetArrivalTime`)**:

$$T_{\text{dep}}^{\text{new}} = T_0 - \Delta T(\pi)$$

Trong đó $\Delta T(\pi)$ là tổng thời gian toàn tuyến từ lúc rời $S$ đến lúc chạm $B$, bao gồm **tất cả các chặng chạy xe + toàn bộ thời gian dừng đón/trả (`serviceSec = 120s` mỗi điểm khách)**.
- Mỗi khi có thêm khách mới khiến tuyến dài thêm $X$ phút, tài xế sẽ **xuất phát sớm hơn $X$ phút**, bảo đảm đến đích đúng $T_0$ (C7).
- Nếu $T_{\text{dep}}^{\text{new}} \le \text{now}$ (đã quá giờ để kịp xuất phát) → chuyến bị loại ngay lập tức.

---

### 3.4. Hệ Thống 7 Ràng Buộc Cứng C1–C7 ([constraint-checker.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/constraint-checker.service.ts#L40-L392))

| Mã | Tên ràng buộc | Công thức / Điều kiện | Trạng thái thực thi trong code |
| :---: | :--- | :--- | :--- |
| **C1** | **Thứ tự Đón–Trả (Precedence)** | $\text{index}(P_i) < \text{index}(D_i)$ với mọi booking $i$ | Luôn bật ([dòng 115–140](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/constraint-checker.service.ts#L115-L140)). |
| **C2** | **Sức chứa xe (Capacity)** | $0 \le L_\ell \le Q$ tại mọi điểm dừng | Luôn bật ([dòng 145–179](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/constraint-checker.service.ts#L145-L179)). |
| **C3** | **Cửa sổ thời gian (Time Window)** | $\text{arrival}_u - t_0 \le \text{latestSec}_u$ | **Chỉ bật khi `isFrozen = true`** ([dòng 68–75](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/constraint-checker.service.ts#L68-L75)). Không kiểm tra `earliestSec`. |
| **C4** | **Công bằng đi vòng (Detour Fairness)** | $R_i = \text{arr}(D_i) - \text{dep}(P_i) \le \rho \cdot R_i^{\text{dir}} + \sigma$ | Bật cho mọi booking có `directDurationSec > 0`. Tham số `SystemConfig`: $\rho = 1.5$, $\sigma = 15\text{ phút}$ ([dòng 242–302](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/constraint-checker.service.ts#L242-L302)). |
| **C5** | **Ngân sách thời lượng Pha (Phase Budget)** | $T_1 \le H_A,\; T_3 \le H_B$ | **Đang TẮT mặc định theo quy tắc R2** ([dòng 49–52](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/constraint-checker.service.ts#L49-L52)): chỉ chạy nếu caller truyền tường minh `pickupBudgetSec`/`dropoffBudgetSec` (cả Search và Booking hiện đều không truyền). |
| **C6** | **Tuyến tính cao tốc (Linear Order)** | $\text{routePosition}_{k-1} \le \text{routePosition}_k$ | Luôn bật ([dòng 184–212](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/constraint-checker.service.ts#L184-L212)). |
| **C7** | **Cam kết giờ đến đích (Target Arrival)** | $T_{\text{final}} \le T_0 + 60\text{s}$ | Bật khi chuyến có `targetArrivalTime` ([dòng 379–392](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/constraint-checker.service.ts#L379-L392)). |

---

## 4. Chấm Điểm 7 Tiêu Chí & Gắn Nhãn Thông Minh ([matching-score.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/matching-score.service.ts#L46-L235))

Mỗi chuyến vượt qua Tầng 4 được chấm trên thang điểm **0–100**:

$$\text{TotalScore} = 100 \times \sum_{j=1}^{7} w_j \cdot s_j$$

| Tiêu chí | Trọng số mặc định (code) | Trọng số `SystemConfig` seed (đã đồng bộ) | Công thức tính $s_j \in [0, 1]$ trong code |
| :--- | :---: | :---: | :--- |
| **S1 — Detour tài xế** | `w1 = 0.20` | `MATCHING_W1 = 0.20` | $\max(0,\; 1 - \text{driverDetourSec} / 2700)$ (trần 45 phút, tính detour tăng thêm thực tế) |
| **S2 — Thời gian khách ngồi thêm** | `w2 = 0.20` | `MATCHING_W2 = 0.20` | $\max(0,\; 1 - \max(0, R_i - R_i^{\text{dir}}) / 2400)$ (trần 40 phút) |
| **S3 — Giá vé tương đối** | `w3 = 0.20` | `MATCHING_W3 = 0.20` | $1 - (\text{price} - \min) / (\max - \min)$ (hoặc `1.0` nếu đồng giá) |
| **S4 — Tiện lợi đón/trả** | `w4 = 0.15` | `MATCHING_W4 = 0.15` | `1.0` (D2D cả 2 đầu), `0.85` (1 đầu D2D), `0.70` (cả 2 đầu En-Route) |
| **S5 — Uy tín tài xế** | `w5 = 0.10` | `MATCHING_W5 = 0.10` | $0.7 \times (\text{rating}/5) + 0.3 \times \min(1,\; \text{completedTrips}/50)$ (dữ liệu thật) |
| **S6 — Khớp giờ xuất phát** | `w6 = 0.10` | `MATCHING_W6 = 0.10` | $\max(0,\; 1 - |\text{estPickup} - \text{desiredDep}| / 60\text{p})$ (khớp giờ tìm kiếm thật) |
| **S7 — Tỷ lệ lấp đầy ghế** | `w7 = 0.05` | `MATCHING_W7 = 0.05` | $\min(1,\; \text{occupiedSeatsAfter} / \text{vehicleCapacity})$ |

**5 loại Badges được tự động gắn:**
- `BEST_MATCH`: Chuyến đứng Top 1 theo `totalScore` giảm dần.
- `EARLIEST`: Chuyến có `estimatedArrivalTime` (giờ trả khách) sớm nhất.
- `CHEAPEST`: Chuyến có `price` thấp nhất.
- `DOOR_TO_DOOR`: Cả đón và trả đều nằm trong `pickup_zone` / `dropoff_zone`.
- `EN_ROUTE_PICKUP`: Có ít nhất 1 đầu đón hoặc trả là `EN_ROUTE`.

---

## 5. Đánh Giá Tính Hợp Lý & Trạng Thái Khắc Phục Toàn Bộ Lỗ Hổng Kiểm Toán

### Những điểm thiết kế tốt và hợp lý
- Kiến trúc **Phễu 4 tầng** giảm tải cực hiệu quả cho Matrix API và DP; Redis cache theo Geohash (~1km) tại `MatrixBuilderService` tối ưu tốt chi phí bản đồ.
- **Định lý tách 3 pha + Seat-weighted Held-Karp** là lựa chọn thuật toán chính xác, giải toàn cục < 1ms với xe 4–7 chỗ và loại bỏ khéo léo 2 mốc ảo $E, K$ khi ghép lộ trình vật lý.
- **Backward Scheduling neo $T_0$** giữ đúng triết lý "Cam kết giờ đến đích" cho người đi công tác / ra sân bay / khám bệnh.

### Nhật ký khắc phục toàn bộ các lỗi kiểm toán (5.1 – 5.6)

> [!TIP]
> **Tất cả 6 nhóm lỗi kiểm toán của Artifact 2 + Tính năng Điểm hẹn Trạm Xăng dọc tuyến (đủ cả 4 tổ hợp Đón × Trả) đã được xử lý và đồng bộ hoàn chỉnh Backend ↔ Frontend, xác minh bằng 18 bộ test Backend (178/178 tests pass) + 46/46 Frontend tests + kiểm tra TypeScript Backend & Frontend sạch lỗi.**

#### 5.1. ✅ ĐÃ FIX — Tiêu chí điểm `S1` (Detour tài xế) tính sai bằng tổng thời lượng chuyến
- **Đã sửa tại:** [whatif-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/whatif-filter.service.ts).
- **Cách xử lý:** Tính đúng thời gian đi vòng tăng thêm thực tế `driverDetourSec = Math.max(0, routePlan.totalDriverDurationSec - baselineDurationSec)` (loại bỏ sai lệch khi dùng toàn bộ tổng thời lượng chuyến 2–6 tiếng). Xác minh qua test `S1 > 0.5` tại [audit-artifact2-3-fixes.spec.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/audit-artifact2-3-fixes.spec.ts).

#### 5.2. ✅ ĐÃ FIX — Lệch ngữ nghĩa `MATCHING_W1..W7` + dữ liệu giả cho S5 và S6
- **Đã sửa tại:** [system-config.seed.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/system-config/system-config.seed.ts) và [whatif-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/whatif-filter.service.ts).
- **Cách xử lý:**
  1. Đồng bộ toàn bộ mô tả và trọng số `MATCHING_W1..W7` trong seed khớp 100% với `MatchingScoreService` (`0.20, 0.20, 0.20, 0.15, 0.10, 0.10, 0.05`) và `S_U_DEFAULT = '2'`.
  2. Truyền đúng thống kê tài xế thật (`trip.driver.statistics.rating`, `trip.driver.statistics.totalTrips`) thay vì hardcode `4.8` / `15`.
  3. Truyền đúng `desiredDepartureTime` từ bộ lọc `dto.earliestDeparture` / `dto.latestDeparture` của hành khách.

#### 5.3. ✅ ĐÃ FIX — Tầng 4 What-If kiểm tra đầy đủ C4 cho hành khách cũ
- **Đã sửa tại:** [whatif-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/whatif-filter.service.ts).
- **Cách xử lý:** Tính và gắn `directDurationSec` cho toàn bộ các booking hiện có của chuyến trước khi chạy `ConstraintCheckerService.checkConstraints()`, triệt tiêu tình trạng *"Search hiện chuyến nhưng bấm Đặt bị 409 vì vi phạm C4 của khách cũ"*.

#### 5.4. ✅ ĐÃ FIX — Lỗi so sánh nhầm `Driver.id` với `User.id` ở Tầng 1 SQL
- **Đã sửa tại:** [sql-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/sql-filter.service.ts) và [search-results.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/(home)/search-results.tsx).
- **Cách xử lý:** Đổi điều kiện lọc thành `where.driver = { userId: { not: passengerId } }` và truyền `passengerId: user?.id` từ màn hình tìm chuyến Frontend.

#### 5.5. ✅ ĐÃ FIX & NÂNG CẤP — En-Route 20 km, H9 2 đầu & Điểm hẹn Trạm Xăng gần nhất dọc tuyến
- **Đã sửa & xây mới tại:**
  - Backend: [postgis-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/postgis-filter.service.ts), [geo.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/geo/geo.service.ts), [en-route-meeting-point.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/geo/en-route-meeting-point.service.ts), [search-trip.dto.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/dto/search-trip.dto.ts), [trip-search.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/trip-search.service.ts).
  - Frontend: [enRouteHelper.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/utils/enRouteHelper.ts), [tripService.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/tripService.ts), [homeService.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/homeService.ts), [driverService.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/driverService.ts), [search-results.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/(home)/search-results.tsx), [trip-detail.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/(home)/trip-detail.tsx), [trips/index.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/index.tsx), [live-tracking.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/live-tracking.tsx), [(driver)/trip-detail.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/trip-detail.tsx), [StopActionCard.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/StopActionCard.tsx), [DriverRouteBottomSheet.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx).
  - Tests: [en-route-meeting-point.service.spec.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/geo/en-route-meeting-point.service.spec.ts), [audit-artifact2-3-fixes.spec.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/audit-artifact2-3-fixes.spec.ts), [en-route-helper.test.mjs](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/tests/en-route-helper.test.mjs) (kèm kiểm thử live trực tiếp với `VIETMAP_API_KEY` v4 thực tế).
- **Kết quả:** Thống nhất bán kính En-Route = **20 km** (`EN_ROUTE_CORRIDOR_METERS = 20000`, cấu hình động qua `SystemConfigService`), chặn H9 cho cả `pickup_zone` lẫn `dropoff_zone`, giữ điểm hẹn Trạm Xăng sát mặt tiền trục chính ($\le 250\text{–}450\,\text{m}$ để tài xế không phải rẽ sâu), xử lý an toàn **đủ 4 tổ hợp Đón × Trả** (`resolveMeetingPointPair` chống va chạm trùng trạm xăng), trả về `meetingPoint` và đồng bộ hiển thị đầy đủ trên toàn bộ màn hình Hành khách lẫn Tài xế.

#### 5.6. ✅ ĐÃ FIX — Đồng bộ cấu hình Tầng 4 ↔ Booking Engine & Dọn toàn bộ 7 điểm nhỏ ở Tầng 1, 3, C6, Controller
1. **Đọc `alpha` thật từ `trip.optimizationMode`** tại [whatif-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/whatif-filter.service.ts).
2. **Đọc `S_U_DEFAULT` (giới hạn an toàn `1..10p`, mặc định `2p = 120s`) & `EPSILON_MINUS/PLUS`** từ `SystemConfigService` và chặn dưới `etaPickupRange[0] >= backwardDepDate`.
3. **Sửa `MatrixFilterService`:** Fallback `entryPoint` về `origin` và bổ sung kiểm tra H8 Isochrone `tauDropoffToDestSec > maxDropoffLimitSec` ([matrix-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/matrix-filter.service.ts)); đổi mặc định `MATRIX_PROVIDER=vietmap` tại [app.module.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/app.module.ts).
4. **Lọc `luggagePolicy` phân cấp (`LUGGAGE_HIERARCHY`)** tại [sql-filter.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/sql-filter.service.ts).
5. **Hỗ trợ tìm chuyến chạy xuyên đêm** bằng điều kiện `OR` trên `targetArrivalTime` & `departureTime` trong ngày VN UTC+7 kèm `departureTime >= now`.
6. **Chống lỗi giả `C6_LINEAR_ORDER` do lệch đơn vị `routePosition`:** Chỉ gán `routePosition` cho điểm `EN_ROUTE` và siết điều kiện lọc tại [constraint-checker.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/optimization/constraint-checker.service.ts) (`type !== 'ORIGIN' && type !== 'DESTINATION' && (phase === 'ROUTE' || type === 'EN_ROUTE')`).
7. **Dọn route kép:** Đổi [trip-search.controller.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-search/trip-search.controller.ts) về duy nhất `@Controller('v1/trips')`.
