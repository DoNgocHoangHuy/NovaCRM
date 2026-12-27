using System.Linq.Expressions;
using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using NovaCRM.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Opportunities;

public class OpportunityService(
    IApplicationDbContext db,
    ICurrentUser user,
    IRealtimeNotifier? realtime = null) : IOpportunityService
{
    private IQueryable<Opportunity> Visible()
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        return db.Opportunities.Where(o => all || o.OwnerId == emp);
    }

    private static readonly Expression<Func<Opportunity, OpportunityListItem>> ListProjection = o =>
        new OpportunityListItem(
            o.Id, o.Code, o.Title, o.CustomerId, o.Customer.Name,
            o.OwnerId, o.Owner != null ? o.Owner.FullName : null,
            o.Stage, o.Amount, o.Probability, o.ExpectedCloseDate, o.ActualCloseDate, o.CreatedAt);

    public async Task<PagedResult<OpportunityListItem>> GetPagedAsync(OpportunityQuery query, CancellationToken ct = default)
    {
        var q = Visible();

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var norm = VietnameseText.Normalize(query.Search);
            q = q.Where(o => o.SearchText.Contains(norm) || o.Customer.SearchText.Contains(norm));
        }
        if (query.Stage is { } stage) q = q.Where(o => o.Stage == stage);
        if (query.CustomerId is { } cid) q = q.Where(o => o.CustomerId == cid);
        if (query.OwnerId is { } oid && user.CanViewAll) q = q.Where(o => o.OwnerId == oid);

        var ordered = (query.SortBy?.ToLowerInvariant()) switch
        {
            "title" => query.IsAsc ? q.OrderBy(o => o.Title) : q.OrderByDescending(o => o.Title),
            "amount" => query.IsAsc ? q.OrderBy(o => o.Amount) : q.OrderByDescending(o => o.Amount),
            "stage" => query.IsAsc ? q.OrderBy(o => o.Stage) : q.OrderByDescending(o => o.Stage),
            "expectedclosedate" => query.IsAsc ? q.OrderBy(o => o.ExpectedCloseDate) : q.OrderByDescending(o => o.ExpectedCloseDate),
            _ => query.IsAsc ? q.OrderBy(o => o.CreatedAt) : q.OrderByDescending(o => o.CreatedAt)
        };

        return await ordered.Select(ListProjection)
            .ToPagedAsync(query.Page, query.PageSize, ct);
    }

    public async Task<IReadOnlyList<PipelineStageDto>> GetPipelineAsync(CancellationToken ct = default)
    {
        var since = DateTime.UtcNow.AddDays(-90);
        var items = await Visible()
            .Where(o => (o.Stage != OpportunityStage.Won && o.Stage != OpportunityStage.Lost) || o.ActualCloseDate >= since)
            .OrderByDescending(o => o.Amount)
            .Select(ListProjection)
            .ToListAsync(ct);

        return Enum.GetValues<OpportunityStage>().Select(stage =>
        {
            var group = items.Where(i => i.Stage == stage).ToList();
            return new PipelineStageDto(
                stage, group.Count, group.Sum(x => x.Amount),
                group.Sum(x => x.Amount * x.Probability / 100m), group);
        }).ToList();
    }

    public async Task<OpportunityDetail> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        var o = await Visible().Include(x => x.Customer).Include(x => x.Owner)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("cơ hội", id);
        return ToDetail(o);
    }

    public async Task<OpportunityDetail> CreateAsync(OpportunityRequest request, CancellationToken ct = default)
    {
        await EnsureCustomerAccessibleAsync(request.CustomerId, ct);

        var opp = new Opportunity { Code = CodeGenerator.New("CH") };
        Apply(opp, request);
        opp.Probability = request.Probability ?? Opportunity.DefaultProbability(opp.Stage);
        opp.OwnerId = await ResolveOwnerAsync(request.OwnerId, null, ct);

        db.Opportunities.Add(opp);
        await db.SaveChangesAsync(ct);
        await BroadcastPipelineAsync("created", opp.Id, opp.OwnerId, ct);
        return await GetByIdAsync(opp.Id, ct);
    }

    public async Task<OpportunityDetail> UpdateAsync(Guid id, OpportunityRequest request, CancellationToken ct = default)
    {
        var opp = await Visible().FirstOrDefaultAsync(o => o.Id == id, ct)
            ?? throw new NotFoundException("cơ hội", id);

        if (opp.Stage is OpportunityStage.Won or OpportunityStage.Lost)
            throw new DomainException("Cơ hội đã đóng, không thể chỉnh sửa. Hãy mở lại bằng cách đổi giai đoạn.");

        db.SetOriginalRowVersion(opp, request.RowVersion);
        if (opp.CustomerId != request.CustomerId) await EnsureCustomerAccessibleAsync(request.CustomerId, ct);

        Apply(opp, request);
        if (request.Probability is { } p) opp.Probability = p;
        opp.OwnerId = await ResolveOwnerAsync(request.OwnerId, opp.OwnerId, ct);

        await db.SaveChangesAsync(ct);
        await BroadcastPipelineAsync("updated", opp.Id, opp.OwnerId, ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task<OpportunityDetail> ChangeStageAsync(Guid id, ChangeStageRequest request, CancellationToken ct = default)
    {
        var opp = await Visible().FirstOrDefaultAsync(o => o.Id == id, ct)
            ?? throw new NotFoundException("cơ hội", id);

        if (opp.Stage == OpportunityStage.Won && request.Stage != OpportunityStage.Won
            && await db.Contracts.AnyAsync(c => c.OpportunityId == id && (c.Status == ContractStatus.Active || c.Status == ContractStatus.Completed), ct))
            throw new ConflictException("Cơ hội đã có hợp đồng hiệu lực hoặc hoàn thành, không thể mở lại hoặc chuyển sang Thất bại.");

        opp.ChangeStage(request.Stage, request.LostReason);

        if (request.Stage == OpportunityStage.Won)
        {
            var customer = await db.Customers.FirstAsync(c => c.Id == opp.CustomerId, ct);
            if (customer.Status is CustomerStatus.Lead or CustomerStatus.Prospect)
                customer.Status = CustomerStatus.Customer;
        }

        await db.SaveChangesAsync(ct);
        await BroadcastPipelineAsync("stageChanged", opp.Id, opp.OwnerId, ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var opp = await Visible().FirstOrDefaultAsync(o => o.Id == id, ct)
            ?? throw new NotFoundException("cơ hội", id);

        if (await db.Contracts.AnyAsync(c => c.OpportunityId == id, ct))
            throw new ConflictException("Cơ hội đã có hợp đồng liên kết, không thể xoá.");
        if (await db.Quotes.AnyAsync(q => q.OpportunityId == id, ct))
            throw new ConflictException("Cơ hội đã có báo giá liên kết, không thể xoá.");

        var notes = await db.EntityNotes.Where(n => n.EntityType == "Opportunity" && n.EntityId == id).ToListAsync(ct);
        var attachments = await db.Attachments.Where(a => a.EntityType == "Opportunity" && a.EntityId == id).ToListAsync(ct);
        if (notes.Count > 0) db.EntityNotes.RemoveRange(notes);
        if (attachments.Count > 0) db.Attachments.RemoveRange(attachments);

        var ownerId = opp.OwnerId;
        db.Opportunities.Remove(opp);
        await db.SaveChangesAsync(ct);
        await BroadcastPipelineAsync("deleted", id, ownerId, ct);
    }

    // ---------- helpers ----------
    private async Task BroadcastPipelineAsync(string action, Guid id, Guid? ownerEmployeeId, CancellationToken ct)
    {
        if (realtime is null) return;
        var payload = new { action, id, actor = user.FullName };
        await realtime.NotifyRoleAsync(Roles.Admin, "PipelineUpdated", payload, ct);
        await realtime.NotifyRoleAsync(Roles.Manager, "PipelineUpdated", payload, ct);
        if (ownerEmployeeId is { } empId)
        {
            var ownerUserId = await db.Employees
                .Where(e => e.Id == empId && e.IsActive && e.UserId != null)
                .Select(e => e.UserId!)
                .FirstOrDefaultAsync(ct);
            if (!string.IsNullOrEmpty(ownerUserId))
                await realtime.NotifyUserAsync(ownerUserId, "PipelineUpdated", payload, ct);
        }
    }

    private async Task EnsureCustomerAccessibleAsync(Guid customerId, CancellationToken ct)
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        if (!await db.Customers.AnyAsync(c => c.Id == customerId && (all || c.OwnerId == emp), ct))
            throw new NotFoundException("khách hàng", customerId);
    }

    private async Task<Guid?> ResolveOwnerAsync(Guid? requested, Guid? current, CancellationToken ct)
    {
        if (!user.CanViewAll) return current ?? user.EmployeeId;

        var ownerId = requested ?? current ?? user.EmployeeId;
        if (ownerId is { } id && !await db.Employees.AnyAsync(e => e.Id == id && e.IsActive, ct))
            throw new NotFoundException("nhân viên", id);
        return ownerId;
    }

    private static void Apply(Opportunity o, OpportunityRequest r)
    {
        o.Title = r.Title.Trim();
        o.CustomerId = r.CustomerId;
        o.Amount = r.Amount;
        o.ExpectedCloseDate = r.ExpectedCloseDate.HasValue ? BusinessTime.NormalizeToUtc(r.ExpectedCloseDate.Value) : null;
        o.Description = string.IsNullOrWhiteSpace(r.Description) ? null : r.Description.Trim();
    }

    private static OpportunityDetail ToDetail(Opportunity o) => new(
        o.Id, o.Code, o.Title, o.Description, o.CustomerId, o.Customer.Name,
        o.OwnerId, o.Owner?.FullName, o.Stage, o.Amount, o.Probability,
        o.ExpectedCloseDate, o.ActualCloseDate, o.LostReason, o.CreatedAt,
        o.RowVersion.ToRowVersionString());
}
