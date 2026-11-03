# SƠ ĐỒ USE CASE: PHÂN HỆ QUẢN TRỊ (ADMIN) - SMARTRIDE

> Tài liệu mô tả các ca sử dụng dành riêng cho đối tượng **Quản trị viên (Admin / Operator)** nhằm đảm bảo an toàn, kiểm duyệt hồ sơ và vận hành toàn hệ sinh thái SmartRide.

---

## 1. Sơ đồ Use Case Phân hệ Quản trị

### 1.1. Biểu đồ Mermaid (Mermaid Diagram)

```mermaid
graph LR
    %% Actors
    Admin["🛡️ Quản trị viên<br/>(Admin)"]
    PaymentGateway["💳 Cổng thanh toán<br/>(Xử lý hoàn tiền/phạt)"]
    NotificationService["📢 Dịch vụ Thông báo<br/>(Email / SMS / Push)"]

    %% Boundary
    subgraph AdminSubsystem ["Phân hệ Quản trị (Admin Dashboard)"]
        direction TB

        %% Use Cases
        UC_VerifyDriver(["Phê duyệt hồ sơ tài xế & xe"])
        UC_ReviewDocs(["Kiểm tra CCCD, GPLX, đăng ký xe"])
        UC_ApproveDriver(["Phê duyệt cấp phép hoạt động"])
        UC_RejectDriver(["Từ chối hồ sơ kèm lý do"])

        UC_MonitorTrips(["Giám sát chuyến đi thời gian thực"])
        UC_TrackLiveLocation(["Theo dõi lộ trình & tọa độ xe"])
        UC_EmergencyIntervention(["Can thiệp khẩn cấp / Đình chỉ chuyến"])

        UC_ManageDisputes(["Xử lý khiếu nại & tranh chấp"])
        UC_ReviewTripEvidence(["Xem lịch sử tin nhắn & lộ trình GPS"])
        UC_ExecuteRefund(["Quyết định hoàn tiền cho khách"])
        UC_PenalizeDriver(["Áp dụng chế tài / Khóa tài khoản"])

        UC_Reports(["Báo cáo thống kê & Phân tích"])
        UC_ConfigPlatform(["Cấu hình tham số hệ thống & Hoa hồng"])
    end

    %% Admin Relations
    Admin --- UC_VerifyDriver
    Admin --- UC_MonitorTrips
    Admin --- UC_ManageDisputes
    Admin --- UC_Reports
    Admin --- UC_ConfigPlatform

    %% Include Relations
    UC_VerifyDriver -. "«include»" .-> UC_ReviewDocs
    UC_MonitorTrips -. "«include»" .-> UC_TrackLiveLocation
    UC_ManageDisputes -. "«include»" .-> UC_ReviewTripEvidence

    %% Extend Relations
    UC_ApproveDriver -. "«extend»" .-> UC_VerifyDriver
    UC_RejectDriver -. "«extend»" .-> UC_VerifyDriver
    UC_EmergencyIntervention -. "«extend»<br/>(sự cố bất thường)" .-> UC_MonitorTrips
    UC_ExecuteRefund -. "«extend»" .-> UC_ManageDisputes
    UC_PenalizeDriver -. "«extend»" .-> UC_ManageDisputes

    %% External Systems
    UC_ApproveDriver --- NotificationService
    UC_RejectDriver --- NotificationService
    UC_ExecuteRefund --- PaymentGateway

    %% Styling
    style AdminSubsystem fill:#f8fafc,stroke:#9d174d,stroke-width:2px;
    style UC_VerifyDriver fill:#fce7f3,stroke:#db2777;
    style UC_MonitorTrips fill:#fce7f3,stroke:#db2777;
    style UC_ManageDisputes fill:#fee2e2,stroke:#ef4444;
    style UC_Reports fill:#fce7f3,stroke:#db2777;
    style UC_ConfigPlatform fill:#fce7f3,stroke:#db2777;
```

---

### 1.2. Mã nguồn PlantUML (PlantUML Source Code)

