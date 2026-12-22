using System.Security.Claims;
using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;

namespace NovaCRM.API.Services;

public class CurrentUser(IHttpContextAccessor accessor) : ICurrentUser
{
    private ClaimsPrincipal? Principal => accessor.HttpContext?.User;

    public string? UserId => Principal?.FindFirst("sub")?.Value ?? Principal?.FindFirst(ClaimTypes.NameIdentifier)?.Value;

    public string? FullName => Principal?.FindFirst("name")?.Value ?? Principal?.FindFirst("email")?.Value;

    public Guid? EmployeeId => Guid.TryParse(Principal?.FindFirst("employee_id")?.Value, out var id) ? id : null;

    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated ?? false;

    public bool CanViewAll => Principal is not null && (Principal.IsInRole(Roles.Admin) || Principal.IsInRole(Roles.Manager));

    public bool IsAdmin => Principal is not null && Principal.IsInRole(Roles.Admin);
}
