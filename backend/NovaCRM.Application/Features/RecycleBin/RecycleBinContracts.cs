using NovaCRM.Application.Common;

namespace NovaCRM.Application.Features.RecycleBin;

public class RecycleBinQuery : PageQuery
{
    public string? EntityType { get; set; }
}

public record DeletedRecordDto(
    Guid Id, string EntityType, string? Code, string Title, string? Subtitle, DateTime DeletedAt);

public interface IRecycleBinService
{
    Task<PagedResult<DeletedRecordDto>> GetDeletedAsync(RecycleBinQuery query, CancellationToken ct = default);
    Task RestoreAsync(string entityType, Guid id, CancellationToken ct = default);
    Task PurgeAsync(string entityType, Guid id, CancellationToken ct = default);
}
