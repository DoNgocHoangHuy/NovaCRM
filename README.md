# NovaCRM — Hệ thống Quản lý Quan hệ Khách hàng (CRM)

**NovaCRM** là hệ thống quản lý quan hệ khách hàng và quy trình bán hàng B2B/B2C trọn vẹn, xây dựng theo kiến trúc **Clean Architecture (.NET 10)** ở backend và **React 19 + TypeScript + Vite 8** ở frontend. Hệ thống hỗ trợ phân quyền theo vai trò (`Admin`, `Manager`, `Sales`), hồ sơ khách hàng 360°, phê duyệt báo giá chiết khấu cao, quản lý công nợ đợt thanh toán hợp đồng, đính kèm tài liệu, ghi chú nội bộ `@mention`, thông báo real-time qua **SignalR**, tác vụ nền tự động (Background Worker + SMTP), nhật ký truy vết diff JSON (`AuditLog`), và thùng rác khôi phục bản ghi xoá mềm (`Recycle Bin`).

---

## Tính năng chính

| Phân hệ | Chức năng nổi bật |
|---|---|
| **Tổng quan (Dashboard)** | KPI doanh thu tháng (theo giờ Việt Nam UTC+7) vs chỉ tiêu, tăng trưởng, pipeline có trọng số, tỷ lệ chốt thắng, phân bố nguồn & trạng thái khách hàng, top nhân viên, tách riêng tab **Lịch sắp tới** và **Quá hạn** |
| **Khách hàng 360°** | Hồ sơ 360° gồm Thông tin chung, CRUD Người liên hệ, Cơ hội, Báo giá, Hợp đồng, **Dòng thời gian hợp nhất (Unified Timeline)**, **Ghi chú nội bộ + `@mention`**, **Đính kèm tài liệu** (PDF/Office/Ảnh); **tìm kiếm tiếng Việt không dấu (gồm cả `đ` → `d`)**, lọc URL-sync (`useSearchParams`) kèm Filter Chips, sắp xếp cột, **Bulk Actions**, **Nhập Excel (`.xlsx`) & CSV** (kèm file mẫu `.xlsx` không lỗi font, chống trùng Email/MST) & **Xuất CSV** |
| **Cơ hội bán hàng (Pipeline)** | **Kanban kéo-thả** 6 giai đoạn (hỗ trợ cả nút chuyển nhanh trên mobile) + chế độ **Danh sách**; **Async Searchable Combobox** chọn khách hàng không giới hạn số lượng; chốt Thắng tự nâng hạng KH, chốt Thất bại bắt buộc nhập lý do; **cảnh báo cơ hội lâu không được chăm sóc (mặc định > 14 ngày)**; đồng bộ real-time qua **SignalR** |
| **Báo giá (Quotes)** | Tạo dòng hàng bằng **Async ProductCombobox** (không giới hạn 200 sản phẩm), tự tính chiết khấu & VAT; **Domain State Machine** chặt chẽ (`Draft → PendingApproval/Sent → Accepted/Rejected/Expired`); **Quy trình phê duyệt chiết khấu thực > 15% (so cả đơn giá với giá niêm yết chống né duyệt) hoặc tổng ≥ 500 triệu** (khoá sửa khi chờ duyệt, kiểm tra `RowVersion`, thông báo kết quả lại cho Sales); **Nhân bản báo giá (Clone)**; **Xuất PDF chính thức phía server (QuestPDF)** & **tự động đính kèm PDF khi gửi Email SMTP**; chuyển đổi 1 chạm thành Hợp đồng |
| **Hợp đồng & Công nợ (Contracts)** | Vòng đời chặt chẽ (`Draft → PendingSignature/Active/Terminated`, `Active → Completed/Terminated`), chống ghi đè `SignedDate` khi đang hiệu lực, **unique index chống tạo trùng hợp đồng từ cùng 1 báo giá**; quản lý **Đợt thanh toán / Công nợ** (tổng các đợt không vượt giá trị hợp đồng, theo dõi đã thu / còn nợ / quá hạn theo ngày VN UTC+7); đính kèm bản scan hợp đồng; **In / Xuất PDF** & xuất CSV |
| **Lịch chăm sóc (Activities)** | Chế độ **Danh sách** và **Lịch tháng (Calendar)** đồng bộ múi giờ Việt Nam; Bulk hoàn thành/xoá; cảnh báo quá hạn, nhắc việc qua email buổi sáng (tự chống gửi trùng qua `AuditLog`) |
| **Sản phẩm & Dịch vụ** | Danh mục sản phẩm/gói dịch vụ dùng chung cho báo giá, CRUD & Bulk Delete cho Admin/Manager |
| **KPI Nhân viên** | So sánh doanh thu thực tế vs chỉ tiêu tháng (theo giờ VN UTC+7), đặt chỉ tiêu (Manager/Admin), **biểu đồ & bảng KPI 12 tháng** |
| **Báo cáo & Thống kê** | Doanh thu 12 tháng, **Phễu chuyển đổi**, doanh thu theo ngành nghề, phân bố thành phố, Top sản phẩm lọc theo năm, hợp đồng sắp hết hạn 60 ngày (bấm mở trực tiếp), **xuất CSV (UTF-8 BOM, chống CSV Formula Injection)** |
| **Nhân viên & Phân quyền** | Hồ sơ + **upload ảnh đại diện** (endpoint ảnh chuyên biệt có kiểm tra magic bytes), **xác thực 2 lớp (2FA TOTP)** tuỳ chọn cho Admin/Manager, tạo tài khoản (Admin), đổi vai trò (có ghi AuditLog), vô hiệu hoá đồng bộ thu hồi JWT & ngắt SignalR tức thì (`SecurityStamp` + sự kiện `SessionRevoked`), chặn Manager sửa/khoá Admin, **chuyển giao khách hàng hàng loạt**, **Quên mật khẩu qua hàng đợi Email nền** & **Admin đặt lại mật khẩu** |
| **Nhật ký hệ thống (Audit Log)** | Ghi nhận tự động tại `DbContext` kèm **diff JSON `OldValues` → `NewValues` & `ChangedFields`** cho mọi thao tác nghiệp vụ, đổi vai trò và đổi mật khẩu |
| **Thùng rác (Recycle Bin)** | Xem, lọc, tìm kiếm, **khôi phục có kiểm tra bản ghi cha** (Admin/Manager, khôi phục kèm Người liên hệ & Ghi chú khi khôi phục Khách hàng) hoặc **xoá vĩnh viễn** (chỉ Admin, bảo vệ toàn vẹn khoá ngoại trả `409 Conflict` thay vì lỗi 500) |
| **Tiện ích & UX** | Giao diện **Be Vietnam Pro + Xanh ngọc `#0f766e` + Dark Mode**; bảng thống nhất có **Filter Chips**, **TableSkeleton** và **EmptyState**; **Tìm kiếm `Ctrl+K`** và **Chuông thông báo** (có nút đánh dấu đã đọc) mở **deep-link** (`?open=<id>`); **SignalR real-time**; **Mobile Drawer** responsive; **React Error Boundary**, trang `403`/`404`, `AbortController` & debounce |

