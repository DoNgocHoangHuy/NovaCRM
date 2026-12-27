# Tài liệu Kiến trúc & Thiết kế Hệ thống — NovaCRM

Tài liệu này phục vụ cho báo cáo và bảo vệ **Đồ án Tốt nghiệp**, mô tả chi tiết kiến trúc phần mềm, sơ đồ thực thể — liên kết (ERD), ma trận phân quyền RBAC, thiết kế bảo mật & toàn vẹn dữ liệu, danh mục API đầy đủ và kịch bản demo. Toàn bộ tên lớp, thuộc tính và luồng nghiệp vụ được đối chiếu 100% với mã nguồn thực tế.

---

## 1. Kiến trúc tổng thể (Clean Architecture)

```mermaid
flowchart LR
    Web["Frontend SPA\nReact 19 + TS + Vite 8\n(Nginx Unprivileged + CSP)"] -->|REST JSON + HttpOnly Cookie| API["NovaCRM.API\nControllers, RateLimit, CorrelationId"]
    Web <-->|WebSocket / SSE| Hub["SignalR Hub\n/hubs/crm"]
    API --> App["NovaCRM.Application\nServices, DTOs, BusinessTime, Interfaces"]
    App --> Domain["NovaCRM.Domain\nEntities, Enums, State Machines"]
    Infra["NovaCRM.Infrastructure\nEF Core, Identity, JWT, Audit Diff"] --> App
    Infra --> Domain
    API -.->|DI Registration| Infra
    Worker["CrmMaintenanceWorker\nBackgroundService"] --> Infra
    Worker -->|System.Net.Mail SMTP| SMTP["SMTP Server"]
    Infra --> DB[("SQL Server\nNovaCRM Database")]
    Infra --> Files[("LocalFileStorage\nAttachments & Avatars")]
```

**Nguyên tắc phụ thuộc (Dependency Inversion)**:
- `NovaCRM.Domain`: không phụ thuộc thư viện hạ tầng, chứa toàn bộ quy tắc nghiệp vụ cốt lõi và **State Machine** (`Quote.TransitionTo/Approve/RejectApproval`, `Contract.TransitionTo`, `ContractPayment.MarkPaid`, `Opportunity.ChangeStage`, `Activity.Complete`, `BaseEntity.RowVersion`).
- `NovaCRM.Application`: phụ thuộc duy nhất `Domain`, định nghĩa các Use Cases (Services), `BusinessTime` (múi giờ nghiệp vụ Việt Nam UTC+7), DTOs và cổng trừu tượng (`IApplicationDbContext`, `ICurrentUser`, `IIdentityUserService`, `IAuthService`, `IFileStorage`, `IEmailSender`, `IRealtimeNotifier`).
- `NovaCRM.Infrastructure`: cài đặt EF Core SQL Server, Global Soft-Delete Filter, **Optimistic Concurrency** (`RowVersion`), tự động ghi `AuditLog` kèm **JSON Diff (`OldValues` / `NewValues` / `ChangedFields`)**, ASP.NET Core Identity, JWT + `SecurityStamp`, `LocalFileStorage`, `SmtpEmailSender` (`System.Net.Mail`), `DatabaseSeeder` và `CrmMaintenanceWorker`.
- `NovaCRM.API`: xử lý HTTP, xác thực JWT + kiểm tra `SecurityStamp`, phân quyền `[Authorize]`, `ForwardedHeaders` tin cậy proxy cấu hình sẵn, Rate Limiting theo IP kèm `Retry-After`, SignalR `/hubs/crm`, Health Check kết nối SQL Server `/health`, Serilog + Correlation ID và chuẩn hoá lỗi RFC 9457 `ProblemDetails` (`GlobalExceptionHandler`).

---

## 2. Sơ đồ Thực thể — Liên kết (ERD)

> Mọi thực thể nghiệp vụ (`Employee`, `Customer`, `Contact`, `Opportunity`, `Product`, `Quote`, `QuoteItem`, `Contract`, `ContractPayment`, `Activity`, `SalesTarget`, `Attachment`, `EntityNote`) đều kế thừa `BaseEntity` gồm: `Id`, `CreatedAt`, `UpdatedAt`, `IsDeleted`, và **`RowVersion`** (`rowversion` / `[Timestamp]`).

