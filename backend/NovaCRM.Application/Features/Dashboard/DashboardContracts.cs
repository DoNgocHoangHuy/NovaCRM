using NovaCRM.Domain.Enums;

namespace NovaCRM.Application.Features.Dashboard;

public record DashboardSummary(
    int TotalCustomers, int NewCustomersThisMonth,
    int OpenOpportunities, decimal PipelineValue, decimal WeightedPipelineValue,
    decimal RevenueThisMonth, decimal RevenueLastMonth, decimal RevenueGrowthPercent,
    decimal WinRatePercent, int ActiveContracts,
    int PendingActivities, int OverdueActivities,
    decimal TargetThisMonth, decimal TargetAchievementPercent);

public record MonthlyRevenuePoint(string Month, decimal Revenue, decimal Target);
public record StageSummary(OpportunityStage Stage, int Count, decimal Amount);
public record TopSalesperson(Guid EmployeeId, string Name, decimal Revenue, int WonDeals);
public record SourceSummary(LeadSource Source, int Count);
public record StatusSummary(CustomerStatus Status, int Count);
public record UpcomingActivity(Guid Id, ActivityType Type, string Subject, DateTime DueDate, string? CustomerName, bool IsOverdue);

public record DashboardDto(
    DashboardSummary Summary,
    IReadOnlyList<MonthlyRevenuePoint> RevenueByMonth,
    IReadOnlyList<StageSummary> PipelineByStage,
    IReadOnlyList<TopSalesperson> TopSalespeople,
    IReadOnlyList<SourceSummary> CustomersBySource,
    IReadOnlyList<StatusSummary> CustomersByStatus,
    IReadOnlyList<UpcomingActivity> UpcomingActivities,
    IReadOnlyList<UpcomingActivity> OverdueActivities);

public interface IDashboardService
{
    Task<DashboardDto> GetAsync(CancellationToken ct = default);
}
