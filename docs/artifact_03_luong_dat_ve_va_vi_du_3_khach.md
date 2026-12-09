# Artifact 3: Luồng Đặt Vé, Tái Tối Ưu, Thanh Toán, Freeze T-24h & Ví Dụ 3 Hành Khách

---

## 1. Kiến Trúc Luồng Đặt Vé End-to-End Hiện Tại

SmartRide áp dụng mô hình **100% Instant Booking (`AUTO_ACCEPT`)** kết hợp **Dynamic Re-optimization (Tái tối ưu động)** và **Deferred Commitment (Chốt lịch cam kết tại T-24h)**. Tài xế không duyệt tay từng vé; mọi vé hợp lệ đều được xác nhận tức thì nếu vượt qua toàn bộ kiểm tra ràng buộc C1–C7.

```mermaid
sequenceDiagram
    autonumber
    actor P as Hành khách (App)
    participant BE as BookingEngineService
    participant Redis as Redis Lock, Cache & BullMQ
    participant PG as PostGIS + Matrix + VietMap
    participant DB as PostgreSQL (Prisma)
    participant PayOS as PayosService / PayOS

    P->>BE: POST /api/v1/bookings (tripId, seats, pickup, dropoff)
    BE->>Redis: SET lock:trip:{id} {token} EX 120 NX (retry 8x40ms)
    BE->>DB: Query Trip + RouteStops + Active Bookings
    BE->>BE: Validate (driver.userId != passengerId, !isFrozen, >24h trước T_0, còn ghế, không trùng)
    BE->>PG: PostGIS strict check (vùng 20km, H6 đúng chiều, H9 2 đầu) + EnRouteMeetingPointService (Trạm Xăng)
    BE->>PG: Tier 3 Matrix H7/H8 + Build Matrix Pha 1 [S..E] & Pha 3 [K..B] (VietMap Matrix v4)
    BE->>BE: PhaseDecomposer + Seat-weighted Held-Karp (tìm G, H theo alpha thật)
    BE->>PG: VietMap Route v4 nối chặng giữa thực tế G -> (J) -> H
    BE->>BE: EtaCalculator (lần 1) -> Backward Scheduling T_dep = T_0 - Delta_T
    BE->>BE: EtaCalculator (lần 2 từ T_dep mới) -> Check C1..C7 cho TẤT CẢ khách (cũ + mới)
    alt Vi phạm vùng 20km, H6/H7/H8/H9, C1..C7 hoặc T_dep <= now
        BE->>Redis: Unlock (Lua script)
        BE-->>P: 409 TRIP_NOT_FEASIBLE (giữ nguyên lộ trình cũ)
    else Khả thi tuyệt đối
        BE->>DB: $transaction (INSERT Booking PENDING + ServiceMode thật, Replace RouteStops, Update ETA ngầm khách cũ, Update Trip + route_details polyline, INSERT 1 Notification giữ chỗ 10p cho khách)
        BE->>Redis: Enqueue BullMQ expire-booking (delay = 10 phút) + Unlock (Lua script)
        BE-->>P: 201 Created (status=PENDING, holdMinutes=10, holdExpiresAt, pickup/dropoffMeetingPoint)
    end

    Note over P,PayOS: Bước thanh toán VietQR trong 10 phút giữ chỗ
    P->>PayOS: POST /api/payments/booking/create-payment (bookingId)
    PayOS->>DB: Kiểm tra booking != CANCELLED -> UPSERT payments (status = PENDING)
    PayOS-->>P: Trả mã QR VietQR + checkoutUrl + orderCode
    alt Thanh toán thành công trong 10 phút
        loop App polling mỗi 2.5s (hoặc PayOS Webhook)
            P->>PayOS: GET /api/payments/booking/status/:orderCode
        end
        PayOS->>DB: $transaction nguyên tử (chặn CANCELLED -> Booking=CONFIRMED, Payment=COMPLETED, Escrow, INSERT 2 Notifications cho Khách & Tài xế)
        PayOS-->>P: status = PAID -> App hiện Modal Đặt vé thành công
    else Quá 10 phút không thanh toán
        Redis->>BE: ExpireBookingProcessor (hoặc SchedulerService 60s sweep) -> expireUnpaidBooking()
        BE->>DB: $transaction nguyên tử (status=PENDING -> CANCELLED, trả ghế, tái tối ưu lộ trình, khôi phục T_dep, báo khách)
    end
```

---

## 2. Chi Tiết Các Bước Xử Lý & Business Logic Trong Code

### Bước 1 — Chống Race Condition bằng Distributed Lock ([booking-engine.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts#L1263-L1352))
- Khi 2 hành khách cùng bấm **"Đặt Ngay"** vào ghế cuối cùng, hệ thống chạy lệnh nguyên tử `SET lock:trip:{tripId} {token} EX 120 NX` trên Redis (có fallback `memoryLocks` trong RAM nếu Redis offline).
- Request đến sau retry tối đa **8 lần × 40ms** (tổng 320ms). Quá hạn sẽ nhận lỗi `409 TRIP_LOCKED_CONCURRENCY`.
- Luôn giải phóng khóa trong khối `finally` bằng Lua script kiểm tra đúng `lockToken` của chủ sở hữu.

### Bước 2 — Kiểm tra điều kiện hợp lệ ([booking-engine.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts#L162-L275))
1. Chuyến tồn tại và `trip.driver.userId !== passengerId` (chặn tài xế tự đặt chuyến mình).
2. `trip.isFrozen === false` (nếu đã khóa → `409 TRIP_FROZEN`).
3. **Hạn chót nhận khách:** Nếu có `targetArrivalTime`, bắt buộc `now < T_0 - 24h`; nếu chuyến cũ không có $T_0$, bắt buộc còn $\ge \max(\text{bookingCutoffMin}, 120)$ phút trước `departureTime` (vi phạm → `400 CUTOFF_EXCEEDED`).
4. `trip.status` thuộc `{OPEN_FOR_BOOKING, PARTIALLY_BOOKED, PUBLISHED}` và `trip.availableSeats >= seats`.
5. **Chống đặt trùng (`DUPLICATE_BOOKING`):** Từ chối nếu cùng `passengerId` đã có vé active trùng tọa độ đón & trả trong sai số `< 0.0001°` (~11m).

