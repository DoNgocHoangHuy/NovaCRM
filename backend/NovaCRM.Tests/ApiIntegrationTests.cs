using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Application.Features.Attachments;
using NovaCRM.Application.Features.AuditLogs;
using NovaCRM.Application.Features.Auth;
using NovaCRM.Application.Features.Contracts;
using NovaCRM.Application.Features.Customers;
using NovaCRM.Application.Features.Dashboard;
using NovaCRM.Application.Features.Employees;
using NovaCRM.Application.Features.Kpi;
using NovaCRM.Application.Features.Notes;
using NovaCRM.Application.Features.Opportunities;
using NovaCRM.Application.Features.Products;
using NovaCRM.Application.Features.Quotes;
using NovaCRM.Application.Features.RecycleBin;
using NovaCRM.Application.Features.Reports;
using NovaCRM.Application.Features.Search;
using NovaCRM.Domain.Entities;
using NovaCRM.Domain.Enums;
using NovaCRM.Infrastructure.Persistence;
using NovaCRM.Infrastructure.Seed;
using NovaCRM.Infrastructure.Services;

namespace NovaCRM.Tests;

public sealed record CapturedEmail(string To, string Subject, string HtmlBody, IReadOnlyList<EmailAttachment>? Attachments = null);

public sealed class CapturingEmailSender : IEmailSender
{
    public ConcurrentQueue<CapturedEmail> Sent { get; } = new();

    public Task SendAsync(
        string toEmail,
        string subject,
        string htmlBody,
        CancellationToken ct = default,
        IReadOnlyList<EmailAttachment>? attachments = null)
    {
        Sent.Enqueue(new CapturedEmail(toEmail, subject, htmlBody, attachments));
        return Task.CompletedTask;
    }

    public async Task<CapturedEmail?> WaitForAsync(Func<CapturedEmail, bool> predicate, int timeoutMs = 3000)
    {
        var deadline = DateTime.UtcNow.AddMilliseconds(timeoutMs);
        while (DateTime.UtcNow < deadline)
        {
            var found = Sent.LastOrDefault(predicate);
            if (found is not null) return found;
            await Task.Delay(25);
        }
        return Sent.LastOrDefault(predicate);
    }
}

public sealed class NovaCrmFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly SqliteConnection? _sqliteConnection;
    private readonly string? _sqlServerConnectionString;
    private readonly string _uploadDir = Path.Combine(Path.GetTempPath(), $"novacrm-test-uploads-{Guid.NewGuid():N}");

    public CapturingEmailSender EmailCapture { get; } = new();

    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    public NovaCrmFactory()
    {
        _sqlServerConnectionString = Environment.GetEnvironmentVariable("TEST_SQLSERVER_CONNECTION");
        if (string.IsNullOrWhiteSpace(_sqlServerConnectionString))
            _sqliteConnection = new SqliteConnection("DataSource=:memory:");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        var testSettings = new Dictionary<string, string?>
        {
            ["Jwt:Secret"] = "NovaCRM-Integration-Test-Secret-Key-At-Least-32-Chars!",
            ["App:PublicBaseUrl"] = "https://crm.novacrm.test",
            ["Database:AutoMigrate"] = "false",
            ["BackgroundJobs:Enabled"] = "false",
            ["RateLimit:AuthPermitPerMinute"] = "100",
            ["RateLimit:ApiPermitPerMinute"] = "1000",
            ["Storage:RootPath"] = _uploadDir,
            ["Seed:AdminEmail"] = "admin@novacrm.local",
            ["Seed:AdminPassword"] = "Admin@12345",
            ["Seed:DemoData"] = "true"
        };
        foreach (var (k, v) in testSettings)
            builder.UseSetting(k, v);
        builder.ConfigureAppConfiguration((_, cfg) => cfg.AddInMemoryCollection(testSettings));

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<Microsoft.EntityFrameworkCore.Infrastructure.IDbContextOptionsConfiguration<ApplicationDbContext>>();
            services.RemoveAll<DbContextOptions<ApplicationDbContext>>();
            services.RemoveAll<ApplicationDbContext>();

            if (!string.IsNullOrWhiteSpace(_sqlServerConnectionString))
            {
                services.AddDbContext<ApplicationDbContext>(o => o.UseSqlServer(_sqlServerConnectionString));
            }
            else
            {
                services.AddDbContext<ApplicationDbContext>(o => o.UseSqlite(_sqliteConnection!));
            }

            services.RemoveAll<IEmailSender>();
            services.AddSingleton<IEmailSender>(EmailCapture);
        });
    }

    public async Task InitializeAsync()
    {
        if (_sqliteConnection is not null)
            await _sqliteConnection.OpenAsync();

        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        if (!string.IsNullOrWhiteSpace(_sqlServerConnectionString))
        {
            await db.Database.EnsureDeletedAsync();
            await db.Database.MigrateAsync();
        }
        else
        {
            await db.Database.EnsureCreatedAsync();
        }
        await scope.ServiceProvider.GetRequiredService<DatabaseSeeder>().SeedAsync();
    }

    public new async Task DisposeAsync()
    {
        if (_sqliteConnection is not null)
            await _sqliteConnection.DisposeAsync();
        if (Directory.Exists(_uploadDir))
            Directory.Delete(_uploadDir, recursive: true);
        await base.DisposeAsync();
    }

    public async Task<(HttpClient Client, AuthResponse Auth, string RefreshCookie)> LoginAsAsync(string email, string password)
    {
        var client = CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
        var res = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest { Email = email, Password = password });
        res.EnsureSuccessStatusCode();

        var auth = (await res.Content.ReadFromJsonAsync<AuthResponse>(JsonOptions))!;
        var cookie = res.Headers.TryGetValues("Set-Cookie", out var cookies)
            ? cookies.FirstOrDefault(c => c.StartsWith("novacrm_refresh=", StringComparison.Ordinal)) ?? ""
            : "";

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        return (client, auth, cookie);
    }
}

public class ApiIntegrationTests(NovaCrmFactory factory) : IClassFixture<NovaCrmFactory>
{
    [Fact]
    public async Task HealthCheck_ReturnsHealthyWithDatabaseStatus_AndCorrelationIdHeader()
    {
        var client = factory.CreateClient();
        var res = await client.GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.True(res.Headers.Contains("X-Correlation-ID"));
        var body = await res.Content.ReadAsStringAsync();
        Assert.Contains("Healthy", body);
        Assert.Contains("database", body);
    }

    [Fact]
    public async Task Login_SetsHttpOnlyCookie_AndRefreshRotatesSessionWithoutLocalStorageToken()
    {
        var (client, auth, cookie) = await factory.LoginAsAsync("admin@novacrm.local", "Admin@12345");

        Assert.False(string.IsNullOrWhiteSpace(auth.AccessToken));
        Assert.Null(auth.RefreshToken);
        Assert.Contains("novacrm_refresh=", cookie);
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);

        var rawCookiePair = cookie.Split(';')[0];
        var refreshReq = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh")
        {
            Content = JsonContent.Create(new { })
        };
        refreshReq.Headers.Add("Cookie", rawCookiePair);

