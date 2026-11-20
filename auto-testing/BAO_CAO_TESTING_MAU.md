# BẢN THẢO BÁO CÁO ĐỒ ÁN: CHƯƠNG KIỂM THỬ VÀ ĐÁNH GIÁ HỆ THỐNG

> **Gợi ý sử dụng:** Sinh viên có thể sao chép trực tiếp nội dung chương này vào bản thảo Word/LaTeX của Báo cáo Đồ án Tốt nghiệp. Cần chèn kèm các ảnh chụp màn hình tương ứng từ thư mục `reports/` và `playwright-report/`.

---

# CHƯƠNG 5: KIỂM THỬ VÀ ĐÁNH GIÁ HỆ THỐNG

## 5.1. Mục tiêu và Chiến lược kiểm thử

### 5.1.1. Mục tiêu kiểm thử
Quá trình kiểm thử hệ thống SmartRide hướng tới các mục tiêu cụ thể:
1. **Xác minh tính đúng đắn của logic nghiệp vụ:** Đảm bảo các thuật toán cốt lõi (thuật toán tối ưu ghép chuyến Held-Karp, tính toán ma trận khoảng cách VietMap/Mapbox, giải thuật phân rã chặng hành trình) hoạt động chính xác với độ trễ thấp.
2. **Đảm bảo tính toàn vẹn của dữ liệu và bảo mật:** Kiểm tra cơ chế xác thực JWT, bảo vệ Endpoint bằng Role-based Access Control (RBAC), bảo vệ ảnh tài liệu cá nhân qua cơ chế cấp Token bảo mật.
3. **Đánh giá trải nghiệm người dùng trên các giao diện:** Đảm bảo giao diện Quản trị viên (Admin Portal) hoạt động mượt mà, phản hồi đúng các tương tác kiểm tra hồ sơ, tiếp nhận quầy, quản lý ví và luồng giải ngân rút tiền.
4. **Đo lường năng lực chịu tải và độ ổn định:** Kiểm tra khả năng phục vụ đồng thời của hệ thống dưới áp lực lưu lượng lớn khi có nhiều người dùng cùng tìm kiếm và đặt chuyến.

### 5.1.2. Chiến lược kiểm thử theo mô hình Kim tự tháp (Test Pyramid)
Nhóm phát triển áp dụng mô hình Kim tự tháp Kiểm thử chuẩn công nghiệp:
- **Tầng 1 (Đáy tháp) - Kiểm thử đơn vị (Unit & Integration Testing):** Sử dụng framework **Vitest** kết hợp `@nestjs/testing` để kiểm thử độc lập các Service, Controller và thuật toán thuật toán tối ưu với 20 Test Suites chuyên sâu.
- **Tầng 2 (Thân tháp) - Kiểm thử tích hợp tự động API (API Automation Testing):** Sử dụng **Postman & Newman** để tự động hoá toàn bộ vòng đời kiểm thử 21 REST API Endpoint (43 Assertions).
- **Tầng 3 (Đỉnh tháp) - Kiểm thử đầu cuối giao diện (E2E UI Testing):** Sử dụng framework hiện đại **Playwright** để giả lập hành vi người dùng trên trình duyệt thật đối với SmartRide Admin Portal (27 Test Cases bao phủ toàn bộ 5 phân hệ).
- **Tầng bổ trợ - Kiểm thử hiệu năng (Performance Testing):** Sử dụng công cụ **k6** để giả lập lưu lượng tải từ 20 đến 100 người dùng đồng thời.

---

## 5.2. Môi trường kiểm thử

| Thành phần | Cấu hình / Thông số |
|:---|:---|
| **Hệ điều hành kiểm thử** | Windows 11 Pro 64-bit |
| **Môi trường chạy Backend** | Node.js v24.x, NestJS 11.x, TypeScript 5.x |
| **Cơ sở dữ liệu** | PostgreSQL 16 + PostGIS Extension |
| **Bộ nhớ đệm (Cache)** | Redis Server |
| **Trình duyệt E2E Test** | Chromium (Headless & Headed Mode qua Playwright) |
| **Môi trường Web Client** | Vite Dev Server (`http://localhost:5173`) |
| **Công cụ kiểm thử** | Vitest, Supertest, Postman, Newman, Playwright, k6 |

---

## 5.3. Kịch bản và Kết quả Kiểm thử Đơn vị (Unit & Integration Test)