### Bước 3 — Phân tích không gian, Điểm hẹn Trạm Xăng & Tái tối ưu động 3 Pha ([booking-engine.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts))
1. **PostGIS Strict Check (`evaluateSpatialPlacement`):** Kiểm tra chặt chẽ điểm đón/trả nằm trong `pickup_zone`/`dropoff_zone` hoặc hành lang `route_line` $\le 5\,\text{km}$ (chặn bypass gọi thẳng API), H6 (`pos_p < pos_d`), H9 cả 2 đầu (`pickup_zone` & `dropoff_zone`), và gọi lại **Tier 3 Matrix H7/H8** cho đầu `DOOR_TO_DOOR`.
2. **Điểm hẹn Trạm Xăng dọc tuyến (`EnRouteMeetingPointService`):** Nếu đón/trả thuộc `EN_ROUTE`, tự động snap về **Trạm Xăng gần nhất trên `route_line`** (khớp cache từ màn hình Search), lưu đúng tọa độ, địa chỉ định dạng và `ServiceMode.EN_ROUTE` vào bảng `bookings` và `route_stops`.
3. **Dựng tập điểm dừng đầy đủ:** Gồm toàn bộ `route_stops` của khách cũ (có `directDurationSec`) + 2 điểm dừng `NEW_PICKUP` / `NEW_DROPOFF`.
4. **Chạy Held-Karp 3 Pha với `alpha` thật của chuyến & `S_U_DEFAULT` từ `SystemConfig`:**
   - Dựng 2 ma trận vuông Pha 1 `[S, ...pickups, E]` và Pha 3 `[K, ...dropoffs, B]` qua **VietMap Matrix v4**.
   - Tìm lại $G$ (Pha 1), sắp xếp tuyến tính Pha 2 theo `routePosition`, tìm lại $H$ (Pha 3), bỏ 2 mốc ảo $E, K$.
5. **Định tuyến thực tế chặng giữa `G → (J) → H`:** Gọi VietMap Route v4 lấy `midLegsDurationsSec` và `midRoutePolyline`, đồng thời cập nhật `route_details.encoded_polyline` & `total_detour_min`.
6. **Lan truyền ETA 2 lượt, Backward Scheduling & Nghiệm thu C1–C7:** Tính $T_{\text{dep}}^{\text{new}} = T_0 - \Delta T(\pi)$, nghiệm thu C1–C7 cho **TẤT CẢ khách (cũ + mới)**.
7. **Tạo Booking giữ chỗ tạm 10 phút (`BookingStatus.PENDING`):** Giữ ghế & lưu chuỗi `route_stops` mới, gửi thông báo nhắc thanh toán trong 10 phút cho hành khách (**chưa báo tài xế** cho đến khi PayOS `PAID`), và đẩy job `expire-booking` vào BullMQ (`delay = BOOKING_HOLD_MINUTES`).

### Bước 4 — Thanh toán PayOS VietQR, Tự động thu hồi giữ chỗ & Cơ chế Escrow ([payos.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/payments/payos.service.ts), [expire-booking.processor.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/scheduler/expire-booking.processor.ts))
- Ngay sau khi `POST /api/v1/bookings` trả về `201` (`status = PENDING`, `holdMinutes = 10`, `holdExpiresAt`), app gọi `POST /api/payments/booking/create-payment` ([trip-detail.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/(home)/trip-detail.tsx)):
  - Kiểm tra `booking.status !== CANCELLED`, tạo link VietQR trên PayOS và `UPSERT` bảng `payments` (`status = PENDING`).
  - Nếu khách đóng Modal chưa trả tiền, vé hiển thị trạng thái **"Chờ thanh toán • Giữ chỗ 10p"** kèm nút **"Thanh toán ngay"** tại [trips/index.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/index.tsx).
- Khi xác nhận `PAID` (qua polling 2.5s hoặc PayOS Webhook) → `handleBookingPaymentSuccess()` chạy transaction nguyên tử (`booking.updateMany` chặn `CANCELLED`):
  - Chuyển `bookings.status`: `PENDING` → **`CONFIRMED`**, `payments.status = COMPLETED`.
  - **Cơ chế Escrow:** Tiền vé được SmartRide tạm giữ, chỉ giải ngân vào ví tài xế khi hoàn thành chuyến.
  - Bắn 2 thông báo `BOOKING_CONFIRMED` cho hành khách và **lúc này mới thông báo cho tài xế**.
- **Nếu quá 10 phút vẫn chưa thanh toán:** BullMQ worker `ExpireBookingProcessor` (cùng dự phòng 60s `SchedulerService.sweepExpiredPendingBookings()`) gọi `expireUnpaidBooking()` trong Redis Lock + atomic DB guard (`status = PENDING AND payment != COMPLETED`): chuyển vé → `CANCELLED`, trả ghế trống, tái tối ưu lại lộ trình cho khách còn lại, khôi phục `trips.departureTime` và gửi thông báo hết hạn cho hành khách.

