# Tài liệu Kiến trúc & Thiết kế Hệ thống — NovaCRM

Tài liệu này phục vụ cho báo cáo và bảo vệ **Đồ án Tốt nghiệp**, mô tả chi tiết kiến trúc phần mềm, sơ đồ thực thể — liên kết (ERD), ma trận phân quyền RBAC, thiết kế bảo mật & toàn vẹn dữ liệu, danh mục API đầy đủ và kịch bản demo.

---

## 1. Kiến trúc tổng thể (Clean Architecture)

```mermaid
flowchart LR
    Web["Frontend SPA\nReact 19 + TS + Vite\n(Nginx Unprivileged + CSP)"] -->|REST JSON + HttpOnly Cookie| API["NovaCRM.API\nControllers, RateLimit, CorrelationId"]
    Web <-->|WebSocket / SSE| Hub["SignalR Hub\n/hubs/crm"]
    API --> App["NovaCRM.Application\nServices, DTOs, Interfaces"]
    App --> Domain["NovaCRM.Domain\nEntities, Enums, State Machines"]
    Infra["NovaCRM.Infrastructure\nEF Core, Identity, JWT, Audit Diff"] --> App
    Infra --> Domain
    API -.->|DI Registration| Infra
    Worker["CrmMaintenanceWorker\nBackgroundService"] --> Infra
    Worker -->|MailKit / SMTP| SMTP["SMTP Server"]
    Infra --> DB[("SQL Server\nNovaCRM Database")]
    Infra --> Files[("Local File Storage\nAttachments & Avatars")]
```

**Nguyên tắc phụ thuộc (Dependency Inversion)**:
- `NovaCRM.Domain`: không phụ thuộc thư viện hạ tầng, chứa toàn bộ quy tắc nghiệp vụ cốt lõi và **State Machine** (`Quote.TransitionTo/Approve/RejectApproval`, `Contract.TransitionTo`, `Opportunity.ChangeStage`, `Activity.Complete`, `BaseEntity.RowVersion`).
- `NovaCRM.Application`: phụ thuộc duy nhất `Domain`, định nghĩa các Use Cases (Services), DTOs và cổng trừu tượng (`IApplicationDbContext`, `ICurrentUser`, `IIdentityUserService`, `IAuthService`, `IFileStorageService`, `IEmailSender`, `IRealtimeNotifier`).
- `NovaCRM.Infrastructure`: cài đặt EF Core SQL Server, Global Soft-Delete Filter, **Optimistic Concurrency** (`RowVersion`), tự động ghi `AuditLog` kèm **JSON Diff (`OldValues` / `NewValues` / `ChangedFields`)**, ASP.NET Core Identity, JWT + `SecurityStamp`, `LocalFileStorageService`, `SmtpEmailSender`, và `CrmMaintenanceWorker`.
- `NovaCRM.API`: xử lý HTTP, xác thực JWT + kiểm tra `SecurityStamp`, phân quyền `[Authorize]`, `ForwardedHeaders` tin cậy proxy cấu hình sẵn, Rate Limiting theo IP, SignalR `/hubs/crm`, Health Check kết nối SQL Server `/health`, Serilog + Correlation ID và chuẩn hoá lỗi RFC 9457 `ProblemDetails`.

---

## 2. Sơ đồ Thực thể — Liên kết (ERD)

> Mọi thực thể nghiệp vụ (`Employee`, `Customer`, `Contact`, `Opportunity`, `Product`, `Quote`, `QuoteItem`, `Contract`, `ContractPayment`, `Activity`, `SalesTarget`, `Attachment`, `EntityNote`) đều kế thừa `BaseEntity` gồm: `Id`, `CreatedAt`, `UpdatedAt`, `CreatedBy`, `IsDeleted`, `DeletedAt`, và **`RowVersion`** (`rowversion` / `[Timestamp]`).