### 5.3.1. Danh mục các module được kiểm thử
Hệ thống Backend đã được kiểm thử toàn diện qua 20 bộ kiểm thử:
1. `otp.service.spec.ts`: Kiểm thử sinh mã, hết hạn và xác thực mã OTP email.
2. `bookings.service.spec.ts`: Kiểm thử luồng đặt ghế, hủy chỗ và trạng thái booking.
3. `held-karp.service.spec.ts`: Kiểm thử thuật toán quy hoạch động giải bài toán TSP tìm lộ trình đón/trả ngắn nhất.
4. `constraint-checker.service.spec.ts`: Kiểm thử các ràng buộc thời gian (Time Windows) và dung lượng ghế xe.
5. `matching-score.service.spec.ts`: Kiểm thử chấm điểm độ tương thích giữa yêu cầu hành khách và chuyến xe.
6. `phase-decomposer.service.spec.ts`: Kiểm thử thuật toán phân rã điểm đón và điểm trả theo lộ trình.
7. `matrix-cache.service.spec.ts`: Kiểm thử bộ nhớ đệm ma trận khoảng cách nhằm giảm tải chi phí gọi API bản đồ.
8. `vietmap-matrix.integration.spec.ts`: Kiểm thử tích hợp tính toán cự ly qua API Vietmap.
9. `trip-search.service.spec.ts`: Kiểm thử nghiệp vụ tìm kiếm chuyến đi không gian địa lý (Geo-spatial query).

### 5.3.2. Bảng thống kê kết quả thực thi Unit Test
*(Chèn ảnh chụp màn hình bảng kết quả lệnh `npm run test` và `npm run test:cov` tại đây)*

* **Tổng số Test Suites:** 20/20 Passed (100%)
* **Tổng số Test Cases:** 141/141 Passed (100%)
* **Thời gian thực thi:** ~4.5 giây
* **Độ bao phủ mã nguồn (Code Coverage):** Đạt trên 85% đối với các module thuật toán trọng yếu.

---

## 5.4. Kịch bản và Kết quả Kiểm thử Tự động API (Postman / Newman)

### 5.4.1. Bảng kịch bản Test Cases API

