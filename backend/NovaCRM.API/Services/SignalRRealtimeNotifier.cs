using Microsoft.AspNetCore.SignalR;
using NovaCRM.API.Hubs;
using NovaCRM.Application.Common.Interfaces;

namespace NovaCRM.API.Services;

public class SignalRRealtimeNotifier(IHubContext<CrmHub> hub) : IRealtimeNotifier
{
    public Task NotifyAllAsync(string eventName, object payload, CancellationToken ct = default) =>
        hub.Clients.All.SendAsync(eventName, payload, ct);

    public Task NotifyUserAsync(string userId, string eventName, object payload, CancellationToken ct = default) =>
        hub.Clients.Group($"user:{userId}").SendAsync(eventName, payload, ct);

    public Task NotifyRoleAsync(string role, string eventName, object payload, CancellationToken ct = default) =>
        hub.Clients.Group($"role:{role}").SendAsync(eventName, payload, ct);
}
