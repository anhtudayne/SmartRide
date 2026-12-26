# PHỤ LỤC K. HƯỚNG DẪN CÀI ĐẶT VÀ SỬ DỤNG

Phụ lục này cung cấp yêu cầu môi trường, quy trình cài đặt đầy đủ từ kho mã nguồn GitHub, danh sách tài khoản dùng thử dành cho hội đồng đánh giá và hướng dẫn thao tác các chức năng cốt lõi của hệ thống **SmartRide** theo từng vai trò người dùng.

---

## K.1. YÊU CẦU VỀ MÔI TRƯỜNG VÀ CẤU HÌNH

### K.1.1. Yêu cầu phần mềm và công cụ

**Bảng K.1. Yêu cầu môi trường cài đặt hệ thống SmartRide**

| Thành phần | Phiên bản khuyến nghị | Mục đích sử dụng |
| --- | --- | --- |
| Hệ điều hành | macOS 14+, Windows 11 hoặc Ubuntu 22.04+ | Môi trường phát triển và chạy máy chủ cục bộ |
| Node.js & npm | Node.js `v22.x` hoặc `v24.x`; npm `>= 10.x` | Chạy Backend NestJS, Frontend Expo và Admin Web |
| PostgreSQL & PostGIS | PostgreSQL `16`–`17` kèm mở rộng **PostGIS `3.x`** | Lưu trữ dữ liệu quan hệ và truy vấn không gian địa lý |
| Redis | Redis `7.x` | Lưu đệm ma trận định tuyến, khóa phân tán và hàng đợi BullMQ |
| Git | Git `>= 2.40` | Tải mã nguồn từ repository |
| Docker Desktop *(tùy chọn)* | Docker `>= 24.x` | Khởi chạy nhanh PostGIS và Redis mà không cần cài thủ công |
| Công cụ chạy Mobile | Xcode 15+ (iOS Simulator / iPhone) hoặc Android Studio (Emulator / Android) | Chạy ứng dụng di động React Native (Expo Development Build) |
| Trình duyệt web | Chrome / Edge / Safari phiên bản mới nhất | Truy cập trang quản trị Admin Web và tài liệu API Swagger |

### K.1.2. Các biến môi trường cần thiết

Các khóa bí mật không được lưu trong kho mã nguồn. Trước khi khởi chạy, người cài đặt sao chép tệp mẫu và điền giá trị tương ứng như Bảng K.2.

**Bảng K.2. Danh mục biến môi trường chính**

| Phân hệ | Tệp cấu hình | Biến môi trường chính | Ghi chú |
| --- | --- | --- | --- |
| Backend | `backend/smart-ride-backend/.env` *(sao chép từ `.env.example`)* | `PORT`, `DATABASE_URL`, `REDIS_HOST`, `REDIS_PORT`, `JWT_SECRET`, `VIETMAP_API_KEY`, `VIETMAP_TILEMAP_KEY`, `MAPBOX_ACCESS_TOKEN`, `MATRIX_PROVIDER=vietmap`, `ROUTE_PROVIDER=vietmap`, `GEO_PROVIDER=vietmap` | Bắt buộc có `DATABASE_URL` và `JWT_SECRET`; các khóa `PAYOS_*`, `CLOUDINARY_*`, `SMTP_*` là tùy chọn để bật thanh toán VietQR thật, tải ảnh đám mây và gửi email OTP |
| Mobile App | `frontend/.env` *(sao chép từ `.env.example`)* | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WS_URL`, `EXPO_PUBLIC_VIETMAP_TILEMAP_KEY`, `EXPO_PUBLIC_VIETMAP_API_KEY` | Khi chạy trên điện thoại thật cùng mạng Wi-Fi, thay `localhost` bằng địa chỉ IP LAN của máy chạy Backend (hỗ trợ lệnh `npm run update-ip` trên macOS) |
| Admin Web | `admin-web/src/api.ts` | Mặc định kết nối `http://localhost:3000/api` | Chạy trên cổng `5173` của Vite Dev Server |

---

## K.2. CÁC BƯỚC CÀI ĐẶT VÀ KHỞI CHẠY TỪ REPOSITORY