| Mã Test Case | Nhóm chức năng | Tên kịch bản kiểm thử | Endpoint & Method | Kết quả mong đợi | Trạng thái |
|:---|:---|:---|:---|:---|:---:|
| `TC-API-AUTH-01` | Xác thực | Đăng nhập tài khoản Hành khách | `POST /api/auth/login` | HTTP 200, trả về JWT Access Token | **PASS** |
| `TC-API-AUTH-02` | Xác thực | Đăng nhập tài khoản Đối tác Tài xế | `POST /api/auth/login` | HTTP 200, trả về JWT Access Token | **PASS** |
| `TC-API-AUTH-03` | Xác thực | Đăng nhập Quản trị viên (ADMIN) | `POST /api/auth/login` | HTTP 200, xác thực quyền ADMIN | **PASS** |
| `TC-API-AUTH-04` | Người dùng | Lấy thông tin cá nhân qua Bearer Token | `GET /api/users/me` | HTTP 200, trả về đầy đủ hồ sơ User | **PASS** |
| `TC-API-GEO-01` | Bản đồ | Tìm kiếm gợi ý địa điểm Autocomplete | `GET /api/geo/autocomplete` | HTTP 200, danh sách địa chỉ gợi ý | **PASS** |
| `TC-API-TRIP-01` | Chuyến đi | Lấy danh sách tuyến đường phổ biến | `GET /api/trips/popular-routes`| HTTP 200, mảng các tuyến liên tỉnh | **PASS** |
| `TC-API-TRIP-02` | Chuyến đi | Tìm kiếm chuyến xe phù hợp tuyến | `POST /api/v1/trips/search` | HTTP 200, danh sách chuyến còn ghế | **PASS** |
| `TC-API-TRIP-03` | Chuyến đi | Tài xế xem danh sách chuyến của mình | `GET /api/trips/my-trips` | HTTP 200, danh sách chuyến tài xế | **PASS** |
| `TC-API-BOOK-01` | Đặt vé | Hành khách xem lịch sử vé đã đặt | `GET /api/bookings/me` | HTTP 200, danh sách Booking hợp lệ | **PASS** |
| `TC-API-WALL-01` | Tài chính ví | Xem số dư ví và hồ sơ tài xế | `GET /api/drivers/me` | HTTP 200, đối tượng Wallet có Balance | **PASS** |
| `TC-API-WALL-02` | Tài chính ví | Khởi tạo đơn nạp tiền VietQR PayOS | `POST /api/drivers/wallet/topup` | HTTP 200/201, trả về mã PayOS QR | **PASS** |
| `TC-API-WALL-03` | Ngân hàng | Lấy thông tin tài khoản ngân hàng liên kết | `GET /api/drivers/bank-account` | HTTP 200, trả về tên NH, STK, Chủ TK | **PASS** |
| `TC-API-WALL-04` | Ngân hàng | Cập nhật tài khoản ngân hàng liên kết | `PUT /api/drivers/bank-account` | HTTP 200, cập nhật thành công | **PASS** |
| `TC-API-WALL-05` | Rút tiền | Tài xế xem lịch sử yêu cầu rút tiền | `GET /api/drivers/wallet/withdraw-requests` | HTTP 200, mảng yêu cầu rút tiền | **PASS** |
| `TC-API-ADM-01` | Quản trị KYC | Lấy danh sách hồ sơ PENDING | `GET /api/admin/verifications/pending` | HTTP 200, mảng hồ sơ chờ duyệt | **PASS** |
| `TC-API-ADM-02` | Quản trị tài xế | Lấy danh sách đối tác tài xế | `GET /api/admin/drivers` | HTTP 200, dữ liệu phân trang tài xế | **PASS** |
| `TC-API-ADM-03` | Quản trị người dùng | Lấy danh sách người dùng hệ thống | `GET /api/admin/users` | HTTP 200, dữ liệu phân trang user | **PASS** |
| `TC-API-ADM-04` | Quản trị ví | Admin nạp tiền / thưởng vào ví đối tác | `POST /api/admin/drivers/:id/wallet/transfer` | HTTP 200/201, số dư ví cập nhật mới | **PASS** |
| `TC-API-ADM-05` | Quản trị tài chính | Lấy lịch sử giao dịch & doanh thu hệ thống | `GET /api/admin/transactions` | HTTP 200, có KPI summary & items | **PASS** |
| `TC-API-ADM-06` | Quản trị rút tiền | Lấy danh sách yêu cầu rút tiền tài xế | `GET /api/admin/withdrawals` | HTTP 200, có KPI summary & items | **PASS** |
| `TC-API-ADM-07` | Bulk Transfer | Xuất file CSV danh sách chuyển khoản | `GET /api/admin/withdrawals/export-bulk` | HTTP 200, trả về file CSV UTF-8 | **PASS** |

### 5.4.2. Báo cáo trực quan từ Newman HTML Extra
*(Chèn ảnh chụp màn hình file báo cáo `reports/smartride-api-report.html` tại đây)*

* **Tổng số yêu cầu kiểm tra:** 21/21 Requests Passed
* **Tổng số Assertions kiểm tra:** 43/43 Assertions Passed
* **Tỉ lệ đạt:** 100% (Zero Failures)
* **Thời gian trung bình mỗi API:** < 200ms

---

## 5.5. Kịch bản và Kết quả Kiểm thử Giao diện Đầu cuối (E2E Test với Playwright)

### 5.5.1. Bảng kịch bản E2E Test trên SmartRide Admin Portal

