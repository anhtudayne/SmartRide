# 📋 SMARTRIDE — TÓM TẮT TÍNH NĂNG & CẤU TRÚC DỰ ÁN

> Tài liệu này được tạo để phục vụ thảo luận với Agent AI. Nội dung tóm lược từ `mo_ta_y_tuong_de_tai_smartride.md`, `CLASSDIAGRAM.md`, `backend_frontend_classdiagram.md` và cấu trúc source code thực tế.

---

## 1. TỔNG QUAN DỰ ÁN

| Hạng mục | Nội dung |
|---|---|
| **Tên ứng dụng** | SmartRide |
| **Loại hệ thống** | Intercity & Tourism Ride-Pooling Platform |
| **Không phải** | Ride-hailing (Grab/Be) — Không tìm tài xế gần nhất real-time |
| **Đối tượng chính** | Hành khách liên tỉnh/du lịch + Tài xế chủ động đăng chuyến |
| **Bài toán gốc** | Ghép nhiều hành khách vào cùng một chuyến xe tối ưu |
| **Innovation lõi** | Multi-criteria Intelligent Matching + Route Optimization |

### Câu mô tả cốt lõi
> SmartRide là nền tảng **Marketplace hai chiều** kết nối hành khách và tài xế liên tỉnh — tài xế chủ động công bố chuyến, hệ thống dùng thuật toán đa tiêu chí để ghép hành khách tối ưu, tối ưu hóa lộ trình đón/trả, giảm xe chạy rỗng.

---

## 2. CÁC VAI TRÒ HỆ THỐNG

| Vai trò | Mô tả |
|---|---|
| **Passenger** | Tìm chuyến, đặt chỗ, đăng Ride Request, theo dõi realtime, đánh giá |
| **Driver** | Đăng chuyến (Publish Trip), nhận khách, điều hướng, xem dashboard |
| **Trip Host** | Tạo Group Trip cho nhóm bạn bè/gia đình *(giai đoạn sau)* |
| **Admin** | Quản lý user, tài xế, phương tiện, chuyến đi, khiếu nại |
| **Matching Engine** | "Bộ não" ghép hành khách–tài xế tối ưu (component hệ thống) |
| **Optimization Engine** | Tối ưu route, thứ tự pickup/dropoff, Return Trip |

---

## 3. MÔ HÌNH HOẠT ĐỘNG — Supply–Demand Marketplace

```
         DRIVER PUBLISHES              PASSENGER REQUESTS
              TRIP                           TRIP
               │                              │
               ▼                              ▼
           Trip Pool  ←── INTELLIGENT ──→ Request Pool
                              MATCHING
                                │
                                ▼
                         FEASIBLE MATCHES
                                │
                                ▼
                             BOOKING
```

### 3 tình huống thực tế:
1. **Tài xế đăng trước → Hành khách tìm** *(cơ chế chính)*
2. **Hành khách đăng Ride Request → Tài xế nhận thông báo & accept**
3. **Cả hai cùng tồn tại** → Matching Engine ghép tối ưu

---

## 4. PHÂN LOẠI CHUYẾN ĐI

| Loại | Mô tả |
|---|---|
| **Private** | 1 booking chiếm toàn bộ xe |
| **Shared** | Chia xe với hành khách khác — giá rẻ hơn |
| **Group Trip** | Nhóm bạn bè/gia đình cùng đặt 1 xe *(giai đoạn sau)* |
| **Open Trip** | Tài xế mở ghế trên marketplace |

---

## 5. TÍNH NĂNG CHI TIẾT

### 5.1. Passenger App

| Tính năng | Mô tả |
|---|---|
| **Tìm chuyến** | Nhập From/To + ngày + số khách + khung giờ → xác nhận điểm đón trên map |
| **Kết quả tìm kiếm** | Bộ lọc: Best Match / Cheapest / Fastest / Least Detour / Highest Rated |
| **"Why this trip?"** | Giải thích lý do hệ thống đề xuất (route overlap, detour, rating...) |
| **Post Ride Request** | Đăng yêu cầu chuyến khi không tìm được → tài xế nhận notification |
| **Đặt chỗ & Thanh toán** | Lock ghế, thanh toán online |
| **Realtime Tracking** | GPS tài xế di chuyển trên map, ETA countdown, 3 giai đoạn (Pre-pickup / In-transit / Arriving) |
| **Chia sẻ hành trình** | Link theo dõi realtime không cần cài app |
| **Lịch sử & Đánh giá** | Xem lại chuyến cũ, chấm điểm tài xế |
| **Group Trip** | *(giai đoạn sau)* |

