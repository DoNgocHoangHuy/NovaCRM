using System.Net;
using System.Net.Mail;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using NovaCRM.Application.Common.Interfaces;

namespace NovaCRM.Infrastructure.Services;

public class SmtpSettings
{
    public const string SectionName = "Smtp";
    public string Host { get; set; } = string.Empty;
    public int Port { get; set; } = 587;
    public bool EnableSsl { get; set; } = true;
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public string FromEmail { get; set; } = "noreply@novacrm.local";
    public string FromName { get; set; } = "NovaCRM";
}

public class SmtpEmailSender(
    IOptions<SmtpSettings> options,
    IHostEnvironment env,
    ILogger<SmtpEmailSender> logger) : IEmailSender
{
    private readonly SmtpSettings _cfg = options.Value;

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_cfg.Host) || env.IsDevelopment();

    public async Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(_cfg.Host))
        {
            if (env.IsDevelopment())
            {
                // Ở môi trường Dev, developer đọc liên kết/nội dung từ server console log (không trả ra HTTP response).
                logger.LogInformation("[Email-DevFallback] To: {To} | Subject: {Subject} | Body: {Body}",
                    toEmail, subject, htmlBody);
            }
            else
            {
                logger.LogWarning("[Email-Skipped] SMTP chưa được cấu hình ở Production. To: {To} | Subject: {Subject}",
                    toEmail, subject);
            }
            return;
        }

        using var msg = new MailMessage
        {
            From = new MailAddress(_cfg.FromEmail, _cfg.FromName),
            Subject = subject,
            Body = htmlBody,
            IsBodyHtml = true
        };
        msg.To.Add(toEmail);

        using var client = new SmtpClient(_cfg.Host, _cfg.Port)
        {
            EnableSsl = _cfg.EnableSsl,
            Timeout = 15_000
        };
        if (!string.IsNullOrWhiteSpace(_cfg.Username))
            client.Credentials = new NetworkCredential(_cfg.Username, _cfg.Password);

        await client.SendMailAsync(msg, ct);
        logger.LogInformation("Đã gửi email tới {To} với tiêu đề '{Subject}'", toEmail, subject);
    }
}