---

## Công nghệ & Bảo mật

- **Backend**: .NET 10, ASP.NET Core Web API, Entity Framework Core 10, SQL Server, ASP.NET Core Identity (+ TOTP 2FA), **SignalR**, **QuestPDF** (xuất PDF báo giá phía server), `BackgroundService` (`CrmMaintenanceWorker` + `EmailQueueWorker`), SMTP (`System.Net.Mail`), Serilog + Correlation ID, Health Checks kết nối SQL Server thực tế (`/health`), OpenAPI + Scalar (`/docs`), xUnit + `WebApplicationFactory` (hỗ trợ cả SQLite lẫn SQL Server thật qua `TEST_SQLSERVER_CONNECTION`).
- **Bảo mật nâng cao**:
  - `AccessToken` giữ trong bộ nhớ JS (không lưu `localStorage`); `RefreshToken` lưu trong **Cookie `HttpOnly + SameSite=Strict`** (tự động gắn `Secure` trên HTTPS hoặc khi cấu hình `Auth:RequireHttpsCookie`) có xoay vòng, **đồng bộ đa tab (`navigator.locks` + `BroadcastChannel`) kết hợp khoảng ân hạn 20s** (tránh đá đăng xuất nhầm khi mở nhiều tab) và Reuse Detection.
  - Xác thực `SecurityStamp` (`sstamp` claim) + `IsActive` trong `JwtBearerEvents.OnTokenValidated` kết hợp đẩy sự kiện `SessionRevoked` qua SignalR; **xác thực 2 lớp (TOTP 6 số)** tuỳ chọn cho Admin & Manager.
  - Chống dò tài khoản (user enumeration): đăng nhập sai/tài khoản bị khoá trả thông báo chung kèm ghi `LoginFailed` vào `AuditLog`; email quên mật khẩu đẩy qua **hàng đợi nền (`Channel<EmailMessage>`)** để thời gian phản hồi đồng đều.
  - Rate Limiting tách riêng policy **`auth`** (10 req/phút/IP cho login/quên MK) và **`refresh`** (60 req/phút/IP cho `/refresh`), frontend chỉ đăng xuất khi nhận `401` (không đá khi gặp `429`/mất mạng).
  - Tự động **chặn khởi động ở môi trường Production** nếu cấu hình còn chứa chuỗi mẫu `ChangeMe` / `DEV_ONLY`; `docker-compose.yml` khởi tạo tài khoản SQL ít quyền (`novacrm_app`, không dùng `sa`) kèm script sao lưu DB & `uploads/` trong `scripts/backup.sh` và `scripts/backup.ps1`.
  - Kiểm tra magic bytes tệp tải lên, RBAC cho tài liệu đính kèm, `@mention` và sự kiện SignalR theo nhóm quyền/người phụ trách.
  - **Optimistic Concurrency** (`[Timestamp] RowVersion` trên mọi `BaseEntity`, trả `409 Conflict` khi xung đột).
  - **Filtered Unique Indexes** ở DB cho `Customer.Email`, `Customer.TaxCode`, `Contract.QuoteId`.
  - Nginx cấu hình **Security Headers** (`CSP` không dùng `'unsafe-inline'` cho script SPA, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), container chạy non-root kèm `HEALTHCHECK`.