### Bước 5 — Chốt lịch Tự động tại T-24h (Auto-Freeze) ([scheduler.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/scheduler/scheduler.service.ts), [freeze-trip.processor.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/scheduler/freeze-trip.processor.ts))
Hệ thống có **3 lớp dự phòng** đảm bảo chuyến luôn được chốt khi vào khung $\le 24\text{h}$ trước $T_0$:
1. **BullMQ Delayed Job (`freeze-trip`):** Đã hẹn giờ từ lúc tài xế đăng chuyến.
2. **Sweep định kỳ 60 giây (`sweepDueTripsForFreeze`):** Quét các chuyến có khách sắp vào mốc $T_0 - 24\text{h}$ phòng trường hợp Redis/BullMQ restart.
3. **Lazy Auto-Freeze:** Khi hành khách mở tab Chuyến đi (`GET /api/bookings/me`, [bookings.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/bookings/bookings.service.ts)), nếu thấy vé nào đã vào khung $\le 24\text{h}$ mà chưa `isFrozen`, hệ thống tự chốt ngay tại chỗ. *(Ngoài ra tài xế/admin có thể chốt tay qua `POST /api/trips/:id/freeze`.)*

**Những gì `FreezeTripProcessor` làm khi chốt lịch:**
- **KHÔNG chạy lại Held-Karp** đổi thứ tự đón/trả nữa.
- Gọi VietMap Route v4 **toàn tuyến** qua tất cả các điểm `route_stops` để lấy `finalPolyline` + `legDurationsSec` chuẩn xác theo giao thông.
- Tính lại Backward Scheduling lần cuối, neo cứng điểm đích đúng `targetArrivalTime`.
- Khóa `trips.isFrozen = true`, cập nhật `route_details.encoded_polyline`, chốt `bookings.promisedPickupTime = ETA` và thu hẹp khung đón cam kết thành **±10 phút** (`[max(T_dep, ETA-10p), ETA+10p]`).
- Bắn thông báo `TRIP_FROZEN` cho **tất cả hành khách** (kèm giờ đón chính xác) và **tài xế** (kèm giờ xuất phát chính thức).

### Bước 6 — Luồng Huỷ vé, Tái tối ưu & Phương Án A Sau Freeze ([booking-engine.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts))
- Chỉ cho huỷ khi chuyến chưa `IN_PROGRESS` / `COMPLETED`.
- **Chính sách hoàn tiền đồng bộ (`calculateRefund`):** So sánh theo mốc **`targetArrivalTime - 24h` và `!trip.isFrozen`** (đồng bộ 100% giữa `BookingEngineService`, `BookingsService` và UI `trips/index.tsx`): trước mốc Freeze 24h hoàn **100%** (tạo `refund_requests` nếu đã `Payment.COMPLETED`); sau mốc Freeze hoàn **0%**.
- Gỡ 2 điểm dừng của vé bị huỷ khỏi `route_stops`, chạy lại Held-Karp + Backward Scheduling, **cập nhật lại `trips.departureTime`** (và khôi phục về $T_0 - \text{baseDurationSec}$ khi còn 0 khách) + cập nhật `route_details.encoded_polyline` / `total_detour_min`.
- **Phương án A (Huỷ vé sau Freeze khi tài xế chưa xuất phát):** Gọi lại VietMap Route v4 toàn tuyến, cập nhật `promisedPickupTime` ±10p mới & `departureTime` mới, và **bắn thông báo `TRIP_FROZEN` cập nhật giờ đón mới cho toàn bộ hành khách còn lại + giờ xuất phát mới cho tài xế**.

---

## 3. Bản Đồ Các Bảng Database Bị Ghi / Cập Nhật (Sau Khi Fix)

| Bảng Database | Lúc Đặt vé (`POST /v1/bookings`) | Lúc Thanh toán (`PayOS PAID`) / Hết hạn 10p | Lúc Freeze T-24h | Lúc Huỷ vé (`POST /v1/bookings/:id/cancel`) |
| :--- | :--- | :--- | :--- | :--- |
| **`bookings`** | **INSERT** vé mới (`PENDING`, `pickupMode/dropoffMode` = `DOOR_TO_DOOR` hoặc `EN_ROUTE`) + **UPDATE ngầm** ETA vé cũ | **PAID:** `PENDING` → **`CONFIRMED`** (atomic)<br>**Hết hạn 10p:** `PENDING` → `CANCELLED` + update ETA khách còn lại | **UPDATE** `promisedPickupTime = ETA`, thu hẹp `pickupWindow` còn ±10p cho mọi vé | **UPDATE** vé huỷ → `CANCELLED` + **UPDATE** ETA (và `promisedPickupTime` nếu đã Freeze) các vé còn lại |
| **`route_stops`** | **DELETE ALL** + **CREATE MANY** chuỗi 3 pha mới (đầu En-Route dùng tọa độ **Trạm Xăng**) | **Hết hạn 10p:** **DELETE ALL** + **CREATE MANY** chuỗi tái tối ưu | **UPDATE** `plannedArrival`, `plannedDeparture`, `estimatedArrival` chuẩn VietMap toàn tuyến | **DELETE ALL** + **CREATE MANY** chuỗi tái tối ưu (hoặc về 2 điểm gốc `ORIGIN`/`DESTINATION`) |
| **`trips`** | **UPDATE** `departureTime` (lùi sớm), `availableSeats -= seats`, `status` (`PARTIALLY_BOOKED` / `FULL`) | **Hết hạn 10p:** Hoàn ghế + khôi phục `departureTime` & `status` | **UPDATE** `isFrozen = true`, `frozenAt`, `departureTime` chốt cuối | **UPDATE** `availableSeats += seats`, `status`, **CẬP NHẬT LẠI `departureTime`** (đẩy trễ / khôi phục gốc) |
| **`route_details`** | **UPDATE** `encoded_polyline` (`midRoutePolyline`) & `total_detour_min` | **Hết hạn 10p:** **UPDATE** `encoded_polyline` & `total_detour_min` | **UPDATE** `encoded_polyline` toàn tuyến cuối cùng | **UPDATE** `encoded_polyline` (full VietMap nếu đã Freeze) & `total_detour_min` |
| **`payments`** | *(Chưa tạo cho đến bước QR)* | **UPSERT** `PENDING` → **UPDATE** `COMPLETED` + `paidAt` | *(Không đổi)* | *(Không đổi)* |
| **`notifications`** | **INSERT** 1 dòng nhắc thanh toán 10p cho khách *(chưa báo tài xế)* | **PAID:** **INSERT** 2 dòng `BOOKING_CONFIRMED` (Khách + Tài xế)<br>**Hết hạn:** 1 dòng `SYSTEM` báo khách | **INSERT** $N + 1$ dòng `TRIP_FROZEN` (toàn bộ khách + tài xế) | **INSERT** `BOOKING_REFUND` (nếu hoàn 100% & đã PAID) + **Phương án A:** `TRIP_FROZEN` cho mọi khách còn lại & tài xế nếu đã Freeze |
| **`refund_requests`** | *(Không)* | *(Không)* | *(Không)* | **INSERT** 1 dòng (`PENDING`, `100%`) nếu huỷ trước Freeze 24h và đã `Payment.COMPLETED` |

