# Artifact 4: Màn Hình Di Chuyển Của Tài Xế (Active Trip) — Luồng Hoạt Động, Kiểm Toán Lỗi & Kết Quả Triển Khai (✅ Đã Hoàn Thành)

![Màn hình Di chuyển trước khi refactor của Tài xế](./assets/driver_active_trip_before.jpg)

> [!TIP]
> **Trạng thái: ✅ ĐÃ HOÀN THÀNH TRIỂN KHAI 100% (Backend + Prisma DB Migration + Frontend Refactor UI/UX + Automated Tests)**
> 1. **Single Active Leg + Popup Thứ tự đón/trả:** Giữ nguyên dẫn đường từng chặng trên bản đồ + triển khai mới [RouteItineraryPopup.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/RouteItineraryPopup.tsx) bấm 1 chạm ngay từ Bottom Sheet.
> 2. **Tách biệt tuyệt đối Chế độ Thực tế (`REAL`) vs Test (`SIMULATOR`):** Đã tách ở hook [useDriverLocationTracking.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/hooks/useDriverLocationTracking.ts), màn hình [(driver)/trip-detail.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/trip-detail.tsx), [(driver)/active-trip.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx) và khay nổi [SimulatorControlTray.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/SimulatorControlTray.tsx).
> 3. **Quyết toán Ví Tài xế chuẩn xác (Trừ 10% phí nền tảng):** Toàn bộ vé đã thanh toán không hoàn tiền (`COMPLETED`, `NO_SHOW`, huỷ sau Freeze không có `refundRequest`) được quyết toán nguyên tử trong `prisma.$transaction()`, ghi 2 bút toán minh bạch (`+grossEarnings` `TRIP_PAYOUT` & `-10%` `PLATFORM_FEE`), đồng bộ Modal Tổng kết 3 dòng & Ví Tài xế.
> 4. **Refactor UI/UX đồng bộ SmartRide Cyan → Emerald:** Cập nhật [DriverNavHUD.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverNavHUD.tsx), [DriverMapView.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverMapView.tsx) (neo động cụm nút nổi), [DriverRouteBottomSheet.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx), [StopActionCard.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/StopActionCard.tsx).
> 5. **PostgreSQL Migrations & Kiểm thử:** Đã áp dụng thành công toàn bộ 6 Prisma migrations vào PostgreSQL (`npx prisma migrate deploy`), Build + TypeScript **0 lỗi**, **160/160** Backend tests & **34/34** Frontend tests passed.

---

## 1. Tổng Quan Kiến Trúc & Nguyên Tắc Hoạt Động

