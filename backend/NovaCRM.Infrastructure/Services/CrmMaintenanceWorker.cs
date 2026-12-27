using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Entities;
using NovaCRM.Domain.Enums;
using NovaCRM.Infrastructure.Persistence;

namespace NovaCRM.Infrastructure.Services;

/// <summary>
/// Tác vụ nền chạy định kỳ:
/// 1) Tự động chuyển Báo giá quá hạn sang Expired (hết hiệu lực sau khi kết thúc ngày ValidUntil).
/// 2) Tự động chuyển Đợt thanh toán quá hạn sang Overdue (sau khi kết thúc ngày DueDate).
/// 3) Gửi email nhắc việc mỗi ngày cho từng nhân viên (cô lập lỗi theo từng người, tự thử lại nếu lỗi).
/// </summary>
public class CrmMaintenanceWorker(
    IServiceScopeFactory scopeFactory,
    IConfiguration config,
    ILogger<CrmMaintenanceWorker> logger) : BackgroundService
{
    private DateOnly _reminderDate = DateOnly.MinValue;
    private readonly HashSet<Guid> _remindedEmployeesToday = [];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!config.GetValue("BackgroundJobs:Enabled", true))
        {
            logger.LogInformation("CrmMaintenanceWorker đang tắt theo cấu hình BackgroundJobs:Enabled=false.");
            return;
        }

        var intervalMinutes = Math.Clamp(config.GetValue("BackgroundJobs:IntervalMinutes", 15), 1, 1440);
        try { await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken); } catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunCycleAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Lỗi trong chu kỳ CrmMaintenanceWorker.");
            }

            try { await Task.Delay(TimeSpan.FromMinutes(intervalMinutes), stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }

    public async Task<(int ExpiredQuotes, int OverduePayments, int ReminderEmails)> RunCycleAsync(CancellationToken ct = default)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var emailSender = scope.ServiceProvider.GetRequiredService<IEmailSender>();
        var realtime = scope.ServiceProvider.GetService<IRealtimeNotifier>();

        var now = DateTime.UtcNow;
        var todayStart = BusinessTime.TodayStartUtc(); // Báo giá hiệu lực đến 11/12 vẫn hợp lệ trọn ngày 11/12 giờ Việt Nam, chỉ hết hạn từ 00:00 ngày 12/12 giờ VN

        // 1. Tự chuyển báo giá hết hạn
        var expiredQuotes = await db.Quotes
            .Where(q => (q.Status == QuoteStatus.Draft || q.Status == QuoteStatus.Sent || q.Status == QuoteStatus.PendingApproval)
                        && q.ValidUntil < todayStart)
            .ToListAsync(ct);

        foreach (var q in expiredQuotes)
        {
            q.Status = QuoteStatus.Expired;
            db.AuditLogs.Add(new AuditLog
            {
                UserName = "Hệ thống (Worker)",
                Action = "AutoExpired",
                EntityType = "Quote",
                EntityId = q.Id.ToString(),
                EntityCode = q.Code,
                Summary = $"Tự động chuyển báo giá {q.Code} sang Hết hạn",
                CreatedAt = now
            });
        }

        // 2. Tự chuyển đợt thanh toán quá hạn (sau khi kết thúc ngày DueDate, bỏ qua HĐ Nháp/Chấm dứt/đã xoá)
        var overduePayments = await db.ContractPayments
            .Where(p => p.Status == PaymentStatus.Pending
                        && p.DueDate < todayStart
                        && !p.Contract.IsDeleted
                        && p.Contract.Status != ContractStatus.Draft
                        && p.Contract.Status != ContractStatus.Terminated)
            .ToListAsync(ct);

        foreach (var p in overduePayments)
        {
            p.Status = PaymentStatus.Overdue;
        }

        // 2b. Dọn RefreshToken đã hết hạn hoặc thu hồi quá 30 ngày
        var tokenCutoff = now.AddDays(-30);
        var staleTokens = await db.RefreshTokens
            .Where(t => (t.RevokedAt != null && t.RevokedAt < tokenCutoff) || t.ExpiresAt < tokenCutoff)
            .Take(500)
            .ToListAsync(ct);
        if (staleTokens.Count > 0)
            db.RefreshTokens.RemoveRange(staleTokens);

        if (expiredQuotes.Count > 0 || overduePayments.Count > 0 || staleTokens.Count > 0)
        {
            await db.SaveChangesAsync(ct);
            if (expiredQuotes.Count > 0 || overduePayments.Count > 0)
            {
                logger.LogInformation("CrmMaintenanceWorker: {Quotes} báo giá hết hạn, {Payments} đợt thanh toán quá hạn.",
                    expiredQuotes.Count, overduePayments.Count);

                if (realtime is not null)
                    await realtime.NotifyAllAsync("NotificationUpdated", new { reason = "maintenance" }, ct);
            }
        }

        // 3. Nhắc việc buổi sáng qua email cho từng nhân viên đang hoạt động (chống gửi lặp kể cả khi restart server)
        var remindersSent = 0;
        var nowVn = BusinessTime.ToVietnamTime(now);
        var today = DateOnly.FromDateTime(nowVn);
        if (_reminderDate != today)
        {
            _reminderDate = today;
            _remindedEmployeesToday.Clear();
        }

        var reminderHour = Math.Clamp(config.GetValue("BackgroundJobs:ReminderHourVietnam", 7), 0, 23);
        if (config.GetValue("BackgroundJobs:SendDailyReminders", true) && nowVn.Hour >= reminderHour && emailSender.IsConfigured)
        {
            var dayCode = today.ToString("yyyy-MM-dd");
            var alreadyLoggedToday = (await db.AuditLogs
                .Where(l => l.Action == "DailyReminder" && l.EntityType == "Employee" && l.EntityCode == dayCode && l.EntityId != null)
                .Select(l => l.EntityId!)
                .ToListAsync(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);

            var tomorrow = todayStart.AddDays(1);
            var dueActivities = await db.Activities
                .Where(a => a.Status == ActivityStatus.Planned
                            && a.DueDate < tomorrow
                            && a.AssignedToId != null
                            && a.AssignedTo != null
                            && a.AssignedTo.IsActive)
                .Select(a => new
                {
                    EmployeeId = a.AssignedToId!.Value,
                    EmployeeEmail = a.AssignedTo!.Email,
                    EmployeeName = a.AssignedTo!.FullName,
                    a.Subject,
                    a.DueDate,
                    CustomerName = a.Customer != null ? a.Customer.Name : null
                })
                .ToListAsync(ct);

            foreach (var group in dueActivities.GroupBy(x => new { x.EmployeeId, x.EmployeeEmail, x.EmployeeName }))
            {
                var empIdStr = group.Key.EmployeeId.ToString();
                if (_remindedEmployeesToday.Contains(group.Key.EmployeeId) || alreadyLoggedToday.Contains(empIdStr)) continue;
                if (string.IsNullOrWhiteSpace(group.Key.EmployeeEmail)) continue;

                var rows = string.Join("", group.OrderBy(x => x.DueDate).Select(a =>
                    $"<li><strong>{System.Net.WebUtility.HtmlEncode(a.Subject)}</strong>" +
                    $"{(a.CustomerName is not null ? $" — {System.Net.WebUtility.HtmlEncode(a.CustomerName)}" : "")} " +
                    $"({BusinessTime.FormatDateTime(a.DueDate)})</li>"));

                var html = $"""
                    <div style="font-family:'Be Vietnam Pro','Segoe UI',Arial,sans-serif;line-height:1.6;color:#0f172a">
                      <h3 style="color:#0f766e">Nhắc việc NovaCRM hôm nay ({today:dd/MM/yyyy})</h3>
                      <p>Xin chào <strong>{System.Net.WebUtility.HtmlEncode(group.Key.EmployeeName)}</strong>, bạn có {group.Count()} công việc cần xử lý:</p>
                      <ul>{rows}</ul>
                    </div>
                    """;

                try
                {
                    await emailSender.SendAsync(group.Key.EmployeeEmail, $"[NovaCRM] Bạn có {group.Count()} lịch chăm sóc cần xử lý", html, ct);
                    _remindedEmployeesToday.Add(group.Key.EmployeeId);
                    db.AuditLogs.Add(new AuditLog
                    {
                        UserName = "Hệ thống (Worker)",
                        Action = "DailyReminder",
                        EntityType = "Employee",
                        EntityId = empIdStr,
                        EntityCode = dayCode,
                        Summary = $"Gửi email nhắc {group.Count()} lịch chăm sóc cho {group.Key.EmployeeName}",
                        CreatedAt = now
                    });
                    await db.SaveChangesAsync(ct);
                    remindersSent++;
                }
                catch (Exception ex)
                {
                    logger.LogWarning(ex, "Không gửi được email nhắc việc cho {Email}; sẽ thử lại ở chu kỳ tiếp theo.", group.Key.EmployeeEmail);
                }
            }
        }

        return (expiredQuotes.Count, overduePayments.Count, remindersSent);
    }
}
