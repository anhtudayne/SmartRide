# TÀI LIỆU QUY ƯỚC LẬP TRÌNH (CODING CONVENTION)

- **Đề tài:** Xây dựng nền tảng SmartRide kết nối đi chung xe liên tỉnh thông minh *(Tiểu luận chuyên ngành – Nhóm 3)*
- **Sinh viên thực hiện:** Võ Văn Tú (23110359), Vũ Anh Quốc (23110296)
- **Giảng viên hướng dẫn:** ThS. Vũ Đình Bảo
- **Kho mã nguồn:** [https://github.com/anhtudayne/SmartRide](https://github.com/anhtudayne/SmartRide)

---

## 1. TỔ CHỨC CẤU TRÚC MÃ NGUỒN (MONOREPO)


**Bảng 1. Quy ước cấu trúc thư mục kho mã nguồn SmartRide**

| Thư mục / Tệp | Vai trò | Quy tắc tổ chức bên trong |
| --- | --- | --- |
| `backend/smart-ride-backend/` | Máy chủ dịch vụ REST API & WebSocket | Tổ chức theo mô-đun nghiệp vụ (`src/auth`, `src/trips`, `src/bookings`, `src/payments`, `src/tracking`, `src/admin`...); tách riêng lõi thuật toán ghép chuyến (`src/core-algorithm/`), thành phần dùng chung (`src/common/`) và lược đồ CSDL (`prisma/`). Mỗi mô-đun gồm `*.module.ts`, `*.controller.ts`, `*.service.ts`, thư mục `dto/` và tệp test `*.spec.ts` đặt cạnh mã nguồn. |
| `frontend/` | Ứng dụng di động Hành khách & Tài xế | Phân nhóm màn hình theo vai trò trong `src/app/` gồm `(auth)`, `(passenger)`, `(driver)`; tách riêng thành phần tái sử dụng (`src/components/`), tầng gọi API (`src/services/`), trạng thái toàn cục (`src/stores/`), hook (`src/hooks/`), kiểu dữ liệu (`src/types/`) và lược đồ kiểm tra đầu vào (`src/schemas/`). |
| `admin-web/` | Trang quản trị hệ thống | Tách giao diện từng phân hệ quản trị vào `src/components/views/` (thẩm định tài xế, quản lý người dùng/tài xế, giao dịch, rút tiền, hoàn tiền, thống kê) và tái sử dụng các thành phần chung (như `payout/`) để tránh lặp mã. |
| `auto-testing/` | Bộ kiểm thử tự động | Chia theo 3 tầng kiểm thử: `e2e/` (Playwright), `postman/` (Newman API collection & environment), `k6/` (kịch bản chịu tải) và `reports/` (báo cáo kết quả). |
| `.github/workflows/`, `README.md`, `CONTRIBUTING.md` | CI/CD và tài liệu kho mã nguồn | Lưu pipeline tự động 6 chặng (`ci-cd.yml`), hướng dẫn khởi chạy nhanh (`README.md`) và quy ước đóng góp (`CONTRIBUTING.md`). |

---

## 2. QUY ƯỚC ĐẶT TÊN (NAMING CONVENTIONS)


**Bảng 2. Quy ước đặt tên rút gọn**

| Đối tượng | Quy tắc | Ví dụ |
| --- | --- | --- |
| Tệp Backend & tuyến Expo Router | `kebab-case` (kèm hậu tố vai trò ở Backend) | `booking-engine.service.ts`, `active-trip.tsx` |
| Component, Lớp, Interface, DTO, Enum | `PascalCase` | `SmartMapView.tsx`, `CreateTripDto`, `TripStatus` |
| Hook, Service, Biến, Hàm | `camelCase` (hook bắt đầu bằng `use`) | `useTrip.ts`, `tripService.ts`, `isFrozen` |
| Hằng số & Biến môi trường | `UPPER_SNAKE_CASE` | `FREEZE_WINDOW_HOURS`, `VIETMAP_API_KEY` |
| Bảng/Cột CSDL & Đường dẫn API | `snake_case` (DB) / `kebab-case` số nhiều (API) | `trip_stops`, `target_arrival_time`, `/api/trips` |

---

## 3. QUY TẮC VIẾT MÃ VÀ KIỂM SOÁT CHẤT LƯỢNG

### 3.1. Quy tắc TypeScript chung
- **Bắt buộc sử dụng TypeScript** trên cả Backend, Mobile và Admin Web; bật chế độ nghiêm ngặt (`strict: true` trên Mobile) và hạn chế tối đa kiểu `any` không cần thiết.
- **Đường dẫn import rõ ràng:** Sử dụng bí danh `@/*` (`@/components/*`, `@/services/*`, `@/hooks/*`, `@/stores/*`...) trên Mobile để tránh chuỗi import tương đối dài (`../../../`).
- **Tách gọn và chống trùng lặp mã:** Mỗi hàm tập trung giải quyết một nhiệm vụ rõ ràng; không sao chép nguyên khối giao diện hay xử lý nghiệp vụ giữa các màn hình mà tách thành thành phần dùng chung (như `BaseBottomTabBar`, `SharedNotificationsScreen`) để giữ tỷ lệ mã trùng lặp toàn dự án không vượt quá 3%.
- **Xử lý bất đồng bộ an toàn:** Luôn `await` hoặc xử lý lỗi cho mọi `Promise` (tránh cảnh báo `no-floating-promises`), dùng `localeCompare` khi sắp xếp chuỗi tiếng Việt/ASCII.

### 3.2. Định dạng và công cụ kiểm tra tĩnh tự động


**Bảng 3. Danh mục công cụ định dạng và ngưỡng chất lượng mã bắt buộc**

| Công cụ | Phạm vi áp dụng | Cấu hình / Lệnh thực thi chính | Ngưỡng đạt bắt buộc |
| --- | --- | --- | --- |
| **Prettier** | Toàn bộ mã `.ts`, `.tsx`, `.json`, `.md` | `singleQuote: true`, `trailingComma: "all"` (`npm run format`) | Định dạng thống nhất 100% trước khi commit |
| **oxlint** | Backend & Admin Web | `npm run lint` (`oxlint.json`, `.oxlintrc.json`) | **0 lỗi** (0 error) |
| **TypeScript (`tsc`)** | Backend, Mobile & Admin Web | `npm run build` / `npx tsc --noEmit` | **0 lỗi kiểu tĩnh** |
| **Husky & Commitlint** | Git hook cục bộ (`pre-commit`, `commit-msg`) | `@commitlint/config-conventional`, `.lintstagedrc.json` | Chặn commit sai chuẩn hoặc lỗi kiểm tra |
| **SonarQube** | Toàn bộ 3 phân hệ (365 tệp nguồn) | Quét qua Docker Community Build | Quality Gate **Passed**, **0 Blocker/Critical**, mã trùng lặp **≤ 3%** |
| **npm audit & Trivy** | Thư viện phụ thuộc & ảnh Docker | `npm audit --omit=dev`, `aquasec/trivy:latest` (CI/CD) | **0 lỗ hổng mức Critical/High** |
| **gitleaks** | Toàn bộ kho mã nguồn | `zricethezav/gitleaks:latest detect` | **0 secret / khóa API bị lộ** |

---

## 4. QUY TRÌNH LÀM VIỆC VỚI GIT VÀ PULL REQUEST

### 4.1. Quy tắc đặt tên nhánh
Nghiêm cấm đẩy mã trực tiếp lên nhánh `main`. Mọi thay đổi đều phải tách nhánh mới từ `main` mới nhất theo mẫu `<loại>/<mô-tả-ngắn>` viết thường, nối từ bằng dấu gạch ngang:
- `feat/<mo-ta-ngan>`: phát triển tính năng mới (ví dụ: `feat/booking-refund`, `feat/in-app-chat`).
- `fix/<mo-ta-ngan>`: sửa lỗi chức năng, giao diện hoặc bảo mật (ví dụ: `fix/validation-secrets-and-contributing`).
- `refactor/<mo-ta-ngan>`: tái cấu trúc mã nguồn không làm thay đổi hành vi nghiệp vụ.
- `ci/<mo-ta-ngan>` hoặc `docs/<mo-ta-ngan>`: cấu hình CI/CD hoặc cập nhật tài liệu kỹ thuật.

### 4.2. Quy tắc viết Commit Message (Conventional Commits)
Mọi commit tuân thủ định dạng chuẩn Conventional Commits để tự động kiểm tra qua Commitlint và thuận tiện truy vết lịch sử:

`<type>(<scope>): <mô tả ngắn gọn bằng chữ thường, không dấu chấm cuối câu>`

Các `<type>` hợp lệ gồm: `feat` (tính năng mới), `fix` (sửa lỗi), `refactor` (tái cấu trúc), `perf` (tối ưu hiệu năng), `test` (bổ sung/sửa kiểm thử), `docs` (tài liệu), `ci` (CI/CD), `build` (đóng gói/thư viện), `chore` (tác vụ phụ trợ).

*Ví dụ commit chuẩn trong dự án:*
- `feat(optimization): implement Held-Karp solver and constraint checker`
- `fix(driver): isolate REAL vs SIMULATOR routes and add leg-by-leg simulator flow`
- `ci: upgrade CI/CD pipeline (GHCR, Render deploy, health check)`

### 4.3. Quy trình Review và Checklist duyệt Pull Request
Tối thiểu **90% thay đổi** vào nhánh `main` phải đi qua Pull Request (PR) có thành viên còn lại review và phê duyệt. Trước khi bấm gộp (Merge), người tạo PR và người duyệt bắt buộc đối chiếu 5 tiêu chí sau:
1. Pipeline CI xanh toàn bộ (qua sạch `oxlint`, `tsc --noEmit`, `build`, unit test lõi và quét bảo mật Trivy).
2. Không phát sinh mã trùng lặp thừa, mã chết (*dead code*) hay nhật ký `console.log` gỡ lỗi còn sót lại.
3. Đã kiểm tra đầy đủ xác thực, phân quyền theo vai trò (`RolesGuard`), kiểm tra quyền sở hữu dữ liệu và ràng buộc DTO đầu vào.
4. Đã xử lý và kiểm thử các trường hợp biên (dữ liệu rỗng, mất mạng, hết phiên đăng nhập, tranh chấp đặt ghế, khóa lịch 24 giờ).
5. Không chứa tệp `.env`, khóa API, mật khẩu, chuỗi kết nối CSDL hay dữ liệu cá nhân người dùng.

---

## 5. QUY ƯỚC BẢO MẬT, QUẢN LÝ BÍ MẬT VÀ KIỂM SOÁT AI

### 5.1. Quản lý bí mật (Secret Hygiene)
- **Tuyệt đối không commit** tệp `.env` hoặc ghi cứng bất kỳ khóa bí mật nào (`JWT_SECRET`, `VIETMAP_API_KEY`, `VIETMAP_TILEMAP_KEY`, `MAPBOX_ACCESS_TOKEN`, `PAYOS_*`, `CLOUDINARY_*`, `SMTP_*`, `DATABASE_URL`, `REDIS_URL`) vào mã nguồn hay tệp kiểm thử.
- Khi bổ sung biến cấu hình mới, bắt buộc cập nhật tên biến (giá trị rỗng hoặc placeholder) vào tệp mẫu `.env.example`, đồng thời nạp giá trị thật qua `.env` cục bộ (đã loại trừ trong `.gitignore`) hoặc GitHub Secrets / Render Environment Variables.
- Thực hiện quét bí mật bằng Docker `gitleaks` trước mỗi đợt phát hành hoặc bàn giao mã nguồn.

### 5.2. Quy chuẩn sử dụng và kiểm soát LLM / Agentic AI
Thành viên được phép sử dụng trợ lý lập trình AI hỗ trợ sinh khung mã, đề xuất ca kiểm thử và rà soát tài liệu, nhưng bắt buộc tuân thủ 4 nguyên tắc sau:
1. **Bảo vệ dữ liệu nhạy cảm:** Tuyệt đối không đưa dữ liệu cá nhân người tham gia khảo sát, tài khoản thật, mật khẩu hay khóa API sản xuất vào câu lệnh nhắc (*prompt*).
2. **Làm chủ và đọc hiểu 100% mã nguồn:** Không sao chép mù quáng mã AI sinh ra; phải đọc hiểu từng dòng, đối chiếu tài liệu chính thức của thư viện đang dùng (NestJS 12, Prisma 5, VietMap API v4, Expo Router) và kiểm tra giấy phép mã nguồn mở.
3. **Kiểm chứng bằng công cụ và thiết bị thật:** Mọi đoạn mã có sự hỗ trợ của AI đều phải vượt qua biên dịch TypeScript, `oxlint`, kiểm thử tự động (`Vitest`, `Playwright`) và kiểm thử thực tế trên thiết bị di động/trình duyệt trước khi gộp nhánh.
4. **Ghi nhật ký minh bạch:** Ghi nhận đầy đủ các phiên sử dụng AI quan trọng cùng các lỗi/ảo giác của AI đã phát hiện và khắc phục vào **Nhật ký sử dụng AI (Phụ lục B)** kèm mã commit đối chiếu trong lịch sử Git.
