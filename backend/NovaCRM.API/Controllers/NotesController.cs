using NovaCRM.Application.Features.Notes;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/notes")]
public class NotesController(INoteService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<NoteDto>>> List(
        [FromQuery] string entityType, [FromQuery] Guid entityId, CancellationToken ct) =>
        Ok(await service.ListAsync(entityType, entityId, ct));

    [HttpPost]
    public async Task<ActionResult<NoteDto>> Create(CreateNoteRequest request, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await service.CreateAsync(request, ct));

    [HttpPatch("{id:guid}/pin")]
    public async Task<ActionResult<NoteDto>> TogglePin(Guid id, CancellationToken ct) =>
        Ok(await service.TogglePinAsync(id, ct));

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await service.DeleteAsync(id, ct);
        return NoContent();
    }
}
