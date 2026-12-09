# Artifact số 1: Phân tích & Đánh giá Luồng Đăng Chuyến (Trip Publish Flow)

> [!TIP]
> **Trạng thái tài liệu:** Đã được cập nhật theo mã nguồn mới nhất **sau khi khắc phục toàn bộ 6 nhóm bất hợp lý** ở Mục 5 (Frontend TypeScript, Backend Build TypeScript và 79/79 Vitest unit tests đều pass).

---

## 1. Tổng quan Kiến trúc & Luồng End-to-End

Toàn bộ luồng Đăng Chuyến của Tài xế đi qua màn hình [publish.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/publish.tsx) → [tripService.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/tripService.ts) → [trip-publish.controller.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-publish/trip-publish.controller.ts) → [trip-publish.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-publish/trip-publish.service.ts).

```mermaid
flowchart TD
    S0["Tài xế mở màn hình Đăng chuyến (publish.tsx)"] --> V0["GET /api/vehicles (Tải danh sách xe thật của tài xế)"]
    S0 --> S1["Bước 1/5: Lộ trình (Step1LocationGrab)\nSearch VietMap + Xác nhận ghim 2D (A → B ≥ 20km)"]
    S1 --> S2["Bước 2/5: Tuyến đường (Step2RouteGrab)\nPOST /api/v1/trips/route-options → VietMap Route v4"]
    S2 -. "Pre-fetch song song" .-> ZP["GET /api/v1/trips/zone-preview\nMapbox Isochrone A(T_A) & B(T_B)"]
    S2 --> S3["Bước 3/5: Phạm vi đón/trả (Step3ZoneGrab)\n1/2 Vùng đón T_A → 2/2 Vùng trả T_B (5–60p)"]
    S3 --> S4["Bước 4/5: Cấu hình (Step4Config)\nXe, Giờ đến T_0 (> now+24h), Ghế (≤ sức chứa-1), Giá, Hành lý, Ảnh Cloudinary"]
    S4 -. "Upload ảnh ngay" .-> UP["POST /api/v1/trips/upload-image → Cloudinary"]
    S4 --> S5["Bước 5/5: Xem lại & Xác nhận (Step5Review)\nKiểm tra Zod Schema → POST /api/v1/trips"]

    S5 --> BE["TripPublishService.createTrip()"]
    BE --> VAL["Validate 6 lớp:\nA→B ≥ 20km, Server tự tính T_dep & kiểm tra T_0 > now+24h,\nTài xế APPROVED, Ví ≥ ký quỹ, Xe APPROVED & ghế ≤ cap-1,\nKhông trùng khoảng [T_dep, T_0] ± 60p"]
    VAL --> CALC["Tính toán hình học & 3 pha:\nDecode Polyline → X, Y, Highway EK → Isochrone A, B"]
    CALC --> TX["Prisma $transaction (nguyên tử):\n1. INSERT trips\n2. INSERT route_details\n3. UPDATE trips PostGIS (route_line, pickup_zone, dropoff_zone)\n4. INSERT route_stops (ORIGIN + DESTINATION)"]
    TX --> BQ["SchedulerService → Redis/BullMQ\n(freeze-trip, remind-driver, remind-passenger)"]
    BQ --> DONE["Trả về CreateTripResponseDto (201 Created)\nĐiều hướng về tab Chuyến xe"]
```

---

## 2. Chi tiết 5 Bước Luồng Đăng Chuyến ở Frontend