---

## 4. Ví Dụ Minh Họa Chi Tiết: 3 Hành Khách Lần Lượt Đặt Vé Trên Cùng 1 Chuyến

### Thiết lập bài toán mẫu (Chuyến `#101`)
- **Tuyến:** TP.HCM (Quận 7, `S`) $\longrightarrow$ TP. Vũng Tàu (`B`), đường thẳng gốc `S → B` dài ~105 km, chạy thẳng mất **100 phút**.
- **Phương tiện & Cấu hình:** Toyota Innova 7 chỗ, `seatsOffered = 4`, `pricePerSeat = 150.000đ`, `optimizationMode = BALANCED` ($\alpha = 0.5$), `pickupTimeLimitMin = 15p`, `dropoffTimeLimitMin = 15p`, dừng phục vụ `serviceSec = 2 phút/điểm`, hệ số công bằng C4: $\rho = 1.5,\; \sigma = 15\text{p}$.
- **Giờ đến đích cam kết:** $T_0 =$ **`12:00` ngày 10/12/2026** (Mốc Auto-Freeze T-24h là `12:00` ngày 09/12/2026).

```mermaid
flowchart LR
    S0["TRẠNG THÁI 0\n(0 khách)\nT_dep = 10:20\n2 điểm dừng\n4 ghế trống"]
    -->|"+ Khách A (1 ghế)\nD2D + D2D"| S1["SAU KHÁCH A\n(1/4 ghế)\nT_dep = 10:10 (-10p)\n4 điểm dừng\nPARTIALLY_BOOKED"]
    -->|"+ Khách B (2 ghế)\nD2D + En-Route"| S2["SAU KHÁCH B\n(3/4 ghế)\nT_dep = 10:02 (-8p)\n6 điểm dừng\nĐổi G: P_A -> P_B"]
    -->|"+ Khách C (1 ghế)\nEn-Route + D2D"| S3["SAU KHÁCH C\n(4/4 ghế — FULL)\nT_dep = 09:54 (-8p)\n8 điểm dừng\nĐổi H: D_A -> D_C"]
    -->|"Mốc T-24h\n(09/12 12:00)"| S4["AUTO-FREEZE\nisFrozen = true\nChốt promisedPickup\nKhung cam kết ±10p"]
```

---

### Trạng thái 0 — Tài xế vừa Đăng chuyến thành công (0 hành khách)
- **Thuật toán tối ưu:** Chưa chạy Held-Karp. Chỉ tính $T_{\text{dep}} = 12:00 - 100\text{p} = \mathbf{10:20}$.
- **Bảng `trips`:** `status = OPEN_FOR_BOOKING`, `availableSeats = 4`, `departureTime = 10:20`, `targetArrivalTime = 12:00`, `isFrozen = false`.
- **Bảng `route_stops` (2 dòng):**
  1. `ORIGIN (10:20)` $\longrightarrow$ 2. `DESTINATION (12:00)`

---

### Lần đặt 1 — Khách A (Minh, đặt 1 ghế, 150.000đ)
- **Yêu cầu:** Đón tại Quận 7 (`P_A`, nằm trong `pickup_zone` → `DOOR_TO_DOOR`), Trả tại Bãi Sau VT (`D_A`, nằm trong `dropoff_zone` → `DOOR_TO_DOOR`). Thời gian đi thẳng $R_A^{\text{dir}} = 95\text{p}$ (ngưỡng tối đa C4: $1.5 \times 95 + 15 = 157.5\text{p}$).
- **Quá trình tối ưu trong `BookingEngineService`:**
  1. **Pha 1 (`PICKUP_ZONE`):** `S → P_A (6p) → E` $\Rightarrow$ Người đón cuối **$G = P_A$**.
  2. **Pha 2 (`ROUTE`):** Rỗng.
  3. **Pha 3 (`DROPOFF_ZONE`):** `K → D_A → B (5p)` $\Rightarrow$ Người trả đầu **$H = D_A$**.
  4. **VietMap nối chặng giữa thực tế (bỏ mốc ảo $E, K$):** `P_A → D_A = 95p`.
  5. **Tổng thời lượng tuyến $\Delta T(\pi_1)$:** $6\ (S\!\to\!P_A) + 2\ (\text{dừng } P_A) + 95\ (P_A\!\to\!D_A) + 2\ (\text{dừng } D_A) + 5\ (D_A\!\to\!B) = \mathbf{110\text{ phút}}$.
  6. **Backward Scheduling:** $T_{\text{dep}} = 12:00 - 110\text{p} = \mathbf{10:10}$ (dịch sớm 10 phút).
  7. **Kiểm tra C1–C7:** Đỉnh tải $L = 1 \le 4$ (C2 Đạt); thời gian ngồi xe của A $= 95\text{p} \le 157.5\text{p}$ (C4 Đạt); đến đích `12:00` (C7 Đạt).
- **Trạng thái DB sau khi commit & thanh toán PayOS:**
  - `trips`: `departureTime = 10:10`, `availableSeats = 3`, `status = PARTIALLY_BOOKED`.
  - `route_stops` (4 dòng):

