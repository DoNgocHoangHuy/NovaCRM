using NovaCRM.Application.Common;
using NovaCRM.Application.Features.Contracts;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/contracts")]
public class ContractsController(IContractService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<PagedResult<ContractListItem>>> GetAll([FromQuery] ContractQuery query, CancellationToken ct) =>
        Ok(await service.GetPagedAsync(query, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ContractDetail>> GetById(Guid id, CancellationToken ct) =>
        Ok(await service.GetByIdAsync(id, ct));

    [HttpPost]
    public async Task<ActionResult<ContractDetail>> Create(ContractRequest request, CancellationToken ct)
    {
        var result = await service.CreateAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
    }

    [HttpPost("from-quote/{quoteId:guid}")]
    public async Task<ActionResult<ContractDetail>> CreateFromQuote(Guid quoteId, CreateContractFromQuoteRequest request, CancellationToken ct)
    {
        var result = await service.CreateFromQuoteAsync(quoteId, request, ct);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<ContractDetail>> Update(Guid id, ContractRequest request, CancellationToken ct) =>
        Ok(await service.UpdateAsync(id, request, ct));

    [HttpPatch("{id:guid}/status")]
    public async Task<ActionResult<ContractDetail>> ChangeStatus(Guid id, ChangeContractStatusRequest request, CancellationToken ct) =>
        Ok(await service.ChangeStatusAsync(id, request.Status, ct));

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await service.DeleteAsync(id, ct);
        return NoContent();
    }

    // ---- Đợt thanh toán / Công nợ ----
    [HttpGet("{id:guid}/payments")]
    public async Task<ActionResult<IReadOnlyList<ContractPaymentDto>>> GetPayments(Guid id, CancellationToken ct) =>
        Ok(await service.GetPaymentsAsync(id, ct));

    [HttpPost("{id:guid}/payments")]
    public async Task<ActionResult<ContractPaymentDto>> AddPayment(Guid id, ContractPaymentRequest request, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await service.AddPaymentAsync(id, request, ct));

    [HttpPut("{id:guid}/payments/{paymentId:guid}")]
    public async Task<ActionResult<ContractPaymentDto>> UpdatePayment(Guid id, Guid paymentId, ContractPaymentRequest request, CancellationToken ct) =>
        Ok(await service.UpdatePaymentAsync(id, paymentId, request, ct));

    [HttpPatch("{id:guid}/payments/{paymentId:guid}/pay")]
    public async Task<ActionResult<ContractPaymentDto>> MarkPaid(Guid id, Guid paymentId, MarkPaymentPaidRequest request, CancellationToken ct) =>
        Ok(await service.MarkPaymentPaidAsync(id, paymentId, request, ct));

    [HttpDelete("{id:guid}/payments/{paymentId:guid}")]
    public async Task<IActionResult> DeletePayment(Guid id, Guid paymentId, CancellationToken ct)
    {
        await service.DeletePaymentAsync(id, paymentId, ct);
        return NoContent();
    }
}
