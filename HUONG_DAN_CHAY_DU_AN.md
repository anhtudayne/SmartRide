# 🚀 HƯỚNG DẪN KHỞI CHẠY DỰ ÁN SMARTRIDE (LOCAL POSTGRESQL + REDIS)

Tài liệu tổng hợp các lệnh khởi chạy nhanh dự án **SmartRide** trên macOS (không cần Docker).

---

## 1. Kiểm tra / Bật PostgreSQL 17 & Redis Local
Mặc định `postgresql@17` và `redis` đã được cài đặt tự động chạy nền mỗi khi bật máy Mac. Nếu cần kiểm tra hoặc bật lại:

```bash
# Kiểm tra trạng thái dịch vụ đang chạy
brew services list

# Nếu chưa chạy (stopped/none), bật lại bằng lệnh:
brew services start postgresql@17
brew services start redis

# Kiểm tra kết nối Redis nhanh (trả về PONG là thành công)
redis-cli -h localhost ping
```

---

## 2. Khởi chạy Backend (NestJS — Cổng `3000`)
Mở **Terminal 1**:

```bash
cd /Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend
npm run dev
```
- **API URL**: `http://localhost:3000/api`
- **Swagger Docs (Test API trên trình duyệt)**: `http://localhost:3000/api/docs`

---

## 3. Mở Prisma Studio (Giao diện xem & sửa Database trực quan)
Mở **Terminal 2**:

```bash
cd /Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend
npx prisma studio
```
- Trình duyệt sẽ tự động mở tại **`http://localhost:5555`** hiển thị toàn bộ các bảng (`User`, `UserAccount`, `Driver`, `Vehicle`, `Trip`, `RouteDetail`, `RouteStop`, `Booking`, `SystemConfig`, ...).

---

## 4. Khởi chạy Frontend Mobile App (Expo / React Native)
Mở **Terminal 3**:

```bash
cd /Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend
npx expo start --dev-client
npx expo start -c
```
- Nhấn phím **`i`** để mở iOS Simulator, hoặc **`a`** để mở Android Emulator, hoặc quét mã QR bằng **Expo Go**.
- **Nếu chạy Development Build trên iPhone thật (Anh Tú SPKT)**: Xem chi tiết hướng dẫn tại file [HUONG_DAN_BUILD_IPHONE.md](file:///Users/vovantu/HTML_CSS/ReactNative/SmartRide/HUONG_DAN_BUILD_IPHONE.md).

---

## 5. Các lệnh hữu ích khác (Database & Redis)

```bash
# Reset và nạp lại dữ liệu mẫu (Seed data) từ đầu
cd /Users/vovantu/HTML_CSS/ReactNative/SmartRide/backend/smart-ride-backend
npx prisma db seed

# Xem danh sách các Key đang cache trong Redis
redis-cli -h localhost keys "*"

# Xoá sạch cache trong Redis (khi muốn test tính toán lại từ đầu)
redis-cli -h localhost flushall
```

---

## 6. Tài khoản mẫu để test
- **Tài xế 1 (Quảng Ngãi ↔ Đà Nẵng)**: `0904444444` / `password123` *(Xe: Toyota Innova Cross - 76A-123.45)*
- **Tài xế 2 (TP.HCM ↔ Đà Lạt)**: `0905555555` / `password123` *(Xe: Ford Transit Limousine - 51B-678.90)*
- **Tài xế 3 (TP.HCM ↔ Vũng Tàu)**: `0906666666` / `password123` *(Xe: Toyota Vios G - 59A-999.88)*
- **Hành khách mẫu**: `0901234567` / `password123` *(Đặng Thuỳ Trang)* hoặc `0901111111` / `password123` *(Nguyễn Văn An)*
- **Admin**: `0900000001` / `password123`