| Thứ tự | Điểm dừng | Pha | Tải trọng $L$ | Giờ đến | Giờ rời |
| :---: | :--- | :--- | :---: | :---: | :---: |
| 1 | `ORIGIN` (Q.7) | `PICKUP_ZONE` | 0 | `10:10` | `10:10` |
| 2 | `P_A` — Đón Minh (+1) | `PICKUP_ZONE` | **1** | `10:16` | `10:18` |
| 3 | `D_A` — Trả Minh (-1) | `DROPOFF_ZONE` | 0 | `11:53` | `11:55` |
| 4 | `DESTINATION` (VT) | `DROPOFF_ZONE` | 0 | `12:00` | `12:00` |

  - `bookings`: `#201 (Minh)` → `CONFIRMED`, `ETA đón = 10:16`, `pickupWindow = [10:10 – 10:31]` *(chặn dưới tại `max(T_dep, ETA-10p)`)*, `ETA trả = 11:53`, `promisedPickupTime = null`.

---

### Lần đặt 2 — Khách B (Lan, đặt 2 ghế, 300.000đ)
- **Yêu cầu:** Đón tại Phú Mỹ Hưng Q.7 (`P_B`, trong `pickup_zone` → `DOOR_TO_DOOR`, nằm gần lối ra cao tốc $E$ hơn `P_A`), Trả gần QL51 Bà Rịa (`D_B`, ngoài `dropoff_zone` nhưng cách tuyến 320m → `EN_ROUTE`, chiếu `ST_ClosestPoint` lên `route_line` tại `fraction = 0.72` → `routePosition = 72000`). Thời gian đi thẳng $R_B^{\text{dir}} = 68\text{p}$ (ngưỡng C4: $1.5 \times 68 + 15 = 117\text{p}$).
- **Màn trình diễn của Seat-weighted Held-Karp Pha 1 ($\alpha = 0.5$):**
  Giả sử ma trận nội đô từ VietMap Matrix (phút): `S→P_A = 6`, `P_A→P_B = 5`, `P_B→E = 4` vs `S→P_B = 8`, `P_B→P_A = 6`, `P_A→E = 7`.
  - **Phương án 1 (`S → P_A (+1) → P_B (+2) → E`):**
    $$J_1 = 6\cdot(1 + 0.5\times 0) + 5\cdot(1 + 0.5\times 1) + 4\cdot(1 + 0.5\times 3) = 6.0 + 7.5 + 10.0 = \mathbf{23.5}$$
  - **Phương án 2 (`S → P_B (+2) → P_A (+1) → E`):**
    $$J_2 = 8\cdot(1 + 0.5\times 0) + 6\cdot(1 + 0.5\times 2) + 7\cdot(1 + 0.5\times 3) = 8.0 + 12.0 + 17.5 = \mathbf{37.5}$$
  - $\Rightarrow$ **Held-Karp chọn Phương án 1** (đón Minh 1 ghế trước, đón nhóm Lan 2 ghế gần lối ra $E$ sau để không bắt 2 người ngồi vòng). **Người đón cuối đổi từ $P_A \to G = P_B$!**
- **Các pha còn lại & Backward Scheduling:**
  - **Pha 2 (`ROUTE`):** `[D_B]` (`routePosition = 72000`, `-2 ghế`, tải trọng tụt từ 3 → 1).
  - **Pha 3 (`DROPOFF_ZONE`):** `[D_A]` ($H = D_A$, `D_A → B = 5p`).
  - **VietMap Route v4 nối chặng giữa:** `P_B → D_B = 68p`, `D_B → D_A = 26p`.
  - **Tổng thời lượng $\Delta T(\pi_2)$:** $6 + 2 + 5 + 2 + 68 + 2 + 26 + 2 + 5 = \mathbf{118\text{ phút}}$.
  - **Backward Scheduling:** $T_{\text{dep}} = 12:00 - 118\text{p} = \mathbf{10:02}$ (dịch sớm thêm 8 phút).
  - **Kiểm tra C1–C7 cho CẢ A và B:**
    - Đỉnh tải $L = 3 \le 4$ (C2 Đạt).
    - C4 khách cũ Minh (A): `11:53 - 10:10 = 103p` $\le 157.5\text{p}$ (Đạt).
    - C4 khách mới Lan (B): `11:25 - 10:17 = 68p` $\le 117\text{p}$ (Đạt).
- **Trạng thái DB sau khi commit:**
  - `trips`: `departureTime = 10:02`, `availableSeats = 1`, `status = PARTIALLY_BOOKED`.
  - `route_stops` (6 dòng):

| Thứ tự | Điểm dừng | Pha | Tải trọng $L$ | Giờ đến | Giờ rời |
| :---: | :--- | :--- | :---: | :---: | :---: |
| 1 | `ORIGIN` (Q.7) | `PICKUP_ZONE` | 0 | `10:02` | `10:02` |
| 2 | `P_A` — Đón Minh (+1) | `PICKUP_ZONE` | 1 | `10:08` | `10:10` |
| 3 | `P_B` — Đón Lan (+2) | `PICKUP_ZONE` | **3** | `10:15` | `10:17` |
| 4 | `D_B` — Trả Lan dọc tuyến QL51 (-2, tự đi ~320m) | `ROUTE` (`pos=72000`) | 1 | `11:25` | `11:27` |
| 5 | `D_A` — Trả Minh (-1) | `DROPOFF_ZONE` | 0 | `11:53` | `11:55` |
| 6 | `DESTINATION` (VT) | `DROPOFF_ZONE` | 0 | `12:00` | `12:00` |

  - `bookings`:
    - `#201 (Minh — cập nhật ngầm, KHÔNG bắn push)`: `ETA đón` dịch từ `10:16` → **`10:08`**, `pickupWindow` → **`[10:02 – 10:23]`**.
    - `#202 (Lan — mới CONFIRMED)`: `ETA đón = 10:15`, `pickupWindow = [10:05 – 10:30]`, `ETA trả = 11:25`.