| Bước | Thành phần UI | API gọi trong bước | Dữ liệu thu thập & hành vi chính |
| :--- | :--- | :--- | :--- |
| **Khởi tạo** | `CreateTripScreen` ([publish.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/publish.tsx#L168-L256)) | `GET /api/vehicles` (`useMyVehicles`) | Tải danh sách xe thật của tài xế từ DB, đồng bộ `vehicleId` mặc định và tính tự động `maxSeatsForVehicle = min(8, seatCapacity - 1)`. |
| **Bước 1/5: Lộ trình** | [Step1LocationGrab.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/Step1LocationGrab.tsx) | VietMap Autocomplete / Reverse Geocode (`geoService`) | Gồm 2 màn hình con:<br>1. **Search:** Tự lấy GPS hiện tại làm điểm đi, tìm địa chỉ, đảo chiều (`Swap`), chọn điểm phổ biến.<br>2. **Bản đồ 2D xác nhận:** Ghim tâm tinh chỉnh lần lượt `1/2 Điểm xuất phát` → `2/2 Điểm đến`, chặn sang Bước 2 nếu Haversine `< 20 km` hoặc trùng toạ độ.<br>• Nếu tài xế quay lại Bước 1 đổi điểm A/B, hệ thống tự **reset** `encodedPolyline`, `routeDistanceM`, `routeDurationSec` để nạp lại tuyến mới. |
| **Bước 2/5: Tuyến đường** | [Step2RouteGrab.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/Step2RouteGrab.tsx) | `POST /api/v1/trips/route-options` (`@Public()`)<br>+ Pre-fetch `GET /api/v1/trips/zone-preview` | Nhận **duy nhất 1 tuyến tối ưu nhất** từ VietMap (`alternatives: false`). Luôn đồng bộ `encodedPolyline`, `routeDistanceM`, `routeDurationSec` mới nhất.<br>Tự gợi ý giá vé: $\text{suggestedPrice} = \text{round}(\frac{\text{km} \times 800}{10000}) \times 10000$. |
| **Bước 3/5: Phạm vi** | [Step3ZoneGrab.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/Step3ZoneGrab.tsx) | `GET /api/v1/trips/zone-preview?lat=&lng=&minutes=&vehicle=car` (`@Public()`) | 2 bước tuần tự: `1/2 Vùng đón T_A` (xanh lá) → `2/2 Vùng trả T_B` (đỏ). Chọn nhanh `10 / 15 / 20 phút` hoặc tuỳ chỉnh `5–60 phút` (mặc định `15 phút`). Mapbox Isochrone có fallback đa giác 36 đỉnh (35 km/h). |
| **Bước 4/5: Cấu hình** | `Step4Config` ([publish.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/publish.tsx#L1052-L1660)) | `POST /api/v1/trips/upload-image` (`@Roles(DRIVER)`) khi chọn ảnh | • **Phương tiện (`vehicleId`)**: Chọn từ xe đã đăng ký.<br>• **Thời gian đến đích mong muốn ($T_0$ — `targetArrivalTime`)**: Bắt buộc $T_0 > \text{hiện tại} + 24\text{h}$. Ứng dụng tự tính ngược giờ khởi hành dự kiến ban đầu $T_{\text{dep}} = T_0 - \text{routeDurationSec}$.<br>• **Số ghế mở bán (`seatsOffered`)**: Giới hạn động từ `1` đến `maxSeatsForVehicle` (tự động kẹp lại nếu đổi sang xe ít chỗ hơn).<br>• **Giá mỗi ghế (`pricePerSeat`)**: Tối thiểu `10.000đ`.<br>• **Chính sách hành lý (`luggagePolicy`)**, **Ghi chú (`driverNote`)**, **Ảnh giới thiệu xe (`images`)** (tối đa 6 ảnh, upload song song lên Cloudinary). |
| **Bước 5/5: Xác nhận** | `Step5Review` ([publish.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/publish.tsx#L1665-L1860)) | `POST /api/v1/trips` (`@Roles(DRIVER)`, chỉ dùng JWT) | Xem lại toàn bộ thông tin + bảng **Doanh thu ước tính** (`Tổng`, `Phí nền tảng 10%`, `Thực nhận 90%`). Gửi đầy đủ `bookingCutoffMin = 1440`, `freezeBeforeMin = 1440` → invalidate cache và chuyển về tab Chuyến xe. |

---

## 3. Toàn bộ Kiểm tra (Validation) & Business Logic

### 3.1. Ma trận kiểm tra 3 tầng (Frontend ↔ DTO ↔ Backend Service)

| Hạng mục kiểm tra | Frontend (`publish.tsx` / Zod) | Backend DTO ([create-trip.dto.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-publish/dto/create-trip.dto.ts)) | Backend Service ([trip-publish.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-publish/trip-publish.service.ts#L291-L450)) |
| :--- | :--- | :--- | :--- |
| **Xác thực & Quyền** | Gửi JWT Bearer Token (không gửi `driverId` qua query) | `JwtAuthGuard` + `@Roles(Role.DRIVER)` | Chỉ lấy duy nhất `driverId` từ JWT; nếu rỗng → `403 Forbidden` |
| **Hồ sơ tài xế duyệt** | — | — | Kiểm tra `verification_records` (`DOCUMENT` có ít nhất 1 bản ghi `APPROVED`), nếu chưa → `403 Forbidden` |
| **Số dư ví ký quỹ** | — | — | Kiểm tra `driver_wallets.balance >= minimum_balance`, nếu thiếu → `400 BadRequest` |
| **Phương tiện & Duyệt xe** | Chọn từ `GET /api/vehicles` | `@IsInt() @Min(1)` | Xe phải thuộc `driverId`, `isActive = true` và `verification.status === 'APPROVED'` (chặn nếu `PENDING` hoặc `REJECTED`) |
| **Số ghế mở bán** | Stepper động `1 .. seatCapacity - 1` | `@IsInt() @Min(1) @Max(8)` | Chặn nếu `seatsOffered > vehicle.seatCapacity - 1` (`400 BadRequest`) |
| **Khoảng cách A → B** | Haversine `>= 20 km` ở Bước 1 | `routeDistanceM >= 0` | PostGIS `ST_Distance(geography) >= 20.000 m` (20 km) |
| **Polyline tuyến** | Bắt buộc có `encodedPolyline` (tự reset khi đổi A/B) | `@IsString() @MinLength(10)` | Decode phải ra `>= 2` điểm toạ độ |
| **Thời gian (R1/R2/R3)** | $T_0 > \text{now} + 24\text{h}$ và $T_{\text{dep}} > \text{now}$ | `@IsDateString()` | **Server luôn tự tính** $T_{\text{dep}} = T_0 - \text{routeDurationSec}$, kiểm tra $T_{\text{dep}} > \text{now}$ và $T_0 > \text{now} + 24\text{h}$ |
| **Trùng lịch chuyến khác** | — | — | Kiểm tra chồng lấn toàn bộ khoảng `[departureTime, estimatedArrival]` với vùng đệm nghỉ `±60 phút` giữa 2 chuyến *(bỏ qua khi `NODE_ENV === 'development'` để test)* |

### 3.2. Business Logic cốt lõi tại Backend

1. **Tuyến đường tối ưu (`getRouteOptions`):** Gọi VietMap Route v4 (`car`, `alternatives: false`, `annotations: congestion,toll`), có 2 lớp dự phòng: VietMap Route v3 → xấp xỉ Haversine × 1.3 ở 45 km/h.
2. **Cách ứng dụng tự tính giờ khởi hành ngược từ Giờ đến đích mong muốn (Rule R1/R2/R3):**
   - Trong thiết kế SmartRide, tài xế **không nhập giờ khởi hành**, mà chỉ chọn **Giờ đến đích mong muốn $T_0$** (`targetArrivalTime`, ví dụ: muốn tới Vũng Tàu lúc **12:00**).
   - **Ứng dụng (cả Frontend để hiển thị và Backend để lưu chuẩn) tự tính ra giờ xuất phát ban đầu** khi chuyến chưa có khách nào bằng cách trừ lùi thời gian chạy thẳng của VietMap (`routeDurationSec`):
     $$T_{\text{dep}} = T_0 - \text{routeDurationSec} \times 1000$$
     *(Ví dụ: chạy thẳng hết 2 giờ 15 phút → ứng dụng tự tính $T_{\text{dep}} = 12\text{:}00 - 2\text{h}15\text{p} = 09\text{:}45$).*
   - Sau này mỗi khi có hành khách đặt vé và phát sinh thời gian vòng đón/trả (ví dụ thêm 20 phút), thuật toán tối ưu sẽ tự động **lùi $T_{\text{dep}}$ sớm lên** (thành `09:25`) để vẫn đảm bảo đến đích đúng `12:00`, và tự động **chốt lịch (Freeze)** trước 24 giờ ($T_0 - 24\text{h}$).
3. **Chia 3 Pha tuyến đường ([route-calculator.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-publish/route-calculator.service.ts)):**
   - Tính **Lối ra vùng đón $X$** (`exitPoint`: đi từ $A$ đến $T_A$ phút) và **Lối vào vùng trả $Y$** (`entryPoint`: đi ngược từ $B$ về $T_B$ phút). Nếu $T_A + T_B \ge \text{tổng thời gian tuyến}$ thì $X = Y =$ trung điểm.
   - Trích xuất đoạn tuyến chính **$X \to Y$** (`highwaySegmentPolyline`) dạng GeoJSON `LineString`.
4. **Sinh đa giác vùng đón/trả Isochrone ([mapbox-isochrone.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/routing/mapbox/mapbox-isochrone.service.ts)):** Gọi song song Mapbox Isochrone API cho $A(T_A)$ và $B(T_B)$, fallback đa giác 36 đỉnh bán kính $R = \frac{35 \times T}{60}$ km.
5. **Lập lịch nền ([scheduler.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/scheduler/scheduler.service.ts)):** Đẩy 3 delayed job vào Redis/BullMQ (`freeze-trip` tại $T_0 - 24\text{h}$, `remind-driver` tại $T_{\text{dep}} - 60\text{p}$, `remind-passenger` tại $T_{\text{dep}} - 30\text{p}$) + sweeper dự phòng mỗi 60s.

---

## 4. Các Bảng Database bị Tác động khi Đăng Chuyến

```mermaid
sequenceDiagram
    participant S as TripPublishService
    participant PG as PostgreSQL + PostGIS
    participant RD as Redis (BullMQ)

    Note over S,PG: 1. Các truy vấn ĐỌC để Validate (ngoài transaction)
    S->>PG: PostGIS ST_Distance(A, B) >= 20km
    S->>PG: SELECT verification_records (DOCUMENT APPROVED)
    S->>PG: SELECT driver_wallets (balance >= minimum_balance)
    S->>PG: SELECT vehicles + verification (VEHICLE APPROVED & seat_capacity)
    S->>PG: SELECT trips (trùng khoảng [T_dep, T_0] ± 60p)

    Note over S,PG: 2. Ghi nguyên tử trong 1 PostgreSQL $transaction
    S->>PG: BEGIN TRANSACTION
    S->>PG: INSERT INTO trips (...) → trip_id
    S->>PG: INSERT INTO route_details (encoded_polyline, highway_segment_polyline...)
    S->>PG: UPDATE trips SET route_line, pickup_zone, dropoff_zone (PostGIS geography)
    S->>PG: INSERT INTO route_stops (2 dòng: ORIGIN & DESTINATION)
    S->>PG: COMMIT

    Note over S,RD: 3. Lập lịch nền (ngoài PostgreSQL)
    S->>RD: Enqueue freeze-trip, remind-driver, remind-passenger
```

### 4.1. Chính xác 3 Bảng PostgreSQL được GHI (nguyên tử trong 1 `$transaction`)

1. **`trips`** ([schema.prisma](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/prisma/schema.prisma#L474-L520) + 3 cột PostGIS có `GIST index`):
   - `driver_id`, `vehicle_id`, toạ độ & địa chỉ A/B, `departure_time` ($T_{\text{dep}}$), `target_arrival_time` ($T_0$), `estimated_arrival` ($= T_0$).
   - `seats_offered`, `available_seats`, `price_per_seat`, `luggage_policy`, `images` (tối đa 6 URL Cloudinary), `driver_note`.
   - `pickup_time_limit_min` ($T_A$), `dropoff_time_limit_min` ($T_B$), `optimization_mode` (`BALANCED`), `booking_cutoff_min` (`1440`), `freeze_before_min` (`1440`), `exit_point_lat/lng` ($X$), `entry_point_lat/lng` ($Y$), `status = 'OPEN_FOR_BOOKING'`, `is_frozen = false`.
   - 3 cột PostGIS (`$executeRaw` trên cùng `tx`): `route_line` (`geography(LineString, 4326)`), `pickup_zone` (`geography(Polygon, 4326)`), `dropoff_zone` (`geography(Polygon, 4326)`).
2. **`route_details`** (1–1 với `trips`): `encoded_polyline`, `total_distance_km`, `total_duration_min`, `total_detour_min = 0`, `highway_segment_polyline` (GeoJSON `LineString` đoạn $X \to Y$).
3. **`route_stops`** (1–N với `trips` — tạo đúng 2 dòng gốc):
   - Dòng 1: `stop_type = 'ORIGIN'`, `stop_order = 1`, `phase = 'PICKUP_ZONE'`, `route_position = 0`, `planned_departure = departureDate`, `status = 'PENDING'`.
   - Dòng 2: `stop_type = 'DESTINATION'`, `stop_order = 10`, `phase = 'DROPOFF_ZONE'`, `route_position = 1`, `planned_arrival = targetArrivalDate`, `status = 'PENDING'`.

### 4.2. Các bảng chỉ ĐỌC & không tác động
- **Chỉ ĐỌC:** `verification_records`, `driver_wallets`, `vehicles`, `trips` (kiểm tra trùng lịch).
- **KHÔNG ghi lúc Đăng Chuyến:** `driver_wallets`, `wallet_transactions`, `driver_statistics`, `notifications`, `operating_routes`, `bookings`.
- **Ngoài PostgreSQL:** **Cloudinary** (ảnh xe) và **Redis/BullMQ** (3 job tự động).

---

## 5. Tổng kết các Vấn đề đã Phát hiện & Khắc phục

| # | Vấn đề phát hiện ban đầu | Mức độ | Trạng thái & Cách đã khắc phục |
| :-: | :--- | :--- | :--- |
| **1** | Chưa kiểm tra tài xế duyệt (`APPROVED`), xe duyệt (`APPROVED`) và số dư ví ký quỹ tối thiểu | Nghiêm trọng | **Đã fix** trong [trip-publish.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-publish/trip-publish.service.ts#L341-L406) — kiểm tra đủ `DOCUMENT APPROVED`, `DriverWallet.balance >= minimumBalance`, `VEHICLE APPROVED`. |
| **2** | Chưa kiểm tra `seatsOffered <= vehicle.seatCapacity - 1` & chưa bọc `prisma.$transaction()` khi ghi 3 bảng | Nghiêm trọng | **Đã fix** cả Backend ([trip-publish.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-publish/trip-publish.service.ts#L156-L246), [postgis.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/postgis/postgis.service.ts#L131-L167)) lẫn Frontend ([publish.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/publish.tsx#L254-L270)) — giới hạn ghế theo xe và ghi nguyên tử 3 bảng trong 1 transaction. |
| **3** | Xung đột route `POST /v1/trips` giữa 2 Controller, lỗi double-prefix `/api/api/v1/trips` và fallback `?driverId=` | Trung bình | **Đã fix** trong [trip-publish.controller.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-publish/trip-publish.controller.ts#L39-L103), [trips.controller.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.controller.ts#L31-L36) và [tripService.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/tripService.ts#L141-L151) — tách route legacy sang `POST /trips/legacy`, bỏ double prefix và chỉ nhận `driverId` từ JWT. |
| **4** | Bug UI quay lại Bước 1 đổi điểm A/B nhưng `encodedPolyline` cũ không bị reset | Trung bình | **Đã fix** trong [publish.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/publish.tsx#L272-L320) — tự reset tuyến khi toạ độ A/B thay đổi và luôn đồng bộ polyline mới từ VietMap. |
| **5** | Kiểm tra trùng lịch chỉ so `departureTime ± 2h` & Backend tin tưởng `dto.departureTime` từ client | Trung bình | **Đã fix** trong [trip-publish.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-publish/trip-publish.service.ts#L305-L445) — server luôn tự tính $T_{\text{dep}} = T_0 - \text{routeDurationSec}$ và kiểm tra chồng lấn toàn khoảng `[T_dep, T_0] ± 60p`. |
| **6** | Lệch default `bookingCutoffMin`/`freezeBeforeMin` & dead code (`SystemConfig`, ~820 dòng component cũ) | Nhỏ | **Đã fix** — đồng bộ mặc định `1440` phút giữa FE & BE, xoá dead query `SystemConfig` và xoá ~820 dòng component legacy trong `publish.tsx`. |
