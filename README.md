# SmartRide — Nền Tảng Kết Nối Đi Chung Xe Liên Tỉnh Thông Minh

**SmartRide** là nền tảng kết nối đi chung xe liên tỉnh theo lịch trình (*scheduled intercity ride-pooling*) cho phân khúc xe dịch vụ 4–16 chỗ trên các tuyến cự ly trung bình 100–400 km. Hệ thống lấy **giờ đến đích cam kết** làm trung tâm để tự động lập lịch lùi (*Backward Scheduling*), tối ưu thứ tự đón – trả 3 pha theo trọng số số ghế (*Seat-Weighted Held-Karp*), gợi ý điểm hẹn trạm xăng dọc tuyến (bán kính 20 km ngoài vùng đón/trả), chốt lịch tự động trước 24 giờ và bảo vệ giao dịch bằng thanh toán VietQR ký quỹ.

- **Sinh viên thực hiện:** Võ Văn Tú (23110359), Vũ Anh Quốc (23110296)
- **Giảng viên hướng dẫn:** ThS. Vũ Đình Bảo
- **Tài liệu quy ước lập trình & đóng góp:** [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- **Hướng dẫn cài đặt & sử dụng chi tiết:** [`PHU_LUC_K_HUONG_DAN_CAI_DAT_VA_SU_DUNG.md`](./PHU_LUC_K_HUONG_DAN_CAI_DAT_VA_SU_DUNG.md)

---

## 1. Cấu Trúc Dự Án (Monorepo)

```text
SmartRide/
├── backend/smart-ride-backend/   # API Server (NestJS 12, Prisma 5, PostgreSQL/PostGIS, Redis/BullMQ, Socket.IO)
├── frontend/                     # Ứng dụng di động Hành khách & Tài xế (React Native 0.86, Expo Router)
├── admin-web/                    # Trang quản trị hệ thống (React 19, Vite 8)
├── auto-testing/                 # Kiểm thử tự động (Playwright E2E, Postman/Newman API, k6 Load)
├── .github/workflows/ci-cd.yml   # Pipeline CI/CD 6 chặng trên GitHub Actions
├── CONTRIBUTING.md                           # Quy ước lập trình, quy trình Git/PR, quản lý bí mật & kiểm soát AI
├── PHU_LUC_K_HUONG_DAN_CAI_DAT_VA_SU_DUNG.md # Hướng dẫn cài đặt chi tiết, tài khoản dùng thử & sử dụng
└── README.md                                 # Tài liệu tổng quan và hướng dẫn khởi chạy nhanh
```

---

## 2. Yêu Cầu Môi Trường

- **Node.js** `v22.x` hoặc `v24.x` (`npm >= 10.x`)
- **PostgreSQL `16`–`17`** kèm tiện ích mở rộng **PostGIS `3.x`**
- **Redis `7.x`**
- **Docker Desktop** *(tùy chọn, dùng chạy nhanh PostGIS/Redis hoặc các công cụ quét chất lượng mã)*
- **Xcode** (iOS Simulator / iPhone) hoặc **Android Studio** (Emulator / Android) để chạy ứng dụng di động

---

## 3. Hướng Dẫn Cài Đặt & Khởi Chạy Nhanh

### Bước 1. Clone kho mã nguồn

```bash
git clone https://github.com/anhtudayne/SmartRide.git
cd SmartRide
```

### Bước 2. Cấu hình biến môi trường

Sao chép các tệp mẫu `.env.example` và điền khóa cấu hình (tuyệt đối không commit tệp `.env`):

```bash
cp backend/smart-ride-backend/.env.example backend/smart-ride-backend/.env
cp frontend/.env.example frontend/.env
```

### Bước 3. Khởi chạy máy chủ Backend (NestJS)

```bash
cd backend/smart-ride-backend
npm install
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
```

- Máy chủ API mặc định chạy tại `http://localhost:3000/api`
- Tài liệu **Swagger / OpenAPI**: `http://localhost:3000/api/docs`
- Kiểm tra sức khỏe dịch vụ: `http://localhost:3000/api/health`

### Bước 4. Khởi chạy trang quản trị (Admin Web)

```bash
cd admin-web
npm install
npm run dev
```

- Truy cập mặc định tại `http://localhost:5173`

### Bước 5. Khởi chạy ứng dụng di động (Frontend Mobile)

```bash
cd frontend
npm install
npx expo start --dev-client
```

*(Chi tiết yêu cầu môi trường, danh sách tài khoản dùng thử 3 vai trò và hướng dẫn thao tác từng luồng nghiệp vụ xem thêm tại [`PHU_LUC_K_HUONG_DAN_CAI_DAT_VA_SU_DUNG.md`](./PHU_LUC_K_HUONG_DAN_CAI_DAT_VA_SU_DUNG.md).)*

---

## 4. Kiểm Tra Chất Lượng Mã & Kiểm Thử

```bash
# Backend: Lint, Build và Unit Test (Vitest)
cd backend/smart-ride-backend && npm run lint && npm run build && npm test

# Admin Web: Lint và Build
cd admin-web && npm run lint && npm run build

# Frontend Mobile: Kiểm tra kiểu tĩnh TypeScript
cd frontend && npx tsc --noEmit
```

Hướng dẫn chạy bộ kiểm thử tự động E2E (Playwright), API (Postman/Newman) và chịu tải (k6) xem chi tiết tại [`auto-testing/README.md`](./auto-testing/README.md).
