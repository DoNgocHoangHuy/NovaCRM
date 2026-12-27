using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using NovaCRM.API.Hubs;
using NovaCRM.API.Middleware;
using NovaCRM.API.Services;
using NovaCRM.Application;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Infrastructure;
using NovaCRM.Infrastructure.Identity;
using NovaCRM.Infrastructure.Persistence;
using NovaCRM.Infrastructure.Seed;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Serilog;

var builder = WebApplication.CreateBuilder(args);

// ---------- Structured Logging (Serilog + CorrelationId) ----------
builder.Host.UseSerilog((ctx, lc) => lc
    .ReadFrom.Configuration(ctx.Configuration)
    .Enrich.FromLogContext()
    .WriteTo.Console(outputTemplate:
        "[{Timestamp:HH:mm:ss} {Level:u3}] [{CorrelationId}] {Message:lj}{NewLine}{Exception}"));

// ---------- Layers ----------
var crmSettings = builder.Configuration.GetSection(NovaCRM.Application.Common.CrmSettings.SectionName)
    .Get<NovaCRM.Application.Common.CrmSettings>() ?? new NovaCRM.Application.Common.CrmSettings();
builder.Services.AddSingleton(crmSettings);
builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, CurrentUser>();
builder.Services.AddSingleton<IRealtimeNotifier, SignalRRealtimeNotifier>();
builder.Services.AddSignalR()
    .AddJsonProtocol(o => o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

// ---------- MVC / JSON ----------
builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();
builder.Services.AddHealthChecks()
    .AddCheck<DatabaseHealthCheck>("database", tags: ["ready"]);

// ---------- Forwarded Headers (chỉ tin proxy / mạng nội bộ đã khai báo, chống giả mạo X-Forwarded-For) ----------
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.KnownProxies.Clear();
    o.KnownIPNetworks.Clear();

    var knownProxies = builder.Configuration.GetSection("Proxy:KnownProxies").Get<string[]>() ?? [];
    var knownNetworks = builder.Configuration.GetSection("Proxy:KnownNetworks").Get<string[]>() ?? [];

    if (knownProxies.Length == 0 && knownNetworks.Length == 0)
    {
        // Không khai báo proxy tin cậy → bỏ qua hoàn toàn X-Forwarded-For để chống giả mạo IP vượt Rate Limit.
        o.ForwardedHeaders = ForwardedHeaders.None;
        return;
    }

    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.ForwardLimit = 2;
    foreach (var proxy in knownProxies)
    {
        if (IPAddress.TryParse(proxy, out var ip)) o.KnownProxies.Add(ip);
    }
    foreach (var cidr in knownNetworks)
    {
        var parts = cidr.Split('/');
        if (parts.Length == 2 && IPAddress.TryParse(parts[0], out var prefix) && int.TryParse(parts[1], out var len))
            o.KnownIPNetworks.Add(new System.Net.IPNetwork(prefix, len));
    }
});

// ---------- JWT & Production Secret Guard ----------
var jwt = builder.Configuration.GetSection(JwtSettings.SectionName).Get<JwtSettings>() ?? new JwtSettings();
if (string.IsNullOrWhiteSpace(jwt.Secret) || jwt.Secret.Length < 32)
    throw new InvalidOperationException(
        "Jwt:Secret chưa được cấu hình hoặc quá ngắn (cần >= 32 ký tự). " +
        "Dev: dotnet user-secrets set \"Jwt:Secret\" \"<chuỗi ngẫu nhiên dài>\"; Production: biến môi trường Jwt__Secret.");

