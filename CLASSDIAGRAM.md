## 6. Chi tiết từng thực thể — Thuộc tính & Phương thức

> [!IMPORTANT]
> Mỗi thực thể dưới đây được trình bày theo format:
> - **Ý nghĩa thực thể** — giải thích tại sao cần thực thể này trong hệ thống
> - **Thuộc tính** — đánh dấu `-` (private), mỗi thuộc tính kèm **chú thích ý nghĩa**
> - **Phương thức** — đánh dấu `+` (public)
>
> Passenger, Driver, Admin đều **kế thừa (Extends)** từ User → tự động có tất cả thuộc tính của User + thuộc tính riêng.

---

### 6.1. User (Abstract)

**Ý nghĩa:** Thực thể trừu tượng — chỉ chứa **thông tin cá nhân** của người dùng. Các thông tin tài khoản (email, phone, password) được tách ra thực thể **UserAccount** riêng. Passenger, Driver, Admin đều kế thừa từ User.

```
<<abstract>>
User
──────────────────────────────────
- user_id              : Long          ── Mã định danh duy nhất của user (PK, auto-increment)
- fullname             : String        ── Họ và tên đầy đủ (ví dụ: "Nguyễn Văn A")
- avatar_url           : String        ── Đường dẫn ảnh đại diện (lưu trên cloud storage)
- date_of_birth        : Date          ── Ngày sinh — dùng để xác minh tuổi
- gender               : Enum          ── Giới tính: MALE / FEMALE / OTHER
- created_at           : Timestamp     ── Thời điểm tạo tài khoản
- updated_at           : Timestamp     ── Thời điểm cập nhật thông tin lần cuối
──────────────────────────────────
+ updateProfile()      : void          ── Cập nhật thông tin cá nhân (tên, ảnh, ngày sinh...)
+ deactivate()         : void          ── Tạm vô hiệu hóa tài khoản
```

---

### 6.2. UserAccount

**Ý nghĩa:** Tài khoản đăng nhập — tách riêng khỏi User để **phân tách trách nhiệm**: User chứa thông tin cá nhân (con người), UserAccount chứa thông tin xác thực (hệ thống). Quan hệ **1–1** với User (Composition — tài khoản không tồn tại nếu không có user).

```
UserAccount
──────────────────────────────────
- account_id           : Long          ── Mã định danh tài khoản (PK)
- user_id              : Long          ── User sở hữu tài khoản này (FK → User, Unique)
- phone                : String        ── Số điện thoại — dùng để đăng nhập và xác thực OTP (Unique)
- email                : String        ── Email — dùng để liên hệ và khôi phục tài khoản (Unique)
- password_hash        : String        ── Mật khẩu đã được mã hóa (hash) — không lưu plaintext
- status               : Enum          ── Trạng thái tài khoản:
                                          ACTIVE (hoạt động) / INACTIVE (tạm khóa) / BANNED (bị cấm)
- last_login_at        : Timestamp     ── Thời điểm đăng nhập lần cuối
- created_at           : Timestamp     ── Thời điểm tạo tài khoản
──────────────────────────────────
+ register()           : void          ── Đăng ký tài khoản mới (gửi OTP xác thực SĐT)
+ login()              : AuthToken     ── Đăng nhập, trả về JWT token
+ changePassword()     : void          ── Đổi mật khẩu
+ resetPassword()      : void          ── Khôi phục mật khẩu qua email/SĐT dự phòng
```

---

### 6.3. Passenger (Extends User)

**Ý nghĩa:** Hành khách — người có nhu cầu di chuyển liên tỉnh/du lịch. Kế thừa **tất cả** thuộc tính từ User (user_id, fullname, avatar_url, date_of_birth, gender...). Passenger **không có thuộc tính riêng** — các thông tin cần thiết đã đầy đủ ở User và UserAccount. Trong Prisma, Passenger không có bảng riêng mà được phân biệt bằng `UserAccount.role = PASSENGER`.

```
Passenger (extends User)
──────────────────────────────────
  ↑ Kế thừa từ User: user_id, fullname, avatar_url,
    date_of_birth, gender, created_at, updated_at
──────────────────────────────────
  (Không có thuộc tính riêng — dùng UserAccount.role = PASSENGER để phân biệt)
──────────────────────────────────
+ searchTrip()         : List<Trip>    ── Tìm kiếm chuyến đi theo tiêu chí (gọi Matching Engine)
+ postRideRequest()    : RideRequest   ── Đăng yêu cầu chuyến khi không tìm được chuyến phù hợp
+ bookTrip()           : Booking       ── Đặt chỗ trên một chuyến đi
+ cancelBooking()      : void          ── Hủy đặt chỗ
+ trackTrip()          : LocationData  ── Theo dõi vị trí tài xế realtime trên bản đồ
+ shareItinerary()     : String        ── Tạo link chia sẻ hành trình cho người thân
+ submitReview()       : Review        ── Gửi đánh giá tài xế sau chuyến đi
```

> [!NOTE]
> **Tại sao Passenger không có thuộc tính riêng?** Vì hầu hết thông tin cá nhân đã nằm ở lớp cha User, thông tin tài khoản nằm ở UserAccount. Lịch sử chuyến đi, đánh giá... được quản lý qua quan hệ với Booking, Review — không cần lưu trùng lặp. Trong Prisma, Passenger không có bảng riêng.

---

### 6.4. Driver (Extends User)

**Ý nghĩa:** Tài xế — người cung cấp dịch vụ di chuyển. Kế thừa từ User và bổ sung các thuộc tính **riêng cho vai trò tài xế**: chiến lược nhận khách, điểm đánh giá. Các thông tin giấy tờ nằm ở **DriverDocument** (quan hệ Aggregation), trạng thái xét duyệt ở **VerificationRecord**, thống kê ở **DriverStatistics**, thông tin xe ở **Vehicle**.

```
Driver (extends User)
──────────────────────────────────
  ↑ Kế thừa từ User: user_id, fullname, avatar_url,
    date_of_birth, gender, created_at, updated_at
──────────────────────────────────
- acceptance_strategy   : Enum         ── Chiến lược nhận khách mặc định:
                                          AUTO_ACCEPT (tự động nhận nếu score ≥ ngưỡng)
                                          DRIVER_APPROVAL (tài xế duyệt từng request)
──────────────────────────────────
+ publishTrip()         : Trip             ── Đăng chuyến đi mới lên Marketplace
+ acceptRideRequest()   : void             ── Chấp nhận yêu cầu chuyến của hành khách
+ rejectRideRequest()   : void             ── Từ chối yêu cầu chuyến
+ startTrip()           : void             ── Bấm "Bắt đầu di chuyển" → kích hoạt GPS tracking
+ confirmPickup()       : void             ── Xác nhận đã đón hành khách tại điểm đón
+ confirmDropoff()      : void             ── Xác nhận đã trả hành khách tại điểm trả
+ updateLocation()      : void             ── Gửi vị trí GPS lên server (mỗi 3–5 giây)
+ findPassengerRequests(): List<RideRequest>── Tìm yêu cầu chuyến của HK trên các tuyến quan tâm
```

