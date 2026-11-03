# SƠ ĐỒ USE CASE: PHÂN HỆ HÀNH KHÁCH (PASSENGER) - SMARTRIDE

> Tài liệu mô tả các ca sử dụng dành riêng cho đối tượng **Hành khách (Passenger)** trong việc tìm kiếm, đặt chỗ, đăng yêu cầu và trải nghiệm chuyến đi liên tỉnh.

---

## 1. Sơ đồ Use Case Phân hệ Hành khách

### 1.1. Biểu đồ Mermaid (Mermaid Diagram)

```mermaid
graph LR
    %% Actors
    Passenger["👤 Hành khách<br/>(Passenger)"]
    MapService["🗺️ Dịch vụ Bản đồ / Định tuyến"]
    Payment["💳 Cổng thanh toán trực tuyến"]

    %% Boundary
    subgraph PassengerSubsystem ["Phân hệ Hành khách (Passenger App)"]
        direction TB

        %% Use Cases
        UC_Search(["Tìm kiếm chuyến xe liên tỉnh"])
        UC_InputRoute(["Nhập điểm đón & điểm đến"])
        UC_Filter(["Lọc & Sắp xếp kết quả<br/>(Giá rẻ, Nhanh nhất, Ít detour)"])
        UC_WhyTrip(["Xem giải thích độ phù hợp<br/>('Why this trip?')"])

        UC_Book(["Đặt ghế & Giữ chỗ"])
        UC_SelectSeat(["Chọn số lượng ghế & hành lý"])
        UC_Pay(["Thanh toán tiền cọc/vé"])

        UC_PostRequest(["Đăng yêu cầu chuyến đi<br/>(Post Ride Request)"])
        UC_SuggestPrice(["Đề xuất khoảng giá & thời gian"])

        UC_Track(["Theo dõi chuyến đi Realtime"])
        UC_ShareRoute(["Chia sẻ hành trình cho người thân"])

        UC_Cancel(["Hủy đặt chỗ"])
        UC_Refund(["Hoàn tiền theo chính sách"])

        UC_Review(["Đánh giá & chấm điểm chuyến đi"])
    end

    %% Passenger Relations
    Passenger --- UC_Search
    Passenger --- UC_Book
    Passenger --- UC_PostRequest
    Passenger --- UC_Track
    Passenger --- UC_Cancel
    Passenger --- UC_Review

    %% Include Relations
    UC_Search -. "«include»" .-> UC_InputRoute
    UC_Book -. "«include»" .-> UC_SelectSeat
    UC_Book -. "«include»" .-> UC_Pay
    UC_PostRequest -. "«include»" .-> UC_SuggestPrice

    %% Extend Relations
    UC_Filter -. "«extend»" .-> UC_Search
    UC_WhyTrip -. "«extend»" .-> UC_Search
    UC_ShareRoute -. "«extend»" .-> UC_Track
    UC_Refund -. "«extend»<br/>(trước giờ khởi hành)" .-> UC_Cancel

    %% Secondary Actors
    UC_InputRoute --- MapService
    UC_Track --- MapService
    UC_Pay --- Payment
    UC_Refund --- Payment

    %% Styling
    style PassengerSubsystem fill:#f8fafc,stroke:#0f766e,stroke-width:2px;
    style UC_Search fill:#ccfbf1,stroke:#0d9488;
    style UC_Book fill:#ccfbf1,stroke:#0d9488;
    style UC_PostRequest fill:#ccfbf1,stroke:#0d9488;
    style UC_Track fill:#ccfbf1,stroke:#0d9488;
    style UC_Cancel fill:#fee2e2,stroke:#ef4444;
    style UC_Review fill:#fef3c7,stroke:#f59e0b;
```

---

### 1.2. Mã nguồn PlantUML (PlantUML Source Code)

