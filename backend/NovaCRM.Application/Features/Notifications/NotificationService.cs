using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Notifications;

public class NotificationService(IApplicationDbContext db, ICurrentUser user, CrmSettings settings) : INotificationService
{
    public async Task<NotificationSummaryDto> GetSummaryAsync(CancellationToken ct = default)
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        var now = DateTime.UtcNow;
        var todayVn = BusinessTime.ToVietnamDate(now);
        var todayStart = BusinessTime.StartOfDayUtc(todayVn);
        var todayEnd = todayStart.AddDays(1);
        var items = new List<NotificationItemDto>();

        // 0. Báo giá chờ Manager/Admin phê duyệt
        if (all)
        {
            var pendingQuotes = await db.Quotes
                .Where(q => q.Status == QuoteStatus.PendingApproval || q.ApprovalStatus == QuoteApprovalStatus.Pending)
                .OrderByDescending(q => q.CreatedAt)
                .Take(6)
                .Select(q => new { q.Id, q.Code, Customer = q.Customer.Name, q.MaxDiscountPercent, q.Total, q.CreatedAt })
                .ToListAsync(ct);

            foreach (var q in pendingQuotes)
            {
                items.Add(new NotificationItemDto(
                    $"quo-app-{q.Id}", "QuoteApproval", "warning",
                    $"Chờ duyệt báo giá {q.Code}",
                    $"{q.Customer}, CK tối đa {BusinessTime.FormatPercent(q.MaxDiscountPercent)}",
                    $"/quotes?open={q.Id}", q.CreatedAt));
            }
        }
        else if (emp is { } salesEmpId)
        {
            // 0b. Kết quả phê duyệt / từ chối báo giá trong 7 ngày gần nhất dành cho Sales
            var decisionSince = now.AddDays(-7);
            var decidedQuotes = await db.Quotes
                .Where(q => q.Customer.OwnerId == salesEmpId
                            && q.Status == QuoteStatus.Draft
                            && (q.ApprovalStatus == QuoteApprovalStatus.Approved || q.ApprovalStatus == QuoteApprovalStatus.Rejected)
                            && q.ApprovedAt != null && q.ApprovedAt >= decisionSince)
                .OrderByDescending(q => q.ApprovedAt)
                .Take(5)
                .Select(q => new { q.Id, q.Code, Customer = q.Customer.Name, q.ApprovalStatus, q.ApprovedByName, q.ApprovalNote, ApprovedAt = q.ApprovedAt!.Value })
                .ToListAsync(ct);

            foreach (var q in decidedQuotes)
            {
                var approved = q.ApprovalStatus == QuoteApprovalStatus.Approved;
                items.Add(new NotificationItemDto(
                    $"quo-dec-{q.Id}-{q.ApprovalStatus}", "QuoteApproval", approved ? "info" : "warning",
                    approved ? $"Đã duyệt báo giá {q.Code}" : $"Từ chối duyệt báo giá {q.Code}",
                    approved
                        ? $"{q.Customer}, đã sẵn sàng gửi khách hàng"
                        : $"{q.Customer}{(string.IsNullOrWhiteSpace(q.ApprovalNote) ? "" : $" — {q.ApprovalNote}")}",
                    $"/quotes?open={q.Id}", q.ApprovedAt));
            }
        }

        // 1. Lịch chăm sóc quá hạn
        var overdueActs = await db.Activities
            .Where(a => (all || a.AssignedToId == emp) && a.Status == ActivityStatus.Planned && a.DueDate < now)
            .OrderBy(a => a.DueDate)
            .Take(8)
            .Select(a => new { a.Id, a.Subject, a.DueDate, Customer = a.Customer != null ? a.Customer.Name : null })
            .ToListAsync(ct);

        foreach (var a in overdueActs)
        {
            items.Add(new NotificationItemDto(
                $"act-over-{a.Id}", "Activity", "danger",
                $"Quá hạn: {a.Subject}",
                a.Customer is not null ? $"Khách hàng: {a.Customer}" : "Lịch chăm sóc chưa hoàn thành",
                $"/activities?open={a.Id}", a.DueDate));
        }