> [!NOTE]
> **Giấy tờ** (GPLX, CCCD...) → nằm ở thực thể **DriverDocument** (quan hệ Aggregation).
> **Trạng thái xét duyệt** → nằm ở thực thể **VerificationRecord** (xét duyệt từng giấy tờ + xe).
> **Thống kê** (tổng chuyến, thu nhập...) → nằm ở thực thể **DriverStatistics** (quan hệ 1–1).
> **Xe** → nằm ở thực thể **Vehicle** (quan hệ Association 1–1..* — 1 tài xế có thể sở hữu nhiều xe).
> **Thông tin tài khoản** (SĐT, email...) → nằm ở **UserAccount**.
> **Thông tin thanh toán** (biên lai thanh toán vé) → nằm ở thực thể **Payment**.

---

### 6.5. Admin (Extends User)

**Ý nghĩa:** Quản trị viên — duyệt hồ sơ tài xế, xử lý khiếu nại, giám sát hệ thống. Kế thừa từ User, bổ sung vai trò quản trị.

```
Admin (extends User)
──────────────────────────────────
  ↑ Kế thừa từ User: user_id, fullname, avatar_url,
    date_of_birth, gender, created_at, updated_at
──────────────────────────────────
- department            : String       ── Phòng ban phụ trách (ví dụ: "Hỗ trợ khách hàng", "Vận hành")
──────────────────────────────────
+ approveDriver()       : void            ── Phê duyệt hồ sơ đăng ký tài xế
+ banUser()             : void            ── Cấm tài khoản user vi phạm
+ resolveComplaint()    : void            ── Xử lý khiếu nại/tranh chấp
+ viewStatistics()      : DashboardData   ── Xem thống kê hệ thống
+ manageTrips()         : void            ── Quản lý/can thiệp chuyến đi
```

---

### 6.6. Vehicle

**Ý nghĩa:** Phương tiện của tài xế — một tài xế có thể sở hữu và đăng ký **nhiều xe** (ví dụ: 1 xe 4 chỗ, 1 xe 7 chỗ). Thực thể này chứa cả **thông tin vật lý** của xe (ảnh thực tế, màu, số chỗ) và **giấy tờ pháp lý của xe** (Cà vẹt xe, Bảo hiểm bắt buộc). Khi tạo chuyến đi (`Trip`), tài xế chọn chiếc xe cụ thể sẽ sử dụng (`Trip.vehicle_id`). Mỗi xe đều cần được Admin xét duyệt đồng thời cả thông tin xe và giấy tờ xe (`VerificationRecord`) trước khi đưa vào khai thác. Quan hệ **Association 1–1..*** với Driver.

```
Vehicle
──────────────────────────────────
- vehicle_id            : Long         ── Mã định danh phương tiện (PK)
- driver_id             : Long         ── Tài xế sở hữu xe này (FK → Driver)
- brand                 : String       ── Hãng xe (ví dụ: Toyota, Honda, Hyundai)
- model                 : String       ── Dòng xe cụ thể (ví dụ: Innova 2023, City 2024)
                                          → Hiển thị cho HK: "Toyota Innova 2023"
- license_plate         : String       ── Biển số xe (ví dụ: 43A-12345) — Unique
                                          → HK dùng để nhận diện xe khi đón
- color                 : String       ── Màu xe (ví dụ: Trắng, Đen) — giúp HK nhận diện
- vehicle_type          : Enum         ── Loại xe: CAR_4_SEATS / CAR_7_SEATS / CAR_10_SEATS
                                          → Dùng trong bộ lọc tìm chuyến
- seat_capacity         : int          ── Tổng số chỗ ngồi (ví dụ: 4, 7, 16)
                                          → Ràng buộc cứng trong Matching
- manufacture_year      : int          ── Năm sản xuất (ví dụ: 2023)
- photo_front_url       : String       ── URL ảnh chụp xe mặt trước (thấy rõ biển số)
- photo_back_url        : String       ── URL ảnh chụp xe mặt sau
- registration_paper_url: String       ── URL ảnh Giấy đăng ký xe (Cà vẹt xe)
                                          → Admin đối chiếu biển số/số khung với ảnh xe thực tế
- insurance_paper_url   : String       ── URL ảnh Giấy chứng nhận bảo hiểm TNDS bắt buộc
- insurance_expiry_date : Date         ── Ngày hết hạn bảo hiểm xe — cảnh báo khi sắp hết hạn
- is_default            : Boolean      ── Xe mặc định được chọn khi tạo chuyến mới
- is_active             : Boolean      ── Trạng thái xe đang sẵn sàng hoạt động (true/false)
- created_at            : Timestamp    ── Thời điểm đăng ký xe vào hệ thống
──────────────────────────────────
+ updateInfo()          : void         ── Cập nhật thông tin xe
+ uploadPhotos()        : void         ── Upload ảnh xe và giấy tờ xe
+ setDefault()          : void         ── Đặt làm xe mặc định của tài xế
```

> [!NOTE]
> **Tại sao Cà vẹt xe và Bảo hiểm nằm ở `Vehicle` thay vì `DriverDocument`?**
> - Cà vẹt và Bảo hiểm là **giấy tờ của chiếc xe**, gắn liền với biển số của từng phương tiện cụ thể. Khi 1 tài xế sở hữu 2 xe, mỗi xe sẽ có Cà vẹt và hạn bảo hiểm hoàn toàn độc lập.
> - Khi Admin xét duyệt xe, Admin bắt buộc phải **nhìn song song ảnh xe thực tế** và **ảnh Cà vẹt** để đối chiếu biển số. Gom vào `Vehicle` giúp quy trình xét duyệt liền mạch và logic.

---

### 6.7. DriverDocument

