using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Application.Features.Auth;
using NovaCRM.Infrastructure.Identity;
using NovaCRM.Infrastructure.Persistence;
using NovaCRM.Infrastructure.Seed;
using NovaCRM.Infrastructure.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace NovaCRM.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration config)
    {
        var connectionString = config.GetConnectionString("DefaultConnection")
            ?? throw new InvalidOperationException("Thiếu ConnectionStrings:DefaultConnection trong cấu hình.");

        services.AddDbContext<ApplicationDbContext>(o => o.UseSqlServer(connectionString, sql =>
            sql.EnableRetryOnFailure()));
        services.AddScoped<IApplicationDbContext>(sp => sp.GetRequiredService<ApplicationDbContext>());

        services.AddIdentityCore<ApplicationUser>(o =>
            {
                o.Password.RequiredLength = 8;
                o.Password.RequireDigit = true;
                o.Password.RequireUppercase = true;
                o.Password.RequireLowercase = true;
                o.Password.RequireNonAlphanumeric = false;
                o.User.RequireUniqueEmail = true;
                o.Lockout.MaxFailedAccessAttempts = 5;
                o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
                o.Lockout.AllowedForNewUsers = true;
            })
            .AddRoles<IdentityRole>()
            .AddEntityFrameworkStores<ApplicationDbContext>()
            .AddDefaultTokenProviders();

        services.Configure<JwtSettings>(config.GetSection(JwtSettings.SectionName));
        services.Configure<SmtpSettings>(config.GetSection(SmtpSettings.SectionName));

        services.AddScoped<IJwtTokenService, JwtTokenService>();
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IIdentityUserService, IdentityUserService>();
        services.AddScoped<IEmailSender, SmtpEmailSender>();
        services.AddSingleton<BackgroundEmailQueue>();
        services.AddSingleton<IBackgroundEmailQueue>(sp => sp.GetRequiredService<BackgroundEmailQueue>());
        services.AddHostedService<EmailQueueWorker>();
        services.AddSingleton<IQuotePdfGenerator, QuestPdfQuoteGenerator>();
        services.AddSingleton<IFileStorage, LocalFileStorage>();
        services.AddScoped<DatabaseSeeder>();
        services.AddHostedService<CrmMaintenanceWorker>();

        return services;
    }
}
