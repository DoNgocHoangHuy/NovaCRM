using NovaCRM.Application.Features.Activities;
using NovaCRM.Application.Features.Attachments;
using NovaCRM.Application.Features.AuditLogs;
using NovaCRM.Application.Features.Contracts;
using NovaCRM.Application.Features.Customers;
using NovaCRM.Application.Features.Dashboard;
using NovaCRM.Application.Features.Employees;
using NovaCRM.Application.Features.Kpi;
using NovaCRM.Application.Features.Notes;
using NovaCRM.Application.Features.Notifications;
using NovaCRM.Application.Features.Opportunities;
using NovaCRM.Application.Features.Products;
using NovaCRM.Application.Features.Quotes;
using NovaCRM.Application.Features.RecycleBin;
using NovaCRM.Application.Features.Reports;
using NovaCRM.Application.Features.Search;
using Microsoft.Extensions.DependencyInjection;

namespace NovaCRM.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddScoped<ICustomerService, CustomerService>();
        services.AddScoped<IOpportunityService, OpportunityService>();
        services.AddScoped<IQuoteService, QuoteService>();
        services.AddScoped<IContractService, ContractService>();
        services.AddScoped<IActivityService, ActivityService>();
        services.AddScoped<IEmployeeService, EmployeeService>();
        services.AddScoped<IProductService, ProductService>();
        services.AddScoped<IKpiService, KpiService>();
        services.AddScoped<IDashboardService, DashboardService>();
        services.AddScoped<IAuditLogService, AuditLogService>();
        services.AddScoped<INotificationService, NotificationService>();
        services.AddScoped<ISearchService, SearchService>();
        services.AddScoped<IReportService, ReportService>();
        services.AddScoped<IAttachmentService, AttachmentService>();
        services.AddScoped<INoteService, NoteService>();
        services.AddScoped<IRecycleBinService, RecycleBinService>();
        return services;
    }
}
