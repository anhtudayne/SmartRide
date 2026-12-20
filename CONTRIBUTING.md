# Hướng Dẫn Đóng Góp & Quy Ước Lập Trình (SmartRide)

Tài liệu này quy định cấu trúc mã nguồn, phong cách lập trình, quy trình làm việc với Git, kiểm soát bảo mật và quy chuẩn sử dụng công cụ AI cho dự án **SmartRide** (Nhóm 3 — Tiểu luận chuyên ngành).

---

## 1. Cấu trúc Monorepo

```text
SmartRide/
├── backend/smart-ride-backend/   # Máy chủ API (NestJS 12, Prisma 5, PostgreSQL/PostGIS, Redis/BullMQ, Socket.IO)
├── frontend/                     # Ứng dụng di động Hành khách & Tài xế (React Native 0.86, Expo SDK 57, Expo Router)
├── admin-web/                    # Trang quản trị hệ thống (React 19, Vite 8)
├── auto-testing/                 # Kiểm thử tự động (Playwright E2E, Postman/Newman API, k6 Load)
├── .github/workflows/ci-cd.yml   # Pipeline CI/CD 6 chặng trên GitHub Actions
├── CONTRIBUTING.md               # Quy ước lập trình, quy trình Git/PR, bảo mật & kiểm soát AI
└── README.md                     # Tài liệu tổng quan và hướng dẫn khởi chạy nhanh
```

---

## 2. Quy ước đặt tên và phong cách mã nguồn

### 2.1. Quy ước đặt tên
- **TypeScript bắt buộc** ở cả Backend, Mobile và Admin Web; hạn chế sử dụng `any` không cần thiết.
- **Tệp nguồn:**
  - Backend (NestJS): `kebab-case` theo hậu tố vai trò (`*.module.ts`, `*.controller.ts`, `*.service.ts`, `*.dto.ts`, `*.spec.ts`).
  - Frontend & Admin Web: `PascalCase` cho React Component (`DriverMapView.tsx`, `StopActionCard.tsx`), `camelCase` cho hook/service/utility (`useDriverLocationTracking.ts`, `enRouteHelper.ts`), `kebab-case` cho route Expo Router (`active-trip.tsx`, `active-trip-simulator.tsx`).
- **Định danh trong mã:** Lớp/Interface/Type dùng `PascalCase`; hàm/biến dùng `camelCase`; hằng số cấu hình dùng `UPPER_SNAKE_CASE`.

### 2.2. Định dạng và kiểm tra tĩnh
- **Prettier:** `singleQuote: true`, `trailingComma: "all"` (chạy `npm run format` trong `backend/smart-ride-backend`).
- **Linter & Typecheck:**
  - Backend: `cd backend/smart-ride-backend && npm run lint && npm run build` (`oxlint`, yêu cầu **0 lỗi**).
  - Admin Web: `cd admin-web && npm run lint && npm run build` (`oxlint` + `tsc -b`, yêu cầu **0 lỗi**).
  - Frontend Mobile: `cd frontend && npx tsc --noEmit` (yêu cầu **0 lỗi**).
- **Git Hooks:** Sử dụng **Husky** (`backend/smart-ride-backend/.husky`, chạy kiểm thử ở `pre-commit`) và **Commitlint** (`@commitlint/config-conventional`).

---

## 3. Quy trình làm việc với Git & Pull Request

### 3.1. Quy ước nhánh (Branch Naming)
Tất cả thay đổi mới phải tách nhánh từ `main` (không push trực tiếp lên `main`):
- `feat/<mo-ta-ngan>`: tính năng mới (ví dụ: `feat/booking-refund`, `feat/in-app-chat`).
- `fix/<mo-ta-ngan>`: sửa lỗi chức năng hoặc lỗi giao diện (ví dụ: `fix/driver-real-simulator-isolation`).
- `refactor/<mo-ta-ngan>`: tái cấu trúc mã không thay đổi hành vi nghiệp vụ.
- `ci/<mo-ta-ngan>` hoặc `docs/<mo-ta-ngan>`: cập nhật CI/CD hoặc tài liệu.

