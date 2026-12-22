using NovaCRM.Application.Common;
using NovaCRM.Application.Features.Kpi;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/kpi")]
public class KpiController(IKpiService service) : ControllerBase
{
    /// <summary>KPI các nhân viên trong một tháng (mặc định tháng hiện tại).</summary>
    [HttpGet("monthly")]
    public async Task<ActionResult<IReadOnlyList<EmployeeKpiDto>>> Monthly(
        [FromQuery] int? year, [FromQuery] int? month, CancellationToken ct)
    {
        var now = BusinessTime.NowVietnam;
        return Ok(await service.GetMonthlyKpiAsync(year ?? now.Year, month ?? now.Month, ct));
    }

    /// <summary>KPI 12 tháng của một nhân viên.</summary>
    [HttpGet("employees/{employeeId:guid}")]
    public async Task<ActionResult<IReadOnlyList<MonthlyKpiDto>>> EmployeeYear(
        Guid employeeId, [FromQuery] int? year, CancellationToken ct) =>
        Ok(await service.GetEmployeeYearAsync(employeeId, year ?? BusinessTime.NowVietnam.Year, ct));

    /// <summary>Đặt/cập nhật chỉ tiêu doanh thu tháng cho nhân viên.</summary>
    [HttpPut("targets")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<SalesTargetDto>> SetTarget(SetTargetRequest request, CancellationToken ct) =>
        Ok(await service.SetTargetAsync(request, ct));
}