if (builder.Environment.IsProduction())
{
    static bool HasPlaceholder(string? v) =>
        !string.IsNullOrWhiteSpace(v) &&
        (v.Contains("ChangeMe", StringComparison.OrdinalIgnoreCase) ||
         v.Contains("DEV_ONLY", StringComparison.OrdinalIgnoreCase));

    if (HasPlaceholder(jwt.Secret))
        throw new InvalidOperationException("Không được sử dụng giá trị mẫu (ChangeMe/DEV_ONLY) cho Jwt:Secret ở môi trường Production.");

    if (HasPlaceholder(builder.Configuration["Seed:AdminPassword"]))
        throw new InvalidOperationException("Không được sử dụng mật khẩu mẫu (ChangeMe) cho Seed:AdminPassword ở môi trường Production.");

    if (HasPlaceholder(builder.Configuration.GetConnectionString("DefaultConnection")))
        throw new InvalidOperationException("Không được sử dụng mật khẩu mẫu (ChangeMe) trong ConnectionStrings:DefaultConnection ở môi trường Production.");
}

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        o.MapInboundClaims = false; // giữ nguyên tên claim ngắn: sub, role, employee_id, sstamp
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwt.Issuer,
            ValidateAudience = true,
            ValidAudience = jwt.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Secret)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1),
            NameClaimType = "name",
            RoleClaimType = "role"
        };
        o.Events = new JwtBearerEvents
        {
            // Hỗ trợ truyền JWT cho kết nối WebSocket của SignalR
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                var path = context.HttpContext.Request.Path;
                if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs"))
                    context.Token = accessToken;
                return Task.CompletedTask;
            },
            // Vô hiệu hoá ngay lập tức JWT cũ khi tài khoản bị khoá, đổi vai trò hoặc đặt lại mật khẩu
            OnTokenValidated = async context =>
            {
                if (string.Equals(context.Principal?.FindFirst("purpose")?.Value, "2fa", StringComparison.Ordinal))
                {
                    context.Fail("Token xác thực 2FA tạm thời không thể dùng để truy cập API.");
                    return;
                }

                var userId = context.Principal?.FindFirst("sub")?.Value;
                var tokenStamp = context.Principal?.FindFirst("sstamp")?.Value;
                if (string.IsNullOrEmpty(userId))
                {
                    context.Fail("Token thiếu thông tin người dùng.");
                    return;
                }

                var db = context.HttpContext.RequestServices.GetRequiredService<ApplicationDbContext>();
                var userState = await db.Users
                    .AsNoTracking()
                    .Where(u => u.Id == userId)
                    .Select(u => new { u.IsActive, u.SecurityStamp })
                    .FirstOrDefaultAsync(context.HttpContext.RequestAborted);

                if (userState is null || !userState.IsActive ||
                    !string.Equals(userState.SecurityStamp, tokenStamp, StringComparison.Ordinal))
                {
                    context.Fail("Phiên đăng nhập đã bị thu hồi do tài khoản bị khoá hoặc quyền đã thay đổi.");
                }
            }
        };
    });

// Mặc định mọi endpoint đều yêu cầu đăng nhập; endpoint công khai phải đánh dấu [AllowAnonymous].
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());

