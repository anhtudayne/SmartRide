# SƠ ĐỒ USE CASE: ĐĂNG NHẬP (AUTHENTICATION) - SMARTRIDE

> Tài liệu đặc tả Use Case và Sơ đồ ca sử dụng cho chức năng **Đăng nhập** trong hệ thống SmartRide.

---

## 1. Sơ đồ Use Case (Use Case Diagram)

### 1.1. Biểu đồ trực quan (Mermaid Diagram)

```mermaid
graph LR
    %% Actors
    User["👤 User<br/>(Khách dùng / Tài xế)"]
    SMS["📱 Dịch vụ SMS"]
    Google["🌐 Google"]

    %% System Boundary
    subgraph SmartRide ["Ứng dụng SmartRide"]
        direction TB
        
        %% Use Cases
        UC_Login(["Đăng nhập"])
        UC_InputCredentials(["Nhập thông tin đăng nhập"])
        UC_VerifyAccount(["Xác thực tài khoản"])
        UC_ForgotPassword(["Quên mật khẩu"])
        UC_VerifyOTP(["Xác thực OTP"])
        UC_LoginGoogle(["Đăng nhập bằng Google"])
        
        %% Notes / Conditions
        Note_WrongPass["«condition»<br/>sai mật khẩu"]
        Note_NewDevice["«condition»<br/>Thiết bị mới"]
        Note_Google["«condition»<br/>Chọn đăng nhập Google"]
    end

    %% Actor Connections
    User --- UC_Login

    %% Include Relationships
    UC_Login -. "«include»" .-> UC_InputCredentials
    UC_Login -. "«include»" .-> UC_VerifyAccount

    %% Extend Relationships with Notes/Conditions
    UC_ForgotPassword -. "«extend»" .-> UC_Login
    Note_WrongPass -.- UC_ForgotPassword

    UC_VerifyOTP -. "«extend»" .-> UC_Login
    Note_NewDevice -.- UC_VerifyOTP
    UC_VerifyOTP --- SMS

    UC_LoginGoogle -. "«extend»" .-> UC_Login
    Note_Google -.- UC_LoginGoogle
    UC_LoginGoogle --- Google

    %% Styling
    style SmartRide fill:#f8fafc,stroke:#334155,stroke-width:2px;
    style UC_Login fill:#3b82f6,stroke:#1d4ed8,stroke-width:2px,color:#ffffff;
    style UC_InputCredentials fill:#e2e8f0,stroke:#64748b,stroke-width:1.5px;
    style UC_VerifyAccount fill:#e2e8f0,stroke:#64748b,stroke-width:1.5px;
    style UC_ForgotPassword fill:#fef3c7,stroke:#d97706,stroke-width:1.5px;
    style UC_VerifyOTP fill:#fef3c7,stroke:#d97706,stroke-width:1.5px;
    style UC_LoginGoogle fill:#fef3c7,stroke:#d97706,stroke-width:1.5px;
    style Note_WrongPass fill:#ffffff,stroke:#94a3b8,stroke-dasharray: 3 3;
    style Note_NewDevice fill:#ffffff,stroke:#94a3b8,stroke-dasharray: 3 3;
    style Note_Google fill:#ffffff,stroke:#94a3b8,stroke-dasharray: 3 3;
```

---

### 1.2. Mã nguồn PlantUML (PlantUML Source Code)

```plantuml
@startuml uc_dang_nhap
title Sơ đồ Use Case: Đăng nhập - Ứng dụng SmartRide
left to right direction

skinparam packageStyle rectangle
skinparam actorStyle awesome
skinparam shadowing true
skinparam usecase {
    BackgroundColor White
    BorderColor #1E293B
    ArrowColor #2563EB
}

actor "User\n(Khách dùng / Tài xế)" as User
actor "Dịch vụ SMS" as SMS
actor "Google" as Google

rectangle "Ứng dụng SmartRide" {
    usecase "Đăng nhập" as UC_Login #DBEAFE
    usecase "Nhập thông tin đăng nhập" as UC_Input
    usecase "Xác thực tài khoản" as UC_Verify
    usecase "Quên mật khẩu" as UC_Forgot
    usecase "Xác thực OTP" as UC_OTP
    usecase "Đăng nhập bằng Google" as UC_Google

    note left of UC_Forgot : sai mật khẩu
    note left of UC_OTP : Thiết bị mới
    note right of UC_Google : Chọn đăng nhập Google

    ' Kết nối Actor chính
    User -- UC_Login

    ' Quan hệ Include
    UC_Login .> UC_Input : <<include>>
    UC_Login .> UC_Verify : <<include>>

    ' Quan hệ Extend
    UC_Forgot .> UC_Login : <<extend>>
    UC_OTP .> UC_Login : <<extend>>
    UC_Google .> UC_Login : <<extend>>

    ' Kết nối Actor phụ
    UC_OTP -- SMS
    UC_Google -- Google
}
@enduml
```

---

## 2. Danh sách Actors tham gia

| Tên Actor | Phân loại | Mô tả vai trò |
|---|---|---|
| **User (Khách dùng / Tài xế)** | Primary Actor | Người dùng cuối ứng dụng (bao gồm cả Hành khách và Tài xế) thực hiện đăng nhập vào hệ thống để sử dụng các dịch vụ. |
| **Dịch vụ SMS** | Secondary / Supporting Actor | Cổng dịch vụ gửi tin nhắn SMS chứa mã OTP xác minh khi đăng nhập từ thiết bị lạ hoặc khôi phục mật khẩu. |
| **Google** | Secondary / Identity Provider | Hệ thống OAuth 2.0 cung cấp thông tin xác thực danh tính người dùng khi lựa chọn phương thức SSO (Single Sign-On). |

---

