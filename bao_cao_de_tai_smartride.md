# BÁO CÁO MÔ TẢ Ý TƯỞNG ĐỀ TÀI

## **XÂY DỰNG NỀN TẢNG KẾT NỐI ĐI CHUNG XE LIÊN TỈNH VỚI THUẬT TOÁN GHÉP NỐI HÀNH KHÁCH – TÀI XẾ ĐA TIÊU CHÍ VÀ TỐI ƯU HÓA HÀNH TRÌNH**

**Tên tiếng Anh:** *Design and Development of an Intercity Ride-Pooling Platform with Multi-Criteria Passenger-Driver Matching and Route Optimization*

**Tên ứng dụng:** SmartRide

---

## MỤC LỤC

1. [Giới thiệu tổng quan](#1-giới-thiệu-tổng-quan)
2. [Bối cảnh thực tế và hiện trạng thị trường](#2-bối-cảnh-thực-tế-và-hiện-trạng-thị-trường)
3. [Xác định vấn đề cần giải quyết](#3-xác-định-vấn-đề-cần-giải-quyết)
4. [Định vị đề tài – Thoát khỏi bóng "sao chép Grab"](#4-định-vị-đề-tài--thoát-khỏi-bóng-sao-chép-grab)
5. [Tổng quan ứng dụng SmartRide](#5-tổng-quan-ứng-dụng-smartride)
6. [Mô hình hoạt động: Supply–Demand Marketplace](#6-mô-hình-hoạt-động-supplydemand-marketplace)
7. [Mô tả chi tiết chức năng](#7-mô-tả-chi-tiết-chức-năng)
8. [Cơ chế giá và Phạm vi đón trả](#8-cơ-chế-giá-và-phạm-vi-đón-trả)
9. [Hệ thống Intelligent Ride Matching](#9-hệ-thống-intelligent-ride-matching)
10. [Route Optimization và Return Trip Matching](#10-route-optimization-và-return-trip-matching)
11. [Kiến trúc hệ thống](#11-kiến-trúc-hệ-thống)
12. [Công nghệ dự kiến](#12-công-nghệ-dự-kiến)
13. [Phân chia giai đoạn phát triển](#13-phân-chia-giai-đoạn-phát-triển)
14. [Mục tiêu dự án](#14-mục-tiêu-dự-án)
15. [Kết luận](#15-kết-luận)

---

## 1. Giới thiệu tổng quan

SmartRide **không phải là một ứng dụng gọi xe** theo mô hình truyền thống (*ride-hailing*) như Grab hay Be — nơi hành khách yêu cầu và hệ thống tìm tài xế gần nhất. SmartRide là một **nền tảng kết nối đi chung xe liên tỉnh (Carpooling/Ride-Pooling Platform)** phục vụ nhu cầu di chuyển đường dài và du lịch, trong đó:

- **Tài xế chủ động công bố chuyến đi** mà mình dự kiến thực hiện (ví dụ: TP.HCM → Đà Lạt, 5h30 sáng Chủ Nhật, còn 4 ghế trống).
- **Hành khách tìm kiếm, chọn lựa, hoặc đăng yêu cầu chuyến đi** để được ghép vào các chuyến xe phù hợp.
- **Hệ thống Intelligent Matching** tự động phân tích và ghép nối hành khách – tài xế dựa trên nhiều tiêu chí: lộ trình, thời gian, số ghế, độ lệch tuyến, điểm đánh giá...
- **Route Optimization** tối ưu thứ tự đón/trả khách, giảm thiểu quãng đường vòng.
- **Return Trip Matching** tìm hành khách cho chiều về, giảm quãng đường xe chạy rỗng (*deadheading*).

> **Một câu mô tả cốt lõi:** SmartRide là nền tảng kết nối nhu cầu di chuyển liên tỉnh/du lịch với các chuyến xe do tài xế chủ động công bố, sử dụng thuật toán ghép nối thông minh và tối ưu hóa lộ trình để ghép nhiều hành khách vào cùng một hành trình — đồng thời tối ưu thời gian chờ, độ lệch tuyến, mức sử dụng ghế và khả năng tìm khách chiều về.

---

## 2. Bối cảnh thực tế và hiện trạng thị trường

### 2.1. Khoảng trống thị trường

Thị trường gọi xe nội thành Việt Nam đã **bão hòa** và bị chi phối bởi các nền tảng lớn (Grab, Be, Gojek). Tuy nhiên, nhu cầu di chuyển **liên tỉnh** — đặc biệt các tuyến phổ biến như TP.HCM – Vũng Tàu, TP.HCM – Đà Lạt, Hà Nội – Hải Phòng, Quảng Ngãi – Đà Nẵng, hoặc nhu cầu sinh viên về quê cuối tuần — vẫn chủ yếu được giải quyết **tự phát** thông qua các hội nhóm Facebook và Zalo.

### 2.2. Thực trạng hiện nay — So sánh 3 kênh

| Tiêu chí | Hội nhóm Facebook/Zalo | Grab / Be | Giải pháp SmartRide |
|---|---|---|---|
| **Số lượng lựa chọn** | Nhiều nhưng không có hệ thống | Có nhưng giá cao cho liên tỉnh | Đặt trước chuyến liên tỉnh, hệ thống gợi ý ghép tự động |
| **An toàn** | Không xác thực danh tính, dễ bị bùng cọc | Xác thực tốt | Xác thực 2 chiều (eKYC, SĐT) |
| **Giá cả** | Không minh bạch, thỏa thuận miệng | Quá cao nếu không ghép khách | Chia sẻ chi phí tự động, minh bạch theo km thực đi |
| **Ghép khách** | Thủ công, spam comment | GrabShare chủ yếu nội thành | Ghép thông minh dựa trên lộ trình + thời gian + nhiều tiêu chí |
| **Trải nghiệm** | Bài viết bị trôi, mất thời gian | Tốt nhưng không tối ưu cho liên tỉnh | Marketplace chuyên biệt cho liên tỉnh/du lịch |

### 2.3. Điểm nghẽn trên mạng xã hội

**Về phía người đi (hành khách):**
- Dễ bị bùng chuyến, tài xế nhồi nhét khách.
- Khó xác minh danh tính và mức độ an toàn của tài xế.
- Giá cả mập mờ, không minh bạch, hay thay đổi vào giờ chót.
- Không có công cụ theo dõi chuyến đi theo thời gian thực.

**Về phía tài xế / chủ xe tiện chuyến:**
- Mất thời gian đăng bài thủ công, trùng lặp trên nhiều nhóm.
- Spam comment, khó quản lý khách và xác nhận chỗ.
- Không thể tối ưu số ghế trống dọc đường cao tốc/quốc lộ.
- Xe thường chạy rỗng chiều về (*deadheading*), lãng phí chi phí.

### 2.4. Kết quả khảo sát sơ bộ

Dựa trên trải nghiệm thực tế của các thành viên nhóm cùng khảo sát bạn bè, người thân:

- **Tỉ lệ có nhu cầu** đi xe ghép vào cuối tuần hoặc dịp lễ: **cao**, đặc biệt với sinh viên và người lao động xa quê.
- **3 băn khoăn lớn nhất:**
  1. **An toàn / xác thực tài xế** — Ai lái? Có đáng tin không?
  2. **Độ đúng giờ** — Có bị chờ lâu hay hủy chuyến không?
  3. **Tính rõ ràng của giá vé** — Giá bao nhiêu? Có phát sinh thêm không?

### 2.5. Bối cảnh du lịch nội địa

Thị trường du lịch nội địa Việt Nam đủ lớn để trở thành bối cảnh ứng dụng: năm 2025, Việt Nam ghi nhận khoảng **137,5 triệu lượt** khách nội địa (theo Cục Du lịch Quốc gia Việt Nam). Nhu cầu di chuyển đến các điểm du lịch bằng xe riêng/xe ghép là rất phổ biến, đặc biệt ở các tuyến chưa có vận tải công cộng tiện lợi.

---

## 3. Xác định vấn đề cần giải quyết

### 3.1. Vấn đề chính

> *"Làm thế nào để ghép hành khách và tài xế sao cho đồng thời: giảm thời gian chờ của hành khách, giảm quãng đường chạy rỗng (deadheading) của tài xế, và tăng tỷ lệ sử dụng ghế?"*

Đây là **câu hỏi nghiên cứu (Research Question)** cốt lõi của đề tài. Ứng dụng SmartRide chính là nền tảng để hiện thực hóa lời giải cho câu hỏi này.

### 3.2. Giá trị cốt lõi nhắm tới

| Giá trị | Mô tả |
|---|---|
| **Xác thực danh tính 2 chiều** | eKYC / xác thực SĐT cho cả hành khách lẫn tài xế |
| **Ghép nối thông minh** | Tài xế đăng lịch trình gốc → hệ thống tính toán và gợi ý các hành khách có lộ trình đi chung (điểm đón/trả nằm trong bán kính lệch đường cho phép) |
| **Chia sẻ chi phí minh bạch** | Tự động tính giá dựa trên số km từng người thực đi |
| **Tối ưu lộ trình** | Tính thứ tự đón/trả tối ưu, giảm quãng đường vòng |
| **Giảm deadheading** | Tìm hành khách cho chiều về, tăng hiệu suất sử dụng xe |

---

## 4. Định vị đề tài – Thoát khỏi bóng "sao chép Grab"

### 4.1. SmartRide KHÔNG PHẢI là Grab thu nhỏ

Đề tài **không hướng tới** việc xây dựng một nền tảng ride-hailing đại trà giống Grab. Sự khác biệt cốt lõi nằm ở:

| Tiêu chí | Grab (Ride-hailing) | SmartRide (Ride-pooling liên tỉnh) |
|---|---|---|
| **Bài toán chính** | Tìm tài xế gần nhất | Ghép nhiều hành khách vào cùng một hành trình theo lịch trình |
| **Phạm vi** | Nội thành, real-time | Liên tỉnh, đặt trước theo lịch |
| **Cơ chế cung** | Tài xế chờ nhận request | Tài xế **chủ động đăng chuyến** trước |
| **Cơ chế cầu** | Hành khách yêu cầu → hệ thống tìm | Hành khách tìm chuyến **hoặc** đăng yêu cầu |
| **Thuật toán** | Nearest driver matching | Multi-criteria matching + Route Optimization |
| **Loại chuyến** | Chủ yếu Private | Private / Shared / Group / Open Trip |
| **Chiều về** | Không xét | Return Trip Matching — tìm khách chiều về |

### 4.2. Tuyên bố định vị

> *"Đồ án không hướng tới việc xây dựng một nền tảng ride-hailing đại trà như Grab, mà tập trung giải quyết bài toán **ghép chuyến liên tỉnh theo lịch trình** với mục tiêu **tối ưu hóa việc sử dụng phương tiện** và **giảm quãng đường xe chạy rỗng**."*

### 4.3. Tại sao chọn liên tỉnh thay vì nội thành?

- **Nội thành:** Rất dễ bị hỏi *"Tại sao không dùng Grab?"* — khó bảo vệ tính mới.
- **Liên tỉnh:** Bản chất bài toán **thay đổi hoàn toàn**:
  - Chuyến đi **có lịch trình** (scheduled trip), không phải real-time ngay lập tức.
  - Hành khách cho phép **khung giờ linh hoạt** (ví dụ: 6:00–7:00).
  - Có **nhiều điểm đón** dọc tuyến (A → B → C → Destination).
  - Có thể ghép **nhiều hành khách** vào 1 xe.
  - Có bài toán **tìm khách chiều về**.
  - Bài toán trở thành: **Vehicle Routing + Ride Pooling + Matching + Scheduling**.

### 4.4. Sáu điểm đổi mới (Innovation) so với thị trường

| # | Innovation | Mô tả |
|---|---|---|
| 1 | **Driver-Published Trip Marketplace** | Tài xế chủ động công bố chuyến đi → hành khách khám phá và đặt chỗ. Khác hoàn toàn với mô hình "khách gọi → tài xế nhận". |
| 2 | **Multi-Criteria Intelligent Ride Matching** | Ghép nối dựa trên nhiều tiêu chí (lộ trình, thời gian, sức chứa, độ lệch tuyến, đánh giá tài xế...) chứ không chỉ khoảng cách gần nhất. |
| 3 | **Dynamic Ride Pooling** | Hành khách mới có thể được chèn vào một chuyến xe đang mở nếu thỏa mãn các ràng buộc (sức chứa, thời gian, detour). |
| 4 | **Tourism-Oriented Route Matching** | Matching theo vùng du lịch (*destination zone*), khung giờ, nhóm khách, hành lang tuyến đường — phục vụ đúng nhu cầu di chuyển đến điểm du lịch. |
| 5 | **Return Trip Matching** | Tự động tìm hành khách cho chiều về, giảm deadheading, biến chuyến một chiều thành Round-trip Mobility Optimization. |
| 6 | **Meeting Point Optimization** | Đề xuất điểm gặp chung cho nhiều hành khách thay vì đón door-to-door, giúp giảm thời gian đón và tăng khả năng ghép. |

---

## 5. Tổng quan ứng dụng SmartRide

### 5.1. Bảng tổng quan

| Hạng mục | Mô tả |
|---|---|
| **Tên ứng dụng** | SmartRide |
| **Loại hệ thống** | Intercity & Tourism Ride-Pooling Platform |
| **Đối tượng chính** | Hành khách đi liên tỉnh / du lịch + Tài xế có chuyến đi dự kiến |
| **Bài toán chính** | Kết nối người có nhu cầu di chuyển với các chuyến xe phù hợp thông qua marketplace hai chiều |
| **Domain** | Du lịch và di chuyển liên tỉnh |
| **Loại chuyến** | Private / Shared / Group Trip / Open Trip |
| **Điểm nhấn kỹ thuật** | Intelligent Ride Matching + Route Optimization + Return Trip Matching |
| **Realtime** | GPS tracking, trạng thái chuyến, ETA cập nhật liên tục |
| **AI** | Conversational booking / assistant — **không phải** innovation chính, chỉ là interaction layer |
| **ML** | Giai đoạn sau: demand prediction, ETA correction, cancellation prediction |
| **Optimization** | **Phần kỹ thuật quan trọng nhất** — lõi thông minh của hệ thống |

### 5.2. Các vai trò trong hệ thống

| Vai trò | Mô tả |
|---|---|
| **Passenger** (Hành khách) | Tìm chuyến, đặt chỗ, tham gia shared/group trip, theo dõi hành trình, đánh giá |
| **Trip Host** | Người tạo Group Trip, mời thành viên và tìm xe cho cả nhóm |
| **Driver** (Tài xế) | Đăng chuyến, mở ghế trống, nhận/chấp nhận hành khách, điều hướng |
| **Admin** | Quản lý người dùng, tài xế, phương tiện, chuyến đi, xử lý khiếu nại |
| **Matching Engine** | "Bộ não" tìm phương án ghép tối ưu (là thành phần hệ thống, không phải người dùng) |
| **Optimization Engine** | Tối ưu route, thứ tự pickup/drop-off, chiều về |

### 5.3. Phân loại chuyến đi

| Loại | Ý nghĩa |
|---|---|
| **Private** | Một booking chiếm toàn bộ xe — hành khách không chia sẻ với ai |
| **Shared** | Hành khách chia xe với hành khách khác — giá rẻ hơn |
| **Group Trip** | Một nhóm hành khách (bạn bè/gia đình) cùng tạo một chuyến đi chung |
| **Open Trip** | Tài xế chủ động mở chuyến và bán các ghế còn trống trên marketplace |

---

## 6. Mô hình hoạt động: Supply–Demand Marketplace

### 6.1. Hai chiều cung – cầu cùng tồn tại

SmartRide hoạt động như một **Mobility Marketplace**, không phải mô hình một chiều như ride-hailing truyền thống:

```
                     SMART RIDE MARKETPLACE

              ┌─────────────────────────────┐
              │                             │
              ▼                             ▼

    DRIVER PUBLISHES                PASSENGER REQUESTS
         TRIP                           TRIP
          │                              │
          ▼                              ▼
      Trip Pool                    Request Pool
          │                              │
          └──────────────┬───────────────┘
                         ▼
               INTELLIGENT MATCHING
                         │
                         ▼
                  FEASIBLE MATCHES
                         │
                         ▼
                      BOOKING
```

|  | Hành khách | Tài xế |
|---|---|---|
| **Chủ động tìm** | Tìm các chuyến đã được tài xế đăng | Tìm các yêu cầu chuyến đi mà hành khách đã đăng |
| **Chủ động đăng** | Đăng yêu cầu chuyến đi (Post Ride Request) | Đăng chuyến xe (Publish Trip) |
| **Hệ thống hỗ trợ** | Intelligent Matching gợi ý chuyến phù hợp | Intelligent Matching gợi ý hành khách phù hợp |

### 6.2. Ba tình huống thực tế

**Tình huống 1 — Tài xế đăng trước, Hành khách tìm thấy** *(Cơ chế chính)*

> Tài xế D1 đăng chuyến: TP.HCM → Đà Lạt, 05:30, 7 chỗ.
> Hành khách P1 tìm kiếm: TP.HCM → Đà Lạt, 05:00–06:30.
> → Hệ thống đề xuất chuyến của D1. P1 đặt 2 ghế. **Không cần tài xế duyệt** (nếu chế độ Auto Accept).

**Tình huống 2 — Hành khách đăng yêu cầu, Tài xế nhận** *(Demand-driven matching)*

> Hành khách P2 không tìm thấy chuyến phù hợp → Đăng yêu cầu (**Post Ride Request**) lên hệ thống: TP.HCM → Đà Lạt, 20/09, 3 người.
>
> Yêu cầu này được đưa vào **Request Pool** và hiển thị trên hệ thống.
>
> **Cơ chế thông báo cho tài xế:** Trong ứng dụng phía tài xế, mỗi tài xế đã **đăng ký trước các tuyến đường hoạt động** của mình (ví dụ: tài xế D8 đã tích chọn *"chuyên tuyến TP.HCM – Đà Lạt"*). Khi có yêu cầu chuyến đi mới xuất hiện trên tuyến đường mà tài xế đã đăng ký, hệ thống sẽ **tự động gửi thông báo** đến đúng nhóm tài xế phù hợp — không gửi tràn lan cho tất cả.
>
> Tài xế D8 nhận thông báo: *"Có yêu cầu chuyến mới phù hợp với tuyến của bạn"*.
> D8 xem chi tiết: 3 hành khách, điểm đón Thủ Đức, lệch tuyến +12 phút, doanh thu ước tính.
> → D8 chấp nhận (**Accept**) hoặc bỏ qua.
>
> Ngoài ra, tài xế cũng có thể **chủ động vào mục "Find Passenger Requests"** để duyệt danh sách các yêu cầu chuyến đi trên các tuyến mình quan tâm.

**Tình huống 3 — Cả hai tồn tại đồng thời** *(Tình huống hay nhất)*

> D1 đã đăng chuyến, P1 đặt 2 ghế. Còn 4 ghế.
> P2 đăng yêu cầu → Hệ thống phát hiện D1 phù hợp → Đề xuất cho D1 → D1 chấp nhận.
> P3 tìm kiếm → Hệ thống tính route mới → Phát hiện có thể chèn P3 mà chỉ lệch +8 phút → Đề xuất.
> → **Matching Engine ghép 3 hành khách vào 1 chuyến**, Route Optimization tìm thứ tự đón tối ưu.

---

## 7. Mô tả chi tiết chức năng

### 7.1. Chức năng phía Hành khách (Passenger App)

#### 7.1.1. Tìm chuyến

Hành khách nhập thông tin tìm kiếm chi tiết:

| Trường | Ví dụ | Ghi chú |
|---|---|---|
| Điểm xuất phát (From) | TP.HCM | GPS / nhập thủ công |
| Điểm đến (To) | Đà Lạt | Hỗ trợ destination zone (ví dụ: "Mũi Né" → cả vùng du lịch Mũi Né) |
| Ngày (Date) | 12/09/2026 | |
| Khung giờ (Departure Window) | 05:00–07:00 | Cho phép linh hoạt |
| Số hành khách (Passengers) | 3 | |
| Loại chuyến (Trip Type) | Shared | Private / Shared / Group |
| Độ lệch tuyến tối đa (Max Detour) | 20 phút | *"Tôi chấp nhận đi vòng tối đa 20 phút nếu rẻ hơn"* |
| Hình thức đón (Pickup Preference) | Door-to-door / Meeting Point | |
| Hành lý (Luggage) | 3 hành lý | |
| Loại xe (Vehicle) | 4–7 chỗ | |

#### 7.1.2. Xem kết quả tìm kiếm

Kết quả được sắp xếp theo nhiều tiêu chí — hành khách có thể chọn:

- **Best Match** — phương án phù hợp nhất tổng thể
- **Cheapest** — giá thấp nhất
- **Fastest** — thời gian nhanh nhất
- **Least Detour** — ít lệch tuyến nhất
- **Highest Rated** — tài xế đánh giá cao nhất

Mỗi kết quả hiển thị:

| Thông tin | Ví dụ |
|---|---|
| Tên tài xế | Minh |
| Khởi hành | 05:30 |
| Giá/người | 280.000đ |
| Ghế trống | 3/7 |
| Độ lệch tuyến | +8 phút |
| Thời gian ước tính (ETA) | 3h20 |
| Đánh giá | ★★★★★ |
| Loại xe | SUV 7 chỗ |
| Điểm phù hợp | Best Match – 95% |

#### 7.1.3. Tính năng "Why this trip?" (Tại sao chuyến này?)

Giúp hành khách hiểu lý do hệ thống đề xuất:

```
✓ Departure time phù hợp
✓ Tuyến đường trùng 92%
✓ Còn 3 ghế
✓ Detour chỉ 8 phút
✓ Driver rating 4.9
✓ Giá thấp hơn 12% so với Private
```

#### 7.1.4. Đăng yêu cầu chuyến đi (Post Ride Request)

Khi không tìm thấy chuyến phù hợp hoặc không hài lòng với các kết quả tìm kiếm, hành khách có thể **đăng yêu cầu chuyến đi** lên hệ thống:

| Trường | Giá trị |
|---|---|
| From | TP.HCM |
| To | Đà Lạt |
| Date | 20/09 |
| Time window | 05:00–06:30 |
| Passengers | 3 |
| **Khoảng giá mong muốn** | 200.000đ – 400.000đ |

Hệ thống tạo **Ride Request** và đưa vào Request Pool. Các tài xế đã đăng ký **phạm vi hoạt động** trên tuyến đường tương ứng (ví dụ: chuyên tuyến TP.HCM – Đà Lạt) sẽ được hệ thống **tự động gửi thông báo**. Sau khi tài xế **Accept** yêu cầu, chuyến đi này sẽ được **publish lên Trip Marketplace** như các chuyến mà tài xế tự đăng — các hành khách khác có thể tìm thấy và đặt ghế trên chuyến này.

#### 7.1.5. Group Trip *(tính năng phát triển sau)*

> [!NOTE]
> Group Trip là tính năng **sẽ được phát triển ở giai đoạn sau**, không nằm trong phạm vi MVP.

Một nhóm bạn bè (ví dụ 6 người) muốn đi du lịch cùng:

1. Một người tạo Group Trip → chọn điểm đến, khung giờ, số người.
2. Mời bạn bè tham gia → các thành viên xác nhận.
3. Hệ thống tìm xe phù hợp cho **cả nhóm** (ví dụ: xe 7 chỗ).
4. Đặt chỗ và theo dõi.

#### 7.1.6. Các chức năng khác

- **Đặt chỗ và thanh toán** — Lock ghế, thanh toán trực tuyến.
- **Theo dõi chuyến đi realtime** — Bản đồ GPS, vị trí tài xế, ETA cập nhật.
- **Chia sẻ hành trình** — Gửi link theo dõi cho người thân.
- **Lịch sử chuyến đi** — Xem lại các chuyến đã đi.
- **Đánh giá tài xế** — Chấm điểm và nhận xét sau chuyến.
- **Tùy chọn linh hoạt** — Ít điểm dừng / giá rẻ nhất / nhanh nhất / điểm gặp chung.

---

### 7.2. Chức năng phía Tài xế (Driver App)

#### 7.2.1. Đăng ký tài khoản tài xế

Khi đăng ký làm tài xế trên SmartRide, driver cần cung cấp các thông tin sau để hệ thống **xác thực và phê duyệt**:

**Thông tin cá nhân:**

| Trường | Mô tả |
|---|---|
| Họ và tên | Tên đầy đủ của tài xế |
| Số điện thoại | Xác thực OTP |
| Email | Liên hệ và thông báo |
| Ảnh chân dung | Ảnh rõ mặt, dùng hiển thị trên app |
| CCCD/CMND | Số + ảnh chụp 2 mặt — xác thực danh tính (eKYC) |

**Thông tin giấy phép:**

| Trường | Mô tả |
|---|---|
| Giấy phép lái xe (GPLX) | Số + ảnh chụp — phù hợp hạng xe đăng ký |
| Đăng ký xe | Số + ảnh chụp giấy đăng ký xe |
| Bảo hiểm xe | Số + ảnh chụp (nếu có) |

**Thông tin phương tiện:**

| Trường | Ví dụ |
|---|---|
| Loại xe | SUV / Sedan / MPV |
| Hãng xe + Model | Toyota Innova 2023 |
| Biển số | 43A-12345 |
| Số chỗ ngồi | 7 |
| Màu xe | Trắng |
| Ảnh xe | 2–3 ảnh (trước, sau, trong xe) |

**Thông tin hoạt động:**

| Trường | Mô tả |
|---|---|
| **Các tuyến hoạt động** | Tích chọn các tuyến đường chuyên chạy (ví dụ: Quảng Ngãi – Đà Nẵng, TP.HCM – Đà Lạt) — để nhận thông báo khi có Ride Request phù hợp |
| Tài khoản ngân hàng | Để nhận thanh toán từ hệ thống |

> [!NOTE]
> Thông tin **"Các tuyến hoạt động"** rất quan trọng — đây là cơ sở để hệ thống gửi thông báo đúng tài xế khi có Ride Request mới trên tuyến. Tài xế có thể cập nhật các tuyến này bất kỳ lúc nào.

#### 7.2.2. Đăng chuyến (Publish Trip) — Cơ chế chính

Tài xế nhập thông tin chuyến dự kiến:

| Trường | Giá trị ví dụ |
|---|---|
| Điểm xuất phát (Origin) | TP.HCM |
| Điểm đến (Destination) | Đà Lạt |
| Ngày | 12/09/2026 |
| Giờ khởi hành (Departure) | 05:30 |
| Loại xe (Vehicle) | SUV 7 chỗ |
| Tổng số ghế (Seats) | 7 |
| Ghế còn trống | 4 |
| **Giá / người** (cố định cho toàn tuyến) | 200.000đ |
| **Phạm vi đón trả** (Pickup & Dropoff Range) | 20 km |
| Chiều về (Return) — *tuỳ chọn* | Đà Lạt → TP.HCM, 14/09, 15:00–18:00 |
| Chiến lược nhận khách | Tự động / Driver duyệt / Chỉ mời |

Bấm **Publish Trip** → Chuyến xuất hiện trên Trip Marketplace.

#### 7.2.3. Chọn chiến lược nhận khách

Khi đăng chuyến, tài xế chọn:

| Chiến lược | Mô tả |
|---|---|
| **Auto Accept** | Hành khách có Matching Score ≥ ngưỡng → tự động thêm vào chuyến |
| **Driver Approval Required** | Hệ thống đề xuất → tài xế duyệt Accept/Reject |
| **Invite Only** | Tài xế tự chọn hành khách |

#### 7.2.4. Tìm hành khách (Find Passenger Requests)

Tài xế có thể chủ động tìm các yêu cầu chuyến đi của hành khách:

```
RQ1023  TP.HCM → Đà Lạt  05:00–06:30  3 hành khách  Compatibility: 94%
RQ1025  Thủ Đức → Đà Lạt  05:30        1 hành khách  Compatibility: 87%
```

Tài xế có thể: **Invite / Accept / Reject**.

#### 7.2.5. Hai chế độ hoạt động

| Chế độ | Mô tả |
|---|---|
| **Open Trip Driver** | Đăng trước chuyến xe dự kiến → hành khách tìm và đặt |
| **On-demand Driver** | Online và nhận booking/request khi có |

#### 7.2.6. Dashboard tài xế

```
── Your Trip Efficiency ──────────────────
  Seats:              6/7
  Occupancy:          85%
  Total revenue:      2.400.000đ
  Empty distance:     8 km
  Passenger waiting:  6 min avg
  Route detour:       12 min
──────────────────────────────────────────
```

#### 7.2.7. Các chức năng khác

- **Quản lý chuyến (My Trips)** — Danh sách các chuyến đã tạo.
- **Điều hướng (Navigation)** — Route tối ưu với thứ tự đón/trả.
- **GPS Realtime** — Chia sẻ vị trí với hành khách.
- **Thu nhập (Earnings)** — Thống kê doanh thu.
- **Tìm khách chiều về (Return Trip)** — Gợi ý hành khách cho chiều ngược.
- **Đánh giá (Ratings)** — Xem đánh giá từ hành khách.
- **Suggested Trips** — Hệ thống gợi ý: *"Ngày mai 17:00–21:00 có nhu cầu cao trên tuyến Đà Lạt → TP.HCM."*

---

### 7.3. Chức năng phía Quản trị (Admin)

- Quản lý người dùng (hành khách, tài xế).
- Quản lý phương tiện, giấy phép.
- Giám sát chuyến đi đang hoạt động.
- Xử lý khiếu nại, tranh chấp.
- Xem thống kê, báo cáo hệ thống.

---

### 7.4. AI Chatbot — Tầng tương tác

> [!IMPORTANT]
> AI Chatbot **không phải** innovation chính của hệ thống. Nó chỉ là **interaction layer** (tầng giao tiếp). **Matching Engine** mới là bộ não ra quyết định.

**Ví dụ:** Hành khách nói:

> *"Cuối tuần mình muốn đi Đà Lạt với 3 người, khoảng 6 giờ sáng, muốn xe ghép cho rẻ."*

LLM chuyển thành:
```json
{
  "destination": "Da Lat",
  "passengers": 3,
  "departure_window": "05:30-06:30",
  "ride_type": "shared"
}
```

→ Gọi API Backend → Matching Engine tìm → Trả kết quả → LLM diễn đạt bằng ngôn ngữ tự nhiên:

> *"Mình tìm được 3 chuyến phù hợp. Chuyến 06:15 có giá 280.000đ/người, còn 2 chỗ và thời gian di chuyển dự kiến 3 giờ 20 phút."*

AI cũng có thể thực hiện action:
> *"Đặt cho tôi chuyến 5:45 rẻ nhất."* → LLM gọi `searchTrips()` → `confirmBooking()`.

---

### 7.5. Theo dõi chuyến đi thời gian thực (Realtime Tracking)

```
Driver  →  GPS  →  WebSocket  →  Passenger
```

**Hành khách thấy:**
```
🚗 Driver arriving in 8 min
📍 Current: Biên Hòa
📍 Next stop: Thủ Đức (pickup P2)
👥 Passengers: 2/4
```

**Tài xế thấy:**
```
📍 Next pickup: P2
⏱️ ETA: 07:12
📋 Remaining: 2 stops
```

### 7.6. Trạng thái chuyến đi (Trip State Machine)

**Trạng thái chuyến của tài xế (Driver Trip):**

```
DRAFT → PUBLISHED → OPEN_FOR_BOOKING → PARTIALLY_BOOKED → FULL → IN_PROGRESS → COMPLETED
                                                                        ↘ CANCELLED / EXPIRED
```

**Trạng thái yêu cầu của hành khách (Passenger Request):**

```
OPEN → MATCHING → DRIVER_INTERESTED → ACCEPTED → BOOKED → COMPLETED
                                         ↘ CANCELLED / NO_SHOW
```

---

## 8. Cơ chế giá và Phạm vi đón trả

### 8.1. Nguyên tắc định giá

SmartRide áp dụng cơ chế **giá cố định/người cho toàn tuyến** — đúng với thực tế thị trường xe ghép liên tỉnh hiện nay:

| Nguyên tắc | Mô tả |
|---|---|
| **Driver tự đặt giá** | Khi đăng chuyến, driver nhập giá/người cho toàn tuyến (ví dụ: 200.000đ cho tuyến Quảng Ngãi → Đà Nẵng) |
| **Giá cố định** | Tất cả hành khách trên chuyến đều trả **cùng một mức giá**, bất kể đón/trả ở đâu trong phạm vi phục vụ |
| **Cạnh tranh tự do** | Mỗi driver đặt giá khác nhau — xe sang hơn có thể giá cao hơn, hành khách tự chọn chuyến phù hợp |
| **Không cần hệ thống tính giá** | Hệ thống không can thiệp vào việc định giá — driver quyết định dựa trên kinh nghiệm và thị trường |

**Ví dụ trên marketplace:**

```
🚗 Driver Minh  |  Quảng Ngãi → Đà Nẵng  |  200.000đ/người  |  xe 7 chỗ
🚗 Driver Nam   |  Quảng Ngãi → Đà Nẵng  |  250.000đ/người  |  sedan sang, ghế êm
🚗 Driver Huy   |  Quảng Ngãi → Đà Nẵng  |  180.000đ/người  |  xe 4 chỗ
```

→ Hành khách tự chọn dựa trên giá, loại xe, đánh giá, giờ khởi hành.

### 8.2. Phạm vi đón trả (Pickup & Dropoff Range)

Đây là khái niệm quan trọng giúp SmartRide cung cấp dịch vụ **đón tận nơi, trả tận nơi** trong một vùng phục vụ dọc tuyến đường chính.

#### Khái niệm

Khi đăng chuyến, driver thiết lập một **Phạm vi đón trả** (ví dụ: 20 km). Hệ thống tạo ra một **vùng phục vụ dạng "viên nang" (Route Corridor)** bao quanh tuyến đường chính:

```
        ┌──────────────────────────────────────────┐
       ╱                    20km                    ╲
      │   ●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━●   │
       ╲       Quảng Ngãi ──────► Đà Nẵng          ╱
        └──────────────────────────────────────────┘
      ◄─►                                        ◄─►
      20km                                       20km
    Vùng đón                                   Vùng trả
```

| Thành phần | Mô tả |
|---|---|
| **Vùng đón (Origin Zone)** | Bán kính 20km quanh điểm xuất phát → driver đón tận nơi trong vùng này |
| **Vùng trả (Destination Zone)** | Bán kính 20km quanh điểm đến → driver trả tận nơi trong vùng này |
| **Hành lang tuyến đường (Route Corridor)** | Dải 20km hai bên tuyến đường chính → đón/trả hành khách dọc đường |

#### Ý nghĩa

- Hành khách có điểm đón hoặc điểm trả nằm **trong phạm vi** → được phục vụ, đón/trả tận nơi.
- Hành khách có điểm đón hoặc điểm trả **ngoài phạm vi** → không hiển thị chuyến này trong kết quả tìm kiếm.
- **Giá không đổi** — dù hành khách đón/trả ở bất kỳ đâu trong phạm vi, vẫn trả cùng mức giá cố định.

### 8.3. Khi hành khách tìm chuyến — Matching Engine làm gì?

**Bước 1: Hành khách nhập tìm kiếm**

```
📍 Từ:  [Nhà tôi, Sơn Tịnh, Quảng Ngãi]     ← GPS hoặc nhập tay
📍 Đến: [Đại học Đà Nẵng, Đà Nẵng]
📅 Ngày: [13/09]
⏰ Khung giờ: [05:00 – 07:00]
👥 Số người: [2]
```

**Bước 2: Matching Engine kiểm tra từng chuyến đã publish**

```
Chuyến Driver Minh: Quảng Ngãi → Đà Nẵng, phạm vi 20km

  ✅ Pickup (Sơn Tịnh) → cách tuyến 8km → nằm trong phạm vi 20km
  ✅ Dropoff (ĐH Đà Nẵng) → cách tuyến 5km → nằm trong phạm vi 20km
  ✅ Thời gian: 05:00–07:00 khớp với chuyến 05:30
  ✅ Ghế: cần 2, còn 4
  → HIỂN THỊ chuyến này
```

**Bước 3: Hiển thị kết quả**

Hệ thống hiển thị **tất cả chuyến đã publish mà lộ trình chứa đoạn đường** hành khách cần đi, và điểm đón/trả nằm trong phạm vi:

```
🔍 Kết quả: Sơn Tịnh, QN → ĐH Đà Nẵng — 3 chuyến phù hợp

🚗 Driver Minh                ★★★★★    Best Match
   Tuyến: Quảng Ngãi → Đà Nẵng
   🕐 05:30  |  SUV 7 chỗ  |  Còn 4 ghế
   💰 200.000đ / người
   📍 Đón tận nơi: Sơn Tịnh (cách tuyến 8km) ✅
   📍 Trả tận nơi: ĐH Đà Nẵng (cách tuyến 5km) ✅
                           [ ĐẶT CHỖ ]

🚗 Driver Nam                 ★★★★☆
   Tuyến: Quảng Ngãi → Đà Nẵng
   🕐 06:00  |  Sedan sang  |  Còn 2 ghế
   💰 250.000đ / người
   📍 Đón tận nơi: Sơn Tịnh (cách tuyến 8km) ✅
   📍 Trả tận nơi: ĐH Đà Nẵng (cách tuyến 5km) ✅
                           [ ĐẶT CHỖ ]

🚗 Driver Huy                 ★★★★★
   Tuyến: Quảng Ngãi → Huế
   🕐 05:45  |  xe 7 chỗ  |  Còn 3 ghế
   💰 220.000đ / người
   📍 Đón tận nơi: Sơn Tịnh (cách tuyến 10km) ✅
   📍 Trả tận nơi: ĐH Đà Nẵng (cách tuyến 3km) ✅
                           [ ĐẶT CHỖ ]
```

> [!NOTE]
> Chuyến **Quảng Ngãi → Huế** của Driver Huy cũng hiển thị — vì lộ trình đi qua Đà Nẵng, và điểm đón/trả của hành khách đều nằm trong phạm vi đón trả. Hành khách trả 220.000đ mặc dù xuống ở Đà Nẵng chứ không đi hết tới Huế.

### 8.4. Tổng kết cơ chế giá

| Nguyên tắc | Chi tiết |
|---|---|
| ✅ Driver tự đặt giá / người cho **toàn tuyến** | Đơn giản, quen thuộc như trên Facebook |
| ✅ Giá **cố định** — đi ngắn hay dài đều trả như nhau | Rõ ràng, không phát sinh |
| ✅ Driver đặt **Phạm vi đón trả** (ví dụ: 20km) | Xác định vùng phục vụ đón/trả tận nơi |
| ✅ Trong phạm vi → **đón tận nơi, trả tận nơi** | Giá trị cốt lõi cho hành khách |
| ✅ Mỗi driver giá khác nhau → **cạnh tranh tự do** | Hành khách có quyền lựa chọn |
| ✅ Hành khách chọn chuyến theo **giá, rating, giờ, xe** | Marketplace minh bạch |

---

## 9. Hệ thống Intelligent Ride Matching

> [!NOTE]
> Đây là **phần kỹ thuật quan trọng nhất** và là "trái tim học thuật" của đồ án — biến SmartRide từ một ứng dụng CRUD + Google Maps thành một bài toán Computer Science có thuật toán thực sự.

### 8.1. Intelligent Ride Matching là gì?

**Định nghĩa:** Intelligent Ride Matching là quá trình hệ thống **tự động xác định** xem một Ride Request có thể được phục vụ bởi Published Trip nào, hoặc những Ride Requests nào có thể được **gom vào cùng một Published Trip**, dựa trên nhiều ràng buộc về không gian, thời gian, sức chứa và lộ trình.

Không chỉ hỏi: *"Ai gần hành khách nhất?"*
Mà hỏi: *"Chuyến nào **phù hợp nhất** với hành khách?"*

### 8.2. Hai loại Matching

| Loại | Mô tả | Ví dụ |
|---|---|---|
| **Passenger ↔ Driver Trip** | Ghép hành khách vào chuyến của tài xế | P1 → D1, P2 → D1, P3 → D1 |
| **Passenger ↔ Passenger** | Phát hiện nhiều hành khách có thể đi chung → tạo Shared Trip | P1 (TP.HCM→Đà Lạt) + P2 (Thủ Đức→Đà Lạt) + P3 (Dĩ An→Đà Lạt) → 1 xe |

### 8.3. Hard Constraints — Ràng buộc cứng (loại ngay nếu vi phạm)

| Ràng buộc | Ví dụ |
|---|---|
| **Sức chứa (Capacity)** | Xe còn ≥ số ghế hành khách yêu cầu |
| **Tương thích điểm đến** | Có khả năng đi đến destination |
| **Khung giờ (Time Window)** | Không lệch quá 30 phút |
| **Loại xe (Vehicle Type)** | Hành khách cần 7 chỗ |
| **Detour tối đa** | Không quá 20 phút |
| **Khoảng cách đón (Pickup Distance)** | Không quá 5 km |
| **Trạng thái Driver** | Driver đang active |
| **Trạng thái Trip** | Trip chưa đầy |

### 8.4. Soft Criteria — Tiêu chí mềm (tính điểm)

| Tiêu chí | Mục tiêu |
|---|---|
| Driver proximity | Gần hành khách |
| Route overlap | Tuyến đi càng trùng càng tốt |
| Pickup time | Chờ càng ít càng tốt |
| Detour | Càng ít càng tốt |
| Price | Càng thấp càng tốt |
| Driver rating | Cao hơn tốt hơn |
| Seat utilization | Tận dụng xe tốt hơn |
| Return-trip opportunity | Có khả năng có khách chiều về |
| Passenger preference | Ví dụ thích meeting point |

### 8.5. Công thức Matching Score

$$Score(D,P) = w_1 \cdot RouteOverlap + w_2 \cdot TimeCompatibility + w_3 \cdot PickupProximity + w_4 \cdot Capacity + w_5 \cdot Utilization - w_6 \cdot Detour$$

Ví dụ cụ thể:

| Tài xế | Route Overlap | Time | Pickup | Detour | **Score** |
|---|---|---|---|---|---|
| D3 | 95% | 90% | 80% | 10 phút | **91** |
| D7 | 90% | 95% | 50% | 35 phút | **83** |
| D13 | 85% | 85% | 95% | 15 phút | **87** |

→ D3 đứng đầu.

### 8.6. Quy trình Matching Engine — 5 bước

```
100 Published Trips + Ride Requests
           ↓
   ① Candidate Generation
   (Lọc sơ bộ: cùng tuyến, đúng ngày)
           ↓  → còn ~20 chuyến
   ② Hard Constraint Filtering
   (Loại: sai điểm đến, sai giờ, hết ghế, quá xa, detour quá lớn)
           ↓  → còn ~7 chuyến
   ③ Calculate Matching Score
   (Tính điểm đa tiêu chí cho từng chuyến)
           ↓
   ④ Route Optimization
   (Thử các thứ tự đón khách, tính distance/ETA/detour → chọn route tốt nhất)
           ↓
   ⑤ Booking
   (Hiển thị Best Match cho hành khách → đặt chỗ)
```

### 8.7. Dynamic Ride Pooling

Khi hành khách mới xuất hiện **sau khi** chuyến đã có khách:

> Chuyến D1 đã có P1, P2. Xe còn 3 ghế. P3 đăng ký mới.
> Matching Engine hỏi: *"P3 có thể insert vào route hiện tại không?"*
>
> Route hiện tại: HCMC → P1 → P2 → Đà Lạt (300 km)
> Thử: HCMC → P1 → **P3** → P2 → Đà Lạt (308 km, +11 phút)
>
> Max detour = 20 phút → **Accept P3**.

### 8.8. Phân biệt Matching vs. Optimization

| Matching | Optimization |
|---|---|
| *"P1 nên đi với D3 hay D13?"* | *"Nếu P1 → D3, thì P2, P3, P4 sẽ ghép thế nào để **toàn hệ thống** tốt nhất?"* |
| Tìm câu trả lời **cục bộ** | Tìm câu trả lời **toàn cục** |

### 8.9. So sánh thuật toán (Benchmark)

Phát triển và so sánh nhiều phiên bản thuật toán:

| Version | Mô tả |
|---|---|
| **V1 — Baseline** | Nearest feasible driver (tài xế gần nhất thỏa điều kiện) |
| **V2 — Weighted Matching** | Distance + Time + Route overlap + Capacity + Detour |
| **V3 — Global Optimization** | Matching + Route optimization + Multi-passenger + Return trip |

Đo lường:

| Metric | V1 | V2 | V3 |
|---|---|---|---|
| Average waiting time | | | |
| Average detour | | | |
| Matching rate | | | |
| Driver utilization | | | |
| Empty distance | | | |
| Average revenue | | | |

> [!TIP]
> Đây là phần giúp đồ án vượt xa một website thông thường. Khi bảo vệ, nhóm có thể chứng minh: *"Nhóm không chỉ làm app. Nhóm có nghiên cứu và so sánh thuật toán."*

---

## 10. Route Optimization và Return Trip Matching

### 9.1. Route Optimization

Sau khi Matching Engine quyết định tài xế D1 chở P1, P2, P3, hệ thống phải tìm **thứ tự đón tối ưu**:

```
Thử:  D1 → P1 → P2 → P3 → Đà Lạt   (distance, ETA, detour, waiting)
      D1 → P2 → P1 → P3 → Đà Lạt   (...)
      D1 → P3 → P1 → P2 → Đà Lạt   (...)
      ... (tất cả hoán vị)
→ Chọn phương án tốt nhất.
```

### 9.2. Meeting Point Optimization

Thay vì đón door-to-door (tạo nhiều detour), hệ thống có thể đề xuất **điểm gặp chung**:

```
P1 ─┐
P2 ─┼──→ Meeting Point → Driver → Đà Lạt
P3 ─┘
```

Ví dụ: Cả 3 người đến Bến xe Miền Đông, tài xế đón 1 lần → giảm pickup time, giảm detour, tăng khả năng ghép.

### 9.3. Return Trip Matching

Khi tài xế đăng chuyến đi, hệ thống hỏi:

> *"Bạn có dự định quay lại TP.HCM không?"*

Tài xế: Có, 14/09, 15:00–19:00.

Hệ thống tìm trước hành khách cho chiều về:

```
P10: Đà Lạt → TP.HCM, 15:00, 2 người
P11: Đà Lạt → TP.HCM, 16:00, 1 người
→ RETURN TRIP: 2 hành khách, estimated revenue: 650.000đ
```

**Mục tiêu:**

| Chỉ số | Hướng tối ưu |
|---|---|
| Vehicle utilization | ↑ Tăng |
| Driver income | ↑ Tăng |
| Empty mileage (deadheading) | ↓ Giảm |
| Unserved requests | ↓ Giảm |

### 9.4. Bài toán tối ưu hóa tổng thể

**Minimize:**

$$\alpha \cdot WaitingTime + \beta \cdot Detour + \gamma \cdot EmptyDistance + \delta \cdot UnservedPassengers$$

**Maximize:**

$$\lambda \cdot PassengersServed + \mu \cdot VehicleUtilization$$

**Constraints:**

- $Passengers \le VehicleCapacity$
- $ArrivalTime \in PassengerTimeWindow$
- $Detour \le MaxDetour$
- $Route = Feasible$

Đây là bài toán **Multi-Objective Optimization**, gần với các bài toán kinh điển: *Vehicle Routing Problem with Pickup and Delivery*, *Dial-a-Ride Problem*, *Ride-Pooling Problem*.

---

## 11. Kiến trúc hệ thống

### 10.1. Kiến trúc tổng thể

```
                     ┌───────────────────┐
                     │  Passenger App    │
                     └─────────┬─────────┘
                               │
                     ┌─────────▼─────────┐
                     │   Driver App      │
                     └─────────┬─────────┘
                               │
                         API Gateway
                               │
       ┌───────────────────────┼────────────────────────┐
       │                       │                        │
       ▼                       ▼                        ▼
 User Service            Trip Service           Booking Service
       │                       │                        │
       └───────────────────────┼────────────────────────┘
                               │
                       Matching Engine
                               │
            ┌──────────────────┼──────────────────┐
            │                  │                  │
            ▼                  ▼                  ▼
       Candidate          Ride Pooling       Return Trip
       Generation          Matching           Matching
            │                  │                  │
            └──────────────────┼──────────────────┘
                               │
                       Optimization Engine
                               │
                     ┌─────────┴─────────┐
                     ▼                   ▼
              Route Optimization    Pricing/Scoring
                     │
                     ▼
                Maps/Routes (Google Maps)
                     │
                     ▼
             Realtime Location (WebSocket)
```

**AI Assistant** nằm **phía trên**, chỉ gọi API:

```
             AI Assistant
                  │
           Natural Language
                  │
            Function Calling
                  │
         Backend Business APIs
                  │
           Matching Engine
```

### 10.2. Phân biệt Google Maps vs. Thuật toán của hệ thống

| Google Maps | Thuật toán SmartRide |
|---|---|
| Tính route, ETA, traffic | **Chọn** tài xế nào? |
| Tối ưu thứ tự waypoints | **Ghép** hành khách nào với nhau? |
| Infrastructure | Hành khách nào chia xe? |
| | Thứ tự đón nào tối ưu? |
| | Tài xế có nên nhận chuyến này? |
| | Có khách chiều về không? |

> Google Maps chỉ là **infrastructure**. Bài toán quyết định matching, pooling, routing là của SmartRide.

---

## 12. Công nghệ dự kiến

| Thành phần | Công nghệ |
|---|---|
| **Frontend** | React Native |
| **Backend** | NestJS (Node.js / TypeScript) |
| **Database** | PostgreSQL + PostGIS (geospatial queries) |
| **Realtime** | WebSocket (Socket.IO) |
| **Cache** | Redis |
| **Maps** | Google Maps Platform (Routes API, Geocoding) |
| **AI Assistant** | OpenAI / Gemini (LLM + Function Calling) |
| **Optimization** | Google OR-Tools hoặc custom algorithm |
| **ML (giai đoạn sau)** | Python + scikit-learn / XGBoost |

> [!NOTE]
> PostGIS đặc biệt phù hợp vì hệ thống cần xử lý: distance queries, nearby search, pickup area, route geometry, geospatial indexing.

---

## 13. Phân chia giai đoạn phát triển

### 12.1. Phân tầng ưu tiên

| Tầng | Nội dung | Ưu tiên |
|---|---|---|
| **Core** | Đăng ký/Đăng nhập, Booking, Driver, Trip, GPS, Payment, Rating | **MUST** |
| **Ride Pooling** | Shared, Group, Open Trip, Matching cơ bản | **MUST** |
| **Optimization** | Route Optimization, Detour control, Return Trip Matching | **MUST / RESEARCH** |
| **Intelligence** | AI Assistant, ML Prediction | **SHOULD / LATER** |

### 12.2. Lộ trình phát triển theo Phase

| Phase | Nội dung | Ghi chú |
|---|---|---|
| **Phase 1** | Passenger, Driver, Trip, Booking | Nền tảng cơ bản |
| **Phase 2** | Open Trip, Private/Shared/Group Trip | Marketplace |
| **Phase 3** | Intelligent Matching (weighted scoring) | Lõi thuật toán |
| **Phase 4** | Multi-passenger Ride Pooling | Ghép nhiều khách |
| **Phase 5** | Route Optimization | Tối ưu thứ tự đón/trả |
| **Phase 6** | Return Trip Matching | Tìm khách chiều về |
| **Phase 7** | Meeting Point, Dynamic Re-matching | Nâng cao |
| **Phase 8** | AI Assistant | Chatbot đặt xe |
| **Phase 9** | ML Prediction | Dự đoán nhu cầu |

> [!TIP]
> Phần lõi (Phase 1–6) đảm bảo đồ án **hoàn chỉnh** ngay cả khi chưa kịp làm AI/ML. Phase 7–9 là phần mở rộng cho Đồ án Tốt nghiệp.

### 12.3. ML đưa vào giai đoạn sau

| ML Component | Input | Output |
|---|---|---|
| Demand Prediction | Lịch sử booking | Nhu cầu từng tuyến/thời gian |
| ETA Prediction | GPS + traffic + history | ETA chính xác hơn |
| Cancellation Prediction | User/driver history | Xác suất hủy chuyến |
| Driver Acceptance | Trip features | Xác suất tài xế chấp nhận |
| Return Demand | Trip history | Khả năng có hành khách chiều về |

> AI/ML **không thay thế** thuật toán matching, mà **cung cấp thông tin dự đoán** để thuật toán tối ưu ra quyết định tốt hơn.

---

## 14. Mục tiêu dự án

### 13.1. Mục tiêu tổng quát

Xây dựng một nền tảng phần mềm hoàn chỉnh cho phép kết nối nhu cầu di chuyển liên tỉnh/du lịch với các chuyến xe do tài xế chủ động công bố, tích hợp thuật toán ghép nối thông minh đa tiêu chí và tối ưu hóa lộ trình.

### 13.2. Mục tiêu cụ thể

1. **Xây dựng marketplace hai chiều** — nơi tài xế đăng chuyến và hành khách tìm/đặt chỗ hoặc đăng yêu cầu.
2. **Thiết kế và hiện thực hóa thuật toán Intelligent Ride Matching** — ghép nối hành khách – tài xế dựa trên nhiều tiêu chí (vị trí, thời gian, lộ trình, sức chứa, detour).
3. **Hiện thực Route Optimization** — tối ưu thứ tự đón/trả nhiều hành khách trên cùng tuyến.
4. **Hiện thực Return Trip Matching** — tự động tìm hành khách cho chiều về, giảm deadheading.
5. **So sánh và đánh giá các phiên bản thuật toán** (Baseline → Weighted Matching → Global Optimization) bằng dataset mô phỏng.
6. **Tích hợp theo dõi thời gian thực** — GPS tracking, WebSocket, ETA cập nhật.
7. **Tích hợp AI Chatbot** — hỗ trợ đặt chuyến qua ngôn ngữ tự nhiên.

### 13.3. Khi bảo vệ đề tài

> *"Khác với một hệ thống đặt xe truyền thống chỉ thực hiện việc tìm tài xế gần nhất, hệ thống của nhóm xem bài toán đặt xe như một **bài toán tối ưu ghép nối hai phía**. Hệ thống đồng thời xem xét vị trí, thời gian, điểm đến, sức chứa, mức độ chồng lấn của tuyến đường, độ lệch tuyến và khả năng ghép chuyến chiều về."*

---

## 15. Kết luận

SmartRide **không phải** "Grab thu nhỏ" hay "app gọi xe + chatbot AI". Đây là một **Intelligent Intercity Tourism Mobility Marketplace** — nơi:

- **Passenger** và **Driver** đều có thể chủ động tạo nhu cầu/cung chuyến.
- **Intelligent Matching** + **Ride Pooling** + **Route Optimization** + **Return Trip Matching** là lõi thông minh của hệ thống.
- Bài toán có đủ chiều sâu kỹ thuật: Software Engineering + Distributed System + Realtime System + Geospatial Computing + Optimization + AI/ML.
- Scope hẹp nhưng giải quyết sâu, phù hợp cho Tiểu Luận Chuyên Ngành và có thể mở rộng thành Đồ Án Tốt Nghiệp.

Đề tài giải quyết một vấn đề **thực tế**: thị trường di chuyển liên tỉnh/du lịch tại Việt Nam hiện vẫn tự phát, thiếu an toàn, không minh bạch — và SmartRide cung cấp một giải pháp có tính hệ thống, có thuật toán, và có giá trị thực tiễn.

---

*Báo cáo được tổng hợp từ quá trình nghiên cứu và thảo luận ý tưởng đề tài.*
