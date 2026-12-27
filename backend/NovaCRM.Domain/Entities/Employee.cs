using NovaCRM.Domain.Common;

namespace NovaCRM.Domain.Entities;

/// <summary>Nhân viên kinh doanh. Liên kết với tài khoản đăng nhập qua UserId (Identity).</summary>
public class Employee : BaseEntity
{
    public string Code { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string? Department { get; set; }
    public string? Position { get; set; }
    public string? UserId { get; set; }
    public string? AvatarUrl { get; set; }
    public bool IsActive { get; set; } = true;
    public string SearchText { get; set; } = string.Empty;

    public ICollection<Customer> Customers { get; set; } = new List<Customer>();
    public ICollection<Opportunity> Opportunities { get; set; } = new List<Opportunity>();
    public ICollection<Activity> Activities { get; set; } = new List<Activity>();
    public ICollection<SalesTarget> Targets { get; set; } = new List<SalesTarget>();
}