```plantuml
@startuml uc_hanh_khach
title Sơ đồ Use Case: Phân hệ Hành khách - SmartRide
left to right direction

skinparam packageStyle rectangle
skinparam actorStyle awesome
skinparam shadowing true

actor "Hành khách\n(Passenger)" as Passenger
actor "Dịch vụ Bản đồ" as MapService <<Secondary>>
actor "Cổng thanh toán" as Payment <<Secondary>>

rectangle "Phân hệ Hành khách - SmartRide" {
    usecase "Tìm kiếm chuyến xe" as UC_Search #E0F2FE
    usecase "Nhập điểm đón và điểm đến" as UC_InputRoute
    usecase "Lọc & sắp xếp kết quả" as UC_Filter
    usecase "Xem lý do gợi ý ('Why this trip?')" as UC_WhyTrip

    usecase "Đặt ghế & Giữ chỗ" as UC_Book #E0F2FE
    usecase "Chọn số lượng ghế & hành lý" as UC_SelectSeats
    usecase "Thanh toán đặt cọc / tiền vé" as UC_Pay

    usecase "Đăng yêu cầu chuyến đi\n(Post Ride Request)" as UC_PostReq #E0F2FE
    usecase "Cấu hình khung giờ & khoảng giá" as UC_ConfigPrice

    usecase "Theo dõi chuyến đi Realtime" as UC_Track #E0F2FE
    usecase "Chia sẻ lộ trình cho người thân" as UC_Share

    usecase "Hủy đặt chỗ" as UC_Cancel #FEE2E2
    usecase "Hoàn cọc theo chính sách" as UC_Refund

    usecase "Đánh giá tài xế & chuyến đi" as UC_Review #FEF3C7

    ' Liên kết Actor chính
    Passenger -- UC_Search
    Passenger -- UC_Book
    Passenger -- UC_PostReq
    Passenger -- UC_Track
    Passenger -- UC_Cancel
    Passenger -- UC_Review

    ' Quan hệ Include
    UC_Search .> UC_InputRoute : <<include>>
    UC_Book .> UC_SelectSeats : <<include>>
    UC_Book .> UC_Pay : <<include>>
    UC_PostReq .> UC_ConfigPrice : <<include>>

    ' Quan hệ Extend
    UC_Filter .> UC_Search : <<extend>>
    UC_WhyTrip .> UC_Search : <<extend>>
    UC_Share .> UC_Track : <<extend>>
    UC_Refund .> UC_Cancel : <<extend>>
    note on link : Hủy trước giờ quy định

    ' Liên kết dịch vụ ngoài
    UC_InputRoute -- MapService
    UC_Track -- MapService
    UC_Pay -- Payment
    UC_Refund -- Payment
}
@enduml
```

---

## 2. Đặc tả các Use Case cốt lõi

### 2.1. UC_PASS_01: Tìm kiếm chuyến xe (Search Trips)
- **Actor chính:** Hành khách.
- **Actor phụ:** Dịch vụ Bản đồ (Mapbox / OSRM).
- **Mục tiêu:** Tìm danh sách chuyến xe phù hợp với hành trình và thời gian mong muốn.
- **Quan hệ `<<include>>`:** *Nhập điểm đón & điểm đến* (autocomplete địa danh, pin marker trên bản đồ).
- **Quan hệ `<<extend>>`:**
  - *Lọc & sắp xếp kết quả:* Theo giá rẻ nhất, thời gian nhanh nhất, ít lệch tuyến (detour) nhất, đánh giá tài xế cao nhất.
  - *Xem "Why this trip?":* Hệ thống hiển thị minh bạch lý do đề xuất (tỷ lệ trùng tuyến %, thời gian chênh lệch, độ tiết kiệm chi phí so với xe riêng).

---

### 2.2. UC_PASS_02: Đặt ghế & Thanh toán (Book & Pay)
- **Actor chính:** Hành khách.
- **Actor phụ:** Cổng thanh toán (VNPay / MoMo).
- **Mục tiêu:** Khóa ghế trống và thanh toán cọc/toàn bộ số tiền chuyến đi.
- **Luồng xử lý:**
  1. Hành khách chọn chuyến xe từ danh sách kết quả.
  2. Hệ thống kiểm tra số ghế trống theo thời gian thực (optimistic locking chống race condition).
  3. Hành khách chọn số ghế, điểm đón/trả cụ thể và hành lý mang theo.
  4. Hệ thống tính toán tổng tiền dựa trên số km thực tế và công thức chia sẻ chi phí.
  5. Hành khách thanh toán qua cổng trực tuyến; hệ thống ghi nhận trạng thái `BOOKED` hoặc `CONFIRMED`.

---

### 2.3. UC_PASS_03: Đăng yêu cầu chuyến đi (Post Ride Request)
- **Actor chính:** Hành khách.
- **Mục tiêu:** Khi không có chuyến xe nào sẵn có phù hợp, hành khách chủ động đăng nhu cầu lên **Request Pool**.
- **Đặc tả nghiệp vụ:**
  - Nhập điểm xuất phát, điểm đến, ngày giờ di chuyển linh hoạt (Departure Window).
  - Chọn khoảng giá mong muốn và số lượng ghế cần.
  - Hệ thống tự động phân loại và gửi thông báo đẩy đến các tài xế đã đăng ký tuyến đường tương ứng.
