# Artifact 5: Màn Hình Theo Dõi Chuyến Đi Của Hành Khách (Live Tracking) — Luồng Hoạt Động, Kiểm Toán Lỗi & Kết Quả Triển Khai (✅ Đã Hoàn Thành)

![Màn hình Theo dõi chuyến đi trước khi nâng cấp của Hành khách](./assets/passenger_tracking_before.jpg)

> [!TIP]
> **Trạng thái: ✅ ĐÃ HOÀN THÀNH TRIỂN KHAI 100% (Backend Security & 2-Stage ETA + Frontend 2-Stage Tracking & 5-Step Stepper + Automated Tests)**
> 1. **Đã nâng cấp Theo dõi 2 giai đoạn liền mạch:**
>    - **Giai đoạn 1 (`PICKUP`):** Đếm ngược + thanh tiến trình `0% → 100%` tới Điểm đón (`ARRIVED = 100%`), nút **"Chỉ đường ra Trạm xăng đón xe"** cho khách đón dọc tuyến.
>    - **Giai đoạn 2 (`DROPOFF` sau khi lên xe):** Tự động chuyển sang theo dõi chặng về Điểm trả (`0% → 100%`, ETA & khoảng cách trực tiếp), cảnh báo `APPROACHING` trước 5 phút chuẩn bị hành lý (nhấn mạnh Trạm xăng trả dọc tuyến), kèm Stepper **5 bước** (`Đặt vé → Chốt giờ → Đang đón → Trên xe → Hoàn tất`).
> 2. **Giữ gọn Privacy-First (Không nhúng Mini-Map)** theo đúng quyết định đã chốt.
> 3. **Đã vá dứt điểm toàn bộ lỗ hổng bảo mật & lỗi hiển thị:** Xác thực quyền ở `trip:subscribe` / `trip:unsubscribe`, chặn rò rỉ `currentLeg.polyline` của khách khác, xoá SĐT giả `'0905111222'`, sửa triệt để lỗi thanh tiến trình kẹt `5%`, làm sạch tên tài xế, chuẩn hoá giờ Việt Nam (`Asia/Ho_Chi_Minh`), xử lý đầy đủ `PENDING` / `NO_SHOW` / `CANCELLED`, và đồng bộ banner **Tài xế báo trễ** (`trip:delayed`).

---

## 1. Tổng Quan Kiến Trúc & Nguyên Tắc Hoạt Động Hiện Tại

Màn hình theo dõi chuyến đi của hành khách [(passenger)/trips/live-tracking.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/live-tracking.tsx) được thiết kế theo triết lý **Privacy-First + Dual-Channel Sync (Không dùng bản đồ toàn tuyến)** nhằm tránh lộ địa chỉ nhà của các hành khách ghép chung xe và đảm bảo mượt mà ngay cả khi mạng 4G chập chờn.

Cơ chế đồng bộ dữ liệu thời gian thực được đóng gói trong hook [useTripTrackingSocket.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/hooks/useTripTrackingSocket.ts) kết hợp singleton [trackingSocket.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/trackingSocket.ts) gồm **3 lớp**:
1. **Kênh chính — WebSocket `/tracking` (`TrackingGateway`):** Xác thực JWT qua `auth.token`, tự động kết nối lại và tái đăng ký phòng `trip:subscribe { tripId, bookingId }`. Nhận 5 sự kiện: `driver:location`, `eta:update` (phòng riêng tư), `stop:status`, `trip:status`, `trip:frozen`.
2. **Kênh dự phòng — HTTP Polling (`GET /v1/trips/:id/tracking-overview?bookingId=...`):** Gọi ngay khi mở màn hình, mỗi khi nhận sự kiện trạng thái quan trọng (`stop:status`, `trip:status`, `trip:frozen`), và định kỳ theo nhịp: **8 giây** (khi mất Socket), **12 giây** (khi đang chờ đón `EN_ROUTE | APPROACHING | ARRIVED`), **25 giây** (các trạng thái còn lại), có chống gọi trùng `1.2s`.
3. **Bộ đếm ngược 1 giây cục bộ (Local 1s Ticker):** Khi đang ở `EN_ROUTE` hoặc `APPROACHING`, UI tự trừ `remainingSeconds` mỗi giây (kẹp đáy `30s`) để số phút không bị đứng yên giữa 2 lần nhận gói tin, và tự đẩy trạng thái sang `APPROACHING` + rung cảnh báo (`Haptics.Warning`) nếu `isNextStop && remainingSeconds <= 300`.