        // 2. Đợt thanh toán hợp đồng quá hạn hoặc sắp đến hạn trong 7 ngày (theo ngày VN, loại HĐ đã chấm dứt)
        var payUntil = todayStart.AddDays(8);
        var duePayments = await db.ContractPayments
            .Where(p => (all || p.Contract.Customer.OwnerId == emp)
                        && p.Contract.Status != ContractStatus.Terminated
                        && !p.Contract.IsDeleted
                        && (p.Status == PaymentStatus.Overdue || (p.Status == PaymentStatus.Pending && p.DueDate < payUntil)))
            .OrderBy(p => p.DueDate)
            .Take(6)
            .Select(p => new { p.Id, p.ContractId, ContractCode = p.Contract.Code, Customer = p.Contract.Customer.Name, p.Title, p.DueDate, p.Amount })
            .ToListAsync(ct);

        foreach (var p in duePayments)
        {
            var isOverdue = p.DueDate < todayStart;
            items.Add(new NotificationItemDto(
                $"pay-{p.Id}", "Payment", isOverdue ? "danger" : "warning",
                $"{(isOverdue ? "Quá hạn thu" : "Sắp đến hạn thu")}: {p.Title}",
                $"{p.ContractCode}, {p.Customer}",
                $"/contracts?open={p.ContractId}&tab=payments", p.DueDate));
        }

        // 3. Lịch chăm sóc trong hôm nay
        var todayActs = await db.Activities
            .Where(a => (all || a.AssignedToId == emp) && a.Status == ActivityStatus.Planned && a.DueDate >= now && a.DueDate < todayEnd)
            .OrderBy(a => a.DueDate)
            .Take(5)
            .Select(a => new { a.Id, a.Subject, a.DueDate, Customer = a.Customer != null ? a.Customer.Name : null })
            .ToListAsync(ct);

        foreach (var a in todayActs)
        {
            items.Add(new NotificationItemDto(
                $"act-today-{a.Id}", "Activity", "info",
                $"Hôm nay: {a.Subject}",
                a.Customer is not null ? $"Khách hàng: {a.Customer}" : "Lịch chăm sóc sắp diễn ra",
                $"/activities?open={a.Id}", a.DueDate));
        }

        // 4. Hợp đồng sắp hết hạn trong 30 ngày (tính trọn ngày theo giờ VN)
        var contractUntil = todayStart.AddDays(31);
        var expContracts = await db.Contracts
            .Where(c => (all || c.Customer.OwnerId == emp) && c.Status == ContractStatus.Active && c.EndDate != null && c.EndDate >= todayStart && c.EndDate < contractUntil)
            .OrderBy(c => c.EndDate)
            .Take(6)
            .Select(c => new { c.Id, c.Code, c.Title, Customer = c.Customer.Name, EndDate = c.EndDate!.Value })
            .ToListAsync(ct);

        foreach (var c in expContracts)
        {
            var days = Math.Max(0, BusinessTime.ToVietnamDate(c.EndDate).DayNumber - todayVn.DayNumber);
            items.Add(new NotificationItemDto(
                $"con-exp-{c.Id}", "Contract", days <= 7 ? "danger" : "warning",
                $"Hợp đồng {c.Code} còn {days} ngày",
                $"{c.Customer}, {c.Title}",
                $"/contracts?open={c.Id}", c.EndDate));
        }

        // 5. Báo giá sắp hết hiệu lực trong 7 ngày (tính trọn ngày theo giờ VN)
        var quoteUntil = todayStart.AddDays(8);
        var expQuotes = await db.Quotes
            .Where(q => (all || q.Customer.OwnerId == emp) && (q.Status == QuoteStatus.Draft || q.Status == QuoteStatus.Sent) && q.ValidUntil >= todayStart && q.ValidUntil < quoteUntil)
            .OrderBy(q => q.ValidUntil)
            .Take(5)
            .Select(q => new { q.Id, q.Code, Customer = q.Customer.Name, q.ValidUntil })
            .ToListAsync(ct);

