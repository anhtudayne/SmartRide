"Bài toán của em theo mô hình ghép nối giữa người cần dùng dịch vụ và người cung cấp dịch vụ. Hướng này rất ok. Nếu em vẫn giữ lĩnh vực đặt xe thì em sẽ cần tìm những điều mà Grab làm chưa tốt (có thể trong bối cảnh hẹp hơn) và em giải quyết. Ví dụ: Thay vì app dành cho mọi người, em chỉ dành cho những người cần tìm xe ở khu vực tỉnh. Em cũng có thể chuyển qua một bài toán khác cùng mô hình. Ví dụ đổi đồ hay thuê đồ. Cái này có tác động đến môi trường và cũng là xu hướng, nhưng hiện mới mẻ." Đây là tin nhắn của thầy tôi . Theo sự góp ý của thầy tôi vẫn muốn giữ lại đề vài với tính năng đặt xe là tính năng cốt lõi. Tuy nhiên sẽ theo sự góp ý của thầy tôi cần tìm điểm mới . Có nghĩa là tính năng đặt xe tôi cần phát triển lên ví dụ app của tôi cho phép đi xe ghép, kết hợp du lịch ,.... Tôi vẫn chưa suy nghĩ được ý tưởng gì. Bạn hãy nghiên cứu chuyên sâu giúp tôi xây dựng đề tài cho đồ án ứng dụng của tôi với các ý tưởng và tính năng cho đề tài
Mình đã nghiên cứu theo đúng hướng thầy gợi ý: không bỏ bài toán đặt xe, nhưng phải biến nó từ một “ứng dụng gọi xe kiểu Grab thu nhỏ” thành một bài toán mobility có bối cảnh cụ thể và có vấn đề tối ưu riêng.

Điểm rất quan trọng là: đừng chọn “xe ghép” làm điểm mới duy nhất. Grab đã từng triển khai GrabShare ở Việt Nam, trong đó việc ghép chuyến đã xét vị trí tài xế, thời gian di chuyển, độ chồng lấn tuyến, quãng đường vòng và tình trạng giao thông. Hiện tại Grab Việt Nam cũng đã có các hình thức đặt xe ghép, đặt trước và GrabNow trên nhiều khu vực.

Vì vậy, hướng mình đánh giá rất đáng làm cho đồ án của nhóm bạn là:

1. Đề tài mình khuyến nghị nhất
SmartRide – Nền tảng đặt và ghép chuyến liên tỉnh kết hợp tối ưu hóa hành trình và chiều về

Tên tiếng Anh có thể đặt:

SmartRide: Intelligent Intercity Ride-Hailing and Ride-Pooling Platform with Real-Time Tracking and Route Optimization

Hoặc học thuật hơn:

Design and Development of an Intelligent Intercity Ride-Pooling Platform with Multi-Objective Driver-Passenger Matching

Ý tưởng cốt lõi:

Không cạnh tranh với Grab ở bài toán “gọi một tài xế gần nhất”, mà tập trung vào những chuyến đi có kế hoạch, chuyến đi liên tỉnh và các nhu cầu di chuyển có thể ghép nhiều hành khách trên cùng một hành trình.

Ví dụ:

Một sinh viên ở TP.HCM muốn về Bình Thuận vào 18h thứ Sáu.

Có 5 người:

A: TP.HCM → Phan Thiết
B: TP.HCM → La Gi
C: Dĩ An → Phan Thiết
D: Thủ Đức → Mũi Né
E: TP.HCM → Hàm Thuận Nam

Một tài xế:

TP.HCM → Phan Thiết
Khởi hành: 17:30
Sức chứa: 4 khách

Hệ thống không đơn giản tìm “tài xế gần nhất”.

Nó phải giải:

Những hành khách nào có thể ghép vào chuyến xe này sao cho đường đi ít vòng nhất, thời gian chờ hợp lý nhất, số khách phục vụ nhiều nhất và tài xế có lợi nhuận tốt nhất?

Đây mới là phần khiến đồ án của bạn trở thành một bài toán Computer Science/Software Engineering có thuật toán, thay vì CRUD + Google Maps.

2. Vì sao hướng này phù hợp với lời thầy?

Thầy bạn nói:

“Nếu em vẫn giữ lĩnh vực đặt xe thì em sẽ cần tìm những điều mà Grab làm chưa tốt (có thể trong bối cảnh hẹp hơn) và em giải quyết.”

Bạn không cần chứng minh:

“Grab không có tính năng X.”

Điều khó chứng minh và cũng không cần thiết.

Bạn nên tuyên bố:

“Đồ án không hướng tới việc xây dựng một nền tảng ride-hailing đại trà như Grab, mà tập trung giải quyết bài toán ghép chuyến liên tỉnh theo lịch trình với mục tiêu tối ưu hóa việc sử dụng phương tiện và giảm quãng đường xe chạy rỗng.”

Đây là một phạm vi rất khác.

Nghiên cứu về ride-hailing cho thấy deadheading — quãng đường tài xế di chuyển mà không có hành khách — là một vấn đề thực tế trong hệ thống gọi xe.

Các nghiên cứu gần đây cũng chỉ ra rằng matching trong ride-hailing có thể xảy ra các hiện tượng mất cân bằng cung cầu, làm tăng thời gian đón khách và giảm hiệu quả của tài xế.

Đặc biệt, nghiên cứu về mobility ở khu vực nông thôn cho thấy mô hình on-demand transportation có thể tạo ra lợi ích lớn về thời gian, chi phí và khả năng tiếp cận giao thông, trong khi đây là khu vực ít được phục vụ hơn so với đô thị.

Do đó, bạn có một vấn đề nghiên cứu khá đẹp:

Người có nhu cầu
      ↓
Gửi yêu cầu đặt xe
      ↓
Hệ thống tìm các chuyến/tài xế phù hợp
      ↓
Matching
      ↓
Optimization
      ↓
Route planning
      ↓
Real-time tracking
      ↓
Hoàn thành chuyến
3. Điểm mới thực sự nằm ở đâu?

Mình khuyên nhóm bạn đừng lấy AI chatbot làm innovation chính.

AI chatbot chỉ nên là:

AI-powered interaction layer

Còn innovation chính nên nằm ở:

Intelligent Ride Matching

Hệ thống không chỉ xét:

Khoảng cách tài xế → khách

mà xét nhiều tiêu chí:

Driver proximity
+ Route overlap
+ Pickup time compatibility
+ Destination compatibility
+ Detour distance
+ Vehicle capacity
+ Passenger preferences
+ Driver destination
+ Expected return trip

Ví dụ điểm matching:

$$ Score = w_1 Proximity+ w_2 RouteOverlap+ w_3 TimeCompatibility+ w_4 Capacity+ w_5 ReturnTripPotential- w_6 Detour $$

Sau đó hệ thống chọn phương án có score cao nhất.

Điều này cho phép nhóm bạn nghiên cứu:

Greedy Matching → Weighted Bipartite Matching → Genetic Algorithm / Local Search → tối ưu đa mục tiêu

mà vẫn nằm trong phạm vi một đồ án ứng dụng.

4. Một điểm rất hay: “Ghép chiều về”

Đây là phần mình đặc biệt khuyến nghị.

Thông thường:

Tài xế:
TP.HCM → Đà Lạt

Sau khi trả khách:

Đà Lạt → TP.HCM

tài xế có thể không có khách.

Đây chính là deadheading.

Bạn có thể xây dựng:

Return Trip Matching

Khi tài xế đăng:

“Tôi chạy TP.HCM → Đà Lạt lúc 6h.”

Hệ thống đồng thời dự đoán:

“Có những yêu cầu nào Đà Lạt → TP.HCM trong khoảng 14h–20h?”

Sau đó hệ thống đề xuất:

Chiều đi
TP.HCM
   ↓
Đà Lạt

Chiều về
Đà Lạt
   ↓
TP.HCM

Mục tiêu:

↑ Vehicle utilization
↑ Driver income
↓ Empty mileage
↓ Unserved requests

Có nghiên cứu về repositioning tài xế cho thấy việc dự đoán nhu cầu và định hướng tài xế tới khu vực có khả năng phát sinh chuyến giúp tăng doanh thu, giảm yêu cầu không được phục vụ và giảm deadheading.