- **Frontend**: React 19, TypeScript, Vite 8, React Router 7, Recharts 3, `@microsoft/signalr`, Vitest + React Testing Library, Oxlint, Code-Splitting (`React.lazy`).
- **CI/CD**: GitHub Actions (`.github/workflows/ci.yml`) tự chạy build, kiểm tra lỗ hổng NuGet (fail nếu có cảnh báo), test SQLite, integration test trên **SQL Server 2022 service container**, và frontend lint + test + build.

---

## Cấu trúc thư mục

```text
NovaCRM/
├── backend/
│   ├── NovaCRM.Domain/          # Entities, Enums, State Machines (Quote/Contract/Opportunity/Activity)
│   ├── NovaCRM.Application/     # DTOs, Services, BusinessTime (UTC+7), Interfaces, Approval & RBAC Rules
│   ├── NovaCRM.Infrastructure/  # EF Core, Migrations, Identity, JWT, SMTP, LocalFileStorage, Worker, Seeder
│   ├── NovaCRM.API/             # Controllers, SignalR Hub, GlobalExceptionHandler, RateLimit, Program.cs
│   ├── NovaCRM.Tests/           # xUnit Domain Unit Tests & API Integration Tests (81 tests)
│   ├── Dockerfile               # Non-root .NET 10 runtime + HEALTHCHECK
│   └── .dockerignore
├── frontend/
│   ├── src/
│   │   ├── api/                 # HTTP client (in-memory token, cookie refresh, AbortController)
│   │   ├── auth/                # AuthContext, ProtectedRoute, 403/404
│   │   ├── components/          # Layout (Ctrl+K, Bell, SignalR, Mobile Drawer), AsyncCombobox, Notes, Attachments
│   │   ├── pages/               # 12+ trang nghiệp vụ lazy-loaded (kèm RecycleBin, Forgot/Reset Password)
│   │   ├── styles/              # Design system chia module (tokens, layout, controls, surfaces, features, login, responsive)
│   │   ├── test/                # Vitest unit & page integration tests (21 tests)
│   │   └── utils/               # Mẫu in PDF, đọc tiền bằng chữ, formatters (vi-VN + UTC+7)
│   ├── nginx.conf               # Reverse proxy + WebSocket SignalR + Security Headers + CSP /docs
│   ├── Dockerfile               # nginx-unprivileged (port 8080) + HEALTHCHECK
│   └── .dockerignore
├── docs/
│   └── ARCHITECTURE.md          # Kiến trúc, ERD chính xác theo code, ma trận RBAC, danh mục API, kịch bản bảo vệ
├── .github/workflows/ci.yml     # CI: Backend + SQL Server 2022 Integration Tests + Frontend
├── docker-compose.yml           # Production-first compose (SQL Server nội bộ + API + Nginx)
├── .env.example                 # Mẫu biến môi trường (Production mặc định, SEED_DEMO_DATA=false, VITE_DEMO=false)
└── .gitignore
```

---

## Hướng dẫn chạy dự án

### Cách 1: Chạy trực tiếp trên máy (Development)

**Yêu cầu**: .NET 10 SDK, Node.js 22+, SQL Server (SQLEXPRESS hoặc LocalDB).

> Mặc định `backend/NovaCRM.API/appsettings.Development.json` kết nối tới `Server=localhost\SQLEXPRESS`. Nếu máy bạn dùng Visual Studio LocalDB, chỉ cần đổi `ConnectionStrings:DefaultConnection` sang `Server=(localdb)\mssqllocaldb;Database=NovaCRM;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=true` (hoặc đặt qua `dotnet user-secrets`).

