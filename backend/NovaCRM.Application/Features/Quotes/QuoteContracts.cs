using System.ComponentModel.DataAnnotations;
using NovaCRM.Application.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Application.Features.Quotes;

public class QuoteQuery : PageQuery
{
    public QuoteStatus? Status { get; set; }
    public Guid? CustomerId { get; set; }
    public Guid? OpportunityId { get; set; }
    public bool? PendingApprovalOnly { get; set; }
}

public class QuoteItemRequest
{
    public Guid? ProductId { get; set; }
    [StringLength(500)] public string? Description { get; set; }
    [Range(0.01, 1_000_000_000)] public decimal Quantity { get; set; } = 1;
    [Range(0, 1_000_000_000_000)] public decimal? UnitPrice { get; set; }
    [Range(0, 100)] public decimal DiscountPercent { get; set; }
}

public class QuoteRequest
{
    [Required] public Guid CustomerId { get; set; }
    public Guid? OpportunityId { get; set; }
    public DateTime? IssueDate { get; set; }
    [Required] public DateTime ValidUntil { get; set; }
    [Range(0, 100)] public decimal TaxPercent { get; set; } = 10;
    [StringLength(2000)] public string? Notes { get; set; }
    [Required, MinLength(1, ErrorMessage = "Báo giá cần ít nhất 1 dòng hàng.")]
    public List<QuoteItemRequest> Items { get; set; } = new();
    public string? RowVersion { get; set; }
}

public class ChangeQuoteStatusRequest
{
    [Required] public QuoteStatus Status { get; set; }
}

public class QuoteApprovalDecisionRequest
{
    [StringLength(1000)] public string? Note { get; set; }
    public string? RowVersion { get; set; }
}

public class SendQuoteEmailRequest
{
    [EmailAddress, StringLength(200)] public string? RecipientEmail { get; set; }
    [StringLength(2000)] public string? CustomMessage { get; set; }
}

public record QuoteItemDto(Guid Id, Guid? ProductId, string Description, decimal Quantity,
    decimal UnitPrice, decimal DiscountPercent, decimal LineTotal);

public record QuoteListItem(Guid Id, string Code, Guid CustomerId, string CustomerName, Guid? OpportunityId,
    QuoteStatus Status, DateTime IssueDate, DateTime ValidUntil, decimal Total, DateTime CreatedAt,
    decimal MaxDiscountPercent = 0, bool RequiresApproval = false, QuoteApprovalStatus ApprovalStatus = QuoteApprovalStatus.None);

public record QuoteDetail(Guid Id, string Code, Guid CustomerId, string CustomerName, Guid? OpportunityId,
    QuoteStatus Status, DateTime IssueDate, DateTime ValidUntil, decimal TaxPercent, decimal SubTotal,
    decimal TaxAmount, decimal Total, string? Notes, DateTime CreatedAt, IReadOnlyList<QuoteItemDto> Items,
    decimal MaxDiscountPercent = 0, bool RequiresApproval = false, QuoteApprovalStatus ApprovalStatus = QuoteApprovalStatus.None,
    string? ApprovedByName = null, DateTime? ApprovedAt = null, string? ApprovalNote = null,
    string? CustomerEmail = null, string? RowVersion = null);

public interface IQuoteService
{
    Task<PagedResult<QuoteListItem>> GetPagedAsync(QuoteQuery query, CancellationToken ct = default);
    Task<QuoteDetail> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<QuoteDetail> CreateAsync(QuoteRequest request, CancellationToken ct = default);
    Task<QuoteDetail> UpdateAsync(Guid id, QuoteRequest request, CancellationToken ct = default);
    Task<QuoteDetail> ChangeStatusAsync(Guid id, QuoteStatus status, CancellationToken ct = default);
    Task<QuoteDetail> SubmitForApprovalAsync(Guid id, CancellationToken ct = default);
    Task<QuoteDetail> ApproveAsync(Guid id, QuoteApprovalDecisionRequest request, CancellationToken ct = default);
    Task<QuoteDetail> RejectApprovalAsync(Guid id, QuoteApprovalDecisionRequest request, CancellationToken ct = default);
    Task<QuoteDetail> CloneAsync(Guid id, CancellationToken ct = default);
    Task<(byte[] PdfBytes, string FileName)> ExportPdfAsync(Guid id, CancellationToken ct = default);
    Task SendToCustomerEmailAsync(Guid id, SendQuoteEmailRequest request, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
}