> **Truy cập nhanh bản Staging (không cần cài đặt cục bộ):** Hội đồng có thể kiểm tra trực tiếp máy chủ Backend API staging công khai tại `https://smartride-backend-staging.onrender.com/api/docs`, trạng thái hoạt động tại `https://smartride-backend-staging.onrender.com/api/health`, trang quản trị Admin Web tại `https://smart-ride-admin-web.onrender.com` và cài đặt nhanh ứng dụng Android qua tệp APK ở Mục **K.5**. Để chạy đầy đủ toàn bộ hệ thống trên máy cục bộ từ repository, thực hiện lần lượt các bước sau.

### Bước 1. Tải mã nguồn từ GitHub

```bash
git clone https://github.com/anhtudayne/SmartRide.git
cd SmartRide
```

### Bước 2. Khởi chạy PostgreSQL (kèm PostGIS) và Redis

**Cách A — Chạy nhanh bằng Docker (khuyên dùng cho mọi hệ điều hành):**

```bash
# Khởi chạy PostgreSQL 17 kèm mở rộng PostGIS 3.5
docker run -d --name smartride-postgis \
  -e POSTGRES_USER=smartride \
  -e POSTGRES_PASSWORD=smartride \
  -e POSTGRES_DB=smartride \
  -p 5432:5432 \
  postgis/postgis:17-3.5

# Khởi chạy Redis 7
docker run -d --name smartride-redis \
  -p 6379:6379 \
  redis:7-alpine
```

**Cách B — Dùng dịch vụ cài sẵn trên macOS (Homebrew):**

```bash
brew services start postgresql@17
brew services start redis
redis-cli -h localhost ping   # Kết quả trả về PONG là sẵn sàng
```

### Bước 3. Cài đặt, khởi tạo dữ liệu và chạy Backend (cổng `3000`)

```bash
cd backend/smart-ride-backend
cp .env.example .env
# Mở tệp .env điền DATABASE_URL, JWT_SECRET và khóa API bản đồ (nếu có)

npm install
npx prisma generate
npx prisma migrate deploy     # Tạo toàn bộ bảng, mở rộng PostGIS và chỉ mục GiST
npx prisma db seed            # Nạp tài khoản mẫu 3 vai trò, tuyến đường và chuyến xe mẫu
npm run dev                   # Khởi chạy máy chủ tại http://localhost:3000/api
```

Kiểm chứng máy chủ đã sẵn sàng:
- Endpoint kiểm tra sức khỏe: `http://localhost:3000/api/health`
- Tài liệu API tương tác (Swagger UI): `http://localhost:3000/api/docs`
- Trình xem dữ liệu trực quan *(tùy chọn)*: `npx prisma studio` tại `http://localhost:5555`

### Bước 4. Cài đặt và chạy Trang quản trị Admin Web (cổng `5173`)

Mở cửa sổ Terminal thứ hai tại thư mục gốc `SmartRide`:

```bash
cd admin-web
npm install
npm run dev                   # Truy cập trình duyệt tại http://localhost:5173
```

### Bước 5. Cài đặt và chạy Ứng dụng di động Mobile App (Expo / React Native)

Mở cửa sổ Terminal thứ ba tại thư mục gốc `SmartRide`:

```bash
cd frontend
cp .env.example .env
# Cập nhật EXPO_PUBLIC_API_URL, EXPO_PUBLIC_WS_URL và khóa VietMap trong .env

npm install
```

- **Chạy trên máy ảo iOS Simulator (macOS) hoặc Android Emulator:**
  ```bash
  npx expo start -c
  # Nhấn phím 'i' để mở iOS Simulator hoặc phím 'a' để mở Android Emulator
  ```
- **Chạy trên thiết bị iPhone thật (Expo Development Build):**
  Đảm bảo máy tính và điện thoại kết nối chung mạng Wi-Fi (không bị cách ly client), bật *Developer Mode* trên iPhone và chạy:
  ```bash
  npm run update-ip                 # Tự động cập nhật IP LAN hiện tại vào frontend/.env
  npx expo run:ios --device         # Lần đầu cài đặt lên thiết bị
  # Các lần chạy sau khi đã cài app trên máy:
  npx expo start --dev-client -c
  ```

### Bước 6. Chạy các bộ kiểm thử tự động *(tùy chọn kiểm chứng)*

```bash
# 1. Kiểm thử đơn vị và độ phủ Backend (Vitest)
cd backend/smart-ride-backend && npm test

# 2. Kiểm thử nghiệp vụ và hợp đồng giao diện Frontend
cd frontend && node --test src/tests/artifact4-5-live-execution.test.mjs src/tests/en-route-helper.test.mjs src/tests/milestone3-challenger.test.mjs

# 3. Kiểm thử API tự động (Postman/Newman) và E2E Admin Web (Playwright)
cd auto-testing && npm install && npm run test:api && npm run test:e2e
```

