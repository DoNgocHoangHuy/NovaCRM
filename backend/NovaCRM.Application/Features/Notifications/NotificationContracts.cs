namespace NovaCRM.Application.Features.Notifications;

public record NotificationItemDto(
    string Id, string Category, string Severity, string Title, string Subtitle, string Link, DateTime Date);

public record NotificationSummaryDto(int TotalCount, int UrgentCount, IReadOnlyList<NotificationItemDto> Items);

public interface INotificationService
{
    Task<NotificationSummaryDto> GetSummaryAsync(CancellationToken ct = default);
}
