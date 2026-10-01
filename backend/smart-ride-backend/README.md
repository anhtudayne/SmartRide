# SmartRide Backend API

Backend API cho nền tảng ghép xe chung liên tỉnh SmartRide, xây dựng bằng NestJS, PostgreSQL (PostGIS), Redis, và BullMQ.

## 1. Yêu cầu hệ thống
- Node.js >= 20
- Docker & Docker Compose (để chạy DB & Redis)

## 2. Cài đặt và Chạy ứng dụng

### Bằng Docker Compose (Dành cho môi trường Dev/Local)
Khởi động cơ sở dữ liệu (PostgreSQL + PostGIS) và Redis:
```bash
docker compose up -d postgres redis
```

### Cấu hình biến môi trường
Copy file `.env.example` thành `.env` (đã cấu hình sẵn cho local):
```bash
cp .env.example .env
```

### Cài đặt thư viện
```bash
npm install
```

### Khởi tạo Cơ sở dữ liệu (Prisma Migrate & Seed)
```bash
npx prisma migrate dev --name init
npx prisma db seed
```
> **Lưu ý**: Lệnh `seed` sẽ tạo sẵn các tài khoản demo:
> - Admin: `0900000001`
> - Hành khách: `0901111111`, `0902222222`, `0903333333`
> - Tài xế: `0904444444`, `0905555555`
> Tất cả đều đăng nhập bằng mã OTP (mã sẽ được log ra màn hình console trong môi trường dev).

### Chạy ứng dụng
```bash
# Chế độ phát triển (auto-reload)
npm run dev
```

Ứng dụng sẽ chạy tại: `http://localhost:3000`
Swagger API Docs tại: `http://localhost:3000/api/docs`

## 3. Chạy Kiểm thử (Testing)

Dự án sử dụng **Vitest** để chạy test.

```bash
# Chạy Unit Tests
npm run test

# Chạy test kèm Coverage
npm run test:cov
```

## 4. Cấu trúc thư mục (Domain-Driven Design)
```text
src/
 ├── admin/          # API dành cho Admin duyệt hồ sơ
 ├── auth/           # Đăng nhập bằng OTP, xác thực JWT, Guards
 ├── bookings/       # Đặt chỗ chuyến đi, xác nhận điểm đón, huỷ chuyến
 ├── common/         # Filters, Interceptors, Decorators dùng chung
 ├── drivers/        # Quản lý hồ sơ tài xế, xác minh giấy tờ
 ├── matching/       # Thuật toán ghép chuyến & BullMQ processor
 ├── notifications/  # Quản lý thông báo in-app
 ├── payments/       # Mock payment provider, lưu lịch sử thanh toán
 ├── prisma/         # PrismaService (ORM)
 ├── ratings/        # Đánh giá 2 chiều Hành khách ↔ Tài xế
 ├── tracking/       # WebSocket (socket.io) tracking vị trí realtime
 ├── trip-requests/  # Tìm kiếm chuyến / Đăng yêu cầu tìm chuyến
 ├── trips/          # Đăng chuyến đi (của tài xế), dashboard chuyến
 ├── users/          # Hồ sơ người dùng chung
 └── vehicles/       # Quản lý phương tiện của tài xế
```

## 5. Các tính năng chính (Map theo Use Case)
- **UC-01**: Đăng nhập bằng OTP (Redis lock mechanism) & JWT Access/Refresh tokens
- **UC-02**: Tìm kiếm chuyến đi (thuật toán matching theo khoảng cách Haversine & lệch thời gian)
- **UC-05**: Đặt chỗ (PENDING hold ghế 10 phút, tự động ACCEPT dựa trên config của tài xế)
- **UC-07**: Realtime Tracking bằng Socket.IO và Redis GEO commands
- **UC-09**: Chính sách huỷ & hoàn tiền (100% trước 2h, 50% trong vòng 2h, 0% sau khi khởi hành)
- **UC-10**: Tài xế upload giấy tờ (lưu trữ link AWS/Storage), Admin duyệt
- **UC-16**: Matching Engine (background job bằng BullMQ để tự động tìm khách cho chuyến mới)

## 6. Pre-commit Hooks (Husky)
Dự án được cấu hình sẵn **Husky**, **lint-staged**, và **commitlint** để đảm bảo chất lượng code:
- Trước khi commit, code sẽ tự động format bằng `Prettier` và kiểm tra lỗi bằng `ESLint`.
- Commit message phải tuân thủ chuẩn [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).