---

## K.3. TÀI KHOẢN DÙNG THỬ CHO HỘI ĐỒNG

Sau khi thực thi lệnh `npx prisma db seed`, hệ thống tạo sẵn đầy đủ bộ tài khoản cho cả ba vai trò kèm dữ liệu chuyến đi và đặt chỗ mẫu (Bảng K.3).

**Bảng K.3. Danh sách tài khoản dùng thử của hệ thống SmartRide**

| Vai trò | Họ và tên | Số điện thoại / Email đăng nhập | Mật khẩu | Ghi chú dữ liệu mẫu đi kèm |
| --- | --- | --- | --- | --- |
| Quản trị viên (Admin) | Admin Hệ Thống | `0900000001` / `admin@smartride.vn` | `password123` | Toàn quyền truy cập Admin Web (`http://localhost:5173`) |
| Tài xế 1 | Phạm Minh Đức | `0904444444` | `password123` | Đã thẩm định; xe Toyota Innova Cross 7 chỗ (`76A-123.45`); tuyến Quảng Ngãi ↔ Đà Nẵng |
| Tài xế 2 | Võ Thị Hạnh | `0905555555` | `password123` | Đã thẩm định; xe Ford Transit Limousine 10 chỗ (`51B-678.90`); tuyến TP.HCM ↔ Đà Lạt |
| Tài xế 3 | Đặng Quốc Tuấn | `0906666666` | `password123` | Đã thẩm định; xe Toyota Vios G 4 chỗ (`59A-999.88`); tuyến TP.HCM ↔ Vũng Tàu |
| Hành khách 1 | Nguyễn Văn An | `0901111111` / `an.nguyen@email.com` | `password123` | Có sẵn vé đặt trước phục vụ theo dõi chuyến đi |
| Hành khách 2 | Đặng Thuỳ Trang | `0901234567` / `trang.dang@email.com` | `password123` | Có sẵn chuyến đã hoàn thành phục vụ kiểm tra đánh giá tài xế |
| Hành khách 3 | Trần Thị Bích | `0902222222` / `bich.tran@email.com` | `password123` | Tài khoản sạch phục vụ kiểm thử tìm chuyến và đặt vé mới |
| Hành khách 4 | Lê Hoàng Cường | `0903333333` / `cuong.le@email.com` | `password123` | Tài khoản sạch phục vụ kiểm thử ghép nhiều hành khách trên cùng chuyến |

---

## K.4. HƯỚNG DẪN SỬ DỤNG CÁC CHỨC NĂNG CHÍNH

Phần dưới đây mô tả trình tự thao tác chuẩn cho từng vai trò, đồng thời có thể dùng làm kịch bản kiểm thử đầu-cuối (end-to-end) để hội đồng kiểm chứng trọn vòng đời một chuyến xe ghép.

### K.4.1. Luồng Quản trị viên (Admin Web — `http://localhost:5173`)

1. **Đăng nhập:** Truy cập `http://localhost:5173`, đăng nhập bằng tài khoản `admin@smartride.vn` / `password123` (hoặc nhấn nút điền nhanh tài khoản mẫu ở môi trường phát triển).
2. **Thẩm định hồ sơ tài xế (F-02):** Chọn mục **Thẩm định hồ sơ** trên thanh điều hướng trái → Nhấn vào hồ sơ đang chờ duyệt (`PENDING`) → Phóng to kiểm tra ảnh giấy phép lái xe, giấy tờ đăng ký xe → Chọn **Phê duyệt** (tài xế được phép đăng chuyến ngay) hoặc **Từ chối** (bắt buộc nhập lý do gửi ngược về ứng dụng tài xế).
3. **Quản lý đối tác và người dùng (F-12):** Chọn mục **Đối tác Tài xế** để xem danh sách xe, số dư ví, mở modal tiếp nhận tài xế mới tại quầy hoặc nạp/điều chỉnh số dư ví; chọn mục **Người dùng** để tra cứu tài khoản.
4. **Theo dõi doanh thu và duyệt rút tiền (F-12):** Chọn mục **Giao dịch & Doanh thu** để lọc các khoản thanh toán ký quỹ và phí nền tảng; chọn mục **Yêu cầu Rút tiền** để duyệt/từ chối yêu cầu rút tiền của tài xế và bấm **Xuất file Bulk Transfer (CSV)** phục vụ chuyển khoản hàng loạt.