// ---------- Rate limit phân vùng theo IP thực (sau UseForwardedHeaders) ----------
static string GetClientIp(HttpContext ctx) =>
    ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.OnRejected = async (ctx, ct) =>
    {
        ctx.HttpContext.Response.Headers.RetryAfter = "60";
        ctx.HttpContext.Response.ContentType = "application/problem+json; charset=utf-8";
        await ctx.HttpContext.Response.WriteAsJsonAsync(new
        {
            status = 429,
            title = "Quá nhiều yêu cầu",
            detail = "Bạn thao tác quá nhanh từ địa chỉ IP này. Vui lòng thử lại sau ít phút.",
            correlationId = ctx.HttpContext.TraceIdentifier
        }, ct);
    };

    // Chống brute-force đăng nhập / quên mật khẩu — phân vùng độc lập theo IP đã xác thực bởi ForwardedHeaders
    o.AddPolicy("auth", ctx =>
    {
        var limit = ctx.RequestServices.GetRequiredService<IConfiguration>().GetValue("RateLimit:AuthPermitPerMinute", 10);
        return RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: $"auth:{GetClientIp(ctx)}",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = limit,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            });
    });

    // Tách giới hạn riêng cho /api/auth/refresh để văn phòng chung IP F5 nhiều lần không bị văng đăng nhập
    o.AddPolicy("refresh", ctx =>
    {
        var limit = ctx.RequestServices.GetRequiredService<IConfiguration>().GetValue("RateLimit:RefreshPermitPerMinute", 60);
        return RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: $"refresh:{GetClientIp(ctx)}",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = limit,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            });
    });

    // Giới hạn chung cho toàn bộ API còn lại — phân vùng theo IP
    o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
    {
        if (ctx.Request.Path.StartsWithSegments("/health"))
            return RateLimitPartition.GetNoLimiter("health");

        var limit = ctx.RequestServices.GetRequiredService<IConfiguration>().GetValue("RateLimit:ApiPermitPerMinute", 200);
        return RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: $"api:{GetClientIp(ctx)}",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = limit,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            });
    });
});

// ---------- CORS cho frontend (hỗ trợ HttpOnly Cookie + SignalR) ----------
var origins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
    p.WithOrigins(origins)
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials()));

var app = builder.Build();

// ---------- Migrate + seed ----------
if (builder.Configuration.GetValue("Database:AutoMigrate", false))
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    if (db.Database.IsRelational())
    {
        if (!db.Database.GetMigrations().Any())
            throw new InvalidOperationException(
                "Chưa có migration nào. Chạy: dotnet ef migrations add InitialCreate -p NovaCRM.Infrastructure -s NovaCRM.API -o Persistence/Migrations");
        await db.Database.MigrateAsync();
    }
    await scope.ServiceProvider.GetRequiredService<DatabaseSeeder>().SeedAsync();
}

// ---------- Pipeline ----------
app.UseForwardedHeaders();
app.UseMiddleware<CorrelationIdMiddleware>();
app.UseSerilogRequestLogging();
app.UseExceptionHandler();

var enableDocs = app.Environment.IsDevelopment() || builder.Configuration.GetValue("App:EnableDocs", false);
if (enableDocs)
{
    app.MapOpenApi().AllowAnonymous(); // /openapi/v1.json
    app.MapGet("/docs", () => Results.Content("""
        <!doctype html>
        <html lang="vi">
        <head><meta charset="utf-8" /><title>NovaCRM API Docs</title></head>
        <body>
          <script id="api-reference" data-url="/openapi/v1.json"></script>
          <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.25.128"></script>
        </body>
        </html>
        """, "text/html; charset=utf-8")).AllowAnonymous();
}

var hasHttpsEndpoint = !string.IsNullOrWhiteSpace(builder.Configuration["ASPNETCORE_HTTPS_PORTS"])
    || (builder.Configuration["ASPNETCORE_URLS"]?.Contains("https://", StringComparison.OrdinalIgnoreCase) ?? false);
if (hasHttpsEndpoint)
    app.UseHttpsRedirection();
app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHub<CrmHub>("/hubs/crm");
app.MapHealthChecks("/health", new HealthCheckOptions
{
    ResponseWriter = async (ctx, report) =>
    {
        ctx.Response.ContentType = "application/json; charset=utf-8";
        var payload = new
        {
            status = report.Status.ToString(),
            totalDurationMs = Math.Round(report.TotalDuration.TotalMilliseconds, 2),
            checks = report.Entries.ToDictionary(
                e => e.Key,
                e => new
                {
                    status = e.Value.Status.ToString(),
                    description = e.Value.Description,
                    durationMs = Math.Round(e.Value.Duration.TotalMilliseconds, 2),
                    data = e.Value.Data
                })
        };
        await ctx.Response.WriteAsync(JsonSerializer.Serialize(payload));
    }
}).AllowAnonymous();

app.Run();

public partial class Program;
