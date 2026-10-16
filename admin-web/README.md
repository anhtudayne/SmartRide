# 💻 SmartRide — Admin Web Portal (Cổng Quản Trị & Thẩm Định)

Giao diện Web dành riêng cho **Quản trị viên (Admin)** để thẩm định hồ sơ tài xế, duyệt xe, quản lý trạng thái tài khoản và người dùng trong hệ thống SmartRide.

---

## 🚀 Cách chạy giao diện Admin Web

### 1. Cài đặt thư viện (nếu chưa cài):
```bash
cd admin-web
npm install
```

### 2. Khởi động server Web:
```bash
npm run dev
```
Trình duyệt sẽ mở tại địa chỉ: **[http://localhost:5173/](http://localhost:5173/)**

---

## 🔑 Tài khoản Quản trị viên (Admin) mẫu

Bạn có thể nhập thông tin sau hoặc bấm nút **"⚡ Điền nhanh tài khoản Admin mẫu"** ngay tại màn hình đăng nhập:

* **Email**: `admin@smartride.vn` (hoặc SĐT: `0900000001`)
* **Mật khẩu**: `Password123!`

---

## 🛠️ Các chức năng chính

### 1. 📋 Thẩm định Giấy tờ & Xe của Tài xế (`/admin/verifications`)
* Hiển thị danh sách các hồ sơ đang chờ duyệt (**PENDING**):
  * **Giấy tờ tùy thân:** CCCD/CMND, Giấy phép lái xe (GPLX) — xem ảnh mặt trước và mặt sau (lấy từ Cloudinary CDN).
  * **Phương tiện & Giấy tờ xe:** Đăng ký xe (Cà vẹt), Bảo hiểm xe, loại xe, biển số, màu sơn.
* **Thao tác thẩm định:**
  * **Duyệt hồ sơ (Approve):** Hệ thống cập nhật trạng thái đã duyệt. Khi tài xế hoàn tất toàn bộ giấy tờ, hệ thống sẽ **tự động kích hoạt tài khoản** và tạo mật khẩu ban đầu cho tài xế.
  * **Từ chối (Reject):** Nhập lý do từ chối cụ thể để gửi thông báo về cho tài xế bổ sung lại.

### 2. 🚗 Quản lý Đối tác Tài xế (`/admin/drivers`)
* Xem danh sách toàn bộ đối tác tài xế trong hệ thống.
* Hiển thị **Số dư ví thực tế** của từng tài xế.
* Trạng thái hoạt động (`ACTIVE`, `INACTIVE`, `BANNED`).
* Nút **Khóa / Mở khóa tài khoản tài xế** tức thì.
* **⚡ Tính năng Nạp tiền Demo (`💸 Nạp tiền ví`):**
  * Đánh dấu rõ ràng: `⚠️ TÍNH NĂNG PHỤC VỤ DEMO NHANH`.
  * Cho phép Admin chọn nhanh các mức tiền (`+100.000 đ`, `+500.000 đ`, `+1.000.000 đ`, `+2.000.000 đ`, `+5.000.000 đ`) hoặc nhập số tiền tùy ý.
  * Tiền được cộng tức thì vào ví tài xế trong database và app mobile của tài xế nhận ngay số dư mới!

### 3. 👥 Quản lý Người dùng (`/admin/users`)
* Xem danh sách hành khách và tài xế đã đăng ký trên hệ thống SmartRide.
