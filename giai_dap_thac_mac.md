Có nghĩa là Driver sẽ đăng trước chuyến đi cố định của họ sẽ đi vào ngày nào giờ nào ? . Ví dụ từ TP.HCM đến Đà Lạt . Chuyến này có thể ghép nhiều khách trên tuyến đường này để đi đúng không ? Còn user có thể tìm kiếm chuyến đi và khung giờ rồi hệ thống lọc và đề xuất các chuyến đi mà các driver đã đăng cố định hay user public yêu cầu chuyến đi và khung giờ và các driver sẽ nhảy vào accept chuyến đi ?

Đúng. Và mình khuyên bạn không nên chỉ chọn một trong hai cơ chế, mà thiết kế hệ thống có 2 chiều cung–cầu cùng tồn tại. Đây mới làm cho mô hình của bạn khác với app gọi xe thông thường.

1. Cơ chế A — Driver chủ động đăng chuyến trước

Đây nên là cơ chế chính của SmartRide.

Ví dụ tài xế Nguyễn đăng:

Thuộc tính Giá trị
Điểm xuất phát TP.HCM
Điểm đến Đà Lạt
Ngày 12/09/2026
Giờ khởi hành 05:30
Số ghế 7
Ghế đã có khách 2
Ghế còn trống 4
Cho phép ghép khách Có
Maximum detour 20 phút
Chiều về Đà Lạt → TP.HCM, 14/09, 15:00–18:00

Driver bấm:

Publish Trip

Hệ thống đưa chuyến này vào Trip Marketplace.

Sau đó có thể xảy ra:

Driver D1
TP.HCM → Đà Lạt
05:30
7 seats
↓
↓ publish
↓
Trip Marketplace
↑
↑ search
↑
Passenger P1
Passenger P2
Passenger P3

P1 tìm:

TP.HCM → Đà Lạt, ngày 12/09, khoảng 05:00–06:30

Hệ thống thấy D1 phù hợp → P1 đặt 2 ghế.

Sau đó:

D1
7 seats

P1 → 2
P2 → 1
P3 → 2

Còn 2

Đúng như bạn nói: một chuyến cố định của driver có thể ghép nhiều khách có điểm đón/trả nằm phù hợp trên tuyến đường đó.

2. Nhưng không phải khách nào cũng được ghép vào

Đây là chỗ Intelligent Ride Matching bắt đầu có ý nghĩa.

Ví dụ driver:

TP.HCM → Đà Lạt, 05:30

Có 4 request:

Passenger Pickup Destination Time
P1 Thủ Đức Đà Lạt 05:20
P2 Bình Thạnh Đà Lạt 05:40
P3 Biên Hòa Đà Lạt 05:50
P4 Vũng Tàu Đà Lạt 05:30

Hệ thống không đơn giản:

“Ai đặt trước thì cho lên.”

Nó phải tính:

P1 → phù hợp
P2 → phù hợp
P3 → có thể phù hợp
P4 → không phù hợp

vì P4 có thể khiến driver phải đi một đoạn vòng rất lớn.

3. Cơ chế B — User public một yêu cầu chuyến đi

Cơ chế này cũng nên có.

Ví dụ user không tìm thấy chuyến phù hợp.

User nhập:

Trường Giá trị
From TP.HCM
To Đà Lạt
Date 20/09
Time window 05:00–06:30
Passenger 3
Type Shared
Max detour 20 phút

User bấm:

Post Ride Request

Hệ thống tạo:

Ride Request #RQ1023
TP.HCM → Đà Lạt
20/09
05:00–06:30
3 passengers
Shared

Sau đó hệ thống có thể làm 2 việc.

Cách 1: Driver được hệ thống đề xuất request

Ví dụ driver D8 đang có:

20/09
05:30
TP.HCM → Đà Lạt

Hệ thống gửi:

Potential passenger request found

Driver xem:

Passenger: 3
Pickup: Thủ Đức
Destination: Đà Lạt
Detour: +12 min
Estimated revenue: ...

rồi:

Accept

Cách 2: Driver chủ động tìm request

Driver vào:

Find Passenger Requests

hệ thống hiển thị:

RQ1023
TP.HCM → Đà Lạt
05:00–06:30
3 passengers
Compatibility: 94%

Driver bấm:

Offer Trip / Accept

4. Vậy hệ thống nên có cả 2 chiều

Mình khuyên kiến trúc marketplace của bạn là:

                 SMART RIDE MARKETPLACE

          ┌─────────────────────────────┐
          │                             │
          ▼                             ▼

DRIVER PUBLISHES PASSENGER REQUESTS
TRIP TRIP
│ │
▼ ▼
Trip Pool Request Pool
│ │
└──────────────┬─────────────────┘
▼
INTELLIGENT MATCHING
│
▼
FEASIBLE MATCHES
│
▼
BOOKING