Đây là một điểm mà mình đánh giá giảng viên có thể thích, bởi vì bạn không chỉ làm app mà còn có một bài toán tối ưu thực sự.

5. Tại sao chọn liên tỉnh thay vì gọi xe trong thành phố?

Bởi vì bài toán trong thành phố rất dễ bị hỏi:

“Tại sao không dùng Grab?”

Nếu bạn xây:

Quận 1 → Quận 3

thì rất khó bảo vệ novelty.

Nhưng:

TP.HCM → Vũng Tàu
TP.HCM → Phan Thiết
TP.HCM → Đà Lạt
Hà Nội → Ninh Bình
Đà Nẵng → Hội An

thì bản chất bài toán thay đổi.

Bạn có:

Scheduled trip

Người dùng đặt trước:

Thứ Bảy 6:30.

Flexible departure

Người dùng cho phép:

6:00–7:00.

Multiple pickup points
A → B → C → Destination
Multiple passengers
1 vehicle
   ↓
Passenger 1
Passenger 2
Passenger 3
Passenger 4
Return-trip matching
Outbound
Inbound
Route optimization

Đây trở thành một bài toán gần với:

Vehicle Routing + Ride Pooling + Matching + Scheduling

Nghiên cứu học thuật về shared mobility cũng thực sự nghiên cứu những mô hình trong đó yêu cầu phát sinh động, có ridepooling và phải quyết định phương án ghép/điều phối.

6. Thêm yếu tố du lịch như thế nào?

Mình không khuyến nghị biến đồ án thành:

“Grab + Booking + Agoda + Travel Planner”

vì scope sẽ nổ.

Thay vào đó:

Tourism Ride Pooling

Chỉ tập trung vào vấn đề:

Di chuyển tới điểm du lịch.

Ví dụ:

Người dùng chọn:

TP.HCM
      ↓
Vũng Tàu
      ↓
Hồ Tràm

Hệ thống đề xuất:

Chuyến 1
06:00
TP.HCM → Vũng Tàu

4 người
350.000đ/người
Chuyến 2
07:00
TP.HCM → Hồ Tràm

3 người
400.000đ/người
Chuyến 3
06:30
TP.HCM → Vũng Tàu → Hồ Tràm

5 người
...

Hệ thống có thể cho phép người dùng chọn:

“Tôi chấp nhận đi vòng thêm tối đa 15 phút để giá rẻ hơn.”

Đây là một feature rất đẹp để demo.

7. Có thể đưa “đi theo nhóm” vào

Một nhóm 4–6 sinh viên đi du lịch.

Thay vì:

Người 1 → đặt xe
Người 2 → đặt xe
Người 3 → đặt xe
Người 4 → đặt xe

nhóm tạo:

Group Trip

Ví dụ:

Trip ID: TRIP001

Destination: Đà Lạt

Passengers:
Nguyễn A
Trần B
Lê C
Phạm D

Departure:
05:30 – 06:00

Vehicle:
7 seats

Hệ thống có thể tìm xe phù hợp.

Thậm chí người dùng có thể chọn:

Private
Shared
Group

Điều này khiến app có một trải nghiệm khác biệt khá rõ.

8. Mình còn nghĩ ra một hướng rất mạnh: “Open Trip”

Đây là mô hình mình rất khuyến khích.

Thay vì tài xế chỉ nhận request, tài xế có thể đăng trước chuyến mình dự định chạy.

Ví dụ:

Tôi lái xe từ TP.HCM → Đà Lạt vào 5h sáng Chủ Nhật, còn 3 chỗ.

Hệ thống tạo:

Driver Trip

TP.HCM
   │
   ├── Pickup A
   │
   ├── Pickup B
   │
   ├── Pickup C
   │
   ↓
Đà Lạt

Người dùng search:

TP.HCM → Đà Lạt, Chủ Nhật 5h–7h

thấy:

🚗 Nguyễn Văn A
05:30
3 seats
320k
★★★★★

🚗 Trần Văn B
06:00
2 seats
350k
★★★★☆

và booking seat.

Đây không còn đơn thuần là:

“Gọi taxi.”

Mà là:

Marketplace giữa supply và demand của các chuyến di chuyển.

Rất sát với ý tưởng ban đầu mà thầy bạn đưa ra:

