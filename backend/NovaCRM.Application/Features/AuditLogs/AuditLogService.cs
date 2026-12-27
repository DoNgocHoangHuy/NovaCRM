using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.AuditLogs;

public class AuditLogService(IApplicationDbContext db) : IAuditLogService
{
    public async Task<PagedResult<AuditLogDto>> GetPagedAsync(AuditLogQuery query, CancellationToken ct = default)
    {
        var q = db.AuditLogs.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var s = query.Search.Trim();
            q = q.Where(x => x.Summary.Contains(s) || x.UserName.Contains(s)
                || (x.EntityCode != null && x.EntityCode.Contains(s))
                || (x.ChangedFields != null && x.ChangedFields.Contains(s)));
        }
        if (!string.IsNullOrWhiteSpace(query.EntityType)) q = q.Where(x => x.EntityType == query.EntityType);
        if (!string.IsNullOrWhiteSpace(query.Action)) q = q.Where(x => x.Action == query.Action);
        if (query.From is { } from) q = q.Where(x => x.CreatedAt >= BusinessTime.NormalizeToUtc(from));
        if (query.To is { } to)
        {
            var normalizedTo = to.TimeOfDay == TimeSpan.Zero && to.Kind == DateTimeKind.Unspecified
                ? BusinessTime.StartOfDayUtc(DateOnly.FromDateTime(to)).AddDays(1).AddTicks(-1)
                : BusinessTime.NormalizeToUtc(to);
            q = q.Where(x => x.CreatedAt <= normalizedTo);
        }

        var ordered = (query.SortBy?.ToLowerInvariant()) switch
        {
            "username" => query.IsAsc ? q.OrderBy(x => x.UserName) : q.OrderByDescending(x => x.UserName),
            "action" => query.IsAsc ? q.OrderBy(x => x.Action) : q.OrderByDescending(x => x.Action),
            "entitytype" => query.IsAsc ? q.OrderBy(x => x.EntityType) : q.OrderByDescending(x => x.EntityType),
            _ => query.IsAsc ? q.OrderBy(x => x.CreatedAt) : q.OrderByDescending(x => x.CreatedAt)
        };

        return await ordered
            .Select(x => new AuditLogDto(
                x.Id, x.UserId, x.UserName, x.Action, x.EntityType, x.EntityId, x.EntityCode,
                x.Summary, x.OldValues, x.NewValues, x.ChangedFields, x.CreatedAt))
            .ToPagedAsync(query.Page, query.PageSize, ct);
    }
}
