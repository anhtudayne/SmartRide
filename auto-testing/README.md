# 🧪 SmartRide — Hệ Thống Kiểm Thử Tự Động Toàn Diện (Automation Testing Suite)

Bộ kịch bản kiểm thử tự động phục vụ **Báo cáo Đồ án Tốt nghiệp & Kiểm thử Hệ thống SmartRide**, bao gồm 3 tầng kiểm thử chuẩn theo mô hình Kim tự tháp (Test Pyramid):

1. **API Automation Testing** (Postman & Newman + Báo cáo HTML Dashboard 21 Test Cases, 43 Assertions)
2. **Web E2E UI Testing** (Playwright cho SmartRide Admin Portal: 27 Test Cases bao phủ toàn bộ 5 phân hệ)
3. **Performance & Stress Testing** (k6 đo lường chịu tải và độ trễ thuật toán ghép chuyến)

---

## 📁 Cấu Trúc Thư Mục `auto-testing/`

```text
auto-testing/
├── package.json                   # Cấu hình dependency và các lệnh chạy kiểm thử
├── playwright.config.ts           # Cấu hình Playwright E2E runner (Chrome, Video, Screenshots)
├── tsconfig.json                  # Cấu hình TypeScript cho E2E test
├── e2e/                           # Bộ kịch bản E2E Test cho Web Admin (27 Test Cases - 100% Pass)
│   ├── admin-auth.spec.ts         # Kiểm thử Đăng nhập, Validation, Nạp 5 tab Sidebar, Logout
│   ├── admin-verifications.spec.ts# Kiểm thử Thẩm định hồ sơ, Soi ảnh bảo mật, Duyệt/Từ chối
│   ├── admin-drivers.spec.ts      # Kiểm thử Quản lý tài xế, Tìm kiếm, Nạp ví, Khóa/Mở, Hủy tư cách
│   ├── admin-onboard.spec.ts      # Kiểm thử Modal tiếp nhận 3 bước tại quầy
│   ├── admin-users.spec.ts        # Kiểm thử Danh sách người dùng, Tìm kiếm, Xem Profile & Ví tài xế
│   ├── admin-transactions.spec.ts # Kiểm thử Lịch sử giao dịch & Doanh thu, KPI Cards, Lọc & Tìm kiếm
│   └── admin-withdrawals.spec.ts  # Kiểm thử Yêu cầu rút tiền, KPI Cards, Bộ lọc, Xuất Bulk Transfer CSV
├── postman/                       # Bộ kịch bản API Automation Test (21 Requests, 43 Assertions)
│   ├── smartride-api.collection.json # Toàn bộ request API có assertion (Auth, Geo, Trip, Wallet, Bank, Withdraw, Admin)
│   ├── smartride-env.json         # Biến môi trường (baseUrl, tokens, sample IDs)
│   └── run-newman.js              # Script thực thi Newman và sinh báo cáo HTML trực quan
├── k6/                            # Bộ kịch bản Kiểm thử Hiệu năng & Chịu tải
│   ├── trip-search-stress.js      # Đo tải thuật toán tìm kiếm chuyến đi (20 - 100 VUs)
│   └── booking-engine-load.js     # Đo tải các luồng nghiệp vụ đặt chỗ
├── reports/                       # Thư mục lưu báo cáo HTML tự động sinh ra
└── BAO_CAO_TESTING_MAU.md         # Bản thảo chương Báo cáo Kiểm thử mẫu cho Đồ án
```

---

## ⚡ Hướng Dẫn Cài Đặt Ban Đầu

Mở Terminal tại thư mục `auto-testing`:

```bash
cd c:\C2\SmartRide\auto-testing
npm install
```

Cài đặt trình duyệt cho Playwright (chỉ chạy 1 lần):

```bash
npx playwright install chromium
```

---

## 🚀 Hướng Dẫn Chạy Từng Loại Kiểm Thử

### 1. Chạy API Automation Testing (Postman + Newman)

