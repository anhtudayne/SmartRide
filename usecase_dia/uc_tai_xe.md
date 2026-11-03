# SƠ ĐỒ USE CASE: PHÂN HỆ TÀI XẾ (DRIVER) - SMARTRIDE

> Tài liệu mô tả các ca sử dụng dành riêng cho đối tượng **Tài xế (Driver)** trong việc đăng ký định danh, đăng chuyến xe, nhận ghép khách và điều hướng tối ưu hóa lộ trình.

---

## 1. Sơ đồ Use Case Phân hệ Tài xế

### 1.1. Biểu đồ Mermaid (Mermaid Diagram)

```mermaid
graph LR
    %% Actors
    Driver["🚗 Tài xế<br/>(Driver)"]
    MapService["🗺️ Dịch vụ Bản đồ & Định tuyến<br/>(OSRM / Mapbox)"]
    BankService["🏦 Cổng Ngân hàng / Rút tiền"]

    %% Boundary
    subgraph DriverSubsystem ["Phân hệ Tài xế (Driver App)"]
        direction TB

        %% Use Cases
        UC_RegisterDriver(["Đăng ký tài xế & eKYC"])
        UC_UploadDocs(["Tải lên CCCD, GPLX, Đăng ký xe"])
        UC_SetOperatingRoutes(["Đăng ký tuyến đường hoạt động"])

        UC_PublishTrip(["Đăng chuyến xe<br/>(Publish Trip)"])
        UC_SetTripDetails(["Thiết lập điểm đi, đến, số ghế, giá vé"])
        UC_ConfigStrategy(["Chọn chiến lược nhận khách<br/>(Auto Accept / Approval / Invite)"])
        UC_ReturnTrip(["Đăng ký tìm khách chiều về<br/>(Return Trip Matching)"])

        UC_FindRequests(["Tìm & Duyệt yêu cầu hành khách<br/>(Request Pool)"])
        UC_MatchScore(["Xem điểm tương thích Matching Score"])
        UC_AcceptRequest(["Chấp nhận ghép khách (Accept)"])
        UC_RejectRequest(["Từ chối yêu cầu (Reject)"])

        UC_ExecuteTrip(["Thực hiện chuyến đi & Điều hướng"])
        UC_OptimizedNav(["Điều hướng thứ tự đón/trả tối ưu"])
        UC_BroadcastGPS(["Phát tọa độ GPS thời gian thực"])

        UC_Earnings(["Quản lý doanh thu & Ví tiền"])
        UC_Withdraw(["Rút tiền về tài khoản ngân hàng"])
    end

    %% Driver Relations
    Driver --- UC_RegisterDriver
    Driver --- UC_PublishTrip
    Driver --- UC_FindRequests
    Driver --- UC_ExecuteTrip
    Driver --- UC_Earnings

    %% Include Relations
    UC_RegisterDriver -. "«include»" .-> UC_UploadDocs
    UC_RegisterDriver -. "«include»" .-> UC_SetOperatingRoutes
    UC_PublishTrip -. "«include»" .-> UC_SetTripDetails
    UC_FindRequests -. "«include»" .-> UC_MatchScore
    UC_ExecuteTrip -. "«include»" .-> UC_OptimizedNav
    UC_ExecuteTrip -. "«include»" .-> UC_BroadcastGPS

    %% Extend Relations
    UC_ConfigStrategy -. "«extend»" .-> UC_PublishTrip
    UC_ReturnTrip -. "«extend»" .-> UC_PublishTrip
    UC_AcceptRequest -. "«extend»" .-> UC_FindRequests
    UC_RejectRequest -. "«extend»" .-> UC_FindRequests
    UC_Withdraw -. "«extend»" .-> UC_Earnings

    %% External Systems
    UC_SetTripDetails --- MapService
    UC_OptimizedNav --- MapService
    UC_BroadcastGPS --- MapService
    UC_Withdraw --- BankService

    %% Styling
    style DriverSubsystem fill:#f8fafc,stroke:#b45309,stroke-width:2px;
    style UC_RegisterDriver fill:#fef3c7,stroke:#d97706;
    style UC_PublishTrip fill:#fef3c7,stroke:#d97706;
    style UC_FindRequests fill:#fef3c7,stroke:#d97706;
    style UC_ExecuteTrip fill:#fef3c7,stroke:#d97706;
    style UC_Earnings fill:#fef3c7,stroke:#d97706;
```

---

### 1.2. Mã nguồn PlantUML (PlantUML Source Code)