```mermaid
flowchart TD
    A["Passenger mở live-tracking.tsx"] --> B["GET /bookings/me + tìm vé theo bookingId / tripId"]
    B --> C["useTripTrackingSocket (1 kết nối duy nhất, truyền xuống Widget qua externalTracking)"]
    C --> D["Kênh 1: Socket.IO /tracking (trip:subscribe)"]
    C --> E["Kênh 2: HTTP GET /v1/trips/:id/tracking-overview"]
    C --> F["Kênh 3: Local 1s Countdown Ticker"]

    D -->|"eta:update (phòng riêng)"| G["State tracking (journeyStatus, etaMin, distanceM, progressPercent)"]
    D -->|"stop:status / trip:status / trip:frozen"| E
    E -->|"Sanitized DTO (không có routeStops khách khác)"| G
    F -->|"Trừ 1s mỗi giây (khi đang đón)"| G

    G --> H1["Thẻ 1: PassengerLiveTrackingWidget (Badge + ETA + Thanh 0%->100%)"]
    G --> H2["Thẻ 2: BookingTimelineView (Stepper ngang 4 bước)"]
    B --> H3["Thẻ 3: Tài xế & Phương tiện (Nhắn tin QuickChat / Gọi điện)"]
    B --> H4["Thẻ 4: Lộ trình Điểm đón-trả & Badge Trạm xăng (enRouteHelper)"]
```

---

## 2. Chi Tiết Business Logic Đang Chạy Trong Code

### 2.1. Các thành phần Frontend & Backend tham gia
| Lớp | File | Vai trò hiện tại |
| :--- | :--- | :--- |
| Frontend Screen | [live-tracking.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/live-tracking.tsx) | Màn hình chính gồm Header Gradient Cyan $\rightarrow$ Emerald (`Vé SR-xxxx • ngày`) + 4 thẻ trong `ScrollView` + `QuickChatModal`. Tự refresh khi focus, khi app từ background lên `active`, và khi nhận in-app notification. |
| Frontend Widget | [PassengerLiveTrackingWidget.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/PassengerLiveTrackingWidget.tsx) | Hiển thị trạng thái chuyến, đếm ngược phút + khoảng cách, thanh tiến trình có icon ô tô trượt mượt bằng `react-native-reanimated` (mốc `100%` là **Điểm đón của khách**), nhắc khung giờ cam kết. |
| Frontend Stepper | [BookingTimelineView.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/BookingTimelineView.tsx) | Thanh tiến trình ngang 4 bước (`Đặt vé → Chốt giờ → Đang đón → Đã đón`) + 1 dòng mô tả trạng thái. |
| Frontend Hook/WS | [useTripTrackingSocket.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/hooks/useTripTrackingSocket.ts), [trackingSocket.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/trackingSocket.ts) | Hợp nhất dữ liệu Socket + HTTP Polling + Ticker 1s, kẹp `%` an toàn (`[5%, 95%]` khi đang đi, `100%` khi đã đến/đã đón). |
| Backend WS & ETA | [tracking.gateway.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/tracking.gateway.ts), [realtime-eta.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/realtime-eta.service.ts) | Phân phòng 4 tầng (`trip:{id}`, `driver:trip:{id}`, `passenger:trip:{id}`, `passenger:user:{uid}` / `passenger:booking:{bid}`), tính **Dynamic Cumulative ETA** cho khách đứng sau không tốn thêm VietMap API. |
| Backend REST | [trips.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L1450-L1730) | `getTrackingOverview` nhánh `PASSENGER`: lọc bỏ mảng `routeStops` toàn tuyến, chỉ trả về `myBooking` (chứa `pickupStop`, `dropoffStop`, `etaMin`, `distanceM`, `progressPercent`, `journeyStatus`). |