        var refreshRes = await client.SendAsync(refreshReq);
        Assert.Equal(HttpStatusCode.OK, refreshRes.StatusCode);
        var refreshed = await refreshRes.Content.ReadFromJsonAsync<AuthResponse>(NovaCrmFactory.JsonOptions);
        Assert.NotNull(refreshed);
        Assert.False(string.IsNullOrWhiteSpace(refreshed!.AccessToken));
    }

    [Fact]
    public async Task P0_ForgotPassword_NeverReturnsResetToken_AndIgnoresSpoofedOriginHeader()
    {
        var client = factory.CreateClient();
        var req = new HttpRequestMessage(HttpMethod.Post, "/api/auth/forgot-password")
        {
            Content = JsonContent.Create(new ForgotPasswordRequest { Email = "sales3@novacrm.local" })
        };
        // Giả mạo Origin độc hại — server phải bỏ qua hoàn toàn và dùng App:PublicBaseUrl cố định!
        req.Headers.Add("Origin", "https://evil-phishing.example");

        var res = await client.SendAsync(req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var rawBody = await res.Content.ReadAsStringAsync();
        Assert.DoesNotContain("devResetToken", rawBody, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("token", rawBody, StringComparison.OrdinalIgnoreCase);

        // Kiểm tra email đã gửi qua hàng đợi nền chứa đúng PublicBaseUrl cố định và KHÔNG chứa evil-phishing.example
        var email = await factory.EmailCapture.WaitForAsync(e =>
            e.To == "sales3@novacrm.local" && e.Subject.Contains("đặt lại mật khẩu", StringComparison.OrdinalIgnoreCase));
        Assert.NotNull(email);
        Assert.Contains("https://crm.novacrm.test/reset-password?", email!.HtmlBody);
        Assert.DoesNotContain("evil-phishing.example", email.HtmlBody);

        // Trích xuất token từ email để xác minh luồng đặt lại mật khẩu thật hoạt động
        var m = Regex.Match(email.HtmlBody, @"token=([^""&]+)");
        Assert.True(m.Success);
        var token = WebUtility.UrlDecode(m.Groups[1].Value);

        var resetRes = await client.PostAsJsonAsync("/api/auth/reset-password-token", new ResetPasswordWithTokenRequest
        {
            Email = "sales3@novacrm.local",
            Token = token,
            NewPassword = "NewPassword123"
        });
        Assert.Equal(HttpStatusCode.NoContent, resetRes.StatusCode);

        var (_, auth, _) = await factory.LoginAsAsync("sales3@novacrm.local", "NewPassword123");
        Assert.Equal("sales3@novacrm.local", auth.User.Email);
    }

    [Fact]
    public async Task P0_SalesCannotBypassQuoteApproval_ByPatchingAcceptedDirectly()
    {
        var (sales, _, _) = await factory.LoginAsAsync("sales1@novacrm.local", "Demo@12345");
        var custPage = (await sales.GetFromJsonAsync<PagedResult<CustomerListItem>>("/api/customers?pageSize=5", NovaCrmFactory.JsonOptions))!;
        var cust = custPage.Items[0];

        // Sales tạo báo giá chiết khấu 40% (> 15%)
        var qRes = await sales.PostAsJsonAsync("/api/quotes", new QuoteRequest
        {
            CustomerId = cust.Id,
            ValidUntil = DateTime.UtcNow.AddDays(30),
            TaxPercent = 10,
            Items = [new QuoteItemRequest { Description = "Gói VIP CK 40%", Quantity = 1, UnitPrice = 50_000_000m, DiscountPercent = 40 }]
        });
        Assert.Equal(HttpStatusCode.Created, qRes.StatusCode);
        var quote = (await qRes.Content.ReadFromJsonAsync<QuoteDetail>(NovaCrmFactory.JsonOptions))!;
        Assert.True(quote.RequiresApproval);

        // P0 Regression: Sales cố PATCH Accepted thẳng từ Draft → PHẢI BỊ CHẶN 400!
        var bypassAccepted = await sales.PatchAsJsonAsync($"/api/quotes/{quote.Id}/status", new ChangeQuoteStatusRequest { Status = QuoteStatus.Accepted });
        Assert.Equal(HttpStatusCode.BadRequest, bypassAccepted.StatusCode);

        // Sales cố gửi thẳng Sent → PHẢI BỊ CHẶN 400!
        var bypassSent = await sales.PatchAsJsonAsync($"/api/quotes/{quote.Id}/status", new ChangeQuoteStatusRequest { Status = QuoteStatus.Sent });
        Assert.Equal(HttpStatusCode.BadRequest, bypassSent.StatusCode);

        // Gửi duyệt rồi cố PATCH Accepted trong khi đang PendingApproval → VẪN BỊ CHẶN 400!
        var sub = await sales.PostAsync($"/api/quotes/{quote.Id}/submit-approval", null);
        Assert.Equal(HttpStatusCode.OK, sub.StatusCode);
        var bypassPending = await sales.PatchAsJsonAsync($"/api/quotes/{quote.Id}/status", new ChangeQuoteStatusRequest { Status = QuoteStatus.Accepted });
        Assert.Equal(HttpStatusCode.BadRequest, bypassPending.StatusCode);
    }

    [Fact]
    public async Task P1_RateLimit_CannotBeBypassedBySpoofingXForwardedFor()
    {
        // Dùng factory riêng với AuthPermitPerMinute=3 và KHÔNG khai báo KnownProxies → X-Forwarded-For giả mạo phải bị phớt lờ!
        await using var strictFactory = factory.WithWebHostBuilder(b =>
        {
            b.ConfigureAppConfiguration((_, cfg) => cfg.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["RateLimit:AuthPermitPerMinute"] = "3"
            }));
        });
        var client = strictFactory.CreateClient();

        for (var i = 0; i < 3; i++)
        {
            var req = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login")
            {
                Content = JsonContent.Create(new LoginRequest { Email = "nobody@novacrm.local", Password = "WrongPassword1" })
            };
            // Đổi X-Forwarded-For mỗi request để thử vượt rate limit
            req.Headers.Add("X-Forwarded-For", $"198.51.100.{i + 1}");
            var r = await client.SendAsync(req);
            Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        }

        // Lần thứ 4 dù đổi sang IP giả khác vẫn phải bị 429 TooManyRequests!
        var req4 = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login")
        {
            Content = JsonContent.Create(new LoginRequest { Email = "nobody@novacrm.local", Password = "WrongPassword1" })
        };
        req4.Headers.Add("X-Forwarded-For", "198.51.100.99");
        var res4 = await client.SendAsync(req4);
        Assert.Equal(HttpStatusCode.TooManyRequests, res4.StatusCode);
    }

    [Fact]
    public async Task P1_ManagerCannotEditOrDeactivateAdmin_And_DeactivatedJwtIsRevokedImmediately()
    {
        var (admin, adminAuth, _) = await factory.LoginAsAsync("admin@novacrm.local", "Admin@12345");
        var (manager, _, _) = await factory.LoginAsAsync("manager@novacrm.local", "Demo@12345");

        // Manager cố sửa hoặc vô hiệu hoá Admin → 403 Forbidden
        var adminEmp = (await admin.GetFromJsonAsync<EmployeeDto>($"/api/employees/{adminAuth.User.EmployeeId}", NovaCrmFactory.JsonOptions))!;
        var attackAdmin = await manager.PutAsJsonAsync($"/api/employees/{adminEmp.Id}", new UpdateEmployeeRequest
        {
            FullName = adminEmp.FullName,
            IsActive = false,
            RowVersion = adminEmp.RowVersion
        });
        Assert.Equal(HttpStatusCode.Forbidden, attackAdmin.StatusCode);

        // Tạo 1 user tạm, đăng nhập lấy JWT còn hạn 60 phút, sau đó Admin vô hiệu hoá → JWT cũ phải bị 401 NGAY LẬP TỨC!
        var tempEmail = $"temp-{Guid.NewGuid():N}@novacrm.local";
        var regRes = await admin.PostAsJsonAsync("/api/auth/register", new RegisterRequest
        {
            Email = tempEmail, Password = "Password123", FullName = "Temp Sales", Role = "Sales"
        });
        Assert.Equal(HttpStatusCode.Created, regRes.StatusCode);
        var tempUser = (await regRes.Content.ReadFromJsonAsync<UserInfoDto>(NovaCrmFactory.JsonOptions))!;

        var (tempClient, _, _) = await factory.LoginAsAsync(tempEmail, "Password123");
        Assert.Equal(HttpStatusCode.OK, (await tempClient.GetAsync("/api/auth/me")).StatusCode);

        // Admin vô hiệu hoá tempUser
        var tempEmp = (await admin.GetFromJsonAsync<EmployeeDto>($"/api/employees/{tempUser.EmployeeId}", NovaCrmFactory.JsonOptions))!;
        var deactivateRes = await admin.PutAsJsonAsync($"/api/employees/{tempEmp.Id}", new UpdateEmployeeRequest
        {
            FullName = tempEmp.FullName,
            IsActive = false,
            RowVersion = tempEmp.RowVersion
        });
        Assert.Equal(HttpStatusCode.OK, deactivateRes.StatusCode);

        // Access Token cũ của tempUser lập tức bị từ chối 401 (không chờ hết 60 phút)!
        Assert.Equal(HttpStatusCode.Unauthorized, (await tempClient.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task P1_SalesDataIsolation_ImportCsv_And_TransferCustomers()
    {
        var (sales1, _, _) = await factory.LoginAsAsync("sales1@novacrm.local", "Demo@12345");
        var (sales2, _, _) = await factory.LoginAsAsync("sales2@novacrm.local", "Demo@12345");
        var (manager, _, _) = await factory.LoginAsAsync("manager@novacrm.local", "Demo@12345");

        // Sales 2 tạo khách hàng riêng
        var s2Email = $"s2-{Guid.NewGuid():N}@test.vn";
        var cRes = await sales2.PostAsJsonAsync("/api/customers", new CustomerRequest
        {
            Name = "KH Riêng Của Sales 2",
            Type = CustomerType.Company,
            Email = s2Email,
            Status = CustomerStatus.Lead,
            Source = LeadSource.Referral
        });
        Assert.Equal(HttpStatusCode.Created, cRes.StatusCode);
        var s2Cust = (await cRes.Content.ReadFromJsonAsync<CustomerDetail>(NovaCrmFactory.JsonOptions))!;

        // Sales 1 KHÔNG xem được khách hàng của Sales 2 (404)
        Assert.Equal(HttpStatusCode.NotFound, (await sales1.GetAsync($"/api/customers/{s2Cust.Id}")).StatusCode);

        // CSV Import chống trùng email/MST trong DB và trong chính file CSV
        var dupEmail = $"imp-{Guid.NewGuid():N}@test.vn";
        var dupTax = $"03{Random.Shared.Next(10000000, 99999999)}";
        var impRes = await sales1.PostAsJsonAsync("/api/customers/import", new ImportCustomersRequest
        {
            Items =
            [
                new CustomerRequest { Name = "Import OK 1", Email = dupEmail, TaxCode = dupTax, Type = CustomerType.Company },
                new CustomerRequest { Name = "Import Trùng Email Trong File", Email = dupEmail, Type = CustomerType.Company },
                new CustomerRequest { Name = "Import Trùng DB", Email = s2Email, Type = CustomerType.Company },
                new CustomerRequest { Name = "Import Trùng MST Trong File", TaxCode = dupTax, Type = CustomerType.Company }
            ]
        });
        Assert.Equal(HttpStatusCode.OK, impRes.StatusCode);
        var imp = (await impRes.Content.ReadFromJsonAsync<ImportCustomersResult>(NovaCrmFactory.JsonOptions))!;
        Assert.Equal(1, imp.Imported);
        Assert.Equal(3, imp.Skipped);

        // Manager chuyển giao khách hàng từ Sales 2 sang Sales 1
        var empPage = (await manager.GetFromJsonAsync<PagedResult<EmployeeDto>>("/api/employees?pageSize=50", NovaCrmFactory.JsonOptions))!;
        var e1 = empPage.Items.First(e => e.Email == "sales1@novacrm.local");
        var e2 = empPage.Items.First(e => e.Email == "sales2@novacrm.local");

        var trRes = await manager.PostAsJsonAsync("/api/customers/transfer", new TransferCustomersRequest
        {
            FromEmployeeId = e2.Id,
            ToEmployeeId = e1.Id,
            IncludeOpenOpportunities = true,
            IncludePlannedActivities = true
        });
        Assert.Equal(HttpStatusCode.OK, trRes.StatusCode);
        var tr = (await trRes.Content.ReadFromJsonAsync<TransferCustomersResult>(NovaCrmFactory.JsonOptions))!;
        Assert.True(tr.CustomersTransferred >= 1);

        // Sau khi chuyển giao, Sales 1 đã xem được khách hàng trước đây của Sales 2
        Assert.Equal(HttpStatusCode.OK, (await sales1.GetAsync($"/api/customers/{s2Cust.Id}")).StatusCode);
    }

    [Fact]
    public async Task P1_P2_MandatoryRowVersion_Concurrency409_CascadeSoftDelete_And_ParentRestoreGuard()
    {
        var (admin, _, _) = await factory.LoginAsAsync("admin@novacrm.local", "Admin@12345");

        var createRes = await admin.PostAsJsonAsync("/api/customers", new CustomerRequest
        {
            Name = "Công ty Kiểm Thử Cascade & RowVersion",
            Type = CustomerType.Company,
            Email = $"conc-{Guid.NewGuid():N}@test.vn",
            Status = CustomerStatus.Lead,
            Source = LeadSource.Website
        });
        Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        var created = (await createRes.Content.ReadFromJsonAsync<CustomerDetail>(NovaCrmFactory.JsonOptions))!;
        Assert.False(string.IsNullOrWhiteSpace(created.RowVersion));

        // P2: Thiếu RowVersion khi PUT → PHẢI BỊ CHẶN 400!
        var missingRv = await admin.PutAsJsonAsync($"/api/customers/{created.Id}", new CustomerRequest
        {
            Name = "No RowVersion",
            Type = CustomerType.Company,
            Email = created.Email,
            Status = CustomerStatus.Lead,
            Source = LeadSource.Website,
            RowVersion = null
        });
        Assert.Equal(HttpStatusCode.BadRequest, missingRv.StatusCode);

        // Cập nhật hợp lệ với RowVersion → 200
        var update1 = await admin.PutAsJsonAsync($"/api/customers/{created.Id}", new CustomerRequest
        {
            Name = "Công ty Kiểm Thử (Updated A)",
            Type = CustomerType.Company,
            Email = created.Email,
            Status = CustomerStatus.Prospect,
            Source = LeadSource.Website,
            RowVersion = created.RowVersion
        });
        Assert.Equal(HttpStatusCode.OK, update1.StatusCode);

        // Cập nhật đè bằng RowVersion cũ → 409 Conflict
        var update2 = await admin.PutAsJsonAsync($"/api/customers/{created.Id}", new CustomerRequest
        {
            Name = "Công ty Kiểm Thử (Stale B)",
            Type = CustomerType.Company,
            Email = created.Email,
            Status = CustomerStatus.Customer,
            Source = LeadSource.Website,
            RowVersion = created.RowVersion
        });
        Assert.Equal(HttpStatusCode.Conflict, update2.StatusCode);

        // Kiểm tra Audit Log đã ghi OldValues -> NewValues diff
        var logs = (await admin.GetFromJsonAsync<PagedResult<AuditLogDto>>(
            $"/api/audit-logs?entityType=Customer&action=Updated&search={Uri.EscapeDataString(created.Code)}",
            NovaCrmFactory.JsonOptions))!;
        Assert.NotEmpty(logs.Items);
        Assert.Contains("Updated A", logs.Items[0].NewValues ?? "");
        Assert.Contains("Lead", logs.Items[0].OldValues ?? "");

        // Tạo 1 Cơ hội con thuộc khách hàng này
        var oppRes = await admin.PostAsJsonAsync("/api/opportunities", new OpportunityRequest
        {
            Title = "Cơ hội con test cascade",
            CustomerId = created.Id,
            Amount = 25_000_000m
        });
        Assert.Equal(HttpStatusCode.Created, oppRes.StatusCode);
        var opp = (await oppRes.Content.ReadFromJsonAsync<OpportunityDetail>(NovaCrmFactory.JsonOptions))!;

        // Xoá mềm khách hàng → Cơ hội con cũng bị xoá mềm theo (cascade)!
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/customers/{created.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/opportunities/{opp.Id}")).StatusCode);

        // Cố khôi phục cơ hội con khi khách hàng cha vẫn đang trong Thùng rác → PHẢI BỊ CHẶN 409 Conflict!
        var badRestore = await admin.PostAsync($"/api/recycle-bin/Opportunity/{opp.Id}/restore", null);
        Assert.Equal(HttpStatusCode.Conflict, badRestore.StatusCode);

        // Khôi phục khách hàng cha trước, rồi khôi phục cơ hội con → thành công!
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsync($"/api/recycle-bin/Customer/{created.Id}/restore", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsync($"/api/recycle-bin/Opportunity/{opp.Id}/restore", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync($"/api/opportunities/{opp.Id}")).StatusCode);
    }

    [Fact]
    public async Task P1_ContractIntegrity_PaymentsCap_SignedDatePreserved_UniqueQuote_WorkerOffByOne_And_FullCrmFlow()
    {
        var (sales, _, _) = await factory.LoginAsAsync("sales1@novacrm.local", "Demo@12345");
        var (manager, _, _) = await factory.LoginAsAsync("manager@novacrm.local", "Demo@12345");

        var custPage = (await sales.GetFromJsonAsync<PagedResult<CustomerListItem>>("/api/customers?pageSize=5", NovaCrmFactory.JsonOptions))!;
        var cust = custPage.Items[0];

        // 1. Luồng duyệt báo giá chuẩn: Draft → PendingApproval → Approved → Sent → Accepted
        var qRes = await sales.PostAsJsonAsync("/api/quotes", new QuoteRequest
        {
            CustomerId = cust.Id,
            ValidUntil = BusinessTime.TodayStartUtc(), // Hết hạn CUỐI ngày hôm nay theo giờ VN — worker KHÔNG được hết hạn sớm!
            TaxPercent = 10,
            Items = [new QuoteItemRequest { Description = "Gói ERP Enterprise", Quantity = 1, UnitPrice = 100_000_000m, DiscountPercent = 25 }]
        });
        Assert.Equal(HttpStatusCode.Created, qRes.StatusCode);
        var quote = (await qRes.Content.ReadFromJsonAsync<QuoteDetail>(NovaCrmFactory.JsonOptions))!;

        // Kiểm tra Worker KHÔNG làm hết hạn sớm báo giá có ValidUntil == hôm nay (00:00)
        using (var scope = factory.Services.CreateScope())
        {
            var worker = new CrmMaintenanceWorker(
                scope.ServiceProvider.GetRequiredService<IServiceScopeFactory>(),
                scope.ServiceProvider.GetRequiredService<Microsoft.Extensions.Configuration.IConfiguration>(),
                scope.ServiceProvider.GetRequiredService<Microsoft.Extensions.Logging.ILogger<CrmMaintenanceWorker>>());
            await worker.RunCycleAsync();
        }
        var quoteAfterWorker = (await sales.GetFromJsonAsync<QuoteDetail>($"/api/quotes/{quote.Id}", NovaCrmFactory.JsonOptions))!;
        Assert.Equal(QuoteStatus.Draft, quoteAfterWorker.Status);

        Assert.Equal(HttpStatusCode.OK, (await sales.PostAsync($"/api/quotes/{quote.Id}/submit-approval", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync($"/api/quotes/{quote.Id}/approve", new QuoteApprovalDecisionRequest { Note = "Tự duyệt" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync($"/api/quotes/{quote.Id}/approve", new QuoteApprovalDecisionRequest { Note = "Đồng ý" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await sales.PatchAsJsonAsync($"/api/quotes/{quote.Id}/status", new ChangeQuoteStatusRequest { Status = QuoteStatus.Sent })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await sales.PatchAsJsonAsync($"/api/quotes/{quote.Id}/status", new ChangeQuoteStatusRequest { Status = QuoteStatus.Accepted })).StatusCode);

        // 2. Tạo hợp đồng từ báo giá & chặn tạo trùng từ cùng QuoteId (409)
        var c1Res = await sales.PostAsJsonAsync($"/api/contracts/from-quote/{quote.Id}", new CreateContractFromQuoteRequest
        {
            StartDate = DateTime.UtcNow,
            EndDate = DateTime.UtcNow.AddMonths(12)
        });
        Assert.Equal(HttpStatusCode.Created, c1Res.StatusCode);
        var contract = (await c1Res.Content.ReadFromJsonAsync<ContractDetail>(NovaCrmFactory.JsonOptions))!;

        var c2Dup = await sales.PostAsJsonAsync($"/api/contracts/from-quote/{quote.Id}", new CreateContractFromQuoteRequest
        {
            StartDate = DateTime.UtcNow,
            EndDate = DateTime.UtcNow.AddMonths(12)
        });
        Assert.Equal(HttpStatusCode.Conflict, c2Dup.StatusCode);

        // State machine Hợp đồng: Draft → Completed bị chặn 400!
        Assert.Equal(HttpStatusCode.BadRequest, (await sales.PatchAsJsonAsync($"/api/contracts/{contract.Id}/status", new ChangeContractStatusRequest { Status = ContractStatus.Completed })).StatusCode);

        // Kích hoạt Active → ghi nhận SignedDate; sau đó Active → Draft bị chặn 400!
        var activeRes = await sales.PatchAsJsonAsync($"/api/contracts/{contract.Id}/status", new ChangeContractStatusRequest { Status = ContractStatus.Active });
        Assert.Equal(HttpStatusCode.OK, activeRes.StatusCode);
        var activeCon = (await activeRes.Content.ReadFromJsonAsync<ContractDetail>(NovaCrmFactory.JsonOptions))!;
        Assert.NotNull(activeCon.SignedDate);
        Assert.Equal(HttpStatusCode.BadRequest, (await sales.PatchAsJsonAsync($"/api/contracts/{contract.Id}/status", new ChangeContractStatusRequest { Status = ContractStatus.Draft })).StatusCode);

        // Cập nhật hợp đồng Active với SignedDate = null KHÔNG được ghi đè mất SignedDate!
        var updActiveRes = await sales.PutAsJsonAsync($"/api/contracts/{contract.Id}", new ContractRequest
        {
            CustomerId = activeCon.CustomerId,
            Title = activeCon.Title + " (Đã chỉnh)",
            Value = activeCon.Value,
            StartDate = activeCon.StartDate,
            EndDate = activeCon.EndDate,
            SignedDate = null,
            RowVersion = activeCon.RowVersion
        });
        Assert.Equal(HttpStatusCode.OK, updActiveRes.StatusCode);
        var updActive = (await updActiveRes.Content.ReadFromJsonAsync<ContractDetail>(NovaCrmFactory.JsonOptions))!;
        Assert.Equal(activeCon.SignedDate, updActive.SignedDate);

        // Đợt thanh toán: tổng vượt giá trị hợp đồng phải bị chặn 400!
        var overPay = await sales.PostAsJsonAsync($"/api/contracts/{contract.Id}/payments", new ContractPaymentRequest
        {
            Title = "Vượt giá trị",
            Amount = activeCon.Value + 1_000_000m,
            DueDate = DateTime.UtcNow.AddDays(7)
        });
        Assert.Equal(HttpStatusCode.BadRequest, overPay.StatusCode);

        var okPay = await sales.PostAsJsonAsync($"/api/contracts/{contract.Id}/payments", new ContractPaymentRequest
        {
            Title = "Đặt cọc 30%",
            Amount = Math.Round(activeCon.Value * 0.3m, 0),
            DueDate = DateTime.UtcNow.AddDays(7)
        });
        Assert.Equal(HttpStatusCode.Created, okPay.StatusCode);
        var payment = (await okPay.Content.ReadFromJsonAsync<ContractPaymentDto>(NovaCrmFactory.JsonOptions))!;
        Assert.Equal(HttpStatusCode.OK, (await sales.PatchAsJsonAsync($"/api/contracts/{contract.Id}/payments/{payment.Id}/pay",
            new MarkPaymentPaidRequest { PaymentMethod = "Chuyển khoản", InvoiceNumber = "INV-001" })).StatusCode);

        // 3. Đính kèm PDF + Ghi chú + Reports SQL + Search deep-link
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent("Contract"), "entityType");
        form.Add(new StringContent(contract.Id.ToString()), "entityId");
        form.Add(new StringContent("ContractScan"), "category");
        var fileContent = new ByteArrayContent(Encoding.UTF8.GetBytes("%PDF-1.4 sample"));
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(fileContent, "file", "hop-dong-ky.pdf");
        var upRes = await sales.PostAsync("/api/attachments", form);
        Assert.Equal(HttpStatusCode.Created, upRes.StatusCode);
        var att = (await upRes.Content.ReadFromJsonAsync<AttachmentDto>(NovaCrmFactory.JsonOptions))!;
        Assert.Equal(HttpStatusCode.OK, (await sales.GetAsync(att.DownloadUrl)).StatusCode);

        var noteRes = await sales.PostAsJsonAsync("/api/notes", new CreateNoteRequest
        {
            EntityType = "Customer",
            EntityId = cust.Id,
            Content = "Đã ký hợp đồng xong cùng @Quản lý"
        });
        Assert.Equal(HttpStatusCode.Created, noteRes.StatusCode);

        var ov = (await sales.GetFromJsonAsync<CustomerOverview>($"/api/customers/{cust.Id}/overview", NovaCrmFactory.JsonOptions))!;
        Assert.Contains(ov.Timeline, t => t.Kind == "Note");

        var report = await manager.GetFromJsonAsync<ReportOverviewDto>($"/api/reports/overview?year={DateTime.UtcNow.Year}", NovaCrmFactory.JsonOptions);
        Assert.NotNull(report);
        Assert.Equal(12, report!.MonthlyPerformance.Count);

        var hits = (await sales.GetFromJsonAsync<List<SearchHitDto>>($"/api/search?q={Uri.EscapeDataString(contract.Code)}", NovaCrmFactory.JsonOptions))!;
        Assert.Contains(hits, h => h.Id == contract.Id && h.Route == $"/contracts?open={contract.Id}");
    }

    [Fact]
    public async Task RbacMatrix_EnforcesPermissionsAcrossAnonymousSalesManagerAdmin()
    {
        var anon = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/customers")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/audit-logs")).StatusCode);

        var (sales, _, _) = await factory.LoginAsAsync("sales1@novacrm.local", "Demo@12345");
        var (manager, _, _) = await factory.LoginAsAsync("manager@novacrm.local", "Demo@12345");
        var (admin, _, _) = await factory.LoginAsAsync("admin@novacrm.local", "Admin@12345");

        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync("/api/audit-logs")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync("/api/recycle-bin")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.PostAsJsonAsync("/api/products", new { code = "X1", name = "Test", unit = "Cái", unitPrice = 1000 })).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await manager.GetAsync("/api/audit-logs")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await manager.GetAsync("/api/recycle-bin")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.PostAsJsonAsync("/api/auth/register", new RegisterRequest
        {
            Email = "nope@novacrm.local", Password = "Password1", FullName = "Nope", Role = "Sales"
        })).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync("/api/audit-logs")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync("/api/recycle-bin")).StatusCode);
    }

    [Fact]
    public async Task QuoteEmail_PrintsVietnamDate_AndBlocksExpiredOrRejectedQuotes()
    {
        var (sales, _, _) = await factory.LoginAsAsync("sales1@novacrm.local", "Demo@12345");
        var custPage = (await sales.GetFromJsonAsync<PagedResult<CustomerListItem>>("/api/customers?pageSize=5", NovaCrmFactory.JsonOptions))!;
        var cust = custPage.Items[0];

        // 00:00 giờ VN ngày 31/12 năm sau = 17:00 UTC ngày 30/12 năm sau (tái hiện đúng payload từ Quotes.tsx)
        var targetYear = BusinessTime.NowVietnam.Year + 1;
        var issueVnMidnightUtc = BusinessTime.StartOfDayUtc(new DateOnly(targetYear, 12, 1));
        var validVnMidnightUtc = BusinessTime.StartOfDayUtc(new DateOnly(targetYear, 12, 31));

        var createRes = await sales.PostAsJsonAsync("/api/quotes", new QuoteRequest
        {
            CustomerId = cust.Id,
            IssueDate = issueVnMidnightUtc,
            ValidUntil = validVnMidnightUtc,
            TaxPercent = 10,
            Items = [new QuoteItemRequest { Description = "Gói tư vấn CRM", Quantity = 1, UnitPrice = 20_000_000m, DiscountPercent = 5 }]
        });
        Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        var quote = (await createRes.Content.ReadFromJsonAsync<QuoteDetail>(NovaCrmFactory.JsonOptions))!;

        var emailTo = $"quote-vn-{Guid.NewGuid():N}@test.vn";
        var sendRes = await sales.PostAsJsonAsync($"/api/quotes/{quote.Id}/send-email", new SendQuoteEmailRequest
        {
            RecipientEmail = emailTo
        });
        Assert.Equal(HttpStatusCode.NoContent, sendRes.StatusCode);

        var captured = factory.EmailCapture.Sent.LastOrDefault(e => e.To == emailTo);
        Assert.NotNull(captured);
        Assert.Contains($"01/12/{targetYear}", captured!.HtmlBody);
        Assert.Contains($"31/12/{targetYear}", captured.HtmlBody);
        Assert.DoesNotContain($"30/12/{targetYear}", captured.HtmlBody);

        // Chuyển sang Rejected → gửi email phải bị chặn 400!
        Assert.Equal(HttpStatusCode.OK, (await sales.PatchAsJsonAsync($"/api/quotes/{quote.Id}/status", new ChangeQuoteStatusRequest { Status = QuoteStatus.Rejected })).StatusCode);
        var sendRejected = await sales.PostAsJsonAsync($"/api/quotes/{quote.Id}/send-email", new SendQuoteEmailRequest { RecipientEmail = emailTo });
        Assert.Equal(HttpStatusCode.BadRequest, sendRejected.StatusCode);

        // Tạo báo giá mới rồi chuyển sang Expired → gửi email phải bị chặn 400!
        var createRes2 = await sales.PostAsJsonAsync("/api/quotes", new QuoteRequest
        {
            CustomerId = cust.Id,
            IssueDate = issueVnMidnightUtc,
            ValidUntil = validVnMidnightUtc,
            TaxPercent = 10,
            Items = [new QuoteItemRequest { Description = "Gói bảo trì", Quantity = 1, UnitPrice = 10_000_000m }]
        });
        Assert.Equal(HttpStatusCode.Created, createRes2.StatusCode);
        var quote2 = (await createRes2.Content.ReadFromJsonAsync<QuoteDetail>(NovaCrmFactory.JsonOptions))!;
        Assert.Equal(HttpStatusCode.OK, (await sales.PatchAsJsonAsync($"/api/quotes/{quote2.Id}/status", new ChangeQuoteStatusRequest { Status = QuoteStatus.Expired })).StatusCode);

        var sendExpired = await sales.PostAsJsonAsync($"/api/quotes/{quote2.Id}/send-email", new SendQuoteEmailRequest { RecipientEmail = emailTo });
        Assert.Equal(HttpStatusCode.BadRequest, sendExpired.StatusCode);
    }

    [Fact]
    public async Task Dashboard_SeparatesOverdueAndUpcomingActivities()
    {
        var (sales, auth, _) = await factory.LoginAsAsync("sales1@novacrm.local", "Demo@12345");
        var empId = auth.User.EmployeeId!.Value;
        var upcomingSubject = $"Lịch sắp tới {Guid.NewGuid():N}";
        var now = DateTime.UtcNow;

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            for (var i = 1; i <= 12; i++)
            {
                db.Activities.Add(new Domain.Entities.Activity
                {
                    Type = ActivityType.Call,
                    Subject = $"Việc quá hạn #{i}",
                    Status = ActivityStatus.Planned,
                    Priority = Priority.Normal,
                    DueDate = now.AddDays(-10 - i),
                    AssignedToId = empId
                });
            }
            db.Activities.Add(new Domain.Entities.Activity
            {
                Type = ActivityType.Meeting,
                Subject = upcomingSubject,
                Status = ActivityStatus.Planned,
                Priority = Priority.High,
                DueDate = now.AddMinutes(30),
                AssignedToId = empId
            });
            await db.SaveChangesAsync();
        }

        var dash = (await sales.GetFromJsonAsync<DashboardDto>("/api/dashboard", NovaCrmFactory.JsonOptions))!;
        Assert.NotEmpty(dash.OverdueActivities);
        Assert.All(dash.OverdueActivities, a => Assert.True(a.IsOverdue));
        Assert.NotEmpty(dash.UpcomingActivities);
        Assert.All(dash.UpcomingActivities, a => Assert.False(a.IsOverdue));
        Assert.Contains(dash.UpcomingActivities, a => a.Subject == upcomingSubject);
    }

    [Fact]
    public async Task Revenue_CountsEarlyMorningFirstOfMonthVietnam_InCurrentVietnamMonth()
    {
        var (manager, _, _) = await factory.LoginAsAsync("manager@novacrm.local", "Demo@12345");
        var custPage = (await manager.GetFromJsonAsync<PagedResult<CustomerListItem>>("/api/customers?pageSize=5", NovaCrmFactory.JsonOptions))!;
        var empPage = (await manager.GetFromJsonAsync<PagedResult<EmployeeDto>>("/api/employees?pageSize=50", NovaCrmFactory.JsonOptions))!;
        var salesEmp = empPage.Items.First(e => e.Email == "sales1@novacrm.local");

        // Chọn 1 năm xa để không trùng dữ liệu seed; 02:30 sáng ngày 01/05 giờ VN = 19:30 ngày 30/04 UTC
        const int testYear = 2042;
        const decimal dealAmount = 77_000_000m;
        var closeUtc = new DateTime(testYear, 4, 30, 19, 30, 0, DateTimeKind.Utc);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            db.Opportunities.Add(new Domain.Entities.Opportunity
            {
                Code = CodeGenerator.New("CH"),
                Title = "Thương vụ 2h30 sáng mùng 1 tháng 5 giờ VN",
                CustomerId = custPage.Items[0].Id,
                OwnerId = salesEmp.Id,
                Stage = OpportunityStage.Won,
                Probability = 100,
                Amount = dealAmount,
                ActualCloseDate = closeUtc
            });
            await db.SaveChangesAsync();
        }

        var kpiApril = (await manager.GetFromJsonAsync<List<EmployeeKpiDto>>($"/api/kpi/monthly?year={testYear}&month=4", NovaCrmFactory.JsonOptions))!;
        var kpiMay = (await manager.GetFromJsonAsync<List<EmployeeKpiDto>>($"/api/kpi/monthly?year={testYear}&month=5", NovaCrmFactory.JsonOptions))!;
        Assert.Equal(0m, kpiApril.First(x => x.EmployeeId == salesEmp.Id).Actual);
        Assert.Equal(dealAmount, kpiMay.First(x => x.EmployeeId == salesEmp.Id).Actual);

        var report = (await manager.GetFromJsonAsync<ReportOverviewDto>($"/api/reports/overview?year={testYear}", NovaCrmFactory.JsonOptions))!;
        Assert.Equal(0m, report.MonthlyPerformance.First(m => m.Month == 4).Revenue);
        Assert.Equal(dealAmount, report.MonthlyPerformance.First(m => m.Month == 5).Revenue);
    }

    [Fact]
    public async Task AvatarUpload_ServesImageWithoutAuth_WhileNonAvatarEmployeeDocEnforcesRbac()
    {
        var (admin, adminAuth, _) = await factory.LoginAsAsync("admin@novacrm.local", "Admin@12345");
        var (sales, _, _) = await factory.LoginAsAsync("sales1@novacrm.local", "Demo@12345");
        var anon = factory.CreateClient();

        // PNG 1x1 hợp lệ (magic bytes 89 50 4E 47)
        var pngBytes = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D };
        using (var avatarForm = new MultipartFormDataContent())
        {
            var imgContent = new ByteArrayContent(pngBytes);
            imgContent.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            avatarForm.Add(imgContent, "file", "avatar.png");
            var upAvatar = await sales.PostAsync("/api/attachments/avatar", avatarForm);
            Assert.Equal(HttpStatusCode.OK, upAvatar.StatusCode);
            var json = await upAvatar.Content.ReadFromJsonAsync<Dictionary<string, string>>();
            Assert.NotNull(json);
            var avatarUrl = json!["avatarUrl"];
            Assert.StartsWith("/api/attachments/avatars/", avatarUrl);

            // Thẻ <img> của trình duyệt không mang Bearer JWT phải tải được ảnh 200 OK
            var imgRes = await anon.GetAsync(avatarUrl);
            Assert.Equal(HttpStatusCode.OK, imgRes.StatusCode);
            Assert.Equal("image/png", imgRes.Content.Headers.ContentType?.MediaType);
        }

        // Tài liệu nhân sự PDF (không phải Avatar) gắn với Admin → Sales KHÔNG được tải (404)
        using (var docForm = new MultipartFormDataContent())
        {
            docForm.Add(new StringContent("Employee"), "entityType");
            docForm.Add(new StringContent(adminAuth.User.EmployeeId!.Value.ToString()), "entityId");
            docForm.Add(new StringContent("HRDoc"), "category");
            var pdfContent = new ByteArrayContent(Encoding.UTF8.GetBytes("%PDF-1.4 confidential"));
            pdfContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
            docForm.Add(pdfContent, "file", "luong-noi-bo.pdf");
            var upDoc = await admin.PostAsync("/api/attachments", docForm);
            Assert.Equal(HttpStatusCode.Created, upDoc.StatusCode);
            var doc = (await upDoc.Content.ReadFromJsonAsync<AttachmentDto>(NovaCrmFactory.JsonOptions))!;

            Assert.Equal(HttpStatusCode.NotFound, (await sales.GetAsync(doc.DownloadUrl)).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync(doc.DownloadUrl)).StatusCode);
        }
    }

    [Fact]
    public async Task RecycleBin_PurgeWithChildrenReturns409_AndRestoreCustomerRestoresContacts()
    {
        var (admin, _, _) = await factory.LoginAsAsync("admin@novacrm.local", "Admin@12345");

        var cRes = await admin.PostAsJsonAsync("/api/customers", new CustomerRequest
        {
            Name = "KH Test Purge & Restore Contact",
            Type = CustomerType.Company,
            Email = $"purge-{Guid.NewGuid():N}@test.vn",
            Status = CustomerStatus.Lead,
            Source = LeadSource.Website
        });
        var cust = (await cRes.Content.ReadFromJsonAsync<CustomerDetail>(NovaCrmFactory.JsonOptions))!;

        var ctRes = await admin.PostAsJsonAsync($"/api/customers/{cust.Id}/contacts", new ContactRequest
        {
            FullName = "Người Liên Hệ Quan Trọng",
            Position = "Giám đốc",
            IsPrimary = true
        });
        Assert.Equal(HttpStatusCode.Created, ctRes.StatusCode);

        var oppRes = await admin.PostAsJsonAsync("/api/opportunities", new OpportunityRequest
        {
            Title = "Cơ hội ràng buộc FK",
            CustomerId = cust.Id,
            Amount = 15_000_000m
        });
        var opp = (await oppRes.Content.ReadFromJsonAsync<OpportunityDetail>(NovaCrmFactory.JsonOptions))!;

        // Xoá mềm khách hàng (cascade cả Contact và Opportunity)
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/customers/{cust.Id}")).StatusCode);

        // Xoá vĩnh viễn khách hàng khi còn Opportunity con phải trả 409 Conflict (không được crash 500)
        var purgeBlocked = await admin.DeleteAsync($"/api/recycle-bin/Customer/{cust.Id}");
        Assert.Equal(HttpStatusCode.Conflict, purgeBlocked.StatusCode);

        // Khôi phục khách hàng → Contact phải được khôi phục theo, không bị mất vĩnh viễn!
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsync($"/api/recycle-bin/Customer/{cust.Id}/restore", null)).StatusCode);
        var restored = (await admin.GetFromJsonAsync<CustomerDetail>($"/api/customers/{cust.Id}", NovaCrmFactory.JsonOptions))!;
        Assert.Contains(restored.Contacts, x => x.FullName == "Người Liên Hệ Quan Trọng");

        // Xoá mềm lại, purge Opportunity trước rồi mới purge Customer → thành công 204!
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsync($"/api/recycle-bin/Opportunity/{opp.Id}/restore", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/customers/{cust.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/recycle-bin/Opportunity/{opp.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/recycle-bin/Customer/{cust.Id}")).StatusCode);
    }

    [Fact]
    public async Task Quote_BlocksEditWhilePendingApproval_SupportsClone_AndNotifiesSalesOnApproval()
    {
        var (sales, _, _) = await factory.LoginAsAsync("sales1@novacrm.local", "Demo@12345");
        var (manager, _, _) = await factory.LoginAsAsync("manager@novacrm.local", "Demo@12345");
        var cust = (await sales.GetFromJsonAsync<PagedResult<CustomerListItem>>("/api/customers?pageSize=5", NovaCrmFactory.JsonOptions))!.Items[0];

        var qRes = await sales.PostAsJsonAsync("/api/quotes", new QuoteRequest
        {
            CustomerId = cust.Id,
            ValidUntil = BusinessTime.TodayStartUtc().AddDays(15),
            TaxPercent = 10,
            Items = [new QuoteItemRequest { Description = "Gói CRM Pro", Quantity = 1, UnitPrice = 60_000_000m, DiscountPercent = 20 }]
        });
        var quote = (await qRes.Content.ReadFromJsonAsync<QuoteDetail>(NovaCrmFactory.JsonOptions))!;
        Assert.Equal(HttpStatusCode.OK, (await sales.PostAsync($"/api/quotes/{quote.Id}/submit-approval", null)).StatusCode);

        // TOCTOU: Sales KHÔNG được phép sửa báo giá khi đang Chờ duyệt (400)
        var pendingDetail = (await sales.GetFromJsonAsync<QuoteDetail>($"/api/quotes/{quote.Id}", NovaCrmFactory.JsonOptions))!;
        var tamperRes = await sales.PutAsJsonAsync($"/api/quotes/{quote.Id}", new QuoteRequest
        {
            CustomerId = cust.Id,
            ValidUntil = pendingDetail.ValidUntil,
            TaxPercent = 10,
            RowVersion = pendingDetail.RowVersion,
            Items = [new QuoteItemRequest { Description = "Gói CRM Pro", Quantity = 1, UnitPrice = 60_000_000m, DiscountPercent = 90 }]
        });
        Assert.Equal(HttpStatusCode.BadRequest, tamperRes.StatusCode);

        // Manager duyệt kèm RowVersion → thành công; Sales nhận thông báo kết quả duyệt trong chuông!
        var approveRes = await manager.PostAsJsonAsync($"/api/quotes/{quote.Id}/approve", new QuoteApprovalDecisionRequest
        {
            Note = "OK giảm 20%",
            RowVersion = pendingDetail.RowVersion
        });
        Assert.Equal(HttpStatusCode.OK, approveRes.StatusCode);

        var salesNotif = (await sales.GetFromJsonAsync<NovaCRM.Application.Features.Notifications.NotificationSummaryDto>("/api/notifications", NovaCrmFactory.JsonOptions))!;
        Assert.Contains(salesNotif.Items, n => n.Title.Contains(quote.Code));

        // Nhân bản báo giá → tạo bản Nháp mới khác mã & giữ nguyên dòng hàng
        var cloneRes = await sales.PostAsync($"/api/quotes/{quote.Id}/clone", null);
        Assert.Equal(HttpStatusCode.Created, cloneRes.StatusCode);
        var cloned = (await cloneRes.Content.ReadFromJsonAsync<QuoteDetail>(NovaCrmFactory.JsonOptions))!;
        Assert.NotEqual(quote.Id, cloned.Id);
        Assert.NotEqual(quote.Code, cloned.Code);
        Assert.Equal(QuoteStatus.Draft, cloned.Status);
        Assert.Single(cloned.Items);
    }

    [Fact]
    public async Task ContractPayment_DueTodayVietnam_IsNotOverdue_AndTerminatedContractBlocksPayments()
    {
        var (sales, _, _) = await factory.LoginAsAsync("sales1@novacrm.local", "Demo@12345");
        var cust = (await sales.GetFromJsonAsync<PagedResult<CustomerListItem>>("/api/customers?pageSize=5", NovaCrmFactory.JsonOptions))!.Items[0];

        var cRes = await sales.PostAsJsonAsync("/api/contracts", new ContractRequest
        {
            CustomerId = cust.Id,
            Title = "HĐ kiểm thử hạn thanh toán hôm nay",
            Value = 100_000_000m,
            StartDate = BusinessTime.TodayStartUtc(),
            EndDate = BusinessTime.TodayStartUtc().AddMonths(6)
        });
        var contract = (await cRes.Content.ReadFromJsonAsync<ContractDetail>(NovaCrmFactory.JsonOptions))!;
        Assert.Equal(HttpStatusCode.OK, (await sales.PatchAsJsonAsync($"/api/contracts/{contract.Id}/status", new ChangeContractStatusRequest { Status = ContractStatus.Active })).StatusCode);

        // Hạn thanh toán = 00:00 hôm nay giờ VN (17:00 UTC hôm qua) → KHÔNG được đánh dấu Quá hạn!
        var payRes = await sales.PostAsJsonAsync($"/api/contracts/{contract.Id}/payments", new ContractPaymentRequest
        {
            Title = "Đợt 1 hôm nay",
            Amount = 50_000_000m,
            DueDate = BusinessTime.TodayStartUtc()
        });
        Assert.Equal(HttpStatusCode.Created, payRes.StatusCode);
        var pay = (await payRes.Content.ReadFromJsonAsync<ContractPaymentDto>(NovaCrmFactory.JsonOptions))!;
        Assert.False(pay.IsOverdue);
        Assert.Equal(PaymentStatus.Pending, pay.Status);

        // Ghi nhận thu 1 lần OK, ghi nhận lần 2 bị chặn 400
        Assert.Equal(HttpStatusCode.OK, (await sales.PatchAsJsonAsync($"/api/contracts/{contract.Id}/payments/{pay.Id}/pay", new MarkPaymentPaidRequest())).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await sales.PatchAsJsonAsync($"/api/contracts/{contract.Id}/payments/{pay.Id}/pay", new MarkPaymentPaidRequest())).StatusCode);

        // Chấm dứt hợp đồng → không thể thêm đợt thanh toán mới (400)
        Assert.Equal(HttpStatusCode.OK, (await sales.PatchAsJsonAsync($"/api/contracts/{contract.Id}/status", new ChangeContractStatusRequest { Status = ContractStatus.Terminated })).StatusCode);
        var blockedPay = await sales.PostAsJsonAsync($"/api/contracts/{contract.Id}/payments", new ContractPaymentRequest
        {
            Title = "Đợt sau chấm dứt",
            Amount = 10_000_000m,
            DueDate = BusinessTime.TodayStartUtc().AddDays(7)
        });
        Assert.Equal(HttpStatusCode.BadRequest, blockedPay.StatusCode);
    }

    [Fact]
    public async Task Auth_ChangePasswordIssuesFreshSession_AndExpiredRefreshDoesNotKillOtherDevices()
    {
        var (admin, _, _) = await factory.LoginAsAsync("admin@novacrm.local", "Admin@12345");
        var email = $"pwd-{Guid.NewGuid():N}@novacrm.local";
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync("/api/auth/register", new RegisterRequest
        {
            Email = email, Password = "OldPassword1", FullName = "User Đổi MK", Role = "Sales"
        })).StatusCode);

        var (device1, auth1, cookie1) = await factory.LoginAsAsync(email, "OldPassword1");
        var (device2, _, cookie2) = await factory.LoginAsAsync(email, "OldPassword1");

        // Giả lập cookie của device1 đã hết hạn tự nhiên (RevokedAt == null, ExpiresAt < UtcNow)
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var tokens = await db.RefreshTokens.Where(t => t.UserId == auth1.User.Id).OrderBy(t => t.CreatedAt).ToListAsync();
            tokens[0].ExpiresAt = DateTime.UtcNow.AddDays(-1);
            await db.SaveChangesAsync();
        }

        // Gửi refresh bằng token hết hạn tự nhiên → 401 nhưng KHÔNG huỷ phiên hợp lệ của device2
        var expiredReq = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh") { Content = JsonContent.Create(new { }) };
        expiredReq.Headers.Add("Cookie", cookie1.Split(';')[0]);
        Assert.Equal(HttpStatusCode.Unauthorized, (await device1.SendAsync(expiredReq)).StatusCode);

        var validReq = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh") { Content = JsonContent.Create(new { }) };
        validReq.Headers.Add("Cookie", cookie2.Split(';')[0]);
        Assert.Equal(HttpStatusCode.OK, (await device2.SendAsync(validReq)).StatusCode);

        // Đổi mật khẩu trên device2 → trả về AccessToken mới hoạt động ngay, đồng thời vô hiệu hoá token cũ trên device1!
        var changeRes = await device2.PostAsJsonAsync("/api/auth/change-password", new ChangePasswordRequest
        {
            CurrentPassword = "OldPassword1",
            NewPassword = "NewPassword2"
        });
        Assert.Equal(HttpStatusCode.OK, changeRes.StatusCode);
        var freshAuth = (await changeRes.Content.ReadFromJsonAsync<AuthResponse>(NovaCrmFactory.JsonOptions))!;
        Assert.False(string.IsNullOrWhiteSpace(freshAuth.AccessToken));

        // Token cũ của device1 bị từ chối 401 ngay lập tức
        Assert.Equal(HttpStatusCode.Unauthorized, (await device1.GetAsync("/api/auth/me")).StatusCode);
        // Token mới của device2 gọi API thành công 200
        device2.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", freshAuth.AccessToken);
        Assert.Equal(HttpStatusCode.OK, (await device2.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Reports_InvalidKpiExportMonthReturns400_Not500()
    {
        var (manager, _, _) = await factory.LoginAsAsync("manager@novacrm.local", "Demo@12345");
        var badRes = await manager.GetAsync("/api/reports/export/kpi?year=2026&month=13");
        Assert.Equal(HttpStatusCode.BadRequest, badRes.StatusCode);
    }

    [Fact]
    public async Task Quote_LoweredUnitPriceRequiresApproval_AndServerPdfAndEmailAttachmentWork()
    {
        var (sales, _, _) = await factory.LoginAsAsync("sales1@novacrm.local", "Demo@12345");
        var (manager, _, _) = await factory.LoginAsAsync("manager@novacrm.local", "Demo@12345");

        // Tạo sản phẩm giá niêm yết 100 triệu
        var prodRes = await manager.PostAsJsonAsync("/api/products", new ProductRequest
        {
            Code = $"SP-{Guid.NewGuid():N}"[..12].ToUpperInvariant(),
            Name = "Gói Phần Mềm Niêm Yết",
            Unit = "Gói",
            UnitPrice = 100_000_000m,
            IsActive = true
        });
        Assert.Equal(HttpStatusCode.Created, prodRes.StatusCode);
        var product = (await prodRes.Content.ReadFromJsonAsync<ProductDto>(NovaCrmFactory.JsonOptions))!;

        var custRes = await sales.PostAsJsonAsync("/api/customers", new CustomerRequest
        {
            Name = "Khách Test Hạ Giá & PDF",
            Email = $"pdf-{Guid.NewGuid():N}@novacrm.local",
            Type = CustomerType.Company
        });
        var customer = (await custRes.Content.ReadFromJsonAsync<CustomerDetail>(NovaCrmFactory.JsonOptions))!;

        // Sales hạ trực tiếp UnitPrice xuống 70 triệu (CK ghi 0%) → chiết khấu thực 30% phải yêu cầu phê duyệt!
        var quoteRes = await sales.PostAsJsonAsync("/api/quotes", new QuoteRequest
        {
            CustomerId = customer.Id,
            ValidUntil = BusinessTime.TodayStartUtc().AddDays(15),
            TaxPercent = 10,
            Items = [new QuoteItemRequest { ProductId = product.Id, Quantity = 1, UnitPrice = 70_000_000m, DiscountPercent = 0 }]
        });
        Assert.Equal(HttpStatusCode.Created, quoteRes.StatusCode);
        var quote = (await quoteRes.Content.ReadFromJsonAsync<QuoteDetail>(NovaCrmFactory.JsonOptions))!;
        Assert.True(quote.RequiresApproval);
        Assert.Equal(30m, quote.MaxDiscountPercent);

        // Sales cố gửi thẳng không qua duyệt → bị chặn 400
        var bypassRes = await sales.PatchAsJsonAsync($"/api/quotes/{quote.Id}/status", new ChangeQuoteStatusRequest { Status = QuoteStatus.Sent });
        Assert.Equal(HttpStatusCode.BadRequest, bypassRes.StatusCode);

        // Xuất PDF phía server trả đúng file PDF hợp lệ (%PDF-)
        var pdfRes = await sales.GetAsync($"/api/quotes/{quote.Id}/pdf");
        Assert.Equal(HttpStatusCode.OK, pdfRes.StatusCode);
        Assert.Equal("application/pdf", pdfRes.Content.Headers.ContentType?.MediaType);
        var pdfBytes = await pdfRes.Content.ReadAsByteArrayAsync();
        Assert.True(pdfBytes.Length > 500);
        Assert.Equal("%PDF-", System.Text.Encoding.ASCII.GetString(pdfBytes, 0, 5));

        // Manager gửi email báo giá → tự động đính kèm file PDF
        var sendRes = await manager.PostAsJsonAsync($"/api/quotes/{quote.Id}/send-email", new SendQuoteEmailRequest
        {
            RecipientEmail = customer.Email,
            CustomMessage = "Gửi kèm bản PDF báo giá"
        });
        Assert.Equal(HttpStatusCode.NoContent, sendRes.StatusCode);
        var sentEmail = await factory.EmailCapture.WaitForAsync(e => e.To == customer.Email && e.Subject.Contains(quote.Code));
        Assert.NotNull(sentEmail);
        Assert.NotNull(sentEmail!.Attachments);
        Assert.Single(sentEmail.Attachments!);
        Assert.EndsWith(".pdf", sentEmail.Attachments![0].FileName);
        Assert.Equal("%PDF-", System.Text.Encoding.ASCII.GetString(sentEmail.Attachments[0].Content, 0, 5));
    }

    [Fact]
    public async Task Auth_MultiTabRefreshGraceWindow_PreservesNewSession_AndFailedLoginAudited()
    {
        var (admin, _, _) = await factory.LoginAsAsync("admin@novacrm.local", "Admin@12345");
        var email = $"grace-{Guid.NewGuid():N}@novacrm.local";
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync("/api/auth/register", new RegisterRequest
        {
            Email = email, Password = "ValidPassword1", FullName = "User Đa Tab", Role = "Sales"
        })).StatusCode);

        // Đăng nhập sai mật khẩu trả thông báo chung (không lộ tồn tại) và ghi AuditLog LoginFailed
        var anon = factory.CreateClient();
        var badLogin = await anon.PostAsJsonAsync("/api/auth/login", new LoginRequest { Email = email, Password = "WrongPassword9" });
        Assert.Equal(HttpStatusCode.Unauthorized, badLogin.StatusCode);
        var badBody = await badLogin.Content.ReadAsStringAsync();
        Assert.Contains("Email hoặc mật khẩu không đúng", badBody);

        var (client, _, cookie1) = await factory.LoginAsAsync(email, "ValidPassword1");
        var rawCookie1 = cookie1.Split(';')[0];

        // Tab 1 refresh thành công → xoay vòng sang cookie2
        var tab1Req = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh") { Content = JsonContent.Create(new { }) };
        tab1Req.Headers.Add("Cookie", rawCookie1);
        var tab1Res = await client.SendAsync(tab1Req);
        Assert.Equal(HttpStatusCode.OK, tab1Res.StatusCode);
        var cookie2 = tab1Res.Headers.GetValues("Set-Cookie").First(c => c.StartsWith("novacrm_refresh=")).Split(';')[0];

        // Tab 2 đua gửi lại cookie1 ngay sau đó trong cửa sổ ân hạn 20s → trả 409 Conflict nhưng KHÔNG huỷ cookie2!
        var tab2Req = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh") { Content = JsonContent.Create(new { }) };
        tab2Req.Headers.Add("Cookie", rawCookie1);
        var tab2Res = await client.SendAsync(tab2Req);
        Assert.Equal(HttpStatusCode.Conflict, tab2Res.StatusCode);

        // Cookie2 của Tab 1 vẫn hợp lệ và tiếp tục refresh bình thường!
        var followReq = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh") { Content = JsonContent.Create(new { }) };
        followReq.Headers.Add("Cookie", cookie2);
        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(followReq)).StatusCode);

        // Kiểm tra AuditLog đã ghi nhận LoginFailed
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        Assert.True(await db.AuditLogs.AnyAsync(a => a.Action == "LoginFailed" && a.Summary.Contains(email)));
    }

    [Fact]
    public async Task Search_VietnameseAccentInsensitive_AndExcelTemplateParseWork()
    {
        var (manager, _, _) = await factory.LoginAsAsync("manager@novacrm.local", "Demo@12345");
        var uniqueTag = Guid.NewGuid().ToString("N")[..6];

        var created = await manager.PostAsJsonAsync("/api/customers", new CustomerRequest
        {
            Name = $"Công ty Điện tử Đạt Nguyễn {uniqueTag}",
            City = "Đà Nẵng",
            Email = $"vn-{uniqueTag}@novacrm.local",
            Type = CustomerType.Company
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);

        // Tìm không dấu (gồm cả chữ đ → d)
        var listRes = await manager.GetFromJsonAsync<PagedResult<CustomerListItem>>(
            $"/api/customers?search={WebUtility.UrlEncode($"dat nguyen {uniqueTag}")}", NovaCrmFactory.JsonOptions);
        Assert.NotNull(listRes);
        Assert.Contains(listRes!.Items, c => c.Name.Contains(uniqueTag));

        var searchHits = await manager.GetFromJsonAsync<List<NovaCRM.Application.Features.Search.SearchHitDto>>(
            $"/api/search?q={WebUtility.UrlEncode($"dien tu dat nguyen {uniqueTag}")}", NovaCrmFactory.JsonOptions);
        Assert.NotNull(searchHits);
        Assert.Contains(searchHits!, h => h.Title.Contains(uniqueTag));

        // Tải mẫu Excel (.xlsx) và gửi lại /parse-excel
        var tplRes = await manager.GetAsync("/api/customers/import-template.xlsx");
        Assert.Equal(HttpStatusCode.OK, tplRes.StatusCode);
        var xlsxBytes = await tplRes.Content.ReadAsByteArrayAsync();

        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(xlsxBytes), "file", "mau.xlsx");
        var parseRes = await manager.PostAsync("/api/customers/parse-excel", form);
        Assert.Equal(HttpStatusCode.OK, parseRes.StatusCode);
        var parsedRows = await parseRes.Content.ReadFromJsonAsync<List<CustomerRequest>>(NovaCrmFactory.JsonOptions);
        Assert.NotNull(parsedRows);
        Assert.Equal(2, parsedRows!.Count);
        Assert.Equal("Công ty TNHH Ánh Dương", parsedRows[0].Name);
    }

    [Fact]
    public async Task Notifications_DetectsStaleOpenOpportunities()
    {
        var (sales, salesAuth, _) = await factory.LoginAsAsync("sales1@novacrm.local", "Demo@12345");
        var custRes = await sales.PostAsJsonAsync("/api/customers", new CustomerRequest
        {
            Name = $"KH Ngủ Đông {Guid.NewGuid():N}"[..24],
            Type = CustomerType.Company
        });
        var cust = (await custRes.Content.ReadFromJsonAsync<CustomerDetail>(NovaCrmFactory.JsonOptions))!;

        Guid oppId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var opp = new Opportunity
            {
                Code = CodeGenerator.New("CH"),
                Title = "Cơ hội bỏ quên 25 ngày",
                CustomerId = cust.Id,
                OwnerId = salesAuth.User.EmployeeId,
                Stage = OpportunityStage.Proposal,
                Amount = 80_000_000m,
                CreatedAt = DateTime.UtcNow.AddDays(-25),
                UpdatedAt = DateTime.UtcNow.AddDays(-25)
            };
            db.Opportunities.Add(opp);
            await db.SaveChangesAsync();
            // Đẩy lùi UpdatedAt về 25 ngày trước trực tiếp để mô phỏng cơ hội ngủ đông
            opp.UpdatedAt = DateTime.UtcNow.AddDays(-25);
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE Opportunities SET CreatedAt = {DateTime.UtcNow.AddDays(-25)}, UpdatedAt = {DateTime.UtcNow.AddDays(-25)} WHERE Id = {opp.Id}");
            oppId = opp.Id;
        }

        var summary = await sales.GetFromJsonAsync<NovaCRM.Application.Features.Notifications.NotificationSummaryDto>(
            "/api/notifications", NovaCrmFactory.JsonOptions);
        Assert.NotNull(summary);
        Assert.Contains(summary!.Items, n => n.Category == "StaleOpportunity" && n.Link == $"/pipeline?open={oppId}");
    }

    [Fact]
    public async Task Auth_TwoFactorTotp_SetupEnableLoginChallengeAndDisable()
    {
        var (admin, _, _) = await factory.LoginAsAsync("admin@novacrm.local", "Admin@12345");
        var email = $"mfa-{Guid.NewGuid():N}@novacrm.local";
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync("/api/auth/register", new RegisterRequest
        {
            Email = email, Password = "MfaPassword1", FullName = "Manager 2FA", Role = "Manager"
        })).StatusCode);

        var (mgr, _, _) = await factory.LoginAsAsync(email, "MfaPassword1");

        // 1. Lấy khoá thiết lập TOTP
        var setup = await mgr.GetFromJsonAsync<TwoFactorSetupResponse>("/api/auth/2fa/setup", NovaCrmFactory.JsonOptions);
        Assert.NotNull(setup);
        Assert.False(setup!.Enabled);
        Assert.Contains("otpauth://totp/", setup.OtpauthUri);

        // 2. Sinh mã OTP 6 số chuẩn RFC 6238 từ SharedKey và kích hoạt 2FA (nhận phiên mới liền mạch)
        var otp = ComputeTotp(setup.SharedKey);
        var enableRes = await mgr.PostAsJsonAsync("/api/auth/2fa/enable", new TwoFactorCodeRequest { Code = otp });
        Assert.Equal(HttpStatusCode.OK, enableRes.StatusCode);
        var enabledAuth = (await enableRes.Content.ReadFromJsonAsync<AuthResponse>(NovaCrmFactory.JsonOptions))!;
        Assert.True(enabledAuth.User.TwoFactorEnabled);

        // 3. Đăng nhập lại → trả RequiresTwoFactor = true + ChallengeToken (KHÔNG dùng được cho /api/auth/me)
        var anon = factory.CreateClient();
        var step1 = await anon.PostAsJsonAsync("/api/auth/login", new LoginRequest { Email = email, Password = "MfaPassword1" });
        Assert.Equal(HttpStatusCode.OK, step1.StatusCode);
        var step1Auth = (await step1.Content.ReadFromJsonAsync<AuthResponse>(NovaCrmFactory.JsonOptions))!;
        Assert.True(step1Auth.RequiresTwoFactor);
        Assert.False(string.IsNullOrWhiteSpace(step1Auth.TwoFactorChallengeToken));
        Assert.True(string.IsNullOrEmpty(step1Auth.AccessToken));

        var probe = factory.CreateClient();
        probe.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", step1Auth.TwoFactorChallengeToken);
        Assert.Equal(HttpStatusCode.Unauthorized, (await probe.GetAsync("/api/auth/me")).StatusCode);

        // 4. Hoàn tất bước 2 bằng mã OTP hợp lệ → nhận JWT thật và gọi /api/auth/me thành công
        var step2 = await anon.PostAsJsonAsync("/api/auth/login-2fa", new VerifyTwoFactorLoginRequest
        {
            ChallengeToken = step1Auth.TwoFactorChallengeToken!,
            Code = ComputeTotp(setup.SharedKey)
        });
        Assert.Equal(HttpStatusCode.OK, step2.StatusCode);
        var step2Auth = (await step2.Content.ReadFromJsonAsync<AuthResponse>(NovaCrmFactory.JsonOptions))!;
        Assert.False(step2Auth.RequiresTwoFactor);
        Assert.False(string.IsNullOrWhiteSpace(step2Auth.AccessToken));

        var authed = factory.CreateClient();
        authed.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", step2Auth.AccessToken);
        var me = await authed.GetFromJsonAsync<UserInfoDto>("/api/auth/me", NovaCrmFactory.JsonOptions);
        Assert.True(me!.TwoFactorEnabled);

        // 5. Tắt 2FA bằng mật khẩu + OTP (nhận phiên mới với TwoFactorEnabled = false)
        var disableRes = await authed.PostAsJsonAsync("/api/auth/2fa/disable", new DisableTwoFactorRequest
        {
            CurrentPassword = "MfaPassword1",
            Code = ComputeTotp(setup.SharedKey)
        });
        Assert.Equal(HttpStatusCode.OK, disableRes.StatusCode);
        var disabledAuth = (await disableRes.Content.ReadFromJsonAsync<AuthResponse>(NovaCrmFactory.JsonOptions))!;
        Assert.False(disabledAuth.User.TwoFactorEnabled);
    }

    private static string ComputeTotp(string base32Secret)
    {
        const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        var cleaned = base32Secret.Replace(" ", "").TrimEnd('=').ToUpperInvariant();
        var bytes = new List<byte>();
        int buffer = 0, bits = 0;
        foreach (var ch in cleaned)
        {
            var val = alphabet.IndexOf(ch);
            if (val < 0) continue;
            buffer = (buffer << 5) | val;
            bits += 5;
            if (bits >= 8)
            {
                bits -= 8;
                bytes.Add((byte)((buffer >> bits) & 0xFF));
            }
        }
        var timestep = DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30;
        var counter = BitConverter.GetBytes(timestep);
        if (BitConverter.IsLittleEndian) Array.Reverse(counter);
        using var hmac = new System.Security.Cryptography.HMACSHA1(bytes.ToArray());
        var hash = hmac.ComputeHash(counter);
        var offset = hash[^1] & 0x0F;
        var binary = ((hash[offset] & 0x7F) << 24)
            | ((hash[offset + 1] & 0xFF) << 16)
            | ((hash[offset + 2] & 0xFF) << 8)
            | (hash[offset + 3] & 0xFF);
        return (binary % 1_000_000).ToString("D6");
    }
}