> **Điều kiện:** Đảm bảo Backend NestJS đang chạy tại `http://localhost:3000`.

Chạy lệnh:

```bash
npm run test:api
```

- **Kết quả:**
  - Terminal hiển thị bảng kết quả Pass/Fail của 21 API (43 assertions).
  - Tự động sinh báo cáo HTML Dashboard tại:
    `auto-testing/reports/smartride-api-report.html`
  - Bạn mở file HTML này bằng trình duyệt để xem biểu đồ tròn và chụp ảnh đưa vào đồ án.

---

### 2. Chạy Web E2E Testing (Playwright)

> **Điều kiện:** Đảm bảo `admin-web` đang chạy tại `http://localhost:5173` và Backend tại `http://localhost:3000`.

- **Chạy toàn bộ 27 test case ở chế độ ngầm (Headless):**

  ```bash
  npm run test:e2e
  ```

- **Chạy kiểm thử có giao diện trực quan (UI Runner - Cực đẹp khi demo):**

  ```bash
  npm run test:e2e:ui
  ```

- **Xem robot thao tác chậm rãi trực tiếp trên trình duyệt thật (Mỗi bước dừng 3s):**

  ```bash
  npm run test:e2e:slow
  ```

- **Chạy riêng phân hệ Rút tiền Đối tác & Bulk Transfer:**

  ```bash
  npm run test:e2e:withdrawals
  ```

- **Chạy riêng phân hệ Giao dịch & Doanh thu:**

  ```bash
  npm run test:e2e:transactions
  ```

- **Chạy riêng phân hệ Người dùng Hệ thống:**

  ```bash
  npm run test:e2e:users
  ```

- **Mở báo cáo HTML Playwright:**

  ```bash
  npx playwright show-report
  ```

---

### 3. Chạy Kiểm Thử Chịu Tải (k6 Load Testing)

> **Cài đặt k6 (nếu chưa có):** Tải tại [k6.io](https://k6.io) hoặc qua Chocolatey/Winget (`winget install k6`).

- **Chạy thử tải thuật toán tìm kiếm chuyến đi:**

  ```bash
  npm run test:load:search
  ```

  _Kịch bản tăng dần từ 20 đến 100 người dùng ảo (VUs) cùng lúc gửi yêu cầu tìm chuyến đi liên tỉnh._

- **Terminal sẽ hiển thị các chỉ số đắt giá cho đồ án:**
  - `http_req_duration`: p95 (95% request phản hồi trong bao nhiêu ms).
  - `http_reqs`: Tổng số request đã xử lý / giây (RPS).
  - `http_req_failed`: Tỉ lệ lỗi (0.00%).

---

## 📸 Bảng Tổng Hợp Lệnh & Mục Đích Kiểm Thử

| Lệnh | Số lượng Test Cases | Tác dụng | Phục vụ mục đích |
| --- | --- | --- | --- |
| `npm run test:unit` | 141 Unit Tests | Chạy tất cả 141 unit test backend (Vitest) | Nghiệm thu độ đúng đắn của thuật toán ghép chuyến |
| `npm run test:cov` | 141 Unit Tests | Xuất bảng % bao phủ mã nguồn (Coverage) | Lấy bảng số liệu đưa vào báo cáo đồ án |
| `npm run test:api` | 21 API Tests (43 assertions) | Kiểm thử tích hợp toàn bộ REST API qua Newman | Đảm bảo tính toàn vẹn của nghiệp vụ Backend |
| `npm run test:e2e` | 27 E2E Tests | Chạy 27 test E2E Web Admin ngầm (Headless) | Đảm bảo 5 phân hệ Web Admin hoạt động chuẩn xác |
| `npm run test:e2e:slow` | 27 E2E Tests | Mở Chrome thật, dừng 3 giây mỗi thao tác | Dùng để quay video demo hoặc trình chiếu trước hội đồng |
| `npm run test:load:search` | 20 - 100 VUs | Bắn tải 100 người dùng ảo vào API tìm chuyến | Đánh giá năng lực chịu tải và độ ổn định |
