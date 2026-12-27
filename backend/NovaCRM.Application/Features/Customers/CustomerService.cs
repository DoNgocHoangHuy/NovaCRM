using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using NovaCRM.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Customers;

public class CustomerService(IApplicationDbContext db, ICurrentUser user) : ICustomerService
{
    /// <summary>Sales chỉ thấy khách hàng do mình phụ trách.</summary>
    private IQueryable<Customer> Visible()
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        return db.Customers.Where(c => all || c.OwnerId == emp);
    }

    public async Task<PagedResult<CustomerListItem>> GetPagedAsync(CustomerQuery query, CancellationToken ct = default)
    {
        var q = Visible();

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var norm = VietnameseText.Normalize(query.Search);
            q = q.Where(c => c.SearchText.Contains(norm));
        }
        if (query.Status is { } status) q = q.Where(c => c.Status == status);
        if (query.Type is { } type) q = q.Where(c => c.Type == type);
        if (query.Source is { } source) q = q.Where(c => c.Source == source);
        if (query.OwnerId is { } ownerId && user.CanViewAll) q = q.Where(c => c.OwnerId == ownerId);

        var ordered = (query.SortBy?.ToLowerInvariant()) switch
        {
            "name" => query.IsAsc ? q.OrderBy(c => c.Name) : q.OrderByDescending(c => c.Name),
            "code" => query.IsAsc ? q.OrderBy(c => c.Code) : q.OrderByDescending(c => c.Code),
            "status" => query.IsAsc ? q.OrderBy(c => c.Status) : q.OrderByDescending(c => c.Status),
            "industry" => query.IsAsc ? q.OrderBy(c => c.Industry) : q.OrderByDescending(c => c.Industry),
            "source" => query.IsAsc ? q.OrderBy(c => c.Source) : q.OrderByDescending(c => c.Source),
            _ => query.IsAsc ? q.OrderBy(c => c.CreatedAt) : q.OrderByDescending(c => c.CreatedAt)
        };

        return await ordered
            .Select(c => new CustomerListItem(
                c.Id, c.Code, c.Name, c.Type, c.Email, c.Phone, c.Industry, c.Status, c.Source,
                c.OwnerId, c.Owner != null ? c.Owner.FullName : null, c.CreatedAt))
            .ToPagedAsync(query.Page, query.PageSize, ct);
    }

    public async Task<CustomerDetail> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        var c = await Visible()
            .Include(x => x.Owner)
            .Include(x => x.Contacts)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("khách hàng", id);

        var oppCount = await db.Opportunities.CountAsync(o => o.CustomerId == id, ct);
        var won = await db.Opportunities
            .Where(o => o.CustomerId == id && o.Stage == OpportunityStage.Won)
            .SumAsync(o => (decimal?)o.Amount, ct) ?? 0m;

        return ToDetail(c, oppCount, won);
    }

    public async Task<CustomerOverview> GetOverviewAsync(Guid id, CancellationToken ct = default)
    {
        var detail = await GetByIdAsync(id, ct);
        var now = DateTime.UtcNow;

        var opps = await db.Opportunities
            .Where(o => o.CustomerId == id)
            .OrderByDescending(o => o.CreatedAt)
            .Take(20)
            .Select(o => new { o.Id, o.Code, o.Title, o.Stage, o.Amount, o.Probability, o.ExpectedCloseDate, o.CreatedAt, OwnerName = o.Owner != null ? o.Owner.FullName : null })
            .ToListAsync(ct);

        var quotes = await db.Quotes
            .Where(q => q.CustomerId == id)
            .OrderByDescending(q => q.CreatedAt)
            .Take(20)
            .Select(q => new { q.Id, q.Code, q.Status, q.IssueDate, q.ValidUntil, q.Total, q.CreatedAt })
            .ToListAsync(ct);

        var contracts = await db.Contracts
            .Where(c => c.CustomerId == id)
            .OrderByDescending(c => c.CreatedAt)
            .Take(20)
            .Select(c => new { c.Id, c.Code, c.Title, c.Status, c.Value, c.StartDate, c.EndDate, c.CreatedAt })
            .ToListAsync(ct);

        var activities = await db.Activities
            .Where(a => a.CustomerId == id)
            .OrderByDescending(a => a.DueDate)
            .Take(25)
            .Select(a => new { a.Id, a.Type, a.Subject, a.DueDate, a.Status, a.Priority, a.CreatedAt, AssignedName = a.AssignedTo != null ? a.AssignedTo.FullName : null })
            .ToListAsync(ct);

        var notes = await db.EntityNotes
            .Where(n => n.EntityType == "Customer" && n.EntityId == id)
            .OrderByDescending(n => n.CreatedAt)
            .Take(25)
            .Select(n => new { n.Id, n.Content, n.AuthorName, n.IsPinned, n.CreatedAt })
            .ToListAsync(ct);

        // Dòng thời gian hợp nhất 360°
        var timeline = new List<TimelineEventDto>();
        foreach (var n in notes)
            timeline.Add(new TimelineEventDto($"note-{n.Id}", "Note", n.IsPinned ? "Ghi chú (Đã ghim)" : "Ghi chú nội bộ", n.Content, n.AuthorName, "Note", n.CreatedAt, null));
        foreach (var a in activities)
            timeline.Add(new TimelineEventDto($"act-{a.Id}", "Activity", a.Subject, $"{ActivityTypeVi(a.Type)}, hạn {BusinessTime.FormatDateTime(a.DueDate)}", a.AssignedName, a.Status.ToString(), a.DueDate, $"/activities?open={a.Id}"));
        foreach (var o in opps)
            timeline.Add(new TimelineEventDto($"opp-{o.Id}", "Opportunity", $"Cơ hội: {o.Title}", $"{o.Code}, {BusinessTime.FormatMoney(o.Amount)}", o.OwnerName, o.Stage.ToString(), o.CreatedAt, $"/pipeline?open={o.Id}"));
        foreach (var q in quotes)
            timeline.Add(new TimelineEventDto($"quo-{q.Id}", "Quote", $"Báo giá {q.Code}", $"Tổng {BusinessTime.FormatMoney(q.Total)}, hiệu lực đến {BusinessTime.FormatDate(q.ValidUntil)}", null, q.Status.ToString(), q.CreatedAt, $"/quotes?open={q.Id}"));
        foreach (var c in contracts)
            timeline.Add(new TimelineEventDto($"con-{c.Id}", "Contract", $"Hợp đồng: {c.Title}", $"{c.Code}, {BusinessTime.FormatMoney(c.Value)}", null, c.Status.ToString(), c.CreatedAt, $"/contracts?open={c.Id}"));

        var orderedTimeline = timeline.OrderByDescending(t => t.Timestamp).Take(40).ToList();

        return new CustomerOverview(
            detail,
            opps.Select(o => new CustomerOppSummary(o.Id, o.Code, o.Title, o.Stage, o.Amount, o.Probability, o.ExpectedCloseDate)).ToList(),
            quotes.Select(q => new CustomerQuoteSummary(q.Id, q.Code, q.Status, q.IssueDate, q.ValidUntil, q.Total)).ToList(),
            contracts.Select(c => new CustomerContractSummary(c.Id, c.Code, c.Title, c.Status, c.Value, c.StartDate, c.EndDate)).ToList(),
            activities.Select(a => new CustomerActivitySummary(a.Id, a.Type, a.Subject, a.DueDate, a.Status, a.Priority, a.Status == ActivityStatus.Planned && a.DueDate < now)).ToList(),
            orderedTimeline);
    }

    public async Task<TransferCustomersResult> TransferAsync(TransferCustomersRequest request, CancellationToken ct = default)
    {
        if (request.FromEmployeeId == request.ToEmployeeId)
            throw new DomainException("Nhân viên chuyển giao và nhân viên nhận phải khác nhau.");

        var fromEmp = await db.Employees.FirstOrDefaultAsync(e => e.Id == request.FromEmployeeId, ct)
            ?? throw new NotFoundException("nhân viên chuyển giao", request.FromEmployeeId);
        var toEmp = await db.Employees.FirstOrDefaultAsync(e => e.Id == request.ToEmployeeId && e.IsActive, ct)
            ?? throw new NotFoundException("nhân viên nhận bàn giao", request.ToEmployeeId);

        var customers = await db.Customers.Where(c => c.OwnerId == request.FromEmployeeId).ToListAsync(ct);
        foreach (var c in customers) c.OwnerId = toEmp.Id;

        var oppsCount = 0;
        if (request.IncludeOpenOpportunities)
        {
            var opps = await db.Opportunities
                .Where(o => o.OwnerId == request.FromEmployeeId && o.Stage != OpportunityStage.Won && o.Stage != OpportunityStage.Lost)
                .ToListAsync(ct);
            foreach (var o in opps) o.OwnerId = toEmp.Id;
            oppsCount = opps.Count;
        }

        var actsCount = 0;
        if (request.IncludePlannedActivities)
        {
            var acts = await db.Activities
                .Where(a => a.AssignedToId == request.FromEmployeeId && a.Status == ActivityStatus.Planned)
                .ToListAsync(ct);
            foreach (var a in acts) a.AssignedToId = toEmp.Id;
            actsCount = acts.Count;
        }

        db.AuditLogs.Add(new AuditLog
        {
            UserId = user.UserId,
            UserName = user.FullName ?? "Quản lý",
            Action = "Transferred",
            EntityType = "Customer",
            EntityId = fromEmp.Id.ToString(),
            EntityCode = fromEmp.Code,
            Summary = $"Chuyển giao {customers.Count} KH, {oppsCount} cơ hội mở, {actsCount} lịch từ {fromEmp.FullName} → {toEmp.FullName}",
            CreatedAt = DateTime.UtcNow
        });

        await db.SaveChangesAsync(ct);
        return new TransferCustomersResult(customers.Count, oppsCount, actsCount);
    }

    public async Task<ImportCustomersResult> ImportAsync(ImportCustomersRequest request, CancellationToken ct = default)
    {
        // Đẩy kiểm tra trùng xuống SQL: chỉ truy vấn các email / mã số thuế thực sự có mặt trong file CSV thay vì tải toàn bộ bảng lên RAM.
        var candidateEmails = request.Items
            .Select(r => Clean(r.Email))
            .Where(e => e is not null)
            .Select(e => e!)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var candidateTaxCodes = request.Items
            .Select(r => Clean(r.TaxCode))
            .Where(t => t is not null)
            .Select(t => t!)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var existingEmails = new HashSet<string>(
            candidateEmails.Count == 0
                ? []
                : await db.Customers.Where(c => c.Email != null && candidateEmails.Contains(c.Email)).Select(c => c.Email!).ToListAsync(ct),
            StringComparer.OrdinalIgnoreCase);

        var existingTaxCodes = new HashSet<string>(
            candidateTaxCodes.Count == 0
                ? []
                : await db.Customers.Where(c => c.TaxCode != null && candidateTaxCodes.Contains(c.TaxCode)).Select(c => c.TaxCode!).ToListAsync(ct),
            StringComparer.OrdinalIgnoreCase);

        var candidateOwnerIds = user.CanViewAll
            ? request.Items.Where(r => r.OwnerId.HasValue).Select(r => r.OwnerId!.Value).Distinct().ToList()
            : [];
        var validOwnerIds = candidateOwnerIds.Count == 0
            ? new HashSet<Guid>()
            : (await db.Employees.Where(e => candidateOwnerIds.Contains(e.Id) && e.IsActive).Select(e => e.Id).ToListAsync(ct)).ToHashSet();

        var defaultOwner = user.EmployeeId;
        var errors = new List<string>();
        var usedBatchCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var toAdd = new List<Customer>();

        for (var i = 0; i < request.Items.Count; i++)
        {
            var row = request.Items[i];
            var lineNo = i + 2;
            if (string.IsNullOrWhiteSpace(row.Name))
            {
                errors.Add($"Dòng {lineNo}: Thiếu tên khách hàng.");
                continue;
            }

            if (user.CanViewAll && row.OwnerId is { } requestedOwnerId && !validOwnerIds.Contains(requestedOwnerId))
            {
                errors.Add($"Dòng {lineNo} ({row.Name.Trim()}): Nhân viên phụ trách không tồn tại hoặc đã ngừng hoạt động.");
                continue;
            }

            var email = Clean(row.Email);
            if (email is not null && !existingEmails.Add(email))
            {
                errors.Add($"Dòng {lineNo} ({row.Name.Trim()}): Email '{email}' đã tồn tại.");
                continue;
            }

            var tax = Clean(row.TaxCode);
            if (tax is not null && !existingTaxCodes.Add(tax))
            {
                errors.Add($"Dòng {lineNo} ({row.Name.Trim()}): Mã số thuế '{tax}' đã tồn tại.");
                continue;
            }

            string code;
            do { code = CodeGenerator.New("KH"); } while (!usedBatchCodes.Add(code));
            var customer = new Customer { Code = code };
            Apply(customer, row);
            customer.OwnerId = user.CanViewAll && row.OwnerId is { } oid ? oid : defaultOwner;
            toAdd.Add(customer);
        }

        if (toAdd.Count > 0)
        {
            db.Customers.AddRange(toAdd);
            db.AuditLogs.Add(new AuditLog
            {
                UserId = user.UserId,
                UserName = user.FullName ?? "Người dùng",
                Action = "Imported",
                EntityType = "Customer",
                Summary = $"Nhập hàng loạt {toAdd.Count} khách hàng từ CSV (bỏ qua {errors.Count})",
                CreatedAt = DateTime.UtcNow
            });
            await db.SaveChangesAsync(ct);
        }

        return new ImportCustomersResult(toAdd.Count, errors.Count, errors);
    }

    public async Task<CustomerDetail> CreateAsync(CustomerRequest request, CancellationToken ct = default)
    {
        await EnsureNoDuplicateAsync(request, null, ct);

        var customer = new Customer { Code = CodeGenerator.New("KH") };
        Apply(customer, request);
        customer.OwnerId = await ResolveOwnerAsync(request.OwnerId, null, ct);

        db.Customers.Add(customer);
        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(customer.Id, ct);
    }

    public async Task<CustomerDetail> UpdateAsync(Guid id, CustomerRequest request, CancellationToken ct = default)
    {
        var customer = await Visible().FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("khách hàng", id);

        db.SetOriginalRowVersion(customer, request.RowVersion);
        await EnsureNoDuplicateAsync(request, id, ct);
        Apply(customer, request);
        customer.OwnerId = await ResolveOwnerAsync(request.OwnerId, customer.OwnerId, ct);

        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var customer = await Visible().FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("khách hàng", id);

        if (await db.Contracts.AnyAsync(x => x.CustomerId == id && x.Status == ContractStatus.Active, ct))
            throw new ConflictException("Khách hàng đang có hợp đồng hiệu lực, không thể xoá.");

        await CascadeSoftDeleteCustomersAsync([id], ct);
        db.Customers.Remove(customer);
        await db.SaveChangesAsync(ct);
    }

    public async Task<BulkActionResult> BulkDeleteAsync(BulkIdsRequest request, CancellationToken ct = default)
    {
        var ids = request.Ids.Distinct().ToList();
        var customers = await Visible().Where(c => ids.Contains(c.Id)).ToListAsync(ct);
        var activeContractCustomerIds = (await db.Contracts
            .Where(c => ids.Contains(c.CustomerId) && c.Status == ContractStatus.Active)
            .Select(c => c.CustomerId)
            .Distinct()
            .ToListAsync(ct)).ToHashSet();

        var errors = new List<string>();
        var deletable = new List<Customer>();
        foreach (var c in customers)
        {
            if (activeContractCustomerIds.Contains(c.Id))
            {
                errors.Add($"{c.Name} ({c.Code}): đang có hợp đồng hiệu lực.");
                continue;
            }
            deletable.Add(c);
        }

        if (deletable.Count > 0)
        {
            var deletableIds = deletable.Select(c => c.Id).ToList();
            await CascadeSoftDeleteCustomersAsync(deletableIds, ct);
            db.Customers.RemoveRange(deletable);
            await db.SaveChangesAsync(ct);
        }
        return new BulkActionResult(deletable.Count, ids.Count - deletable.Count, errors);
    }

    /// <summary>Xoá mềm đồng bộ các bản ghi con gắn với khách hàng để tránh dữ liệu mồ côi.</summary>
    private async Task CascadeSoftDeleteCustomersAsync(List<Guid> customerIds, CancellationToken ct)
    {
        var contacts = await db.Contacts.Where(x => customerIds.Contains(x.CustomerId)).ToListAsync(ct);
        var opps = await db.Opportunities.Where(x => customerIds.Contains(x.CustomerId)).ToListAsync(ct);
        var oppIds = opps.Select(x => x.Id).ToList();
        var quotes = await db.Quotes.Where(x => customerIds.Contains(x.CustomerId)).ToListAsync(ct);
        var quoteIds = quotes.Select(x => x.Id).ToList();
        var quoteItems = quoteIds.Count == 0
            ? []
            : await db.QuoteItems.Where(x => quoteIds.Contains(x.QuoteId)).ToListAsync(ct);
        var contracts = await db.Contracts.Where(x => customerIds.Contains(x.CustomerId)).ToListAsync(ct);
        var contractIds = contracts.Select(x => x.Id).ToList();
        var payments = contractIds.Count == 0
            ? []
            : await db.ContractPayments.Where(x => contractIds.Contains(x.ContractId)).ToListAsync(ct);
        var activities = await db.Activities
            .Where(x => (x.CustomerId != null && customerIds.Contains(x.CustomerId.Value))
                     || (x.OpportunityId != null && oppIds.Contains(x.OpportunityId.Value)))
            .ToListAsync(ct);
        var notes = await db.EntityNotes
            .Where(x => (x.EntityType == "Customer" && customerIds.Contains(x.EntityId))
                     || (x.EntityType == "Opportunity" && oppIds.Contains(x.EntityId))
                     || (x.EntityType == "Contract" && contractIds.Contains(x.EntityId))
                     || (x.EntityType == "Quote" && quoteIds.Contains(x.EntityId)))
            .ToListAsync(ct);
        var attachments = await db.Attachments
            .Where(x => (x.EntityType == "Customer" && customerIds.Contains(x.EntityId))
                     || (x.EntityType == "Opportunity" && oppIds.Contains(x.EntityId))
                     || (x.EntityType == "Contract" && contractIds.Contains(x.EntityId))
                     || (x.EntityType == "Quote" && quoteIds.Contains(x.EntityId)))
            .ToListAsync(ct);

        if (contacts.Count > 0) db.Contacts.RemoveRange(contacts);
        if (opps.Count > 0) db.Opportunities.RemoveRange(opps);
        if (quoteItems.Count > 0) db.QuoteItems.RemoveRange(quoteItems);
        if (quotes.Count > 0) db.Quotes.RemoveRange(quotes);
        if (payments.Count > 0) db.ContractPayments.RemoveRange(payments);
        if (contracts.Count > 0) db.Contracts.RemoveRange(contracts);
        if (activities.Count > 0) db.Activities.RemoveRange(activities);
        if (notes.Count > 0) db.EntityNotes.RemoveRange(notes);
        if (attachments.Count > 0) db.Attachments.RemoveRange(attachments);
    }

    public async Task<BulkActionResult> BulkChangeStatusAsync(BulkCustomerStatusRequest request, CancellationToken ct = default)
    {
        var ids = request.Ids.Distinct().ToList();
        var customers = await Visible().Where(c => ids.Contains(c.Id)).ToListAsync(ct);
        foreach (var c in customers) c.Status = request.Status;
        if (customers.Count > 0) await db.SaveChangesAsync(ct);
        return new BulkActionResult(customers.Count, ids.Count - customers.Count, []);
    }

    // ---------- Contacts ----------
    public async Task<ContactDto> AddContactAsync(Guid customerId, ContactRequest request, CancellationToken ct = default)
    {
        await EnsureVisibleAsync(customerId, ct);

        if (request.IsPrimary) await ClearPrimaryAsync(customerId, null, ct);

        var contact = new Contact { CustomerId = customerId };
        ApplyContact(contact, request);
        db.Contacts.Add(contact);
        await db.SaveChangesAsync(ct);
        return ToDto(contact);
    }

    public async Task<ContactDto> UpdateContactAsync(Guid customerId, Guid contactId, ContactRequest request, CancellationToken ct = default)
    {
        await EnsureVisibleAsync(customerId, ct);
        var contact = await db.Contacts.FirstOrDefaultAsync(x => x.Id == contactId && x.CustomerId == customerId, ct)
            ?? throw new NotFoundException("người liên hệ", contactId);

        if (request.IsPrimary) await ClearPrimaryAsync(customerId, contactId, ct);
        ApplyContact(contact, request);
        await db.SaveChangesAsync(ct);
        return ToDto(contact);
    }

    public async Task DeleteContactAsync(Guid customerId, Guid contactId, CancellationToken ct = default)
    {
        await EnsureVisibleAsync(customerId, ct);
        var contact = await db.Contacts.FirstOrDefaultAsync(x => x.Id == contactId && x.CustomerId == customerId, ct)
            ?? throw new NotFoundException("người liên hệ", contactId);
        db.Contacts.Remove(contact);
        await db.SaveChangesAsync(ct);
    }

    // ---------- helpers ----------
    private async Task EnsureVisibleAsync(Guid customerId, CancellationToken ct)
    {
        if (!await Visible().AnyAsync(c => c.Id == customerId, ct))
            throw new NotFoundException("khách hàng", customerId);
    }

    private async Task ClearPrimaryAsync(Guid customerId, Guid? exceptId, CancellationToken ct)
    {
        var others = await db.Contacts
            .Where(c => c.CustomerId == customerId && c.IsPrimary && c.Id != exceptId)
            .ToListAsync(ct);
        foreach (var o in others) o.IsPrimary = false;
    }

    private async Task EnsureNoDuplicateAsync(CustomerRequest r, Guid? excludeId, CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(r.Email))
        {
            var email = r.Email.Trim();
            if (await db.Customers.AnyAsync(c => c.Email == email && c.Id != excludeId, ct))
                throw new ConflictException($"Email '{email}' đã tồn tại trong hệ thống.");
        }
        if (!string.IsNullOrWhiteSpace(r.TaxCode))
        {
            var tax = r.TaxCode.Trim();
            if (await db.Customers.AnyAsync(c => c.TaxCode == tax && c.Id != excludeId, ct))
                throw new ConflictException($"Mã số thuế '{tax}' đã tồn tại trong hệ thống.");
        }
    }

    private async Task<Guid?> ResolveOwnerAsync(Guid? requested, Guid? current, CancellationToken ct)
    {
        if (!user.CanViewAll) return current ?? user.EmployeeId;

        var ownerId = requested ?? current ?? user.EmployeeId;
        if (ownerId is { } id && !await db.Employees.AnyAsync(e => e.Id == id && e.IsActive, ct))
            throw new NotFoundException("nhân viên", id);
        return ownerId;
    }

    private static string ActivityTypeVi(ActivityType type) => type switch
    {
        ActivityType.Call => "Gọi điện",
        ActivityType.Email => "Email",
        ActivityType.Meeting => "Họp",
        ActivityType.Visit => "Thăm khách",
        ActivityType.Task => "Công việc",
        _ => type.ToString()
    };

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    private static void Apply(Customer c, CustomerRequest r)
    {
        c.Name = r.Name.Trim();
        c.Type = r.Type;
        c.Email = Clean(r.Email);
        c.Phone = Clean(r.Phone);
        c.Website = Clean(r.Website);
        c.TaxCode = Clean(r.TaxCode);
        c.Address = Clean(r.Address);
        c.City = Clean(r.City);
        c.Industry = Clean(r.Industry);
        c.Source = r.Source;
        c.Status = r.Status;
        c.Notes = Clean(r.Notes);
    }

    private static void ApplyContact(Contact c, ContactRequest r)
    {
        c.FullName = r.FullName.Trim();
        c.Position = Clean(r.Position);
        c.Email = Clean(r.Email);
        c.Phone = Clean(r.Phone);
        c.IsPrimary = r.IsPrimary;
    }

    private static ContactDto ToDto(Contact c) => new(c.Id, c.FullName, c.Position, c.Email, c.Phone, c.IsPrimary);

    private static CustomerDetail ToDetail(Customer c, int oppCount, decimal won) => new(
        c.Id, c.Code, c.Name, c.Type, c.Email, c.Phone, c.Website, c.TaxCode, c.Address, c.City, c.Industry,
        c.Source, c.Status, c.Notes, c.OwnerId, c.Owner?.FullName, c.CreatedAt, oppCount, won,
        c.Contacts.OrderByDescending(x => x.IsPrimary).ThenBy(x => x.FullName).Select(ToDto).ToList(),
        c.RowVersion.ToRowVersionString());
}