“mô hình ghép nối giữa người cần dùng dịch vụ và người cung cấp dịch vụ.”

9. Feature set mình đề xuất
Passenger App
Tìm chuyến
From
To
Date
Time
Number of passengers
Chọn loại chuyến
Instant Ride
Scheduled Ride
Shared Ride
Private Ride
Tìm chuyến ghép

Hiển thị:

Price
Departure
ETA
Number of passengers
Number of stops
Estimated detour
Driver rating
Vehicle
Booking
Theo dõi GPS realtime
Chia sẻ hành trình
Thanh toán
Lịch sử chuyến
Đánh giá tài xế
10. Driver App

Tài xế có thể:

Online / Offline
Đăng chuyến
Origin
Destination
Departure time
Seats
Vehicle
Nhận booking
Chấp nhận/từ chối passenger
Xem route
Navigation
Realtime GPS
Quản lý thu nhập

Đặc biệt:

Suggested Trips

Hệ thống nói:

“Ngày mai 17:00–21:00 có nhu cầu cao trên tuyến Đà Lạt → TP.HCM.”

và:

“Bạn có thể nhận 3 hành khách nếu di chuyển tới khu vực X.”

Đây là nơi bạn có thể đưa ML vào sau.

11. ML nên dùng ở đâu?

Đây là điểm mình muốn chỉnh lại suy nghĩ ban đầu của nhóm bạn.

Bạn nói:

“thuật toán ghép nối ... đòi hỏi kiến thức mô hình ML”

Không hoàn toàn đúng.

Matching không bắt buộc phải là Machine Learning.

Thậm chí đối với đồ án sinh viên, việc cố nhét ML vào matching có thể khiến đề tài khó kiểm soát.

Bạn có thể chia thành 3 tầng:

Level 1 — Rule-based
distance
time
capacity
detour
Level 2 — Optimization
Weighted Matching
Hungarian Algorithm
Genetic Algorithm
Local Search
Vehicle Routing
Level 3 — Machine Learning

ML dự đoán:

Demand forecasting
Driver acceptance probability
ETA
Cancellation probability
Future demand area

Sau đó optimization sử dụng dự đoán của ML.

Kiến trúc sẽ rất đẹp:

              Historical Data
                    │
                    ▼
             ML Prediction
                    │
                    ▼
       ┌────────────────────────┐
       │ Intelligent Matching   │
       │ + Optimization Engine  │
       └────────────────────────┘
                    │
          ┌─────────┴─────────┐
          ▼                   ▼
      Passenger            Driver

Như vậy nhóm bạn có thể nói:

AI/ML không thay thế thuật toán matching mà cung cấp thông tin dự đoán để thuật toán tối ưu ra quyết định tốt hơn.

Đây là cách trình bày học thuật hơn nhiều.

12. Một bài toán optimization hoàn chỉnh có thể là

Giả sử có:

100 passengers
30 drivers

Mỗi driver có:

location
capacity
destination
departure time

Mỗi passenger có:

pickup
destination
desired departure
time window

Hệ thống phải tìm:

$$ x_{ij}= \begin{cases} 1 & \text{nếu passenger }i\text{ được gán cho driver }j\\ 0 & \text{ngược lại} \end{cases} $$

Mục tiêu:

$$ Minimize \quad \alpha WaitingTime +\beta Detour +\gamma EmptyDistance +\delta UnservedPassengers $$

với các constraints:

Driver capacity
Time window
Maximum detour
Maximum pickup distance
Route feasibility
Vehicle type

Đây chính là thứ bạn có thể đem vào chương:

Design and Implementation of Intelligent Matching Algorithm

và dùng để đánh giá bằng dataset mô phỏng.

13. Một phần cực kỳ quan trọng: so sánh thuật toán

Đây sẽ giúp đồ án vượt xa một website thông thường.

Bạn tạo benchmark:

Algorithm A
Nearest Driver
Algorithm B
Nearest Driver + Time Compatibility
Algorithm C
Weighted Matching
Algorithm D
Matching + Route Optimization

Sau đó đo:

Metric	A	B	C	D
Average waiting time				
Average detour				
Matching rate				
Driver utilization				
Empty distance				
Average revenue				

