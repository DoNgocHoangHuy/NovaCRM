using NovaCRM.Application.Features.Search;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/search")]
public class SearchController(ISearchService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<SearchHitDto>>> Search([FromQuery] string q, CancellationToken ct) =>
        Ok(await service.SearchAsync(q, ct));
}