### 5.2. Driver App

| Tính năng | Mô tả |
|---|---|
| **Đăng ký tài xế** | eKYC (CCCD 2 mặt), GPLX, đăng ký xe, ảnh xe, tuyến hoạt động |
| **Publish Trip** | Nhập origin/destination/ngày/giờ/ghế/giá/phạm vi đón trả → lên marketplace |
| **Chiến lược nhận khách** | Auto Accept / Driver Approval / Invite Only |
| **Find Passenger Requests** | Chủ động tìm Ride Request của hành khách |
| **Active Trip Navigation** | Route tối ưu, turn-by-turn, xác nhận đón/trả từng khách |
| **Dashboard & Statistics** | Occupancy, doanh thu, empty distance, avg wait |
| **Return Trip Matching** | Gợi ý khách chiều về *(giai đoạn sau)* |
| **Suggested Trips** | Hệ thống gợi ý nhu cầu cao theo tuyến/thời gian |

### 5.3. Admin Web

| Tính năng | Mô tả |
|---|---|
| Quản lý người dùng | Passenger, Driver — duyệt, khóa, ban |
| Quản lý phương tiện & giấy phép | Verify Driver, kiểm tra GPLX, đăng ký xe |
| Giám sát chuyến đi | Chuyến đang hoạt động realtime |
| Xử lý khiếu nại | Tranh chấp, report |
| Báo cáo & Thống kê | Dashboard hệ thống |

### 5.4. AI Chatbot *(interaction layer, không phải innovation chính)*

Hành khách nói ngôn ngữ tự nhiên → LLM parse thành params JSON → gọi API Backend → Matching Engine tìm → LLM diễn đạt kết quả.

---

## 6. CƠ CHẾ GIÁ & PHẠM VI ĐÓN TRẢ

### Định giá
- Driver **tự đặt giá cố định/người** cho toàn tuyến
- Tất cả khách trên chuyến **cùng 1 mức giá** bất kể đón/trả ở đâu trong phạm vi
- Mỗi driver giá khác nhau → cạnh tranh tự do trên marketplace

### Phạm vi đón trả (Route Corridor)
Driver thiết lập **Phạm vi N km** → hệ thống tạo vùng "viên nang" bao quanh tuyến chính:
- **Vùng đón**: bán kính N km quanh điểm xuất phát
- **Vùng trả**: bán kính N km quanh điểm đến
- **Hành lang dọc tuyến**: dải N km 2 bên đường chính

Hành khách trong vùng → được đón/trả tận nơi, giá không đổi.

---

## 7. INTELLIGENT RIDE MATCHING ENGINE

### 7.1. Hard Criteria (ràng buộc cứng — loại nếu vi phạm)

| Tiêu chí | Ràng buộc |
|---|---|
| Pickup/Dropoff nằm trong Route Corridor | Bắt buộc |
| Sức chứa ghế còn đủ | Bắt buộc |
| Trạng thái chuyến OPEN_FOR_BOOKING | Bắt buộc |
| Khung giờ khởi hành | *Optional — nếu HK điền* |
| Loại xe | *Optional* |
| Max Detour | *Optional* |

### 7.2. Soft Criteria (tiêu chí mềm — tính điểm xếp hạng)

$$Score = w_1 \cdot RouteOverlap + w_2 \cdot TimeCompatibility + w_3 \cdot PickupProximity + w_4 \cdot Utilization - w_5 \cdot Detour + w_6 \cdot DriverRating$$

### 7.3. Pipeline 4 bước

```
① Candidate Generation    → Lọc sơ bộ (cùng tuyến, đúng ngày, giao phạm vi)
② Hard Constraint Filter  → Loại vi phạm ràng buộc cứng
③ Matching Score Calc     → Tính điểm đa tiêu chí
④ Ranking & Display       → Sắp xếp, hiển thị top 6 kết quả
```

### 7.4. Dynamic Ride Pooling
Khi hành khách mới xuất hiện sau khi chuyến đã có khách → Engine thử **chèn** vào route hiện tại, kiểm tra detour constraint → accept nếu thỏa mãn.

