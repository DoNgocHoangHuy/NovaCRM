using NovaCRM.Application.Common;
using NovaCRM.Application.Features.Activities;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

/// <summary>Lịch chăm sóc khách hàng.</summary>
[ApiController]
[Route("api/activities")]
public class ActivitiesController(IActivityService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<ActivityDto>>> GetAll([FromQuery] ActivityQuery query, CancellationToken ct) =>
        Ok(await service.GetPagedAsync(query, ct));

    /// <summary>Dữ liệu cho giao diện lịch: /api/activities/calendar?fromDate=2026-11-01&amp;toDate=2026-11-30</summary>
    [HttpGet("calendar")]
    public async Task<ActionResult<IReadOnlyList<ActivityDto>>> Calendar(
        [FromQuery] DateTime fromDate, [FromQuery] DateTime toDate, [FromQuery] Guid? assignedToId, CancellationToken ct) =>
        Ok(await service.GetCalendarAsync(fromDate, toDate, assignedToId, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ActivityDto>> GetById(Guid id, CancellationToken ct) =>
        Ok(await service.GetByIdAsync(id, ct));

    [HttpPost]
    public async Task<ActionResult<ActivityDto>> Create(ActivityRequest request, CancellationToken ct)
    {
        var result = await service.CreateAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<ActivityDto>> Update(Guid id, ActivityRequest request, CancellationToken ct) =>
        Ok(await service.UpdateAsync(id, request, ct));

    [HttpPost("{id:guid}/complete")]
    public async Task<ActionResult<ActivityDto>> Complete(Guid id, CancellationToken ct) =>
        Ok(await service.CompleteAsync(id, ct));

    [HttpPost("{id:guid}/cancel")]
    public async Task<ActionResult<ActivityDto>> Cancel(Guid id, CancellationToken ct) =>
        Ok(await service.CancelAsync(id, ct));

    [HttpPost("bulk-complete")]
    public async Task<ActionResult<BulkActionResult>> BulkComplete(BulkIdsRequest request, CancellationToken ct) =>
        Ok(await service.BulkCompleteAsync(request, ct));

    [HttpPost("bulk-delete")]
    public async Task<ActionResult<BulkActionResult>> BulkDelete(BulkIdsRequest request, CancellationToken ct) =>
        Ok(await service.BulkDeleteAsync(request, ct));

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await service.DeleteAsync(id, ct);
        return NoContent();
    }
}