```bash
# 1. Chạy Backend (môi trường Development tự migrate DB + seed dữ liệu demo)
cd backend
dotnet run --project NovaCRM.API
# API chạy tại: http://localhost:5273
# Health check: http://localhost:5273/health
# API Docs:     http://localhost:5273/docs

# 2. Chạy Frontend (mở terminal mới; .env.development đã bật sẵn VITE_DEMO=true)
cd frontend
npm install
npm run dev
# Web chạy tại: http://localhost:5173
```

> **Lưu ý khi thử Quên mật khẩu ở Development**: Hệ thống không trả token reset qua API response. Khi SMTP chưa cấu hình, đường link đặt lại mật khẩu được ghi trực tiếp ra console/log của backend để kiểm thử an toàn. Để gửi email thật qua Gmail/SMTP trong dev, hãy lưu `Smtp:Host`, `Smtp:Port`, `Smtp:EnableSsl`, `Smtp:Username`, `Smtp:Password`, `Smtp:FromEmail` bằng `dotnet user-secrets`.

### Cách 2: Chạy bằng Docker Compose (Production-ready)

Mặc định `docker-compose.yml` chạy ở chế độ **`Production`**, **không** publish cổng SQL Server `1433` ra ngoài host, **không** tự seed tài khoản demo (`SEED_DEMO_DATA=false`) và **không** đưa mật khẩu demo vào bundle frontend (`VITE_DEMO=false`).

```bash
# 1. Tạo file .env từ mẫu và điền mật khẩu SA + JWT secret mạnh (>= 32 ký tự)
cp .env.example .env

# (Tuỳ chọn khi trình diễn/demo) Bật trong .env:
#   SEED_DEMO_DATA=true
#   VITE_DEMO=true
#   ENABLE_DOCS=true
# (Tuỳ chọn gửi email thật qua Gmail SMTP) Điền SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM_EMAIL trong .env

# 2. Build & khởi chạy toàn bộ stack (SQL Server + API + Nginx)
docker compose up --build -d

# Truy cập ứng dụng:
#   Web:      http://localhost:8080
#   Health:   http://localhost:8080/health
#   API Docs: http://localhost:8080/docs  (khi ENABLE_DOCS=true)
```

---

## Tài khoản Demo (khi chạy Development hoặc `SEED_DEMO_DATA=true`)

| Vai trò | Email | Mật khẩu | Phạm vi dữ liệu |
|---|---|---|---|
| **Admin** | `admin@novacrm.local` | `Admin@12345` | Toàn quyền + tạo tài khoản, đổi vai trò, đặt lại mật khẩu, xoá vĩnh viễn Thùng rác |
| **Manager** | `manager@novacrm.local` | `Demo@12345` | Toàn công ty, duyệt báo giá, đặt KPI, quản lý sản phẩm, chuyển giao KH, Audit Log, khôi phục Thùng rác (không được sửa/khoá Admin) |
| **Sales** | `sales1@novacrm.local` (`sales2@`, `sales3@`) | `Demo@12345` | Chỉ xem & thao tác dữ liệu do mình phụ trách |

---

## Kiểm thử & Kiểm tra chất lượng mã nguồn

```bash
# Backend: kiểm tra lỗ hổng NuGet, build & chạy toàn bộ 81 Unit + Integration Tests
cd backend
dotnet list NovaCRM.slnx package --vulnerable --include-transitive
dotnet test NovaCRM.slnx -c Release --verbosity normal

# Chạy Integration Tests với SQL Server thật (tuỳ chọn):
# TEST_SQLSERVER_CONNECTION="Server=localhost,1433;Database=NovaCRM_Test;User Id=sa;Password=...;TrustServerCertificate=True;" dotnet test NovaCRM.slnx

# Frontend: lint, 21 Vitest unit + page tests & TypeScript/Vite production build
cd frontend
npm run lint
npm test -- --run
npm run build
```

## Đóng gói mã nguồn sạch

Repository đã cấu hình sẵn `.gitignore` (root), `backend/.dockerignore` và `frontend/.dockerignore` để loại bỏ hoàn toàn `bin/`, `obj/`, `node_modules/`, `dist/`, `.env` và `uploads/`. Khi đóng gói nộp bài, chỉ nén mã nguồn (hoặc dùng `git archive -o NovaCRM-src.zip HEAD`) để gói nộp gọn nhẹ và build Docker mượt trên mọi hệ điều hành.

---

Xem chi tiết kiến trúc hệ thống, sơ đồ ERD, ma trận phân quyền, danh mục API và kịch bản bảo vệ đồ án tại [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