        foreach (var q in expQuotes)
        {
            var days = Math.Max(0, BusinessTime.ToVietnamDate(q.ValidUntil).DayNumber - todayVn.DayNumber);
            items.Add(new NotificationItemDto(
                $"quo-exp-{q.Id}", "Quote", "info",
                $"Báo giá {q.Code} sắp hết hạn ({days} ngày)",
                $"Khách hàng: {q.Customer}",
                $"/quotes?open={q.Id}", q.ValidUntil));
        }

        // 6. Cơ hội đang mở đã quá ngày dự kiến chốt (tính theo ngày VN)
        var lateOpps = await db.Opportunities
            .Where(o => (all || o.OwnerId == emp) && o.Stage != OpportunityStage.Won && o.Stage != OpportunityStage.Lost && o.ExpectedCloseDate != null && o.ExpectedCloseDate < todayStart)
            .OrderBy(o => o.ExpectedCloseDate)
            .Take(5)
            .Select(o => new { o.Id, o.Code, o.Title, Customer = o.Customer.Name, Close = o.ExpectedCloseDate!.Value })
            .ToListAsync(ct);

        foreach (var o in lateOpps)
        {
            items.Add(new NotificationItemDto(
                $"opp-late-{o.Id}", "Opportunity", "warning",
                $"Trễ dự kiến chốt: {o.Title}",
                $"{o.Code}, {o.Customer}",
                $"/pipeline?open={o.Id}", o.Close));
        }

        // 6b. Cơ hội đang mở lâu không được chăm sóc (không có lịch/ghi chú/cập nhật quá N ngày)
        var staleThresholdDays = Math.Max(1, settings.StaleOpportunityDays);
        var staleCutoff = now.AddDays(-staleThresholdDays);
        var openOpps = await db.Opportunities
            .Where(o => (all || o.OwnerId == emp) && o.Stage != OpportunityStage.Won && o.Stage != OpportunityStage.Lost)
            .Select(o => new
            {
                o.Id,
                o.Code,
                o.Title,
                o.CustomerId,
                Customer = o.Customer.Name,
                LastModified = o.UpdatedAt ?? o.CreatedAt
            })
            .ToListAsync(ct);