```plantuml
@startuml uc_tai_xe
title Sơ đồ Use Case: Phân hệ Tài xế - SmartRide
left to right direction

skinparam packageStyle rectangle
skinparam actorStyle awesome
skinparam shadowing true

actor "Tài xế\n(Driver)" as Driver
actor "Dịch vụ Bản đồ & Định tuyến" as MapService <<Secondary>>
actor "Hệ thống Ngân hàng" as BankService <<Secondary>>

rectangle "Phân hệ Tài xế - SmartRide" {
    usecase "Đăng ký tài xế & eKYC" as UC_RegisterDriver #FEF3C7
    usecase "Tải hồ sơ: CCCD, GPLX, Cà-vẹt xe" as UC_UploadDocs
    usecase "Đăng ký các tuyến đường hoạt động" as UC_SetRoutes

    usecase "Đăng chuyến xe (Publish Trip)" as UC_PublishTrip #FEF3C7
    usecase "Thiết lập lộ trình, giờ, số ghế, giá" as UC_SetTripDetails
    usecase "Chọn chiến lược nhận khách\n(Auto Accept / Driver Approval)" as UC_Strategy
    usecase "Thiết lập tìm khách chiều về (Return Trip)" as UC_ReturnTrip

    usecase "Tìm kiếm & duyệt yêu cầu hành khách" as UC_FindRequests #FEF3C7
    usecase "Xem điểm tương thích (Matching Score)" as UC_MatchScore
    usecase "Chấp nhận khách ghép (Accept)" as UC_Accept
    usecase "Từ chối yêu cầu (Reject)" as UC_Reject

    usecase "Thực hiện chuyến & Điều hướng" as UC_ExecuteTrip #FEF3C7
    usecase "Điều hướng thứ tự đón/trả tối ưu (TSP)" as UC_OptimizedNav
    usecase "Phát tọa độ vị trí GPS Realtime" as UC_ShareGPS

    usecase "Quản lý doanh thu & Ví" as UC_Earnings #FEF3C7
    usecase "Yêu cầu rút tiền về tài khoản" as UC_Withdraw

    ' Liên kết Actor chính
    Driver -- UC_RegisterDriver
    Driver -- UC_PublishTrip
    Driver -- UC_FindRequests
    Driver -- UC_ExecuteTrip
    Driver -- UC_Earnings

    ' Quan hệ Include
    UC_RegisterDriver .> UC_UploadDocs : <<include>>
    UC_RegisterDriver .> UC_SetRoutes : <<include>>
    UC_PublishTrip .> UC_SetTripDetails : <<include>>
    UC_FindRequests .> UC_MatchScore : <<include>>
    UC_ExecuteTrip .> UC_OptimizedNav : <<include>>
    UC_ExecuteTrip .> UC_ShareGPS : <<include>>

    ' Quan hệ Extend
    UC_Strategy .> UC_PublishTrip : <<extend>>
    UC_ReturnTrip .> UC_PublishTrip : <<extend>>
    UC_Accept .> UC_FindRequests : <<extend>>
    UC_Reject .> UC_FindRequests : <<extend>>
    UC_Withdraw .> UC_Earnings : <<extend>>

    ' Liên kết dịch vụ ngoài
    UC_SetTripDetails -- MapService
    UC_OptimizedNav -- MapService
    UC_ShareGPS -- MapService
    UC_Withdraw -- BankService
}
@enduml
```

---

## 2. Đặc tả các Use Case trọng tâm của Tài xế

### 2.1. UC_DRIV_01: Đăng ký tài xế & Xác thực eKYC
- **Actor chính:** Tài xế.
- **Mục tiêu:** Cung cấp đầy đủ giấy tờ pháp lý để được ban quản trị xét duyệt hành nghề trên nền tảng.
- **Các bước:**
  1. Nhập thông tin cá nhân (Họ tên, SĐT, Email, Số CCCD).
  2. Tải ảnh chụp CCCD/CMND 2 mặt, ảnh chân dung, ảnh Giấy phép lái xe (GPLX), ảnh Đăng ký xe (Cà-vẹt), ảnh chụp xe 3 góc.
  3. Chọn các **"Tuyến đường hoạt động thường xuyên"** (ví dụ: TP.HCM – Đà Lạt, Quảng Ngãi – Đà Nẵng). Thông tin này làm bộ lọc nhận thông báo tự động khi có hành khách đăng yêu cầu mới.

---

### 2.2. UC_DRIV_02: Đăng chuyến xe (Publish Trip)
- **Actor chính:** Tài xế.
- **Actor phụ:** Dịch vụ Bản đồ (Mapbox / OSRM).
- **Mục tiêu:** Đưa chuyến xe lên Marketplace để mở bán ghế trống.
- **Dữ liệu cấu hình:**
  - Điểm xuất phát (Origin), Điểm đến (Destination), Giờ khởi hành.
  - Số lượng ghế trống sẵn sàng chia sẻ, Giá vé niêm yết trên mỗi ghế.
  - Phạm vi đón trả linh hoạt (Pickup & Dropoff Radius, ví dụ 15 - 20 km).
  - Tùy chọn chuyến chiều về (Return Trip) để giảm thiểu xe chạy rỗng (*deadheading*).
  - Chiến lược duyệt khách: *Auto Accept* (tự động nhận nếu điểm phù hợp ≥ ngưỡng) hoặc *Driver Approval Required* (tài xế tự duyệt từng khách).

---

### 2.3. UC_DRIV_03: Điều hướng thứ tự đón/trả tối ưu (Route Optimization Navigation)
- **Actor chính:** Tài xế.
- **Actor phụ:** Dịch vụ Bản đồ.
- **Mục tiêu:** Tối ưu hóa thứ tự ghé các điểm đón và trả khách dọc tuyến đường liên tỉnh.
- **Mô tả:**
  - Thuật toán định tuyến (Route Optimization) giải bài toán người giao hàng có cửa sổ thời gian (VRPTW/TSP) để sắp xếp danh sách điểm dừng hợp lý nhất: đón ai trước, trả ai trước.
  - Bản đồ cập nhật điều hướng từng chặng (turn-by-turn) và tự động tính toán lại lộ trình nếu tài xế đi lệch tuyến.
