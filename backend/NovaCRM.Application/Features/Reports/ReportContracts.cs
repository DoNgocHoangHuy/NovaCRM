using NovaCRM.Domain.Enums;

namespace NovaCRM.Application.Features.Reports;

public record MonthlyPerformanceDto(int Month, decimal Revenue, decimal Target, int WonDeals, int NewCustomers);
public record FunnelStageDto(OpportunityStage Stage, int Count, decimal Amount, decimal SharePercent);
public record IndustryReportDto(string Industry, int CustomerCount, decimal WonRevenue);
public record CityReportDto(string City, int CustomerCount);
public record TopProductReportDto(string ProductName, decimal TotalQuantity, decimal TotalRevenue);
public record ExpiringContractReportDto(Guid Id, string Code, string Title, string CustomerName, decimal Value, DateTime EndDate, int DaysRemaining);

public record ReportOverviewDto(
    int Year,
    decimal TotalRevenue,
    decimal TotalTarget,
    decimal AchievementPercent,
    int TotalWonDeals,
    int TotalLostDeals,
    decimal WinRatePercent,
    decimal AvgDealSize,
    decimal ActiveContractsValue,
    IReadOnlyList<MonthlyPerformanceDto> MonthlyPerformance,
    IReadOnlyList<FunnelStageDto> ConversionFunnel,
    IReadOnlyList<IndustryReportDto> ByIndustry,
    IReadOnlyList<CityReportDto> ByCity,
    IReadOnlyList<TopProductReportDto> TopProducts,
    IReadOnlyList<ExpiringContractReportDto> ExpiringContracts);

public record CsvFileResult(string FileName, byte[] Content);

public interface IReportService
{
    Task<ReportOverviewDto> GetOverviewAsync(int year, CancellationToken ct = default);
    Task<CsvFileResult> ExportCsvAsync(string entity, int? year, int? month, CancellationToken ct = default);
}