---

## 8. ROUTE OPTIMIZATION ENGINE

### Bài toán 2 bước:
1. **Tối ưu thứ tự đón/trả** — duyệt tất cả hoán vị (brute-force với ≤ 6 HK), chọn phương án tối thiểu hóa detour
2. **Xây dựng lộ trình thực tế** — gọi Google Maps Directions API với waypoints thứ tự tối ưu → polyline, ETA, turn-by-turn navigation

### Tính năng liên quan:
- **Sub-route extraction**: Cắt polyline tổng thể → lộ trình riêng từng hành khách
- **Dynamic Re-routing**: Khi có HK mới ghép vào → tính lại route + notify tất cả
- **Meeting Point Optimization**: Đề xuất điểm gặp chung thay vì door-to-door
- **Return Trip Matching** *(giai đoạn sau)*: Tìm HK cho chiều về, giảm deadheading

---

## 9. TRẠNG THÁI CHUYẾN ĐI (State Machine)

### Driver Trip:
```
DRAFT → PUBLISHED → OPEN_FOR_BOOKING → PARTIALLY_BOOKED → FULL → IN_PROGRESS → COMPLETED
                                                                        ↘ CANCELLED / EXPIRED
```

### Passenger Request:
```
OPEN → MATCHING → DRIVER_INTERESTED → ACCEPTED → BOOKED → COMPLETED
                                        ↘ CANCELLED / NO_SHOW
```

---

## 10. KIẾN TRÚC KỸ THUẬT

### Stack công nghệ

| Thành phần | Công nghệ |
|---|---|
| **Mobile App (Frontend)** | React Native + Expo Router |
| **Admin Web** | React (Vite) + TypeScript |
| **Backend** | NestJS (Node.js / TypeScript) |
| **Database** | PostgreSQL + Prisma ORM |
| **Realtime** | WebSocket (Socket.IO) — tracking module |
| **Queue** | BullMQ — matching processor |
| **Maps** | Google Maps / VietMap SDK |
| **AI Assistant** | OpenAI / Gemini (LLM + Function Calling) |
| **Upload** | Cloudinary |
| **Auth** | JWT + OTP |
| **Optimization** | Google OR-Tools / custom algorithm |

### Kiến trúc tổng thể
```
Passenger App ─┐
Driver App    ─┼──→ API Gateway (NestJS) ──→ Services
Admin Web     ─┘                                │
                              ┌─────────────────┴──────────────────┐
                         UserService          TripService       BookingService
                                                   │
                                          Matching Engine
                                                   │
                              ┌────────────────────┴────────────────────┐
                    Ride Pooling Matching              Route Optimization Engine
                              │                                     │
                              └──────────────┬──────────────────────┘
                                             ▼
                                      Google Maps API
                                             │
                                  WebSocket Server (GPS Tracking)
```

---

## 11. CẤU TRÚC THƯ MỤC DỰ ÁN