---

### Lần đặt 3 — Khách C (Hùng, đặt 1 ghế cuối cùng, 150.000đ)
- **Yêu cầu:** Đón dọc QL51 Long Thành (`P_C`, cách tuyến 210m → `EN_ROUTE`, `fraction = 0.35` → `routePosition = 35000`), Trả tận nơi Bãi Trước VT (`D_C`, trong `dropoff_zone` → `DOOR_TO_DOOR`, nằm gần lối vào $K$ hơn `D_A`). Thời gian đi thẳng $R_C^{\text{dir}} = 58\text{p}$ (ngưỡng C4: $1.5 \times 58 + 15 = 102\text{p}$).
- **Phân rã 3 Pha & Tái tối ưu:**
  1. **Pha 1 (`PICKUP_ZONE`):** Giữ nguyên `S → P_A → P_B` ($G = P_B$), rời Pha 1 với $L = 3$.
  2. **Pha 2 (`ROUTE` — Sort tuyến tính theo `routePosition`, đảm bảo C6):**
     - `P_C` (`pos = 35000`, `+1 ghế`) đứng trước `D_B` (`pos = 72000`, `-2 ghế`).
     - Tải trọng qua Pha 2: $3 \xrightarrow{+1\ (P_C)} \mathbf{4\ (\text{đầy xe } 4/4)} \xrightarrow{-2\ (D_B)} 2$ (thỏa mãn C2!).
  3. **Màn trình diễn của Seat-weighted Held-Karp Pha 3 ($\alpha = 0.5$, `initialLoad = 2`):**
     Ma trận nội đô Vũng Tàu (phút): `K→D_C = 4`, `D_C→D_A = 7`, `D_A→B = 4` vs `K→D_A = 8`, `D_A→D_C = 7`, `D_C→B = 6`.
     - **Phương án 1 (`K → D_C (-1) → D_A (-1) → B`):**
       $$J_1 = 4\cdot(1 + 0.5\times 2) + 7\cdot(1 + 0.5\times 1) + 4\cdot(1 + 0.5\times 0) = 8.0 + 10.5 + 4.0 = \mathbf{22.5}$$
     - **Phương án 2 (`K → D_A (-1) → D_C (-1) → B`):**
       $$J_2 = 8\cdot(1 + 0.5\times 2) + 7\cdot(1 + 0.5\times 1) + 6\cdot(1 + 0.5\times 0) = 16.0 + 10.5 + 6.0 = \mathbf{32.5}$$
     - $\Rightarrow$ **Held-Karp chọn Phương án 1** (trả Hùng trước vì gần lối vào $K$ hơn và giảm nhanh tải từ 2 → 1). **Điểm trả đầu tiên đổi từ $D_A \to H = D_C$!**
  4. **VietMap Route v4 nối chặng giữa mới:** `P_B → P_C = 34p`, `P_C → D_B = 36p`, `D_B → D_C = 22p`. Pha 3: `D_C → D_A = 7p`, `D_A → B = 4p`.
  5. **Tổng thời lượng $\Delta T(\pi_3)$:** $6 + 2 + 5 + 2 + 34 + 2 + 36 + 2 + 22 + 2 + 7 + 2 + 4 = \mathbf{126\text{ phút}}$.
  6. **Backward Scheduling:** $T_{\text{dep}} = 12:00 - 126\text{p} = \mathbf{09:54}$ (dịch sớm thêm 8 phút nữa).
  7. **Kiểm tra C1–C7 cho CẢ 3 hành khách:**
     - Khách A (Minh): `11:54 - 10:02 = 112p` $\le 157.5\text{p}$ (Đạt).
     - Khách B (Lan): `11:21 - 10:09 = 72p` $\le 117\text{p}$ (Đạt).
     - Khách C (Hùng): `11:45 - 10:45 = 60p` $\le 102\text{p}$ (Đạt).
- **Trạng thái DB sau khi commit:**
  - `trips`: `departureTime = 09:54`, **`availableSeats = 0`**, **`status = FULL`** (chuyến lập tức biến khỏi Phễu Tìm kiếm Tầng 1!).
  - `route_stops` (8 dòng — chuỗi hoàn chỉnh cuối cùng):

| Thứ tự | Điểm dừng | Pha | Tải trọng $L$ | Giờ đến | Giờ rời |
| :---: | :--- | :--- | :---: | :---: | :---: |
| 1 | `ORIGIN` (Q.7) | `PICKUP_ZONE` | 0 | `09:54` | `09:54` |
| 2 | `P_A` — Đón Minh (+1) | `PICKUP_ZONE` | 1 | `10:00` | `10:02` |
| 3 | `P_B` — Đón Lan (+2) | `PICKUP_ZONE` | 3 | `10:07` | `10:09` |
| 4 | `P_C` — Đón Hùng dọc tuyến Long Thành (+1, tự đi ~210m) | `ROUTE` (`pos=35000`) | **4 (FULL)** | `10:43` | `10:45` |
| 5 | `D_B` — Trả Lan dọc tuyến QL51 (-2, tự đi ~320m) | `ROUTE` (`pos=72000`) | 2 | `11:21` | `11:23` |
| 6 | `D_C` — Trả Hùng (-1) | `DROPOFF_ZONE` | 1 | `11:45` | `11:47` |
| 7 | `D_A` — Trả Minh (-1) | `DROPOFF_ZONE` | 0 | `11:54` | `11:56` |
| 8 | `DESTINATION` (VT) | `DROPOFF_ZONE` | 0 | `12:00` | `12:00` |

  - `bookings`:
    - `#201 (Minh — ngầm update)`: đón `10:00` (`[09:54 – 10:15]`), trả `11:54`.
    - `#202 (Lan — ngầm update)`: đón `10:07` (`[09:57 – 10:22]`), trả `11:21`.
    - `#203 (Hùng — mới CONFIRMED)`: đón `10:43` (`[10:33 – 10:58]`), trả `11:45`.

