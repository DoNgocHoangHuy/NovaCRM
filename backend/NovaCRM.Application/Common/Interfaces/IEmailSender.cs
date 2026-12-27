namespace NovaCRM.Application.Common.Interfaces;

public record EmailAttachment(string FileName, byte[] Content, string ContentType = "application/pdf");

public record EmailMessage(
    string ToEmail,
    string Subject,
    string HtmlBody,
    IReadOnlyList<EmailAttachment>? Attachments = null);

public interface IEmailSender
{
    /// <summary>Cho biết hệ thống có sẵn sàng gửi email hay không (Dev fallback vẫn trả true).</summary>
    bool IsConfigured => true;

    Task SendAsync(
        string toEmail,
        string subject,
        string htmlBody,
        CancellationToken ct = default,
        IReadOnlyList<EmailAttachment>? attachments = null);
}

/// <summary>Hàng đợi gửi email bất đồng bộ chạy nền (giúp /forgot-password phản hồi đồng đều, không lộ timing).</summary>
public interface IBackgroundEmailQueue
{
    ValueTask EnqueueAsync(EmailMessage message, CancellationToken ct = default);
}
