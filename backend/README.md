# NovaCRM – Backend (.NET 10, Clean Architecture)

```
NovaCRM.Domain          Entities, Enums, quy tắc nghiệp vụ (không phụ thuộc gì)
NovaCRM.Application     DTO, Service (use-case), interface IApplicationDbContext / ICurrentUser
NovaCRM.Infrastructure  EF Core SQL Server, Identity, JWT, Seed dữ liệu
NovaCRM.API             Controllers, Program.cs, middleware xử lý lỗi
NovaCRM.Tests           xUnit test cho domain
```

## Chạy lần đầu

```bash
cd backend
dotnet restore
dotnet build

# 1. Tạo migration (chỉ làm 1 lần, và mỗi khi đổi entity)
dotnet ef migrations add InitialCreate -p NovaCRM.Infrastructure -s NovaCRM.API -o Persistence/Migrations

# 2. Chạy API: tự migrate + tạo admin + nạp dữ liệu demo (môi trường Development)
dotnet run --project NovaCRM.API
```

Cần SQL Server LocalDB (đi kèm Visual Studio) hoặc sửa `ConnectionStrings:DefaultConnection`.
Chưa có `dotnet-ef`: `dotnet tool install --global dotnet-ef`.

Tài khoản dev: `admin@novacrm.local / Admin@12345`;
demo: `manager@`, `sales1@`, `sales2@`, `sales3@novacrm.local / Demo@12345`.

Thử API bằng file `NovaCRM.API/NovaCRM.API.http`. Đặc tả OpenAPI: `/openapi/v1.json` (Development).

## Production
- `Jwt:Secret` (>= 32 ký tự) đặt bằng biến môi trường `Jwt__Secret`, không commit.
- Tắt `Seed:DemoData`, bỏ `Seed:AdminPassword` sau khi tạo admin.
- Cấu hình `Cors:AllowedOrigins` đúng domain frontend.

## Phân quyền
| Vai trò | Phạm vi dữ liệu |
|---|---|
| Admin | Toàn bộ + tạo tài khoản |
| Manager | Toàn bộ, đặt KPI, quản lý sản phẩm/nhân viên, xoá khách hàng |
| Sales | Chỉ khách hàng / cơ hội / lịch / báo giá / hợp đồng của chính mình |

## Endpoint chính
| Nhóm | Endpoint |
|---|---|
| Auth | `POST /api/auth/login, refresh, logout, register(Admin), change-password`, `GET /api/auth/me` |
| Khách hàng | `/api/customers` (CRUD, tìm kiếm, lọc, phân trang) + `/{id}/contacts` |
| Cơ hội | `/api/opportunities`, `GET /pipeline` (Kanban), `PATCH /{id}/stage` |
| Báo giá | `/api/quotes` (tự tính chiết khấu + VAT), `PATCH /{id}/status` |
| Hợp đồng | `/api/contracts`, `POST /from-quote/{quoteId}`, `PATCH /{id}/status` |
| Lịch chăm sóc | `/api/activities`, `GET /calendar`, `POST /{id}/complete`, `/cancel` |
| KPI | `GET /api/kpi/monthly`, `GET /api/kpi/employees/{id}`, `PUT /api/kpi/targets` |
| Dashboard | `GET /api/dashboard` |
| Khác | `/api/employees`, `/api/products`, `GET /health` |

## Quy tắc nghiệp vụ đáng chú ý
- Xoá mềm toàn bộ (`IsDeleted`), tự lọc bằng Global Query Filter.
- Chốt cơ hội **Thắng** → khách hàng Lead/Prospect tự thành Customer; **Thất bại** bắt buộc nhập lý do.
- Hợp đồng chuyển **Active** → cơ hội liên kết tự thành Thắng.
- Báo giá chỉ sửa được khi Nháp; chỉ tạo hợp đồng từ báo giá đã Accepted.
- Refresh token xoay vòng, lưu dạng hash; dùng lại token đã thu hồi sẽ đăng xuất mọi phiên.
- Khoá tài khoản 15 phút sau 5 lần sai mật khẩu; rate limit 10 req/phút cho login/refresh.
