# HƯỚNG DẪN TẢI VÀ CÀI ĐẶT ỨNG DỤNG SMARTRIDE (ANDROID APK)

## 1. Liên kết tải và thông tin nhanh

| Hạng mục | Thông tin |
| --- | --- |
| **Tệp cài đặt** | `SmartRide-v1.0.0.apk` (`80,3 MB`, Android `7.0+`, kiến trúc `arm64-v8a`) |
| **Link tải APK (Google Drive)** | https://drive.google.com/file/d/1-9ToxOMdZlgefo3okMA_h82jlBBFrMxF/view?usp=sharing |
| **Backend Staging (tích hợp sẵn)** | `https://smartride-backend-staging.onrender.com/api` *(kiểm tra trạng thái: `/api/health`)* |
| **Cổng Quản trị Admin Web** | https://smart-ride-admin-web.onrender.com |

> Ứng dụng đã kết nối sẵn máy chủ Staging trực tuyến — chỉ cần có Internet (Wi-Fi / 4G / 5G), không cần chạy máy chủ cục bộ.

---

## 2. Các bước cài đặt trên điện thoại Android

1. **Tải tệp APK:** Mở link Google Drive trên điện thoại → nhấn **Tải xuống** → chọn **Vẫn tải xuống (Download anyway)** nếu Drive thông báo tệp lớn hơn 25 MB không thể quét virus.
2. **Mở tệp vừa tải:** Nhấn vào tệp `SmartRide-v1.0.0.apk` trong thông báo tải xuống hoặc ứng dụng **Tệp / Downloads**.
3. **Cho phép cài đặt:**
   - Nếu máy hỏi quyền lần đầu: chọn **Cài đặt (Settings)** → bật **Cho phép từ nguồn này (Allow from this source)** → quay lại nhấn **Cài đặt (Install)**.
   - Nếu xuất hiện cảnh báo **Google Play Protect** (do bản cài thử chưa đưa lên CH Play): chọn **Chi tiết khác (More details)** → **Vẫn cài đặt (Install anyway)**.
4. **Mở ứng dụng:** Nhấn **Mở (Open)** và cấp quyền **Vị trí (Location)**, **Camera / Thư viện ảnh** khi được yêu cầu.

---

## 3. Lưu ý và tài khoản dùng thử

- **Khởi động máy chủ lần đầu (Cold Start):** Backend Staging chạy trên Render Free (tự ngủ sau 15 phút không dùng), nên lần đăng nhập đầu tiên có thể mất **30–50 giây** để server thức dậy. Có thể mở nhanh link `https://smartride-backend-staging.onrender.com/api/health` trên trình duyệt trước — khi trả về `{"status":"ok","db":"ok"}` là sẵn sàng tức thì.
- **Tài khoản mẫu (dữ liệu seed Staging):**

| Vai trò | Tài khoản đăng nhập | Mật khẩu |
| --- | --- | --- |
| **Hành khách** | `0901111111` hoặc `0902222222` | `password123` |
| **Tài xế** *(xe 7 chỗ, đã duyệt)* | `0904444444` | `password123` |
| **Quản trị viên** *(Admin Web)* | `admin@smartride.vn` | `password123` |

- **Mẹo kiểm thử tại chỗ:** Đăng nhập Tài xế → mở chi tiết chuyến đi → bấm **🧪 Test (Mô phỏng)** để xem xe tự di chuyển bám đường và cập nhật tiến độ trực tiếp sang máy Hành khách mà không cần di chuyển ngoài đường.
