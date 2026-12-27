using NovaCRM.Application.Common;
using NovaCRM.Application.Features.Customers;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/customers")]
public class CustomersController(ICustomerService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<CustomerListItem>>> GetAll([FromQuery] CustomerQuery query, CancellationToken ct) =>
        Ok(await service.GetPagedAsync(query, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<CustomerDetail>> GetById(Guid id, CancellationToken ct) =>
        Ok(await service.GetByIdAsync(id, ct));

    /// <summary>Góc nhìn 360 độ: thông tin, liên hệ, cơ hội, báo giá, hợp đồng, lịch chăm sóc và dòng thời gian hợp nhất.</summary>
    [HttpGet("{id:guid}/overview")]
    public async Task<ActionResult<CustomerOverview>> GetOverview(Guid id, CancellationToken ct) =>
        Ok(await service.GetOverviewAsync(id, ct));

    [HttpPost("transfer")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<TransferCustomersResult>> Transfer(TransferCustomersRequest request, CancellationToken ct) =>
        Ok(await service.TransferAsync(request, ct));

    [HttpPost("import")]
    public async Task<ActionResult<ImportCustomersResult>> Import(ImportCustomersRequest request, CancellationToken ct) =>
        Ok(await service.ImportAsync(request, ct));

    /// <summary>Phân tích file Excel (.xlsx) để xem trước và nhập khách hàng hàng loạt.</summary>
    [HttpPost("parse-excel")]
    [RequestSizeLimit(5 * 1024 * 1024)]
    public ActionResult<List<CustomerRequest>> ParseExcel(IFormFile file)
    {
        if (file is null || file.Length == 0)
            return BadRequest(new ProblemDetails { Status = 400, Title = "Thiếu tệp tải lên", Detail = "Vui lòng chọn file Excel (.xlsx)." });
        if (!file.FileName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new ProblemDetails { Status = 400, Title = "Định dạng không hỗ trợ", Detail = "Chỉ hỗ trợ file Excel định dạng .xlsx." });

        using var stream = file.OpenReadStream();
        return Ok(CustomerExcelHelper.ParseXlsx(stream));
    }

    /// <summary>Tải file Excel mẫu (.xlsx) đúng chuẩn UTF-8 để nhập khách hàng không lỗi font.</summary>
    [HttpGet("import-template.xlsx")]
    public IActionResult DownloadExcelTemplate() =>
        File(
            CustomerExcelHelper.BuildSampleXlsx(),
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "mau-import-khach-hang.xlsx");

    [HttpPost("bulk-delete")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<BulkActionResult>> BulkDelete(BulkIdsRequest request, CancellationToken ct) =>
        Ok(await service.BulkDeleteAsync(request, ct));

    [HttpPost("bulk-status")]
    public async Task<ActionResult<BulkActionResult>> BulkChangeStatus(BulkCustomerStatusRequest request, CancellationToken ct) =>
        Ok(await service.BulkChangeStatusAsync(request, ct));

    [HttpPost]
    public async Task<ActionResult<CustomerDetail>> Create(CustomerRequest request, CancellationToken ct)
    {
        var result = await service.CreateAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<CustomerDetail>> Update(Guid id, CustomerRequest request, CancellationToken ct) =>
        Ok(await service.UpdateAsync(id, request, ct));

    [HttpDelete("{id:guid}")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await service.DeleteAsync(id, ct);
        return NoContent();
    }

    // ---- Người liên hệ ----
    [HttpPost("{id:guid}/contacts")]
    public async Task<ActionResult<ContactDto>> AddContact(Guid id, ContactRequest request, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await service.AddContactAsync(id, request, ct));

    [HttpPut("{id:guid}/contacts/{contactId:guid}")]
    public async Task<ActionResult<ContactDto>> UpdateContact(Guid id, Guid contactId, ContactRequest request, CancellationToken ct) =>
        Ok(await service.UpdateContactAsync(id, contactId, request, ct));

    [HttpDelete("{id:guid}/contacts/{contactId:guid}")]
    public async Task<IActionResult> DeleteContact(Guid id, Guid contactId, CancellationToken ct)
    {
        await service.DeleteContactAsync(id, contactId, ct);
        return NoContent();
    }
}
