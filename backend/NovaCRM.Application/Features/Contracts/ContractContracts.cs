using System.ComponentModel.DataAnnotations;
using NovaCRM.Application.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Application.Features.Contracts;

public class ContractQuery : PageQuery
{
    public ContractStatus? Status { get; set; }
    public Guid? CustomerId { get; set; }
    /// <summary>Lọc hợp đồng sắp hết hạn trong N ngày tới.</summary>
    public int? ExpiringInDays { get; set; }
}

public class ContractRequest
{
    [Required] public Guid CustomerId { get; set; }
    public Guid? OpportunityId { get; set; }
    [Required, StringLength(250)] public string Title { get; set; } = string.Empty;
    [Range(0, 1_000_000_000_000)] public decimal Value { get; set; }
    [Required] public DateTime StartDate { get; set; }
    public DateTime? EndDate { get; set; }
    public DateTime? SignedDate { get; set; }
    [StringLength(1000)] public string? PaymentTerms { get; set; }
    [StringLength(2000)] public string? Notes { get; set; }
    public string? RowVersion { get; set; }
}

public class CreateContractFromQuoteRequest
{
    [StringLength(250)] public string? Title { get; set; }
    [Required] public DateTime StartDate { get; set; }
    public DateTime? EndDate { get; set; }
    [StringLength(1000)] public string? PaymentTerms { get; set; }
}

public class ChangeContractStatusRequest
{
    [Required] public ContractStatus Status { get; set; }
}

public class ContractPaymentRequest
{
    [Required, StringLength(200)] public string Title { get; set; } = string.Empty;
    [Range(0.01, 1_000_000_000_000)] public decimal Amount { get; set; }
    [Required] public DateTime DueDate { get; set; }
    [StringLength(100)] public string? InvoiceNumber { get; set; }
    [StringLength(100)] public string? PaymentMethod { get; set; }
    [StringLength(1000)] public string? Notes { get; set; }
    public string? RowVersion { get; set; }
}

public class MarkPaymentPaidRequest
{
    public DateTime? PaidDate { get; set; }
    [StringLength(100)] public string? PaymentMethod { get; set; }
    [StringLength(100)] public string? InvoiceNumber { get; set; }
}

public record ContractPaymentDto(
    Guid Id, Guid ContractId, string Title, decimal Amount, DateTime DueDate,
    DateTime? PaidDate, PaymentStatus Status, string? InvoiceNumber,
    string? PaymentMethod, string? Notes, bool IsOverdue);

public record ContractListItem(
    Guid Id, string Code, string Title, Guid CustomerId, string CustomerName,
    ContractStatus Status, decimal Value, DateTime StartDate, DateTime? EndDate, DateTime? SignedDate,
    decimal PaidAmount = 0, decimal RemainingAmount = 0);

public record ContractDetail(
    Guid Id, string Code, string Title, Guid CustomerId, string CustomerName,
    Guid? OpportunityId, Guid? QuoteId, ContractStatus Status, decimal Value, DateTime StartDate,
    DateTime? EndDate, DateTime? SignedDate, string? PaymentTerms, string? Notes, DateTime CreatedAt,
    decimal PaidAmount = 0, decimal RemainingAmount = 0, decimal OverdueAmount = 0,
    IReadOnlyList<ContractPaymentDto>? Payments = null, string? RowVersion = null);

public interface IContractService
{
    Task<PagedResult<ContractListItem>> GetPagedAsync(ContractQuery query, CancellationToken ct = default);
    Task<ContractDetail> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<ContractDetail> CreateAsync(ContractRequest request, CancellationToken ct = default);
    Task<ContractDetail> CreateFromQuoteAsync(Guid quoteId, CreateContractFromQuoteRequest request, CancellationToken ct = default);
    Task<ContractDetail> UpdateAsync(Guid id, ContractRequest request, CancellationToken ct = default);
    Task<ContractDetail> ChangeStatusAsync(Guid id, ContractStatus status, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);

    Task<IReadOnlyList<ContractPaymentDto>> GetPaymentsAsync(Guid contractId, CancellationToken ct = default);
    Task<ContractPaymentDto> AddPaymentAsync(Guid contractId, ContractPaymentRequest request, CancellationToken ct = default);
    Task<ContractPaymentDto> UpdatePaymentAsync(Guid contractId, Guid paymentId, ContractPaymentRequest request, CancellationToken ct = default);
    Task<ContractPaymentDto> MarkPaymentPaidAsync(Guid contractId, Guid paymentId, MarkPaymentPaidRequest request, CancellationToken ct = default);
    Task DeletePaymentAsync(Guid contractId, Guid paymentId, CancellationToken ct = default);
}
