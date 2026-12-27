using System.Text;
using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Reports;

public class ReportService(IApplicationDbContext db, ICurrentUser user) : IReportService
{
    public async Task<ReportOverviewDto> GetOverviewAsync(int year, CancellationToken ct = default)
    {
        if (year is < 2000 or > 2100) throw new DomainException("Năm báo cáo không hợp lệ.");

        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        var now = DateTime.UtcNow;
        var yearStart = BusinessTime.StartOfYearUtc(year);
        var yearEnd = BusinessTime.StartOfYearUtc(year + 1);

        var customers = db.Customers.Where(c => all || c.OwnerId == emp);
        var opps = db.Opportunities.Where(o => all || o.OwnerId == emp);
        var contracts = db.Contracts.Where(c => all || c.Customer.OwnerId == emp);
        var targets = db.SalesTargets.Where(t => t.Employee.IsActive && (all || t.EmployeeId == emp));

        // ---- 1. Hiệu suất 12 tháng trong năm (quy đổi sang tháng giờ Việt Nam UTC+7) ----
        var wonRows = await opps
            .Where(o => o.Stage == OpportunityStage.Won && o.ActualCloseDate != null && o.ActualCloseDate >= yearStart && o.ActualCloseDate < yearEnd)
            .Select(o => new { CloseDate = o.ActualCloseDate!.Value, o.Amount })
            .ToListAsync(ct);

        var wonByMonth = wonRows
            .GroupBy(x => BusinessTime.ToVietnamTime(x.CloseDate).Month)
            .ToDictionary(g => g.Key, g => new { Revenue = g.Sum(x => x.Amount), Deals = g.Count() });

        var lostYearCount = await opps
            .CountAsync(o => o.Stage == OpportunityStage.Lost && o.ActualCloseDate >= yearStart && o.ActualCloseDate < yearEnd, ct);

        var targetByMonth = await targets
            .Where(t => t.Year == year)
            .GroupBy(t => t.Month)
            .Select(g => new { Month = g.Key, Target = g.Sum(t => t.TargetAmount) })
            .ToDictionaryAsync(x => x.Month, x => x.Target, ct);

        var newCustDates = await customers
            .Where(c => c.CreatedAt >= yearStart && c.CreatedAt < yearEnd)
            .Select(c => c.CreatedAt)
            .ToListAsync(ct);

        var newCustByMonth = newCustDates
            .GroupBy(dt => BusinessTime.ToVietnamTime(dt).Month)
            .ToDictionary(g => g.Key, g => g.Count());

        var monthly = Enumerable.Range(1, 12).Select(m =>
        {
            var won = wonByMonth.GetValueOrDefault(m);
            return new MonthlyPerformanceDto(
                m,
                won?.Revenue ?? 0m,
                targetByMonth.GetValueOrDefault(m),
                won?.Deals ?? 0,
                newCustByMonth.GetValueOrDefault(m));
        }).ToList();

        var totalRevenue = monthly.Sum(m => m.Revenue);
        var totalTarget = monthly.Sum(m => m.Target);
        var totalWon = monthly.Sum(m => m.WonDeals);
        var achievement = totalTarget <= 0 ? 0m : Math.Round(totalRevenue / totalTarget * 100m, 1);
        var winRate = totalWon + lostYearCount == 0 ? 0m : Math.Round(totalWon * 100m / (totalWon + lostYearCount), 1);
        var avgDeal = totalWon == 0 ? 0m : Math.Round(totalRevenue / totalWon, 0);
        var activeContractsValue = await contracts.Where(c => c.Status == ContractStatus.Active)
            .SumAsync(c => (decimal?)c.Value, ct) ?? 0m;

        // ---- 2. Phễu chuyển đổi trong năm (SQL GroupBy) ----
        var stageAgg = await opps
            .Where(o => (o.CreatedAt >= yearStart && o.CreatedAt < yearEnd)
                     || (o.ActualCloseDate != null && o.ActualCloseDate >= yearStart && o.ActualCloseDate < yearEnd))
            .GroupBy(o => o.Stage)
            .Select(g => new { Stage = g.Key, Count = g.Count(), Amount = g.Sum(x => x.Amount) })
            .ToListAsync(ct);
        var totalOppCount = stageAgg.Sum(x => x.Count);

        var funnel = Enum.GetValues<OpportunityStage>().Select(st =>
        {
            var row = stageAgg.FirstOrDefault(x => x.Stage == st);
            var cnt = row?.Count ?? 0;
            var pct = totalOppCount == 0 ? 0m : Math.Round(cnt * 100m / totalOppCount, 1);
            return new FunnelStageDto(st, cnt, row?.Amount ?? 0m, pct);
        }).ToList();

        // ---- 3. Khách hàng & Doanh thu theo ngành nghề / thành phố (đẩy GroupBy xuống SQL) ----
        var industryCounts = await customers
            .GroupBy(c => c.Industry == null || c.Industry == "" ? "Chưa phân loại" : c.Industry)
            .Select(g => new { Industry = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        var industryRevenue = await opps
            .Where(o => o.Stage == OpportunityStage.Won && o.ActualCloseDate >= yearStart && o.ActualCloseDate < yearEnd)
            .GroupBy(o => o.Customer.Industry == null || o.Customer.Industry == "" ? "Chưa phân loại" : o.Customer.Industry)
            .Select(g => new { Industry = g.Key, Revenue = g.Sum(x => x.Amount) })
            .ToDictionaryAsync(x => x.Industry, x => x.Revenue, ct);

        var byIndustry = industryCounts
            .Select(x => new IndustryReportDto(x.Industry, x.Count, industryRevenue.GetValueOrDefault(x.Industry)))
            .OrderByDescending(x => x.WonRevenue)
            .ThenByDescending(x => x.CustomerCount)
            .Take(8)
            .ToList();

        var byCityRaw = await customers
            .GroupBy(c => c.City == null || c.City == "" ? "Khác" : c.City)
            .Select(g => new { City = g.Key, Count = g.Count() })
            .OrderByDescending(x => x.Count)
            .Take(8)
            .ToListAsync(ct);

        var byCity = byCityRaw
            .Select(x => new CityReportDto(x.City, x.Count))
            .ToList();

        // ---- 4. Top sản phẩm theo báo giá đã chấp nhận trong năm (SQL GroupBy + Sum) ----
        var topProductsRaw = await db.QuoteItems
            .Where(i => i.Quote.Status == QuoteStatus.Accepted
                        && i.Quote.IssueDate >= yearStart && i.Quote.IssueDate < yearEnd
                        && (all || i.Quote.Customer.OwnerId == emp))
            .GroupBy(i => i.Description)
            .Select(g => new
            {
                Description = g.Key,
                TotalQuantity = g.Sum(x => (double)x.Quantity),
                TotalRevenue = g.Sum(x => (double)(x.Quantity * x.UnitPrice * (1m - x.DiscountPercent / 100m)))
            })
            .OrderByDescending(x => x.TotalRevenue)
            .Take(8)
            .ToListAsync(ct);

        var topProducts = topProductsRaw
            .Select(x => new TopProductReportDto(x.Description, (decimal)x.TotalQuantity, Math.Round((decimal)x.TotalRevenue, 0)))
            .ToList();

        // ---- 5. Hợp đồng sắp hết hạn trong 60 ngày (tính trọn ngày theo giờ VN) ----
        var todayVn = BusinessTime.ToVietnamDate(now);
        var todayStart = BusinessTime.StartOfDayUtc(todayVn);
        var until = todayStart.AddDays(61);
        var expiringRaw = await contracts
            .Where(c => c.Status == ContractStatus.Active && c.EndDate != null && c.EndDate >= todayStart && c.EndDate < until)
            .OrderBy(c => c.EndDate)
            .Take(10)
            .Select(c => new { c.Id, c.Code, c.Title, Customer = c.Customer.Name, c.Value, EndDate = c.EndDate!.Value })
            .ToListAsync(ct);

        var expiring = expiringRaw
            .Select(c => new ExpiringContractReportDto(
                c.Id, c.Code, c.Title, c.Customer, c.Value, c.EndDate,
                Math.Max(0, BusinessTime.ToVietnamDate(c.EndDate).DayNumber - todayVn.DayNumber)))
            .ToList();

        return new ReportOverviewDto(
            year, totalRevenue, totalTarget, achievement, totalWon, lostYearCount, winRate, avgDeal,
            activeContractsValue, monthly, funnel, byIndustry, byCity, topProducts, expiring);
    }

    public async Task<CsvFileResult> ExportCsvAsync(string entity, int? year, int? month, CancellationToken ct = default)
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        var sb = new StringBuilder();
        var stamp = BusinessTime.NowVietnam.ToString("yyyyMMdd");

        switch (entity.Trim().ToLowerInvariant())
        {
            case "customers":
            {
                sb.AppendLine("Ma,TenKhachHang,Loai,Email,SoDienThoai,MaSoThue,NganhNghe,ThanhPho,Nguon,TrangThai,PhuTrach,NgayTao");
                var rows = await db.Customers.Where(c => all || c.OwnerId == emp)
                    .OrderByDescending(c => c.CreatedAt)
                    .Select(c => new
                    {
                        c.Code, c.Name, c.Type, c.Email, c.Phone, c.TaxCode, c.Industry, c.City,
                        c.Source, c.Status, Owner = c.Owner != null ? c.Owner.FullName : "", c.CreatedAt
                    }).ToListAsync(ct);
                foreach (var r in rows)
                    sb.AppendLine(CsvRow(r.Code, r.Name, r.Type.ToString(), r.Email, r.Phone, r.TaxCode,
                        r.Industry, r.City, r.Source.ToString(), r.Status.ToString(), r.Owner, BusinessTime.FormatIsoDate(r.CreatedAt)));
                return ToUtf8Bom($"khach-hang-{stamp}.csv", sb.ToString());
            }
            case "opportunities":
            {
                sb.AppendLine("Ma,TenCoHoi,KhachHang,GiaiDoan,GiaTri,XacSuat,DuKienChot,ChotThucTe,PhuTrach,LyDoThatBai");
                var rows = await db.Opportunities.Where(o => all || o.OwnerId == emp)
                    .OrderByDescending(o => o.CreatedAt)
                    .Select(o => new
                    {
                        o.Code, o.Title, Customer = o.Customer.Name, o.Stage, o.Amount, o.Probability,
                        o.ExpectedCloseDate, o.ActualCloseDate, Owner = o.Owner != null ? o.Owner.FullName : "", o.LostReason
                    }).ToListAsync(ct);
                foreach (var r in rows)
                    sb.AppendLine(CsvRow(r.Code, r.Title, r.Customer, r.Stage.ToString(), r.Amount.ToString("0"),
                        $"{r.Probability}%", r.ExpectedCloseDate.HasValue ? BusinessTime.FormatIsoDate(r.ExpectedCloseDate.Value) : null,
                        r.ActualCloseDate.HasValue ? BusinessTime.FormatIsoDate(r.ActualCloseDate.Value) : null, r.Owner, r.LostReason));
                return ToUtf8Bom($"co-hoi-{stamp}.csv", sb.ToString());
            }
            case "quotes":
            {
                sb.AppendLine("Ma,KhachHang,TrangThai,NgayLap,HieuLucDen,TamTinh,ThueVAT,TongCong");
                var rows = await db.Quotes.Where(q => all || q.Customer.OwnerId == emp)
                    .OrderByDescending(q => q.CreatedAt)
                    .Select(q => new
                    {
                        q.Code, Customer = q.Customer.Name, q.Status, q.IssueDate, q.ValidUntil,
                        q.SubTotal, q.TaxAmount, q.Total
                    }).ToListAsync(ct);
                foreach (var r in rows)
                    sb.AppendLine(CsvRow(r.Code, r.Customer, r.Status.ToString(), BusinessTime.FormatIsoDate(r.IssueDate),
                        BusinessTime.FormatIsoDate(r.ValidUntil), r.SubTotal.ToString("0"), r.TaxAmount.ToString("0"), r.Total.ToString("0")));
                return ToUtf8Bom($"bao-gia-{stamp}.csv", sb.ToString());
            }
            case "contracts":
            {
                sb.AppendLine("Ma,TenHopDong,KhachHang,TrangThai,GiaTri,NgayKy,BatDau,KetThuc");
                var rows = await db.Contracts.Where(c => all || c.Customer.OwnerId == emp)
                    .OrderByDescending(c => c.CreatedAt)
                    .Select(c => new
                    {
                        c.Code, c.Title, Customer = c.Customer.Name, c.Status, c.Value, c.SignedDate, c.StartDate, c.EndDate
                    }).ToListAsync(ct);
                foreach (var r in rows)
                    sb.AppendLine(CsvRow(r.Code, r.Title, r.Customer, r.Status.ToString(), r.Value.ToString("0"),
                        r.SignedDate.HasValue ? BusinessTime.FormatIsoDate(r.SignedDate.Value) : null,
                        BusinessTime.FormatIsoDate(r.StartDate),
                        r.EndDate.HasValue ? BusinessTime.FormatIsoDate(r.EndDate.Value) : null));
                return ToUtf8Bom($"hop-dong-{stamp}.csv", sb.ToString());
            }
            case "kpi":
            {
                var nowVn = BusinessTime.NowVietnam;
                var y = year ?? nowVn.Year;
                var m = month ?? nowVn.Month;
                if (y is < 2000 or > 2100 || m is < 1 or > 12)
                    throw new DomainException("Năm hoặc tháng xuất KPI không hợp lệ.");

                var start = BusinessTime.StartOfMonthUtc(y, m);
                var end = BusinessTime.StartOfNextMonthUtc(y, m);

                sb.AppendLine("NhanVien,Thang,ChiTieu,ThucTe,TyLeDat,CoHoiThang");
                var emps = await db.Employees.Where(e => e.IsActive && (all || e.Id == emp)).OrderBy(e => e.FullName).ToListAsync(ct);
                var targetsMap = await db.SalesTargets.Where(t => t.Year == y && t.Month == m)
                    .ToDictionaryAsync(t => t.EmployeeId, t => t.TargetAmount, ct);
                var wonMap = (await db.Opportunities
                        .Where(o => o.Stage == OpportunityStage.Won && o.ActualCloseDate >= start && o.ActualCloseDate < end)
                        .GroupBy(o => o.OwnerId)
                        .Select(g => new { OwnerId = g.Key, Rev = g.Sum(x => x.Amount), Deals = g.Count() })
                        .ToListAsync(ct))
                    .Where(x => x.OwnerId != null)
                    .ToDictionary(x => x.OwnerId!.Value);

                foreach (var e in emps)
                {
                    var tgt = targetsMap.GetValueOrDefault(e.Id);
                    var act = wonMap.TryGetValue(e.Id, out var w) ? w.Rev : 0m;
                    var deals = wonMap.TryGetValue(e.Id, out var w2) ? w2.Deals : 0;
                    var pct = tgt <= 0 ? 0m : Math.Round(act / tgt * 100m, 1);
                    sb.AppendLine(CsvRow(e.FullName, $"{y}-{m:D2}", tgt.ToString("0"), act.ToString("0"), $"{pct}%", deals.ToString()));
                }
                return ToUtf8Bom($"kpi-{y}-{m:D2}.csv", sb.ToString());
            }
            default:
                throw new DomainException($"Không hỗ trợ xuất báo cáo cho '{entity}'.");
        }
    }

    private static CsvFileResult ToUtf8Bom(string fileName, string csv)
    {
        var bom = Encoding.UTF8.GetPreamble();
        var body = Encoding.UTF8.GetBytes(csv);
        var bytes = new byte[bom.Length + body.Length];
        Buffer.BlockCopy(bom, 0, bytes, 0, bom.Length);
        Buffer.BlockCopy(body, 0, bytes, bom.Length, body.Length);
        return new CsvFileResult(fileName, bytes);
    }

    private static string CsvRow(params string?[] fields) => string.Join(",", fields.Select(EscapeCsv));

    private static string EscapeCsv(string? value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        var v = value;
        var trimmed = v.TrimStart();
        if (v[0] is '=' or '+' or '-' or '@' or '\t' or '\r'
            || (trimmed.Length > 0 && trimmed[0] is '=' or '+' or '-' or '@'))
            v = "'" + v;
        return v.Contains(',') || v.Contains('"') || v.Contains('\n') || v.Contains('\r')
            ? $"\"{v.Replace("\"", "\"\"")}\""
            : v;
    }
}