### K.4.2. Luồng Tài xế (Ứng dụng di động)

1. **Đăng nhập và quản lý hồ sơ:** Mở ứng dụng SmartRide → Đăng nhập bằng `0904444444` / `password123`. Nếu dùng tài khoản mới chưa là tài xế, vào mục **Hồ sơ** để nộp giấy tờ và thông tin phương tiện chờ quản trị viên duyệt.
2. **Đăng chuyến xe mới theo giờ đến đích (F-03):**
   - Nhấn nút **Đăng chuyến** ở thanh điều hướng dưới.
   - *Bước 1:* Chọn địa chỉ xuất phát, địa chỉ đích, ngày đi và **Giờ đến đích cam kết** (ví dụ `10:00`).
   - *Bước 2:* Chọn một trong các tuyến đường thực tế gợi ý từ VietMap (hiển thị rõ quãng đường, thời gian và tuyến cao tốc).
   - *Bước 3:* Điều chỉnh bán kính thời gian vùng đón và vùng trả (hiển thị trực quan đa giác Isochrone trên bản đồ), nhập số ghế mở bán, giá vé/ghế, chọn chính sách hành lý, tải ảnh xe và nhấn **Công bố chuyến đi**.
3. **Quản lý chuyến và thực hiện hành trình (F-07, F-09):**
   - Vào tab **Chuyến xe** → Mở chi tiết một chuyến đã có hành khách đặt để xem danh sách thứ tự điểm đón – trả 3 pha do hệ thống tự động sắp xếp và giờ xuất phát được tính lùi từ giờ đến đích.
   - Chọn **Bắt đầu chuyến** để vào màn hình vận hành **GPS thực tế** (`REAL` — 100% bám theo vị trí thiết bị thật), hoặc chọn nút **🧪 Test** để mở màn hình **Mô phỏng từng chặng** (`SIMULATOR` — hoàn toàn tách biệt với màn hình chạy thật, thuận tiện kiểm thử tại chỗ).
   - Ở màn hình Mô phỏng, xe xuất phát đúng tại điểm đầu tài xế đã đăng và vẽ chặng đầu tiên tới trạm kế tiếp. Bấm **Chạy trạm** trên thanh mô phỏng phía trên để xe di chuyển bám đường; khi tới trạm, xe tự dừng và mở bảng thao tác để tài xế chọn **Báo đã đến điểm hẹn**, **Xác nhận đã đón/trả khách**, **Khách vắng mặt (No-Show)**, **Báo trễ giờ** hoặc **SOS**.
   - Bấm biểu tượng danh sách trạm trên bảng điều khiển để mở popup kiểm tra toàn bộ thứ tự đón – trả 3 pha. Sau khi hoàn tất trạm cuối tại bến đích, nhấn **Kết thúc chuyến** để xem bảng kê quyết toán 3 dòng (*Tổng tiền vé / Phí nền tảng −10% / Thực nhận về ví*).
4. **Ví tài xế và rút tiền (F-12):** Vào tab **Ví** để xem biến động doanh thu từng chuyến, nạp tiền qua VietQR, liên kết tài khoản ngân hàng và gửi yêu cầu rút tiền sang Admin Web.

### K.4.3. Luồng Hành khách (Ứng dụng di động)

1. **Tìm kiếm chuyến đi và chọn hình thức đón – trả (F-04, F-05):**
   - Đăng nhập bằng `0902222222` / `password123` → Tại **Trang chủ**, nhập địa chỉ đón, địa chỉ trả, ngày đi và số ghế → Nhấn **Tìm chuyến**.
   - Quan sát danh sách chuyến phù hợp kèm nhãn gợi ý (*Phù hợp nhất*, *Đón tận nơi* hoặc *Đón dọc tuyến*). Nếu điểm đón/trả nằm ngoài vùng tận nơi nhưng trong hành lang 20 km dọc trục chính, hệ thống tự động hiển thị tên, địa chỉ **Trạm xăng điểm hẹn gần nhất** và quãng đường hành khách cần tự di chuyển.
2. **So sánh, đặt chỗ và thanh toán VietQR (F-06):**
   - Chọn một chuyến để xem chi tiết hành trình, ảnh thực tế xe, chính sách hành lý và hồ sơ công khai kèm đánh giá của tài xế.
   - Nhấn **Đặt ngay** → Hệ thống xác nhận giữ chỗ tức thì trong 10 phút và mở mã **VietQR** (hỗ trợ lưu mã hoặc mở ứng dụng ngân hàng; ở môi trường phát triển có nút xác nhận thanh toán thử nghiệm để kiểm tra nhanh luồng).