Đây là một điểm rất hay của đề tài.

Bạn không còn đơn giản là:

Passenger → gọi xe.

Mà là:

Supply ↔ Demand Marketplace + Intelligent Matching.

5. Có 3 tình huống thực tế
   Tình huống 1 — Driver đăng trước, Passenger tìm thấy
   D1:
   TP.HCM → Đà Lạt
   05:30
   7 seats

Passenger search:

TP.HCM → Đà Lạt
05:00–06:30

→ hệ thống đề xuất D1.

Đây là flow cơ bản nhất.

Tình huống 2 — Passenger đăng request trước, Driver nhận

Passenger:

20/09
TP.HCM → Đà Lạt
05:30
3 people

Không có chuyến nào phù hợp.

→ Post Request.

Driver nhìn thấy:

3 passengers
TP.HCM → Đà Lạt
05:30

→ Accept.

Đây là demand-driven matching.

Tình huống 3 — Cả hai tồn tại

Đây mới là tình huống hay nhất.

Đã có:

D1:
TP.HCM → Đà Lạt
05:30
4 seats available

Đồng thời có:

P1:
TP.HCM → Đà Lạt
05:20
2 people

P2:
Thủ Đức → Đà Lạt
05:45
1 person

P3:
Biên Hòa → Đà Lạt
05:50
2 people

Matching Engine phát hiện:

D1 + P1 + P2 + P3

có thể tạo một shared trip.

Sau đó Route Optimization tìm:

D1
↓
Pickup P2
↓
Pickup P1
↓
Pickup P3
↓
Đà Lạt

và kiểm tra:

Capacity ✓
Time window ✓
Detour ✓
Route ✓

→ match thành công.

6. Mình khuyên bạn phân biệt “Trip” và “Request”

Đây là một quyết định database/system design rất quan trọng.

Driver tạo:

Published Trip

Đây là supply.

Ví dụ:

Trip #T1001

Driver:
D001

Route:
HCMC → Da Lat

Date:
12/09

Departure:
05:30

Capacity:
7
Passenger tạo:

Ride Request

Đây là demand.

Request #R2001

Passenger:
P001

Route:
Thu Duc → Da Lat

Date:
12/09

Time:
05:00–06:00

Passengers:
2

Matching Engine làm:

Published Trips +
Ride Requests
↓
Matching Engine
↓
Match 7. Và đây chính là “Intelligent Ride Matching”

Mình định nghĩa rất rõ:

Intelligent Ride Matching là quá trình hệ thống tự động xác định xem một Ride Request có thể được phục vụ bởi Published Trip nào, hoặc những Ride Requests nào có thể được gom vào cùng một Published Trip, dựa trên nhiều ràng buộc về không gian, thời gian, sức chứa và route.

Không chỉ:

“Driver gần nhất.”

Mà:

Location

- Destination
- Time window
- Capacity
- Route overlap
- Pickup sequence
- Detour
- Passenger preference
- Driver preference

8. Matching Engine có thể hoạt động 5 bước
   Bước 1 — Candidate Generation

Passenger yêu cầu:

TP.HCM → Đà Lạt
05:00–06:00

Hệ thống tìm:

100 published trips

→ chỉ lấy:

20 trips

gần route và đúng ngày.

Bước 2 — Hard Constraint Filtering

Loại:

Wrong destination
Wrong time
Full capacity
Too far pickup
Detour > maximum

20 trips:

20
↓
12
↓
7

→ còn 7 chuyến có khả năng phục vụ.

Bước 3 — Calculate Matching Score

Ví dụ:

$$ Score = 0.25RouteOverlap + 0.20TimeCompatibility + 0.20PickupProximity + 0.15Capacity + 0.10Price + 0.10DriverRating $$

Kết quả:

T1 → 95
T2 → 91
T3 → 87
T4 → 83
Bước 4 — Route Optimization

T1 có 3 passenger khác nhau.

Hệ thống thử các pickup order:

A → B → C
A → C → B
B → A → C
B → C → A
C → A → B
C → B → A

Tính:

distance
ETA
detour
waiting

→ chọn route tốt nhất.

Bước 5 — Booking

Passenger nhìn thấy:

Best Match — 95%

và:

05:30
280k/person
3/7 seats
Detour: 8 min
ETA: 3h20

→ Book.

9. Có một thứ còn hay hơn: matching động

Giả sử D1 đã có:

P1
P2

Xe còn 3 ghế.

20 phút sau có:

P3

Hệ thống không cần tạo một chuyến mới.

Nó hỏi:

“P3 có thể insert vào route hiện tại không?”

Ví dụ route hiện tại:

HCMC
↓
P1
↓
P2
↓
Da Lat

Thử:

HCMC
↓
P1
↓
P3
↓
P2
↓
Da Lat

Tính:

additional distance = +7 km
additional time = +11 min

