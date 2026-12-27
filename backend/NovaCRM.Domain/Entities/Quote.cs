using NovaCRM.Domain.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Domain.Entities;

public class Quote : BaseEntity
{
    public string Code { get; set; } = string.Empty;
    public Guid CustomerId { get; set; }
    public Customer Customer { get; set; } = null!;
    public Guid? OpportunityId { get; set; }
    public Opportunity? Opportunity { get; set; }

    public QuoteStatus Status { get; set; } = QuoteStatus.Draft;
    public DateTime IssueDate { get; set; } = DateTime.UtcNow;
    public DateTime ValidUntil { get; set; }
    public decimal TaxPercent { get; set; }
    public decimal SubTotal { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal Total { get; set; }
    public string? Notes { get; set; }

    // ---- Phê duyệt chiết khấu / giá trị lớn ----
    public decimal MaxDiscountPercent { get; set; }
    public bool RequiresApproval { get; set; }
    public QuoteApprovalStatus ApprovalStatus { get; set; } = QuoteApprovalStatus.None;
    public string? ApprovedById { get; set; }
    public string? ApprovedByName { get; set; }
    public DateTime? ApprovedAt { get; set; }
    public string? ApprovalNote { get; set; }

    public ICollection<QuoteItem> Items { get; set; } = new List<QuoteItem>();

    /// <summary>
    /// Tính lại tổng tiền và đánh giá yêu cầu phê duyệt từ danh sách dòng hàng.
    /// Khi truyền <paramref name="catalogPrices"/>, chiết khấu thực tế của từng dòng được so với giá niêm yết danh mục
    /// nhằm ngăn hành vi hạ thẳng UnitPrice kèm DiscountPercent = 0% để né phê duyệt.
    /// </summary>
    public void ApplyTotals(
        IEnumerable<QuoteItem> items,
        decimal discountThreshold = 15m,
        decimal amountThreshold = 500_000_000m,
        IReadOnlyDictionary<Guid, decimal>? catalogPrices = null)
    {
        var list = items as IList<QuoteItem> ?? items.ToList();
        SubTotal = list.Sum(i => i.LineTotal);
        TaxAmount = Math.Round(SubTotal * TaxPercent / 100m, 2);
        Total = SubTotal + TaxAmount;

        decimal EffectiveDiscount(QuoteItem i)
        {
            var nominal = i.DiscountPercent;
            if (catalogPrices is not null && i.ProductId is { } pid &&
                catalogPrices.TryGetValue(pid, out var listPrice) && listPrice > 0m)
            {
                var netUnit = i.UnitPrice * (1m - i.DiscountPercent / 100m);
                var vsList = Math.Max(0m, Math.Round((1m - netUnit / listPrice) * 100m, 2));
                return Math.Max(nominal, vsList);
            }
            return nominal;
        }

        MaxDiscountPercent = list.Count == 0 ? 0m : list.Max(EffectiveDiscount);
        RequiresApproval = MaxDiscountPercent > discountThreshold || Total >= amountThreshold;
        if (!RequiresApproval)
        {
            ApprovalStatus = QuoteApprovalStatus.None;
            ApprovedById = null;
            ApprovedByName = null;
            ApprovedAt = null;
            ApprovalNote = null;
        }
    }

    /// <summary>
    /// State machine vòng đời báo giá:
    /// Draft → PendingApproval | Sent | Expired
    /// PendingApproval → Draft (qua Approve/RejectApproval) | Expired
    /// Sent → Accepted | Rejected | Expired
    /// Accepted / Rejected / Expired → trạng thái kết thúc.
    /// </summary>
    public void TransitionTo(
        QuoteStatus next,
        bool isManagerOrAdmin,
        string? actorUserId = null,
        string? actorName = null,
        decimal discountThreshold = 15m)
    {
        if (next == Status) return;

        var allowed = (Status, next) switch
        {
            (QuoteStatus.Draft, QuoteStatus.PendingApproval) => true,
            (QuoteStatus.Draft, QuoteStatus.Sent) => true,
            (QuoteStatus.Draft, QuoteStatus.Expired) => true,
            (QuoteStatus.PendingApproval, QuoteStatus.Expired) => true,
            (QuoteStatus.Sent, QuoteStatus.Accepted) => true,
            (QuoteStatus.Sent, QuoteStatus.Rejected) => true,
            (QuoteStatus.Sent, QuoteStatus.Expired) => true,
            _ => false
        };

        if (!allowed)
            throw new DomainException($"Không thể chuyển trạng thái báo giá từ '{Status}' sang '{next}'.");

        if (next == QuoteStatus.PendingApproval && !RequiresApproval)
            throw new DomainException("Báo giá này không vượt ngưỡng phê duyệt, có thể gửi trực tiếp cho khách hàng.");

        if (next == QuoteStatus.Sent && RequiresApproval && ApprovalStatus != QuoteApprovalStatus.Approved)
        {
            if (isManagerOrAdmin)
            {
                ApprovalStatus = QuoteApprovalStatus.Approved;
                ApprovedById = actorUserId;
                ApprovedByName = actorName ?? "Quản lý";
                ApprovedAt = DateTime.UtcNow;
                ApprovalNote = "Tự động phê duyệt bởi Quản lý khi gửi báo giá.";
            }
            else
            {
                throw new DomainException(
                    $"Báo giá có chiết khấu {MaxDiscountPercent:0.#}% (ngưỡng > {discountThreshold:0.#}%) " +
                    "hoặc giá trị lớn cần gửi Quản lý phê duyệt trước khi gửi khách hàng.");
            }
        }

        if (next == QuoteStatus.Accepted && RequiresApproval && ApprovalStatus != QuoteApprovalStatus.Approved)
            throw new DomainException("Báo giá chưa được Quản lý phê duyệt, không thể chuyển sang Chấp nhận.");

        if (next == QuoteStatus.PendingApproval)
        {
            ApprovalStatus = QuoteApprovalStatus.Pending;
            ApprovalNote = null;
        }

        Status = next;
    }

    public void Approve(string approverUserId, string approverName, string? note = null)
    {
        if (Status != QuoteStatus.PendingApproval && ApprovalStatus != QuoteApprovalStatus.Pending)
            throw new DomainException("Báo giá không ở trạng thái Chờ phê duyệt.");

        ApprovalStatus = QuoteApprovalStatus.Approved;
        Status = QuoteStatus.Draft;
        ApprovedById = approverUserId;
        ApprovedByName = approverName;
        ApprovedAt = DateTime.UtcNow;
        ApprovalNote = string.IsNullOrWhiteSpace(note) ? "Đã phê duyệt" : note.Trim();
    }

    public void RejectApproval(string approverUserId, string approverName, string reason)
    {
        if (string.IsNullOrWhiteSpace(reason))
            throw new DomainException("Vui lòng nhập lý do từ chối phê duyệt.");
        if (Status != QuoteStatus.PendingApproval && ApprovalStatus != QuoteApprovalStatus.Pending)
            throw new DomainException("Báo giá không ở trạng thái Chờ phê duyệt.");

        ApprovalStatus = QuoteApprovalStatus.Rejected;
        Status = QuoteStatus.Draft;
        ApprovedById = approverUserId;
        ApprovedByName = approverName;
        ApprovedAt = DateTime.UtcNow;
        ApprovalNote = reason.Trim();
    }
}

public class QuoteItem : BaseEntity
{
    public Guid QuoteId { get; set; }
    public Quote Quote { get; set; } = null!;
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    public string Description { get; set; } = string.Empty;
    public decimal Quantity { get; set; } = 1;
    public decimal UnitPrice { get; set; }
    public decimal DiscountPercent { get; set; }

    public decimal LineTotal => Math.Round(Quantity * UnitPrice * (1 - DiscountPercent / 100m), 2);
}
