# TỔNG HỢP USE CASE DIAGRAM - DỰ ÁN SMARTRIDE

Thư mục này chứa toàn bộ các tài liệu đặc tả và sơ đồ ca sử dụng (Use Case Diagram) của nền tảng **SmartRide** (Hệ thống kết nối đi chung xe liên tỉnh với thuật toán ghép nối thông minh).

Mỗi tài liệu `.md` đều bao gồm:
- **Sơ đồ Mermaid:** Xem trực quan ngay trên trình đọc Markdown (VS Code, GitHub, GitLab, Obsidian,...).
- **Mã nguồn PlantUML:** Chuẩn UML công nghiệp, sẵn sàng để xuất file ảnh độ phân giải cao (`.png`, `.svg`) phục vụ báo cáo đồ án.
- **Danh sách Actors & Vai trò:** Định nghĩa rõ ràng phạm vi trách nhiệm.
- **Bảng đặc tả Use Case chi tiết:** Gồm tiền điều kiện, hậu điều kiện, luồng sự kiện chính (Main Flow), luồng mở rộng (Extend Flow), quan hệ include/extend.

---

## 📂 Danh mục các tài liệu Use Case

| STT | File tài liệu | Phân hệ / Ca sử dụng | Mô tả ngắn gọn |
|:---:|---|---|---|
| 1 | [uc_dang_nhap.md](file:///d:/D/HocKy7/DoAn-HK7/SmartRide/usecase_dia/uc_dang_nhap.md) | **Đăng nhập (Authentication)** | Đặc tả chi tiết theo sơ đồ ca sử dụng Đăng nhập: quan hệ `<<include>>` với *Nhập thông tin* & *Xác thực*, cùng các điểm mở rộng `<<extend>>` như *Quên mật khẩu* (sai mật khẩu), *Xác thực OTP* (thiết bị mới qua SMS), và *Đăng nhập bằng Google*. |
| 2 | [uc_tong_quan.md](file:///d:/D/HocKy7/DoAn-HK7/SmartRide/usecase_dia/uc_tong_quan.md) | **Tổng quan hệ thống (System Overview)** | Bức tranh tổng thể về 3 tác nhân chính (Hành khách, Tài xế, Quản trị viên) và các hệ thống dịch vụ phụ trợ (SMS, Google OAuth, Cổng thanh toán, Bản đồ Mapbox/OSRM). |
| 3 | [uc_hanh_khach.md](file:///d:/D/HocKy7/DoAn-HK7/SmartRide/usecase_dia/uc_hanh_khach.md) | **Phân hệ Hành khách (Passenger)** | Ca sử dụng tìm kiếm chuyến đi, xem "Why this trip?", đặt ghế & giữ chỗ, đăng yêu cầu chuyến đi (Post Ride Request), theo dõi realtime và đánh giá tài xế. |
| 4 | [uc_tai_xe.md](file:///d:/D/HocKy7/DoAn-HK7/SmartRide/usecase_dia/uc_tai_xe.md) | **Phân hệ Tài xế (Driver)** | Đăng ký hồ sơ eKYC & tuyến hoạt động, đăng chuyến xe (Publish Trip), tìm duyệt khách ghép từ Request Pool, điều hướng đón/trả tối ưu và quản lý ví doanh thu. |
| 5 | [uc_quan_tri.md](file:///d:/D/HocKy7/DoAn-HK7/SmartRide/usecase_dia/uc_quan_tri.md) | **Phân hệ Quản trị (Admin)** | Thẩm định và duyệt hồ sơ tài xế & phương tiện, giám sát an toàn hành trình thời gian thực, xử lý khiếu nại tranh chấp và cấu hình hệ thống. |

---

## 💡 Hướng dẫn xem và xuất sơ đồ

### 1. Xem trực tiếp trên VS Code
- Cài đặt extension:
  - **Markdown Preview Mermaid Support** (để xem sơ đồ Mermaid)
  - Hoặc **PlantUML** extension của *jebbs* (nhấn `Alt + D` để preview PlantUML).

### 2. Xuất sơ đồ PlantUML sang ảnh PNG/SVG
- Bạn có thể dán nội dung block `@startuml ... @enduml` vào trang trực tuyến [PlantText](https://www.planttext.com/) hoặc [PlantUML Web Server](https://www.plantuml.com/plantuml/uml/) để tải về ảnh SVG/PNG chất lượng cao đưa vào Word/LaTeX báo cáo tốt nghiệp.
