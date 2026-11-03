# SƠ ĐỒ USE CASE: TỔNG QUAN HỆ THỐNG SMARTRIDE

> Tài liệu mô tả bức tranh kiến trúc tổng thể về các ca sử dụng (Use Cases) và sự tương tác giữa các tác nhân (Actors) với nền tảng SmartRide.

---

## 1. Sơ đồ Use Case Tổng quan (System Overview Diagram)

### 1.1. Biểu đồ Mermaid (Mermaid Diagram)

```mermaid
graph LR
    %% Primary Actors
    Passenger["👤 Hành khách<br/>(Passenger)"]
    Driver["🚗 Tài xế<br/>(Driver)"]
    Admin["🛡️ Quản trị viên<br/>(Admin)"]

    %% Secondary Actors
    SMS["📱 Dịch vụ SMS / OTP"]
    Payment["💳 Cổng thanh toán<br/>(VNPay/MoMo/Stripe)"]
    MapAPI["🗺️ Dịch vụ Bản đồ & Định tuyến<br/>(OSRM / Mapbox / Google Maps)"]
    GoogleAuth["🌐 Google OAuth 2.0"]

    %% System Boundary
    subgraph SmartRideSystem ["Hệ thống Nền tảng Đi chung xe SmartRide"]
        direction TB

        %% Authentication & Account
        subgraph Sub_Auth ["1. Quản lý Tài khoản & Xác thực"]
            UC_Auth_Login(["Đăng nhập"])
            UC_Auth_Register(["Đăng ký tài khoản"])
            UC_Auth_Profile(["Quản lý hồ sơ cá nhân"])
        end

        %% Passenger Subsystem
        subgraph Sub_Passenger ["2. Phân hệ Hành khách"]
            UC_Pass_Search(["Tìm kiếm chuyến đi liên tỉnh"])
            UC_Pass_Book(["Đặt ghế & Thanh toán"])
            UC_Pass_PostReq(["Đăng yêu cầu chuyến đi<br/>(Post Ride Request)"])
            UC_Pass_Track(["Theo dõi hành trình Realtime"])
            UC_Pass_Review(["Đánh giá & Phản hồi"])
        end

        %% Driver Subsystem
        subgraph Sub_Driver ["3. Phân hệ Tài xế"]
            UC_Driv_KYC(["Đăng ký tài xế & Xác thực eKYC"])
            UC_Driv_Publish(["Đăng chuyến xe<br/>(Publish Trip)"])
            UC_Driv_Match(["Tìm & Ghép hành khách phù hợp"])
            UC_Driv_Navigate(["Điều hướng đón/trả khách tối ưu"])
            UC_Driv_Earnings(["Quản lý doanh thu & Ví"])
        end

        %% Admin Subsystem
        subgraph Sub_Admin ["4. Phân hệ Quản trị viên"]
            UC_Adm_Verify(["Phê duyệt hồ sơ tài xế & xe"])
            UC_Adm_Monitor(["Giám sát hoạt động chuyến đi"])
            UC_Adm_Dispute(["Xử lý khiếu nại & Tranh chấp"])
            UC_Adm_Stats(["Báo cáo thống kê & Doanh số"])
        end
    end

    %% Passenger Associations
    Passenger --- UC_Auth_Login
    Passenger --- UC_Auth_Register
    Passenger --- UC_Auth_Profile
    Passenger --- UC_Pass_Search
    Passenger --- UC_Pass_Book
    Passenger --- UC_Pass_PostReq
    Passenger --- UC_Pass_Track
    Passenger --- UC_Pass_Review

    %% Driver Associations
    Driver --- UC_Auth_Login
    Driver --- UC_Auth_Register
    Driver --- UC_Driv_KYC
    Driver --- UC_Driv_Publish
    Driver --- UC_Driv_Match
    Driver --- UC_Driv_Navigate
    Driver --- UC_Driv_Earnings

    %% Admin Associations
    Admin --- UC_Adm_Verify
    Admin --- UC_Adm_Monitor
    Admin --- UC_Adm_Dispute
    Admin --- UC_Adm_Stats

    %% Secondary Actors Connections
    UC_Auth_Login --- SMS
    UC_Auth_Login --- GoogleAuth
    UC_Auth_Register --- SMS
    UC_Pass_Book --- Payment
    UC_Driv_Earnings --- Payment
    UC_Pass_Search --- MapAPI
    UC_Pass_Track --- MapAPI
    UC_Driv_Publish --- MapAPI
    UC_Driv_Navigate --- MapAPI

    %% Styling
    style SmartRideSystem fill:#f8fafc,stroke:#1e293b,stroke-width:2px;
    style Sub_Auth fill:#e0f2fe,stroke:#0284c7;
    style Sub_Passenger fill:#f0fdf4,stroke:#16a34a;
    style Sub_Driver fill:#fef3c7,stroke:#d97706;
    style Sub_Admin fill:#fce7f3,stroke:#db2777;
```

---

### 1.2. Mã nguồn PlantUML (PlantUML Source Code)