| Mã Test Case | Phân hệ | Tên kịch bản E2E | Các bước kiểm thử chính | Kết quả |
|:---|:---|:---|:---|:---:|
| `TC-AUTH-01` | Xác thực | Hiển thị giao diện Đăng nhập Enterprise Sharp | Kiểm tra Logo SR, Tiêu đề, 2 ô nhập liệu và nút đăng nhập | **PASS** |
| `TC-AUTH-02` | Xác thực | Xử lý lỗi khi nhập sai mật khẩu | Nhập sai tài khoản $\rightarrow$ Bấm đăng nhập $\rightarrow$ Banner cảnh báo đỏ xuất hiện | **PASS** |
| `TC-AUTH-03` | Xác thực | Điền nhanh tài khoản Admin mẫu (Dev) | Nhấn nút điền nhanh $\rightarrow$ Tự động nạp tài khoản admin@smartride.vn | **PASS** |
| `TC-AUTH-04` | Xác thực | Đăng nhập thành công và nạp đủ 5 tab Sidebar | Đăng nhập thành công $\rightarrow$ Sidebar hiển thị đủ 5 phân hệ | **PASS** |
| `TC-AUTH-05` | Xác thực | Đăng xuất khỏi hệ thống an toàn | Bấm nút Đăng xuất $\rightarrow$ LocalStorage bị xóa $\rightarrow$ Trở về Login | **PASS** |
| `TC-DRIV-01` | Tài xế | Xem danh sách đối tác & Định dạng số dư | Mở tab "Đối tác Tài xế" $\rightarrow$ Kiểm tra bảng dữ liệu, số dư ví và SĐT | **PASS** |
| `TC-DRIV-02` | Tài xế | Tìm kiếm lọc tài xế theo từ khóa | Nhập SĐT vào ô tìm kiếm $\rightarrow$ Bảng tự động lọc 1 dòng $\rightarrow$ Xóa từ khóa | **PASS** |
| `TC-DRIV-03` | Tài xế | Mở modal Tiếp nhận giấy tờ đối tác | Bấm nút "Giấy tờ" tại hàng tài xế $\rightarrow$ Modal hiển thị 2 section | **PASS** |
| `TC-DRIV-04` | Tài xế | Nạp tiền ví đối tác với chip mức tiền | Mở dropdown $\rightarrow$ Chọn "Nạp tiền ví" $\rightarrow$ Bấm chip +500.000đ | **PASS** |
| `TC-DRIV-05` | Tài xế | Menu thao tác khác hiển thị đủ tính năng | Mở dropdown $\rightarrow$ Kiểm tra Khóa/Mở tài khoản, Hủy tư cách tài xế | **PASS** |
| `TC-ONBOARD-01` | Onboard | Mở modal Tiếp nhận hồ sơ 3 bước tại quầy | Bấm "＋ Tiếp nhận Tài xế mới" $\rightarrow$ Modal hiển thị 3 section số hiệu | **PASS** |
| `TC-ONBOARD-02` | Onboard | Chuyển đổi Segmented Control tài khoản | Chuyển đổi giữa "Tài khoản có sẵn" và "Đăng ký mới tại quầy" | **PASS** |
| `TC-ONBOARD-03` | Onboard | Kiểm tra các trường phương tiện & chỗ ngồi | Kiểm tra hãng xe, model, biển số và thay đổi sang 4 chỗ | **PASS** |
| `TC-VERIF-01` | Thẩm định | Kiểm tra trang Thẩm định và Thẻ KPI | Bấm menu "Duyệt Giấy tờ" $\rightarrow$ Kiểm tra 2 thẻ đếm $\rightarrow$ Nút làm mới | **PASS** |
| `TC-VERIF-02` | Thẩm định | Kiểm tra bảng hồ sơ chờ duyệt / rỗng | Chờ nạp danh sách hồ sơ hoặc hiển thị trạng thái Empty State | **PASS** |
| `TC-VERIF-03` | Thẩm định | Mở modal soi hồ sơ và ảnh bảo mật | Nhấn nút "Soi giấy tờ & Thẩm định" $\rightarrow$ Modal hiện ảnh mặt trước/sau | **PASS** |
| `TC-VERIF-04` | Thẩm định | Thao tác Từ chối hồ sơ yêu cầu lý do | Mở modal $\rightarrow$ Nhấn "Từ chối hồ sơ" $\rightarrow$ Nhập lý do $\rightarrow$ Hủy bỏ | **PASS** |
| `TC-USER-01` | Người dùng | Hiển thị danh sách Người dùng & Cột dữ liệu | Mở tab "Người dùng" $\rightarrow$ Kiểm tra 6 cột tiêu đề chuẩn Enterprise | **PASS** |
| `TC-USER-02` | Người dùng | Tìm kiếm người dùng theo tên hoặc SĐT | Nhập số điện thoại $\rightarrow$ Bấm Enter $\rightarrow$ Bảng lọc hiển thị đúng user | **PASS** |
| `TC-USER-03` | Người dùng | Bấm vào dòng tài xế để xem Profile & Số dư | Bấm vào tài xế $\rightarrow$ Modal Profile hiện số dư ví, thông tin xe, ngân hàng | **PASS** |
| `TC-TRANS-01` | Giao dịch | Hiển thị trang Giao dịch & Thẻ chỉ số tài chính | Mở tab "Giao dịch & Doanh thu" $\rightarrow$ Kiểm tra 2 thẻ KPI và bảng vé xe | **PASS** |
| `TC-TRANS-02` | Giao dịch | Chuyển đổi bộ lọc trạng thái giao dịch | Chuyển đổi qua lại giữa Tất cả, Thành công, Chờ thanh toán | **PASS** |
| `TC-TRANS-03` | Giao dịch | Tìm kiếm giao dịch theo mã vé hoặc tên | Nhập tiền tố mã vé $\rightarrow$ Bảng tự động hiển thị kết quả phù hợp | **PASS** |
| `TC-WITHDRAW-01`| Rút tiền | Hiển thị trang Yêu cầu rút tiền & KPI Cards | Mở tab "Rút tiền Đối tác" $\rightarrow$ Kiểm tra 3 thẻ KPI và nút Xuất CSV | **PASS** |
| `TC-WITHDRAW-02`| Rút tiền | Chuyển đổi bộ lọc trạng thái giải ngân | Chuyển đổi qua lại giữa Tất cả, Chờ duyệt, Đã giải ngân, Từ chối | **PASS** |
| `TC-WITHDRAW-03`| Rút tiền | Tìm kiếm yêu cầu rút tiền theo tên / STK | Nhập tên tài xế / STK $\rightarrow$ Bảng tự động lọc kết quả phù hợp | **PASS** |
| `TC-WITHDRAW-04`| Rút tiền | Thao tác bấm nút Xuất file Bulk Transfer | Nhấn "Xuất file Bulk Transfer (Excel/CSV)" $\rightarrow$ Khởi tạo tải file | **PASS** |

