using NovaCRM.Domain.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Domain.Entities;

public class Customer : BaseEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public CustomerType Type { get; set; } = CustomerType.Company;
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? Website { get; set; }
    public string? TaxCode { get; set; }
    public string? Address { get; set; }
    public string? City { get; set; }
    public string? Industry { get; set; }
    public LeadSource Source { get; set; } = LeadSource.Other;
    public CustomerStatus Status { get; set; } = CustomerStatus.Lead;
    public string? Notes { get; set; }
    /// <summary>Chuỗi tìm kiếm không dấu tiếng Việt (tự đồng bộ khi lưu).</summary>
    public string SearchText { get; set; } = string.Empty;

    public Guid? OwnerId { get; set; }
    public Employee? Owner { get; set; }

    public ICollection<Contact> Contacts { get; set; } = new List<Contact>();
    public ICollection<Opportunity> Opportunities { get; set; } = new List<Opportunity>();
    public ICollection<Contract> Contracts { get; set; } = new List<Contract>();
    public ICollection<Activity> Activities { get; set; } = new List<Activity>();
}