Sau khi chuyến đi đã chốt lịch (Freeze T-24h) với chuỗi `route_stops` 3 pha (`PICKUP_ZONE → ROUTE → DROPOFF_ZONE`), khi tài xế bấm **"Bắt đầu chuyến"** tại [(driver)/trip-detail.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/trip-detail.tsx#L1091-L1136), ứng dụng chuyển sang màn hình dẫn đường thực thi hành trình [(driver)/active-trip.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx).

Màn hình này tuân thủ **3 nguyên tắc kiến trúc cốt lõi**:
1. **Single Active Leg (Dẫn đường từng chặng — ĐÃ CHỐT):** Bản đồ [DriverMapView.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverMapView.tsx) chỉ vẽ **duy nhất 1 tuyến đường** từ vị trí hiện tại của xe tới điểm dừng kế tiếp $S_{\text{next}}$ (không vẽ chằng chịt cả 8 chặng lên bản đồ). Khi tài xế xác nhận xong 1 trạm (hoặc bỏ qua trạm No-Show), hệ thống tự động gọi VietMap Route v4 vẽ chặng mới sang trạm kế tiếp. Đồng thời trên Bottom Sheet có **thanh bấm mở Popup danh sách thứ tự đón/trả** để tài xế xem nhanh toàn bộ lộ trình bất cứ lúc nào.
2. **REST-for-Mutation + WebSocket-for-Streaming:**
   - Mọi hành động thay đổi trạng thái nghiệp vụ (**Bắt đầu chuyến**, **Đã đến trạm**, **Đã đón/trả**, **No-Show**, **Báo trễ**, **SOS**, **Kết thúc chuyến**) đều gọi **REST API** (`TripsController` → `TripsService`) để bảo đảm ghi DB ACID và kiểm tra ràng buộc.
   - Luồng toạ độ GPS (`driver:location`) chạy liên tục qua **Socket.IO namespace `/tracking`** (`TrackingGateway`) mỗi 3 giây để cập nhật bản đồ, tự động kích hoạt ngưỡng `APPROACHING` và đẩy ETA cá nhân hoá sang từng hành khách.
3. **Tách biệt tuyệt đối Real Mode vs Test Simulator Mode (MỚI — ĐÃ CHỐT):** Màn hình chạy thực tế của tài xế dùng thuần GPS thật (`expo-location`) và giao diện sạch 100% (không chứa công cụ test); toàn bộ tính năng mô phỏng GPS (`1x/2x/5x`, `Còn 5 phút`, `R5`, `Nhảy trạm`, `Đặt lại test`) được tách biệt vào chế độ Simulator độc lập.

```mermaid
sequenceDiagram
    autonumber
    actor D as "Tài xế (active-trip.tsx)"
    participant API as "TripsService (REST)"
    participant WS as "TrackingGateway (/tracking)"
    participant ETA as "RealtimeEtaService"
    participant DB as "PostgreSQL + Redis"
    actor P as "Hành khách (live-tracking)"

    D->>API: "PATCH /v1/trips/:id/start (lat, lng)"
    API->>DB: "Dọn vé PENDING quá hạn, Trip=IN_PROGRESS, isFrozen=true, ORIGIN=COMPLETED"
    API->>DB: "Tạo Notification TRIP_STARTED (chỉ gửi khách CONFIRMED)"
    API->>WS: "broadcast trip:status (IN_PROGRESS) + tính ETA khởi đầu"
    API-->>D: "Trả về nextLeg (VietMap polyline tới S_next)"

    loop "Mỗi ~3 giây (GPS thật ở Real Mode, hoặc Simulator ở Test Mode)"
        D->>WS: "emit driver:location (tripId, lat, lng, speed, heading)"
        WS->>DB: "Redis GEO/Hash + LocationLoggerService (batch 6 điểm / 30s)"
        WS->>P: "broadcast driver:location -> room trip:{tripId}"
        WS->>ETA: "processDriverLocationUpdate() (Throttling 3 tầng)"
        alt "ETA <= 5 phút hoặc d <= 200m (Monotonic Latch)"
            ETA->>DB: "RouteStop=APPROACHING + Notification DRIVER_ARRIVING (1 lần)"
            ETA-->>WS: "broadcast stop:status (APPROACHING)"
        end
        ETA-->>WS: "emit eta:update RIÊNG TƯ -> passenger:user:{id}"
    end

    Note over D,API: "Tài xế tới điểm hẹn S_next"
    D->>API: "PATCH /v1/trips/:id/stops/:stopId/status (ARRIVED)"
    API->>DB: "RouteStop=ARRIVED, actualArrival=now + Notification nhắc khách ra xe"
    API->>WS: "broadcast stop:status (ARRIVED)"

    alt "Khách có mặt"
        D->>API: "PATCH .../status (COMPLETED)"
        API->>DB: "Stop=COMPLETED, Booking=PICKED_UP (hoặc DROPPED_OFF)"
        API->>DB: "Stop Clustering <= 50m -> tự bật ARRIVED cho trạm kế cùng toạ độ"
        API->>WS: "broadcast stop:status + driver:next_leg (VietMap polyline mới) + eta:update"
    else "Khách vắng mặt (No-Show / SKIPPED)"
        D->>API: "PATCH .../status (SKIPPED)"
        API->>DB: "Booking=NO_SHOW + Cascade SKIPPED điểm DROPOFF tương ứng"
        API->>WS: "VietMap vẽ thẳng tuyến mới sang trạm C + broadcast stop:status + driver:next_leg"
    end

    Note over D,API: "Hoàn tất mọi điểm đón/trả -> Kết thúc chuyến"
    D->>API: "PATCH /v1/trips/:id/complete"
    API->>DB: "Transaction: Trip=COMPLETED, Bookings=COMPLETED (giữ nguyên NO_SHOW/CANCELLED)"
    API->>DB: "Giải ngân Ví Tài xế = Tổng tiền vé - Phí nền tảng (10%) + DriverStatistics + REVIEW_REMINDER"
    API->>WS: "broadcast trip:status (COMPLETED) + dọn Redis & RAM state"
```

---

## 2. Chi Tiết Business Logic & Đối Chiếu Các Tình Huống Quan Trọng

### 2.1. Các thành phần Frontend tham gia
| File | Vai trò hiện tại & Hướng nâng cấp |
| :--- | :--- |
| [active-trip.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx) | Màn hình điều phối: nạp dữ liệu chuyến, giữ state `routeStops` & `currentLeg`, lắng nghe Socket `stop:status` / `driver:next_leg` / `trip:status`, quản lý Modal xác nhận đón/trả/No-Show/Hoàn tất + **Popup danh sách thứ tự đón/trả**. |
| [useDriverLocationTracking.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/hooks/useDriverLocationTracking.ts) | Hook định vị `expo-location` (`BestForNavigation`, 3s / 5m) + nội suy `heading` + phát `driver:location`. **Cần tách cứng nhánh GPS thật khỏi nhánh Simulator** để không bao giờ lẫn state. |
| [DriverMapView.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverMapView.tsx) | Bản đồ 2D Vector VietMap GL: vẽ 1 chặng polyline bằng WebGL `ShapeSource`/`LineLayer` + marker xe & trạm `S_next` bằng `CircleLayer` (tránh crash iOS Fabric), 2 chế độ camera `FOLLOW_VEHICLE` / `OVERVIEW`. |
| [DriverNavHUD.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverNavHUD.tsx) | Biển báo dẫn đường nổi trên cùng (mũi tên, khoảng cách, hành động chặng, nút mở Google/Apple Maps) + đồng hồ tốc độ tròn (`km/h`) + pill trạng thái trạm & kết nối Socket. |
| [DriverRouteBottomSheet.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx) | Bottom Sheet gọn cho tài xế chạy thật (**gỡ bỏ toàn bộ thanh Simulator ra ngoài**), chứa tóm tắt chặng, `StopActionCard`, **thanh bấm mở Popup Danh sách thứ tự đón/trả**, và khu vực tác vụ `SOS / Báo trễ / Kết thúc chuyến`. |
| [StopActionCard.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/StopActionCard.tsx) | Thẻ thao tác trạm $S_{\text{next}}$: hiển thị tên khách (đã làm sạch), số ghế, địa chỉ (có nhãn `⛽ Trạm xăng dọc tuyến` & khoảng cách tự di chuyển), bộ đếm chờ tại điểm hẹn, nút Gọi/Chat/Bản đồ, và nút `Báo đã đến` / `Xác nhận đã đón-trả` / `No-Show`. |

### 2.2. Các luật nghiệp vụ Backend ([trips.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts))
1. **Bắt đầu chuyến (`startTrip`, [L191–L437](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L191-L437)):**
   - Idempotent nếu gọi lặp.
   - Kiểm tra khung giờ xuất phát và bán kính GPS tài xế $\le 5\,\text{km}$ quanh điểm xuất phát (chỉ được bỏ qua ở môi trường Test Simulator).
   - Đánh dấu trạm `ORIGIN = COMPLETED`, chuyển `Trip.status = IN_PROGRESS`, `isFrozen = true`, phát `TRIP_STARTED` cho khách `CONFIRMED`, và gọi VietMap Route v4 tính `nextLeg` tới trạm đầu tiên.
2. **Máy trạng thái Điểm dừng 5 nấc (`updateStopStatus`, [L447–L924](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L447-L924)):**
   - Luồng chuẩn: `PENDING` $\rightarrow$ `APPROACHING` (tự động khi ETA $\le 5\text{p}$ hoặc $d \le 200\text{m}$) $\rightarrow$ `ARRIVED` $\rightarrow$ `COMPLETED` / `SKIPPED`.
   - **Cưỡng chế thứ tự nghiêm ngặt (`INVALID_STOP_SEQUENCE`):** Chặn nhảy cóc trạm, chỉ cho phép thao tác trạm phía sau nếu tất cả trạm chưa xong đứng trước nằm gom cụm trong bán kính $\le 50\,\text{m}$.
   - **Stop Clustering ($\le 50\,\text{m}$):** Sau khi `COMPLETED`/`SKIPPED` 1 trạm, nếu trạm kế tiếp nằm trong vòng $50\,\text{m}$, Backend tự chuyển trạm kế sang `ARRIVED` và bỏ qua gọi Route API cho chặng 0m.
3. **Throttling 3 tầng & Ghi log GPS theo lô:**
   - [realtime-eta.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/realtime-eta.service.ts#L158-L194): Cooldown tối thiểu 5s; $>2\,\text{km}$ tối đa 30s/lần (hoặc lệch $\ge 500\,\text{m}$); $200\text{m}\text{–}2\,\text{km}$ tối đa 15s/lần (hoặc lệch $\ge 150\,\text{m}$); $\le 200\,\text{m}$ không gọi Route API.
   - [location-logger.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/location-logger.service.ts#L22-L137): Gom buffer 6 điểm hoặc mỗi 30s mới `createMany` vào `location_histories` (giảm ~85% I/O DB).
4. **Hoàn tất chuyến & Quyết toán Ví Tài xế (CẬP NHẬT THEO GÓP Ý PHÍ NỀN TẢNG):**
   - Chặn kết thúc nếu còn khách đang trên xe (`PICKED_UP`/`IN_TRANSIT`) hoặc còn trạm `PICKUP`/`DROPOFF` chưa `COMPLETED`/`SKIPPED`.
   - **Quy tắc tài chính chuẩn cần triển khai:** Giải ngân vào `driver_wallets` **KHÔNG phải 100% giá vé khách trả**, mà là **tổng tiền các vé hợp lệ đã thanh toán ĐÃ TRỪ PHÍ NỀN TẢNG (10% — cấu hình qua `SystemConfig`)**, ghi đầy đủ 2 bút toán đối ứng (`TRIP_PAYOUT` cộng tổng vé và `PLATFORM_FEE` khấu trừ 10%), cập nhật `driver_statistics`, gửi `REVIEW_REMINDER`, xoá cache Redis & RAM. (Xem chi tiết kiểm toán lỗi tại Mục 3.4.)

---

### 2.3. Đối Chiếu Rõ: Khi Hành Khách B Huỷ Vé vs Khách B Vắng Mặt (Ví dụ lộ trình A → B → C)

Để giải đáp trực tiếp câu hỏi của bạn về ví dụ **A → B → C**, trong hệ thống SmartRide có **2 tình huống riêng biệt** theo thời điểm xảy ra:

| Tiêu chí | Tình huống 1: Khách B **Huỷ vé TRƯỚC KHI** tài xế bấm "Bắt đầu chuyến" | Tình huống 2: Chuyến **ĐANG CHẠY (`IN_PROGRESS`)**, khách B **Vắng mặt (No-Show / SKIPPED)** |
| :--- | :--- | :--- |
| **API xử lý** | `cancelBooking` ([booking-engine.service.ts L762–L930](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts#L762-L930)) | `updateStopStatus(SKIPPED)` ([trips.service.ts L706–L872](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L706-L872)) |
| **Hành khách tự huỷ được không?** | **Có** (trước Freeze hoàn tiền theo chính sách; sau Freeze mất 100% tiền). | **KHÔNG** — Backend chặn `cancelBooking` khi `trip.status === IN_PROGRESS` ([L799–L806](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/booking-engine/booking-engine.service.ts#L799-L806)). Chỉ tài xế bấm **No-Show (`SKIPPED`)**. |
| **Xử lý 2 điểm dừng của B** | **Xoá hẳn** cả điểm đón & điểm trả của B khỏi bảng `route_stops`. | Chuyển điểm **PICKUP của B = `SKIPPED`**, đặt `Booking(B) = NO_SHOW`, và **Cascade tự động chuyển điểm DROPOFF của B = `SKIPPED`**. |
| **Đường tuyến VietMap vẽ thế nào?** | Chạy lại Held-Karp (chỉ còn A, C) + gọi **VietMap Route v4** chốt lại tuyến **A → C** và thông báo giờ đón mới cho tài xế & khách còn lại. Khi bắt đầu chuyến, trên lộ trình **không hề có B**. | Bộ lọc `remainingStops` ([L807–L812](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L807-L812)) loại bỏ mọi trạm `COMPLETED` và `SKIPPED` $\Rightarrow$ trạm kế tiếp lập tức chuyển thành **C**. Backend lập tức gọi `buildNextLegFromOriginOrGps` (**VietMap Route v4**) vẽ tuyến mới **đi thẳng từ vị trí hiện tại (A hoặc B) tới C** và đẩy `driver:next_leg` sang app Driver! |
| **Hiển thị trên Bản đồ Driver** | Hoàn toàn chỉ vẽ **A → C**. | `DriverMapView` chỉ vẽ duy nhất `nextStop` (C) và 1 chặng polyline tới C $\Rightarrow$ **KHÔNG vẽ vị trí đón hay trả của B lên bản đồ!** (Trong Popup danh sách lộ trình, B chỉ hiện mờ / gạch ngang trạng thái *"Đã bỏ qua — No-Show"* để tài xế đối chiếu lịch sử.) |

> [!TIP]
> **Chi tiết rất hay khi B gọi điện báo bận giữa lúc chuyến đang chạy (tài xế vừa đón xong A):**
> - Ngay sau khi tài xế bấm *Đã đón A*, điểm kế tiếp $S_{\text{next}}$ trở thành B (`status = PENDING`).
> - Ở Backend ([trips.service.ts L706](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L706)) và Frontend ([StopActionCard.tsx L334–L345](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/StopActionCard.tsx#L334-L345)), tài xế **có thể bấm "Khách vắng mặt (No-Show)" ngay từ A** (không cần lái xe sang nhà B). Khi xác nhận, Backend lập tức bỏ qua cả điểm đón & trả của B rồi **gọi VietMap Route vẽ thẳng A → C ngay lập tức**!
> - *Khuyến nghị nghiệp vụ:* Để tránh tài xế bấm nhầm/lạm dụng No-Show trước khi đến điểm đón, trong hộp thoại xác nhận No-Show nên ghi rõ 2 lý do chọn nhanh: **(1) Đã đến điểm hẹn chờ quá 5 phút** hoặc **(2) Khách gọi điện báo huỷ giữa chừng** (lưu vào `cancellationReason` để Admin đối soát khi có khiếu nại).

---

## 3. Đánh Giá Tính Hợp Lý & 13 Lỗi Kỹ Thuật / Tài Chính / Nghiệp Vụ Phát Hiện Trong Code

> [!CAUTION]
> **Mục 3.1 đến 3.5 là các lỗi CỰC NGHIÊM TRỌNG sẽ làm tắt GPS thật ngoài đời thực, giải ngân sai tiền (không trừ phí nền tảng 10%), rò rỉ lỗ hổng production, hoặc lệch với Artifact 3 (`PENDING` hold).**

### 3.1. [CỰC NGHIÊM TRỌNG — ĐÃ CHỐT SỬA] 2 thao tác bình thường tự TẮT VĨNH VIỄN GPS thật và kích hoạt Simulator chạy giả 48 km/h!
- **Vị trí:**
  1. [active-trip.tsx L606 & L662](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx#L606) (`handleMarkStopArrived`, `handleExecuteConfirmCompleted` gọi `jumpDirectlyToCoordinate`).
  2. [DriverRouteBottomSheet.tsx L478](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx#L478) (**lỗi mới phát hiện thêm!**): Chạm vào **bất kỳ dòng trạm nào** trong danh sách điểm dừng cũng gọi `onJumpToStopCoordinate(stop)` $\rightarrow$ `jumpDirectlyToCoordinate`!
  3. [useDriverLocationTracking.ts L207–L222 & L446–L452](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/hooks/useDriverLocationTracking.ts#L446-L452).
- **Cơ chế lỗi:** `jumpDirectlyToCoordinate` gọi cứng **`setIsSimulatorMode(true)`**, ngay lập tức huỷ `expo-location` (`watchPositionAsync`) vĩnh viễn và tự bật `setIsSimulating(true)` làm xe ảo chạy 48 km/h xuyên bản đồ!
- **Khắc phục (ĐÃ CHỐT):** Tách cứng **Real Mode** khỏi **Simulator Mode** (xem Mục 4.1). Ở Real Mode, tuyệt đối không tồn tại `jumpDirectlyToCoordinate`; bấm *Đã đến* / *Đã đón* gửi chính GPS thật `driverLocation`; chạm vào dòng trạm trong Popup lộ trình chỉ để xem chi tiết (read-only).

### 3.2. [CỰC NGHIÊM TRỌNG — LỆCH ARTIFACT 3] `startTrip` không dọn vé `PENDING` chưa thanh toán → Dẫn đường đi đón "khách ma"!
- **Vị trí:** [trips.service.ts L191–L355](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L191-L355).
- **Nguyên nhân:** Sau Artifact 3, vé mới tạo ở trạng thái `BookingStatus.PENDING` (giữ chỗ 10 phút chờ PayOS VietQR) đã có sẵn 2 `route_stops`. Nếu tài xế bấm "Bắt đầu chuyến" khi còn vé `PENDING` chưa trả tiền, `startTrip` không dọn vé đó $\Rightarrow$ màn hình tài xế vẫn bắt đi đón khách chưa trả tiền và `completeTrip` chặn kết thúc chuyến!
- **Khắc phục:** Trước khi chuyển `Trip = IN_PROGRESS`, `startTrip` tự kiểm tra & thu hồi các vé `PENDING` quá hạn (hoặc chặn bắt đầu nếu đang có khách trong 10p thanh toán), đồng thời gọi logic Freeze nếu `trip.isFrozen === false`.

### 3.3. [CỰC NGHIÊM TRỌNG — BẢO MẬT] 3 lỗ hổng Production mở toang trên Backend
1. **`POST /trips/:id/reset-test` ([trips.service.ts L1229–L1294](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L1229-L1294)):** Không chặn trên `NODE_ENV=production`, cho reset cả chuyến `COMPLETED`, và lệnh `booking.updateMany` **hồi sinh toàn bộ vé `CANCELLED` (đã hoàn tiền!) thành `CONFIRMED`**; quên gọi `realtimeEtaService.clearTripState(tripId)`.
2. **`bypassChecks: true` ([trips.service.ts L245](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L245), [active-trip.tsx L214](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx#L214), [(driver)/trip-detail.tsx L1117](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/trip-detail.tsx#L1117)):** Frontend đang hardcode `bypassChecks: true` mọi lúc kể cả chạy thật! Phải chỉ gửi `bypassChecks: true` khi ở **Chế độ Simulator**, và Backend chỉ chấp nhận khi bật cờ non-production (`ENABLE_SIMULATOR_TOOLS=true` hoặc `NODE_ENV !== 'production'`).
3. **`driver:stop_status` trên WebSocket ([tracking.gateway.ts L300–L343](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/tracking.gateway.ts#L300-L343)):** Không kiểm tra `trip.driverId === user.driverId`, cho phép bất kỳ tài xế nào phát giả sự kiện `stop:status` vào chuyến người khác.

### 3.4. [CỰC NGHIÊM TRỌNG — TÀI CHÍNH, CẬP NHẬT THEO GÓP Ý] `completeTrip` đang giải ngân 100% giá vé (KHÔNG TRỪ PHÍ NỀN TẢNG 10%), thiếu Transaction nguyên tử & sai loại giao dịch ví
- **Vị trí:** [trips.service.ts L1024–L1181](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L1024-L1181), [schema.prisma L131–L135](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/prisma/schema.prisma#L131-L135), [driverService.ts L960–L977](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/driverService.ts#L960-L977), [active-trip.tsx L1247–L1281](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx#L1247-L1281).
- **4 lỗi tài chính cụ thể phát hiện trong code:**
  1. **KHÔNG trừ phí nền tảng 10% (Lỗi nghiêm trọng nhất!):**
     - Trong màn hình đăng chuyến ([publish.tsx L739–L740 & L1861–L1863](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/publish.tsx#L739-L740)) và màn hình ví ([wallet.tsx L1070](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/wallet.tsx#L1070)), SmartRide công bố rõ **Phí nền tảng 10%** (`platformFee = round(gross × 0.10)`, `driverNet = gross - platformFee`), và `schema.prisma` đã định nghĩa sẵn `TransactionType.PLATFORM_FEE`.
     - Tuy nhiên trong `completeTrip` ([L1111–L1154](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L1111-L1154)), Backend lại cộng **100% tiền vé gộp (`payoutAmount = sum(b.payment.amount)`)** thẳng vào `driverWallet.balance` mà **KHÔNG khấu trừ 1 đồng phí nền tảng nào**!
  2. **Thiếu `prisma.$transaction()`:** Các thao tác cập nhật `routeStop`, `booking`, `trip`, cộng `driverWallet.balance`, tạo `walletTransaction`, cập nhật `driverStatistics` chạy rời rạc $\Rightarrow$ rủi ro double-payout khi bấm đúp hoặc lỗi nửa chừng.
  3. **Sai loại giao dịch `TransactionType.TOP_UP`:** Tiền giải ngân chuyến đi đang ghi `type = TOP_UP` (nhầm với tài xế nạp tiền VietQR) thay vì `TRIP_PAYOUT` (hoặc tách rõ 2 bút toán).
  4. **Lệch số giữa Modal tổng kết và tiền thực về ví & Bỏ sót tiền vé `NO_SHOW` / vé huỷ sau Freeze:** `totalEarnings` (L1085) cộng mọi vé `COMPLETED`, trong khi `payoutAmount` (L1111) chỉ cộng vé `COMPLETED` có `Payment.COMPLETED` — bỏ sót hoàn toàn vé `NO_SHOW` (khách vắng mặt mất 100% tiền) và vé huỷ sau Freeze không hoàn tiền!
- **Thiết kế chuẩn hoá quyết toán Escrow (ĐÃ CHỐT):**
  - Thêm tham số `PLATFORM_FEE_RATE = 0.10` (10%) vào `SystemConfig` ([system-config.seed.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/system-config/system-config.seed.ts)) và thêm `TRIP_PAYOUT` vào `enum TransactionType` ([schema.prisma](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/prisma/schema.prisma#L131-L135)).
  - **Tập vé được quyết toán cho Tài xế (`payableBookings`):** Bao gồm toàn bộ vé trên chuyến đã thanh toán (`Payment.COMPLETED`) và **không hoàn tiền**:
    - `BookingStatus.COMPLETED` (khách hoàn thành chuyến): **tính 100%**.
    - `BookingStatus.NO_SHOW` (khách vắng mặt tại điểm đón, mất 100% tiền): **tính 100%**.
    - `BookingStatus.CANCELLED` sau mốc Freeze không có `refundRequest` (khách chấp nhận mất 100% tiền): **tính 100%**.
    - *(Loại trừ tuyệt đối các vé `PENDING` chưa thanh toán và các vé `CANCELLED` trước T-24h có `refundRequest` / `Payment.REFUNDED`.)*
  - Trong 1 `prisma.$transaction()` nguyên tử của `completeTrip`:
    $$\text{grossEarnings} = \sum_{b \in \text{payable}} \text{amount}(b), \qquad \text{platformFee} = \text{round}\!\left(\text{grossEarnings} \times \text{feeRate}\right), \qquad \text{netPayout} = \text{grossEarnings} - \text{platformFee}$$
  - Cộng số dư ví tài xế đúng bằng **`netPayout`** thông qua **2 bút toán đối ứng minh bạch** (chống trùng theo `TRIP_PAYOUT_{tripId}` và `TRIP_FEE_{tripId}`):
    1. `type: TRIP_PAYOUT`, `amount: +grossEarnings`, `balanceAfter: oldBal + grossEarnings` (*"Doanh thu vé chuyến đi #id (N vé hợp lệ)"*)
    2. `type: PLATFORM_FEE`, `amount: -platformFee`, `balanceAfter: oldBal + netPayout` (*"Phí nền tảng 10% chuyến đi #id"*)
  - `DriverStatistics.totalEarnings` chỉ cộng **`netPayout`** (thu nhập thực nhận sau phí nền tảng).
  - API `completeTrip` trả về đầy đủ `{ grossEarnings, platformFeeRate, platformFee, netEarnings, totalEarnings: netEarnings }`; **Modal tổng kết chuyến** ([active-trip.tsx L1247–L1281](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx#L1247-L1281)) hiển thị rõ bảng kê 3 dòng (**Tổng tiền vé** / **Phí nền tảng -10%** / **Thực nhận về ví**); và `wallet.tsx` + `driverService.ts` hiện rõ thẻ xanh `Thu nhập` đi kèm thẻ vàng `Phí nền tảng` khớp 100%!

### 3.5. [NGHIÊM TRỌNG — NGHIỆP VỤ] Nút "Báo trễ giờ (+15p)" là giả (Fake Toast) & Nút SOS chưa ghi nhận Backend
- **Vị trí:** [active-trip.tsx L910–L947](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx#L910-L947).
- **Thực trạng:** `handleBroadcastDelay` chỉ hiện Toast cục bộ (không gọi API, không thông báo hành khách); `handleSOS` chỉ gọi `tel:19006868` mà không ghi log toạ độ khẩn cấp về Backend.

### 3.6. [TRUNG BÌNH] Quy tắc `startTrip` quá gắt khi tài xế xuất phát trễ 1 phút
- **Vị trí:** [trips.service.ts L260–L268](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L260-L268) (`if (diffMinutes < 0) throw START_TRIP_EXPIRED`). Cần mở cửa sổ hợp lý `[T_dep - 20m, T_dep + 30m]` miễn chưa quá `targetArrivalTime`.

### 3.7. [TRUNG BÌNH] Lỗi gọi trùng `startDriverTrip` & `catch` nuốt lỗi trong `handleMarkStopArrived`
- **Vị trí:** [(driver)/trip-detail.tsx L1114](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/trip-detail.tsx#L1114) và [active-trip.tsx L211 & L632–L645](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx#L632-L645). `catch` ở `handleMarkStopArrived` vẫn gán lạc quan `ARRIVED` kể cả khi Backend báo lỗi.

### 3.8. [TRUNG BÌNH — THẤY TRỰC TIẾP TRÊN ẢNH 1] Nhãn `"Trạm #10: Bến đích"` sai số thứ tự
- **Vị trí:** [trip-publish.service.ts L242](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-publish/trip-publish.service.ts#L242) (`DESTINATION` gán `stopOrder = 10` khi đăng chuyến 0 khách) và [DriverNavHUD.tsx L137](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverNavHUD.tsx#L137) (in raw `stopOrder`). Phải sửa `stopOrder = 2` khi đăng chuyến và trên UI hiển thị chỉ số thực `Trạm 2/2`.

### 3.9. [TRUNG BÌNH] `DriverNavHUD` & Modal xác nhận chưa làm sạch tên khách `(Hành khách)` và địa chỉ En-Route Trạm Xăng
- **Vị trí:** [DriverNavHUD.tsx L58–L68](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverNavHUD.tsx#L58-L68) và [active-trip.tsx L1135–L1149](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx#L1135-L1149).

### 3.10. [TRUNG BÌNH — LỖI RENDERING] Vòng lặp dependency `currentLeg` & Lệch kiểu prop `onChatPassenger`
- **Vị trí:** [active-trip.tsx L263–L326](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx#L263-L326) và [DriverRouteBottomSheet.tsx L76](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx#L76).

### 3.11. [TRUNG BÌNH — THẤY TRỰC TIẾP TRÊN ẢNH 1] Lặp icon `⚡ ⚡ Còn 5 phút` & Thanh Dev Simulator lẫn vào giao diện tài xế thật
- **Vị trí:** [DriverRouteBottomSheet.tsx L320–L419](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx#L320-L419). Sẽ được xử lý triệt để bằng việc tách riêng chế độ Simulator tại Mục 4.1.

### 3.12. [NGHIÊM TRỌNG — UI LAYOUT, THẤY TRỰC TIẾP TRÊN ẢNH 1] Toàn bộ 5 nút điều khiển bản đồ bị Bottom Sheet che khuất hoàn toàn!
- **Vị trí:** [DriverMapView.tsx L541–L589](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverMapView.tsx#L541-L589) (`bottom: 245` cố định) vs [DriverRouteBottomSheet.tsx L127–L132](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx#L127-L132) (`Snap 1 = 420 + safeBottom ≈ 454px`).

### 3.13. [NHẸ — BẢO VỆ NGHIỆP VỤ] Nút "Khách vắng mặt (No-Show)" cho bấm ngay cả khi tài xế chưa bấm "Đã đến"
- **Vị trí:** [StopActionCard.tsx L334–L345](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/StopActionCard.tsx#L334-L345). Cần bổ sung chọn lý do rõ ràng trong Modal No-Show (chờ quá 5 phút sau `ARRIVED` vs khách gọi điện báo huỷ giữa chừng) để lưu vết đối soát.

---

## 4. Kiến Trúc Tách Biệt Real vs Simulator & Bản Thiết Kế Refactor UI/UX Toàn Diện

### 4.1. Kiến Trúc Tách Biệt Hoàn Toàn: Chế Độ Chạy Thực Tế (`REAL`) vs Chế Độ Test (`SIMULATOR`)

Theo yêu cầu của bạn, chúng ta tách dứt khoát 2 chế độ ngay từ **Điểm vào (Entry Point) $\rightarrow$ State/Hook $\rightarrow$ Giao diện $\rightarrow$ Backend**:

```mermaid
flowchart LR
    TD["(driver)/trip-detail.tsx"] -->|"Nút chính: Bắt đầu chuyến\n(mode = REAL)"| REAL["ActiveTripScreen — REAL MODE\n• 100% GPS thật (expo-location)\n• Không có thanh Simulator / R5 / Reset\n• bypassChecks = false (production)\n• Popup Lộ trình chỉ đọc (read-only)"]
    TD -->|"Chỉ hiện khi __DEV__ / cờ QA:\nNút nhỏ 🧪 Chạy thử (Simulator)\n(mode = SIMULATOR)"| SIM["ActiveTripScreen — SIMULATOR MODE\n• Banner vàng cảnh báo: CHẾ ĐỘ MÔ PHỎNG\n• Khay nổi SimulatorControlTray riêng biệt\n  (Chạy/Dừng, 1x/2x/5x, Còn 5p, R5, Reset)\n• Cho phép chạm trạm trong Popup để dịch chuyển\n• Gửi bypassChecks = true (chỉ non-prod)"]
```

| Tiêu chí so sánh | Chế độ Tài xế Chạy Thực Tế (`mode = 'REAL'`) | Chế độ Test Simulator (`mode = 'SIMULATOR'`) |
| :--- | :--- | :--- |
| **Cách truy cập** | Bấm nút chính **"Bắt đầu chuyến"** tại `trip-detail.tsx` hoặc vào lại chuyến đang `IN_PROGRESS` (mặc định). | Bấm nút phụ kín đáo **"🧪 Chạy thử (Simulator)"** tại `trip-detail.tsx` (chỉ render khi `__DEV__` hoặc biến môi trường `EXPO_PUBLIC_ENABLE_SIMULATOR=true`), truyền route param `?mode=simulator`. |
| **Nguồn toạ độ GPS** | **Thuần `expo-location` thật** (`useRealDriverLocation`). Không hề khởi tạo timer giả lập hay hàm `jumpDirectlyToCoordinate`. | **Thuần bộ mô phỏng** (`useSimulatedDriverLocation` bám theo polyline VietMap ở tốc độ `1x/2x/5x`, có thể nhảy ngưỡng 5p / nhảy trạm). |
| **Giao diện Bottom Sheet** | **Sạch 100% — Không chứa bất kỳ nút Dev nào!** Toàn bộ diện tích dành cho dẫn đường, `StopActionCard`, Popup Lộ trình, SOS/Báo trễ/Kết thúc. | Giữ nguyên giao diện giống hệt chế độ thật để kiểm thử chính xác, **chỉ gắn thêm 1 thanh banner nhận diện `🧪 CHẾ ĐỘ MÔ PHỎNG`** phía trên cùng + **1 khay nổi `SimulatorControlTray`** có thể thu gọn/mở rộng (chứa `Chạy/Dừng | 1x 2x 5x | Còn 5 phút | R5 | Đặt lại test`, bỏ lỗi lặp `⚡ ⚡`). |
| **Chạm vào trạm trong Popup lộ trình** | **Chỉ đọc (Read-only)** — mở chi tiết địa chỉ / nút gọi khách, tuyệt đối không di chuyển xe. | Có thêm nút nhỏ **`🎯 Nhảy tới trạm`** trên từng dòng để tester test nhanh từng chặng. |
| **An toàn Backend** | `bypassChecks: false`; thực thi đầy đủ kiểm tra khung giờ `[-20p, +30p]` và bán kính 5 km. | Gửi `bypassChecks: true`; Backend **chỉ cho phép** khi `NODE_ENV !== 'production'` (hoặc `ENABLE_SIMULATOR_TOOLS=true`), trả `403` trên production. Endpoint `/reset-test` cũng khoá chặt theo cờ này. |

---

### 4.2. Bản Thiết Kế Refactor Giao Diện & Bảng Màu Cho Màn Hình Di Chuyển Tài Xế (`REAL MODE`)

#### Chẩn đoán vấn đề từ Ảnh 1
- **Hệ màu chắp vá:** 5 màu chọi nhau (`#0D6847` xanh rêu cũ ở HUD, `#3B49DF` tím xanh ở polyline, `#D97706` cam ở số phút, `#DC2626` đỏ ở nút Thoát, `#00B37D` ngọc ở nút xác nhận) — lệch hoàn toàn với Gradient **Cyan → Emerald (`#009EFD → #12C9B4 → #2AF598`)** của toàn app.
- **Nút bản đồ bị che khuất 100%:** `bottom: 245` cố định bị `DriverRouteBottomSheet` (`~454px`) đè mất hoàn toàn.
- **Bottom Sheet chật chội & cắt lấp ló mép dưới:** Do nhồi thanh Dev Simulator + danh sách inline nên 3 nút `SOS / Báo trễ / Kết thúc` bị cắt ngang ở đáy Ảnh 1.
- **Nút đỏ `"Thoát"` gây hiểu nhầm** là huỷ chuyến; nhãn `"Trạm #10: Bến đích"` sai số thứ tự.

#### Sơ đồ Bố cục Mới (Sạch — Rộng Bản Đồ — Có Popup Thứ Tự Đón/Trả)

```mermaid
flowchart TB
    subgraph TOP["1. TOP FLOATING HUD — SmartRide Gradient Cyan → Emerald"]
        HUD["[←]   (↑ 25.0 km)   Đi đón: Nguyễn Văn A (2 ghế)\n        ⛽ Cây xăng Petrolimex QL51 — Đón dọc tuyến    [Bản đồ ↗]"]
        SUB["( 48 km/h )                [● Trạm 2/4 · Đón dọc tuyến · 🟢 Trực tiếp]"]
    end

    subgraph MAP["2. VIETMAP GL CANVAS (Mở rộng tầm nhìn bản đồ > 52% màn hình)"]
        ROUTE["Single Active Leg: Viền #0369A1 + Lõi Cyan #0EA5E9\nCụm nút nổi [◎ Về giữa] · [76A-123.45] · [🧭] · [⤢ Toàn cảnh]\n>>> Tự động NEO ĐỘNG phía trên mép Bottom Sheet + 14px (không bao giờ bị che!) <<<"]
    end

    subgraph SHEET["3. BOTTOM SHEET GỌN 2 NẤC + POPUP DANH SÁCH THỨ TỰ ĐÓN/TRẢ"]
        HEAD["39 phút · 25.0 km · ETA 21:40   [📋 Thứ tự đón trả (1/4) ↗]"]
        CARD["StopActionCard đồng bộ hệ màu theo pha:\n• Đón vùng đón: #059669 | Đón/Trả dọc tuyến: #0284C7 | Trả vùng trả: #EA580C | Đích: #4F46E5\n• Tên khách đã sanitize + Số ghế + Địa chỉ Trạm xăng rõ ràng + Nút Gọi / Chat / Maps\n• Nút chính 1 chạm lớn (52px) + Hàng nút phụ (Đã đến / Khách vắng mặt)"]
        BAR["Thanh tác vụ đáy gọn gàng (không bị cắt mép):\n[🚨 SOS]   [⏱ Báo trễ]   [✓ Kết thúc chuyến (sáng xanh khi hoàn tất mọi trạm)]"]
    end

    subgraph POPUP["4. POPUP MODAL: DANH SÁCH THỨ TỰ ĐÓN / TRẢ TOÀN TUYẾN"]
        LIST["Mở ngay khi chạm vào pill [📋 Thứ tự đón trả (1/4) ↗] trên Bottom Sheet:\n• Gom nhóm rõ 3 pha: Pha 1 (Đón) -> Pha 2 (Dọc tuyến ⛽) -> Pha 3 (Trả) -> Bến đích\n• Số thứ tự thật (#1, #2, #3...) + Trạng thái (✓ Đã xong | ● Kế tiếp | ○ Chờ | ✕ No-Show)\n• Giờ dự kiến / thực tế + Số ghế + Nút gọi nhanh từng khách\n• Real Mode: Chỉ đọc (không nhảy GPS) | Simulator Mode: Có nút 🎯 Nhảy tới trạm"]
    end

    TOP --- MAP --- SHEET
    HEAD -.->|"Bấm mở Popup"| POPUP
```

#### Chi tiết 7 nâng cấp UI/UX chuẩn hoá
1. **Đồng bộ Hệ màu SmartRide Navigation Palette:**
   - **Top HUD:** Chuyển `#0D6847` $\rightarrow$ `LinearGradient(['#0084D6', '#00A896', '#059669'])` (mặc định), chuyển Cam ấm `['#D97706', '#F59E0B']` khi `APPROACHING` ($\le 5\text{p}$ hoặc $\le 200\text{m}$), chuyển Ngọc sáng `['#059669', '#10B981']` khi `ARRIVED`.
   - **Polyline bản đồ:** Đổi `#3B49DF` $\rightarrow$ Viền `#0369A1` + Lõi `#0EA5E9` sắc nét.
   - **Màu phân pha trạm nhất quán 100% với `trip-detail.tsx`:** Đón tận nơi `#059669`, Đón/Trả dọc tuyến Trạm xăng `#0284C7`, Trả tận nơi `#EA580C`, Bến đích `#4F46E5`.
2. **Thanh/Nút mở Popup Danh sách Thứ tự Đón/Trả ngay trên Bottom Sheet (THEO GÓP Ý CỦA BẠN):**
   - Bỏ nút đỏ `"Thoát"` gây hiểu nhầm (đưa nút `←` Quay lại lên góc trái Top HUD giống `trip-detail.tsx`).
   - Đặt pill nổi bật **`📋 Thứ tự đón trả (X/N)`** (hoặc thanh bấm gọn dưới đầu Sheet) — bấm 1 chạm bật **Modal Popup toàn bộ lộ trình 3 pha** mượt mà, đẹp mắt, giúp tài xế xem tổng thể hành trình mà không cần kéo Sheet che kín bản đồ!
3. **Neo động (Dynamic Anchor) cụm nút điều khiển bản đồ:**
   - Liên kết trực tiếp `bottom` của cụm nút bản đồ (`Về giữa`, biển số xe, `La bàn`, `Toàn cảnh`) với chiều cao thực tế của Bottom Sheet (`sheetHeight + 14px`) để **100% nút bản đồ luôn hiển thị trọn vẹn và trượt mượt theo Sheet**, không bao giờ bị che như Ảnh 1.
4. **Cân chỉnh lại chiều cao Bottom Sheet (2 nấc tinh gọn — Không cắt mép nút đáy):**
   - Do đã gỡ bỏ thanh Dev Simulator (tiết kiệm `46px`) và đưa Danh sách toàn tuyến sang **Popup Modal** riêng, Bottom Sheet chỉ cần **2 nấc siêu sạch**:
     - **Nấc Thu gọn (`Snap 0` — ~110px + safeBottom):** Thanh 1 dòng `39 phút · 25.0 km · 21:40` + pill `📋 Thứ tự đón trả` + mũi tên bung. Bản đồ thoáng >74% màn hình khi đang chạy đường dài!
     - **Nấc Tiêu chuẩn (`Snap 1` — vừa khít nội dung ~385px + safeBottom):** Hiển thị trọn vẹn Header + `StopActionCard` + thanh đáy `[SOS | Báo trễ | Kết thúc chuyến]` đầy đủ, **không bị cắt nửa ở mép dưới**.
5. **Sửa triệt để `"Trạm #10: Bến đích"` $\rightarrow$ `"Trạm 2/2: Bến đích"` & Chống lặp địa chỉ:**
   - Hiển thị theo vị trí thực `currentIndex + 1 / totalStops` thay vì raw `stopOrder`. Khi `stopType === 'DESTINATION'`, dòng tiêu đề HUD hiện `"Đi về bến đích"`, dòng phụ hiện địa chỉ đầy đủ (không lặp 2 lần như Ảnh 1).
6. **Sanitize tên khách & địa chỉ Trạm Xăng đồng bộ mọi nơi:**
   - Áp dụng `parseEnRouteAddress` + `sanitizePersonName` đồng bộ trên `DriverNavHUD`, `StopActionCard`, `RouteItineraryModal` (Popup lộ trình), và cả 2 Modal xác nhận Đón/Trả & No-Show.
7. **Nâng cấp Modal Tổng kết Hoàn tất Chuyến (`completionSummary`):**
   - Hiển thị bảng kê tài chính minh bạch 3 dòng: **Tổng tiền vé** / **Phí nền tảng (-10%)** / **Thực nhận về ví**, giúp tài xế tin tưởng tuyệt đối ngay khi bấm Kết thúc chuyến.

---

## 5. Báo Cáo Hoàn Thành Triển Khai & Kiểm Chứng (✅ 100% Done)

| Trạng thái | Ưu tiên | Hạng mục đã hoàn thành | Chi tiết file đã chỉnh sửa / tạo mới |
| :---: | :---: | :--- | :--- |
| **✅ Xong** | **P0** | **Tách biệt hoàn toàn `REAL` Mode vs `SIMULATOR` Mode** + sửa triệt để lỗi `jumpDirectlyToCoordinate` & lỗi bấm dòng trạm tự bật Simulator (`L478`). Siết `bypassChecks` & `/reset-test` chỉ cho non-production, giữ nguyên vé `CANCELLED`, bỏ ghi `location_histories` khi `isSimulated: true`. | [useDriverLocationTracking.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/hooks/useDriverLocationTracking.ts), [active-trip.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx), [trip-detail.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/trip-detail.tsx), [DriverRouteBottomSheet.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx), [trips.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts), [tracking.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/tracking.service.ts), [tracking.dto.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/dto/tracking.dto.ts) |
| **✅ Xong** | **P0** | **Chuẩn hoá quyết toán Ví Tài xế (100% mọi vé đã thanh toán không hoàn tiền: `COMPLETED` + `NO_SHOW` + huỷ sau Freeze không hoàn tiền, TRỪ 10% phí nền tảng)** trong `prisma.$transaction()`: thêm `PLATFORM_FEE_RATE = 0.10` vào `SystemConfig`, thêm `TransactionType.TRIP_PAYOUT` + áp dụng migration vào PostgreSQL (`prisma migrate deploy` thành công), ghi 2 bút toán minh bạch (`+grossEarnings` & `-platformFee`), cập nhật phân loại giao dịch ví + Modal tổng kết 3 dòng. | [schema.prisma](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/prisma/schema.prisma), [migration.sql (TRIP_PAYOUT)](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/prisma/migrations/20261206000000_add_trip_payout_transaction_type/migration.sql), [migration.sql (idempotent fix)](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/prisma/migrations/20261115062335_add_target_arrival_time_to_trips/migration.sql), [system-config.seed.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/system-config/system-config.seed.ts), [trips.module.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.module.ts), [trips.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts), [driverService.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/driverService.ts), [active-trip.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx) |
| **✅ Xong** | **P0** | **Đồng bộ `startTrip` với Artifact 3** (tự thu hồi vé `PENDING` chưa thanh toán & gỡ trạm thừa + chốt `promisedPickupTime` nếu chưa Freeze), mở cửa sổ trễ khởi hành `[-20p, +30p]`, và vá bảo mật WebSocket `driver:stop_status` (kiểm tra chủ chuyến & stop thuộc đúng `tripId`). | [trips.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts), [tracking.gateway.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/tracking.gateway.ts) |
| **✅ Xong** | **P1** | **Triển khai thật Báo trễ (`POST /v1/trips/:id/report-delay`) & SOS (`POST /v1/trips/:id/sos`)**: gửi Notification thật + broadcast Socket `trip:delayed` sang màn hình Hành khách; ghi nhận cảnh báo SOS kèm GPS tới Admin + mở gọi hotline. | [report-delay.dto.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/dto/report-delay.dto.ts), [report-sos.dto.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/dto/report-sos.dto.ts), [trips.controller.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.controller.ts), [trips.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts), [tracking.gateway.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/tracking.gateway.ts), [driverService.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/driverService.ts), [active-trip.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx) |
| **✅ Xong** | **P1** | **Refactor toàn diện UI/UX Màn hình Di chuyển Driver**: hệ màu SmartRide Gradient Cyan → Emerald, **Popup Modal Danh sách Thứ tự Đón/Trả** (`RouteItineraryPopup`), **khay Simulator tách biệt** (`SimulatorControlTray`), neo động cụm nút Bản đồ không bị che, bỏ nút đỏ "Thoát" (đưa nút `←` lên HUD), sửa `Trạm #10` (`stopOrder = 2`), xoá lặp `⚡ ⚡`, làm sạch tên & địa chỉ Trạm Xăng. | [RouteItineraryPopup.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/RouteItineraryPopup.tsx), [SimulatorControlTray.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/SimulatorControlTray.tsx), [DriverNavHUD.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverNavHUD.tsx), [DriverMapView.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverMapView.tsx), [DriverRouteBottomSheet.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx), [StopActionCard.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/StopActionCard.tsx), [active-trip.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx), [trip-publish.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/core-algorithm/trip-publish/trip-publish.service.ts), [enRouteHelper.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/utils/enRouteHelper.ts) |
| **✅ Xong** | **P2** | Không nuốt lỗi `catch` ở `handleMarkStopArrived`, sửa dependency loop `currentLeg`, sửa chữ ký 3 tham số `onChatPassenger`, bổ sung chọn lý do trong Modal No-Show, đồng bộ múi giờ VN `formatVNClockHHMM`. | [active-trip.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(driver)/active-trip.tsx), [DriverRouteBottomSheet.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/driver/DriverRouteBottomSheet.tsx), [enRouteHelper.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/utils/enRouteHelper.ts) |

### Kết quả Kiểm thử & Xác minh Tự động
- **Database Migration:** `npx prisma migrate deploy` áp dụng thành công toàn bộ 6 migrations vào PostgreSQL `smartride` (đã sửa idempotent cho `20261115062335_add_target_arrival_time_to_trips` + áp dụng `20261203000000_add_en_route_service_mode` và `20261206000000_add_trip_payout_transaction_type`).
- **Backend Build & Typecheck:** `npx tsc -p tsconfig.build.json --noEmit && npm run build` — **0 lỗi**.
- **Backend Unit Tests:** `13/13` file test (`160/160` tests passed), bao gồm bộ test chuyên biệt [artifact4-5-live-execution.spec.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/artifact4-5-live-execution.spec.ts).
- **Frontend Typecheck & Tests:** `npx tsc --noEmit` (**0 lỗi**) + `34/34` tests passed trong [artifact4-5-live-execution.test.mjs](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/tests/artifact4-5-live-execution.test.mjs), [en-route-helper.test.mjs](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/tests/en-route-helper.test.mjs) và [milestone3-challenger.test.mjs](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/tests/milestone3-challenger.test.mjs).