```mermaid
erDiagram
    ApplicationUser ||--o| Employee : "links (UserId)"
    ApplicationUser ||--o{ RefreshToken : "has"
    Employee ||--o{ Customer : "owns (OwnerId)"
    Employee ||--o{ Opportunity : "owns"
    Employee ||--o{ Activity : "assigned"
    Employee ||--o{ SalesTarget : "has KPI"
    Employee ||--o{ EntityNote : "authors"
    Employee ||--o{ Quote : "approves (ApprovedByEmployeeId)"

    Customer ||--o{ Contact : "has"
    Customer ||--o{ Opportunity : "has"
    Customer ||--o{ Quote : "receives"
    Customer ||--o{ Contract : "signs"
    Customer ||--o{ Activity : "tracked"
    Customer ||--o{ EntityNote : "annotated"
    Customer ||--o{ Attachment : "has files"

    Opportunity ||--o{ Quote : "linked"
    Opportunity ||--o{ Contract : "linked"
    Opportunity ||--o{ Activity : "linked"
    Opportunity ||--o{ EntityNote : "annotated"

    Quote ||--|{ QuoteItem : "contains"
    Product ||--o{ QuoteItem : "referenced"
    Quote ||--o| Contract : "converted to (Unique QuoteId)"

    Contract ||--o{ ContractPayment : "installments"
    Contract ||--o{ Attachment : "signed scans"

    ContractPayment {
        guid Id PK
        guid ContractId FK
        string Title
        decimal Amount
        datetime DueDate
        datetime PaidDate
        int Status
        string PaymentMethod
        string ReferenceNo
        string Notes
    }

    Attachment {
        guid Id PK
        string EntityType
        guid EntityId
        string FileName
        string StoredPath
        string ContentType
        long FileSize
        string UploadedByName
    }

    EntityNote {
        guid Id PK
        string EntityType
        guid EntityId
        string Content
        bool IsPinned
        guid AuthorEmployeeId FK
        string AuthorName
        string MentionedEmployeeIds
    }

    AuditLog {
        guid Id PK
        string UserId
        string UserName
        string Action
        string EntityType
        string EntityId
        string EntityCode
        string Summary
        string OldValues
        string NewValues
        string ChangedFields
        datetime CreatedAt
    }
```

---

## 3. Ma trận Phân quyền (RBAC)

| Chức năng | Admin | Manager | Sales |
|---|:---:|:---:|:---:|
| Dashboard, Báo cáo & Xuất CSV | Toàn công ty | Toàn công ty | Dữ liệu của mình |
| Khách hàng & Người liên hệ (Xem/Tạo/Sửa/Import) | Toàn bộ | Toàn bộ | Của mình |
| Xoá mềm Khách hàng (Cascade) & Chuyển giao hàng loạt | Có | Có | Không |
| Cơ hội, Báo giá, Hợp đồng, Đợt thanh toán, Lịch chăm sóc | Toàn bộ | Toàn bộ | Của mình |
| Duyệt / Từ chối Báo giá chiết khấu > 15% | Có | Có | Không (chỉ gửi duyệt) |
| Đính kèm tài liệu & Ghi chú nội bộ (`@mention`) | Toàn bộ | Toàn bộ | Bản ghi của mình |
| Danh mục Sản phẩm (Xem) | Có | Có | Có |
| Danh mục Sản phẩm (Tạo/Sửa/Xoá/Bulk Delete) | Có | Có | Không |
| Xem KPI & Biểu đồ 12 tháng | Toàn bộ | Toàn bộ | Của mình |
| Đặt chỉ tiêu KPI tháng | Có | Có | Không |
| Nhật ký hệ thống (Audit Log kèm JSON Diff) | Có | Có | Không |
| Thùng rác — Xem & Khôi phục bản ghi xoá mềm | Có | Có | Không |
| Thùng rác — Xoá vĩnh viễn (Purge) | Có | Không | Không |
| Sửa thông tin / vô hiệu hoá nhân viên | Toàn bộ | Chỉ Manager/Sales (chặn Admin) | Không |
| Tạo tài khoản, đổi vai trò, đặt lại mật khẩu hộ | Có | Không | Không |

