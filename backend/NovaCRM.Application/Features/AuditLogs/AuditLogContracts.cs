using NovaCRM.Application.Common;

namespace NovaCRM.Application.Features.AuditLogs;

public class AuditLogQuery : PageQuery
{
    public string? EntityType { get; set; }
    public string? Action { get; set; }
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
}

public record AuditLogDto(
    Guid Id, string? UserId, string UserName, string Action,
    string EntityType, string? EntityId, string? EntityCode, string Summary,
    string? OldValues, string? NewValues, string? ChangedFields, DateTime CreatedAt);

public interface IAuditLogService
{
    Task<PagedResult<AuditLogDto>> GetPagedAsync(AuditLogQuery query, CancellationToken ct = default);
}
