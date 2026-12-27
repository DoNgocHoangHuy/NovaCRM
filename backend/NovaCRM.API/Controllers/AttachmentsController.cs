using NovaCRM.Application.Features.Attachments;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/attachments")]
public class AttachmentsController(IAttachmentService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<AttachmentDto>>> List(
        [FromQuery] string entityType, [FromQuery] Guid entityId, CancellationToken ct) =>
        Ok(await service.ListAsync(entityType, entityId, ct));

    [HttpPost]
    [RequestSizeLimit(12_000_000)]
    public async Task<ActionResult<AttachmentDto>> Upload(
        [FromForm] string entityType,
        [FromForm] Guid entityId,
        [FromForm] string? category,
        IFormFile file,
        CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            return BadRequest(new { detail = "Vui lòng chọn tệp để tải lên." });

        await using var stream = file.OpenReadStream();
        var dto = await service.UploadAsync(entityType, entityId, file.FileName, file.ContentType, file.Length, stream, category ?? "Document", ct);
        return StatusCode(StatusCodes.Status201Created, dto);
    }

    [HttpPost("avatar")]
    [RequestSizeLimit(5_500_000)]
    public async Task<ActionResult<object>> UploadMyAvatar(IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            return BadRequest(new { detail = "Vui lòng chọn ảnh đại diện." });

        await using var stream = file.OpenReadStream();
        var url = await service.UploadMyAvatarAsync(file.FileName, file.ContentType, file.Length, stream, ct);
        return Ok(new { avatarUrl = url });
    }

    /// <summary>Phục vụ ảnh đại diện nhân viên cho thẻ &lt;img&gt; (chỉ trả tệp Category=Avatar định dạng ảnh).</summary>
    [HttpGet("avatars/{id:guid}")]
    [AllowAnonymous]
    [ResponseCache(Duration = 3600, Location = ResponseCacheLocation.Any)]
    public async Task<IActionResult> GetAvatar(Guid id, CancellationToken ct)
    {
        var result = await service.DownloadAvatarAsync(id, ct);
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(result.Stream, result.ContentType);
    }

    [HttpGet("{id:guid}/download")]
    public async Task<IActionResult> Download(Guid id, CancellationToken ct)
    {
        var result = await service.DownloadAsync(id, ct);
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(result.Stream, result.ContentType, result.FileName);
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await service.DeleteAsync(id, ct);
        return NoContent();
    }
}
