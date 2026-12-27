using System.Net;
using System.Text;
using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using NovaCRM.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Quotes;

public class QuoteService(
    IApplicationDbContext db,
    ICurrentUser user,
    CrmSettings settings,
    IEmailSender emailSender,
    IRealtimeNotifier? realtime = null,
    IQuotePdfGenerator? pdfGenerator = null) : IQuoteService
{
    private IQueryable<Quote> Visible()
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        return db.Quotes.Where(q => all || q.Customer.OwnerId == emp);
    }

    public async Task<PagedResult<QuoteListItem>> GetPagedAsync(QuoteQuery query, CancellationToken ct = default)
    {
        var q = Visible();
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var s = query.Search.Trim();
            var norm = VietnameseText.Normalize(s);
            q = q.Where(x => x.Code.Contains(s) || x.Customer.SearchText.Contains(norm));
        }
        if (query.Status is { } status) q = q.Where(x => x.Status == status);
        if (query.CustomerId is { } cid) q = q.Where(x => x.CustomerId == cid);
        if (query.OpportunityId is { } oid) q = q.Where(x => x.OpportunityId == oid);
        if (query.PendingApprovalOnly == true)
            q = q.Where(x => x.Status == QuoteStatus.PendingApproval || x.ApprovalStatus == QuoteApprovalStatus.Pending);

        var ordered = (query.SortBy?.ToLowerInvariant()) switch
        {
            "code" => query.IsAsc ? q.OrderBy(x => x.Code) : q.OrderByDescending(x => x.Code),
            "customer" => query.IsAsc ? q.OrderBy(x => x.Customer.Name) : q.OrderByDescending(x => x.Customer.Name),
            "status" => query.IsAsc ? q.OrderBy(x => x.Status) : q.OrderByDescending(x => x.Status),
            "validuntil" => query.IsAsc ? q.OrderBy(x => x.ValidUntil) : q.OrderByDescending(x => x.ValidUntil),
            "total" => query.IsAsc ? q.OrderBy(x => x.Total) : q.OrderByDescending(x => x.Total),
            _ => query.IsAsc ? q.OrderBy(x => x.CreatedAt) : q.OrderByDescending(x => x.CreatedAt)
        };

        return await ordered
            .Select(x => new QuoteListItem(
                x.Id, x.Code, x.CustomerId, x.Customer.Name, x.OpportunityId,
                x.Status, x.IssueDate, x.ValidUntil, x.Total, x.CreatedAt,
                x.MaxDiscountPercent, x.RequiresApproval, x.ApprovalStatus))
            .ToPagedAsync(query.Page, query.PageSize, ct);
    }

    public async Task<QuoteDetail> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        var q = await Visible().Include(x => x.Customer).Include(x => x.Items)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("báo giá", id);
        return ToDetail(q);
    }

    public async Task<QuoteDetail> CreateAsync(QuoteRequest request, CancellationToken ct = default)
    {
        await ValidateLinksAsync(request, ct);
        var (items, catalogPrices) = await BuildItemsAsync(request.Items, ct);

        var quote = new Quote { Code = CodeGenerator.New("BG"), Status = QuoteStatus.Draft };
        ApplyHeader(quote, request, isCreate: true);
        quote.Items = items;
        quote.ApplyTotals(items, settings.QuoteApprovalDiscountThreshold, settings.QuoteApprovalAmountThreshold, catalogPrices);

        db.Quotes.Add(quote);
        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(quote.Id, ct);
    }

    public async Task<QuoteDetail> UpdateAsync(Guid id, QuoteRequest request, CancellationToken ct = default)
    {
        var quote = await Visible().FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("báo giá", id);

        if (quote.Status != QuoteStatus.Draft)
            throw new DomainException("Chỉ có thể chỉnh sửa báo giá ở trạng thái Nháp. Báo giá đang chờ duyệt cần được quản lý trả về trước khi sửa.");

        db.SetOriginalRowVersion(quote, request.RowVersion);
        await ValidateLinksAsync(request, ct);
        var (newItems, catalogPrices) = await BuildItemsAsync(request.Items, ct);

        var oldItems = await db.QuoteItems.Where(i => i.QuoteId == id).ToListAsync(ct);
        var oldItemsSummary = string.Join("; ", oldItems.OrderBy(i => i.CreatedAt)
            .Select(i => $"{i.Description} x{BusinessTime.FormatNumber(i.Quantity)} ({BusinessTime.FormatMoney(i.UnitPrice)}, CK {BusinessTime.FormatPercent(i.DiscountPercent)})"));
        var newItemsSummary = string.Join("; ", newItems
            .Select(i => $"{i.Description} x{BusinessTime.FormatNumber(i.Quantity)} ({BusinessTime.FormatMoney(i.UnitPrice)}, CK {BusinessTime.FormatPercent(i.DiscountPercent)})"));

        db.QuoteItems.RemoveRange(oldItems);
        foreach (var item in newItems) item.QuoteId = id;
        db.QuoteItems.AddRange(newItems);

        ApplyHeader(quote, request, isCreate: false);
        quote.ApplyTotals(newItems, settings.QuoteApprovalDiscountThreshold, settings.QuoteApprovalAmountThreshold, catalogPrices);

        // Chỉnh sửa lại báo giá → đưa về chưa duyệt để duyệt lại nếu vượt ngưỡng
        if (quote.RequiresApproval && quote.ApprovalStatus == QuoteApprovalStatus.Approved)
        {
            quote.ApprovalStatus = QuoteApprovalStatus.None;
            quote.ApprovedById = null;
            quote.ApprovedByName = null;
            quote.ApprovedAt = null;
            quote.ApprovalNote = null;
        }

        if (!string.Equals(oldItemsSummary, newItemsSummary, StringComparison.Ordinal))
        {
            db.AuditLogs.Add(new AuditLog
            {
                UserId = user.UserId,
                UserName = user.FullName ?? "Người dùng",
                Action = "Updated",
                EntityType = "Quote",
                EntityId = quote.Id.ToString(),
                EntityCode = quote.Code,
                Summary = $"Cập nhật dòng hàng báo giá {quote.Code}",
                OldValues = System.Text.Json.JsonSerializer.Serialize(new { Items = oldItemsSummary }),
                NewValues = System.Text.Json.JsonSerializer.Serialize(new { Items = newItemsSummary }),
                ChangedFields = "Items",
                CreatedAt = DateTime.UtcNow
            });
        }

        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task<QuoteDetail> ChangeStatusAsync(Guid id, QuoteStatus status, CancellationToken ct = default)
    {
        var quote = await Visible().FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("báo giá", id);

        if (status is QuoteStatus.Sent or QuoteStatus.Accepted or QuoteStatus.PendingApproval
            && BusinessTime.ToVietnamDate(quote.ValidUntil) < BusinessTime.ToVietnamDate(DateTime.UtcNow))
            throw new DomainException("Báo giá đã quá ngày hiệu lực, vui lòng gia hạn hoặc nhân bản báo giá mới.");

        quote.TransitionTo(status, user.CanViewAll, user.UserId, user.FullName, settings.QuoteApprovalDiscountThreshold);
        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task<QuoteDetail> SubmitForApprovalAsync(Guid id, CancellationToken ct = default)
    {
        var quote = await Visible().Include(x => x.Customer).FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("báo giá", id);

        if (BusinessTime.ToVietnamDate(quote.ValidUntil) < BusinessTime.ToVietnamDate(DateTime.UtcNow))
            throw new DomainException("Báo giá đã quá ngày hiệu lực, vui lòng gia hạn trước khi gửi duyệt.");

        quote.TransitionTo(QuoteStatus.PendingApproval, user.CanViewAll, user.UserId, user.FullName, settings.QuoteApprovalDiscountThreshold);
        await db.SaveChangesAsync(ct);

        if (realtime is not null)
        {
            await realtime.NotifyRoleAsync(Roles.Admin, "QuoteApprovalRequested", new { quote.Id, quote.Code, customer = quote.Customer.Name }, ct);
            await realtime.NotifyRoleAsync(Roles.Manager, "QuoteApprovalRequested", new { quote.Id, quote.Code, customer = quote.Customer.Name }, ct);
            await NotifyQuoteStakeholdersAsync(quote.Customer.OwnerId, "quote-approval", quote.Id, quote.Code, ct);
        }

        return await GetByIdAsync(id, ct);
    }

    public async Task<QuoteDetail> ApproveAsync(Guid id, QuoteApprovalDecisionRequest request, CancellationToken ct = default)
    {
        if (!user.CanViewAll)
            throw new ForbiddenException("Chỉ Quản lý hoặc Quản trị viên mới có quyền phê duyệt báo giá.");

        var quote = await Visible().Include(x => x.Customer).FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("báo giá", id);

        db.SetOriginalRowVersion(quote, request.RowVersion, required: false);
        quote.Approve(user.UserId ?? string.Empty, user.FullName ?? "Quản lý", request.Note);
        await db.SaveChangesAsync(ct);

        await NotifyQuoteStakeholdersAsync(quote.Customer.OwnerId, "quote-approved", quote.Id, quote.Code, ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task<QuoteDetail> RejectApprovalAsync(Guid id, QuoteApprovalDecisionRequest request, CancellationToken ct = default)
    {
        if (!user.CanViewAll)
            throw new ForbiddenException("Chỉ Quản lý hoặc Quản trị viên mới có quyền từ chối phê duyệt báo giá.");

        var quote = await Visible().Include(x => x.Customer).FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("báo giá", id);

        db.SetOriginalRowVersion(quote, request.RowVersion, required: false);
        quote.RejectApproval(user.UserId ?? string.Empty, user.FullName ?? "Quản lý", request.Note ?? string.Empty);
        await db.SaveChangesAsync(ct);

        await NotifyQuoteStakeholdersAsync(quote.Customer.OwnerId, "quote-rejected", quote.Id, quote.Code, ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task<QuoteDetail> CloneAsync(Guid id, CancellationToken ct = default)
    {
        var source = await Visible().Include(x => x.Items)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("báo giá", id);

        var items = source.Items.OrderBy(i => i.CreatedAt).Select(i => new QuoteItem
        {
            ProductId = i.ProductId,
            Description = i.Description,
            Quantity = i.Quantity,
            UnitPrice = i.UnitPrice,
            DiscountPercent = i.DiscountPercent
        }).ToList();

        var productIds = items.Where(i => i.ProductId.HasValue).Select(i => i.ProductId!.Value).Distinct().ToList();
        var catalogPrices = productIds.Count == 0
            ? new Dictionary<Guid, decimal>()
            : await db.Products.Where(p => productIds.Contains(p.Id))
                .ToDictionaryAsync(p => p.Id, p => p.UnitPrice, ct);

        var clone = new Quote
        {
            Code = CodeGenerator.New("BG"),
            CustomerId = source.CustomerId,
            OpportunityId = source.OpportunityId,
            Status = QuoteStatus.Draft,
            IssueDate = DateTime.UtcNow,
            ValidUntil = BusinessTime.TodayStartUtc().AddDays(30),
            TaxPercent = source.TaxPercent,
            Notes = source.Notes,
            Items = items
        };
        clone.ApplyTotals(items, settings.QuoteApprovalDiscountThreshold, settings.QuoteApprovalAmountThreshold, catalogPrices);

        db.Quotes.Add(clone);
        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(clone.Id, ct);
    }

    public async Task<(byte[] PdfBytes, string FileName)> ExportPdfAsync(Guid id, CancellationToken ct = default)
    {
        if (pdfGenerator is null)
            throw new DomainException("Dịch vụ xuất PDF báo giá chưa được kích hoạt.");
        var detail = await GetByIdAsync(id, ct);
        return (pdfGenerator.Generate(detail), $"BaoGia-{detail.Code}.pdf");
    }

    public async Task SendToCustomerEmailAsync(Guid id, SendQuoteEmailRequest request, CancellationToken ct = default)
    {
        var quote = await Visible().Include(x => x.Customer).Include(x => x.Items)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("báo giá", id);

        if (quote.Status is QuoteStatus.Expired or QuoteStatus.Rejected)
            throw new DomainException("Không thể gửi email cho báo giá đã hết hạn hoặc bị khách hàng từ chối.");

        if (quote.Status is not (QuoteStatus.Draft or QuoteStatus.Sent))
            throw new DomainException("Chỉ có thể gửi email cho báo giá ở trạng thái Nháp hoặc Đã gửi.");

        if (BusinessTime.ToVietnamDate(quote.ValidUntil) < BusinessTime.ToVietnamDate(DateTime.UtcNow))
            throw new DomainException("Báo giá đã quá ngày hiệu lực, vui lòng gia hạn trước khi gửi email.");

        if (quote.RequiresApproval && quote.ApprovalStatus != QuoteApprovalStatus.Approved && !user.CanViewAll)
            throw new DomainException("Báo giá cần được Quản lý phê duyệt trước khi gửi email cho khách hàng.");

        if (!emailSender.IsConfigured)
            throw new DomainException("Hệ thống chưa cấu hình máy chủ SMTP nên chưa thể gửi email báo giá.");

        var toEmail = string.IsNullOrWhiteSpace(request.RecipientEmail) ? quote.Customer.Email : request.RecipientEmail.Trim();
        if (string.IsNullOrWhiteSpace(toEmail))
            throw new DomainException("Khách hàng chưa có địa chỉ email. Vui lòng nhập email người nhận.");

        var rows = new StringBuilder();
        foreach (var it in quote.Items.OrderBy(i => i.CreatedAt))
        {
            rows.Append($"""
                <tr>
                  <td style="padding:8px;border:1px solid #e2e8f0">{WebUtility.HtmlEncode(it.Description)}</td>
                  <td style="padding:8px;border:1px solid #e2e8f0;text-align:right">{BusinessTime.FormatNumber(it.Quantity)}</td>
                  <td style="padding:8px;border:1px solid #e2e8f0;text-align:right">{BusinessTime.FormatMoney(it.UnitPrice)}</td>
                  <td style="padding:8px;border:1px solid #e2e8f0;text-align:right">{BusinessTime.FormatPercent(it.DiscountPercent)}</td>
                  <td style="padding:8px;border:1px solid #e2e8f0;text-align:right"><strong>{BusinessTime.FormatMoney(it.LineTotal)}</strong></td>
                </tr>
                """);
        }

        var extra = string.IsNullOrWhiteSpace(request.CustomMessage)
            ? ""
            : $"<p>{WebUtility.HtmlEncode(request.CustomMessage.Trim())}</p>";

        var html = $"""
            <div style="font-family:'Be Vietnam Pro','Segoe UI',Arial,sans-serif;color:#0f172a;line-height:1.6">
              <h2 style="color:#0f766e">Báo giá {WebUtility.HtmlEncode(quote.Code)} — NovaCRM</h2>
              <p>Kính gửi <strong>{WebUtility.HtmlEncode(quote.Customer.Name)}</strong>,</p>
              {extra}
              <p>Ngày lập: {BusinessTime.FormatDate(quote.IssueDate)}, hiệu lực đến: <strong>{BusinessTime.FormatDate(quote.ValidUntil)}</strong></p>
              <table style="border-collapse:collapse;width:100%;font-size:14px">
                <thead>
                  <tr style="background:#f0fdfa">
                    <th style="padding:8px;border:1px solid #e2e8f0;text-align:left">Hạng mục</th>
                    <th style="padding:8px;border:1px solid #e2e8f0;text-align:right">SL</th>
                    <th style="padding:8px;border:1px solid #e2e8f0;text-align:right">Đơn giá</th>
                    <th style="padding:8px;border:1px solid #e2e8f0;text-align:right">CK</th>
                    <th style="padding:8px;border:1px solid #e2e8f0;text-align:right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody>{rows}</tbody>
              </table>
              <p style="text-align:right;margin-top:12px">
                Tạm tính: <strong>{BusinessTime.FormatMoney(quote.SubTotal)}</strong><br/>
                VAT ({BusinessTime.FormatPercent(quote.TaxPercent)}): <strong>{BusinessTime.FormatMoney(quote.TaxAmount)}</strong><br/>
                <span style="font-size:18px;color:#0f766e">Tổng cộng: <strong>{BusinessTime.FormatMoney(quote.Total)}</strong></span>
              </p>
              {(pdfGenerator is not null ? "<p style=\"font-size:13px;color:#475569\">Đính kèm email là bản PDF chính thức của bảng báo giá này.</p>" : "")}
            </div>
            """;

        IReadOnlyList<EmailAttachment>? attachments = null;
        if (pdfGenerator is not null)
        {
            var pdfBytes = pdfGenerator.Generate(ToDetail(quote));
            attachments = [new EmailAttachment($"BaoGia-{quote.Code}.pdf", pdfBytes, "application/pdf")];
        }

        await emailSender.SendAsync(toEmail, $"[NovaCRM] Báo giá {quote.Code} gửi {quote.Customer.Name}", html, ct, attachments);

        if (quote.Status == QuoteStatus.Draft)
            quote.TransitionTo(QuoteStatus.Sent, user.CanViewAll, user.UserId, user.FullName, settings.QuoteApprovalDiscountThreshold);

        db.AuditLogs.Add(new AuditLog
        {
            UserId = user.UserId,
            UserName = user.FullName ?? "Người dùng",
            Action = "SentEmail",
            EntityType = "Quote",
            EntityId = quote.Id.ToString(),
            EntityCode = quote.Code,
            Summary = $"Gửi email báo giá {quote.Code} tới {toEmail}",
            CreatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var quote = await Visible().Include(x => x.Items).FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("báo giá", id);

        if (quote.Status == QuoteStatus.Accepted)
            throw new ConflictException("Báo giá đã được chấp nhận, không thể xoá.");
        if (await db.Contracts.AnyAsync(c => c.QuoteId == id, ct))
            throw new ConflictException("Báo giá đã có hợp đồng liên kết, không thể xoá.");

        if (quote.Items.Count > 0) db.QuoteItems.RemoveRange(quote.Items);
        var notes = await db.EntityNotes.Where(n => n.EntityType == "Quote" && n.EntityId == id).ToListAsync(ct);
        var attachments = await db.Attachments.Where(a => a.EntityType == "Quote" && a.EntityId == id).ToListAsync(ct);
        if (notes.Count > 0) db.EntityNotes.RemoveRange(notes);
        if (attachments.Count > 0) db.Attachments.RemoveRange(attachments);

        db.Quotes.Remove(quote);
        await db.SaveChangesAsync(ct);
    }

    // ---------- helpers ----------
    private async Task NotifyQuoteStakeholdersAsync(Guid? ownerEmployeeId, string reason, Guid quoteId, string code, CancellationToken ct)
    {
        if (realtime is null) return;
        var payload = new { reason, quoteId, code };
        await realtime.NotifyRoleAsync(Roles.Admin, "NotificationUpdated", payload, ct);
        await realtime.NotifyRoleAsync(Roles.Manager, "NotificationUpdated", payload, ct);
        if (ownerEmployeeId is { } empId)
        {
            var ownerUserId = await db.Employees
                .Where(e => e.Id == empId && e.IsActive && e.UserId != null)
                .Select(e => e.UserId!)
                .FirstOrDefaultAsync(ct);
            if (!string.IsNullOrEmpty(ownerUserId))
                await realtime.NotifyUserAsync(ownerUserId, "NotificationUpdated", payload, ct);
        }
    }

    private async Task ValidateLinksAsync(QuoteRequest r, CancellationToken ct)
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        if (!await db.Customers.AnyAsync(c => c.Id == r.CustomerId && (all || c.OwnerId == emp), ct))
            throw new NotFoundException("khách hàng", r.CustomerId);

        if (BusinessTime.ToVietnamDate(r.ValidUntil) < BusinessTime.ToVietnamDate(r.IssueDate ?? DateTime.UtcNow))
            throw new DomainException("Ngày hết hạn báo giá phải sau hoặc bằng ngày lập.");

        if (r.OpportunityId is { } oppId &&
            !await db.Opportunities.AnyAsync(o => o.Id == oppId && o.CustomerId == r.CustomerId, ct))
            throw new DomainException("Cơ hội bán hàng không tồn tại hoặc không thuộc khách hàng đã chọn.");
    }

    private async Task<(List<QuoteItem> Items, Dictionary<Guid, decimal> CatalogPrices)> BuildItemsAsync(List<QuoteItemRequest> requests, CancellationToken ct)
    {
        var productIds = requests.Where(i => i.ProductId.HasValue).Select(i => i.ProductId!.Value).Distinct().ToList();
        var products = await db.Products.Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);
        var catalogPrices = products.ToDictionary(kv => kv.Key, kv => kv.Value.UnitPrice);

        var items = new List<QuoteItem>();
        foreach (var r in requests)
        {
            Product? product = null;
            if (r.ProductId is { } pid)
            {
                if (!products.TryGetValue(pid, out product))
                    throw new NotFoundException("sản phẩm", pid);
                if (!product.IsActive)
                    throw new DomainException($"Sản phẩm '{product.Name}' đã ngừng kinh doanh, không thể thêm vào báo giá.");
            }

            var description = string.IsNullOrWhiteSpace(r.Description) ? product?.Name : r.Description.Trim();
            if (string.IsNullOrWhiteSpace(description))
                throw new DomainException("Mỗi dòng hàng cần có mô tả hoặc chọn sản phẩm.");

            var price = r.UnitPrice ?? product?.UnitPrice
                ?? throw new DomainException($"Dòng hàng '{description}' chưa có đơn giá.");

            items.Add(new QuoteItem
            {
                ProductId = r.ProductId,
                Description = description,
                Quantity = r.Quantity,
                UnitPrice = price,
                DiscountPercent = r.DiscountPercent
            });
        }
        return (items, catalogPrices);
    }

    private static void ApplyHeader(Quote q, QuoteRequest r, bool isCreate)
    {
        q.CustomerId = r.CustomerId;
        q.OpportunityId = r.OpportunityId;
        if (r.IssueDate.HasValue)
            q.IssueDate = BusinessTime.NormalizeToUtc(r.IssueDate.Value);
        else if (isCreate)
            q.IssueDate = DateTime.UtcNow;
        q.ValidUntil = BusinessTime.NormalizeToUtc(r.ValidUntil);
        q.TaxPercent = r.TaxPercent;
        q.Notes = string.IsNullOrWhiteSpace(r.Notes) ? null : r.Notes.Trim();
    }

    private static QuoteDetail ToDetail(Quote q) => new(
        q.Id, q.Code, q.CustomerId, q.Customer.Name, q.OpportunityId, q.Status, q.IssueDate, q.ValidUntil,
        q.TaxPercent, q.SubTotal, q.TaxAmount, q.Total, q.Notes, q.CreatedAt,
        q.Items.OrderBy(i => i.CreatedAt)
            .Select(i => new QuoteItemDto(i.Id, i.ProductId, i.Description, i.Quantity, i.UnitPrice, i.DiscountPercent, i.LineTotal))
            .ToList(),
        q.MaxDiscountPercent, q.RequiresApproval, q.ApprovalStatus,
        q.ApprovedByName, q.ApprovedAt, q.ApprovalNote, q.Customer.Email,
        q.RowVersion.ToRowVersionString());
}
