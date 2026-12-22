using NovaCRM.Application.Common;
using NovaCRM.Application.Features.Opportunities;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/opportunities")]
public class OpportunitiesController(IOpportunityService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<OpportunityListItem>>> GetAll([FromQuery] OpportunityQuery query, CancellationToken ct) =>
        Ok(await service.GetPagedAsync(query, ct));

    /// <summary>Dữ liệu cho bảng Kanban pipeline, nhóm theo giai đoạn.</summary>
    [HttpGet("pipeline")]
    public async Task<ActionResult<IReadOnlyList<PipelineStageDto>>> Pipeline(CancellationToken ct) =>
        Ok(await service.GetPipelineAsync(ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<OpportunityDetail>> GetById(Guid id, CancellationToken ct) =>
        Ok(await service.GetByIdAsync(id, ct));

    [HttpPost]
    public async Task<ActionResult<OpportunityDetail>> Create(OpportunityRequest request, CancellationToken ct)
    {
        var result = await service.CreateAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<OpportunityDetail>> Update(Guid id, OpportunityRequest request, CancellationToken ct) =>
        Ok(await service.UpdateAsync(id, request, ct));

    /// <summary>Kéo thả giữa các cột pipeline / chốt Thắng / Thất bại.</summary>
    [HttpPatch("{id:guid}/stage")]
    public async Task<ActionResult<OpportunityDetail>> ChangeStage(Guid id, ChangeStageRequest request, CancellationToken ct) =>
        Ok(await service.ChangeStageAsync(id, request, ct));

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await service.DeleteAsync(id, ct);
        return NoContent();
    }
}
