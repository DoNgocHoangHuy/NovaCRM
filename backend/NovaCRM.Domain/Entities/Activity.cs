using NovaCRM.Domain.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Domain.Entities;

/// <summary>Lịch chăm sóc khách hàng: gọi điện, email, họp, thăm khách, công việc.</summary>
public class Activity : BaseEntity
{
    public ActivityType Type { get; set; } = ActivityType.Call;
    public string Subject { get; set; } = string.Empty;
    public string? Description { get; set; }
    public DateTime DueDate { get; set; }
    public ActivityStatus Status { get; set; } = ActivityStatus.Planned;
    public Priority Priority { get; set; } = Priority.Normal;
    public DateTime? CompletedAt { get; set; }
    public string SearchText { get; set; } = string.Empty;

    public Guid? CustomerId { get; set; }
    public Customer? Customer { get; set; }
    public Guid? OpportunityId { get; set; }
    public Opportunity? Opportunity { get; set; }
    public Guid? AssignedToId { get; set; }
    public Employee? AssignedTo { get; set; }

    public void Complete()
    {
        Status = ActivityStatus.Completed;
        CompletedAt = DateTime.UtcNow;
    }
}
