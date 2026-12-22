using System.ComponentModel.DataAnnotations;
using NovaCRM.Application.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Application.Features.Customers;

public class CustomerQuery : PageQuery
{
    public CustomerStatus? Status { get; set; }
    public CustomerType? Type { get; set; }
    public LeadSource? Source { get; set; }
    public Guid? OwnerId { get; set; }
}

public class CustomerRequest
{
    [Required, StringLength(200)] public string Name { get; set; } = string.Empty;
    public CustomerType Type { get; set; } = CustomerType.Company;
    [EmailAddress, StringLength(200)] public string? Email { get; set; }
    [StringLength(30)] public string? Phone { get; set; }
    [StringLength(200)] public string? Website { get; set; }
    [StringLength(30)] public string? TaxCode { get; set; }
    [StringLength(300)] public string? Address { get; set; }
    [StringLength(100)] public string? City { get; set; }
    [StringLength(100)] public string? Industry { get; set; }
    public LeadSource Source { get; set; } = LeadSource.Other;
    public CustomerStatus Status { get; set; } = CustomerStatus.Lead;
    [StringLength(2000)] public string? Notes { get; set; }
    /// <summary>Chỉ Admin/Manager được chỉ định. Với Sales, hệ thống luôn gán chính họ.</summary>
    public Guid? OwnerId { get; set; }
    /// <summary>Base64 RowVersion để kiểm tra chống ghi đè đồng thời.</summary>
    public string? RowVersion { get; set; }
}

public class BulkCustomerStatusRequest : BulkIdsRequest
{
    [Required] public CustomerStatus Status { get; set; }
}

public class ContactRequest
{
    [Required, StringLength(200)] public string FullName { get; set; } = string.Empty;
    [StringLength(100)] public string? Position { get; set; }
    [EmailAddress, StringLength(200)] public string? Email { get; set; }
    [StringLength(30)] public string? Phone { get; set; }
    public bool IsPrimary { get; set; }
}

public record ContactDto(Guid Id, string FullName, string? Position, string? Email, string? Phone, bool IsPrimary);

public record CustomerListItem(
    Guid Id, string Code, string Name, CustomerType Type, string? Email, string? Phone,
    string? Industry, CustomerStatus Status, LeadSource Source,
    Guid? OwnerId, string? OwnerName, DateTime CreatedAt);

public record CustomerDetail(
    Guid Id, string Code, string Name, CustomerType Type, string? Email, string? Phone,
    string? Website, string? TaxCode, string? Address, string? City, string? Industry,
    LeadSource Source, CustomerStatus Status, string? Notes,
    Guid? OwnerId, string? OwnerName, DateTime CreatedAt,
    int OpportunityCount, decimal TotalWonRevenue, IReadOnlyList<ContactDto> Contacts,
    string? RowVersion = null);

public record CustomerOppSummary(Guid Id, string Code, string Title, OpportunityStage Stage, decimal Amount, int Probability, DateTime? ExpectedCloseDate);
public record CustomerQuoteSummary(Guid Id, string Code, QuoteStatus Status, DateTime IssueDate, DateTime ValidUntil, decimal Total);
public record CustomerContractSummary(Guid Id, string Code, string Title, ContractStatus Status, decimal Value, DateTime StartDate, DateTime? EndDate);
public record CustomerActivitySummary(Guid Id, ActivityType Type, string Subject, DateTime DueDate, ActivityStatus Status, Priority Priority, bool IsOverdue);

/// <summary>Dòng thời gian hợp nhất 360° (Ghi chú, Lịch chăm sóc, Cơ hội, Báo giá, Hợp đồng).</summary>
public record TimelineEventDto(string Id, string Kind, string Title, string? Subtitle, string? Author, string? Badge, DateTime Timestamp, string? Link);

/// <summary>Góc nhìn 360 độ về một khách hàng.</summary>
public record CustomerOverview(
    CustomerDetail Customer,
    IReadOnlyList<CustomerOppSummary> Opportunities,
    IReadOnlyList<CustomerQuoteSummary> Quotes,
    IReadOnlyList<CustomerContractSummary> Contracts,
    IReadOnlyList<CustomerActivitySummary> Activities,
    IReadOnlyList<TimelineEventDto> Timeline);

public class TransferCustomersRequest
{
    [Required] public Guid FromEmployeeId { get; set; }
    [Required] public Guid ToEmployeeId { get; set; }
    public bool IncludeOpenOpportunities { get; set; } = true;
    public bool IncludePlannedActivities { get; set; } = true;
}

public record TransferCustomersResult(int CustomersTransferred, int OpportunitiesTransferred, int ActivitiesTransferred);

public class ImportCustomersRequest
{
    [Required, MinLength(1), MaxLength(500)]
    public List<CustomerRequest> Items { get; set; } = [];
}

public record ImportCustomersResult(int Imported, int Skipped, IReadOnlyList<string> Errors);

public interface ICustomerService
{
    Task<PagedResult<CustomerListItem>> GetPagedAsync(CustomerQuery query, CancellationToken ct = default);
    Task<CustomerDetail> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<CustomerOverview> GetOverviewAsync(Guid id, CancellationToken ct = default);
    Task<CustomerDetail> CreateAsync(CustomerRequest request, CancellationToken ct = default);
    Task<CustomerDetail> UpdateAsync(Guid id, CustomerRequest request, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
    Task<BulkActionResult> BulkDeleteAsync(BulkIdsRequest request, CancellationToken ct = default);
    Task<BulkActionResult> BulkChangeStatusAsync(BulkCustomerStatusRequest request, CancellationToken ct = default);
    Task<TransferCustomersResult> TransferAsync(TransferCustomersRequest request, CancellationToken ct = default);
    Task<ImportCustomersResult> ImportAsync(ImportCustomersRequest request, CancellationToken ct = default);

    Task<ContactDto> AddContactAsync(Guid customerId, ContactRequest request, CancellationToken ct = default);
    Task<ContactDto> UpdateContactAsync(Guid customerId, Guid contactId, ContactRequest request, CancellationToken ct = default);
    Task DeleteContactAsync(Guid customerId, Guid contactId, CancellationToken ct = default);
}