---

### Mốc T-24h (`12:00` ngày 09/12/2026) — Auto-Freeze Chốt Lịch Cam Kết
- `FreezeTripProcessor` chạy tự động:
  1. Giữ nguyên 8 điểm dừng trên, gọi VietMap Route v4 **toàn tuyến** cập nhật `route_details.encoded_polyline`.
  2. Đặt `trips.isFrozen = true`, `frozenAt = 2026-12-09T12:00:00+07:00`.
  3. Chốt cứng `promisedPickupTime` và thu hẹp khung giờ đón cam kết thành **±10 phút**:
     - **Minh (`#201`):** `promisedPickupTime = 10:00`, khung cam kết **`09:54 – 10:10`**.
     - **Lan (`#202`):** `promisedPickupTime = 10:07`, khung cam kết **`09:57 – 10:17`**.
     - **Hùng (`#203`):** `promisedPickupTime = 10:43`, khung cam kết **`10:33 – 10:53`**.
  4. Bắn **4 thông báo `TRIP_FROZEN`** (Minh, Lan, Hùng và Tài xế). Từ thời điểm này mọi yêu cầu đặt thêm đều bị chặn (`409 TRIP_FROZEN`).

*(Tình huống bổ sung sau khi fix — nếu trước T-24h Lan `#202` huỷ vé: hệ thống gỡ `P_B, D_B`, tạo `refund_requests` 300.000đ trạng thái `PENDING`, chạy lại Held-Karp cho Minh + Hùng còn 6 điểm dừng, hoàn `availableSeats = 2`, đổi `trips.status` từ `FULL` → `PARTIALLY_BOOKED`, **đồng thời đẩy trễ lại `trips.departureTime` & cập nhật `route_details.encoded_polyline`**. Còn nếu Lan huỷ sau mốc Freeze T-24h khi xe chưa lăn bánh: áp dụng **Phương án A** — mất 100% tiền nhưng vẫn tối ưu lại lộ trình qua VietMap Route v4, cập nhật `promisedPickupTime` ±10p & `departureTime` mới và **bắn thông báo `TRIP_FROZEN` cho Minh, Hùng và Tài xế**!)*

---

## 5. Đánh Giá Tính Hợp Lý & Trạng Thái Khắc Phục Toàn Bộ 10 Lỗ Hổng Kiểm Toán

> [!TIP]
> **Toàn bộ 10/10 lỗ hổng của Artifact 3 (5.1 – 5.10) + Migration DB `ServiceMode.EN_ROUTE` + Trạm Xăng dọc tuyến (đủ 4 tổ hợp) + UI Giữ chỗ 10 phút đã được triển khai và đồng bộ hoàn chỉnh Backend ↔ Frontend, xác minh qua 18 bộ test Backend (178/178 tests pass) + 46/46 Frontend tests + TypeScript Backend & Frontend sạch lỗi.**

### 5.1. ✅ ĐÃ FIX — Cơ chế Giữ chỗ tạm 10 phút (`PENDING`) & Tự động thu hồi khi quá hạn thanh toán
- **Đã sửa & xây mới tại:**
  - Backend: [booking-engine.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts), [booking-result.dto.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/dto/booking-result.dto.ts), [expire-booking.processor.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/scheduler/expire-booking.processor.ts), [scheduler.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/scheduler/scheduler.service.ts), [scheduler.module.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/scheduler/scheduler.module.ts), [payos.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/payments/payos.service.ts).
  - Frontend: [enRouteHelper.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/utils/enRouteHelper.ts), [trip-detail.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/(home)/trip-detail.tsx) (đếm ngược 10p trong Modal QR + nhắc khi đóng), [trips/index.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/index.tsx) (hiển thị số phút giữ chỗ còn lại + nút *"Thanh toán ngay"*), [driverService.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/driverService.ts), [(driver)/trip-detail.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/trip-detail.tsx) (badge **`Chờ TT (10p)`** cho tài xế).
- **Cách xử lý:**
  1. `POST /api/v1/bookings` tạo booking ở trạng thái **`BookingStatus.PENDING`** (giữ chỗ `BOOKING_HOLD_MINUTES = 10` phút), chỉ thông báo khách (chưa báo tài xế), đẩy job BullMQ `expire-booking` và có thêm lớp dự phòng quét mỗi 60 giây (`sweepExpiredPendingBookings()`).
  2. Chỉ khi PayOS xác nhận `PAID` (dùng khóa nguyên tử `updateMany` chặn `CANCELLED`), booking mới chuyển sang **`CONFIRMED`** và bắn thông báo cho tài xế.
  3. Quá 10 phút chưa thanh toán → `expireUnpaidBooking()` (Redis Lock + atomic DB guard `status = PENDING AND payment != COMPLETED`) thu hồi ghế, tái tối ưu lộ trình cho khách còn lại và khôi phục `trips.departureTime`.
  4. UI vé của hành khách hiển thị badge **"Chờ thanh toán • Giữ chỗ 10p"** kèm nút **"Thanh toán ngay"** để mở lại PayOS checkout trước khi hết hạn.

### 5.2. ✅ ĐÃ FIX — Gỡ xung đột Route kép giữa `BookingEngineController` và `BookingsController`
- **Đã sửa tại:** [bookings.controller.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/bookings/bookings.controller.ts).
- **Cách xử lý:** Chuyển `BookingsController` về duy nhất `@Controller('bookings')`, để `BookingEngineController` giữ trọn `@Controller('v1/bookings')`.