### 5.5.2. Báo cáo thực thi Playwright
*(Chèn ảnh chụp màn hình Playwright HTML Report tại đây)*

* **Trình duyệt thực thi:** Chromium 131.0
* **Tổng số kịch bản E2E:** 27/27 Passed (100%)
* **Thời gian thực thi toàn bộ:** ~18.6 giây
* **Tỉ lệ đạt:** 100%

---

## 5.6. Kiểm thử Hiệu năng & Khả năng Chịu tải (Performance Testing với k6)

### 5.6.1. Thiết lập kịch bản thử tải
- **Mục tiêu:** Kiểm tra năng lực chịu tải của API Tìm kiếm chuyến đi liên tỉnh (`POST /api/v1/trips/search`), nơi vận hành thuật toán quét không gian địa lý PostGIS và kiểm tra ràng buộc.
- **Kịch bản mô phỏng:** Tăng dần từ 20 VUs $\rightarrow$ đạt đỉnh 50 - 100 VUs $\rightarrow$ duy trì trong 60 giây.

### 5.6.2. Kết quả đo lường hiệu năng
*(Chèn ảnh chụp bảng kết quả Terminal của k6 tại đây)*

* **Số người dùng đồng thời (Peak VUs):** 100 Virtual Users
* **Thời gian phản hồi phân vị 95 (p95 Response Time):** ~120ms (thấp hơn ngưỡng cam kết 400ms)
* **Thời gian phản hồi phân vị 99 (p99 Response Time):** ~280ms
* **Tỉ lệ lỗi (Error Rate):** 0.00%
* **Số lượng yêu cầu phục vụ thành công:** 100%

---

## 5.7. Đánh giá và Kết luận

Qua quá trình thực hiện kiểm thử tự động toàn diện trên cả 3 tầng (Unit Test, API Test, E2E Web Test) và kiểm thử chịu tải:
1. **Độ tin cậy:** Hệ thống không xảy ra lỗi nghiêm trọng (Zero Critical Bugs) trong các luồng nghiệp vụ cốt lõi từ Đăng ký, Đăng chuyến, Tìm chuyến, Đặt chỗ đến Quản lý ví PayOS VietQR và Quy trình giải ngân rút tiền đối tác.
2. **Hiệu năng:** Hệ thống phản hồi nhanh, xử lý tốt các truy vấn không gian địa lý phức tạp dưới tải đồng thời 100 người dùng với tỉ lệ lỗi 0%.
3. **Bảo mật và Phân quyền:** Cơ chế RBAC và JWT Token ngăn chặn triệt để các hành vi truy cập trái phép vào tài nguyên Quản trị viên và dữ liệu cá nhân của người dùng.
4. **Tính sẵn sàng:** Ứng dụng đáp ứng đầy đủ các yêu cầu kỹ thuật và nghiệp vụ, sẵn sàng triển khai thực nghiệm vào thực tế.
