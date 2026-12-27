using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using NovaCRM.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Kpi;

public class KpiService(IApplicationDbContext db, ICurrentUser user) : IKpiService
{
    private static decimal Percent(decimal actual, decimal target) =>
        target <= 0 ? 0 : Math.Round(actual / target * 100m, 1);

    public async Task<IReadOnlyList<EmployeeKpiDto>> GetMonthlyKpiAsync(int year, int month, CancellationToken ct = default)
    {
        ValidatePeriod(year, month);
        var start = BusinessTime.StartOfMonthUtc(year, month);
        var end = BusinessTime.StartOfNextMonthUtc(year, month);

        var all = user.CanViewAll;
        var emp = user.EmployeeId;

        var employees = await db.Employees
            .Where(e => e.IsActive && (all || e.Id == emp))
            .Select(e => new { e.Id, e.FullName })
            .ToListAsync(ct);

        var targets = await db.SalesTargets
            .Where(t => t.Year == year && t.Month == month && (all || t.EmployeeId == emp))
            .ToDictionaryAsync(t => t.EmployeeId, t => t.TargetAmount, ct);

        var won = (await db.Opportunities
                .Where(o => o.Stage == OpportunityStage.Won && o.ActualCloseDate >= start && o.ActualCloseDate < end && (all || o.OwnerId == emp))
                .GroupBy(o => o.OwnerId)
                .Select(g => new { OwnerId = g.Key, Revenue = g.Sum(x => x.Amount), Deals = g.Count() })
                .ToListAsync(ct))
            .Where(x => x.OwnerId != null)
            .ToDictionary(x => x.OwnerId!.Value);

        var open = (await db.Opportunities
                .Where(o => o.Stage != OpportunityStage.Won && o.Stage != OpportunityStage.Lost && (all || o.OwnerId == emp))
                .GroupBy(o => o.OwnerId)
                .Select(g => new { OwnerId = g.Key, Count = g.Count(), Value = g.Sum(x => x.Amount) })
                .ToListAsync(ct))
            .Where(x => x.OwnerId != null)
            .ToDictionary(x => x.OwnerId!.Value);

        return employees.Select(e =>
        {
            var target = targets.GetValueOrDefault(e.Id);
            var actual = won.TryGetValue(e.Id, out var w) ? w.Revenue : 0m;
            var deals = won.TryGetValue(e.Id, out var w2) ? w2.Deals : 0;
            var hasOpen = open.TryGetValue(e.Id, out var o);
            return new EmployeeKpiDto(e.Id, e.FullName, target, actual, Percent(actual, target), deals,
                hasOpen ? o!.Count : 0, hasOpen ? o!.Value : 0m);
        }).OrderByDescending(x => x.Actual).ToList();
    }

    public async Task<IReadOnlyList<MonthlyKpiDto>> GetEmployeeYearAsync(Guid employeeId, int year, CancellationToken ct = default)
    {
        if (year is < 2000 or > 2100) throw new DomainException("Năm không hợp lệ.");
        if (!user.CanViewAll && employeeId != user.EmployeeId)
            throw new ForbiddenException("Bạn chỉ được xem KPI của chính mình.");
        if (!await db.Employees.AnyAsync(e => e.Id == employeeId, ct))
            throw new NotFoundException("nhân viên", employeeId);

        var start = BusinessTime.StartOfYearUtc(year);
        var end = BusinessTime.StartOfYearUtc(year + 1);

        var targets = await db.SalesTargets
            .Where(t => t.EmployeeId == employeeId && t.Year == year)
            .ToDictionaryAsync(t => t.Month, t => t.TargetAmount, ct);

        var closed = await db.Opportunities
            .Where(o => o.OwnerId == employeeId && o.Stage == OpportunityStage.Won
                        && o.ActualCloseDate >= start && o.ActualCloseDate < end)
            .Select(o => new { o.ActualCloseDate, o.Amount })
            .ToListAsync(ct);

        var actualByMonth = closed
            .GroupBy(x => BusinessTime.ToVietnamTime(x.ActualCloseDate!.Value).Month)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Amount));

        return Enumerable.Range(1, 12).Select(m =>
        {
            var target = targets.GetValueOrDefault(m);
            var actual = actualByMonth.GetValueOrDefault(m);
            return new MonthlyKpiDto(m, target, actual, Percent(actual, target));
        }).ToList();
    }

    public async Task<SalesTargetDto> SetTargetAsync(SetTargetRequest request, CancellationToken ct = default)
    {
        ValidatePeriod(request.Year, request.Month);

        var employee = await db.Employees.FirstOrDefaultAsync(e => e.Id == request.EmployeeId && e.IsActive, ct)
            ?? throw new NotFoundException("nhân viên đang hoạt động", request.EmployeeId);

        var target = await db.SalesTargets.FirstOrDefaultAsync(
            t => t.EmployeeId == request.EmployeeId && t.Year == request.Year && t.Month == request.Month, ct);

        if (target is null)
        {
            target = new SalesTarget { EmployeeId = request.EmployeeId, Year = request.Year, Month = request.Month };
            db.SalesTargets.Add(target);
        }
        target.TargetAmount = request.TargetAmount;

        await db.SaveChangesAsync(ct);
        return new SalesTargetDto(target.Id, employee.Id, employee.FullName, target.Year, target.Month, target.TargetAmount);
    }

    private static void ValidatePeriod(int year, int month)
    {
        if (year is < 2000 or > 2100 || month is < 1 or > 12)
            throw new DomainException("Năm/tháng không hợp lệ.");
    }
}