và constraint:

max detour = 20 min

→ Accept P3.

Đây là Dynamic Ride Pooling.

10. Passenger không nhất thiết phải chờ Driver accept

Một UX rất đẹp là:

Trường hợp Published Trip
Passenger Search
↓
Trip found
↓
Book
↓
Seat reserved

Không cần driver “nhảy vào”.

Bởi vì driver đã đăng chuyến và cho phép booking.

Trường hợp Ride Request
Passenger posts request
↓
System finds candidate drivers
↓
Notify drivers
↓
Driver accepts
↓
System confirms

Hai flow khác nhau.

11. Mình đề xuất trạng thái của Driver Trip
    DRAFT
    ↓
    PUBLISHED
    ↓
    OPEN_FOR_BOOKING
    ↓
    PARTIALLY_BOOKED
    ↓
    FULL
    ↓
    IN_PROGRESS
    ↓
    COMPLETED

Passenger Request:

OPEN
↓
MATCHING
↓
DRIVER_INTERESTED
↓
ACCEPTED
↓
BOOKED
↓
COMPLETED 12. Có thể cho Driver chọn “chiến lược”

Khi publish trip:

How do you want to receive passengers?

○ Auto Accept
○ Driver Approval Required
○ Invite Only

Ví dụ:

Auto Accept

Nếu matching đạt:

Score ≥ 90

→ hệ thống tự thêm passenger.

Driver Approval

→ hệ thống đề xuất:

“Passenger P3 phù hợp 93%.”

Driver:

Accept / Reject.

Invite Only

→ driver tự chọn passenger.

Điều này tạo rất nhiều business logic thú vị.

13. Passenger cũng có thể chọn mức linh hoạt
    Departure:
    05:00–06:00

và:

Maximum waiting:
20 min

Maximum detour:
15 min

hoặc:

Preferred:
Cheapest
Fastest
Fewest stops
Best match

Các giá trị này trở thành optimization parameters.

14. Vậy kiến trúc tổng thể cuối cùng sẽ rất rõ
    PASSENGERS
    │
    ┌──────────┴──────────┐
    │ │
    Search Trip Post Request
    │ │
    └──────────┬──────────┘
    │
    ▼
    Demand Repository
    │
    │
    ▼
    MATCHING ENGINE
    ▲
    │
    │
    Supply Repository
    ▲
    │
    ┌──────────┴──────────┐
    │ │
    Publish Trip Driver Online
    │ │
    └──────────┬──────────┘
    │
    ▼
    OPTIMIZATION ENGINE
    │
    ┌─────────────┼─────────────┐
    ▼ ▼ ▼
    Ride Pooling Route Optim. Return Match
    │ │ │
    └─────────────┼─────────────┘
    ▼
    BOOKING
    │
    ▼
    REALTIME TRIP
15. Và đây là mô hình mình khuyên bạn chốt

Không phải:

“Passenger request → Driver accept”

cũng không phải chỉ:

“Driver publish → Passenger book.”

Mà là:

SmartRide = Supply + Demand Marketplace

Có 2 nguồn supply/demand:

    Passenger	Driver

Chủ động tìm Search Published Trips Search Ride Requests
Chủ động đăng Post Ride Request Publish Trip
Hệ thống Matching Matching

Sau đó Intelligent Matching ghép:

Driver Trip
↕
Passenger Request

và bên trong mỗi trip:

Passenger
↕
Passenger
↕
Passenger

để tạo:

Shared Ride / Ride Pool

Và mình nghĩ đây chính là mô hình mạnh nhất cho đồ án của bạn

Ví dụ một ngày:

07:00

Driver D1 publish:

TP.HCM → Đà Lạt, 10/10, 05:30, 7 seats.

08:00

P1 search → thấy D1 → book 2 seats.

10:00

P2 post request → hệ thống phát hiện D1 phù hợp → đề xuất cho D1 → D1 accept.

12:00

P3 search → hệ thống tính route mới → phát hiện có thể insert P3 mà detour chỉ +8 phút → đề xuất.

Ngày hôm sau

D1 publish chiều về:

Đà Lạt → TP.HCM, 16:00.

Hệ thống tìm các passenger đang có nhu cầu chiều về và ghép tiếp.

Đến đây, đồ án của bạn không còn là:

“App gọi xe.”

mà chính xác hơn là:

Intelligent Intercity Tourism Mobility Marketplace

nơi Passenger và Driver đều có thể tạo nhu cầu/cung chuyến, còn Matching + Ride Pooling + Route Optimization + Return Trip Matching là lõi thông minh của hệ thống.

Đây cũng phù hợp rất sát với ý tưởng trước đó bạn đã chốt: driver có thể đăng trước chuyến mình dự định chạy, passenger tìm/chọn chuyến, đồng thời hệ thống có thể ghép nhiều hành khách trên cùng hành trình.