```mermaid
erDiagram
    ApplicationUser ||--o| Employee : "links (UserId)"
    ApplicationUser ||--o{ RefreshToken : "has"
    Employee ||--o{ Customer : "owns (OwnerId)"
    Employee ||--o{ Opportunity : "owns"
    Employee ||--o{ Activity : "assigned"
    Employee ||--o{ SalesTarget : "has KPI"
    Employee ||--o{ EntityNote : "authors (AuthorEmployeeId)"
    ApplicationUser ||--o{ Quote : "approves (ApprovedById)"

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
        string InvoiceNumber
        string PaymentMethod
        string Notes
    }

    Attachment {
        guid Id PK
        string EntityType
        guid EntityId
        string FileName
        string StoredFileName
        string ContentType
        long SizeBytes
        string Category
        string UploadedById
        string UploadedByName
    }

    EntityNote {
        guid Id PK
        string EntityType
        guid EntityId
        string Content
        bool IsPinned
        string AuthorUserId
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
| Cơ hội, Báo giá (gồm Clone), Hợp đồng, Đợt thanh toán, Lịch chăm sóc | Toàn bộ | Toàn bộ | Của mình |
| Duyệt / Từ chối Báo giá chiết khấu > 15% hoặc tổng ≥ 500 triệu | Có | Có | Không (chỉ gửi duyệt) |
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

1. **JWT + Refresh Token Cookie (`HttpOnly`) + Thu hồi tức thì (`SecurityStamp` & SignalR)**:
   - `AccessToken` ngắn hạn (60 phút), ký HMAC-SHA256 và **chỉ giữ trong RAM của trình duyệt** (không lưu `localStorage`, giảm bề mặt tấn công XSS).
   - `RefreshToken` sinh ngẫu nhiên 64 byte, băm **SHA-256** lưu trong DB, truyền qua **Cookie `HttpOnly + SameSite=Strict`** (path `/api/auth`; thuộc tính `Secure` tự bật trên HTTPS hoặc khi đặt `Auth:RequireHttpsCookie=true`, đảm bảo chạy ổn định cả khi demo HTTP LAN).
   - **Reuse Detection chính xác**: chỉ thu hồi toàn bộ phiên đăng nhập khi phát hiện token **đã bị thu hồi (`RevokedAt != null`)** bị tái sử dụng; token hết hạn tự nhiên (`ExpiresAt <= UtcNow`) chỉ yêu cầu đăng nhập lại trên thiết bị đó mà không đá các thiết bị khác.
   - **Instant Revocation**: mỗi JWT mang claim `sstamp` (`ApplicationUser.SecurityStamp`). `JwtBearerEvents.OnTokenValidated` kiểm tra `IsActive` và `SecurityStamp` trực tiếp với DB; đồng thời khi khoá tài khoản hoặc đổi vai trò, backend phát sự kiện SignalR `SessionRevoked` tới nhóm `user:{userId}` để client ngắt kết nối ngay. Khi người dùng tự đổi mật khẩu, mọi phiên cũ bị thu hồi còn phiên hiện tại nhận cặp token mới liền mạch.

2. **Chống Brute-Force, Origin Poisoning & Rate Limiting theo IP thật**:
   - Identity Lockout khoá tài khoản 15 phút sau 5 lần đăng nhập sai liên tiếp; kiểm tra `!user.IsActive` trước khi xác thực mật khẩu để tránh lộ trạng thái tài khoản.
   - `ForwardedHeadersMiddleware` **chỉ tin tưởng** `Proxy:KnownProxies` / `Proxy:KnownNetworks` đã khai báo; Rate Limiter phân vùng nghiêm ngặt theo `HttpContext.Connection.RemoteIpAddress` (`auth`: 10 req/phút, `api`: 200 req/phút, trả kèm header `Retry-After: 60`).
   - Luồng **Quên mật khẩu (`/api/auth/forgot-password`)**: luôn sử dụng URL gốc cố định từ `App:PublicBaseUrl`, không trả token reset trong HTTP response, và chặn tài khoản đã bị vô hiệu hoá ở bước đặt lại.

3. **Domain State Machines, Chống TOCTOU & Quy trình Phê duyệt Báo giá**:
   - `Quote.TransitionTo(...)` cưỡng chế ma trận chuyển trạng thái ở tầng Domain:
     - `Draft` → `PendingApproval` | `Sent` | `Expired` (chặn chuyển thẳng sang `Accepted`; nếu chiết khấu > 15% hoặc tổng ≥ 500 triệu và chưa duyệt thì bắt buộc qua `PendingApproval`; chặn gửi báo giá đã quá ngày `ValidUntil`).
     - `PendingApproval` → chỉ Manager/Admin gọi `Approve` (đưa về `Draft` kèm `ApprovalStatus = Approved` để gửi khách) hoặc `RejectApproval` (đưa về `Draft` kèm `ApprovalStatus = Rejected` & lý do từ chối để Sales chỉnh sửa rồi gửi duyệt lại).
     - `Sent` → `Accepted` | `Rejected` | `Expired`. Các trạng thái kết thúc không thể chuyển tiếp; Sales có thể dùng **Nhân bản (`POST /api/quotes/{id}/clone`)** để tạo bản nháp mới.
   - **Chống TOCTOU**: `QuoteService.UpdateAsync` chỉ cho phép sửa báo giá ở trạng thái `Draft` (khoá hoàn toàn khi đang `PendingApproval`), kiểm tra sản phẩm phải còn `IsActive`, và `ApproveAsync`/`RejectApprovalAsync` hỗ trợ xác thực `RowVersion`.
   - `Contract.TransitionTo(...)` chỉ cho phép `Draft → PendingSignature | Active | Terminated`, `PendingSignature → Draft | Active | Terminated`, `Active → Completed | Terminated`; khi cập nhật hợp đồng đang `Active`, `SignedDate` và `CustomerId` được bảo toàn; chặn thêm/sửa/thu tiền trên hợp đồng đã `Completed` hoặc `Terminated`.
   - Tổng giá trị các đợt thanh toán (`ContractPayment` chưa huỷ) bị kiểm soát không vượt quá `Contract.Value`.

4. **Optimistic Concurrency, Ràng buộc Duy nhất & Chống rò rỉ RBAC**:
   - Các thao tác `PUT` trên `Customer`, `Opportunity`, `Quote`, `Contract`, `Activity`, `Product`, `Employee` bắt buộc gửi `RowVersion` hợp lệ (`SetOriginalRowVersion(..., required: true)`), trả `409 Conflict` khi xung đột. (`Approve`/`RejectApproval` báo giá và cập nhật `ContractPayment` hỗ trợ `RowVersion` tuỳ chọn; `Contact` và upsert `SalesTarget` không yêu cầu `RowVersion`.)
   - **Filtered Unique Indexes** (`WHERE IsDeleted = 0`) cho `Customer.Email`, `Customer.TaxCode` và `Contract.QuoteId`; `GlobalExceptionHandler` ánh xạ lỗi unique (`2601`/`2627`) và lỗi ràng buộc khoá ngoại (`547` / SQLite FK) sang `409 Conflict`, lỗi vượt kích thước upload sang `413 Payload Too Large`.
   - **RBAC chi tiết**: tải tệp đính kèm luôn kiểm tra quyền truy cập thực thể cha (riêng ảnh đại diện dùng endpoint `[AllowAnonymous] GET /api/attachments/avatars/{id}` chỉ phục vụ ảnh `Category == "Avatar"` kèm `X-Content-Type-Options: nosniff`); kiểm tra magic bytes tệp upload; lọc `@mention` và sự kiện SignalR theo đúng phạm vi quyền (Admin/Manager + người phụ trách).

5. **Xoá mềm Cascade, Thùng rác an toàn, Múi giờ Việt Nam & Truy vết Diff JSON**:
   - Mọi thống kê tháng/năm, hạn thanh toán, hạn hợp đồng và hiển thị ngày dùng `BusinessTime` (**UTC+7 `Asia/Ho_Chi_Minh`**), tránh lệch ngày giữa trình duyệt và server.
   - Khi xoá mềm `Customer`, hệ thống xoá mềm cascade toàn bộ `Contact`, `Opportunity`, `Quote`, `QuoteItem`, `Contract`, `ContractPayment`, `Activity`, `EntityNote`, `Attachment` con trong cùng transaction.
   - Khi khôi phục từ **Thùng rác** (`RecycleBinService`), hệ thống kiểm tra toàn vẹn bản ghi cha, kiểm tra trùng lặp Email/MST/QuoteId và khôi phục kèm các bản ghi con gắn chặt (`Contacts`/`EntityNotes` của Customer, `QuoteItems` của Quote, `ContractPayments`/`EntityNotes` của Contract). Khi **Xoá vĩnh viễn (Purge)**, hệ thống kiểm tra ràng buộc khoá ngoại trước (trả `409 Conflict` rõ ràng) và chỉ xoá tệp vật lý sau khi `SaveChangesAsync` thành công.
   - `ApplicationDbContext` tự động serialize `OldValues`, `NewValues` và `ChangedFields` vào `AuditLogs` (bổ sung ghi log cho sửa dòng báo giá, đổi vai trò nhân viên và đổi mật khẩu).

6. **Tác vụ nền tự động (`CrmMaintenanceWorker`) & Hạ tầng Production**:
   - Định kỳ chuyển Báo giá quá hạn (`ValidUntil < TodayStartUtc`) sang `Expired`, đánh dấu đợt thanh toán quá hạn (`DueDate < TodayStartUtc` thuộc hợp đồng hiệu lực chưa bị xoá) sang `Overdue`, và dọn dẹp `RefreshTokens` hết hạn/thu hồi quá 30 ngày.
   - Gửi email nhắc việc buổi sáng theo cấu hình `BackgroundJobs:ReminderHourVietnam` (mặc định 07:00 giờ Việt Nam) chỉ cho nhân viên còn `IsActive`, khử trùng theo ngày được lưu bền vững trong `AuditLogs` (chống gửi lặp khi restart server).
   - Nginx unprivileged (cổng `8080`) gắn đầy đủ Security Headers (`CSP` chặt với `script-src 'self'` cho SPA, CSP riêng cho `/docs`), bật `proxy_buffering off` và `Upgrade`/`Connection` map đúng chuẩn cho SignalR `/hubs/`.
   - Chống **CSV Formula Injection** (`=`, `+`, `-`, `@`, `\t`, `\r` được escape khi xuất CSV).

---

## 5. Danh mục API Chính

| Nhóm | Endpoint |
|---|---|
| **Auth** | `POST /api/auth/login`, `login-2fa`, `refresh`, `logout`, `forgot-password`, `reset-password-token`, `register` (Admin), `change-password`, `reset-password` (Admin), `GET /api/auth/me`, `GET /api/auth/2fa/setup`, `POST /api/auth/2fa/enable`, `disable` (Admin/Manager) |
| **Customers** | `GET/POST/PUT/DELETE /api/customers`, `GET /{id}/overview` (360°), `POST /transfer`, `POST /import`, `POST /parse-excel`, `GET /import-template.xlsx`, `POST /bulk-delete`, `POST /bulk-status`, `POST/PUT/DELETE /{id}/contacts` |
| **Opportunities** | `GET/POST/PUT/DELETE /api/opportunities`, `GET /pipeline`, `PATCH /{id}/stage` |
| **Quotes** | `GET/POST/PUT/DELETE /api/quotes`, `GET /{id}/pdf` (QuestPDF), `POST /{id}/clone`, `PATCH /{id}/status`, `POST /{id}/submit-approval`, `POST /{id}/approve`, `POST /{id}/reject-approval`, `POST /{id}/send-email` (đính kèm PDF) |
| **Contracts & Payments** | `GET/POST/PUT/DELETE /api/contracts`, `POST /from-quote/{quoteId}`, `PATCH /{id}/status`, `GET/POST /{id}/payments`, `PUT/DELETE /{id}/payments/{paymentId}`, `PATCH /{id}/payments/{paymentId}/pay` |
| **Activities** | `GET/POST/PUT/DELETE /api/activities`, `GET /calendar`, `POST /{id}/complete`, `/cancel`, `POST /bulk-complete`, `/bulk-delete` |
| **Notes & Attachments** | `GET/POST /api/notes`, `PATCH /api/notes/{id}/pin`, `DELETE /api/notes/{id}`, `GET/POST /api/attachments`, `POST /api/attachments/avatar`, `GET /api/attachments/avatars/{id}` (public inline image), `GET /api/attachments/{id}/download`, `DELETE /api/attachments/{id}` |
| **Products** | `GET/POST/PUT/DELETE /api/products`, `POST /bulk-delete` |
| **Employees & KPI** | `GET/PUT /api/employees`, `GET /api/kpi/monthly`, `GET /api/kpi/employees/{employeeId}`, `PUT /api/kpi/targets` |
| **Reports** | `GET /api/reports/overview?year=`, `GET /api/reports/export/{entity}` |
| **Recycle Bin** | `GET /api/recycle-bin`, `POST /api/recycle-bin/{entityType}/{id}/restore`, `DELETE /api/recycle-bin/{entityType}/{id}` (Admin) |
| **System & Realtime** | `GET /api/dashboard`, `GET /api/notifications`, `GET /api/search?q=`, `GET /api/audit-logs`, `WS /hubs/crm` (SignalR), `GET /health`, `GET /docs` |

---

## 6. Kịch bản Demo Bảo vệ Đồ án (Gợi ý 7 phút)

1. **Đăng nhập, Tổng quan & Điều hướng nhanh (1 phút)**:
   - Đăng nhập bằng `admin@novacrm.local / Admin@12345` (chỉ rõ nút đăng nhập nhanh chỉ tồn tại khi bật cờ `VITE_DEMO=true`, bản Production không đóng gói mật khẩu; `RefreshToken` nằm trong HttpOnly Cookie, `AccessToken` chỉ giữ trong RAM).
   - Giới thiệu Dashboard (tách riêng Lịch sắp tới / Quá hạn), mở **Chuông thông báo** hoặc nhấn **`Ctrl+K`** chọn 1 khách hàng → web **deep-link mở thẳng Hồ sơ 360°**.
2. **Hồ sơ 360°, Pipeline & Real-time (2 phút)**:
   - Trong **Khách hàng 360°**: trình bày **Dòng thời gian hợp nhất**, thêm 1 **Ghi chú `@mention`** đồng nghiệp, upload 1 file PDF vào mục **Tài liệu đính kèm** và đổi ảnh đại diện ở góc trên phải.
   - Chuyển sang **Cơ hội bán hàng (Kanban)**: tạo cơ hội dùng **Async Searchable Combobox** tìm khách hàng; kéo thả thẻ giữa các giai đoạn (mở song song 2 tab trình duyệt thấy SignalR đồng bộ tức thì).
3. **Quy trình Phê duyệt Báo giá → Nhân bản → Hợp đồng → Công nợ (2 phút)**:
   - Đăng nhập tài khoản **Sales** (`sales1@novacrm.local`) tạo **Báo giá chiết khấu 20%** (> 15%) → gửi duyệt (State Machine chặn qua mặt chuyển thẳng `Sent`/`Accepted` và khoá chỉnh sửa khi đang chờ duyệt).
   - Chuyển sang **Manager/Admin** bấm **Phê duyệt** → Sales nhận thông báo kết quả trên chuông, bấm **Gửi Email** hoặc **In PDF**, hoặc dùng **Nhân bản** tạo phiên bản mới → khách **Chấp nhận** → chuyển 1 chạm thành **Hợp đồng**.
   - Trong **Hợp đồng**: kích hoạt **Hiệu lực**, tạo **Đợt thanh toán** (30% đặt cọc, 70% nghiệm thu) và đánh dấu đã thu đợt 1 → theo dõi số tiền đã thu / còn nợ.
4. **Truy vết Diff JSON, Thùng rác & Phân quyền chặt (2 phút)**:
   - Xoá mềm 1 khách hàng → mở **Thùng rác (Recycle Bin)** → bấm **Khôi phục** (người liên hệ và ghi chú đi kèm được khôi phục nguyên vẹn).
   - Mở **Nhật ký hệ thống (Audit Log)** → bấm xem chi tiết **Diff `OldValues` → `NewValues`** của thao tác vừa sửa.
   - Mở `http://localhost:5273/docs` (hoặc `:8080/docs`) và `GET /health` chứng minh API chuẩn OpenAPI + Health Check kết nối SQL Server thực tế, kèm 71 backend tests + 18 frontend tests xanh hoàn toàn.
