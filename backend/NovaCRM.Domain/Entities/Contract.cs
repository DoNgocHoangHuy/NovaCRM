using NovaCRM.Domain.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Domain.Entities;

public class Contract : BaseEntity
{
    public string Code { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public Guid CustomerId { get; set; }
    public Customer Customer { get; set; } = null!;
    public Guid? OpportunityId { get; set; }
    public Opportunity? Opportunity { get; set; }
    public Guid? QuoteId { get; set; }
    public Quote? Quote { get; set; }

    public ContractStatus Status { get; set; } = ContractStatus.Draft;
    public decimal Value { get; set; }
    public DateTime? SignedDate { get; set; }
    public DateTime StartDate { get; set; }
    public DateTime? EndDate { get; set; }
    public string? PaymentTerms { get; set; }
    public string? Notes { get; set; }
    public string SearchText { get; set; } = string.Empty;

    public ICollection<ContractPayment> Payments { get; set; } = new List<ContractPayment>();

    /// <summary>
    /// State machine vòng đời hợp đồng:
    /// Draft → PendingSignature | Active | Terminated
    /// PendingSignature → Draft | Active | Terminated
    /// Active → Completed | Terminated
    /// Completed / Terminated → trạng thái kết thúc.
    /// </summary>
    public void TransitionTo(ContractStatus next)
    {
        if (next == Status) return;

        var allowed = (Status, next) switch
        {
            (ContractStatus.Draft, ContractStatus.PendingSignature) => true,
            (ContractStatus.Draft, ContractStatus.Active) => true,
            (ContractStatus.Draft, ContractStatus.Terminated) => true,
            (ContractStatus.PendingSignature, ContractStatus.Draft) => true,
            (ContractStatus.PendingSignature, ContractStatus.Active) => true,
            (ContractStatus.PendingSignature, ContractStatus.Terminated) => true,
            (ContractStatus.Active, ContractStatus.Completed) => true,
            (ContractStatus.Active, ContractStatus.Terminated) => true,
            _ => false
        };

        if (!allowed)
            throw new DomainException($"Không thể chuyển trạng thái hợp đồng từ '{Status}' sang '{next}'.");

        Status = next;
        if (next == ContractStatus.Active)
            SignedDate ??= DateTime.UtcNow;
    }
}
