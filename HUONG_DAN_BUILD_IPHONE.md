# 📱 HƯỚNG DẪN BUILD & CHẠY DEVELOPMENT BUILD TRÊN IPHONE (Anh Tú SPKT)

Tài liệu hướng dẫn chi tiết cách build và cài đặt ứng dụng **SmartRide (Development Build)** trực tiếp từ máy Mac lên thiết bị iPhone vật lý (**Anh Tú SPKT**), hoặc khởi chạy nhanh khi ứng dụng đã được cài đặt sẵn.

---

## 🛠️ Bước 1: Chuẩn bị thiết bị iPhone
1. **Kết nối thiết bị**:
   - Cắm cáp Lightning / Type-C kết nối iPhone với máy Mac (hoặc đảm bảo cả máy Mac và iPhone đang kết nối **chung 1 mạng Wi-Fi**).
2. **Tin cậy máy tính**:
   - Mở khóa màn hình iPhone, chọn **"Tin cậy máy tính này" (Trust this computer)** và nhập mật mã iPhone nếu có thông báo.
3. **Bật Chế độ nhà phát triển (Developer Mode)**:
   - Trên iPhone, vào **Cài đặt** $\rightarrow$ **Quyền riêng tư & Bảo mật**.
   - Cuộn xuống dưới cùng tìm mục **Chế độ nhà phát triển (Developer Mode)** $\rightarrow$ Bật công tắc sang **ON**.
   - Khởi động lại iPhone theo hướng dẫn trên màn hình và xác nhận bật sau khi máy khởi động lại.

---

## 🚀 Bước 2: Chạy lệnh build trực tiếp từ Terminal (Khuyên dùng)

Mở **Terminal** và chạy tuần tự các lệnh sau:

```bash
# 1. Di chuyển vào thư mục frontend
cd /Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend

# 2. Tự động cập nhật địa chỉ IP máy Mac vào .env (để iPhone kết nối được tới Backend cổng 3000)
npm run update-ip

# 3. Biên dịch và cài đặt trực tiếp lên iPhone
npx expo run:ios --device
```

### 📋 Lưu ý trong quá trình build:
- **Chọn thiết bị**: Terminal sẽ liệt kê các thiết bị $\rightarrow$ Dùng phím mũi tên lên/xuống để chọn **`Anh Tú SPKT`**.
- **Ký chứng chỉ (Code Signing)**: Nếu Xcode/Expo hỏi chọn tài khoản Signing Team, chọn tài khoản Apple ID cá nhân của bạn.
- Khi màn hình Terminal báo `Build Succeeded`, ứng dụng **SmartRide** sẽ tự động xuất hiện trên màn hình chính của iPhone và mở lên.

---

## 🖥️ Cách 2: Mở & Build trực tiếp bằng Xcode (Giao diện trực quan)

Nếu bạn muốn theo dõi chi tiết log build của Apple hoặc cấu hình chứng chỉ ký bằng giao diện đồ họa:

```bash
# 1. Di chuyển vào thư mục frontend
cd /Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend

# 2. Cập nhật IP LAN vào .env
npm run update-ip

# 3. Mở Workspace trong Xcode
open ios/SmartRide.xcworkspace
```

### Thao tác trên Xcode:
1. Nhìn lên thanh công cụ trên cùng của Xcode, tại ô chọn thiết bị (cạnh nút Run hình tam giác), bấm vào và chọn thiết bị đích là **`Anh Tú SPKT`** (thay vì các máy ảo Simulator).
2. Nếu gặp lỗi Signing: Chọn mục **SmartRide** ở cột trái $\rightarrow$ Tab **Signing & Capabilities** $\rightarrow$ Chọn Team là tài khoản Apple ID của bạn.
3. Nhấn phím tắt **`Cmd + R`** (hoặc bấm nút **Play / Run**) để Xcode tiến hành build và nạp vào máy.

---

## ⚡ Mẹo: Khởi chạy nhanh khi ứng dụng ĐÃ ĐƯỢC CÀI SẴN trên iPhone

Nếu app Development Build đã có sẵn trên iPhone và bạn **chỉ thay đổi mã nguồn JavaScript / TypeScript / UI React** (không cài thêm thư viện Native mới hoặc không sửa code trong thư mục `ios/`):

👉 **Bạn KHÔNG cần phải build lại từ đầu**, chỉ cần khởi động lại Metro Bundler để nạp code mới ngay lập tức:

```bash
# Di chuyển vào thư mục frontend
cd /Users/vovantu/HTML_CSS/ReactNative/SmartRide/frontend

# Cập nhật IP phòng trường hợp đổi Wi-Fi
npm run update-ip

# Khởi động Metro Bundler cho Development Client
npx expo start --dev-client -c
```

### Thao tác trên iPhone:
1. Mở ứng dụng **SmartRide** trên iPhone.
2. Ứng dụng sẽ tự động dò tìm máy chủ Mac trên cùng mạng Wi-Fi hoặc bạn có thể quét mã QR hiển thị ở Terminal để nạp code mới nhất (Fast Refresh / Hot Reload).

---

## 🔍 Khắc phục sự cố thường gặp (Troubleshooting)

| Tình huống | Cách xử lý |
| :--- | :--- |
| **iPhone không gọi được API Backend** | Đảm bảo máy Mac và iPhone cùng bắt 1 mạng Wi-Fi (không dùng mạng cách ly khách / Guest Wi-Fi). Luôn chạy `npm run update-ip` trước khi khởi động. |
| **Báo lỗi `Untrusted Developer` trên iPhone** | Vào iPhone: **Cài đặt** $\rightarrow$ **Cài đặt chung** $\rightarrow$ **Quản lý VPN & Thiết bị** $\rightarrow$ Bấm vào email Apple ID của bạn $\rightarrow$ Chọn **Tin cậy (Trust)**. |
| **Xcode báo lỗi Signing / Provisioning Profile** | Mở `ios/SmartRide.xcworkspace`, kiểm tra Bundle Identifier (`com.smartride.app`), chọn Team Apple ID cá nhân và tích chọn `Automatically manage signing`. |
| **Thiết bị hiển thị Offline trong Xcode** | Rút cáp cắm lại, mở khoá màn hình iPhone, kiểm tra xem đã bật Developer Mode chưa. |
