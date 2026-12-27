namespace NovaCRM.Application.Common.Interfaces;

public interface IEmailSender
{
    /// <summary>Cho biết hệ thống có sẵn sàng gửi email hay không (Dev fallback vẫn trả true).</summary>
    bool IsConfigured => true;

    Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken ct = default);
}