---

## 4. Thiết kế Bảo mật & Toàn vẹn Dữ liệu

1. **JWT + Refresh Token Cookie (`HttpOnly`) + Thu hồi tức thì (`SecurityStamp`)**:
   - `AccessToken` ngắn hạn (60 phút), ký HMAC-SHA256 và **chỉ giữ trong RAM của trình duyệt** (không lưu `localStorage`, giảm bề mặt tấn công XSS).
   - `RefreshToken` sinh ngẫu nhiên 64 byte, băm **SHA-256** lưu trong DB, truyền qua **Cookie `HttpOnly + Secure + SameSite=Strict`** (path `/api/auth`), xoay vòng 1 lần duy nhất mỗi lượt refresh.
   - **Reuse Detection**: Refresh Token đã thu hồi bị dùng lại sẽ lập tức thu hồi toàn bộ phiên đăng nhập của người dùng đó.
   - **Instant Revocation**: Mỗi JWT mang claim `sstamp` (`ApplicationUser.SecurityStamp`). `JwtBearerEvents.OnTokenValidated` kiểm tra `IsActive` và `SecurityStamp` trực tiếp với DB — ngay khi Admin/Manager khoá tài khoản, đổi vai trò hoặc người dùng đổi/đặt lại mật khẩu, mọi Access Token cũ lập tức trả `401 Unauthorized`.

2. **Chống Brute-Force, Origin Poisoning & Rate Limiting theo IP thật**:
   - Identity Lockout khoá tài khoản 15 phút sau 5 lần đăng nhập sai liên tiếp.
   - `ForwardedHeadersMiddleware` **chỉ tin tưởng** `Proxy:KnownProxies` / `Proxy:KnownNetworks` đã khai báo; Rate Limiter phân vùng nghiêm ngặt theo `HttpContext.Connection.RemoteIpAddress` (`auth`: 10 req/phút, `api`: 200 req/phút). Kẻ tấn công giả mạo header `X-Forwarded-For` không thể vượt giới hạn.
   - Luồng **Quên mật khẩu (`/api/auth/forgot-password`)**: luôn sử dụng URL gốc cố định từ cấu hình `App:PublicBaseUrl` (không đọc header `Origin`/`Referer` để tránh Host/Origin Poisoning), và **không bao giờ trả token reset trong HTTP response**.

3. **Domain State Machines & Quy trình Phê duyệt Báo giá**:
   - `Quote.TransitionTo(...)` cưỡng chế ma trận chuyển trạng thái ở tầng Domain:
     - `Draft` → `PendingApproval` hoặc `Sent` (bị chặn chuyển thẳng sang `Accepted`; nếu `DiscountPercent > 15%` và chưa được duyệt thì bắt buộc qua `PendingApproval`).
     - `PendingApproval` → chỉ Manager/Admin gọi `Approve` (đưa về `Draft` đã đánh dấu duyệt hoặc cho phép gửi) / `RejectApproval` (chuyển `Rejected`).
     - `Sent` → `Accepted` / `Rejected` / `Expired`.
     - Các trạng thái kết thúc (`Accepted`, `Rejected`, `Expired`) không thể chuyển tiếp.
   - `Contract.TransitionTo(...)` chỉ cho phép `Draft → Active/Terminated`, `Active → Completed/Terminated/Expired`; khi cập nhật hợp đồng đang `Active`, `SignedDate` được bảo toàn không bị ghi đè.
   - Tổng giá trị các đợt thanh toán (`ContractPayment` chưa huỷ) bị kiểm soát không vượt quá `Contract.Value`.