```
SmartRide/
├── backend/
│   └── smart-ride-backend/          # NestJS Backend
│       └── src/
│           ├── admin/               # Admin module (verify driver, manage)
│           ├── auth/                # Auth + OTP service
│           ├── bookings/            # Booking module
│           ├── drivers/             # Driver registration & management
│           ├── matching/            # Matching Engine + BullMQ processor
│           ├── notifications/       # Push notification
│           ├── payments/            # Payment module
│           ├── ratings/             # Review & Rating
│           ├── tracking/            # WebSocket GPS gateway
│           ├── trip-requests/       # Ride Request (Post by passenger)
│           ├── trips/               # Trip CRUD (Publish Trip)
│           ├── upload/              # Cloudinary upload service
│           ├── users/               # User management
│           └── vehicles/            # Vehicle management
│
├── frontend/                        # React Native (Expo Router)
│   └── src/
│       ├── app/
│       │   ├── (auth)/              # Splash, Login, Register, OTP, Onboarding, ForgotPwd
│       │   ├── (passenger)/         # Passenger screens
│       │   │   ├── (home)/          # Home screen
│       │   │   ├── notifications/   # Notifications
│       │   │   ├── profile/         # Profile
│       │   │   └── trips/           # Trip history
│       │   └── (driver)/            # Driver screens
│       │       ├── index.tsx        # Driver home
│       │       ├── publish.tsx      # Publish Trip
│       │       ├── active-trip.tsx  # Active Trip navigation
│       │       ├── trips.tsx        # My Trips
│       │       ├── statistics.tsx   # Dashboard / Earnings
│       │       ├── wallet.tsx       # Wallet
│       │       └── profile.tsx      # Driver profile
│       ├── components/
│       │   ├── common/              # Button, Input, Card, Avatar, Badge...
│       │   ├── home/                # HomeHeader, SearchBarButton, PromotionCarousel...
│       │   ├── navigation/          # CustomTabBar, DriverTabBar
│       │   └── notifications/       # NotificationCard
│       ├── services/                # API calls (authService, driverService, userService...)
│       ├── stores/                  # Zustand stores (useAuthStore, useHomeStore...)
│       └── types/                   # TypeScript types (user, trip, booking, vehicle...)
│
├── admin-web/                       # React Admin Dashboard (Vite)
│   └── src/
│       ├── App.tsx                  # Main app + routing
│       └── api.ts                   # Admin API calls
│
├── usecase_dia/                     # Use case diagrams (Mermaid)
│   ├── uc_tong_quan.md
│   ├── uc_dang_nhap.md
│   ├── uc_hanh_khach.md
│   ├── uc_tai_xe.md
│   └── uc_quan_tri.md
│
├── mock/                            # Mockup HTML + UseCase spec (.docx)
├── CLASSDIAGRAM.md                  # Class diagram chi tiết tất cả entities
├── backend_frontend_classdiagram.md # Class diagram Backend vs Frontend
├── bao_cao_de_tai_smartride.md      # Báo cáo đề tài (bản cũ)
├── mo_ta_y_tuong_de_tai_smartride.md # Tài liệu ý tưởng đầy đủ (1254 dòng)
└── cau_truc.md                      # File này — tóm tắt cho Agent
```

---

## 12. CÁC MODULE BACKEND (NestJS)

| Module | Controller | Service | Chức năng chính |
|---|---|---|---|
| `auth` | ✅ | ✅ + OTP | Đăng ký, đăng nhập, OTP, JWT |
| `users` | ✅ | ✅ | CRUD user, update profile |
| `drivers` | ✅ | ✅ | Đăng ký tài xế, upload giấy tờ, verify |
| `vehicles` | ✅ | ✅ | Thêm/sửa xe, ảnh xe |
| `trips` | ✅ | ✅ | Publish Trip, CRUD chuyến đi |
| `trip-requests` | ✅ | ✅ | Post Ride Request (passenger) |
| `bookings` | ✅ | ✅ | Đặt chỗ, hủy, xác nhận |
| `matching` | — | ✅ + Processor | Matching Engine + BullMQ queue |
| `tracking` | — | ✅ + Gateway | WebSocket GPS realtime |
| `notifications` | ✅ | ✅ | Push notification (FCM) |
| `payments` | ✅ | ✅ | Thanh toán, wallet |
| `ratings` | ✅ | ✅ | Đánh giá sau chuyến |
| `admin` | ✅ | ✅ | Verify driver, quản lý hệ thống |
| `upload` | ✅ | ✅ + Cloudinary | Upload ảnh |

---

## 13. CÁC ENTITIES (CLASS DIAGRAM TÓM TẮT)

| Entity | Vai trò |
|---|---|
| `User` | Abstract — thông tin cá nhân (id, fullname, avatar, dob, gender) |
| `UserAccount` | Thông tin đăng nhập (phone, email, password_hash, role, status) |
| `Passenger` | extends User — searchTrip, postRideRequest, bookTrip, trackTrip, submitReview |
| `Driver` | extends User — publishTrip, findPassengerRequests, navigate, viewEarnings |
| `Admin` | extends User — verifyDriver, manageUsers, resolveDispute |
| `Vehicle` | Xe của tài xế (loại, biển số, màu, ảnh, số chỗ) |
| `DriverDocument` | CCCD, GPLX, đăng ký xe, bảo hiểm |
| `VerificationRecord` | Lịch sử xét duyệt tài xế |
| `DriverStatistics` | Thống kê doanh thu, occupancy, empty distance |
| `Trip` | Chuyến đi (origin, destination, schedule, seats, price, pickup_range) |
| `TripPassenger` | Quan hệ Trip–Passenger (điểm đón/trả của từng HK, status) |
| `RideRequest` | Yêu cầu chuyến của hành khách (Post Ride Request) |
| `Booking` | Giao dịch đặt chỗ |
| `Payment` | Thông tin thanh toán |
| `Review` | Đánh giá sau chuyến |
| `LocationUpdate` | Lịch sử GPS của tài xế |
| `Notification` | Thông báo push |

