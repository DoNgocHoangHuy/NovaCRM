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
    CrmSettings settings,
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

        await BackfillSearchTextAsync(ct);
    }

    /// <summary>Đồng bộ SearchText không dấu cho dữ liệu cũ đã tồn tại trước khi thêm cột.</summary>
    private async Task BackfillSearchTextAsync(CancellationToken ct)
    {
        var changed = false;

        var customers = await db.Customers.IgnoreQueryFilters().Where(x => x.SearchText == "").ToListAsync(ct);
        foreach (var c in customers) { ApplicationDbContext.RefreshSearchText(c); changed = true; }

        var products = await db.Products.IgnoreQueryFilters().Where(x => x.SearchText == "").ToListAsync(ct);
        foreach (var p in products) { ApplicationDbContext.RefreshSearchText(p); changed = true; }

        var employees = await db.Employees.IgnoreQueryFilters().Where(x => x.SearchText == "").ToListAsync(ct);
        foreach (var e in employees) { ApplicationDbContext.RefreshSearchText(e); changed = true; }

        var opps = await db.Opportunities.IgnoreQueryFilters().Where(x => x.SearchText == "").ToListAsync(ct);
        foreach (var o in opps) { ApplicationDbContext.RefreshSearchText(o); changed = true; }

        var contracts = await db.Contracts.IgnoreQueryFilters().Where(x => x.SearchText == "").ToListAsync(ct);
        foreach (var c in contracts) { ApplicationDbContext.RefreshSearchText(c); changed = true; }

        var activities = await db.Activities.IgnoreQueryFilters().Where(x => x.SearchText == "").ToListAsync(ct);
        foreach (var a in activities) { ApplicationDbContext.RefreshSearchText(a); changed = true; }

        if (changed)
            await db.SaveChangesAsync(ct);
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
            ("PM-CRM", "Phần mềm CRM (license/năm)", 47_500_000m, "License"),
            ("PM-ERP", "Phần mềm ERP (license/năm)", 118_000_000m, "License"),
            ("TV-TRIENKHAI", "Dịch vụ triển khai", 24_800_000m, "Gói"),
            ("TV-DAOTAO", "Đào tạo người dùng", 8_500_000m, "Buổi"),
            ("HT-BAOTRI", "Bảo trì & hỗ trợ (năm)", 17_600_000m, "Năm"),
            ("TB-SERVER", "Máy chủ doanh nghiệp", 84_900_000m, "Bộ"),
        }.Select(p => new Product { Code = p.Item1, Name = p.Item2, UnitPrice = p.Item3, Unit = p.Item4 }).ToList();
        db.Products.AddRange(products);

        // Khách hàng: đa dạng loại hình, có cả cá nhân/hộ kinh doanh, một số bản ghi thiếu SĐT hoặc email như thực tế
        var customerSeeds = new (string Name, CustomerType Type, string? Email, string? Phone, string? City, string? Industry, string? ContactName, string? ContactRole)[]
        {
            ("Công ty CP Vật liệu Xây dựng Hoà Bình", CustomerType.Company, "muahang@vlxdhoabinh.vn", "0905184231", "Đà Nẵng", "Xây dựng", "Nguyễn Hoàng Nam", "Giám đốc"),
            ("TNHH Thương mại & Dịch vụ Minh Khang", CustomerType.Company, "info@minhkhang.com.vn", "0913478920", "TP. Hồ Chí Minh", "Bán lẻ", "Lê Minh Thư", "Trưởng phòng mua hàng"),
            ("Phòng khám Đa khoa Tâm Đức", CustomerType.Company, "hanhchinh@tamducclinic.vn", "02363891245", "Đà Nẵng", "Y tế", "BS. Trần Quang Huy", "Giám đốc chuyên môn"),
            ("Cửa hàng Nội thất Gỗ Việt", CustomerType.Company, "goviet.dn@gmail.com", null, "Đà Nẵng", "Bán lẻ", "Võ Thị Hạnh", "Chủ cửa hàng"),
            ("Công ty TNHH Logistics Cảng Xanh", CustomerType.Company, "ops@cangxanhlogistics.vn", "0988214509", "Hải Phòng", "Logistics", "Phạm Quốc Bảo", "Trưởng phòng vận hành"),
            ("HTX Nông sản Sạch Tây Nguyên", CustomerType.Company, "htx.taynguyen@gmail.com", "0974551208", "Đắk Lắk", "Sản xuất", "Y Blưm Niê", "Chủ nhiệm HTX"),
            ("Trường Mầm non Họa Mi", CustomerType.Company, "tuyensinh@mamnonhoami.edu.vn", "0903641782", "Hà Nội", "Giáo dục", "Đỗ Thu Trang", "Hiệu trưởng"),
            ("Nguyễn Thanh Tùng", CustomerType.Individual, "tung.nt88@gmail.com", "0918732450", "TP. Hồ Chí Minh", "Bán lẻ", null, null),
            ("Xưởng Cơ khí Chính xác Tân Tiến", CustomerType.Company, null, "0909412876", "Bình Dương", "Sản xuất", "Huỳnh Văn Dũng", "Quản đốc"),
            ("Công ty CP Du lịch Biển Xanh", CustomerType.Company, "booking@bienxanhtravel.vn", "0935619044", "Khánh Hoà", "Du lịch", "Phan Thị Kim Oanh", "Phó giám đốc"),
            ("Nhà hàng Hải sản Bến Cảng", CustomerType.Company, "bencang.seafood@gmail.com", null, "Đà Nẵng", "Du lịch", "Bùi Đức Thắng", "Quản lý"),
            ("Công ty TNHH Thiết bị Y tế An Khang", CustomerType.Company, "sales@ankhangmed.vn", "0902554819", "Hà Nội", "Y tế", "Ngô Hải Yến", "Kế toán trưởng"),
            ("Trần Thị Mai Hương", CustomerType.Individual, "maihuong.tran@outlook.com", null, "Cần Thơ", "Giáo dục", null, null),
            ("Công ty CP Thực phẩm Đồng Xanh", CustomerType.Company, "contact@dongxanhfood.vn", "0962184930", "TP. Hồ Chí Minh", "Sản xuất", "Đặng Vũ Long", "Giám đốc kinh doanh"),
            ("Trung tâm Anh ngữ Cầu Vồng", CustomerType.Company, "admin@cauvongenglish.edu.vn", "0938471102", "Huế", "Giáo dục", "Hoàng Ngọc Diệp", "Giám đốc trung tâm"),
            ("Công ty TNHH Vận tải Phương Nam", CustomerType.Company, "dieuhanh@phuongnamtrans.vn", "0914889231", "Cần Thơ", "Logistics", "Lý Thành Nhân", "Trưởng phòng điều độ"),
            ("Siêu thị Mini Mộc Lan", CustomerType.Company, "moclanmart@gmail.com", "0907312654", "TP. Hồ Chí Minh", "Bán lẻ", "Trương Mỹ Linh", "Chủ cơ sở"),
            ("Công ty CP Tư vấn Tài chính Việt Hưng", CustomerType.Company, "hello@viethungfin.vn", "02439721408", "Hà Nội", "Tài chính", "Vũ Mạnh Cường", "Chuyên viên cấp cao"),
            ("Phạm Văn Khải", CustomerType.Individual, null, "0979203418", "Hải Phòng", "Xây dựng", null, null),
            ("Công ty TNHH Bao bì Sông Hàn", CustomerType.Company, "kinhdoanh@baobisonghan.vn", "0905874129", "Đà Nẵng", "Sản xuất", "Nguyễn Thị Thuỷ", "Trưởng phòng KD"),
            ("Hiệu thuốc Gia Đình 24h", CustomerType.Company, "giadinh24h.pharma@gmail.com", null, "Hà Nội", "Y tế", "Đinh Văn Sơn", "Dược sĩ phụ trách"),
            ("Công ty CP Kiến trúc Không Gian Mới", CustomerType.Company, "studio@khonggianmoi.vn", "0919334781", "TP. Hồ Chí Minh", "Xây dựng", "KTS. Lê Gia Huy", "Giám đốc thiết kế"),
            ("Công ty TNHH Điện lạnh Á Châu", CustomerType.Company, "baogia@achaucooling.vn", "0932104855", "Bình Dương", "Sản xuất", "Tạ Minh Quân", "Phó giám đốc"),
            ("Khách sạn Phố Cổ Hội An", CustomerType.Company, "gm@phocohoianhotel.vn", "02353914228", "Quảng Nam", "Du lịch", "Nguyễn Xuân Mai", "Tổng quản lý"),
            ("Công ty TNHH Giải pháp Kho vận Mekong", CustomerType.Company, "ops@mekongwarehouse.vn", "0945781923", "Cần Thơ", "Logistics", "Trần Hữu Phước", "Trưởng kho"),
            ("Lê Quốc Việt", CustomerType.Individual, "viet.lq92@gmail.com", "0983441209", null, null, null, null),
            ("Công ty CP Thép Nam Việt", CustomerType.Company, "sales@thepnamviet.com.vn", "0908662314", "Hải Phòng", "Xây dựng", "Đoàn Văn Hải", "Giám đốc cung ứng"),
            ("Công ty TNHH Mỹ phẩm Thảo Mộc", CustomerType.Company, "cskh@thaomocbeauty.vn", null, "TP. Hồ Chí Minh", "Bán lẻ", "Mai Phương Anh", "Founder"),
            ("Trung tâm Tin học Bắc Trung Bộ", CustomerType.Company, "tinhoc.btb@gmail.com", "0912789430", "Huế", "Giáo dục", "Hồ Sỹ Tuấn", "Phó giám đốc"),
            ("Công ty CP Chế biến Thuỷ sản Hải Âu", CustomerType.Company, "export@haiauseafood.vn", "0906448120", "Khánh Hoà", "Sản xuất", "Cao Văn Minh", "Giám đốc nhà máy"),
        };

        var customers = new List<Customer>();
        for (var i = 0; i < customerSeeds.Length; i++)
        {
            var s = customerSeeds[i];
            var owner = sales[i % sales.Count];
            var c = new Customer
            {
                Code = CodeGenerator.New("KH"),
                Name = s.Name,
                Type = s.Type,
                Email = s.Email,
                Phone = s.Phone,
                City = s.City,
                Industry = s.Industry,
                Source = (LeadSource)rnd.Next(1, 8),
                Status = (CustomerStatus)rnd.Next(1, 4),
                OwnerId = owner.Id,
                CreatedAt = now.AddDays(-rnd.Next(0, 330)),
                Contacts = s.ContactName is null
                    ? []
                    : [new Contact { FullName = s.ContactName, Position = s.ContactRole, Phone = s.Phone, IsPrimary = true }]
            };
            customers.Add(c);
        }
        db.Customers.AddRange(customers);

        // Cơ hội: trải đều 12 tháng gần nhất với số tiền lẻ thực tế
        string[] oppTitles = [
            "Triển khai CRM cho đội kinh doanh", "Nâng cấp phân hệ kế toán ERP",
            "Gói bảo trì hệ thống năm 2026", "Đào tạo sử dụng phần mềm nội bộ",
            "Cung cấp máy chủ và hạ tầng mạng", "Tích hợp tổng đài CSKH & CRM",
            "Mở rộng thêm 15 tài khoản người dùng"
        ];
        var opportunities = new List<Opportunity>();
        for (var i = 0; i < 70; i++)
        {
            var customer = customers[rnd.Next(customers.Count)];
            var stage = (OpportunityStage)rnd.Next(1, 7);
            var amount = rnd.Next(18, 540) * 1_000_000m + rnd.Next(1, 19) * 50_000m;
            var opp = new Opportunity
            {
                Code = CodeGenerator.New("CH"),
                Title = $"{oppTitles[rnd.Next(oppTitles.Length)]} ({customer.Name})",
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
        logger.LogInformation("Đã nạp dữ liệu demo cho tài khoản manager@/sales1@/sales2@/sales3@novacrm.local.");
    }

    /// <summary>Nạp báo giá, hợp đồng, đợt thanh toán và ghi chú mẫu nếu chưa có.</summary>
    private async Task SeedDemoQuotesAndContractsAsync(CancellationToken ct)
    {
        if (await db.Quotes.AnyAsync(ct) || await db.Contracts.AnyAsync(ct)) return;

        var customers = await db.Customers.OrderBy(c => c.CreatedAt).Take(15).ToListAsync(ct);
        var products = await db.Products.Where(p => p.IsActive).ToListAsync(ct);
        if (customers.Count == 0 || products.Count == 0) return;

        var manager = await db.Employees.FirstOrDefaultAsync(e => e.Email == "manager@novacrm.local", ct);
        var sales1 = await db.Employees.FirstOrDefaultAsync(e => e.Email == "sales1@novacrm.local", ct);
        var opps = await db.Opportunities.ToListAsync(ct);
        var now = DateTime.UtcNow;
        var todayStart = BusinessTime.TodayStartUtc();
        var rnd = new Random(2027);

        QuoteStatus[] quoteStatuses =
        [
            QuoteStatus.Draft, QuoteStatus.Draft,
            QuoteStatus.PendingApproval, QuoteStatus.PendingApproval,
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
            var validUntil = status == QuoteStatus.Expired
                ? todayStart.AddDays(-rnd.Next(2, 10))
                : todayStart.AddDays(rnd.Next(10, 35));

            var lineCount = rnd.Next(1, 4);
            var chosen = products.OrderBy(_ => rnd.Next()).Take(lineCount).ToList();
            var items = chosen.Select((p, idx) => new QuoteItem
            {
                ProductId = p.Id,
                Description = p.Name,
                Quantity = rnd.Next(1, 4),
                UnitPrice = p.UnitPrice,
                DiscountPercent = status == QuoteStatus.PendingApproval && idx == 0
                    ? rnd.Next(18, 24)
                    : rnd.Next(0, 3) * 5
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
                Notes = status switch
                {
                    QuoteStatus.Accepted => "Khách hàng đã xác nhận điều khoản và giá.",
                    QuoteStatus.PendingApproval => "Đề xuất chiết khấu ưu đãi cho khách hàng ký gói triển khai năm đầu.",
                    _ => "Báo giá có hiệu lực 30 ngày kể từ ngày lập."
                },
                CreatedAt = issue,
                Items = items
            };
            quote.ApplyTotals(items, settings.QuoteApprovalDiscountThreshold, settings.QuoteApprovalAmountThreshold);

            if (status == QuoteStatus.PendingApproval)
            {
                quote.RequiresApproval = true;
                quote.ApprovalStatus = QuoteApprovalStatus.Pending;
            }
            else if (quote.RequiresApproval && status is QuoteStatus.Sent or QuoteStatus.Accepted or QuoteStatus.Rejected)
            {
                quote.ApprovalStatus = QuoteApprovalStatus.Approved;
                quote.ApprovedById = manager?.UserId;
                quote.ApprovedByName = manager?.FullName ?? "Trần Quản Lý";
                quote.ApprovedAt = issue.AddHours(4);
                quote.ApprovalNote = "Đã duyệt theo chính sách khách hàng doanh nghiệp.";
            }

            quotes.Add(quote);
        }
        db.Quotes.AddRange(quotes);

        // Hợp đồng: một phần tạo từ báo giá Accepted, một phần tạo trực tiếp
        var contracts = new List<Contract>();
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
            var start = todayStart.AddDays(-rnd.Next(15, 120));
            // Cho 1 hợp đồng Active sắp hết hạn trong ~20 ngày để test bộ lọc sắp hết hạn
            var end = i == 0 ? todayStart.AddDays(20) : start.AddYears(1);

            contracts.Add(new Contract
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
                PaymentTerms = "Thanh toán 30% đặt cọc khi ký, 70% khi nghiệm thu.",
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
            var start = todayStart.AddDays(-rnd.Next(5, 90));
            contracts.Add(new Contract
            {
                Code = CodeGenerator.New("HD"),
                Title = $"Hợp đồng dịch vụ bảo trì - {c.Name}",
                CustomerId = c.Id,
                Status = st,
                Value = rnd.Next(32, 245) * 1_000_000m + rnd.Next(1, 19) * 50_000m,
                StartDate = start,
                EndDate = i == 2 ? todayStart.AddDays(12) : start.AddMonths(12),
                SignedDate = st is ContractStatus.Active or ContractStatus.Terminated ? start : null,
                PaymentTerms = "Thanh toán chuyển khoản trong 15 ngày.",
                CreatedAt = start
            });
        }
        db.Contracts.AddRange(contracts);

        // Đợt thanh toán mẫu cho các hợp đồng Hiệu lực và Hoàn thành
        foreach (var con in contracts.Where(x => x.Status is ContractStatus.Active or ContractStatus.Completed))
        {
            var deposit = Math.Round(con.Value * 0.3m, 0);
            var finalAmt = Math.Max(0m, con.Value - deposit);
            var isCompleted = con.Status == ContractStatus.Completed;

            db.ContractPayments.Add(new ContractPayment
            {
                Contract = con,
                Title = "Đợt 1 - Đặt cọc 30%",
                Amount = deposit,
                DueDate = con.StartDate.AddDays(5),
                PaidDate = con.StartDate.AddDays(3),
                Status = PaymentStatus.Paid,
                PaymentMethod = "Chuyển khoản",
                InvoiceNumber = $"INV-{con.Code}-01"
            });

            var due2 = isCompleted ? con.StartDate.AddDays(45) : todayStart.AddDays(con.Code.GetHashCode() % 2 == 0 ? 5 : -4);
            db.ContractPayments.Add(new ContractPayment
            {
                Contract = con,
                Title = "Đợt 2 - Nghiệm thu 70%",
                Amount = finalAmt,
                DueDate = due2,
                PaidDate = isCompleted ? due2.AddDays(-1) : null,
                Status = isCompleted ? PaymentStatus.Paid : (due2 < todayStart ? PaymentStatus.Overdue : PaymentStatus.Pending),
                PaymentMethod = isCompleted ? "Chuyển khoản" : null,
                InvoiceNumber = isCompleted ? $"INV-{con.Code}-02" : null
            });
        }

        // Ghi chú nội bộ mẫu (có ghim & @mention) để màn hình 360° có dữ liệu ngay khi demo
        var authorEmp = sales1 ?? manager;
        if (authorEmp is not null && customers.Count >= 3)
        {
            db.EntityNotes.AddRange(
                new EntityNote
                {
                    EntityType = "Customer",
                    EntityId = customers[0].Id,
                    Content = $"Khách hàng ưu tiên triển khai trước quý mới. {(manager is not null ? $"@{manager.FullName}" : "")} xem giúp chính sách thanh toán 2 đợt.",
                    AuthorUserId = authorEmp.UserId,
                    AuthorEmployeeId = authorEmp.Id,
                    AuthorName = authorEmp.FullName,
                    MentionedEmployeeIds = manager?.Id.ToString(),
                    IsPinned = true,
                    CreatedAt = now.AddDays(-2)
                },
                new EntityNote
                {
                    EntityType = "Customer",
                    EntityId = customers[1].Id,
                    Content = "Đã gửi tài liệu kỹ thuật và thống nhất lịch demo trực tiếp với phòng CNTT.",
                    AuthorUserId = authorEmp.UserId,
                    AuthorEmployeeId = authorEmp.Id,
                    AuthorName = authorEmp.FullName,
                    IsPinned = false,
                    CreatedAt = now.AddDays(-1)
                });
        }

        await db.SaveChangesAsync(ct);
        logger.LogInformation("Đã nạp báo giá, hợp đồng, đợt thanh toán và ghi chú mẫu.");
    }
}