### 5.3. ✅ ĐÃ FIX — `cancelBooking` (và `expireUnpaidBooking`) đồng bộ lại `trips.departureTime`
- **Đã sửa tại:** [booking-engine.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts).
- **Cách xử lý:** Cập nhật `trips.departureTime` theo `reopt.calculatedDepartureTime` khi còn khách, và tự động khôi phục về $T_0 - \text{baseDurationSec}$ khi chuyến về 0 hành khách.

### 5.4. ✅ ĐÃ FIX — Chặn bypass Tầng 2 (20 km) & Tầng 3 (H7/H8) khi gọi thẳng `POST /api/v1/bookings`
- **Đã sửa tại:** [booking-engine.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts).
- **Cách xử lý:** Khi chuyến có hình học PostGIS thực (`has_route_line = true`), chỉ tính `EN_ROUTE` trên đoạn lộ trình ngoài 2 vùng (`en_route_geom = route_line \ (pickup_zone ∪ dropoff_zone)`), từ chối ngay `409 TRIP_NOT_FEASIBLE` nếu đón/trả nằm ngoài cả vùng zone và hành lang 20 km (`EN_ROUTE_CORRIDOR_METERS = 20000`), chặn H9 ở cả `dropoff_zone`, đồng thời chạy lại `enforceMatrixDetourConstraints` (H7/H8) cho đầu `DOOR_TO_DOOR`.

### 5.5. ✅ ĐÃ FIX — Bổ sung `ServiceMode.EN_ROUTE` vào Prisma Schema, Migration PostgreSQL & Đồng bộ Frontend
- **Đã sửa tại:**
  - Backend: [schema.prisma](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/prisma/schema.prisma), [migration.sql](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/prisma/migrations/20261203000000_add_en_route_service_mode/migration.sql), [booking-engine.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts).
  - Frontend: [enRouteHelper.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/utils/enRouteHelper.ts), [trips/index.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/index.tsx), [live-tracking.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/live-tracking.tsx), [driverService.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/driverService.ts), [(driver)/trip-detail.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/trip-detail.tsx), [StopActionCard.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/StopActionCard.tsx), [DriverRouteBottomSheet.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx).
- **Cách xử lý:** Thêm `EN_ROUTE` vào enum `ServiceMode`, chạy `ALTER TYPE` trực tiếp lên PostgreSQL local, generate lại Prisma Client, lưu đúng `ServiceMode.EN_ROUTE` vs `ServiceMode.DOOR_TO_DOOR` vào `bookings` kèm tọa độ & địa chỉ Trạm Xăng, và hiển thị đồng bộ trên toàn bộ màn hình Hành khách lẫn Tài xế.

### 5.6. ✅ ĐÃ FIX — Siết chặt `PATCH /api/bookings/:id/pickup-point`
- **Đã sửa tại:** [bookings.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/bookings/bookings.service.ts).
- **Cách xử lý:** Chặn sửa điểm đón khi chuyến đã Freeze hoặc đang chạy/kết thúc, giới hạn độ lệch tọa độ tối đa `<= 50m` (tránh phá vỡ tối ưu Held-Karp) và đồng bộ ngược xuống bảng `route_stops`.

### 5.7. ✅ ĐÃ FIX — Đồng bộ mốc hoàn tiền 24h theo `targetArrivalTime` & Dọn sạch câu chữ cũ "2 giờ"
- **Đã sửa tại:** [booking-engine.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts), [bookings.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/bookings/bookings.service.ts), [trips/index.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/index.tsx).
- **Cách xử lý:** Thống nhất luật hoàn tiền 100% trước mốc Freeze 24h (`!trip.isFrozen && now <= targetArrivalTime - 24h`), ẩn form nhập tài khoản ngân hàng khi huỷ vé chưa thanh toán, và cập nhật toàn bộ thông báo sang mốc **24 giờ trước giờ đến đích cam kết**.

### 5.8. ✅ ĐÃ FIX (Phương án A) — Huỷ vé sau Freeze cập nhật lộ trình & gửi thông báo cho mọi khách còn lại + Tài xế
- **Đã sửa tại:** [booking-engine.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts).
- **Cách xử lý:** Khi `trip.isFrozen === true` (và chưa `IN_PROGRESS`) mà có khách huỷ vé, gọi lại VietMap Route v4 toàn tuyến, tính lại `promisedPickupTime` ±10p & `departureTime` mới, cập nhật `route_details.encoded_polyline`, và bắn thông báo `TRIP_FROZEN` tới toàn bộ hành khách còn lại lẫn tài xế.

### 5.9. ✅ ĐÃ FIX — Lưu `route_details.encoded_polyline` & Đọc đúng `S_U_DEFAULT` từ `SystemConfig`
- **Đã sửa tại:** [booking-engine.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts).
- **Cách xử lý:** Cập nhật `route_details.encoded_polyline` & `total_detour_min` ngay khi Đặt vé / Huỷ vé / Hết hạn giữ chỗ; `getServiceSecDefault()` sử dụng giá trị `S_U_DEFAULT` từ `SystemConfig` (giới hạn an toàn `1..10 phút`, mặc định `120s`).

### 5.10. ✅ ĐÃ FIX — Vá lỗ hổng phân quyền & bảo mật tại `PayosController` / `PayosService`
- **Đã sửa tại:** [payos.controller.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/payments/payos.controller.ts) và [payos.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/payments/payos.service.ts).
- **Cách xử lý:**
  1. `POST /api/payments/booking/test-confirm`: Chặn cứng trên `NODE_ENV=production` (trừ khi bật `ALLOW_TEST_PAYMENT=true`) và xác thực đúng chủ sở hữu `bookingId` hoặc `ADMIN`.
  2. `GET /api/payments/booking/:bookingId`: Gỡ `@Public()`, yêu cầu JWT và chỉ cho phép hành khách chủ vé, tài xế chuyến hoặc `ADMIN` truy cập.
  3. Chặn tạo link thanh toán và chặn xác nhận thanh toán lên booking đã `CANCELLED` / hết hạn giữ chỗ.