**Ý nghĩa:** Giấy tờ nhân thân của tài xế — chỉ chứa thông tin giấy tờ tùy thân và điều kiện hành nghề (CCCD, GPLX). Các giấy tờ gắn liền với xe (Cà vẹt, Bảo hiểm) được quản lý trực tiếp trong thực thể **`Vehicle`** để xét duyệt đồng thời cùng phương tiện. Kết quả xét duyệt nằm ở thực thể **VerificationRecord** riêng. Quan hệ **Aggregation** với Driver (tài xế có một danh sách các giấy tờ nhân thân).

```
DriverDocument
──────────────────────────────────
- document_id           : Long         ── Mã định danh giấy tờ (PK)
- driver_id             : Long         ── Tài xế sở hữu giấy tờ này (FK → Driver)
- document_type         : Enum         ── Loại giấy tờ nhân thân:
                                          ID_CARD (CCCD/CMND)
                                          DRIVER_LICENSE (Giấy phép lái xe)
- document_number       : String       ── Số giấy tờ (ví dụ: số GPLX, số CCCD)
- image_front_url       : String       ── URL ảnh chụp mặt trước giấy tờ
- image_back_url        : String       ── URL ảnh chụp mặt sau (nếu có)
- expiry_date           : Date         ── Ngày hết hạn — hệ thống cảnh báo khi sắp hết hạn
- created_at            : Timestamp    ── Thời điểm tài xế upload giấy tờ
──────────────────────────────────
+ upload()              : void         ── Tải lên giấy tờ mới
+ update()              : void         ── Cập nhật giấy tờ (ví dụ: gia hạn GPLX)
```

---

### 6.8. VerificationRecord

**Ý nghĩa:** Hồ sơ xét duyệt — ghi nhận kết quả **phê duyệt** của Admin đối với **giấy tờ tài xế** hoặc **phương tiện (Vehicle)**. Tách riêng khỏi DriverDocument/Vehicle để các thực thể đó chỉ chứa dữ liệu thuần, còn quá trình xét duyệt (ai duyệt, khi nào, kết quả, lý do từ chối) nằm ở đây.

Quan hệ: mỗi DriverDocument hoặc Vehicle có tối đa **1 hồ sơ xét duyệt** (1–0..1).

```
VerificationRecord
──────────────────────────────────
- verification_id       : Long         ── Mã định danh hồ sơ xét duyệt (PK)
- verification_type     : Enum         ── Loại đối tượng được xét duyệt:
                                          DOCUMENT (giấy tờ tài xế)
                                          VEHICLE (phương tiện)
- document_id           : Long         ── Giấy tờ được xét duyệt (FK → DriverDocument, nullable)
                                          → Có giá trị khi verification_type = DOCUMENT
- vehicle_id            : Long         ── Phương tiện được xét duyệt (FK → Vehicle, nullable)
                                          → Có giá trị khi verification_type = VEHICLE
- admin_id              : Long         ── Admin thực hiện xét duyệt (FK → Admin)
- status                : Enum         ── Kết quả xét duyệt:
                                          PENDING (chờ duyệt)
                                          APPROVED (đã duyệt ✅)
                                          REJECTED (bị từ chối ❌)
- rejection_reason      : String       ── Lý do từ chối (nullable — null nếu APPROVED)
                                          Ví dụ: "Ảnh mờ, không đọc được số GPLX"
- verified_at           : Timestamp    ── Thời điểm Admin xét duyệt
- created_at            : Timestamp    ── Thời điểm tạo hồ sơ
──────────────────────────────────
+ approve()             : void         ── Admin phê duyệt → status = APPROVED
+ reject()              : void         ── Admin từ chối → ghi rejection_reason
```

> [!NOTE]
> **Quy trình xét duyệt của Admin thông qua `VerificationRecord`:**
> 1. **Duyệt tư cách tài xế (`verification_type = DOCUMENT`):** Admin kiểm tra giấy tờ tùy thân của tài xế (`ID_CARD`, `DRIVER_LICENSE`) để xác nhận người này đủ điều kiện hành nghề.
> 2. **Duyệt phương tiện (`verification_type = VEHICLE`):** Admin mở hồ sơ xe, đối chiếu song song **ảnh xe thực tế** với **ảnh Cà vẹt xe** (`registration_paper_url`) và **Bảo hiểm xe** (`insurance_paper_url`) để đảm bảo xe chính chủ/hợp pháp và an toàn.
> → Điều kiện để tài xế được phép mở chuyến (`publishTrip`): Tất cả giấy tờ nhân thân bắt buộc VÀ ít nhất 1 xe đều phải có `status = APPROVED`.

---

### 6.9. DriverStatistics

**Ý nghĩa:** Thống kê hoạt động của tài xế — tập trung các chỉ số hiệu suất vào **1 thực thể riêng** thay vì để trong Driver. Quan hệ **1–1** với Driver. Hiển thị trên **Dashboard tài xế**.

```
DriverStatistics
──────────────────────────────────
- statistic_id          : Long         ── Mã định danh (PK)
- driver_id             : Long         ── Tài xế (FK → Driver, Unique — quan hệ 1–1)
- total_trips           : int          ── Tổng số chuyến đã hoàn thành — thể hiện kinh nghiệm
- total_earnings        : Decimal      ── Tổng thu nhập tích lũy (VNĐ)
- total_passengers      : int          ── Tổng số hành khách đã chở
- total_distance_km     : Double       ── Tổng quãng đường đã đi (km)
- total_reviews         : int          ── Tổng số đánh giá nhận được
- completion_rate       : Double       ── Tỷ lệ hoàn thành chuyến (%) — chuyến hoàn thành / tổng chuyến
- cancellation_count    : int          ── Số lần hủy chuyến
- updated_at            : Timestamp    ── Thời điểm cập nhật lần cuối (sau mỗi chuyến hoàn thành)
──────────────────────────────────
+ updateAfterTrip()     : void         ── Cập nhật thống kê sau khi chuyến hoàn thành
+ getMonthlyEarnings()  : Decimal      ── Tính thu nhập tháng hiện tại
+ getWeeklyTrips()      : int          ── Đếm số chuyến tuần hiện tại
```

---

### 6.10. OperatingRoute

**Ý nghĩa:** Hướng di chuyển mà tài xế đăng ký — đại diện cho **tuyến đường mà tài xế thường xuyên chạy** (ví dụ: "TP.HCM → Đà Lạt"). Mục đích chính: khi hành khách đăng RideRequest trên tuyến này mà không tìm được Trip phù hợp, hệ thống tra bảng OperatingRoute → tìm tài xế có hướng di chuyển khớp → gửi thông báo.

Quan hệ **1–0..**** với Driver (1 tài xế có thể đăng ký nhiều hướng di chuyển, mỗi record là 1 hướng).

