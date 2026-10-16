# 📱 SmartRide — Hướng Dẫn Cài Đặt & Chạy Ứng Dụng Mobile (Frontend)

Tài liệu này hướng dẫn chi tiết cách thiết lập môi trường, cấu hình và chạy ứng dụng di động **SmartRide** (React Native + Expo SDK + TypeScript).

---

## 📋 Mục lục
1. [Yêu cầu hệ thống (Prerequisites)](#1-yêu-cầu-hệ-thống-prerequisites)
2. [Cài đặt môi trường Android](#2-cài-đặt-môi-trường-android)
3. [Cấu hình biến môi trường (.env)](#3-cấu-hình-biến-môi-trường-env)
4. [Cài đặt thư viện dependencies](#4-cài-đặt-thư-viện-dependencies)
5. [Hướng dẫn chạy ứng dụng](#5-hướng-dẫn-chạy-ứng-dụng)
   - [Cách 1: Chạy Development Build trên điện thoại thật (Khuyên dùng)](#cách-1-chạy-development-build-trên-điện-thoại-thật-android-khuyên-dùng)
   - [Cách 2: Khởi động Metro Server (Khi đã cài app trên máy)](#cách-2-khởi-động-metro-server-khi-app-đã-được-cài-trên-máy)
   - [Cách 3: Chạy thử nhanh trên Expo Go](#cách-3-chạy-thử-nhanh-trên-expo-go-chỉ-test-giao-diện)
   - [Cách 4: Build APK qua EAS Cloud (Không cần máy cấu hình mạnh)](#cách-4-build-apk-qua-eas-cloud)
6. [Xử lý lỗi thường gặp (Troubleshooting)](#6-xử-lý-lỗi-thường-gặp-troubleshooting)

---

## 1. Yêu cầu hệ thống (Prerequisites)

* **Node.js**: Phiên bản 18 trở lên (Khuyên dùng v20.x hoặc v22.x LTS).
* **Trình quản lý gói**: `npm` đi kèm Node.js.
* **Android Studio**: Đã cài đặt Android SDK Platform (SDK 34–36), Android SDK Build-Tools, NDK và CMake.
* **Java Development Kit (JDK)**: **JDK 17** hoặc **JDK 21** (Tích hợp sẵn trong Android Studio tại thư mục `jbr`). *Lưu ý: Không dùng JDK 24 vì Gradle chưa hỗ trợ.*

---

## 2. Cài đặt môi trường Android

### 2.1. Cấu hình biến môi trường trên Windows

Mở PowerShell với quyền Administrator hoặc chỉnh trong **Environment Variables**:

1. **`ANDROID_HOME`**:
   ```powershell
   [Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LOCALAPPDATA\Android\Sdk", "User")
   ```
2. **Thêm `platform-tools` (lệnh `adb`) vào PATH**:
   ```powershell
   [Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path", "User") + ";$env:LOCALAPPDATA\Android\Sdk\platform-tools", "User")
   ```
3. **Cấu hình JDK cho Gradle**:
   Đảm bảo file `android/gradle.properties` có dòng:
   ```properties
   org.gradle.java.home=C:\\Program Files\\Android\\Android Studio\\jbr
   ```

### 2.2. Bật USB Debugging trên điện thoại Android

1. Vào **Cài đặt** -> **Thông tin điện thoại** -> Nhấn liên tục 7 lần vào **Số hiệu bản dựng (Build Number)** để mở khóa *Tùy chọn cho nhà phát triển (Developer Options)*.
2. Quay lại Cài đặt -> Mở **Tùy chọn cho nhà phát triển**.
3. Bật **Gỡ lỗi qua USB (USB Debugging)**.
4. Cắm cáp kết nối điện thoại với máy tính, trên điện thoại chọn **Luôn cho phép kết nối từ máy tính này**.
5. Kiểm tra kết nối từ terminal máy tính:
   ```powershell
   adb devices
   ```
   *Nếu hiển thị mã thiết bị kèm chữ `device` (ví dụ `R5GYC26B2MW  device`) là đã thành công.*

---

## 3. Cấu hình biến môi trường (.env)

Tạo hoặc chỉnh sửa file `.env` tại thư mục gốc `frontend/`:

```env
# ─── Chế độ nhà phát triển ───
# Khi DEV_MODE=true: luôn vào màn hình chào đón và không tự đăng nhập
EXPO_PUBLIC_DEV_MODE=true

# ─── Backend API & WebSocket ───
# Thay bằng địa chỉ IP mạng LAN của máy bạn (IP máy tính chạy backend NestJS)
EXPO_PUBLIC_API_URL=http://192.168.1.30:3000/api
EXPO_PUBLIC_WS_URL=http://192.168.1.30:3000

# ─── Bản đồ ───
EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=YOUR_GOOGLE_MAPS_KEY_HERE
EXPO_PUBLIC_VIETMAP_TILEMAP_KEY=YOUR_VIETMAP_TILEMAP_KEY_HERE
EXPO_PUBLIC_VIETMAP_API_KEY=YOUR_VIETMAP_REST_API_KEY_HERE

# ─── Google Sign-In ───
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=925885993806-8cf478cjvud3kqa52hkglhturt3kv5e8.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=925885993806-urq8calurv5t2772qaqecudgjk53p6tr.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=925885993806-48hpohvbtquahil0kf8g394safehpne6.apps.googleusercontent.com

# ─── EAS / Expo ───
EXPO_ACCOUNT_EMAIL=vuanhquoc0397144200@gmail.com
EAS_PROJECT_ID=911da347-e428-43e0-be21-c18a22459767
```

---

## 4. Cài đặt thư viện dependencies

Tại thư mục `frontend`:
```powershell
cd d:\D\HocKy7\DoAn-HK7\SmartRide\frontend
npm install
```

---

## 5. Hướng dẫn chạy ứng dụng

### Cách 1: Chạy Development Build trên điện thoại thật Android (Khuyên dùng)
> [!TIP]
> Đây là cách chạy chuẩn nhất để sử dụng **đầy đủ 100% tính năng native**: Đăng nhập tài khoản Google, Bản đồ VietMap GL, GPS và Socket IO thời gian thực.

1. **Cắm cáp USB** điện thoại vào máy tính và đảm bảo màn hình đã mở khóa.
2. **Chuyển tiếp cổng qua USB (Khuyên dùng để đường truyền luôn ổn định)**:
   ```powershell
   adb reverse tcp:8081 tcp:8081
   adb reverse tcp:3000 tcp:3000
   ```
3. **Chạy lệnh build và khởi động app**:
   ```powershell
   npx expo run:android
   ```
   *Lần đầu tiên chạy lệnh này sẽ mất vài phút để biên dịch APK và tự động cài vào điện thoại.*

---

### Cách 2: Khởi động Metro Server (Khi app đã được cài trên máy)
Nếu ứng dụng SmartRide đã được cài trên điện thoại qua Cách 1, ở những lần code tiếp theo bạn **không cần build lại**, chỉ cần mở Metro bundler:

1. Chạy lệnh:
   ```powershell
   npx expo start
   ```
2. Mở app **SmartRide** trên điện thoại: App sẽ tự động tải mã JavaScript mới nhất từ máy tính theo thời gian thực (Hot Reload).

---

### Cách 3: Chạy thử nhanh trên Expo Go (Chỉ test giao diện)
* Chạy:
  ```powershell
  npx expo start
  ```
* Dùng app **Expo Go** trên điện thoại quét mã QR.
* *Lưu ý*: Google Sign-In và VietMap GL chứa native code nên không chạy được trên Expo Go. Bạn có thể sử dụng nút **"Điền nhanh tài khoản Khách mẫu"** / **"Tài xế đối tác"** để kiểm tra các màn hình giao diện.

---

### Cách 4: Build APK qua EAS Cloud
Dành cho trường hợp máy tính không đủ tài nguyên để biên dịch Android Studio:

1. Cài EAS CLI: `npm install -g eas-cli`
2. Đăng nhập: `eas login`
3. Chạy build:
   ```powershell
   npx eas build --profile development --platform android
   ```
4. Quét mã QR do Expo cung cấp để tải file `.apk` cài trực tiếp vào máy.

---

## 6. Xử lý lỗi thường gặp (Troubleshooting)

### ⚠️ Lỗi 1: `TurboModuleRegistry.getEnforcing(...): 'RNGoogleSignin' could not be found` hoặc yêu cầu Development Build
* **Nguyên nhân**: Đang mở app bằng **Expo Go** thay vì bản **Development Build**.
* **Khắc phục**: Chạy theo [Cách 1](#cách-1-chạy-development-build-trên-điện-thoại-thật-android-khuyên-dùng) để cài ứng dụng native lên máy.

### ⚠️ Lỗi 2: Điện thoại không gọi được API Backend (`Network Error`)
* **Nguyên nhân**: Điện thoại và máy tính khác mạng Wi-Fi hoặc IP LAN bị thay đổi.
* **Khắc phục**:
  1. Cắm cáp USB và chạy lệnh:
     ```powershell
     adb reverse tcp:3000 tcp:3000
     ```
  2. Đặt `EXPO_PUBLIC_API_URL=http://localhost:3000/api` trong file `.env`.
  3. Hoặc kiểm tra lại IP máy tính (`ipconfig`) và cập nhật đúng vào `.env`.

### ⚠️ Lỗi 3: `Gradle does not support Java 24`
* **Nguyên nhân**: Hệ thống đang trỏ `JAVA_HOME` vào JDK 24.
* **Khắc phục**: Đảm bảo `android/gradle.properties` có dòng:
  ```properties
  org.gradle.java.home=C:\\Program Files\\Android\\Android Studio\\jbr
  ```

### ⚠️ Lỗi 4: Xóa sạch cache khi gặp xung đột build
```powershell
# Xóa cache Metro và rebuild native
npx expo run:android --no-build-cache
```
hoặc vào thư mục `android`:
```powershell
cd android
.\gradlew clean
cd ..
npx expo run:android
```