```plantuml
@startuml uc_quan_tri
title Sơ đồ Use Case: Phân hệ Quản trị (Admin) - SmartRide
left to right direction

skinparam packageStyle rectangle
skinparam actorStyle awesome
skinparam shadowing true

actor "Quản trị viên\n(Admin)" as Admin
actor "Cổng thanh toán" as Payment <<Secondary>>
actor "Dịch vụ Thông báo" as Notification <<Secondary>>

rectangle "Phân hệ Quản trị (Admin Dashboard)" {
    usecase "Phê duyệt hồ sơ tài xế & xe" as UC_VerifyDriver #FCE7F3
    usecase "Kiểm tra CCCD, GPLX, Cà-vẹt" as UC_ReviewDocs
    usecase "Phê duyệt tài khoản" as UC_Approve
    usecase "Từ chối hồ sơ kèm lý do" as UC_Reject

    usecase "Giám sát chuyến đi trực tiếp" as UC_MonitorTrips #FCE7F3
    usecase "Xem lộ trình & vị trí realtime" as UC_TrackLive
    usecase "Can thiệp khẩn cấp / Hủy chuyến" as UC_Emergency

    usecase "Xử lý khiếu nại & tranh chấp" as UC_ManageDisputes #FEE2E2
    usecase "Xem bằng chứng & dữ liệu GPS" as UC_ReviewEvidence
    usecase "Thực hiện hoàn cọc / tiền vé" as UC_Refund
    usecase "Xử phạt / Khóa tài xế vi phạm" as UC_Penalty

    usecase "Xem báo cáo & thống kê hệ thống" as UC_Reports #FCE7F3
    usecase "Cấu hình tham số & phí nền tảng" as UC_Config #FCE7F3

    ' Kết nối Actor chính
    Admin -- UC_VerifyDriver
    Admin -- UC_MonitorTrips
    Admin -- UC_ManageDisputes
    Admin -- UC_Reports
    Admin -- UC_Config

    ' Quan hệ Include
    UC_VerifyDriver .> UC_ReviewDocs : <<include>>
    UC_MonitorTrips .> UC_TrackLive : <<include>>
    UC_ManageDisputes .> UC_ReviewEvidence : <<include>>

    ' Quan hệ Extend
    UC_Approve .> UC_VerifyDriver : <<extend>>
    UC_Reject .> UC_VerifyDriver : <<extend>>
    UC_Emergency .> UC_MonitorTrips : <<extend>>
    UC_Refund .> UC_ManageDisputes : <<extend>>
    UC_Penalty .> UC_ManageDisputes : <<extend>>

    ' Kết nối dịch vụ ngoài
    UC_Approve -- Notification
    UC_Reject -- Notification
    UC_Refund -- Payment
}
@enduml
```

---

## 2. Đặc tả các Use Case quản trị chính

### 2.1. UC_ADM_01: Phê duyệt hồ sơ tài xế & phương tiện
- **Mục tiêu:** Thẩm định thông tin pháp lý của đối tác tài xế trước khi cho phép nhận chuyến liên tỉnh nhằm đảm bảo an toàn cho hành khách.
- **Tiêu chuẩn kiểm duyệt:**
  - Ảnh chân dung và ảnh chụp CCCD/CMND khớp thông tin.
  - Hạng Giấy phép lái xe (GPLX B1/B2/D) phù hợp với loại phương tiện (Sedan, SUV 7 chỗ, Limousine).
  - Giấy đăng ký xe còn hiệu lực, biển số xe trùng khớp trên ảnh chụp thực tế.

---

### 2.2. UC_ADM_02: Xử lý khiếu nại & Tranh chấp (Dispute Resolution)
- **Mục tiêu:** Giải quyết các tình huống phát sinh mâu thuẫn giữa hành khách và tài xế (bùng chuyến giờ chót, hủy chuyến không báo trước, tự ý đổi giá vé, thái độ phục vụ kém).
- **Quy trình:**
  1. Tiếp nhận ticket khiếu nại từ ứng dụng phía khách hàng hoặc tài xế.
  2. Truy xuất nhật ký di chuyển (GPS Logs), lịch sử nhắn tin/gọi điện, và mốc thời gian huỷ.
  3. Đưa ra phán quyết: Hoàn trả 100% cọc cho khách, trừ điểm uy tín tài xế hoặc tạm khóa tài khoản nếu vi phạm nghiêm trọng quy chế nền tảng.