> [!IMPORTANT]
> **Phân biệt OperatingRoute và Trip:**
> - **OperatingRoute** = hướng di chuyển **tổng quát** mà tài xế đăng ký → **để nhận thông báo** khi có RideRequest
> - **Trip** = chuyến đi **cụ thể** với ngày/giờ/giá/ghế trên Marketplace

```
OperatingRoute
──────────────────────────────────
- route_id              : Long         ── Mã định danh (PK)
- driver_id             : Long         ── Tài xế đăng ký hướng này (FK → Driver)
- route_name            : String       ── Tên hướng di chuyển (ví dụ: "TP.HCM → Đà Lạt")
- origin_city           : String       ── Thành phố/tỉnh xuất phát (ví dụ: "TP. Hồ Chí Minh")
- origin_lat            : Double       ── Vĩ độ điểm xuất phát — dùng cho truy vấn geospatial
- origin_lng            : Double       ── Kinh độ điểm xuất phát
- destination_city      : String       ── Thành phố/tỉnh đích (ví dụ: "Đà Lạt")
- destination_lat       : Double       ── Vĩ độ điểm đích
- destination_lng       : Double       ── Kinh độ điểm đích
- is_active             : Boolean      ── Tài xế có đang hoạt động trên tuyến này không?
                                          → true: nhận thông báo RideRequest trên tuyến
                                          → false: tạm ngưng, không nhận thông báo
- created_at            : Timestamp    ── Thời điểm đăng ký
──────────────────────────────────
+ activate()            : void         ── Kích hoạt → bắt đầu nhận thông báo
+ deactivate()          : void         ── Tạm ngưng → ngừng nhận thông báo
```

---

### 6.11. Trip

**Ý nghĩa:** **Thực thể trung tâm** — một chuyến đi **cụ thể** mà tài xế publish lên Marketplace, có ngày giờ, giá, số ghế, phạm vi đón trả. Đây là đối tượng mà hành khách tìm kiếm và đặt chỗ.

```
Trip
──────────────────────────────────
- trip_id               : Long         ── Mã định danh chuyến đi (PK)
- driver_id             : Long         ── Tài xế tạo chuyến (FK → Driver)
- vehicle_id            : Long         ── Xe sử dụng (FK → Vehicle)
- origin_address        : String       ── Địa chỉ xuất phát (ví dụ: "Quận 1, TP.HCM")
- origin_lat            : Double       ── Vĩ độ điểm xuất phát — PostGIS geospatial query
- origin_lng            : Double       ── Kinh độ điểm xuất phát
- destination_address   : String       ── Địa chỉ điểm đến (ví dụ: "Trung tâm Đà Lạt")
- destination_lat       : Double       ── Vĩ độ điểm đến
- destination_lng       : Double       ── Kinh độ điểm đến
- departure_time        : Timestamp    ── Thời gian khởi hành dự kiến (ví dụ: 12/09/2026 05:30)
- estimated_arrival     : Timestamp    ── Thời gian đến dự kiến — tính từ Directions API
- available_seats       : int          ── Số ghế mở bán còn trống (tài xế thiết lập khi tạo chuyến,
                                          Service tự động trừ khi có booking mới)
- price_per_seat        : Decimal      ── Giá/người cho toàn tuyến (VNĐ) — tài xế tự đặt
- pickup_range_km       : Double       ── Phạm vi đón trả (km) — tạo Route Corridor
- status                : Enum         ── State machine:
                                          DRAFT → PUBLISHED → OPEN_FOR_BOOKING → PARTIALLY_BOOKED
                                          → FULL → IN_PROGRESS → COMPLETED / CANCELLED / EXPIRED
- driver_note           : String       ── Ghi chú từ tài xế (ví dụ: "Dừng nghỉ 15 phút giữa đường")
- created_at            : Timestamp    ── Thời điểm tạo chuyến
- updated_at            : Timestamp    ── Thời điểm cập nhật lần cuối
──────────────────────────────────
+ publish()             : void             ── Đăng lên Marketplace → status = PUBLISHED
+ updateStatus()        : void             ── Cập nhật trạng thái (theo state machine)
+ addBooking()          : Booking          ── Thêm booking → giảm available_seats
+ checkSeatAvailability(): boolean         ── Kiểm tra còn đủ ghế cho chặng cụ thể không (Service logic)
+ start()               : void             ── Bắt đầu di chuyển → kích hoạt GPS
+ complete()            : void             ── Hoàn thành chuyến
+ cancel()              : void             ── Hủy chuyến → thông báo cho HK
+ getStops()            : List<RouteStop>  ── Lấy điểm dừng (sắp xếp theo thứ tự tối ưu)
+ getBookings()         : List<Booking>    ── Lấy tất cả booking trên chuyến
```

> [!NOTE]
> **Cơ chế quản lý ghế (`available_seats`) & Đặt chỗ theo chặng (Leg-based Seating):**
> 1. **Thuộc tính `available_seats` (Hiển thị nhanh & Quản lý số ghế mở bán):** Lưu số ghế trống mà tài xế muốn mở bán cho chuyến đi (không bắt buộc bằng tổng số ghế vật lý `seat_capacity` của xe). Khi có người đặt, Service tự động trừ số ghế khả dụng.
> 2. **Kiểm tra ghế theo từng chặng (Leg-based Seating ở tầng Service):**
>    - Đối với chuyến đi ghép liên tỉnh qua nhiều điểm dừng (`RouteStop` $1 \rightarrow 2 \rightarrow 3 \rightarrow 4$):
>      - Hành khách A đi từ Stop 1 $\rightarrow$ Stop 2 (xuống xe tại Stop 2).
>      - Hành khách B hoàn toàn có thể đặt chỗ từ Stop 2 $\rightarrow$ Stop 4 (sử dụng lại chính chiếc ghế mà khách A vừa trả).
>    - **Nguyên tắc Service:** Khi khách đặt chặng từ Stop $X \rightarrow Y$, Service tính số khách thực tế trên từng chặng nhỏ giữa các `RouteStop`. Nếu mọi chặng từ $X \rightarrow Y$ đều thỏa mãn: `(số ghế mở bán - số khách trên xe) >= passenger_count` thì cho phép đặt chỗ thành công.

---

### 6.12. RideRequest

**Ý nghĩa:** Yêu cầu chuyến đi — được tạo khi hành khách **tìm kiếm không có Trip nào phù hợp**. HK đăng nhu cầu lên Request Pool → hệ thống tìm trong bảng OperatingRoute các tài xế có hướng di chuyển khớp → gửi thông báo → tài xế accept → publish Trip mới.