## 3. Đặc tả chi tiết Use Case: Đăng nhập (UC_LOGIN)

### 3.1. Thông tin chung
- **Tên Use Case:** Đăng nhập (Login).
- **Mã Use Case:** UC_AUTH_01.
- **Tác nhân chính (Primary Actor):** User (Khách dùng / Tài xế).
- **Tác nhân phụ (Secondary Actors):** Dịch vụ SMS, Google.
- **Mục tiêu:** Cho phép người dùng truy cập vào hệ thống với danh tính đã đăng ký.
- **Tiền điều kiện (Pre-conditions):**
  - Người dùng đã cài đặt và mở ứng dụng SmartRide.
  - Người dùng đã có tài khoản trên hệ thống (hoặc tài khoản Google hợp lệ).
- **Hậu điều kiện (Post-conditions):**
  - Hệ thống cấp JWT Token (Access Token & Refresh Token) lưu trữ trên client.
  - Điều hướng người dùng vào giao diện chính tương ứng với vai trò (Hành khách hoặc Tài xế).

---

### 3.2. Quan hệ giữa các Use Case (Relationships)

#### A. Quan hệ `<<include>>` (Bắt buộc phải thực hiện trong luồng đăng nhập thường)
1. **Nhập thông tin đăng nhập:**
   - Để thực hiện đăng nhập cơ bản, người dùng bắt buộc phải nhập định danh (Số điện thoại / Email) và Mật khẩu.
2. **Xác thực tài khoản:**
   - Hệ thống bắt buộc phải kiểm tra thông tin thông tin đăng nhập trong cơ sở dữ liệu và xác nhận trạng thái tài khoản (Active, Pending, Blocked).

#### B. Quan hệ `<<extend>>` (Kích hoạt khi thỏa mãn điều kiện mở rộng)
1. **Quên mật khẩu:**
   - **Điều kiện mở rộng (Extension Point / Condition):** `sai mật khẩu` hoặc người dùng chủ động chọn *"Quên mật khẩu?"*.
   - **Hành vi mở rộng:** Chuyển sang luồng cấp lại mật khẩu mới qua mã OTP gửi về số điện thoại/email.
2. **Xác thực OTP:**
   - **Điều kiện mở rộng (Extension Point / Condition):** `Thiết bị mới` (Hệ thống phát hiện đăng nhập từ IP, Device Fingerprint hoặc vị trí bất thường).
   - **Hành vi mở rộng:** Kích hoạt gửi OTP qua **Dịch vụ SMS**; người dùng phải nhập đúng OTP mới hoàn tất đăng nhập.
3. **Đăng nhập bằng Google:**
   - **Điều kiện mở rộng (Extension Point / Condition):** `Chọn đăng nhập Google`.
   - **Hành vi mở rộng:** Bỏ qua bước nhập mật khẩu truyền thống, ủy quyền đăng thực qua cổng **Google OAuth 2.0**.

---

### 3.3. Các luồng sự kiện (Flow of Events)

#### Luồng cơ bản (Main Success Flow - Normal Login):
1. Người dùng mở ứng dụng và chọn chức năng **Đăng nhập**.
2. **`<<include>>`** Người dùng nhập Số điện thoại / Email và Mật khẩu.
3. Người dùng nhấn nút **"Đăng nhập"**.
4. **`<<include>>`** Hệ thống xác thực thông tin tài khoản:
   - Kiểm tra định danh tồn tại.
   - So khớp mã hash mật khẩu (bcrypt).
   - Kiểm tra trạng thái tài khoản hoạt động bình thường.
5. Hệ thống khởi tạo phiên làm việc (Session/Token) và phân quyền tương ứng.
6. Hệ thống chuyển hướng người dùng vào màn hình chính.

---

#### Luồng mở rộng 1 (Extension Flow 1 - Đăng nhập Google):
- **Tại bước 2 của luồng chính:** Người dùng bấm nút **"Đăng nhập bằng Google"**.
- Ứng dụng chuyển hướng tới màn hình xác thực của **Google**.
- Người dùng chọn tài khoản Google và cấp quyền.
- **Google** trả về Token xác thực cho hệ thống SmartRide.
- Hệ thống SmartRide so khớp email:
  - Nếu tài khoản đã tồn tại: Cấp phiên đăng nhập.
  - Nếu tài khoản mới: Tự động khởi tạo thông tin người dùng ban đầu.
- Người dùng được chuyển vào trang chính.

---

#### Luồng mở rộng 2 (Extension Flow 2 - Phát hiện thiết bị mới):
- **Sau bước 4 của luồng chính:** Hệ thống nhận diện Device ID / IP chưa từng đăng nhập trước đó.
- Hệ thống gửi mã OTP (6 chữ số) thông qua **Dịch vụ SMS** đến số điện thoại đã đăng ký.
- Màn hình chuyển sang yêu cầu nhập mã OTP xác thực.
- Người dùng nhập mã OTP:
  - Nếu đúng và còn hạn: Hệ thống lưu tin cậy thiết bị và hoàn tất đăng nhập.
  - Nếu sai hoặc quá hạn: Cho phép gửi lại OTP tối đa 3 lần.

---

#### Luồng mở rộng 3 (Extension Flow 3 - Quên mật khẩu do sai mật khẩu):
- **Tại bước 4 của luồng chính:** Người dùng nhập sai mật khẩu nhiều lần hoặc bấm chọn **"Quên mật khẩu"**.
- Hệ thống yêu cầu nhập số điện thoại đăng ký.
- Hệ thống gửi OTP xác minh qua **Dịch vụ SMS**.
- Người dùng nhập đúng OTP và nhập mật khẩu mới (xác nhận lại 2 lần).
- Hệ thống cập nhật mật khẩu mới và yêu cầu đăng nhập lại.
