using NovaCRM.Domain.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Domain.Entities;

/// <summary>Cơ hội bán hàng đi qua pipeline: Prospecting → Qualification → Proposal → Negotiation → Won/Lost.</summary>
public class Opportunity : BaseEntity
{
    public string Code { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }

    public Guid CustomerId { get; set; }
    public Customer Customer { get; set; } = null!;
    public Guid? OwnerId { get; set; }
    public Employee? Owner { get; set; }

    public OpportunityStage Stage { get; set; } = OpportunityStage.Prospecting;
    public decimal Amount { get; set; }
    /// <summary>Xác suất thắng 0-100 (%).</summary>
    public int Probability { get; set; } = 10;
    public DateTime? ExpectedCloseDate { get; set; }
    public DateTime? ActualCloseDate { get; set; }
    public string? LostReason { get; set; }
    public string SearchText { get; set; } = string.Empty;

    public static int DefaultProbability(OpportunityStage stage) => stage switch
    {
        OpportunityStage.Prospecting => 10,
        OpportunityStage.Qualification => 25,
        OpportunityStage.Proposal => 50,
        OpportunityStage.Negotiation => 75,
        OpportunityStage.Won => 100,
        OpportunityStage.Lost => 0,
        _ => 0
    };

    public void ChangeStage(OpportunityStage stage, string? lostReason = null)
    {
        if (stage == OpportunityStage.Lost && string.IsNullOrWhiteSpace(lostReason))
            throw new DomainException("Cần nhập lý do khi chuyển cơ hội sang trạng thái Thất bại.");

        Stage = stage;
        Probability = DefaultProbability(stage);

        if (stage is OpportunityStage.Won or OpportunityStage.Lost)
        {
            ActualCloseDate = DateTime.UtcNow;
            LostReason = stage == OpportunityStage.Lost ? lostReason!.Trim() : null;
        }
        else
        {
            ActualCloseDate = null;
            LostReason = null;
        }
    }
}