4. **Optimistic Concurrency bắt buộc & Ràng buộc Duy nhất ở tầng CSDL**:
   - Mọi thao tác `PUT` bắt buộc gửi `RowVersion` hợp lệ (`SetOriginalRowVersion(..., required: true)`). Thiếu hoặc sai phiên bản trả `400`/`409 Conflict`, loại bỏ hoàn toàn lỗi ghi đè đồng thời (Lost Update).
   - **Filtered Unique Indexes** (`WHERE IsDeleted = 0`) cho `Customer.Email`, `Customer.TaxCode` và `Contract.QuoteId` (chống race condition khi 2 request cùng tạo hợp đồng từ 1 báo giá hoặc cùng tạo khách hàng trùng Email/MST); `GlobalExceptionHandler` ánh xạ lỗi unique DB (SQL Server `2601`/`2627`, SQLite `UNIQUE`) sang `409 Conflict`.

5. **Xoá mềm Cascade, Thùng rác an toàn & Truy vết Diff JSON**:
   - Khi xoá mềm `Customer`, hệ thống tự động xoá mềm cascade toàn bộ `Contact`, `Opportunity`, `Quote`, `Contract`, `Activity`, `EntityNote`, `Attachment` con trong cùng transaction.
   - Khi khôi phục bản ghi từ **Thùng rác** (`RecycleBinService`), hệ thống kiểm tra bản ghi cha (VD: `Customer` của `Opportunity`/`Quote`/`Contract`) đã tồn tại và chưa bị xoá mềm, đồng thời kiểm tra không trùng lặp Email/MST/QuoteId trước khi khôi phục.
   - `ApplicationDbContext` tự động serialize `OldValues`, `NewValues` và danh sách `ChangedFields` vào `AuditLogs` (lọc bỏ các trường nhạy cảm và metadata hệ thống).

