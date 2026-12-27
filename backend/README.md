# NovaCRM — Backend (.NET 10, Clean Architecture)

```text
NovaCRM.Domain          Entities, Enums, State Machines (Quote/Contract/Opportunity/Activity)
NovaCRM.Application     DTOs, Services (Use Cases), BusinessTime (UTC+7), Interfaces
NovaCRM.Infrastructure  EF Core SQL Server, Identity, JWT, Audit Diff, SMTP, LocalFileStorage, Worker, Seeder
NovaCRM.API             Controllers, SignalR Hub (/hubs/crm), GlobalExceptionHandler, RateLimit, Scalar /docs
NovaCRM.Tests           xUnit Domain Unit Tests & API Integration Tests (81 tests)
```

## Chạy nhanh (Development)

**Yêu cầu**: .NET 10 SDK và SQL Server (`localhost\SQLEXPRESS` hoặc Visual Studio LocalDB).

```bash
cd backend
dotnet restore
dotnet build

# Chạy API: môi trường Development tự migrate DB + tạo tài khoản & dữ liệu mẫu (khi Seed:DemoData=true)
dotnet run --project NovaCRM.API
```

- API: `http://localhost:5273`
- Health check (kiểm tra SQL Server thực tế): `http://localhost:5273/health`
- API Docs (OpenAPI + Scalar): `http://localhost:5273/docs`

> `NovaCRM.API/appsettings.Development.json` mặc định dùng `Server=localhost\SQLEXPRESS`. Nếu dùng LocalDB, đổi `ConnectionStrings:DefaultConnection` sang `Server=(localdb)\mssqllocaldb;Database=NovaCRM;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=true`.

Tài khoản mẫu (khi `Seed:DemoData=true`):
- **Admin**: `admin@novacrm.local` / `Admin@12345`
- **Manager**: `manager@novacrm.local` / `Demo@12345`
- **Sales**: `sales1@`, `sales2@`, `sales3@novacrm.local` / `Demo@12345`

## Tạo Migration mới (khi thay đổi Entity)

```bash
cd backend
dotnet ef migrations add <MigrationName> -p NovaCRM.Infrastructure -s NovaCRM.API -o Persistence/Migrations
```

## Cấu hình SMTP & Production

- `Jwt:Secret` (≥ 32 ký tự) cấu hình qua biến môi trường `Jwt__Secret` hoặc `dotnet user-secrets` (không commit).
- Đặt `Seed__DemoData=false`, đặt mật khẩu Admin ban đầu qua `Seed__AdminPassword`, cấu hình `App__PublicBaseUrl` và `Cors__AllowedOrigins__0` đúng domain triển khai.
- Gửi email thật (báo giá, quên mật khẩu, nhắc việc sáng): cấu hình `Smtp:Host`, `Smtp:Port`, `Smtp:EnableSsl`, `Smtp:Username`, `Smtp:Password`, `Smtp:FromEmail`, `Smtp:FromName`. Khi chạy Development mà chưa đặt `Smtp:Host`, email được ghi log ra console; ở Production nếu chưa cấu hình SMTP, thao tác gửi email báo giá sẽ báo lỗi rõ ràng thay vì im lặng chuyển trạng thái.

## Phân quyền & Điểm nhấn kỹ thuật

| Vai trò | Phạm vi dữ liệu |
|---|---|
| **Admin** | Toàn bộ hệ thống + tạo tài khoản, đổi vai trò, đặt lại mật khẩu hộ, xoá vĩnh viễn trong Thùng rác |
| **Manager** | Toàn công ty, phê duyệt báo giá, đặt KPI, quản lý sản phẩm/nhân viên (chặn sửa Admin), chuyển giao KH, xem Audit Log, khôi phục Thùng rác |
| **Sales** | Chỉ xem và thao tác khách hàng, cơ hội, báo giá, hợp đồng, lịch chăm sóc, ghi chú & tệp do mình phụ trách |

- **Múi giờ nghiệp vụ (`BusinessTime`)**: mọi phép tính doanh thu tháng/năm, hạn thanh toán, hạn hợp đồng và báo giá chuẩn hoá theo giờ Việt Nam (`UTC+7`).
- **Bảo mật phiên & 2FA**: JWT lưu trên RAM client, Refresh Token lưu trong HttpOnly Cookie có xoay vòng, khoảng ân hạn đa tab 20s (`ReplacedByTokenHash`) và Reuse Detection; tách riêng rate-limit `auth` (10 req/phút) và `refresh` (60 req/phút); chống user enumeration + ghi AuditLog `LoginFailed`; email quên mật khẩu gửi qua hàng đợi nền `EmailQueueWorker`; hỗ trợ **2FA (TOTP)** tuỳ chọn cho Admin & Manager; chặn secret mẫu `ChangeMe` ở Production.
- **Tìm kiếm không dấu, Excel & PDF**: Chuẩn hoá `SearchText` tiếng Việt không dấu (gồm `đ` → `d`) đồng nhất trên SQL Server và SQLite; đọc/tạo mẫu `.xlsx` thuần OOXML (chống XXE/Zip Bomb); xuất PDF báo giá chính thức bằng **QuestPDF** (`GET /api/quotes/{id}/pdf`) và tự động đính kèm khi gửi email.
- **State Machines & Toàn vẹn dữ liệu**: Báo giá tính chiết khấu thực tế so với giá niêm yết (`UnitPrice` vs danh mục) chống né duyệt, khoá sửa khi `PendingApproval`, hỗ trợ `Clone`, duyệt/từ chối kiểm tra `RowVersion`; `CodeGenerator` 8 ký tự hex chống trùng mã lô import; Hợp đồng dùng Filtered Unique Index trên `QuoteId`; cảnh báo cơ hội lâu không chăm sóc (`Crm:StaleOpportunityDays`, mặc định 14 ngày).
- **Tác vụ nền (`CrmMaintenanceWorker`)**: tự hết hạn báo giá, đánh dấu đợt thanh toán quá hạn, dọn RefreshToken cũ (> 30 ngày) và gửi email nhắc việc buổi sáng có chống gửi trùng qua `AuditLog`.

## Kiểm thử

```bash
cd backend
dotnet test NovaCRM.slnx -c Release --verbosity normal
```
