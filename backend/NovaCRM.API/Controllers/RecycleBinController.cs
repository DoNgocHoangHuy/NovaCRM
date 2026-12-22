using NovaCRM.Application.Common;
using NovaCRM.Application.Features.RecycleBin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/recycle-bin")]
[Authorize(Roles = Roles.Managers)]
public class RecycleBinController(IRecycleBinService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<DeletedRecordDto>>> GetDeleted([FromQuery] RecycleBinQuery query, CancellationToken ct) =>
        Ok(await service.GetDeletedAsync(query, ct));

    [HttpPost("{entityType}/{id:guid}/restore")]
    public async Task<IActionResult> Restore(string entityType, Guid id, CancellationToken ct)
    {
        await service.RestoreAsync(entityType, id, ct);
        return NoContent();
    }

    [HttpDelete("{entityType}/{id:guid}")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> Purge(string entityType, Guid id, CancellationToken ct)
    {
        await service.PurgeAsync(entityType, id, ct);
        return NoContent();
    }
}