Đây mới là thứ khiến giảng viên có thể thấy:

“Nhóm này không chỉ làm app. Nhóm này có nghiên cứu thuật toán.”

14. Google Maps không phải là “thuật toán của nhóm”

Bạn cũng cần phân biệt rõ.

Google Maps Routes API có thể giúp bạn tính route, ETA, traffic và tối ưu thứ tự các waypoint. Google hiện cung cấp cả Route Optimization API để tối ưu việc phân công và routing cho đội xe dựa trên objective và constraints.

Nhưng:

Google Maps
        ↓
Route calculation

còn:

Your algorithm
        ↓
Which driver?
Which passenger?
Which passengers share a vehicle?
Which pickup order?
Should driver accept this trip?
Is return trip possible?

là bài toán của hệ thống bạn.

Google Maps chỉ là infrastructure.

15. Một hướng khác rất hay: “Event Ride Pooling”

Ngoài du lịch, đây là concept mình đánh giá rất mạnh.

Ví dụ:

Concert
Festival
Football match
University event
Conference

10.000 người cùng đi đến một địa điểm.

Thay vì:

1000 request
→ 1000 independent rides

hệ thống gom:

Nhóm A → Gate A
Nhóm B → Gate B
Nhóm C → Gate C

và tạo các chuyến shared ride.

Ví dụ:

“Bạn đang đi concert tại sân vận động X lúc 19:00.”

App hỏi:

Bạn muốn đến trước 30 phút?

Sau đó tự động tìm người có:

Origin gần nhau
Destination giống nhau
Arrival time tương đồng

rồi ghép thành:

Event Ride

Ưu điểm là rất dễ demo.

16. Một hướng nữa: “University Mobility”

Nếu muốn phạm vi cực kỳ thực tế với sinh viên, bạn có thể xây:

CampusRide

Ứng dụng đặt/ghép xe dành cho:

University
Student
Lecturer
Staff

Ví dụ:

Đại học → Bến xe
Đại học → Ký túc xá
Đại học → quê

Đặc biệt:

Thứ Sáu 17:00 có hàng trăm sinh viên cùng về quê.

Hệ thống tự động:

Student A: TP.HCM → Tây Ninh
Student B: TP.HCM → Tây Ninh
Student C: TP.HCM → Tây Ninh

             ↓

        Shared Trip
             ↓

        7-seat vehicle

Ưu điểm:

scope nhỏ;
dữ liệu dễ giả lập;
người dùng rõ ràng;
dễ demo;
matching algorithm rất phù hợp.
17. Một hướng khác: “Airport/Station Ride Pooling”

Ví dụ:

Sân bay Tân Sơn Nhất → Vũng Tàu

Có nhiều hành khách:

Flight A
Flight B
Flight C

Hệ thống biết:

Landing time
Destination
Number of passengers
Luggage

và ghép họ.

Ví dụ:

Passenger A
Arrive 08:20
→ Vũng Tàu

Passenger B
Arrive 08:35
→ Vũng Tàu

Passenger C
Arrive 08:40
→ Hồ Tràm

→ một xe 7 chỗ.

Đây là một bài toán cực kỳ phù hợp với:

time-window constrained ride pooling

và không còn giống một app gọi xe thông thường.

18. Mình xếp hạng các hướng như sau
Ý tưởng	Độ mới	Algorithm	AI/ML	Dễ làm	Khả năng bảo vệ
Grab clone	★	★	★	★★★★★	★
Grab + chatbot	★★	★	★★★	★★★★	★★
Xe ghép thông thường	★★	★★★	★★	★★★	★★★
Liên tỉnh + ghép chuyến	★★★★	★★★★★	★★★★	★★★	★★★★★
Liên tỉnh + ghép + chiều về	★★★★★	★★★★★	★★★★★	★★★	★★★★★
Du lịch + ride pooling	★★★★	★★★★	★★★★	★★★	★★★★
Event ride pooling	★★★★	★★★★★	★★★★	★★★★	★★★★★
Airport ride pooling	★★★★★	★★★★★	★★★★	★★★	★★★★★
University ride pooling	★★★★	★★★★	★★★	★★★★★	★★★★★
19. Vì vậy mình đề xuất kết hợp 3 thứ

Thay vì:

“Ứng dụng đặt xe trực tuyến”

hãy nâng nó thành:

Smart Intercity Ride Pooling

với 3 trụ cột:

① Scheduled / Intercity Ride

Đặt chuyến liên tỉnh theo lịch.

② Intelligent Ride Matching

Ghép:

Passenger ↔ Driver
Passenger ↔ Passenger

dựa trên:

Location
Destination
Time
Capacity
Route
Detour
③ Return-trip Optimization

Tìm khách cho:

Outbound
+
Inbound

nhằm:

↓ Empty mileage
↑ Driver utilization
↑ Driver income
20. Sau đó mới thêm Tourism

Bạn có thể giới hạn domain thành:

Intercity & Tourism Mobility

Ví dụ:

TP.HCM
 ├── Vũng Tàu
 ├── Đà Lạt
 ├── Phan Thiết
 └── Tây Ninh

Người dùng có thể:

Book Ride
      ↓
Choose Shared / Private
      ↓
Choose Departure
      ↓
System Matching
      ↓
Route Optimization
      ↓
Realtime Tracking

Và một nhóm khách du lịch có thể tạo:

Group Trip

21. AI Chatbot nên đặt ở tầng nào?

Ví dụ người dùng nói:

“Cuối tuần tôi muốn đi Đà Lạt với 3 người, khoảng 6 giờ sáng, muốn xe ghép cho rẻ.”

LLM chuyển thành:

{
  "destination": "Da Lat",
  "passengers": 3,
  "departure_time": "06:00",
  "ride_type": "shared",
  "date": "..."
}

Sau đó:

LLM
 ↓
Function Calling
 ↓
SearchAvailableTrips()
 ↓
Matching Engine
 ↓
Database
 ↓
LLM
 ↓
Natural Language Response

AI có thể:

“Mình tìm được 3 chuyến phù hợp. Chuyến 06:15 có giá 280.000đ/người, còn 2 chỗ và thời gian di chuyển dự kiến 3 giờ 20 phút.”

Quan trọng:

LLM không tự quyết định driver.

LLM chỉ là interface.

Matching Engine mới là hệ thống ra quyết định.

Điều này làm architecture rất đẹp.

22. Kiến trúc hệ thống có thể là
                    Mobile/Web App
                         │
              ┌──────────┴──────────┐
              │                     │
        Passenger App          Driver App
              │                     │
              └──────────┬──────────┘
                         │
                    API Gateway
                         │
        ┌────────────────┼────────────────┐
        │                │                │
        ▼                ▼                ▼
   User Service     Trip Service    Booking Service
        │                │                │
        └────────────────┼────────────────┘
                         │
                Matching Engine
                         │
        ┌────────────────┼────────────────┐
        │                │                │
        ▼                ▼                ▼
 Route Optimization  ML Prediction   Return Matching
        │                │                │
        └────────────────┼────────────────┘
                         │
                  Realtime Service
                         │
                    WebSocket
                         │
                       Maps
23. Công nghệ mình khuyên dùng

Với background Java của bạn, mình sẽ chọn:

Frontend:
React / React Native

Backend:
Spring Boot

Database:
PostgreSQL

Geospatial:
PostGIS

Realtime:
WebSocket / STOMP

Cache:
Redis

Maps:
Google Maps Platform

AI:
OpenAI / Gemini

Optimization:
Google OR-Tools hoặc custom algorithm

ML:
Python
scikit-learn / XGBoost

Đặc biệt PostGIS rất hợp với bài toán này vì bạn phải xử lý:

distance
nearby drivers
pickup area
route geometry
geospatial queries
24. Scope đồ án nên chia thành 3 mức
MVP

Bắt buộc:

Register/Login
Passenger
Driver
Booking
Driver matching
GPS realtime
Trip management
Payment
Rating
Core research

Đây mới là phần quan trọng:

Scheduled Trip
Ride Pooling
Multi-criteria Matching
Route Optimization
Return Trip Matching
Advanced

Chỉ làm khi còn thời gian:

Demand Prediction
Driver Recommendation
AI Chatbot
AI Trip Booking
Tourism recommendation
Dynamic pricing

Như vậy nếu cuối kỳ thiếu thời gian, đồ án vẫn hoàn chỉnh.