### 2.2. Thuật toán tính ETA cộng dồn & Thanh tiến trình hiện tại
1. **Dynamic Cumulative ETA ([realtime-eta.service.ts L383–L508](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/realtime-eta.service.ts#L383-L508)):**
   - Hệ thống chỉ gọi VietMap Route cho **duy nhất chặng đầu** (Xe $\rightarrow S_{\text{next}}$) để lấy `nextStopEtaSec` và khoảng cách.
   - Với các trạm phía sau $S_i$ ($i \ge 1$), ETA được cộng dồn theo lịch dự kiến đã tối ưu lúc Freeze (hoặc ước lượng $36\,\text{km/h}$ nếu thiếu `plannedArrival`) kèm thời gian dừng phục vụ `DEFAULT_DWELL_SEC = 120s` mỗi trạm (nếu 2 trạm gom cụm $\le 50\,\text{m}$ thì chỉ cộng `30s`, không cộng khoảng cách):
     $$\text{ETA}(S_i) = \text{ETA}(S_{i-1}) + \Delta t_{\text{planned}}(S_{i-1}, S_i) + \tau_{\text{dwell}}$$
2. **Máy trạng thái 6 nấc trên UI (`PassengerJourneyStatus`):**
   - `NOT_STARTED` (trước khi tài xế xuất phát: hiện *"Chờ chốt lịch"* hoặc *"Đã chốt giờ đón"* + khung giờ $\pm 10\text{p}$).
   - `EN_ROUTE` (`isNextStop = false` $\rightarrow$ *"Đang đón khách trạm trước"*; `isNextStop = true` $\rightarrow$ *"Xe đang đến đón bạn"*).
   - `APPROACHING` (khi `isNextStop = true` và $\text{ETA} \le 5\,\text{phút}$ hoặc $d \le 200\,\text{m}$, chốt Monotonic Latch chống nhấp nháy) $\rightarrow$ hộp cảnh báo vàng *"Còn ~X phút nữa đến đón"*.
   - `ARRIVED` (tài xế bấm *Đã đến điểm đón*) $\rightarrow$ chốt `100%`, hiện nút *"Gọi ngay"* và nhắc *"chờ tối đa 5 phút"*.
   - `IN_TRANSIT` (tài xế bấm *Đã đón khách*) $\rightarrow$ khoá ở `100%` (*"Đã đón bạn lên xe"*) + dòng *"Cam kết đến đích lúc HH:MM"*, ẩn thanh tiến trình.
   - `COMPLETED` $\rightarrow$ thẻ *"Chuyến đi đã hoàn thành"*.
3. **Phần đã đồng bộ với Artifact 2 & 3 (En-Route Trạm xăng):**
   - Thẻ 4 (*"Lộ trình của bạn"*, [live-tracking.tsx L481–L598](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/live-tracking.tsx#L481-L598)) đã dùng `parseEnRouteAddress` & `getServiceModeSummary` để tách nhãn `⛽ Trạm xăng dọc tuyến`, ghi chú tự di chuyển (`~X km`), và tóm tắt đủ 4 tổ hợp Đón/Trả. Tuy nhiên, phần trên cùng (Thẻ 1 `PassengerLiveTrackingWidget`) chưa khai thác dữ liệu điểm hẹn Trạm xăng này.

---

## 3. Đánh Giá Tính Hợp Lý & Kiểm Toán 10 Lỗi Kỹ Thuật / Bảo Mật / Logic

### Đánh giá chung
- **Điểm mạnh:** Kiến trúc 3 lớp (Socket + HTTP Fallback + Local Ticker) và thuật toán cộng dồn ETA không tốn thêm quota VietMap là rất hợp lý cho bài toán xe ghép. Cách bố trí 4 thẻ dọc của màn hình Hành khách (như trên ảnh chụp) sạch sẽ, rõ ràng, đúng bảng màu SmartRide (Cyan `#009EFD` $\rightarrow$ Emerald `#2AF598`), **tốt hơn rất nhiều** so với màn hình Driver.
- **Tuy nhiên**, kiểm toán sâu cho thấy **2 lỗ hổng bảo mật/riêng tư nghiêm trọng**, **2 lỗi logic ảnh hưởng trực tiếp tới trải nghiệm thực tế** (trong đó có lỗi thấy ngay trên ảnh chụp `5%` khi chỉ còn `1.7 km`!), và **6 bất cập về đồng bộ trạng thái & trải nghiệm**.

---

### 3.1. [CỰC NGHIÊM TRỌNG — BẢO MẬT] WebSocket `trip:subscribe` không xác thực quyền sở hữu chuyến hay `bookingId`
- **Vị trí:** [tracking.gateway.ts L229–L276](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/tracking.gateway.ts#L229-L276) & [L353–L367](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/tracking.gateway.ts#L353-L367).
- **Vấn đề:** Khi nhận `trip:subscribe { tripId, bookingId }`, Gateway **không hề truy vấn DB** kiểm tra xem `user.userId` có thực sự là tài xế của `tripId` hay có vé `bookingId` hợp lệ trên chuyến đó hay không. Nó lập tức cho socket tham gia cả `trip:{tripId}` lẫn `passenger:booking:{bookingId}`!
- **Hậu quả:** Bất kỳ tài khoản hành khách nào đã đăng nhập đều có thể gửi `trip:subscribe { tripId: 12, bookingId: 15 }` của người khác để:
  1. Theo dõi lén toạ độ GPS trực tiếp (`driver:location`) của bất kỳ chuyến xe nào trên hệ thống;
  2. Nhận toàn bộ `stop:status` (kèm `bookingId`, `stopType`) của tất cả hành khách khác trên chuyến;
  3. **Nghe lén trực tiếp gói tin riêng tư `eta:update` của hành khách B** vì `emitPersonalizedEtaUpdate` (L362–L366) phát vào phòng `passenger:booking:${bookingId}`!
- **Đề xuất sửa:** Trước khi `client.join()`, bắt buộc xác minh quyền trong DB (hoặc cache ngắn trên Redis):
  - Nếu `DRIVER`: kiểm tra `trip.driver.userId === user.userId`.
  - Nếu `PASSENGER`: kiểm tra có `Booking` thuộc `tripId`, `passengerId === user.userId`, trạng thái `IN [CONFIRMED, PICKED_UP, IN_TRANSIT, COMPLETED]`. Chỉ cho join `passenger:booking:{myBooking.id}` của chính mình và xoá phòng `passenger:booking:*` khi `trip:unsubscribe` (hiện `handleUnsubscribe` L282–L295 **quên rời phòng `passenger:booking:{id}`**).

---

### 3.2. [NGHIÊM TRỌNG — RÒ RỈ RIÊNG TƯ] `tracking-overview` vẫn trả `currentLeg.polyline` chỉ thẳng vào nhà hành khách khác
- **Vị trí:** [trips.service.ts L1650–L1681](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L1650-L1681).
- **Vấn đề:** Dù comment L1650 khẳng định *"TUYỆT ĐỐI KHÔNG chứa mảng routeStops của các hành khách khác"*, response cho `PASSENGER` ở L1674–L1681 vẫn trả nguyên đối tượng `currentLeg: { targetStopId, distanceM, durationSec, polyline }` của tài xế!
- **Hậu quả:** Khi tài xế đang trên đường đi đón Hành khách A (hoặc trả Hành khách A), nếu Hành khách B gọi API này (hoặc Inspect Network), chỉ cần giải mã `currentLeg.polyline` là **lấy được chính xác toạ độ nhà riêng của Hành khách A** ở điểm cuối polyline!
- **Đề xuất sửa:** Trong nhánh `PASSENGER`, chỉ trả `currentLeg` khi `nextLeg.targetStopId === myPickupStop?.id` (hoặc `myDropoffStop?.id` nếu mở theo dõi sau khi lên xe); mọi trường hợp khác bắt buộc trả `currentLeg: null`.

---

### 3.3. [NGHIÊM TRỌNG — LỖI THẤY TRỰC TIẾP TRÊN ẢNH 2] Thanh tiến trình đứng cứng ở `5%` dù xe chỉ còn `1.7 km (~3 phút)` là tới đón
- **Bằng chứng trực tiếp trên ảnh chụp màn hình Hành khách:** Banner vàng báo *"Còn ~3 phút nữa đến đón (1.7 km)"*, nhưng thanh tiến trình bên dưới lại hiển thị **`5%`** và icon ô tô nằm dính sát mép *"Xuất phát"*!
- **Vị trí:** [realtime-eta.service.ts L529–L549](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/realtime-eta.service.ts#L529-L549), [L866–L868](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/realtime-eta.service.ts#L866-L868), [L905–L919](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/realtime-eta.service.ts#L905-L919); [trips.service.ts L1550–L1624](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L1550-L1624).
- **3 nguyên nhân cộng hưởng:**
  1. **Mốc `initialDistanceM` chỉ lưu trên RAM và lấy từ vị trí ping đầu tiên (`L906–L913`):** Trong `processDriverLocationUpdate`, nếu `passengerInitialDistances` chưa có khoá (do mới khởi động server, hoặc chưa từng chạy `getTrackingOverview` trước khi tài xế di chuyển / bấm Simulator *"⚡ Còn 5 phút"*), nó đặt `initialDist = stopEtaInfo.distanceM` (chính là `1700m`!). Khi đó công thức:
     $$\text{progress} = \text{round}\!\left(\left(1 - \frac{1700}{1700}\right) \times 100\right) = 0\% \xrightarrow{\text{clamp } [5, 95]} 5\%$$
  2. **Ước lượng `origin → pickup` bị ngắn hơn đường thực tế (`L1598–L1617`):** Ngay cả qua HTTP, `originToPickupRoadEstM = Haversine(origin, pickup) × 1.25`. Nếu điểm đón cách bến xuất phát chỉ `1.4 km` chim bay ($\approx 1.75\,\text{km}$ ước lượng) trong khi quãng đường chạy thực tế (hoặc đi qua trạm trước) là `1.7 km`, tỉ lệ $(1 - 1700/1750) = 3\%$ vẫn bị kẹp thành **`5%`** dù xe chỉ còn 3 phút là tới!
  3. **Dao động nguồn khoảng cách giữa Socket và HTTP:** `RealtimeEtaService` ([L868](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/realtime-eta.service.ts#L868)) truyền `directDistToNextM` (**đường chim bay Haversine**), còn `TripsService.getTrackingOverview` ([L1554](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L1554)) truyền `nextLeg.distanceM` (**đường bộ VietMap** — dài hơn 20–40%). Hệ quả là mỗi 12 giây HTTP polling chạy lại, `distanceM` bị giật tăng lên, kéo `initialDist` tăng theo (`if (distanceM > existing)`) làm thanh `%` tụt ngược hoặc đứng yên ở `5%`!
- **Đề xuất sửa dứt điểm:**
  1. **Thống nhất 1 nguồn khoảng cách duy nhất:** Cả `RealtimeEtaService` lẫn `TripsService` đều dùng `legState.lastRouteDistanceM` (đường bộ VietMap, chỉ fallback `Haversine × 1.25` khi chưa có route).
  2. **Chốt cố định `baselineDistanceM` ngay lúc `startTrip` (lưu vào Redis/DB theo lộ trình thực tế `ORIGIN → ... → myPickupStop`):** Không bao giờ lấy vị trí ping đầu tiên làm mẫu số!
  3. **Kẹp sàn UX khi `APPROACHING` ($\le 5\text{p}$):** Kết hợp tiến độ thời gian nếu quãng đường khởi điểm quá ngắn ($< 2\,\text{km}$), ví dụ khi `dRem <= 1700m` và `etaMin <= 3p`, tiến độ nên phản ánh đúng thực tế quãng đường đã đi thay vì kẹt `5%`.

---

### 3.4. [NGHIÊM TRỌNG — MÂU THUẪN CONTRACT] Backend Socket và HTTP/Frontend trái ngược nhau hoàn toàn sau khi khách đã lên xe (`PICKED_UP` / `IN_TRANSIT`)
- **Vị trí:** [realtime-eta.service.ts L890–L949](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/realtime-eta.service.ts#L890-L949) đối chiếu [trips.service.ts L1516–L1524](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L1516-L1524) và [useTripTrackingSocket.ts L409–L435](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/hooks/useTripTrackingSocket.ts#L409-L435).
- **Vấn đề:**
  - Phía `RealtimeEtaService` (WebSocket) sau khi khách `PICKED_UP` vẫn miệt mài tính `targetStopType = DROPOFF`, tính `etaMin`, `distanceM`, `progressPercent` về điểm trả (*"Đang trên xe về điểm trả • Còn 35 phút"*) và bắn liên tục qua Socket mỗi 3 giây.
  - Phía `TripsService.getTrackingOverview` (HTTP) và `useTripTrackingSocket` (Frontend) lại **vứt bỏ toàn bộ dữ liệu điểm trả này**, cưỡng chế `progressPercent = 100`, `etaMin = 0`, `distanceM = 0` và chỉ hiện 1 thẻ tĩnh *"Đã đón bạn lên xe"*.
- **Đánh giá tính hợp lý & Tác động với Artifact 2/3:**
  - Việc dừng theo dõi sau khi lên xe **rất bất hợp lý cho khách `EN_ROUTE` trả tại Trạm xăng dọc tuyến (Artifact 2 & 3)** và khách đi đường dài liên tỉnh: khách cần biết **còn bao nhiêu phút/km nữa tới điểm trả của mình** (hoặc sắp tới Trạm xăng để chuẩn bị hành lý, gọi người nhà ra đón!).
  - Tương tự, `BookingTimelineView` dừng ở 4 bước (`Đặt vé → Chốt giờ → Đang đón → Đã đón`) mà thiếu bước 5 (`Đang di chuyển → Đã trả khách`), khiến hành trình bị cụt giữa chừng.
- **Phương án sửa (ĐÃ CHỐT TRIỂN KHAI):** Thống nhất cả Socket + HTTP + Frontend thành **2 giai đoạn liền mạch**:
  - **Giai đoạn 1 (Trước khi lên xe):** Thanh tiến trình `0% → 100%` tới **Điểm đón** (mốc `ARRIVED` = `100%`).
  - **Giai đoạn 2 (Sau khi `PICKED_UP`):** Chuyển thẻ thành **"Đang trên xe về điểm trả"** kèm thanh tiến trình chặng trả (`Điểm đón → Điểm trả`), ETA & khoảng cách trực tiếp còn lại, và **cảnh báo `APPROACHING` trước 5 phút** để khách chuẩn bị xuống xe (đặc biệt hữu ích cho Trạm xăng trả dọc tuyến). Đồng thời nâng cấp `BookingTimelineView` thành **5 bước** (`Đặt vé → Chốt giờ → Đang đón → Trên xe → Hoàn tất`).

---

### 3.5. [TRUNG BÌNH — LỆCH ARTIFACT 3] Chưa xử lý trạng thái `PENDING` (Giữ chỗ 10p), `NO_SHOW` và `CANCELLED`
- **Vị trí:** [trips.service.ts L1451–L1470](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L1451-L1470), [live-tracking.tsx L295–L305](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/live-tracking.tsx#L295-L305), [BookingTimelineView.tsx L44–L86](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/BookingTimelineView.tsx#L44-L86).
- **Vấn đề:**
  1. Ở Backend `getTrackingOverview` (L1457, L1463), điều kiện chỉ lọc `b.status !== BookingStatus.CANCELLED` $\Rightarrow$ **vé `PENDING` (chưa thanh toán, đang giữ chỗ 10 phút) hoặc `NO_SHOW` vẫn được phép truy cập live-tracking** của chuyến đang chạy!
  2. Ở Frontend, `BookingTimelineView` luôn mặc định Bước 1 (`Đặt vé`) là `COMPLETED` xanh lá, không phân nhánh cho `PENDING`, `NO_SHOW`, hay `CANCELLED`. Nếu khách mở vé `NO_SHOW` hoặc `CANCELLED` (từ thông báo cũ) vào màn hình này, UI vẫn hiển thị *"Chờ chốt lịch"* hoặc *"Tài xế đang đến đón"* cực kỳ gây nhầm lẫn.
- **Đề xuất sửa:**
  - Backend: `getTrackingOverview` kiểm tra và trả rõ `bookingStatus`; nếu `PENDING` / `NO_SHOW` / `CANCELLED` thì không trả `currentLocation` (chặn theo dõi xe của người không hợp lệ).
  - Frontend: Khi `booking.status` là `PENDING` (hiện banner đếm ngược thanh toán + nút *Thanh toán ngay*), `NO_SHOW` (banner đỏ *"Bạn đã vắng mặt tại điểm đón"* + giải thích chính sách), hoặc `CANCELLED` (banner xám *"Vé đã huỷ"*), ngắt kết nối Socket và không render widget đếm ngược giả.

---

### 3.6. [TRUNG BÌNH — LỖI LOGIC UI] Stepper `BookingTimelineView` báo sai *"Bước 3/4 — Đang đón"* ngay cả khi chuyến mới Freeze (trước 24 giờ, xe chưa chạy!)
- **Vị trí:** [BookingTimelineView.tsx L77–L83](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/BookingTimelineView.tsx#L77-L83).
- **Nguyên nhân:** Hai nhánh `else if (isEnRoute)` và `else if (isFrozen)` có code **giống hệt nhau**:
  ```ts
  } else if (isEnRoute) {
    completedUpTo = 1;
    currentIdx = 2; // Đang đón = CURRENT
  } else if (isFrozen) {
    completedUpTo = 1;
    currentIdx = 2; // Đang đón = CURRENT (SAI! Xe chưa xuất phát!)
  }
  ```
- **Hậu quả:** Ngay khi chuyến vừa Freeze trước 24 tiếng (`trip.status = OPEN`, tài xế chưa hề bấm Bắt đầu), Stepper đã tô sáng icon ô tô **`Đang đón`** và hiện **`Bước 3/4`** — gây hiểu nhầm nghiêm trọng rằng tài xế đang chạy tới đón ngay lúc đó!
- **Đề xuất sửa:** Khi `isFrozen && !isEnRoute`, giữ `completedUpTo = 1`, `currentIdx = -1` (hoặc thêm trạng thái chờ xuất phát, hiển thị `Bước 2/4 — Đã chốt giờ`, icon `Đang đón` để `UPCOMING` màu xám cho tới khi `trip.status === 'IN_PROGRESS'`).

---

### 3.7. [TRUNG BÌNH — LỖI THẤY TRỰC TIẾP TRÊN ẢNH 2] Tên tài xế dính hậu tố `Phạm Minh Đức (T...` & Fallback SĐT giả ở Backend
- **Vị trí:** [live-tracking.tsx L282](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/live-tracking.tsx#L282) và [trips.service.ts L1662](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts#L1662).
- **Bằng chứng trên ảnh chụp:** Thẻ *"Tài xế & Phương tiện"* hiển thị `Phạm Minh Đức (T...` bị cắt cụt vì chuỗi gốc có hậu tố role `(Tài xế)` nhưng không qua hàm sanitize như các màn hình khác (`cleanDisplayName`).
- **Thêm lỗ hổng ở Backend (`L1662`):** Nếu tài xế chưa có SĐT, Backend trả cứng số giả `'0905111222'` thay vì `null`, khiến hành khách bấm gọi nhầm vào một số điện thoại không tồn tại / của người lạ!
- **Đề xuất sửa:** Chuẩn hoá `cleanDisplayName(driverUser?.fullname)` (xoá `(Tài xế)` / `(Hành khách)`), và sửa `trips.service.ts` L1662 trả `null` thay vì `'0905111222'`.

---

### 3.8. [TRUNG BÌNH — THIẾU TÍCH HỢP TRẠM XĂNG & TIMEZONE] Thẻ `PassengerLiveTrackingWidget` chưa dẫn đường ra Trạm Xăng & lệch múi giờ `formatClockHHMM`
- **Vị trí:** [PassengerLiveTrackingWidget.tsx L55–L59](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/PassengerLiveTrackingWidget.tsx#L55-L59), [L289–L300](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/PassengerLiveTrackingWidget.tsx#L289-L300).
- **Vấn đề:**
  1. **Thiếu hỗ trợ điểm hẹn Trạm Xăng lúc gấp (`EN_ROUTE`):** Khi xe sắp đến (`APPROACHING` / `ARRIVED`), Thẻ 1 chỉ hiện dòng chung chung *"Vui lòng chuẩn bị sẵn sàng tại điểm đón"*, buộc hành khách phải cuộn xuống tận Thẻ 4 mới thấy tên Trạm xăng, và **không có nút "Chỉ đường ra Trạm xăng"** (mở Google Maps / Apple Maps tới toạ độ `myPickupStop.lat, lng`).
  2. **Lệch chuẩn Timezone:** `live-tracking.tsx` ép chuẩn `Asia/Ho_Chi_Minh` (`parseVNParts`), nhưng `PassengerLiveTrackingWidget` dùng `date.getHours()` theo múi giờ cục bộ thiết bị — nếu máy/giả lập đặt múi giờ khác UTC+7 thì giờ dự kiến đón ở Thẻ 1 lệch với khung giờ ở Thẻ 4.
- **Đề xuất sửa:** Dùng chung 1 utility `formatVNTimeHHMM(isoOrDate)` cho toàn app; truyền `pickupMeetingPoint` (tên Trạm xăng + toạ độ + `isEnRoute`) vào `PassengerLiveTrackingWidget` để hiện rõ tên điểm hẹn và nút **"Chỉ đường ra điểm hẹn"** khi `pickupMode === 'EN_ROUTE'`.

---

### 3.9. [TRUNG BÌNH — KỸ THUẬT SOCKET] Token JWT cũ bị đóng băng khi reconnect & Rò rỉ subscribe dùng chung `Map<tripId>`
- **Vị trí:** [trackingSocket.ts L91–L127](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/trackingSocket.ts#L91-L127), [L180–L185](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/trackingSocket.ts#L180-L185).
- **Vấn đề:**
  1. **Stale JWT on Reconnect (`L120–L122`):** `io()` nhận tĩnh `auth: { token }`. Khi chuyến đi dài 3–5 tiếng và Access Token hết hạn được refresh ngầm trong `useAuthStore`, lần reconnect tự động của Socket.IO vẫn gửi **token cũ đã hết hạn** $\Rightarrow$ Backend từ chối handshake, rớt vĩnh viễn về HTTP polling.
  2. **Ref-count bị thiếu trên `activeSubscriptions` (`L91`, `L180`):** Nếu 2 màn hình/component cùng theo dõi 1 `tripId` (vd. màn hình danh sách chuyến và màn hình `live-tracking` trong lúc transition), khi màn hình cũ unmount gọi `unsubscribeTrip(tripId)` sẽ xoá luôn đăng ký phòng của màn hình đang mở.
  3. **Thiếu cảnh báo `trip:delayed` từ tài xế:** Liên đới với Lỗi 3.6 của Artifact 4 (nút *"Báo trễ"* bên Driver đang là nút giả), phía Hành khách cũng chưa có listener `trip:delayed` hay banner cảnh báo khi tài xế gặp kẹt xe/sự cố.
- **Đề xuất sửa:** Đổi sang dynamic auth callback `auth: (cb) => cb({ token: useAuthStore.getState().accessToken })`; thêm bộ đếm tham chiếu (`refCount`) cho mỗi `(tripId, bookingId)`; lắng nghe thêm sự kiện `trip:delayed` để hiển thị banner cam kèm thời gian trễ mới.

---

### 3.10. [ĐÃ CHỐT — GIỮ NGUYÊN PRIVACY-FIRST] Không nhúng Mini-Map trên màn hình Hành khách
- **Quyết định:** Không bổ sung Mini-Map vào [live-tracking.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/live-tracking.tsx) để giữ giao diện nhẹ, tập trung vào ETA & thanh tiến trình 2 giai đoạn và đảm bảo tối đa quyền riêng tư cho tất cả hành khách đi ghép.
- Thay vào đó, với hành khách đón/trả dọc tuyến tại **Trạm Xăng (`EN_ROUTE`)**, bổ sung **nút mở Google Maps / Apple Maps chỉ đường ra Trạm xăng** ngay trên Thẻ 1 (Mục 3.8) để khách tự đi ra điểm hẹn chuẩn xác mà không cần tải SDK bản đồ nặng trong màn hình theo dõi.

---

## 4. Báo Cáo Hoàn Thành Triển Khai & Kiểm Chứng (✅ 100% Done)

| Trạng thái | Mức ưu tiên | Hạng mục đã hoàn thành | File đã chỉnh sửa |
| :---: | :---: | :--- | :--- |
| **✅ Xong** | **P0 (Bắt buộc)** | **1. Khoá bảo mật `trip:subscribe` & `trip:unsubscribe`:** Xác thực quyền sở hữu `tripId` / `bookingId` trên DB trước khi `join` phòng; tự động rời sạch phòng `passenger:booking:{id}` khi unsubscribe. | [tracking.gateway.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/tracking.gateway.ts) |
| **✅ Xong** | **P0 (Bắt buộc)** | **2. Chặn rò rỉ `currentLeg.polyline` của khách khác & xoá SĐT giả:** Chỉ trả `currentLeg` cho Passenger khi `targetStopId` thuộc chính `myBooking`; trả `null` thay cho `'0905111222'`. | [trips.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts) |
| **✅ Xong** | **P0 (Bắt buộc)** | **3. Sửa triệt để lỗi `%` kẹt ở `5%`:** Thống nhất nguồn khoảng cách đường bộ giữa Socket & HTTP, bổ sung `computePlannedChainDistanceM` + `initTripBaselines` theo chuỗi trạm đã chốt, sửa tốc độ khởi tạo chặng theo vận tốc thực (không tụt về 15 km/h). | [realtime-eta.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/realtime-eta.service.ts), [trips.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts) |
| **✅ Xong** | **P1 (Quan trọng)** | **4. Nâng cấp theo dõi 2 giai đoạn liền mạch (Đón $\rightarrow$ Trả):** Đồng bộ Backend Socket + HTTP + Frontend để tiếp tục theo dõi ETA & thanh tiến trình chặng Điểm trả sau khi `PICKED_UP`, cảnh báo `APPROACHING` trước 5 phút (hỗ trợ Trạm xăng trả dọc tuyến), và nâng `BookingTimelineView` lên **5 bước** (`Đặt vé → Chốt giờ → Đang đón → Trên xe → Hoàn tất`). | [trips.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts), [realtime-eta.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/tracking/realtime-eta.service.ts), [useTripTrackingSocket.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/hooks/useTripTrackingSocket.ts), [PassengerLiveTrackingWidget.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/PassengerLiveTrackingWidget.tsx), [BookingTimelineView.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/BookingTimelineView.tsx) |
| **✅ Xong** | **P1 (Quan trọng)** | **5. Xử lý chuẩn trạng thái `PENDING` / `NO_SHOW` / `CANCELLED` & sửa lỗi Stepper `isFrozen`:** Chặn rò rỉ GPS ở Backend, ngắt Socket/Ticker & hiển thị thẻ trạng thái riêng rõ ràng ở Frontend; sửa Stepper hiển thị `Đã chốt giờ (2/5)` không tô nhầm *"Đang đón"* khi xe chưa khởi hành. | [trips.service.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips.service.ts), [live-tracking.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/live-tracking.tsx), [PassengerLiveTrackingWidget.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/PassengerLiveTrackingWidget.tsx), [BookingTimelineView.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/BookingTimelineView.tsx) |
| **✅ Xong** | **P1 (Quan trọng)** | **6. Làm sạch tên tài xế, chuẩn hoá Timezone VN & nút Chỉ đường ra Trạm Xăng:** Áp dụng `sanitizePersonName` (hết lỗi tên bị cắt hậu tố), dùng chung `formatVNClockHHMM` (`Asia/Ho_Chi_Minh`), và bổ sung nút **"Chỉ đường ra Trạm xăng đón xe"** ngay trên Thẻ 1 khi `pickupMode === 'EN_ROUTE'`. | [enRouteHelper.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/utils/enRouteHelper.ts), [live-tracking.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/app/(passenger)/trips/live-tracking.tsx), [PassengerLiveTrackingWidget.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/PassengerLiveTrackingWidget.tsx) |
| **✅ Xong** | **P2 (Mở rộng)** | **7. Socket Dynamic JWT + RefCount + Banner Báo trễ (`trip:delayed`):** Tự động lấy JWT mới nhất mỗi lần reconnect (`auth: (cb) => ...`), thêm `refCount` chống huỷ nhầm phòng, và hiển thị ngay banner cam cảnh báo khi tài xế gửi báo trễ từ màn hình Driver. *(Không thêm Mini-Map theo đúng quyết định đã chốt.)* | [trackingSocket.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/services/trackingSocket.ts), [useTripTrackingSocket.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/hooks/useTripTrackingSocket.ts), [PassengerLiveTrackingWidget.tsx](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/components/trip/PassengerLiveTrackingWidget.tsx) |

### Kết quả Kiểm thử & Xác minh Tự động
- **Backend Build & Unit Tests:** `npx tsc -p tsconfig.build.json --noEmit && npm run build` (**0 lỗi**); `13/13` file test (**`160/160` passed**) bao gồm kiểm thử bảo mật `trip:subscribe`, chặn rò rỉ `currentLeg`, sửa lỗi `5%` progress, và theo dõi 2 giai đoạn trong [artifact4-5-live-execution.spec.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/artifact4-5-live-execution.spec.ts) & [trips-tracking-flow.spec.ts](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend/src/trips/trips-tracking-flow.spec.ts).
- **Frontend Typecheck & Tests:** `npx tsc --noEmit` (**0 lỗi**); **`34/34` passed** trong [artifact4-5-live-execution.test.mjs](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/tests/artifact4-5-live-execution.test.mjs), [en-route-helper.test.mjs](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/tests/en-route-helper.test.mjs) và [milestone3-challenger.test.mjs](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend/src/tests/milestone3-challenger.test.mjs).
