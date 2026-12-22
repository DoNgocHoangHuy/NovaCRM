using NovaCRM.Domain.Common;

namespace NovaCRM.Domain.Entities;

/// <summary>Người liên hệ của khách hàng (đặc biệt với khách hàng doanh nghiệp).</summary>
public class Contact : BaseEntity
{
    public Guid CustomerId { get; set; }
    public Customer Customer { get; set; } = null!;
    public string FullName { get; set; } = string.Empty;
    public string? Position { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public bool IsPrimary { get; set; }
}
