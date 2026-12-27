using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Dashboard;

/// <summary>Dashboard phân tích kinh doanh. Sales chỉ thấy số liệu của mình, Admin/Manager thấy toàn công ty.</summary>
public class DashboardService(IApplicationDbContext db, ICurrentUser user) : IDashboardService
{
    public async Task<DashboardDto> GetAsync(CancellationToken ct = default)
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;

        var now = DateTime.UtcNow;
        var nowVn = BusinessTime.ToVietnamTime(now);
        var currentMonthVn = new DateOnly(nowVn.Year, nowVn.Month, 1);
        var lastMonthVn = currentMonthVn.AddMonths(-1);
        var windowStartVn = currentMonthVn.AddMonths(-11); // 12 tháng gần nhất theo giờ Việt Nam

        var monthStart = BusinessTime.StartOfDayUtc(currentMonthVn);
        var lastMonthStart = BusinessTime.StartOfDayUtc(lastMonthVn);
        var windowStart = BusinessTime.StartOfDayUtc(windowStartVn);

        var customers = db.Customers.Where(c => all || c.OwnerId == emp);
        var opps = db.Opportunities.Where(o => all || o.OwnerId == emp);
        var activities = db.Activities.Where(a => all || a.AssignedToId == emp);
        var contracts = db.Contracts.Where(c => all || c.Customer.OwnerId == emp);
        var targets = db.SalesTargets.Where(t => t.Employee.IsActive && (all || t.EmployeeId == emp));

        var openOpps = opps.Where(o => o.Stage != OpportunityStage.Won && o.Stage != OpportunityStage.Lost);
        var wonOpps = opps.Where(o => o.Stage == OpportunityStage.Won);

        // ---- Tổng quan ----
        var totalCustomers = await customers.CountAsync(ct);
        var newCustomers = await customers.CountAsync(c => c.CreatedAt >= monthStart, ct);

        var openCount = await openOpps.CountAsync(ct);
        var pipeline = await openOpps.SumAsync(o => (decimal?)o.Amount, ct) ?? 0m;
        var weighted = await openOpps.SumAsync(o => (decimal?)(o.Amount * o.Probability / 100m), ct) ?? 0m;

        var revenueThis = await wonOpps.Where(o => o.ActualCloseDate >= monthStart)
            .SumAsync(o => (decimal?)o.Amount, ct) ?? 0m;
        var revenueLast = await wonOpps.Where(o => o.ActualCloseDate >= lastMonthStart && o.ActualCloseDate < monthStart)
            .SumAsync(o => (decimal?)o.Amount, ct) ?? 0m;
        var growth = revenueLast <= 0 ? (revenueThis > 0 ? 100m : 0m) : Math.Round((revenueThis - revenueLast) / revenueLast * 100m, 1);

        var wonYear = await wonOpps.CountAsync(o => o.ActualCloseDate >= windowStart, ct);
        var lostYear = await opps.CountAsync(o => o.Stage == OpportunityStage.Lost && o.ActualCloseDate >= windowStart, ct);
        var winRate = wonYear + lostYear == 0 ? 0m : Math.Round(wonYear * 100m / (wonYear + lostYear), 1);

        var activeContracts = await contracts.CountAsync(c => c.Status == ContractStatus.Active, ct);
        var pending = await activities.CountAsync(a => a.Status == ActivityStatus.Planned, ct);
        var overdue = await activities.CountAsync(a => a.Status == ActivityStatus.Planned && a.DueDate < now, ct);

        var targetThis = await targets.Where(t => t.Year == nowVn.Year && t.Month == nowVn.Month)
            .SumAsync(t => (decimal?)t.TargetAmount, ct) ?? 0m;
        var achievement = targetThis <= 0 ? 0m : Math.Round(revenueThis / targetThis * 100m, 1);

        var summary = new DashboardSummary(totalCustomers, newCustomers, openCount, pipeline, weighted,
            revenueThis, revenueLast, growth, winRate, activeContracts, pending, overdue, targetThis, achievement);