```
RideRequest
──────────────────────────────────
- request_id            : Long         ── Mã định danh yêu cầu (PK)
- passenger_id          : Long         ── Hành khách tạo yêu cầu (FK → Passenger)
- request_type          : Enum         ── Loại yêu cầu: SHARED (đi ghép mặc định) / PRIVATE (bao xe riêng)
- origin_address        : String       ── Địa chỉ xuất phát
- origin_lat            : Double       ── Vĩ độ điểm xuất phát
- origin_lng            : Double       ── Kinh độ điểm xuất phát
- destination_address   : String       ── Địa chỉ điểm đến
- destination_lat       : Double       ── Vĩ độ điểm đến
- destination_lng       : Double       ── Kinh độ điểm đến
- preferred_date        : Date         ── Ngày muốn đi
- time_window_start     : Time         ── Khung giờ bắt đầu (ví dụ: 05:00)
- passenger_count       : int          ── Số hành khách cần đi
- price_range_min       : Decimal      ── Khoảng giá mong muốn — min (ví dụ: 200.000đ)
- price_range_max       : Decimal      ── Khoảng giá mong muốn — max (ví dụ: 400.000đ)
- status                : Enum         ── OPEN → MATCHING → DRIVER_INTERESTED → ACCEPTED
                                          → BOOKED / CANCELLED / EXPIRED
- created_at            : Timestamp    ── Thời điểm đăng yêu cầu
- expires_at            : Timestamp    ── Thời hạn — quá hạn thì EXPIRED
──────────────────────────────────
+ post()                : void             ── Đăng lên Request Pool
+ cancel()              : void             ── HK hủy yêu cầu
+ markAsBooked()        : void             ── Đánh dấu yêu cầu đã được tài xế nhận và tạo Booking
+ getInterestedDrivers(): List<Driver>     ── Lấy danh sách tài xế quan tâm
```

> [!NOTE]
> **Tại sao không lưu `matched_trip_id` ở `RideRequest`?**
> - Lúc khách tạo `RideRequest`, trong hệ thống **chưa hề có `Trip` hay `Booking` nào**.
> - Khi tài xế bấm Accept $\rightarrow$ Hệ thống tạo ra một `Trip` mới và tự động tạo luôn một vé **`Booking`** đầu tiên cho khách (`Booking.ride_request_id = request_id`, `Booking.trip_id = trip_id`).
> - Mọi thông tin liên kết giữa `RideRequest` và `Trip` được tra cứu trực tiếp thông qua thực thể `Booking` này, giúp loại bỏ khóa ngoại vòng (cyclic dependency) và tránh trùng lặp dữ liệu.

---

### 6.13. Booking

**Ý nghĩa:** Đơn đặt chỗ — **mối liên kết trực tiếp** giữa 1 Passenger và 1 Trip. Đồng thời là **bảng trung gian** cho quan hệ N–N (1 HK đặt nhiều chuyến, 1 chuyến có nhiều HK), nhưng có lifecycle riêng với nhiều thuộc tính nghiệp vụ.

```
Booking
──────────────────────────────────
- booking_id            : Long         ── Mã đơn đặt chỗ (PK)
- trip_id               : Long         ── Chuyến đi được đặt (FK → Trip)
- passenger_id          : Long         ── Hành khách đặt chỗ (FK → Passenger)
- ride_request_id       : Long         ── RideRequest liên quan (FK, nullable — null nếu đặt trực tiếp)
- passenger_count       : int          ── Số người đi cùng (1 booking có thể cho nhóm)
- pickup_address        : String       ── Địa chỉ đón cụ thể
- pickup_lat            : Double       ── Vĩ độ điểm đón
- pickup_lng            : Double       ── Kinh độ điểm đón
- dropoff_address       : String       ── Địa chỉ trả cụ thể
- dropoff_lat           : Double       ── Vĩ độ điểm trả
- dropoff_lng           : Double       ── Kinh độ điểm trả
- total_price           : Decimal      ── Tổng giá = price_per_seat × passenger_count
- status                : Enum         ── PENDING → CONFIRMED → PICKED_UP → IN_TRANSIT
                                          → DROPPED_OFF → COMPLETED / CANCELLED / NO_SHOW
- booked_at             : Timestamp    ── Thời điểm đặt chỗ
- cancelled_at          : Timestamp    ── Thời điểm hủy (nullable)
- cancellation_reason   : String       ── Lý do hủy
──────────────────────────────────
+ confirm()             : void         ── Xác nhận → status = CONFIRMED
+ cancel()              : void         ── Hủy → hoàn ghế cho Trip
+ markPickedUp()        : void         ── Tài xế xác nhận đã đón
+ markDroppedOff()      : void         ── Tài xế xác nhận đã trả
+ calculatePrice()      : Decimal      ── Tính tổng giá
```

---

### 6.14. RouteStop

**Ý nghĩa:** Điểm dừng trên lộ trình — là **OUTPUT** của quá trình gọi **Directions API** (với `optimize_waypoints: true`). API nhận toạ độ thô từ các Booking → trả về **thứ tự đón/trả tối ưu** → Backend tạo RouteStop với `stop_order` tương ứng.

> [!IMPORTANT]
> **Luồng tạo RouteStop + RouteDetail:**
> ```
> Booking (toạ độ pickup/dropoff) + Trip (origin/destination)
>         ↓ tập hợp toạ độ (chưa có thứ tự)
> Directions API (optimize_waypoints: true)
>         ↓ trả về: waypoint_order + polyline + legs (distance, duration, ETA)
> Tạo ĐỒNG THỜI:
>   ├─ RouteStop  (thứ tự + ETA từ waypoint_order + legs)
>   └─ RouteDetail (polyline + distance + duration từ API response)
> ```
> → **Cả hai đều là OUTPUT** của Directions API, không phải RouteStop là input của RouteDetail.

> [!NOTE]
> **Tại sao không lưu address/lat/lng?** Vì RouteStop có `booking_id` FK → toạ độ đã có sẵn:
> - **PICKUP**: lấy từ `Booking.pickup_lat/lng`
> - **DROPOFF**: lấy từ `Booking.dropoff_lat/lng`
> - **ORIGIN**: lấy từ `Trip.origin_lat/lng` (booking_id = null)
> - **DESTINATION**: lấy từ `Trip.destination_lat/lng` (booking_id = null)
> → Không cần lưu trùng lặp, tránh dữ liệu bất đồng bộ.

