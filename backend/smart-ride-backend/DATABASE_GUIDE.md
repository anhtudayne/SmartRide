# 📚 Hướng Dẫn Quản Lý Database & Prisma (SmartRide Backend)

> Tài liệu tổng hợp các câu lệnh cần thiết để vận hành PostgreSQL và Prisma trong dự án SmartRide Backend.

---

## ⚠️ Lưu ý quan trọng về Thư mục thực thi

Trước khi chạy bất kỳ lệnh `prisma` nào, bạn **phải chuyển vào đúng thư mục backend**:

```bash
cd /backend/smart-ride-backend
```
---

## 1. Quản lý PostgreSQL Service (macOS - Homebrew)

PostgreSQL được cài đặt qua Homebrew với phiên bản `postgresql@17`.

| Mục đích | Câu lệnh Terminal |
|:---|:---|
| **Bật PostgreSQL** | `brew services start postgresql@17` |
| **Tắt PostgreSQL** | `brew services stop postgresql@17` |
| **Khởi động lại (Restart)** | `brew services restart postgresql@17` |
| **Kiểm tra trạng thái Service** | `brew services list` |
| **Kiểm tra kết nối DB sẵn sàng** | `pg_isready` |

> 💡 **Mẹo:** Khi không học tập hoặc phát triển dự án, bạn có thể chạy `brew services stop postgresql@17` để giải phóng RAM cho máy Mac.

---

## 2. Thao tác với Prisma & Database

### 2.1. Mở giao diện trực quan Prisma Studio
Dùng để xem, thêm, sửa, xóa dữ liệu các bảng trên trình duyệt Web (Port: 5555):

```bash
cd backend/smart-ride-backend
npx prisma studio
```
- Đường dẫn truy cập: [http://localhost:5555](http://localhost:5555)
- Nhấn `Ctrl + C` trong terminal để tắt Prisma Studio khi không dùng nữa.

---

### 2.2. Khi chỉnh sửa `schema.prisma` (Cập nhật Database)
Mỗi khi bạn thêm thuộc tính mới, đổi kiểu dữ liệu hoặc thêm bảng mới trong file `prisma/schema.prisma`:

1. **Kiểm tra cú pháp schema:**
   ```bash
   npx prisma validate
   ```
2. **Format căn lề đẹp cho schema:**
   ```bash
   npx prisma format 
   ```
3. **Tạo và áp dụng migration vào database:**
   ```bash
   npx prisma migrate dev --name <ten_mo_ta_thay_doi>
   ```
   *(Ví dụ: `npx prisma migrate dev --name add_booking_status`)*

---

### 2.3. Cập nhật Prisma Client cho NestJS
Khi cần sinh lại Prisma Client TypeScript types:
```bash
npx prisma generate
```

---

### 2.4. Reset lại toàn bộ Database (Dùng khi cần xóa trắng làm lại từ đầu)
> ⚠️ **Cảnh báo:** Lệnh này sẽ xóa toàn bộ dữ liệu hiện có trong database `smartride` và áp dụng lại toàn bộ migration từ đầu.

```bash
npx prisma migrate reset
```

---

## 3. Truy cập Database bằng dòng lệnh `psql`

| Thao tác | Câu lệnh |
|:---|:---|
| Kết nối vào database `smartride` | `psql -d smartride` |
| Liệt kê danh sách tất cả các bảng | `\dt` |
| Xem cấu trúc chi tiết một bảng | `\d <ten_bang>` *(VD: `\d users`)* |
| Thoát khỏi terminal psql | `\q` |

---

## 4. Thông tin kết nối Database (`.env`)

Cấu hình chuỗi kết nối lưu tại file `.env`:
```env
DATABASE_URL="postgresql://yourname:@localhost:5432/smartride?schema=public"
```

---

## 5. Danh sách 21 bảng trong Database `smartride`

| STT | Tên bảng PostgreSQL | Model Prisma tương ứng | Mô tả ngắn |
|:---:|:---|:---|:---|
| 1 | `users` | `User` | Thông tin người dùng cơ bản (họ tên, email, sđt, CCCD) |
| 2 | `user_accounts` | `UserAccount` | Tài khoản đăng nhập, mật khẩu mã hóa, vai trò (Role) |
| 3 | `drivers` | `Driver` | Thông tin mở rộng của tài xế (bằng lái, trạng thái duyệt) |
| 4 | `admins` | `Admin` | Quản trị viên hệ thống |
| 5 | `vehicles` | `Vehicle` | Phương tiện di chuyển của tài xế |
| 6 | `driver_documents` | `DriverDocument` | Hồ sơ, tài liệu tài xế tải lên (GPLX, đăng ký xe...) |
| 7 | `verification_records` | `VerificationRecord` | Lịch sử duyệt hồ sơ/xe của Admin |
| 8 | `driver_wallets` | `DriverWallet` | Ví tiền của tài xế |
| 9 | `wallet_transactions` | `WalletTransaction` | Lịch sử giao dịch ví (nạp, trừ chiết khấu, rút tiền) |
| 10 | `driver_statistics` | `DriverStatistics` | Thống kê số chuyến, tỷ lệ hoàn thành của tài xế |
| 11 | `operating_routes` | `OperatingRoute` | Tuyến đường cố định tài xế thường xuyên đăng ký chạy |
| 12 | `trips` | `Trip` | Chuyến đi do tài xế tạo |
| 13 | `route_details` | `RouteDetail` | Chi tiết tuyến đường, polyline, khoảng cách, thời gian |
| 14 | `route_stops` | `RouteStop` | Các điểm đón/trả trên lộ trình chuyến đi |
| 15 | `location_histories` | `LocationHistory` | Lịch sử tọa độ GPS theo thời gian thực của chuyến |
| 16 | `ride_requests` | `RideRequest` | Yêu cầu tìm chuyến từ hành khách |
| 17 | `bookings` | `Booking` | Đặt chỗ của hành khách trên một chuyến đi |
| 18 | `payments` | `Payment` | Giao dịch thanh toán cho cuốc xe |
| 19 | `reviews` | `Review` | Đánh giá sao và nhận xét sau chuyến đi |
| 20 | `chat_messages` | `ChatMessage` | Tin nhắn trao đổi giữa tài xế và hành khách |
| 21 | `notifications` | `Notification` | Thông báo đẩy gửi tới người dùng |