```plantuml
@startuml uc_tong_quan
title Sơ đồ Use Case Tổng quan - Nền tảng SmartRide
left to right direction

skinparam packageStyle rectangle
skinparam actorStyle awesome
skinparam shadowing true

actor "Hành khách\n(Passenger)" as Passenger
actor "Tài xế\n(Driver)" as Driver
actor "Quản trị viên\n(Admin)" as Admin

actor "Dịch vụ SMS/OTP" as SMS <<Secondary>>
actor "Google OAuth" as GoogleAuth <<Secondary>>
actor "Cổng thanh toán" as Payment <<Secondary>>
actor "Dịch vụ Bản đồ\n(Map/Routing)" as MapService <<Secondary>>

rectangle "Nền tảng SmartRide" {
    package "1. Xác thực & Tài khoản" {
        usecase "Đăng nhập" as UC_Login
        usecase "Đăng ký tài khoản" as UC_Register
        usecase "Quản lý hồ sơ cá nhân" as UC_Profile
    }

    package "2. Phân hệ Hành khách" {
        usecase "Tìm kiếm chuyến đi" as UC_Search
        usecase "Đặt ghế & Thanh toán" as UC_Booking
        usecase "Đăng yêu cầu chuyến\n(Post Ride Request)" as UC_PostRequest
        usecase "Theo dõi hành trình realtime" as UC_Tracking
        usecase "Đánh giá tài xế" as UC_Rating
    }

    package "3. Phân hệ Tài xế" {
        usecase "Đăng ký tài xế & eKYC" as UC_DriverKYC
        usecase "Đăng chuyến xe\n(Publish Trip)" as UC_PublishTrip
        usecase "Tìm & Duyệt ghép khách" as UC_DriverMatch
        usecase "Điều hướng đón/trả tối ưu" as UC_Navigate
        usecase "Quản lý doanh thu & Ví" as UC_Earnings
    }

    package "4. Phân hệ Quản trị (Admin)" {
        usecase "Phê duyệt tài xế & phương tiện" as UC_AdminVerify
        usecase "Giám sát chuyến đi trực tiếp" as UC_AdminMonitor
        usecase "Xử lý khiếu nại & tranh chấp" as UC_AdminDispute
        usecase "Thống kê & Báo cáo hệ thống" as UC_AdminStats
    }
}

' Liên kết Hành khách
Passenger -- UC_Login
Passenger -- UC_Register
Passenger -- UC_Profile
Passenger -- UC_Search
Passenger -- UC_Booking
Passenger -- UC_PostRequest
Passenger -- UC_Tracking
Passenger -- UC_Rating

' Liên kết Tài xế
Driver -- UC_Login
Driver -- UC_Register
Driver -- UC_DriverKYC
Driver -- UC_PublishTrip
Driver -- UC_DriverMatch
Driver -- UC_Navigate
Driver -- UC_Earnings

' Liên kết Quản trị viên
Admin -- UC_AdminVerify
Admin -- UC_AdminMonitor
Admin -- UC_AdminDispute
Admin -- UC_AdminStats

' Liên kết dịch vụ thứ ba
UC_Login -- SMS
UC_Login -- GoogleAuth
UC_Register -- SMS
UC_Booking -- Payment
UC_Earnings -- Payment
UC_Search -- MapService
UC_PublishTrip -- MapService
UC_Navigate -- MapService
UC_Tracking -- MapService

@enduml
```

---

## 2. Bảng tổng hợp vai trò của các Actors

| Tên Actor | Loại | Mô tả vai trò |
|---|---|---|
| **Hành khách (Passenger)** | Primary | Người có nhu cầu di chuyển đường dài, tìm kiếm chuyến xe có sẵn hoặc đăng yêu cầu đi xe ghép. |
| **Tài xế (Driver)** | Primary | Chủ phương tiện công bố hành trình dự kiến (hoặc tìm yêu cầu chuyến đi) để bán số ghế trống nhằm tối ưu chi phí. |
| **Quản trị viên (Admin)** | Primary | Người vận hành hệ thống, thẩm định hồ sơ pháp lý, giám sát an toàn và giải quyết khiếu nại. |
| **Dịch vụ SMS / OTP** | Secondary | Dịch vụ gửi mã OTP bảo mật qua SMS để định danh số điện thoại. |
| **Google OAuth 2.0** | Secondary | Đơn vị cung cấp xác thực đăng nhập nhanh Single Sign-On. |
| **Cổng thanh toán** | Secondary | VNPay / MoMo / Stripe đảm bảo thanh toán cọc/toàn bộ và rút tiền của tài xế. |
| **Dịch vụ Bản đồ & Định tuyến** | Secondary | Mapbox / OSRM / Google Maps cung cấp tính toán tọa độ, khoảng cách km, thời gian di chuyển, và lộ trình tối ưu đón/trả. |

---

## 3. Các phân hệ chức năng chính

1. **Phân hệ Xác thực & Định danh:** Chi tiết xem tại [uc_dang_nhap.md](file:///d:/D/HocKy7/DoAn-HK7/SmartRide/usecase_dia/uc_dang_nhap.md).
2. **Phân hệ Hành khách:** Chi tiết xem tại [uc_hanh_khach.md](file:///d:/D/HocKy7/DoAn-HK7/SmartRide/usecase_dia/uc_hanh_khach.md).
3. **Phân hệ Tài xế:** Chi tiết xem tại [uc_tai_xe.md](file:///d:/D/HocKy7/DoAn-HK7/SmartRide/usecase_dia/uc_tai_xe.md).
4. **Phân hệ Quản trị:** Chi tiết xem tại [uc_quan_tri.md](file:///d:/D/HocKy7/DoAn-HK7/SmartRide/usecase_dia/uc_quan_tri.md).
