using NovaCRM.Application.Common;
using NovaCRM.Application.Features.AuditLogs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

/// <summary>Nhật ký thao tác hệ thống (chỉ Admin/Manager).</summary>
[ApiController]
[Route("api/audit-logs")]
[Authorize(Roles = Roles.Managers)]
public class AuditLogsController(IAuditLogService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<AuditLogDto>>> GetAll([FromQuery] AuditLogQuery query, CancellationToken ct) =>
        Ok(await service.GetPagedAsync(query, ct));
}
