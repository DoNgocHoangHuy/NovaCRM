using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using NovaCRM.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Activities;

public class ActivityService(IApplicationDbContext db, ICurrentUser user) : IActivityService
{
    private IQueryable<Activity> Visible()
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        return db.Activities.Where(a => all || a.AssignedToId == emp);
    }

    private static ActivityDto ToDto(Activity a, DateTime now) => new(
        a.Id, a.Type, a.Subject, a.Description, a.DueDate, a.Status, a.Priority, a.CompletedAt,
        a.CustomerId, a.Customer?.Name, a.OpportunityId,
        a.AssignedToId, a.AssignedTo?.FullName,
        a.Status == ActivityStatus.Planned && a.DueDate < now,
        a.RowVersion.ToRowVersionString());

    public async Task<PagedResult<ActivityDto>> GetPagedAsync(ActivityQuery query, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var q = Visible();

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var norm = VietnameseText.Normalize(query.Search);
            q = q.Where(a => a.SearchText.Contains(norm) || (a.Customer != null && a.Customer.SearchText.Contains(norm)));
        }
        if (query.Type is { } type) q = q.Where(a => a.Type == type);
        if (query.Status is { } status) q = q.Where(a => a.Status == status);
        if (query.CustomerId is { } cid) q = q.Where(a => a.CustomerId == cid);
        if (query.OpportunityId is { } oid) q = q.Where(a => a.OpportunityId == oid);
        if (query.AssignedToId is { } aid && user.CanViewAll) q = q.Where(a => a.AssignedToId == aid);
        if (query.From is { } fromDate) q = q.Where(a => a.DueDate >= BusinessTime.NormalizeToUtc(fromDate));
        if (query.To is { } toDate)
        {
            var normalizedTo = toDate.TimeOfDay == TimeSpan.Zero && toDate.Kind == DateTimeKind.Unspecified
                ? BusinessTime.StartOfDayUtc(DateOnly.FromDateTime(toDate)).AddDays(1).AddTicks(-1)
                : BusinessTime.NormalizeToUtc(toDate);
            q = q.Where(a => a.DueDate <= normalizedTo);
        }
        if (query.OverdueOnly == true) q = q.Where(a => a.Status == ActivityStatus.Planned && a.DueDate < now);

        var ordered = (query.SortBy?.ToLowerInvariant()) switch
        {
            "subject" => query.IsAsc ? q.OrderBy(a => a.Subject) : q.OrderByDescending(a => a.Subject),
            "type" => query.IsAsc ? q.OrderBy(a => a.Type) : q.OrderByDescending(a => a.Type),
            "priority" => query.IsAsc ? q.OrderBy(a => a.Priority) : q.OrderByDescending(a => a.Priority),
            "status" => query.IsAsc ? q.OrderBy(a => a.Status) : q.OrderByDescending(a => a.Status),
            "duedate" => query.IsAsc ? q.OrderBy(a => a.DueDate) : q.OrderByDescending(a => a.DueDate),
            _ => q.OrderBy(a => a.Status).ThenBy(a => a.DueDate)
        };

        var paged = await ordered.Include(a => a.Customer).Include(a => a.AssignedTo)
            .ToPagedAsync(query.Page, query.PageSize, ct);
        return new PagedResult<ActivityDto>(paged.Items.Select(a => ToDto(a, now)).ToList(), paged.Page, paged.PageSize, paged.TotalCount);
    }

    public async Task<IReadOnlyList<ActivityDto>> GetCalendarAsync(DateTime fromDate, DateTime toDate, Guid? assignedToId, CancellationToken ct = default)
    {
        if (toDate < fromDate) throw new DomainException("Khoảng thời gian không hợp lệ.");
        if ((toDate - fromDate).TotalDays > 93) throw new DomainException("Chỉ xem lịch tối đa 93 ngày một lần.");

        var normalizedFrom = BusinessTime.NormalizeToUtc(fromDate);
        var normalizedTo = toDate.TimeOfDay == TimeSpan.Zero && toDate.Kind == DateTimeKind.Unspecified
            ? BusinessTime.StartOfDayUtc(DateOnly.FromDateTime(toDate)).AddDays(1).AddTicks(-1)
            : BusinessTime.NormalizeToUtc(toDate);

        var now = DateTime.UtcNow;
        var q = Visible().Where(a => a.DueDate >= normalizedFrom && a.DueDate <= normalizedTo && a.Status != ActivityStatus.Cancelled);
        if (assignedToId is { } aid && user.CanViewAll) q = q.Where(a => a.AssignedToId == aid);

        var items = await q.Include(a => a.Customer).Include(a => a.AssignedTo).OrderBy(a => a.DueDate).ToListAsync(ct);
        return items.Select(a => ToDto(a, now)).ToList();
    }

    public async Task<ActivityDto> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var a = await Visible().Include(x => x.Customer).Include(x => x.AssignedTo)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("hoạt động", id);
        return ToDto(a, now);
    }

    public async Task<ActivityDto> CreateAsync(ActivityRequest request, CancellationToken ct = default)
    {
        await ValidateLinksAsync(request, ct);

        var activity = new Activity();
        Apply(activity, request);
        activity.AssignedToId = await ResolveAssigneeAsync(request.AssignedToId, null, ct);

        db.Activities.Add(activity);
        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(activity.Id, ct);
    }

    public async Task<ActivityDto> UpdateAsync(Guid id, ActivityRequest request, CancellationToken ct = default)
    {
        var activity = await Visible().FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new NotFoundException("hoạt động", id);

        if (activity.Status != ActivityStatus.Planned)
            throw new DomainException("Chỉ có thể chỉnh sửa hoạt động đang ở trạng thái Dự kiến.");

        db.SetOriginalRowVersion(activity, request.RowVersion);
        await ValidateLinksAsync(request, ct);
        Apply(activity, request);
        activity.AssignedToId = await ResolveAssigneeAsync(request.AssignedToId, activity.AssignedToId, ct);

        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task<ActivityDto> CompleteAsync(Guid id, CancellationToken ct = default)
    {
        var activity = await Visible().FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new NotFoundException("hoạt động", id);
        if (activity.Status == ActivityStatus.Cancelled)
            throw new DomainException("Hoạt động đã bị huỷ.");
        if (activity.Status == ActivityStatus.Completed)
            return await GetByIdAsync(id, ct);

        activity.Complete();
        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task<ActivityDto> CancelAsync(Guid id, CancellationToken ct = default)
    {
        var activity = await Visible().FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new NotFoundException("hoạt động", id);
        if (activity.Status == ActivityStatus.Completed)
            throw new DomainException("Hoạt động đã hoàn thành, không thể huỷ.");

        activity.Status = ActivityStatus.Cancelled;
        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var activity = await Visible().FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new NotFoundException("hoạt động", id);
        db.Activities.Remove(activity);
        await db.SaveChangesAsync(ct);
    }

    public async Task<BulkActionResult> BulkCompleteAsync(BulkIdsRequest request, CancellationToken ct = default)
    {
        var ids = request.Ids.Distinct().ToList();
        var items = await Visible().Where(a => ids.Contains(a.Id)).ToListAsync(ct);
        var affected = 0;
        var errors = new List<string>();
        foreach (var a in items)
        {
            if (a.Status == ActivityStatus.Cancelled)
            {
                errors.Add($"'{a.Subject}' đã bị huỷ.");
                continue;
            }
            if (a.Status != ActivityStatus.Completed)
            {
                a.Complete();
                affected++;
            }
        }
        if (affected > 0) await db.SaveChangesAsync(ct);
        return new BulkActionResult(affected, ids.Count - affected, errors);
    }

    public async Task<BulkActionResult> BulkDeleteAsync(BulkIdsRequest request, CancellationToken ct = default)
    {
        var ids = request.Ids.Distinct().ToList();
        var items = await Visible().Where(a => ids.Contains(a.Id)).ToListAsync(ct);
        db.Activities.RemoveRange(items);
        if (items.Count > 0) await db.SaveChangesAsync(ct);
        return new BulkActionResult(items.Count, ids.Count - items.Count, []);
    }

    // ---------- helpers ----------
    private async Task ValidateLinksAsync(ActivityRequest r, CancellationToken ct)
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;

        if (r.CustomerId is { } cid &&
            !await db.Customers.AnyAsync(c => c.Id == cid && (all || c.OwnerId == emp), ct))
            throw new NotFoundException("khách hàng", cid);

        if (r.OpportunityId is { } oid)
        {
            var opp = await db.Opportunities
                .Where(o => o.Id == oid && (all || o.OwnerId == emp))
                .Select(o => new { o.CustomerId })
                .FirstOrDefaultAsync(ct)
                ?? throw new NotFoundException("cơ hội", oid);
            if (r.CustomerId is { } expectedCid && opp.CustomerId != expectedCid)
                throw new DomainException("Cơ hội bán hàng không thuộc khách hàng đã chọn.");
        }
    }

    private async Task<Guid?> ResolveAssigneeAsync(Guid? requested, Guid? current, CancellationToken ct)
    {
        if (!user.CanViewAll) return current ?? user.EmployeeId;

        var id = requested ?? current ?? user.EmployeeId;
        if (id is { } eid && !await db.Employees.AnyAsync(e => e.Id == eid && e.IsActive, ct))
            throw new NotFoundException("nhân viên", eid);
        return id;
    }

    private static void Apply(Activity a, ActivityRequest r)
    {
        a.Type = r.Type;
        a.Subject = r.Subject.Trim();
        a.Description = string.IsNullOrWhiteSpace(r.Description) ? null : r.Description.Trim();
        a.DueDate = BusinessTime.NormalizeToUtc(r.DueDate);
        a.Priority = r.Priority;
        a.CustomerId = r.CustomerId;
        a.OpportunityId = r.OpportunityId;
    }
}