```
RouteStop
──────────────────────────────────
- stop_id               : Long         ── Mã định danh (PK)
- trip_id               : Long         ── Chuyến đi chứa điểm dừng (FK → Trip)
- booking_id            : Long         ── Booking liên quan (FK → Booking, nullable)
                                          → null khi stop_type = ORIGIN hoặc DESTINATION
                                          → có giá trị khi stop_type = PICKUP hoặc DROPOFF
- stop_type             : Enum         ── Loại điểm dừng:
                                          ORIGIN (điểm xuất phát của tài xế)
                                          PICKUP (đón hành khách)
                                          DROPOFF (trả hành khách)
                                          DESTINATION (điểm kết thúc của tài xế)
- stop_order            : int          ── Thứ tự dừng (1, 2, 3...) — từ Directions API
                                          (waypoint_order) → Driver đi theo thứ tự này
- estimated_arrival     : Timestamp    ── ETA — thời gian dự kiến tài xế đến điểm này
                                          → Tính từ legs[].duration của Directions API
                                          → Hiển thị cho HK: "Tài xế sẽ đón bạn lúc ~6:15"
                                          → Cập nhật realtime khi tài xế di chuyển
- actual_arrival        : Timestamp    ── Thời gian thực tế đến (nullable — null khi chưa đến)
- status                : Enum         ── PENDING → APPROACHING → ARRIVED → COMPLETED / SKIPPED
- created_at            : Timestamp    ── Thời điểm tạo
──────────────────────────────────
+ markArrived()         : void         ── Tài xế xác nhận đã đến
+ markCompleted()       : void         ── Hoàn thành đón/trả
+ updateETA()           : void         ── Cập nhật ETA mới (gọi khi vị trí tài xế thay đổi)
+ getLocation()         : LatLng       ── Lấy toạ độ từ Booking hoặc Trip (tuỳ stop_type)
```

---

### 6.15. RouteDetail

**Ý nghĩa:** Thông tin lộ trình chi tiết — là **OUTPUT** của Directions API, được tạo **đồng thời** với RouteStop. Mỗi chuyến đi (`Trip`) có đúng **1 lộ trình tổng thể duy nhất (Quan hệ Composition 1–1)** kết nối toàn bộ các điểm đón/trả từ điểm xuất phát đến điểm kết thúc.

> [!NOTE]
> **Tối ưu hóa kiến trúc của `RouteDetail`:**
> 1. **Tại sao không lưu sub-route riêng cho từng hành khách?**
>    - Chuỗi `encoded_polyline` rất dài và nặng. Nếu lưu riêng từng sub-route cho mỗi khách, CSDL sẽ bị phình to với các chuỗi polyline trùng lặp các đoạn đường nhau.
>    - Hệ thống chỉ lưu **duy nhất 1 Master Route** cho `Trip`. Khi hành khách mở app, Frontend dùng chung polyline này kết hợp với toạ độ đón/trả của khách để highlight (tô màu) chặng đường của riêng họ. Trải nghiệm này vừa trực quan (khách thấy xe đang di chuyển về phía mình), vừa giúp Database siêu nhẹ.
> 2. **Tại sao không lưu `waypoints_json`?** 
>    - Waypoints được **xử lý ở tầng Service** của Backend: Service gom toạ độ từ Booking + Trip $\rightarrow$ gửi API. Đây là dữ liệu tạm thời (transient), không cần lưu trong DB.

```
RouteDetail (Quan hệ 1–1 với Trip)
──────────────────────────────────
- route_detail_id       : Long         ── Mã định danh (PK)
- trip_id               : Long         ── Chuyến đi sở hữu lộ trình này (FK → Trip, Unique)
- encoded_polyline      : Text         ── Polyline mã hóa toàn tuyến từ Directions API
- total_distance_km     : Double       ── Tổng khoảng cách toàn chuyến (km)
- total_duration_min    : int          ── Tổng thời gian di chuyển dự kiến (phút)
- total_detour_min      : int          ── Thời gian lệch tuyến so với đi thẳng (phút)
- created_at            : Timestamp    ── Thời điểm tạo
- updated_at            : Timestamp    ── Cập nhật khi dynamic re-routing
──────────────────────────────────
+ recalculate()         : void         ── Gọi lại Directions API khi có điểm đón/trả mới
+ getPolyline()         : List<LatLng> ── Decode polyline thành toạ độ để vẽ bản đồ
```

---

### 6.16. LocationHistory

**Ý nghĩa:** Lịch sử vị trí GPS — "Hộp đen hành trình" lưu lại từng vị trí tài xế gửi lên (mỗi 3–5 giây). Phục vụ realtime tracking, xoay biểu tượng xe, replay hành trình thực tế, geofencing đón trả và đối chiếu an toàn/khiếu nại.

```
LocationHistory
──────────────────────────────────
- location_id           : Long         ── Mã định danh (PK)
- trip_id               : Long         ── Chuyến đi đang theo dõi (FK → Trip)
- latitude              : Double       ── Vĩ độ hiện tại
- longitude             : Double       ── Kinh độ hiện tại
- speed                 : Double       ── Tốc độ di chuyển (km/h)
- heading               : Double       ── Hướng di chuyển (0–360 độ) → xoay icon xe trên bản đồ
- recorded_at           : Timestamp    ── Thời điểm ghi nhận
──────────────────────────────────
+ record()              : void         ── Lưu 1 bản ghi vị trí mới
+ getLatestByTrip()     : Location     ── Lấy vị trí mới nhất của chuyến đi
+ isOffRoute()          : boolean      ── Kiểm tra tài xế có đi chệch RouteDetail dự kiến không
```

> [!NOTE]
> **1. Nhiệm vụ chính của `LocationHistory`:**
> - **Realtime Tracking:** Driver App gửi GPS định kỳ (3–5s) qua WebSocket/MQTT. Backend broadcast vị trí tức thời cho tất cả hành khách có Booking trong chuyến đi đó.
> - **Xoay icon xe (`heading`):** Góc di chuyển $0^\circ - 360^\circ$ giúp bản đồ Frontend xoay đầu xe theo đúng chiều chuyển động thực tế.
> - **Replay hành trình (Vết bánh xe thực tế):** Lưu lại toàn bộ chuỗi di chuyển thực tế từ `IN_PROGRESS` đến `COMPLETED`, phục vụ xem lại lịch sử hành trình.
> - **Geofencing tự động với `RouteStop`:** Khi vị trí mới nhất cách toạ độ của `RouteStop` < 50m, hệ thống tự động push thông báo *"Tài xế đã đến gần điểm đón"* và cập nhật trạng thái `RouteStop.status = ARRIVED`.
> - **Phát hiện lệch đường (Off-route Detection):** So khớp toạ độ thực tế với `RouteDetail.encoded_polyline`. Nếu lệch > 300m, hệ thống kích hoạt dynamic re-routing (tính lại lộ trình).
> - **Giải quyết khiếu nại & An toàn:** Cung cấp dữ liệu khách quan kèm mốc thời gian (`recorded_at`) và tốc độ (`speed`) để Admin đối chứng khi có sự cố hoặc tranh chấp.

