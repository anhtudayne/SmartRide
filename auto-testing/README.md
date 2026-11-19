# 🧪 SmartRide — Hệ Thống Kiểm Thử Tự Động Toàn Diện (Automation Testing Suite)

Bộ kịch bản kiểm thử tự động phục vụ **Báo cáo Đồ án Tốt nghiệp & Kiểm thử Hệ thống SmartRide**, bao gồm 3 tầng kiểm thử chuẩn theo mô hình Kim tự tháp (Test Pyramid):

1. **API Automation Testing** (Postman & Newman + Báo cáo HTML Dashboard)
2. **Web E2E UI Testing** (Playwright cho SmartRide Admin Portal)
3. **Performance & Stress Testing** (k6 đo lường chịu tải và độ trễ)

---

## 📁 Cấu Trúc Thư Mục `auto-testing/`

```text
auto-testing/
├── package.json                   # Cấu hình dependency và các lệnh chạy kiểm thử
├── playwright.config.ts           # Cấu hình Playwright E2E runner (Chrome, Video, Screenshots)
├── tsconfig.json                  # Cấu hình TypeScript cho E2E test
├── e2e/                           # Bộ kịch bản E2E Test cho Web Admin
│   ├── admin-auth.spec.ts         # Kiểm thử Đăng nhập, Form validation, Logout
│   ├── admin-verifications.spec.ts# Kiểm thử Thẩm định hồ sơ, Soi ảnh bảo mật, Duyệt/Từ chối
│   ├── admin-drivers.spec.ts      # Kiểm thử Quản lý tài xế, Tìm kiếm, Nạp ví, Khóa/Mở, Hủy tư cách
│   └── admin-onboard.spec.ts      # Kiểm thử Modal tiếp nhận 3 bước tại quầy
├── postman/                       # Bộ kịch bản API Automation Test
│   ├── smartride-api.collection.json # Toàn bộ request API có assertion kiểm tra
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
  - Terminal hiển thị bảng kết quả Pass/Fail của từng API.
  - Tự động sinh báo cáo HTML Dashboard tại:
    `auto-testing/reports/smartride-api-report.html`
  - Bạn mở file HTML này bằng trình duyệt để xem biểu đồ tròn và chụp ảnh đưa vào đồ án.

---

### 2. Chạy Web E2E Testing (Playwright)

> **Điều kiện:** Đảm bảo `admin-web` đang chạy tại `http://localhost:5173` và Backend tại `http://localhost:3000`.

- **Chạy kiểm thử ở chế độ ngầm (Headless):**

  ```bash
  npm run test:e2e
  ```

- **Chạy kiểm thử có giao diện trực quan (UI Runner - Cực đẹp khi demo):**

  ```bash
  npm run test:e2e:ui
  ```

- **Mở báo cáo HTML Playwright:**
  ```bash
  npm run test:report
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

## 📸 Cách Chụp Ảnh Đưa Vào Báo Cáo Đồ Án

1. **Báo cáo Unit Test Backend:** Chạy `npm --prefix backend/smart-ride-backend run test:cov` $\rightarrow$ Chụp bảng Code Coverage của Vitest.
2. **Báo cáo API Test:** Mở `auto-testing/reports/smartride-api-report.html` $\rightarrow$ Chụp Dashboard có biểu đồ tròn xanh lá (Pass 100%).
3. **Báo cáo E2E Test:** Mở `auto-testing/playwright-report/index.html` $\rightarrow$ Chụp danh sách các test case Admin Portal màu xanh.
4. **Báo cáo Chịu tải:** Chụp bảng kết quả Terminal của lệnh `k6 run k6/trip-search-stress.js`.

============================================
| Lệnh | Tác dụng | Phục vụ mục đích |
| --- | --- | --- |
| `npm run test:unit` | Chạy 141 bài Unit test backend (4s) | Nghiệm thu độ đúng đắn của thuật toán |
| `npm run test:cov` | Xuất bảng % bao phủ mã nguồn (Coverage) | Lấy bảng số liệu đưa vào báo cáo đồ án |
| `npm run test:api` | Chạy 15 Test Cases API tự động | Kiểm thử tích hợp toàn bộ REST API |
| `npm run test:report` | Xuất và mở báo cáo HTML API đẹp mắt | Lấy ảnh chụp Dashboard cho bài thuyết trình |
| `npm run test:e2e` | Chạy 17 test E2E Web Admin ở chế độ ngầm | Đảm bảo tính toàn vẹn của UI trước khi release |
| `npm run test:e2e:slow` | Mở Chrome thật, dừng 3 giây mỗi thao tác | Dùng để quay video demo hoặc trình chiếu trước hội đồng |
| `npm run test:load:search` | Bắn tải 100 người dùng ảo vào API tìm chuyến | Đánh giá năng lực chịu tải và độ ổn định |
