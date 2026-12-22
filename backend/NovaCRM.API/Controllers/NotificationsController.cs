using NovaCRM.Application.Features.Notifications;
using Microsoft.AspNetCore.Mvc;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/notifications")]
public class NotificationsController(INotificationService service) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<NotificationSummaryDto>> Get(CancellationToken ct) =>
        Ok(await service.GetSummaryAsync(ct));
}