> [!IMPORTANT]
> **2. Mối quan hệ với các thực thể khác:**
> - **Với `Trip` (Composition `1` – `0..*`):** Gắn liền với vòng đời của `Trip`. Khi chuyến đi bắt đầu thì mới sinh ra các bản ghi vị trí (`trip_id`). Tài xế thực hiện chuyến đi được xác định trực tiếp qua `Trip.driver_id` (chuẩn hóa 3NF, loại bỏ `driver_id` dư thừa để tối ưu hóa hàng triệu bản ghi).
> - **Với `RouteDetail` (Nghiệp vụ - Kế hoạch vs Thực tế):** `RouteDetail` là lộ trình **dự kiến / lý thuyết** từ Directions API; `LocationHistory` là lộ trình **chạy thực tế**. Hai bên đối chiếu để phát hiện lệch tuyến.
> - **Với `RouteStop` (Nghiệp vụ - Geofencing & ETA):** Vị trí thực tế dùng để cập nhật lại ETA (`RouteStop.estimated_arrival`) và tự động chuyển trạng thái đón/trả.
> - **Với `Booking` (Nghiệp vụ):** Hành khách lắng nghe stream toạ độ qua `trip_id` của Booking để xem xe đang ở đâu.

> [!TIP]
> **3. Lưu ý kiến trúc khi triển khai (Hot Data vs Cold Data):**
> - **Hot Data (Realtime):** Toạ độ realtime cần độ trễ thấp (< 100ms) nên được xử lý qua **Redis / WebSocket Server**, không ghi ổ đĩa liên tục mỗi 3s trên CSDL quan hệ để tránh quá tải I/O.
> - **Cold Data (Storage):** Gom theo lô (batch insert) hoặc nén lọc (downsampling - loại bỏ các điểm đứng yên kẹt xe) trước khi ghi vào bảng `LocationHistory` trong PostgreSQL/TimescaleDB/PostGIS phục vụ tra cứu lịch sử.

---

### 6.17. Review

**Ý nghĩa:** Đánh giá sau chuyến đi — **Hành khách đánh giá tài xế** sau khi hoàn thành chuyến (`COMPLETED`). Mỗi Booking có tối đa **1 đánh giá duy nhất** từ hành khách. Điểm đánh giá trực tiếp cập nhật vào `Driver.average_rating` và `DriverStatistics`, ảnh hưởng đến Matching Score khi tìm chuyến.

```
Review (Chuẩn hóa 3NF tuyệt đối)
──────────────────────────────────
- review_id             : Long         ── Mã định danh (PK)
- booking_id            : Long         ── Booking được đánh giá (FK → Booking, Unique)
- rating                : int          ── Điểm đánh giá (1–5 sao)
- comment               : String       ── Nhận xét chi tiết
- created_at            : Timestamp    ── Thời điểm gửi đánh giá
──────────────────────────────────
+ submit()              : void         ── Gửi → cập nhật average_rating của tài xế
+ isValidRating()       : boolean      ── Kiểm tra điểm đánh giá hợp lệ (1 <= rating <= 5)
```

> [!NOTE]
> **Tối ưu chuẩn hóa 3NF tuyệt đối:**
> - **Tại sao không lưu `passenger_id`, `driver_id`, `trip_id`?**
>   - Thực thể `Booking` đã lưu `passenger_id` (người đặt vé/đánh giá) và `trip_id` (chuyến đi).
>   - Từ `trip_id`, thực thể `Trip` đã lưu `driver_id` (tài xế được đánh giá).
>   - Do đó, `Review` chỉ cần liên kết với `booking_id` là hoàn toàn xác định được người đánh giá, tài xế và chuyến đi, loại bỏ 100% nguy cơ bất đồng bộ dữ liệu.
> - **Tại sao `booking_id` là Unique?** Vì hệ thống áp dụng cơ chế đánh giá 1 chiều (Hành khách đánh giá Tài xế). Ràng buộc `booking_id (Unique)` đảm bảo mỗi Booking hoàn thành chỉ được phép gửi đánh giá 1 lần duy nhất, ngăn ngừa spam hoặc sửa điểm ảo.
> - **Điều kiện đánh giá:** Chỉ cho phép tạo Review khi `Booking.status == COMPLETED` và trong thời hạn quy định (ví dụ: trong vòng 7 ngày sau khi chuyến kết thúc).

---

### 6.18. Notification

**Ý nghĩa:** Thông báo hệ thống — push notification (FCM) + in-app notification. Điều hướng trực tiếp (Deep Linking) đến màn hình liên quan dựa trên `notification_type` và `reference_id`.

```
Notification (Tinh gọn)
──────────────────────────────────
- notification_id       : Long         ── Mã định danh (PK)
- user_id               : Long         ── Người nhận (FK → User)
- title                 : String       ── Tiêu đề
- body                  : String       ── Nội dung chi tiết
- notification_type     : Enum         ── BOOKING_CONFIRMED / TRIP_STARTED / DRIVER_ARRIVING
                                          / RIDE_REQUEST_MATCH / TRIP_CANCELLED / REVIEW_REMINDER / SYSTEM
- reference_id          : Long         ── ID đối tượng liên quan (nullable) → navigate khi click
- is_read               : Boolean      ── Đã đọc chưa? (Mặc định false)
- created_at            : Timestamp    ── Thời điểm gửi
──────────────────────────────────
+ markAsRead()          : void         ── Đánh dấu đã đọc
+ send()                : void         ── Gửi thông báo
```

---

### 6.19. ChatMessage

**Ý nghĩa:** Tin nhắn trao đổi trực tiếp giữa Hành khách và Tài xế bằng văn bản (text-only) — gắn với ngữ cảnh 1 Booking cụ thể để điều phối đón/trả.