25. Không nên làm những tính năng này ngay

Mình khá khuyên nhóm bạn tránh:

Food delivery
Hotel booking
Flight booking
Cinema
Shopping
Wallet
Social network
Tour guide marketplace
Car rental

Tức là đừng biến nó thành:

“Super App”.

Đó chính là vấn đề ban đầu nhóm bạn nhận ra.

Thay vào đó:

Một bài toán hẹp nhưng giải quyết sâu.

26. Tên đề tài mình đề xuất

Mình sẽ ưu tiên các tên này:

Phương án 1 — mình thích nhất

Nền tảng đặt và ghép chuyến liên tỉnh thông minh tích hợp tối ưu hóa lộ trình và theo dõi thời gian thực

Phương án 2 — thiên về AI/Algorithm

Xây dựng hệ thống đặt xe liên tỉnh thông minh với thuật toán ghép nối đa tiêu chí và tối ưu hóa hành trình

Phương án 3 — thiên về nghiên cứu

Nghiên cứu và xây dựng hệ thống Ride-Pooling với thuật toán tối ưu ghép nối tài xế – hành khách theo không gian và thời gian

Phương án 4 — có tourism

Xây dựng nền tảng đặt và ghép xe thông minh phục vụ nhu cầu di chuyển liên tỉnh và du lịch

Phương án 5 — rất “đồ án kỹ thuật”

Intelligent Intercity Ride-Pooling Platform with Multi-Objective Driver-Passenger Matching and Route Optimization

Mình nghiêng về phương án 2 hoặc 5.

27. Nhưng có một ý tưởng còn mạnh hơn nữa

Nếu nhóm bạn muốn đồ án thực sự có “chất nghiên cứu”, mình sẽ định vị toàn bộ đề tài xung quanh câu hỏi:

“Làm thế nào để ghép hành khách và tài xế sao cho đồng thời giảm thời gian chờ của hành khách, giảm quãng đường chạy rỗng của tài xế và tăng tỷ lệ sử dụng ghế?”

Đây là research question.

Ứng dụng đặt xe chỉ là platform để hiện thực hóa nghiên cứu đó.

Khi bảo vệ, nhóm bạn có thể nói:

“Khác với một hệ thống đặt xe truyền thống chỉ thực hiện việc tìm tài xế gần nhất, hệ thống của nhóm xem bài toán đặt xe như một bài toán tối ưu ghép nối hai phía. Hệ thống đồng thời xem xét vị trí, thời gian, điểm đến, sức chứa, mức độ chồng lấn của tuyến đường, độ lệch tuyến và khả năng ghép chuyến chiều về.”

Câu này sẽ mạnh hơn rất nhiều so với:

“Nhóm em làm app giống Grab nhưng có chatbot AI.”

28. Vì sao mình đặc biệt thích hướng này cho nhóm bạn?

Thị trường du lịch nội địa Việt Nam đủ lớn để làm bối cảnh ứng dụng: năm 2025 Việt Nam ghi nhận khoảng 137,5 triệu lượt khách nội địa, theo Cục Du lịch Quốc gia Việt Nam.

Trong khi đó, bài toán shared mobility ở khu vực ít dân cư hoặc ngoài đô thị vẫn có những vấn đề riêng về cung cầu và khả năng tiếp cận giao thông.

Và quan trọng nhất, các nghiên cứu về ridesharing thực sự đang giải những vấn đề mà nhóm bạn muốn giải: matching, route planning, stochastic travel time, vehicle utilization, waiting time và driver income.

Do đó đề tài này có đủ cả:

Software Engineering
        +
Distributed System
        +
Realtime System
        +
Geospatial Computing
        +
Optimization
        +
Machine Learning
        +
LLM / AI Agent

nhưng vẫn có thể khống chế scope.

Kết luận của mình

Mình không khuyên nhóm bạn đi theo:

❌ Grab clone + Chatbot

hoặc:

❌ Grab clone + xe ghép.

Mình khuyên chuyển thành:

Smart Intercity Ride-Pooling Platform

Đặt xe liên tỉnh + ghép hành khách + ghép tài xế + tối ưu tuyến + tối ưu chiều về + realtime tracking + AI conversational booking.