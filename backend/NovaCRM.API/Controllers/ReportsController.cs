using NovaCRM.Application.Common;
using NovaCRM.Application.Features.Reports;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/reports")]
public class ReportsController(IReportService service) : ControllerBase
{
    [HttpGet("overview")]
    public async Task<ActionResult<ReportOverviewDto>> Overview([FromQuery] int? year, CancellationToken ct) =>
        Ok(await service.GetOverviewAsync(year ?? BusinessTime.NowVietnam.Year, ct));

    /// <summary>Xuất file CSV (UTF-8 BOM mở chuẩn trong Excel) cho customers, opportunities, quotes, contracts, kpi.</summary>
    [HttpGet("export/{entity}")]
    public async Task<IActionResult> Export(string entity, [FromQuery] int? year, [FromQuery] int? month, CancellationToken ct)
    {
        var file = await service.ExportCsvAsync(entity, year, month, ct);
        return File(file.Content, "text/csv; charset=utf-8", file.FileName);
    }
}
