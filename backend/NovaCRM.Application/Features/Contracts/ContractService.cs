using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using NovaCRM.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Contracts;

public class ContractService(IApplicationDbContext db, ICurrentUser user) : IContractService
{
    private IQueryable<Contract> Visible()
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        return db.Contracts.Where(c => all || c.Customer.OwnerId == emp);
    }

    public async Task<PagedResult<ContractListItem>> GetPagedAsync(ContractQuery query, CancellationToken ct = default)
    {
        var q = Visible();
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var norm = VietnameseText.Normalize(query.Search);
            q = q.Where(c => c.SearchText.Contains(norm) || c.Customer.SearchText.Contains(norm));
        }
        if (query.Status is { } status) q = q.Where(c => c.Status == status);
        if (query.CustomerId is { } cid) q = q.Where(c => c.CustomerId == cid);
        if (query.ExpiringInDays is { } days)
        {
            var todayStart = BusinessTime.TodayStartUtc();
            var until = todayStart.AddDays(days + 1);
            q = q.Where(c => c.Status == ContractStatus.Active && c.EndDate != null && c.EndDate >= todayStart && c.EndDate < until);
        }

        var ordered = (query.SortBy?.ToLowerInvariant()) switch
        {
            "code" => query.IsAsc ? q.OrderBy(c => c.Code) : q.OrderByDescending(c => c.Code),
            "title" => query.IsAsc ? q.OrderBy(c => c.Title) : q.OrderByDescending(c => c.Title),
            "customer" => query.IsAsc ? q.OrderBy(c => c.Customer.Name) : q.OrderByDescending(c => c.Customer.Name),
            "status" => query.IsAsc ? q.OrderBy(c => c.Status) : q.OrderByDescending(c => c.Status),
            "value" => query.IsAsc ? q.OrderBy(c => c.Value) : q.OrderByDescending(c => c.Value),
            "enddate" => query.IsAsc ? q.OrderBy(c => c.EndDate) : q.OrderByDescending(c => c.EndDate),
            _ => query.IsAsc ? q.OrderBy(c => c.CreatedAt) : q.OrderByDescending(c => c.CreatedAt)
        };

        var paged = await ordered
            .Select(c => new
            {
                c.Id, c.Code, c.Title, c.CustomerId, CustomerName = c.Customer.Name,
                c.Status, c.Value, c.StartDate, c.EndDate, c.SignedDate
            })
            .ToPagedAsync(query.Page, query.PageSize, ct);

        var ids = paged.Items.Select(x => x.Id).ToList();
        var paidMap = ids.Count == 0
            ? new Dictionary<Guid, decimal>()
            : await db.ContractPayments
                .Where(p => ids.Contains(p.ContractId) && p.Status == PaymentStatus.Paid)
                .GroupBy(p => p.ContractId)
                .Select(g => new { ContractId = g.Key, Paid = g.Sum(x => x.Amount) })
                .ToDictionaryAsync(x => x.ContractId, x => x.Paid, ct);

        var items = paged.Items.Select(c =>
        {
            var paid = paidMap.GetValueOrDefault(c.Id);
            return new ContractListItem(
                c.Id, c.Code, c.Title, c.CustomerId, c.CustomerName,
                c.Status, c.Value, c.StartDate, c.EndDate, c.SignedDate,
                paid, Math.Max(0m, c.Value - paid));
        }).ToList();

        return new PagedResult<ContractListItem>(items, paged.Page, paged.PageSize, paged.TotalCount);
    }

    public async Task<ContractDetail> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        var c = await Visible().Include(x => x.Customer).Include(x => x.Payments)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("hợp đồng", id);
        return ToDetail(c);
    }

    public async Task<ContractDetail> CreateAsync(ContractRequest request, CancellationToken ct = default)
    {
        await ValidateAsync(request, ct);

        var contract = new Contract { Code = CodeGenerator.New("HD"), Status = ContractStatus.Draft };
        Apply(contract, request);
        db.Contracts.Add(contract);
        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(contract.Id, ct);
    }

    public async Task<ContractDetail> CreateFromQuoteAsync(Guid quoteId, CreateContractFromQuoteRequest request, CancellationToken ct = default)
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        var quote = await db.Quotes.Include(q => q.Customer)
            .FirstOrDefaultAsync(q => q.Id == quoteId && (all || q.Customer.OwnerId == emp), ct)
            ?? throw new NotFoundException("báo giá", quoteId);

        if (quote.Status != QuoteStatus.Accepted)
            throw new DomainException("Chỉ có thể tạo hợp đồng từ báo giá đã được khách hàng chấp nhận.");
        if (await db.Contracts.AnyAsync(c => c.QuoteId == quoteId, ct))
            throw new ConflictException("Báo giá này đã được dùng để tạo hợp đồng.");
        if (request.EndDate is { } end && BusinessTime.ToVietnamDate(end) < BusinessTime.ToVietnamDate(request.StartDate))
            throw new DomainException("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");

        var contract = new Contract
        {
            Code = CodeGenerator.New("HD"),
            Title = string.IsNullOrWhiteSpace(request.Title) ? $"Hợp đồng {quote.Customer.Name} ({quote.Code})" : request.Title.Trim(),
            CustomerId = quote.CustomerId,
            OpportunityId = quote.OpportunityId,
            QuoteId = quote.Id,
            Value = quote.Total,
            StartDate = BusinessTime.NormalizeToUtc(request.StartDate),
            EndDate = request.EndDate.HasValue ? BusinessTime.NormalizeToUtc(request.EndDate.Value) : null,
            PaymentTerms = string.IsNullOrWhiteSpace(request.PaymentTerms) ? null : request.PaymentTerms.Trim(),
            Status = ContractStatus.Draft
        };
        db.Contracts.Add(contract);
        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(contract.Id, ct);
    }

    public async Task<ContractDetail> UpdateAsync(Guid id, ContractRequest request, CancellationToken ct = default)
    {
        var contract = await Visible().FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("hợp đồng", id);

        if (contract.Status is ContractStatus.Completed or ContractStatus.Terminated)
            throw new DomainException("Hợp đồng đã kết thúc, không thể chỉnh sửa.");

        if ((contract.Status == ContractStatus.Active || contract.QuoteId.HasValue) && contract.CustomerId != request.CustomerId)
            throw new DomainException("Không thể thay đổi khách hàng của hợp đồng đã kích hoạt hoặc được tạo từ báo giá.");

        db.SetOriginalRowVersion(contract, request.RowVersion);
        await ValidateAsync(request, ct);

        var scheduledPayments = await db.ContractPayments
            .Where(p => p.ContractId == id && p.Status != PaymentStatus.Cancelled)
            .SumAsync(p => (decimal?)p.Amount, ct) ?? 0m;
        if (request.Value < scheduledPayments)
            throw new DomainException($"Giá trị hợp đồng ({BusinessTime.FormatMoney(request.Value)}) không thể nhỏ hơn tổng các đợt thanh toán đã lập ({BusinessTime.FormatMoney(scheduledPayments)}).");

        var preservedSignedDate = contract.Status == ContractStatus.Active ? contract.SignedDate : null;
        Apply(contract, request);
        // Không ghi đè SignedDate khi hợp đồng đang Hiệu lực
        if (preservedSignedDate.HasValue)
            contract.SignedDate = preservedSignedDate;

        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task<ContractDetail> ChangeStatusAsync(Guid id, ContractStatus status, CancellationToken ct = default)
    {
        var contract = await Visible().FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("hợp đồng", id);

        contract.TransitionTo(status);

        if (status == ContractStatus.Active)
        {
            var customer = await db.Customers.FirstAsync(c => c.Id == contract.CustomerId, ct);
            if (customer.Status is CustomerStatus.Lead or CustomerStatus.Prospect)
                customer.Status = CustomerStatus.Customer;

            if (contract.OpportunityId is { } oppId)
            {
                var opp = await db.Opportunities.FirstOrDefaultAsync(o => o.Id == oppId, ct);
                if (opp is not null && opp.Stage is not (OpportunityStage.Won or OpportunityStage.Lost))
                    opp.ChangeStage(OpportunityStage.Won);
            }
        }

        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var contract = await Visible().Include(x => x.Payments).FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("hợp đồng", id);

        if (contract.Status != ContractStatus.Draft)
            throw new ConflictException("Chỉ có thể xoá hợp đồng ở trạng thái Nháp.");

        if (contract.Payments.Count > 0) db.ContractPayments.RemoveRange(contract.Payments);
        var notes = await db.EntityNotes.Where(n => n.EntityType == "Contract" && n.EntityId == id).ToListAsync(ct);
        var attachments = await db.Attachments.Where(a => a.EntityType == "Contract" && a.EntityId == id).ToListAsync(ct);
        if (notes.Count > 0) db.EntityNotes.RemoveRange(notes);
        if (attachments.Count > 0) db.Attachments.RemoveRange(attachments);

        db.Contracts.Remove(contract);
        await db.SaveChangesAsync(ct);
    }

    // ---------- Payment Milestones ----------
    public async Task<IReadOnlyList<ContractPaymentDto>> GetPaymentsAsync(Guid contractId, CancellationToken ct = default)
    {
        await EnsureVisibleAsync(contractId, ct);
        var todayStart = BusinessTime.TodayStartUtc();
        var list = await db.ContractPayments
            .Where(p => p.ContractId == contractId)
            .OrderBy(p => p.DueDate)
            .ToListAsync(ct);
        return list.Select(p => ToPaymentDto(p, todayStart)).ToList();
    }

    public async Task<ContractPaymentDto> AddPaymentAsync(Guid contractId, ContractPaymentRequest request, CancellationToken ct = default)
    {
        var contract = await Visible().FirstOrDefaultAsync(c => c.Id == contractId, ct)
            ?? throw new NotFoundException("hợp đồng", contractId);

        if (contract.Status is ContractStatus.Completed or ContractStatus.Terminated)
            throw new DomainException("Không thể thêm đợt thanh toán cho hợp đồng đã hoàn thành hoặc đã chấm dứt.");

        var existingSum = await db.ContractPayments
            .Where(p => p.ContractId == contractId && p.Status != PaymentStatus.Cancelled)
            .SumAsync(p => (decimal?)p.Amount, ct) ?? 0m;
        if (existingSum + request.Amount > contract.Value)
            throw new DomainException(
                $"Tổng các đợt thanh toán ({BusinessTime.FormatMoney(existingSum + request.Amount)}) không được vượt giá trị hợp đồng ({BusinessTime.FormatMoney(contract.Value)}). Còn lại tối đa {BusinessTime.FormatMoney(Math.Max(0m, contract.Value - existingSum))}.");

        var todayStart = BusinessTime.TodayStartUtc();
        var dueUtc = BusinessTime.NormalizeToUtc(request.DueDate);
        var payment = new ContractPayment
        {
            ContractId = contractId,
            Title = request.Title.Trim(),
            Amount = request.Amount,
            DueDate = dueUtc,
            Status = dueUtc < todayStart ? PaymentStatus.Overdue : PaymentStatus.Pending,
            InvoiceNumber = string.IsNullOrWhiteSpace(request.InvoiceNumber) ? null : request.InvoiceNumber.Trim(),
            PaymentMethod = string.IsNullOrWhiteSpace(request.PaymentMethod) ? null : request.PaymentMethod.Trim(),
            Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim()
        };
        db.ContractPayments.Add(payment);
        await db.SaveChangesAsync(ct);
        return ToPaymentDto(payment, todayStart);
    }

    public async Task<ContractPaymentDto> UpdatePaymentAsync(Guid contractId, Guid paymentId, ContractPaymentRequest request, CancellationToken ct = default)
    {
        var contract = await Visible().FirstOrDefaultAsync(c => c.Id == contractId, ct)
            ?? throw new NotFoundException("hợp đồng", contractId);
        if (contract.Status is ContractStatus.Completed or ContractStatus.Terminated)
            throw new DomainException("Không thể sửa đợt thanh toán của hợp đồng đã hoàn thành hoặc đã chấm dứt.");

        var payment = await db.ContractPayments.FirstOrDefaultAsync(p => p.Id == paymentId && p.ContractId == contractId, ct)
            ?? throw new NotFoundException("đợt thanh toán", paymentId);
        if (payment.Status == PaymentStatus.Paid)
            throw new DomainException("Đợt thanh toán đã thu tiền, không thể chỉnh sửa.");

        db.SetOriginalRowVersion(payment, request.RowVersion, required: false);

        var otherSum = await db.ContractPayments
            .Where(p => p.ContractId == contractId && p.Id != paymentId && p.Status != PaymentStatus.Cancelled)
            .SumAsync(p => (decimal?)p.Amount, ct) ?? 0m;
        if (otherSum + request.Amount > contract.Value)
            throw new DomainException(
                $"Tổng các đợt thanh toán ({BusinessTime.FormatMoney(otherSum + request.Amount)}) không được vượt giá trị hợp đồng ({BusinessTime.FormatMoney(contract.Value)}).");

        var todayStart = BusinessTime.TodayStartUtc();
        var dueUtc = BusinessTime.NormalizeToUtc(request.DueDate);
        payment.Title = request.Title.Trim();
        payment.Amount = request.Amount;
        payment.DueDate = dueUtc;
        if (payment.Status != PaymentStatus.Cancelled)
            payment.Status = dueUtc < todayStart ? PaymentStatus.Overdue : PaymentStatus.Pending;
        payment.InvoiceNumber = string.IsNullOrWhiteSpace(request.InvoiceNumber) ? null : request.InvoiceNumber.Trim();
        payment.PaymentMethod = string.IsNullOrWhiteSpace(request.PaymentMethod) ? null : request.PaymentMethod.Trim();
        payment.Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim();

        await db.SaveChangesAsync(ct);
        return ToPaymentDto(payment, todayStart);
    }

    public async Task<ContractPaymentDto> MarkPaymentPaidAsync(Guid contractId, Guid paymentId, MarkPaymentPaidRequest request, CancellationToken ct = default)
    {
        var contract = await Visible().FirstOrDefaultAsync(c => c.Id == contractId, ct)
            ?? throw new NotFoundException("hợp đồng", contractId);
        if (contract.Status == ContractStatus.Terminated)
            throw new DomainException("Hợp đồng đã chấm dứt, không thể ghi nhận thu tiền.");
        if (contract.Status == ContractStatus.Draft)
            throw new DomainException("Hợp đồng đang ở trạng thái Nháp, hãy kích hoạt hiệu lực trước khi ghi nhận thu tiền.");

        var payment = await db.ContractPayments.FirstOrDefaultAsync(p => p.Id == paymentId && p.ContractId == contractId, ct)
            ?? throw new NotFoundException("đợt thanh toán", paymentId);

        var paidDateUtc = request.PaidDate.HasValue ? BusinessTime.NormalizeToUtc(request.PaidDate.Value) : (DateTime?)null;
        payment.MarkPaid(paidDateUtc, request.PaymentMethod, request.InvoiceNumber);
        await db.SaveChangesAsync(ct);
        return ToPaymentDto(payment, BusinessTime.TodayStartUtc());
    }

    public async Task DeletePaymentAsync(Guid contractId, Guid paymentId, CancellationToken ct = default)
    {
        var contract = await Visible().FirstOrDefaultAsync(c => c.Id == contractId, ct)
            ?? throw new NotFoundException("hợp đồng", contractId);
        if (contract.Status is ContractStatus.Completed or ContractStatus.Terminated)
            throw new DomainException("Không thể xoá đợt thanh toán của hợp đồng đã kết thúc.");

        var payment = await db.ContractPayments.FirstOrDefaultAsync(p => p.Id == paymentId && p.ContractId == contractId, ct)
            ?? throw new NotFoundException("đợt thanh toán", paymentId);
        if (payment.Status == PaymentStatus.Paid)
            throw new ConflictException("Không thể xoá đợt thanh toán đã ghi nhận thu tiền.");

        db.ContractPayments.Remove(payment);
        await db.SaveChangesAsync(ct);
    }

    // ---------- helpers ----------
    private async Task EnsureVisibleAsync(Guid contractId, CancellationToken ct)
    {
        if (!await Visible().AnyAsync(c => c.Id == contractId, ct))
            throw new NotFoundException("hợp đồng", contractId);
    }

    private async Task ValidateAsync(ContractRequest r, CancellationToken ct)
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        if (!await db.Customers.AnyAsync(c => c.Id == r.CustomerId && (all || c.OwnerId == emp), ct))
            throw new NotFoundException("khách hàng", r.CustomerId);

        if (r.EndDate is { } end && BusinessTime.ToVietnamDate(end) < BusinessTime.ToVietnamDate(r.StartDate))
            throw new DomainException("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");

        if (r.OpportunityId is { } oppId &&
            !await db.Opportunities.AnyAsync(o => o.Id == oppId && o.CustomerId == r.CustomerId, ct))
            throw new DomainException("Cơ hội bán hàng không tồn tại hoặc không thuộc khách hàng đã chọn.");
    }

    private static void Apply(Contract c, ContractRequest r)
    {
        c.CustomerId = r.CustomerId;
        c.OpportunityId = r.OpportunityId;
        c.Title = r.Title.Trim();
        c.Value = r.Value;
        c.StartDate = BusinessTime.NormalizeToUtc(r.StartDate);
        c.EndDate = r.EndDate.HasValue ? BusinessTime.NormalizeToUtc(r.EndDate.Value) : null;
        c.SignedDate = r.SignedDate.HasValue ? BusinessTime.NormalizeToUtc(r.SignedDate.Value) : null;
        c.PaymentTerms = string.IsNullOrWhiteSpace(r.PaymentTerms) ? null : r.PaymentTerms.Trim();
        c.Notes = string.IsNullOrWhiteSpace(r.Notes) ? null : r.Notes.Trim();
    }

    private static ContractPaymentDto ToPaymentDto(ContractPayment p, DateTime todayStartUtc)
    {
        var overdue = p.Status == PaymentStatus.Overdue || (p.Status == PaymentStatus.Pending && p.DueDate < todayStartUtc);
        return new ContractPaymentDto(
            p.Id, p.ContractId, p.Title, p.Amount, p.DueDate, p.PaidDate,
            overdue && p.Status == PaymentStatus.Pending ? PaymentStatus.Overdue : p.Status,
            p.InvoiceNumber, p.PaymentMethod, p.Notes, overdue);
    }

    private static ContractDetail ToDetail(Contract c)
    {
        var todayStart = BusinessTime.TodayStartUtc();
        var payments = c.Payments.OrderBy(p => p.DueDate).Select(p => ToPaymentDto(p, todayStart)).ToList();
        var paid = payments.Where(p => p.Status == PaymentStatus.Paid).Sum(p => p.Amount);
        var overdue = payments.Where(p => p.IsOverdue).Sum(p => p.Amount);
        return new ContractDetail(
            c.Id, c.Code, c.Title, c.CustomerId, c.Customer.Name, c.OpportunityId, c.QuoteId, c.Status,
            c.Value, c.StartDate, c.EndDate, c.SignedDate, c.PaymentTerms, c.Notes, c.CreatedAt,
            paid, Math.Max(0m, c.Value - paid), overdue, payments, c.RowVersion.ToRowVersionString());
    }
}