```
ChatMessage (Chat văn bản tinh gọn)
──────────────────────────────────
- message_id            : Long         ── Mã tin nhắn (PK)
- booking_id            : Long         ── Booking liên quan (FK → Booking) — ngữ cảnh chat
- sender_id             : Long         ── Người gửi (FK → User)
- receiver_id           : Long         ── Người nhận (FK → User)
- content               : String       ── Nội dung tin nhắn văn bản
- is_read               : Boolean      ── Đã đọc chưa? (Mặc định false)
- sent_at               : Timestamp    ── Thời điểm gửi
──────────────────────────────────
+ send()                : void         ── Gửi (qua WebSocket)
+ markAsRead()          : void         ── Đánh dấu đã đọc
```

---

### 6.20. Payment

**Ý nghĩa:** Trạng thái thanh toán vé — ghi nhận Hành khách đã trả tiền cho Tài xế hay chưa. Trong mô hình Carpooling, **hành khách và tài xế tự thanh toán với nhau bên ngoài nền tảng** (tiền mặt, chuyển khoản...). Nền tảng chỉ theo dõi trạng thái `PENDING` / `COMPLETED`. Mỗi Booking có tối đa **1 Payment duy nhất**.

```
Payment (Trạng thái thanh toán vé)
──────────────────────────────────
- payment_id            : Long         ── Mã giao dịch (PK)
- booking_id            : Long         ── Booking được thanh toán (FK → Booking, Unique)
- amount                : Decimal      ── Số tiền cần thanh toán (VNĐ)
- status                : Enum         ── PENDING / COMPLETED
- paid_at               : Timestamp    ── Thời điểm tài xế xác nhận đã nhận tiền (nullable)
- created_at            : Timestamp    ── Thời điểm tạo
──────────────────────────────────
+ confirmPayment()      : void         ── Tài xế bấm xác nhận đã nhận tiền từ khách
```

> [!NOTE]
> **Tại sao Payment chỉ lưu trạng thái (`status`) mà không lưu phương thức thanh toán (`payment_method`)?**
> - Trong mô hình Carpooling (đi chung xe), hành khách và tài xế tự thỏa thuận hình thức trả tiền (tiền mặt, chuyển khoản, MoMo...) bên ngoài nền tảng, giống cách XanhSM / BlaBlaCar hoạt động.
> - Nền tảng SmartRide **không xử lý luồng tiền thanh toán vé** — chỉ đóng vai trò ghi nhận trạng thái: Khi chuyến đi hoàn thành, tài xế bấm *"Xác nhận đã nhận tiền"* → `Payment.status` chuyển từ `PENDING` sang `COMPLETED`.
> - Phí sàn (hoa hồng nền tảng) được thu riêng qua **DriverWallet** (Ví ký quỹ tài xế), không liên quan đến hoá đơn thanh toán vé của khách.

---

### 6.21. DriverWallet

**Ý nghĩa:** Ví ký quỹ tài xế — cơ chế **thu phí sàn (Platform Fee)** của nền tảng. Tài xế phải nạp tiền ký quỹ trước khi hoạt động. Khi mỗi chuyến đi hoàn thành, hệ thống **tự động trừ hoa hồng** (ví dụ 10%) từ ví. Nếu số dư dưới mức tối thiểu (`minimum_balance`), tài xế không được đăng chuyến mới. Quan hệ **1–1** với Driver.

```
DriverWallet (Ví ký quỹ tài xế)
──────────────────────────────────
- wallet_id             : Long         ── Mã ví (PK)
- driver_id             : Long         ── Tài xế sở hữu ví (FK → Driver, Unique — quan hệ 1–1)
- balance               : Decimal      ── Số dư ví hiện tại (VNĐ)
- minimum_balance       : Decimal      ── Số dư tối thiểu để được hoạt động (ví dụ: 50.000đ)
- updated_at            : Timestamp    ── Lần cập nhật số dư cuối cùng
- created_at            : Timestamp    ── Thời điểm tạo ví (khi tài xế đăng ký thành công)
──────────────────────────────────
+ topUp()               : void         ── Nạp tiền vào ví (qua MoMo/VNPay/Bank Transfer)
+ deductFee()           : void         ── Trừ phí sàn khi chuyến đi hoàn thành
+ hasSufficientBalance(): boolean      ── Kiểm tra số dư >= minimum_balance
+ getBalance()          : Decimal      ── Lấy số dư hiện tại
```

> [!NOTE]
> **Luồng hoạt động của DriverWallet:**
> 1. Tài xế đăng ký thành công → Hệ thống tự động tạo `DriverWallet` (`balance = 0`).
> 2. Tài xế nạp tiền ký quỹ (ví dụ: +200.000đ qua MoMo) → `WalletTransaction` ghi nhận `TOP_UP`.
> 3. Khi chuyến đi hoàn thành (`Trip.status = COMPLETED`) → Server tự động gọi `deductFee()`:
>    - Tính phí sàn = 10% × `Payment.amount` (của mỗi Booking trong chuyến).
>    - Trừ tiền từ `balance`, ghi `WalletTransaction` loại `PLATFORM_FEE`.
> 4. Nếu `balance < minimum_balance` → Tài xế bị chặn đăng chuyến mới cho đến khi nạp thêm tiền.

---

### 6.22. WalletTransaction

**Ý nghĩa:** Lịch sử giao dịch ví — ghi lại mọi biến động số dư của `DriverWallet` (nạp tiền / trừ phí sàn). Phục vụ đối soát tài chính, báo cáo doanh thu và giải quyết khiếu nại.

```
WalletTransaction (Lịch sử giao dịch ví)
──────────────────────────────────
- transaction_id        : Long         ── Mã giao dịch ví (PK)
- wallet_id             : Long         ── Ví thực hiện giao dịch (FK → DriverWallet)
- type                  : Enum         ── TOP_UP (nạp tiền) / PLATFORM_FEE (trừ phí sàn)
- amount                : Decimal      ── Số tiền giao dịch (VNĐ, luôn dương)
- balance_after         : Decimal      ── Số dư ví sau giao dịch (snapshot — tra cứu nhanh)
- reference_id          : Long         ── ID tham chiếu (trip_id nếu PLATFORM_FEE, null nếu TOP_UP)
- description           : String       ── Mô tả giao dịch (VD: "Phí sàn chuyến HCM-ĐL #123")
- transaction_ref       : String       ── Mã cổng thanh toán khi nạp tiền (nullable)
- created_at            : Timestamp    ── Thời điểm giao dịch
──────────────────────────────────
+ record()              : void         ── Ghi nhận giao dịch mới
```

---

