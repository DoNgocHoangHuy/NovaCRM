using System.Diagnostics;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace NovaCRM.Infrastructure.Persistence;

/// <summary>Kiểm tra kết nối thực tế tới SQL Server / Database cho endpoint /health.</summary>
public class DatabaseHealthCheck(ApplicationDbContext db) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default)
    {
        var sw = Stopwatch.StartNew();
        try
        {
            var canConnect = await db.Database.CanConnectAsync(ct);
            sw.Stop();
            var data = new Dictionary<string, object> { ["elapsedMs"] = sw.ElapsedMilliseconds };
            return canConnect
                ? HealthCheckResult.Healthy("Kết nối cơ sở dữ liệu bình thường.", data)
                : HealthCheckResult.Unhealthy("Không thể kết nối tới cơ sở dữ liệu.", data: data);
        }
        catch (Exception ex)
        {
            sw.Stop();
            return HealthCheckResult.Unhealthy("Lỗi khi kiểm tra kết nối cơ sở dữ liệu.", ex,
                new Dictionary<string, object> { ["elapsedMs"] = sw.ElapsedMilliseconds });
        }
    }
}