        if (openOpps.Count > 0)
        {
            var oppIds = openOpps.Select(o => o.Id).ToList();
            var custIds = openOpps.Select(o => o.CustomerId).Distinct().ToList();

            var actByOpp = await db.Activities
                .Where(a => a.OpportunityId != null && oppIds.Contains(a.OpportunityId.Value))
                .GroupBy(a => a.OpportunityId!.Value)
                .Select(g => new { Key = g.Key, Last = g.Max(a => a.CompletedAt ?? a.CreatedAt) })
                .ToDictionaryAsync(x => x.Key, x => x.Last, ct);

            var actByCust = await db.Activities
                .Where(a => a.CustomerId != null && custIds.Contains(a.CustomerId.Value))
                .GroupBy(a => a.CustomerId!.Value)
                .Select(g => new { Key = g.Key, Last = g.Max(a => a.CompletedAt ?? a.CreatedAt) })
                .ToDictionaryAsync(x => x.Key, x => x.Last, ct);

            var noteByOpp = await db.EntityNotes
                .Where(n => n.EntityType == "Opportunity" && oppIds.Contains(n.EntityId))
                .GroupBy(n => n.EntityId)
                .Select(g => new { Key = g.Key, Last = g.Max(n => n.CreatedAt) })
                .ToDictionaryAsync(x => x.Key, x => x.Last, ct);

            var noteByCust = await db.EntityNotes
                .Where(n => n.EntityType == "Customer" && custIds.Contains(n.EntityId))
                .GroupBy(n => n.EntityId)
                .Select(g => new { Key = g.Key, Last = g.Max(n => n.CreatedAt) })
                .ToDictionaryAsync(x => x.Key, x => x.Last, ct);

            var staleList = openOpps
                .Select(o =>
                {
                    var lastTouch = o.LastModified;
                    if (actByOpp.TryGetValue(o.Id, out var a1) && a1 > lastTouch) lastTouch = a1;
                    if (actByCust.TryGetValue(o.CustomerId, out var a2) && a2 > lastTouch) lastTouch = a2;
                    if (noteByOpp.TryGetValue(o.Id, out var n1) && n1 > lastTouch) lastTouch = n1;
                    if (noteByCust.TryGetValue(o.CustomerId, out var n2) && n2 > lastTouch) lastTouch = n2;
                    return new { o.Id, o.Code, o.Title, o.Customer, LastTouch = lastTouch };
                })
                .Where(x => x.LastTouch < staleCutoff)
                .OrderBy(x => x.LastTouch)
                .Take(6)
                .ToList();

            foreach (var o in staleList)
            {
                var idleDays = Math.Max(staleThresholdDays, (int)(now - o.LastTouch).TotalDays);
                items.Add(new NotificationItemDto(
                    $"opp-stale-{o.Id}", "StaleOpportunity", idleDays >= staleThresholdDays * 2 ? "danger" : "warning",
                    $"Cơ hội {idleDays} ngày chưa chăm sóc: {o.Title}",
                    $"{o.Code}, {o.Customer}",
                    $"/pipeline?open={o.Id}", o.LastTouch));
            }
        }

        // 7. Ghi chú có @mention nhân viên hiện tại trong 7 ngày gần nhất (kiểm tra quyền xem bản ghi cha)
        if (emp is { } empId)
        {
            var empToken = empId.ToString();
            var since = now.AddDays(-7);
            var mentions = await db.EntityNotes
                .Where(n => n.CreatedAt >= since && n.MentionedEmployeeIds != null && n.MentionedEmployeeIds.Contains(empToken))
                .OrderByDescending(n => n.CreatedAt)
                .Take(15)
                .Select(n => new { n.Id, n.EntityType, n.EntityId, n.AuthorName, n.Content, n.CreatedAt })
                .ToListAsync(ct);

            var addedMentions = 0;
            foreach (var m in mentions)
            {
                if (addedMentions >= 5) break;
                var accessible = m.EntityType switch
                {
                    "Customer" => await db.Customers.AnyAsync(c => c.Id == m.EntityId && (all || c.OwnerId == empId), ct),
                    "Opportunity" => await db.Opportunities.AnyAsync(o => o.Id == m.EntityId && (all || o.OwnerId == empId), ct),
                    "Contract" => await db.Contracts.AnyAsync(c => c.Id == m.EntityId && (all || c.Customer.OwnerId == empId), ct),
                    "Quote" => await db.Quotes.AnyAsync(q => q.Id == m.EntityId && (all || q.Customer.OwnerId == empId), ct),
                    _ => false
                };
                if (!accessible) continue;

                var route = m.EntityType switch
                {
                    "Customer" => $"/customers?open={m.EntityId}",
                    "Opportunity" => $"/pipeline?open={m.EntityId}",
                    "Contract" => $"/contracts?open={m.EntityId}",
                    "Quote" => $"/quotes?open={m.EntityId}",
                    _ => "/customers"
                };
                var snippet = m.Content.Length > 70 ? m.Content[..70] + "…" : m.Content;
                items.Add(new NotificationItemDto(
                    $"note-mention-{m.Id}", "Mention", "info",
                    $"{m.AuthorName} nhắc đến bạn",
                    snippet,
                    route, m.CreatedAt));
                addedMentions++;
            }
        }

        var urgent = items.Count(x => x.Severity == "danger");
        return new NotificationSummaryDto(items.Count, urgent, items);
    }
}