### 3.2. Quy ước Commit Message (Conventional Commits)
Mỗi commit tuân theo định dạng:
```text
<type>(<scope>): <mô tả ngắn gọn bằng chữ thường, không chấm cuối câu>
```
Các `<type>` hợp lệ: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `ci`, `build`, `chore`, `style`, `revert`.
- Ví dụ chuẩn:
  - `fix(driver): isolate REAL vs SIMULATOR routes and add leg-by-leg simulator flow`
  - `feat(admin): auto-logout on 401/expired token and bulk transfer export`
  - `ci: upgrade CI/CD pipeline (GHCR, Render deploy, health check)`

### 3.3. Checklist trước khi mở & duyệt Pull Request
Mỗi Pull Request cần ít nhất **01 thành viên khác review và phê duyệt** trước khi gộp vào `main`:
1. Chạy sạch `oxlint`, `tsc --noEmit` và bộ test liên quan (`vitest run`, `node --test`).
2. Kiểm tra phân quyền (`JwtAuthGuard`, `RolesGuard`, kiểm tra chủ sở hữu tài nguyên) và kiểm tra đầu vào DTO (`class-validator` / `Zod`).
3. Đảm bảo không có trạng thái biên bị bỏ sót (dữ liệu rỗng, mất mạng/timeout, tranh chấp đồng thời, vòng đời mount/unmount).
4. Không chứa khóa API, mật khẩu, chuỗi kết nối DB hay dữ liệu cá nhân người dùng trong mã nguồn.

---

## 4. Quản lý bí mật (Secret Hygiene) & Bảo mật

- **Tuyệt đối không commit** tệp `.env` hoặc viết cứng khóa bí mật (`VIETMAP_API_KEY`, `VIETMAP_TILEMAP_KEY`, `MAPBOX_ACCESS_TOKEN`, `JWT_SECRET`, `PAYOS_*`, `CLOUDINARY_*`, `DATABASE_URL`, `REDIS_URL`) vào mã nguồn hay tệp kiểm thử.
- Luôn khai báo khóa mới trong tệp mẫu `.env.example` (giá trị rỗng hoặc placeholder rõ ràng) và nạp vào `.env` cục bộ hoặc GitHub Secrets / Render Environment Variables.
- Trước khi tạo bản phát hành hoặc nộp đồ án, chạy quét bí mật bằng Docker `gitleaks`:
  ```bash
  docker run --rm -v "$(pwd):/repo" zricethezav/gitleaks:latest detect --source=/repo --verbose
  ```

---

## 5. Quy chuẩn sử dụng LLM / Agentic AI

Thành viên được phép sử dụng trợ lý lập trình AI hỗ trợ sinh khung mã, viết kiểm thử và rà soát tài liệu, nhưng **phải tuân thủ 4 nguyên tắc kiểm soát**:
1. **Không đưa dữ liệu nhạy cảm vào prompt:** Không dán thông tin cá nhân người khảo sát, khóa API thật, token hoặc mật khẩu vào công cụ AI.
2. **Đọc hiểu 100% trước khi commit:** Chỉ chấp nhận mã khi thành viên hiểu rõ luồng chạy, đã đối chiếu tài liệu chính thức của thư viện đang dùng và kiểm tra giấy phép mã nguồn mở.
3. **Kiểm chứng thực tế:** Mọi mã do AI gợi ý phải vượt qua kiểm thử tự động (`Vitest`, `Playwright`, `tsc`, `oxlint`) và chạy thử trên môi trường thật/thiết bị thật.
4. **Ghi nhận minh bạch vào AI Usage Log:** Mọi phiên hỗ trợ quan trọng và các lỗi/ảo giác của AI được phát hiện, khắc phục phải được ghi lại trong **AI Usage Log (Phụ lục B)** kèm mã commit đối chiếu trong lịch sử Git.
