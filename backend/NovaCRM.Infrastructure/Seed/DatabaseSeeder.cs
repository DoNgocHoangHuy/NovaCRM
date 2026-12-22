using NovaCRM.Application.Common;
using NovaCRM.Application.Features.Auth;
using NovaCRM.Domain.Entities;
using NovaCRM.Domain.Enums;
using NovaCRM.Infrastructure.Identity;
using NovaCRM.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace NovaCRM.Infrastructure.Seed;

public class DatabaseSeeder(
    ApplicationDbContext db,
    RoleManager<IdentityRole> roleManager,
    UserManager<ApplicationUser> userManager,
    IAuthService auth,
    IConfiguration config,
    ILogger<DatabaseSeeder> logger)
{
    public async Task SeedAsync(CancellationToken ct = default)
    {
        foreach (var role in Roles.All)
            if (!await roleManager.RoleExistsAsync(role))
                await roleManager.CreateAsync(new IdentityRole(role));

        await SeedAdminAsync(ct);

        if (config.GetValue<bool>("Seed:DemoData"))
        {
            await SeedDemoDataAsync(ct);
            await SeedDemoQuotesAndContractsAsync(ct);
        }
    }

    private async Task SeedAdminAsync(CancellationToken ct)
    {
        var email = config["Seed:AdminEmail"];
        var password = config["Seed:AdminPassword"];
        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password)) return;
        if (await userManager.FindByEmailAsync(email) is not null) return;

        await auth.RegisterAsync(new RegisterRequest
        {
            Email = email, Password = password, FullName = "Quản trị hệ thống",
            Role = Roles.Admin, Department = "Ban giám đốc", Position = "Admin"
        }, ct);
        logger.LogInformation("Đã tạo tài khoản admin mặc định: {Email}", email);
    }

    /// <summary>Dữ liệu mẫu để dashboard có số liệu khi phát triển. Chỉ chạy khi DB chưa có khách hàng.</summary>
    private async Task SeedDemoDataAsync(CancellationToken ct)
    {
        if (await db.Customers.AnyAsync(ct)) return;

        var rnd = new Random(2026);
        var now = DateTime.UtcNow;
        const string demoPassword = "Demo@12345";

        // Nhân viên
        var staff = new List<(string Email, string Name, string Role)>
        {
            ("manager@novacrm.local", "Trần Quản Lý", Roles.Manager),
            ("sales1@novacrm.local", "Nguyễn Văn An", Roles.Sales),
            ("sales2@novacrm.local", "Lê Thị Bình", Roles.Sales),
            ("sales3@novacrm.local", "Phạm Minh Châu", Roles.Sales),
        };
        foreach (var s in staff)
        {
            if (await userManager.FindByEmailAsync(s.Email) is null)
                await auth.RegisterAsync(new RegisterRequest
                {
                    Email = s.Email, Password = demoPassword, FullName = s.Name, Role = s.Role,
                    Department = "Kinh doanh", Position = s.Role == Roles.Manager ? "Trưởng phòng" : "Nhân viên kinh doanh"
                }, ct);
        }

        var sales = await db.Employees.Where(e => e.Email.StartsWith("sales")).ToListAsync(ct);

        // Sản phẩm
        var products = new[]
        {
            ("PM-CRM", "Phần mềm CRM (license/năm)", 48_000_000m, "License"),
            ("PM-ERP", "Phần mềm ERP (license/năm)", 120_000_000m, "License"),
            ("TV-TRIENKHAI", "Dịch vụ triển khai", 25_000_000m, "Gói"),
            ("TV-DAOTAO", "Đào tạo người dùng", 8_000_000m, "Buổi"),
            ("HT-BAOTRI", "Bảo trì & hỗ trợ (năm)", 18_000_000m, "Năm"),
            ("TB-SERVER", "Máy chủ doanh nghiệp", 85_000_000m, "Bộ"),
        }.Select(p => new Product { Code = p.Item1, Name = p.Item2, UnitPrice = p.Item3, Unit = p.Item4 }).ToList();
        db.Products.AddRange(products);

        // Khách hàng
        string[] industries = ["Bán lẻ", "Sản xuất", "Giáo dục", "Y tế", "Logistics", "Tài chính", "Xây dựng", "Du lịch"];
        string[] cities = ["Đà Nẵng", "Hà Nội", "TP. Hồ Chí Minh", "Hải Phòng", "Cần Thơ", "Huế"];
        string[] names = ["An Phát", "Bình Minh", "Cường Thịnh", "Đại Dương", "Hoàng Gia", "Khang An", "Lạc Hồng",
            "Minh Long", "Nam Việt", "Phú Quý", "Quang Vinh", "Sao Mai", "Thành Công", "Việt Tiến", "Xuân Hoà",
            "Á Châu", "Bảo Long", "Đông Á", "Hưng Thịnh", "Kim Cương", "Long Hải", "Mekong", "Ngọc Lan",
            "Phương Nam", "Sông Hàn", "Tây Nguyên", "Trường An", "Vạn Phúc", "Yên Bái", "Hải Âu"];
        var customers = new List<Customer>();
        for (var i = 0; i < names.Length; i++)
        {
            var owner = sales[i % sales.Count];
            var c = new Customer
            {
                Code = CodeGenerator.New("KH"),
                Name = $"Công ty {names[i]}",
                Type = CustomerType.Company,
                Email = $"lienhe{i + 1}@{names[i].ToLowerInvariant().Replace(" ", "").Replace("đ", "d")}.demo.vn",
                Phone = $"09{rnd.Next(10_000_000, 99_999_999)}",
                City = cities[rnd.Next(cities.Length)],
                Industry = industries[rnd.Next(industries.Length)],
                Source = (LeadSource)rnd.Next(1, 8),
                Status = (CustomerStatus)rnd.Next(1, 4),
                OwnerId = owner.Id,
                CreatedAt = now.AddDays(-rnd.Next(0, 330)),
                Contacts =
                [
                    new Contact { FullName = $"Anh/Chị {names[i]}", Position = "Giám đốc", Phone = $"09{rnd.Next(10_000_000, 99_999_999)}", IsPrimary = true }
                ]
            };
            customers.Add(c);
        }
        db.Customers.AddRange(customers);

        // Cơ hội: trải đều 12 tháng gần nhất để biểu đồ doanh thu có dữ liệu
        string[] oppTitles = ["Triển khai CRM", "Nâng cấp hệ thống ERP", "Gói bảo trì năm", "Đào tạo nhân sự", "Mua sắm máy chủ"];
        var opportunities = new List<Opportunity>();
        for (var i = 0; i < 70; i++)
        {
            var customer = customers[rnd.Next(customers.Count)];
            var stage = (OpportunityStage)rnd.Next(1, 7);
            var amount = rnd.Next(2, 60) * 10_000_000m;
            var opp = new Opportunity
            {
                Code = CodeGenerator.New("CH"),
                Title = $"{oppTitles[rnd.Next(oppTitles.Length)]} - {customer.Name}",
                Customer = customer,
                OwnerId = customer.OwnerId,
                Amount = amount,
                Stage = stage,
                Probability = Opportunity.DefaultProbability(stage),
                CreatedAt = now.AddDays(-rnd.Next(10, 340)),
                ExpectedCloseDate = now.AddDays(rnd.Next(-20, 90))
            };
            if (stage is OpportunityStage.Won or OpportunityStage.Lost)
            {
                opp.ActualCloseDate = now.AddDays(-rnd.Next(0, 330));
                if (opp.ActualCloseDate < opp.CreatedAt) opp.CreatedAt = opp.ActualCloseDate.Value.AddDays(-rnd.Next(5, 40));
                if (stage == OpportunityStage.Lost) opp.LostReason = "Khách chọn nhà cung cấp khác";
            }
            opportunities.Add(opp);
        }
        db.Opportunities.AddRange(opportunities);

        // KPI 12 tháng cho từng nhân viên sales
        foreach (var e in sales)
            for (var m = 0; m < 12; m++)
            {
                var d = now.AddMonths(-m);
                db.SalesTargets.Add(new SalesTarget { EmployeeId = e.Id, Year = d.Year, Month = d.Month, TargetAmount = 300_000_000m });
            }

        // Lịch chăm sóc: từ 10 ngày trước đến 14 ngày tới
        string[] subjects = ["Gọi hỏi thăm nhu cầu", "Gửi báo giá", "Họp demo sản phẩm", "Thăm văn phòng khách hàng", "Nhắc gia hạn hợp đồng"];
        for (var i = 0; i < 45; i++)
        {
            var customer = customers[rnd.Next(customers.Count)];
            var due = now.AddDays(rnd.Next(-10, 15)).AddHours(rnd.Next(-6, 6));
            var activity = new Activity
            {
                Type = (ActivityType)rnd.Next(1, 6),
                Subject = $"{subjects[rnd.Next(subjects.Length)]} - {customer.Name}",
                DueDate = due,
                Priority = (Priority)rnd.Next(1, 5),
                Customer = customer,
                AssignedToId = customer.OwnerId
            };
            if (due < now.AddDays(-3)) activity.Complete();
            db.Activities.Add(activity);
        }

        await db.SaveChangesAsync(ct);
        logger.LogInformation("Đã nạp dữ liệu demo. Tài khoản demo: manager@/sales1@/sales2@/sales3@novacrm.local, mật khẩu {Password}", demoPassword);
    }

    /// <summary>Nạp báo giá &amp; hợp đồng mẫu nếu chưa có, để các màn hình Báo giá / Hợp đồng / Dashboard có dữ liệu ngay.</summary>
    private async Task SeedDemoQuotesAndContractsAsync(CancellationToken ct)
    {
        if (await db.Quotes.AnyAsync(ct) || await db.Contracts.AnyAsync(ct)) return;

        var customers = await db.Customers.OrderBy(c => c.CreatedAt).Take(15).ToListAsync(ct);
        var products = await db.Products.Where(p => p.IsActive).ToListAsync(ct);
        if (customers.Count == 0 || products.Count == 0) return;

        var opps = await db.Opportunities.ToListAsync(ct);
        var now = DateTime.UtcNow;
        var rnd = new Random(2027);

        QuoteStatus[] quoteStatuses =
        [
            QuoteStatus.Draft, QuoteStatus.Draft,
            QuoteStatus.Sent, QuoteStatus.Sent, QuoteStatus.Sent,
            QuoteStatus.Accepted, QuoteStatus.Accepted, QuoteStatus.Accepted, QuoteStatus.Accepted,
            QuoteStatus.Rejected, QuoteStatus.Expired, QuoteStatus.Accepted
        ];

        var quotes = new List<Quote>();
        for (var i = 0; i < quoteStatuses.Length; i++)
        {
            var customer = customers[i % customers.Count];
            var opp = opps.FirstOrDefault(o => o.CustomerId == customer.Id);
            var issue = now.AddDays(-rnd.Next(2, 60));
            var status = quoteStatuses[i];
            var validUntil = status == QuoteStatus.Expired ? now.AddDays(-rnd.Next(1, 10)) : issue.AddDays(30);

            var lineCount = rnd.Next(1, 4);
            var chosen = products.OrderBy(_ => rnd.Next()).Take(lineCount).ToList();
            var items = chosen.Select(p => new QuoteItem
            {
                ProductId = p.Id,
                Description = p.Name,
                Quantity = rnd.Next(1, 4),
                UnitPrice = p.UnitPrice,
                DiscountPercent = rnd.Next(0, 3) * 5
            }).ToList();

            var quote = new Quote
            {
                Code = CodeGenerator.New("BG"),
                CustomerId = customer.Id,
                OpportunityId = opp?.Id,
                Status = status,
                IssueDate = issue,
                ValidUntil = validUntil,
                TaxPercent = 10,
                Notes = status == QuoteStatus.Accepted
                    ? "Khách hàng đã xác nhận điều khoản và giá."
                    : "Báo giá có hiệu lực 30 ngày kể từ ngày lập.",
                CreatedAt = issue,
                Items = items
            };
            quote.ApplyTotals(items);
            quotes.Add(quote);
        }
        db.Quotes.AddRange(quotes);

        // Hợp đồng: một phần tạo từ báo giá Accepted, một phần tạo trực tiếp
        var acceptedQuotes = quotes.Where(q => q.Status == QuoteStatus.Accepted).Take(4).ToList();
        ContractStatus[] fromQuoteStatuses =
        [
            ContractStatus.Active, ContractStatus.Active, ContractStatus.PendingSignature, ContractStatus.Completed
        ];

        for (var i = 0; i < acceptedQuotes.Count; i++)
        {
            var q = acceptedQuotes[i];
            var c = customers.First(x => x.Id == q.CustomerId);
            var st = fromQuoteStatuses[i];
            var start = now.AddDays(-rnd.Next(15, 180));
            // Cho 1 hợp đồng Active sắp hết hạn trong ~20 ngày để test bộ lọc sắp hết hạn
            var end = i == 0 ? now.AddDays(20) : start.AddYears(1);

            db.Contracts.Add(new Contract
            {
                Code = CodeGenerator.New("HD"),
                Title = $"Hợp đồng triển khai - {c.Name}",
                CustomerId = q.CustomerId,
                OpportunityId = q.OpportunityId,
                QuoteId = q.Id,
                Status = st,
                Value = q.Total,
                StartDate = start,
                EndDate = end,
                SignedDate = st is ContractStatus.Active or ContractStatus.Completed ? start.AddDays(-2) : null,
                PaymentTerms = "Thanh toán 50% khi ký, 50% khi nghiệm thu.",
                Notes = "Tạo từ báo giá đã được duyệt.",
                CreatedAt = start
            });
        }

        // Thêm 4 hợp đồng trực tiếp (Draft, PendingSignature, Active, Terminated)
        ContractStatus[] extraStatuses =
        [
            ContractStatus.Draft, ContractStatus.PendingSignature, ContractStatus.Active, ContractStatus.Terminated
        ];
        for (var i = 0; i < extraStatuses.Length; i++)
        {
            var c = customers[(i + 6) % customers.Count];
            var st = extraStatuses[i];
            var start = now.AddDays(-rnd.Next(5, 90));
            db.Contracts.Add(new Contract
            {
                Code = CodeGenerator.New("HD"),
                Title = $"Hợp đồng dịch vụ bảo trì - {c.Name}",
                CustomerId = c.Id,
                Status = st,
                Value = rnd.Next(3, 25) * 10_000_000m,
                StartDate = start,
                EndDate = i == 2 ? now.AddDays(12) : start.AddMonths(12),
                SignedDate = st is ContractStatus.Active or ContractStatus.Terminated ? start : null,
                PaymentTerms = "Thanh toán chuyển khoản trong 15 ngày.",
                CreatedAt = start
            });
        }

        await db.SaveChangesAsync(ct);
        logger.LogInformation("Đã nạp báo giá và hợp đồng mẫu.");
    }
}
