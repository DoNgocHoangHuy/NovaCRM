using System.ComponentModel.DataAnnotations;

namespace NovaCRM.Application.Features.Kpi;

public class SetTargetRequest
{
    [Required] public Guid EmployeeId { get; set; }
    [Range(2000, 2100)] public int Year { get; set; }
    [Range(1, 12)] public int Month { get; set; }
    [Range(0, 1_000_000_000_000)] public decimal TargetAmount { get; set; }
}

public record SalesTargetDto(Guid Id, Guid EmployeeId, string EmployeeName, int Year, int Month, decimal TargetAmount);

/// <summary>KPI của một nhân viên trong một tháng.</summary>
public record EmployeeKpiDto(
    Guid EmployeeId, string EmployeeName, decimal Target, decimal Actual, decimal AchievementPercent,
    int WonDeals, int OpenOpportunities, decimal OpenPipelineValue);

public record MonthlyKpiDto(int Month, decimal Target, decimal Actual, decimal AchievementPercent);

public interface IKpiService
{
    /// <summary>KPI tất cả nhân viên (Sales chỉ thấy chính mình) trong tháng.</summary>
    Task<IReadOnlyList<EmployeeKpiDto>> GetMonthlyKpiAsync(int year, int month, CancellationToken ct = default);
    /// <summary>KPI 12 tháng của một nhân viên trong năm.</summary>
    Task<IReadOnlyList<MonthlyKpiDto>> GetEmployeeYearAsync(Guid employeeId, int year, CancellationToken ct = default);
    Task<SalesTargetDto> SetTargetAsync(SetTargetRequest request, CancellationToken ct = default);
}
