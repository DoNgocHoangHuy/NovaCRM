using NovaCRM.Domain.Common;

namespace NovaCRM.Domain.Entities;

/// <summary>Chỉ tiêu doanh thu (KPI) theo nhân viên và theo tháng.</summary>
public class SalesTarget : BaseEntity
{
    public Guid EmployeeId { get; set; }
    public Employee Employee { get; set; } = null!;
    public int Year { get; set; }
    public int Month { get; set; }
    public decimal TargetAmount { get; set; }
}
