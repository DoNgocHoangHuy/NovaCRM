namespace NovaCRM.Application.Common.Interfaces;

/// <summary>Gửi sự kiện real-time qua SignalR (thông báo, cập nhật Kanban, phê duyệt báo giá).</summary>
public interface IRealtimeNotifier
{
    Task NotifyAllAsync(string eventName, object payload, CancellationToken ct = default);
    Task NotifyUserAsync(string userId, string eventName, object payload, CancellationToken ct = default);
    Task NotifyRoleAsync(string role, string eventName, object payload, CancellationToken ct = default);
}