3. **Liên hệ, hủy vé và theo dõi chuyến đi hai giai đoạn (F-08, F-10):**
   - Vào tab **Chuyến đi của tôi** để xem khung giờ đón dự kiến hoặc giờ đón chính thức sau mốc chốt lịch 24 giờ, mở **Nhắn tin nhanh** hoặc gọi điện trực tiếp với tài xế, hoặc thử chức năng **Hủy vé** (hệ thống hiển thị rõ mức hoàn 100% nếu trước mốc chốt lịch 24 giờ và 0% sau mốc chốt lịch).
   - Khi tài xế bắt đầu chuyến (chạy song song trên thiết bị/mô phỏng), nhấn **Theo dõi chuyến đi** để quan sát thanh tiến độ **giai đoạn 1** (đang đến đón, kèm nút chỉ đường ra trạm xăng nếu đón dọc tuyến) tự động chuyển sang **giai đoạn 2** (đang trên xe về điểm trả) cùng thời gian dự kiến còn lại (ETA) và thông báo nếu tài xế báo trễ.
4. **Đánh giá sau chuyến đi (F-11):** Khi tài xế kết thúc chuyến, mở mục vé đã hoàn thành → Chọn **Đánh giá tài xế**, chấm điểm sao và gửi nhận xét để hệ thống cập nhật điểm uy tín công khai của tài xế.

### K.4.4. Xử lý một số sự cố thường gặp khi cài đặt

**Bảng K.4. Bảng khắc phục sự cố thường gặp**

| Sự cố | Nguyên nhân thường gặp | Cách khắc phục |
| --- | --- | --- |
| Điện thoại thật không kết nối được Backend (`Network Error`) | Điện thoại và máy tính khác mạng Wi-Fi, hoặc `frontend/.env` còn dùng `localhost` / IP LAN cũ | Kết nối chung mạng Wi-Fi nội bộ (không dùng mạng Guest bị cô lập), chạy `npm run update-ip` trong thư mục `frontend` và khởi động lại Metro (`npx expo start --dev-client -c`) |
| Lỗi `type "geography" does not exist` khi migrate | PostgreSQL cục bộ chưa cài đặt gói mở rộng PostGIS | Cài PostGIS hoặc chạy container `postgis/postgis:17-3.5` theo Bước 2, sau đó chạy lại `npx prisma migrate deploy` |
| Backend báo lỗi kết nối Redis (`ECONNREFUSED 127.0.0.1:6379`) | Dịch vụ Redis chưa được khởi động | Chạy `brew services start redis` hoặc khởi chạy container `redis:7-alpine`, kiểm tra bằng `redis-cli ping` |
| Cổng `3000` hoặc `5173` đã bị chiếm | Có tiến trình Node.js cũ còn chạy nền | Kiểm tra và dừng tiến trình chiếm cổng (`lsof -i :3000`) hoặc đổi biến `PORT` trong `.env` |

---

## K.5. HƯỚNG DẪN CÀI ĐẶT VÀ SỬ DỤNG ỨNG DỤNG QUA TỆP APK (ANDROID)

Nhằm giúp hội đồng đánh giá và người dùng thử nghiệm trực tiếp ứng dụng di động **SmartRide** trên điện thoại Android mà không cần cài đặt môi trường lập trình hay khởi chạy máy chủ cục bộ, nhóm đã đóng gói sẵn bản cài đặt độc lập (**Release APK**) kết nối trực tiếp tới môi trường Staging trực tuyến.

### K.5.1. Thông tin gói cài đặt và liên kết tải về

**Bảng K.5. Thông tin bản cài đặt SmartRide APK (Android)**

| Hạng mục | Thông tin chi tiết |
| --- | --- |
| Tên tệp cài đặt | `SmartRide-v1.0.0.apk` |
| Liên kết tải xuống (Google Drive công khai) | https://drive.google.com/file/d/1-9ToxOMdZlgefo3okMA_h82jlBBFrMxF/view?usp=sharing |
| Dung lượng tệp | `80,3 MB` (kiến trúc `arm64-v8a`, đã tối ưu Hermes JS Engine) |
| Yêu cầu thiết bị | Điện thoại Android `7.0` trở lên (API `24+`), có kết nối Internet (Wi-Fi hoặc 4G/5G) |
| Máy chủ Backend tích hợp sẵn | `https://smartride-backend-staging.onrender.com/api` (REST API & Socket.IO) |
| Cổng Quản trị đi kèm (Trình duyệt) | `https://smart-ride-admin-web.onrender.com` |

