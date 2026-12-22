using System.ComponentModel.DataAnnotations;
using NovaCRM.Application.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Application.Features.Opportunities;

public class OpportunityQuery : PageQuery
{
    public OpportunityStage? Stage { get; set; }
    public Guid? CustomerId { get; set; }
    public Guid? OwnerId { get; set; }
}

public class OpportunityRequest
{
    [Required, StringLength(250)] public string Title { get; set; } = string.Empty;
    [Required] public Guid CustomerId { get; set; }
    public Guid? OwnerId { get; set; }
    [Range(0, 1_000_000_000_000)] public decimal Amount { get; set; }
    [Range(0, 100)] public int? Probability { get; set; }
    public DateTime? ExpectedCloseDate { get; set; }
    [StringLength(2000)] public string? Description { get; set; }
    public string? RowVersion { get; set; }
}

public class ChangeStageRequest
{
    [Required] public OpportunityStage Stage { get; set; }
    [StringLength(500)] public string? LostReason { get; set; }
}

public record OpportunityListItem(
    Guid Id, string Code, string Title, Guid CustomerId, string CustomerName,
    Guid? OwnerId, string? OwnerName, OpportunityStage Stage, decimal Amount, int Probability,
    DateTime? ExpectedCloseDate, DateTime? ActualCloseDate, DateTime CreatedAt);

public record OpportunityDetail(
    Guid Id, string Code, string Title, string? Description, Guid CustomerId, string CustomerName,
    Guid? OwnerId, string? OwnerName, OpportunityStage Stage, decimal Amount, int Probability,
    DateTime? ExpectedCloseDate, DateTime? ActualCloseDate, string? LostReason, DateTime CreatedAt,
    string? RowVersion = null);

/// <summary>Một cột trên bảng Kanban pipeline.</summary>
public record PipelineStageDto(
    OpportunityStage Stage, int Count, decimal TotalAmount, decimal WeightedAmount,
    IReadOnlyList<OpportunityListItem> Items);

public interface IOpportunityService
{
    Task<PagedResult<OpportunityListItem>> GetPagedAsync(OpportunityQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<PipelineStageDto>> GetPipelineAsync(CancellationToken ct = default);
    Task<OpportunityDetail> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<OpportunityDetail> CreateAsync(OpportunityRequest request, CancellationToken ct = default);
    Task<OpportunityDetail> UpdateAsync(Guid id, OpportunityRequest request, CancellationToken ct = default);
    Task<OpportunityDetail> ChangeStageAsync(Guid id, ChangeStageRequest request, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
}
