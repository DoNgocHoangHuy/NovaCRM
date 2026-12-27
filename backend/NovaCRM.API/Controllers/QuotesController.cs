using NovaCRM.Application.Common;
using NovaCRM.Application.Features.Quotes;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/quotes")]
public class QuotesController(IQuoteService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<QuoteListItem>>> GetAll([FromQuery] QuoteQuery query, CancellationToken ct) =>
        Ok(await service.GetPagedAsync(query, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<QuoteDetail>> GetById(Guid id, CancellationToken ct) =>
        Ok(await service.GetByIdAsync(id, ct));

    [HttpPost]
    public async Task<ActionResult<QuoteDetail>> Create(QuoteRequest request, CancellationToken ct)
    {
        var result = await service.CreateAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<QuoteDetail>> Update(Guid id, QuoteRequest request, CancellationToken ct) =>
        Ok(await service.UpdateAsync(id, request, ct));

    [HttpPatch("{id:guid}/status")]
    public async Task<ActionResult<QuoteDetail>> ChangeStatus(Guid id, ChangeQuoteStatusRequest request, CancellationToken ct) =>
        Ok(await service.ChangeStatusAsync(id, request.Status, ct));

    /// <summary>Sales gửi báo giá chiết khấu cao / giá trị lớn lên Quản lý phê duyệt.</summary>
    [HttpPost("{id:guid}/submit-approval")]
    public async Task<ActionResult<QuoteDetail>> SubmitApproval(Guid id, CancellationToken ct) =>
        Ok(await service.SubmitForApprovalAsync(id, ct));

    /// <summary>Manager/Admin phê duyệt báo giá.</summary>
    [HttpPost("{id:guid}/approve")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<QuoteDetail>> Approve(Guid id, QuoteApprovalDecisionRequest request, CancellationToken ct) =>
        Ok(await service.ApproveAsync(id, request, ct));

    /// <summary>Manager/Admin từ chối phê duyệt báo giá.</summary>
    [HttpPost("{id:guid}/reject-approval")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<QuoteDetail>> RejectApproval(Guid id, QuoteApprovalDecisionRequest request, CancellationToken ct) =>
        Ok(await service.RejectApprovalAsync(id, request, ct));

    /// <summary>Nhân bản báo giá thành bản Nháp mới để chỉnh sửa và gửi lại.</summary>
    [HttpPost("{id:guid}/clone")]
    public async Task<ActionResult<QuoteDetail>> Clone(Guid id, CancellationToken ct)
    {
        var result = await service.CloneAsync(id, ct);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
    }

    /// <summary>Xuất file PDF báo giá chính thức từ máy chủ.</summary>
    [HttpGet("{id:guid}/pdf")]
    public async Task<IActionResult> ExportPdf(Guid id, CancellationToken ct)
    {
        var (pdfBytes, fileName) = await service.ExportPdfAsync(id, ct);
        return File(pdfBytes, "application/pdf", fileName);
    }

    /// <summary>Gửi trực tiếp báo giá qua email cho khách hàng (tự động đính kèm file PDF).</summary>
    [HttpPost("{id:guid}/send-email")]
    public async Task<IActionResult> SendEmail(Guid id, SendQuoteEmailRequest request, CancellationToken ct)
    {
        await service.SendToCustomerEmailAsync(id, request, ct);
        return NoContent();
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await service.DeleteAsync(id, ct);
        return NoContent();
    }
}
