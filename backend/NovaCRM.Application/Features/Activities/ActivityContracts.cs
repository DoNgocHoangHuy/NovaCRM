using System.ComponentModel.DataAnnotations;
using NovaCRM.Application.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Application.Features.Activities;

public class ActivityQuery : PageQuery
{
    public ActivityType? Type { get; set; }
    public ActivityStatus? Status { get; set; }
    public Guid? CustomerId { get; set; }
    public Guid? OpportunityId { get; set; }
    public Guid? AssignedToId { get; set; }
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
    /// <summary>Chỉ lấy việc quá hạn (Planned và DueDate &lt; hiện tại).</summary>
    public bool? OverdueOnly { get; set; }
}

public class ActivityRequest
{
    [Required] public ActivityType Type { get; set; } = ActivityType.Call;
    [Required, StringLength(250)] public string Subject { get; set; } = string.Empty;
    [StringLength(2000)] public string? Description { get; set; }
    [Required] public DateTime DueDate { get; set; }
    public Priority Priority { get; set; } = Priority.Normal;
    public Guid? CustomerId { get; set; }
    public Guid? OpportunityId { get; set; }
    /// <summary>Chỉ Admin/Manager được giao cho người khác. Sales luôn là chính mình.</summary>
    public Guid? AssignedToId { get; set; }
    public string? RowVersion { get; set; }
}

public record ActivityDto(
    Guid Id, ActivityType Type, string Subject, string? Description, DateTime DueDate,
    ActivityStatus Status, Priority Priority, DateTime? CompletedAt,
    Guid? CustomerId, string? CustomerName, Guid? OpportunityId,
    Guid? AssignedToId, string? AssignedToName, bool IsOverdue,
    string? RowVersion = null);

public interface IActivityService
{
    Task<PagedResult<ActivityDto>> GetPagedAsync(ActivityQuery query, CancellationToken ct = default);
    /// <summary>Lịch chăm sóc theo khoảng ngày (dùng cho giao diện calendar).</summary>
    Task<IReadOnlyList<ActivityDto>> GetCalendarAsync(DateTime fromDate, DateTime toDate, Guid? assignedToId, CancellationToken ct = default);
    Task<ActivityDto> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<ActivityDto> CreateAsync(ActivityRequest request, CancellationToken ct = default);
    Task<ActivityDto> UpdateAsync(Guid id, ActivityRequest request, CancellationToken ct = default);
    Task<ActivityDto> CompleteAsync(Guid id, CancellationToken ct = default);
    Task<ActivityDto> CancelAsync(Guid id, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
    Task<BulkActionResult> BulkCompleteAsync(BulkIdsRequest request, CancellationToken ct = default);
    Task<BulkActionResult> BulkDeleteAsync(BulkIdsRequest request, CancellationToken ct = default);
}