### K.5.2. Các bước cài đặt tệp APK trên điện thoại Android

1. **Bước 1 — Tải tệp APK:** Mở liên kết Google Drive ở Bảng K.5 trên trình duyệt điện thoại Android và nhấn nút **Tải xuống**. Nếu Google Drive hiển thị thông báo *"Không thể quét virus tệp này"* do dung lượng lớn hơn 25 MB, nhấn **Vẫn tải xuống (Download anyway)**.
2. **Bước 2 — Mở tệp vừa tải:** Nhấn trực tiếp vào tệp `SmartRide-v1.0.0.apk` trên thanh thông báo tải xuống hoặc trong ứng dụng **Tệp của bạn / Downloads**.
3. **Bước 3 — Cấp quyền cài đặt từ nguồn không xác định:** Nếu hệ điều hành Android yêu cầu cấp quyền lần đầu, nhấn **Cài đặt (Settings)** → bật **Cho phép từ nguồn này (Allow from this source)** cho trình duyệt/trình quản lý tệp → quay lại và nhấn **Cài đặt (Install)**.
4. **Bước 4 — Xác nhận qua Google Play Protect *(nếu hiển thị)*:** Do tệp APK phát hành phục vụ kiểm thử nội bộ (chưa phân phối qua CH Play), một số máy có thể hiện cảnh báo Google Play Protect. Nhấn **Chi tiết khác (More details)** → chọn **Vẫn cài đặt (Install anyway)**.
5. **Bước 5 — Mở ứng dụng và cấp quyền cần thiết:** Sau khi cài đặt hoàn tất, nhấn **Mở (Open)** để khởi chạy ứng dụng **SmartRide**. Khi ứng dụng yêu cầu, chọn **Cho phép** đối với quyền **Vị trí (Location)** (phục vụ định vị điểm đón/trả và theo dõi chuyến đi) và quyền **Ảnh/Camera** (phục vụ tải ảnh xe hoặc lưu mã VietQR).

### K.5.3. Hướng dẫn đăng nhập và sử dụng nhanh bản APK

1. **Lưu ý khởi động máy chủ Staging (Cold Start):** Do Backend Staging chạy trên gói miễn phí Render Free (tự tạm nghỉ sau 15 phút không có truy cập), thao tác đầu tiên (như đăng nhập) có thể mất khoảng **30–50 giây** để máy chủ khởi động lại (ứng dụng đã cấu hình thời gian chờ `60 giây` để tự đợi). Để phản hồi tức thì ngay từ lần đầu, có thể mở nhanh liên kết `https://smartride-backend-staging.onrender.com/api/health` trên trình duyệt trước khi mở ứng dụng; khi màn hình trả về `{"status":"ok","db":"ok"}` là hệ thống đã sẵn sàng.
2. **Đăng nhập bằng tài khoản dùng thử:** Sử dụng bộ tài khoản mẫu cho 3 vai trò (Hành khách, Tài xế, Quản trị viên) đã liệt kê chi tiết tại **Bảng K.3** *(môi trường Staging chỉ chứa dữ liệu mẫu từ `seed.ts`, không chứa dữ liệu cá nhân thật)*. Với vai trò Quản trị viên, truy cập song song trên trình duyệt tại `https://smart-ride-admin-web.onrender.com`.
3. **Trải nghiệm các chức năng cốt lõi:** Thực hiện đăng chuyến theo giờ đến đích, tìm kiếm và đặt chỗ thanh toán VietQR, theo dõi tiến độ chuyến đi hai giai đoạn và đánh giá tài xế theo đúng kịch bản tại Mục **K.4.2** và **K.4.3**. Khi kiểm thử vận hành chuyến tại chỗ không cần di chuyển thực tế, tài xế có thể chọn chế độ **Mô phỏng (🧪 Test)** ngay trên màn hình chi tiết chuyến đi.
4. **Cập nhật phiên bản mới:** Khi có bản APK mới hơn, chỉ cần tải tệp mới và cài đặt đè trực tiếp lên ứng dụng hiện có mà không cần gỡ cài đặt trước.