6. **Tác vụ nền tự động (`CrmMaintenanceWorker`) & Hạ tầng Production**:
   - Định kỳ tự chuyển Báo giá (`ValidUntil < Today`) và Hợp đồng (`EndDate < Today`) hết hạn sang `Expired`, đánh dấu đợt thanh toán quá hạn (`DueDate < Today`) sang `Overdue` — tính hết trọn ngày cuối cùng (không hết hạn sớm 1 ngày).
   - Gửi email nhắc việc buổi sáng theo từng nhân viên độc lập (`HashSet<Guid>` theo ngày + `try/catch` riêng từng người, lỗi SMTP của 1 người không làm gián đoạn những người còn lại).
   - Nginx unprivileged (cổng `8080`) gắn đầy đủ Security Headers (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`), có CSP riêng cho `/docs` cho phép Scalar tải từ `https://cdn.jsdelivr.net`.
   - Chống **CSV Formula Injection** (`=`, `+`, `-`, `@` được escape khi xuất CSV).

---

## 5. Danh mục API Chính

| Nhóm | Endpoint |
|---|---|
| **Auth** | `POST /api/auth/login`, `refresh`, `logout`, `forgot-password`, `reset-password-token`, `register` (Admin), `change-password`, `reset-password` (Admin), `GET /api/auth/me` |
| **Customers** | `GET/POST/PUT/DELETE /api/customers`, `GET /{id}/overview` (360°), `POST /transfer`, `POST /import`, `POST /bulk-delete`, `POST /bulk-status`, `POST/PUT/DELETE /{id}/contacts` |
| **Opportunities** | `GET/POST/PUT/DELETE /api/opportunities`, `GET /pipeline`, `PATCH /{id}/stage` |
| **Quotes** | `GET/POST/PUT/DELETE /api/quotes`, `PATCH /{id}/status`, `POST /{id}/submit-approval`, `POST /{id}/approve`, `POST /{id}/reject-approval`, `POST /{id}/send-email` |
| **Contracts & Payments** | `GET/POST/PUT/DELETE /api/contracts`, `POST /from-quote/{quoteId}`, `PATCH /{id}/status`, `GET/POST /{id}/payments`, `PUT/DELETE /{id}/payments/{paymentId}`, `PATCH /{id}/payments/{paymentId}/pay` |
| **Activities** | `GET/POST/PUT/DELETE /api/activities`, `GET /calendar`, `POST /{id}/complete`, `/cancel`, `POST /bulk-complete`, `/bulk-delete` |
| **Notes & Attachments** | `GET/POST /api/notes`, `PATCH /api/notes/{id}/pin`, `DELETE /api/notes/{id}`, `GET/POST /api/attachments`, `POST /api/attachments/avatar`, `GET /api/attachments/{id}/download`, `DELETE /api/attachments/{id}` |
| **Products** | `GET/POST/PUT/DELETE /api/products`, `POST /bulk-delete` |
| **Employees & KPI** | `GET/PUT /api/employees`, `GET /api/kpi/monthly`, `GET /api/kpi/employees/{employeeId}`, `PUT /api/kpi/targets` |
| **Reports** | `GET /api/reports/overview?year=`, `GET /api/reports/export/{entity}` |
| **Recycle Bin** | `GET /api/recycle-bin`, `POST /api/recycle-bin/{entityType}/{id}/restore`, `DELETE /api/recycle-bin/{entityType}/{id}` (Admin) |
| **System & Realtime** | `GET /api/dashboard`, `GET /api/notifications`, `GET /api/search?q=`, `GET /api/audit-logs`, `WS /hubs/crm` (SignalR), `GET /health`, `GET /docs` |

---

## 6. Kịch bản Demo Bảo vệ Đồ án (Gợi ý 7 phút)

1. **Đăng nhập, Tổng quan & Điều hướng nhanh (1 phút)**:
   - Đăng nhập bằng `admin@novacrm.local / Admin@12345` (nhấn mạnh `RefreshToken` nằm trong HttpOnly Cookie, `AccessToken` không nằm trong `localStorage`).
   - Giới thiệu Dashboard, mở **Chuông thông báo** hoặc nhấn **`Ctrl+K`** chọn 1 khách hàng → web **deep-link mở thẳng Hồ sơ 360°** của đúng khách hàng đó.
2. **Hồ sơ 360°, Pipeline & Real-time (2 phút)**:
   - Trong **Khách hàng 360°**: trình bày **Dòng thời gian hợp nhất**, thêm 1 **Ghi chú `@mention`** đồng nghiệp, upload 1 file PDF vào mục **Tài liệu đính kèm**.
   - Chuyển sang **Cơ hội bán hàng (Kanban)**: tạo cơ hội dùng **Async Searchable Combobox** tìm khách hàng; kéo thả thẻ giữa các giai đoạn (nếu mở song song 2 tab trình duyệt, SignalR cập nhật tức thì).
3. **Quy trình Phê duyệt Báo giá → Hợp đồng → Công nợ (2 phút)**:
   - Đăng nhập tài khoản **Sales** (`sales1@novacrm.local`) tạo **Báo giá chiết khấu 20%** (> 15%) → bấm gửi bị yêu cầu **Gửi duyệt** (State Machine chặn qua mặt chuyển thẳng `Sent`/`Accepted`).
   - Chuyển sang **Manager/Admin** bấm **Phê duyệt** → Sales gửi khách (hoặc bấm **Gửi Email**) → khách **Chấp nhận** → **In PDF** → chuyển 1 chạm thành **Hợp đồng**.
   - Trong **Hợp đồng**: kích hoạt **Hiệu lực**, tạo **Đợt thanh toán** (30% đặt cọc, 70% nghiệm thu) và đánh dấu đã thu đợt 1 → theo dõi số tiền đã thu / còn nợ.
4. **Truy vết Diff JSON, Thùng rác & Phân quyền chặt (2 phút)**:
   - Xoá mềm 1 bản ghi → mở **Thùng rác (Recycle Bin)** → bấm **Khôi phục** (chỉ ra kiểm tra toàn vẹn bản ghi cha & xoá cascade).
   - Mở **Nhật ký hệ thống (Audit Log)** → bấm xem chi tiết **Diff `OldValues` → `NewValues`** của thao tác vừa sửa.
   - Mở `http://localhost:5273/docs` (hoặc `:8080/docs`) và `GET /health` chứng minh API chuẩn OpenAPI + Health Check kết nối SQL Server thực tế, đồng thời giới thiệu pipeline CI chạy Integration Test trên SQL Server 2022.