---

## 14. PHÂN TẦNG PHÁT TRIỂN (PHASE)

| Phase | Nội dung | Trạng thái |
|---|---|---|
| Phase 1 | Auth, User, Driver, Vehicle, Trip, Booking cơ bản | 🔄 Đang làm |
| Phase 2 | Open Trip, Shared/Private Trip, Marketplace | 🔄 Đang làm |
| Phase 3 | Intelligent Matching (weighted scoring pipeline) | 📋 Kế hoạch |
| Phase 4 | Multi-passenger Ride Pooling (Dynamic insertion) | 📋 Kế hoạch |
| Phase 5 | Route Optimization (Pickup ordering + Directions API) | 📋 Kế hoạch |
| Phase 6 | Return Trip Matching | 📋 Giai đoạn sau |
| Phase 7 | Meeting Point Optimization, Dynamic Re-matching | 📋 Giai đoạn sau |
| Phase 8 | AI Assistant Chatbot (LLM + Function Calling) | 📋 Giai đoạn sau |
| Phase 9 | ML Prediction (demand, ETA, cancellation) | 📋 Giai đoạn sau |

---

## 15. 6 ĐIỂM ĐỔI MỚI (INNOVATION)

| # | Innovation | Mô tả |
|---|---|---|
| 1 | **Driver-Published Trip Marketplace** | Tài xế chủ động đăng chuyến — khác hoàn toàn "khách gọi → tài xế nhận" |
| 2 | **Multi-Criteria Intelligent Matching** | Ghép theo nhiều tiêu chí: route overlap, time, detour, rating, capacity |
| 3 | **Dynamic Ride Pooling** | Chèn HK mới vào chuyến đang mở nếu thỏa ràng buộc |
| 4 | **Tourism-Oriented Route Matching** | Matching theo destination zone, khung giờ, nhóm khách |
| 5 | **Return Trip Matching** | Tìm HK chiều về, giảm deadheading |
| 6 | **Meeting Point Optimization** | Điểm gặp chung thay vì door-to-door để giảm detour |

---

## 16. SO SÁNH THUẬT TOÁN (BENCHMARK KẾ HOẠCH)

| Version | Mô tả | Metrics |
|---|---|---|
| **V1 — Baseline** | Nearest feasible driver | avg_wait, detour, matching_rate |
| **V2 — Weighted Matching** | Distance + Time + Route overlap + Capacity + Detour | avg_wait, detour, matching_rate |
| **V3 — Global Optimization** | Matching + Route Optimization + Multi-passenger | avg_wait, detour, driver_utilization, empty_distance, revenue |

---

## 17. TÀI LIỆU THAM KHẢO TRONG DỰ ÁN

| File | Nội dung |
|---|---|
| [`mo_ta_y_tuong_de_tai_smartride.md`](mo_ta_y_tuong_de_tai_smartride.md) | Báo cáo ý tưởng đầy đủ (1254 dòng) |
| [`CLASSDIAGRAM.md`](CLASSDIAGRAM.md) | Class diagram chi tiết tất cả entities & phương thức |
| [`backend_frontend_classdiagram.md`](backend_frontend_classdiagram.md) | Class diagram phân tách Backend vs Frontend |
| [`usecase_dia/uc_tong_quan.md`](usecase_dia/uc_tong_quan.md) | Use case tổng quan |
| [`usecase_dia/uc_hanh_khach.md`](usecase_dia/uc_hanh_khach.md) | Use case hành khách |
| [`usecase_dia/uc_tai_xe.md`](usecase_dia/uc_tai_xe.md) | Use case tài xế |
| [`usecase_dia/uc_quan_tri.md`](usecase_dia/uc_quan_tri.md) | Use case quản trị |
| [`mock/smartride-mockup.html`](mock/smartride-mockup.html) | Mockup UI HTML |

---

*Cập nhật: 2026-11-03 | Dùng để thảo luận với Agent AI về phát triển SmartRide*