        // ---- Doanh thu 12 tháng theo múi giờ Việt Nam (UTC+7) ----
        var closed = await wonOpps.Where(o => o.ActualCloseDate >= windowStart)
            .Select(o => new { o.ActualCloseDate, o.Amount }).ToListAsync(ct);
        var revenueMap = closed
            .GroupBy(x =>
            {
                var vn = BusinessTime.ToVietnamTime(x.ActualCloseDate!.Value);
                return (vn.Year, vn.Month);
            })
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Amount));

        var startKey = windowStartVn.Year * 100 + windowStartVn.Month;
        var targetRows = await targets.Where(t => t.Year * 100 + t.Month >= startKey)
            .Select(t => new { t.Year, t.Month, t.TargetAmount }).ToListAsync(ct);
        var targetMap = targetRows.GroupBy(t => (t.Year, t.Month))
            .ToDictionary(g => g.Key, g => g.Sum(x => x.TargetAmount));

        var revenueByMonth = Enumerable.Range(0, 12).Select(i =>
        {
            var d = windowStartVn.AddMonths(i);
            var key = (d.Year, d.Month);
            return new MonthlyRevenuePoint($"{d.Year:D4}-{d.Month:D2}",
                revenueMap.GetValueOrDefault(key), targetMap.GetValueOrDefault(key));
        }).ToList();

        // ---- Pipeline theo giai đoạn ----
        var stageRows = await openOpps.GroupBy(o => o.Stage)
            .Select(g => new { Stage = g.Key, Count = g.Count(), Amount = g.Sum(x => x.Amount) })
            .ToListAsync(ct);
        var pipelineByStage = Enum.GetValues<OpportunityStage>()
            .Where(s => s is not (OpportunityStage.Won or OpportunityStage.Lost))
            .Select(s =>
            {
                var row = stageRows.FirstOrDefault(r => r.Stage == s);
                return new StageSummary(s, row?.Count ?? 0, row?.Amount ?? 0m);
            }).ToList();

        // ---- Top nhân viên tháng này (chỉ Admin/Manager) ----
        var top = new List<TopSalesperson>();
        if (all)
        {
            var rows = (await wonOpps.Where(o => o.ActualCloseDate >= monthStart)
                    .GroupBy(o => o.OwnerId)
                    .Select(g => new { OwnerId = g.Key, Revenue = g.Sum(x => x.Amount), Deals = g.Count() })
                    .ToListAsync(ct))
                .Where(x => x.OwnerId != null)
                .OrderByDescending(x => x.Revenue).Take(5).ToList();

            var ids = rows.Select(r => r.OwnerId!.Value).ToList();
            var names = await db.Employees.Where(e => ids.Contains(e.Id)).ToDictionaryAsync(e => e.Id, e => e.FullName, ct);
            top = rows.Select(r => new TopSalesperson(r.OwnerId!.Value,
                names.GetValueOrDefault(r.OwnerId!.Value, "(đã xoá)"), r.Revenue, r.Deals)).ToList();
        }

        // ---- Khách hàng theo nguồn / trạng thái ----
        var bySource = (await customers.GroupBy(c => c.Source)
                .Select(g => new { Source = g.Key, Count = g.Count() }).ToListAsync(ct))
            .Select(x => new SourceSummary(x.Source, x.Count)).OrderByDescending(x => x.Count).ToList();
        var byStatus = (await customers.GroupBy(c => c.Status)
                .Select(g => new { Status = g.Key, Count = g.Count() }).ToListAsync(ct))
            .Select(x => new StatusSummary(x.Status, x.Count)).OrderBy(x => x.Status).ToList();

        // ---- Lịch chăm sóc: tách riêng Quá hạn và Sắp tới để việc quá hạn không che mất lịch sắp tới ----
        var overdueItems = await activities
            .Where(a => a.Status == ActivityStatus.Planned && a.DueDate < now)
            .OrderBy(a => a.DueDate)
            .Take(10)
            .Select(a => new UpcomingActivity(a.Id, a.Type, a.Subject, a.DueDate,
                a.Customer != null ? a.Customer.Name : null, true))
            .ToListAsync(ct);

        var upcoming = await activities
            .Where(a => a.Status == ActivityStatus.Planned && a.DueDate >= now)
            .OrderBy(a => a.DueDate)
            .Take(10)
            .Select(a => new UpcomingActivity(a.Id, a.Type, a.Subject, a.DueDate,
                a.Customer != null ? a.Customer.Name : null, false))
            .ToListAsync(ct);

        return new DashboardDto(summary, revenueByMonth, pipelineByStage, top, bySource, byStatus, upcoming, overdueItems);
    }
}
