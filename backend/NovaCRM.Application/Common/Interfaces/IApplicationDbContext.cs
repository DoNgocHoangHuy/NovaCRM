using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Common.Interfaces;

public interface IApplicationDbContext
{
    DbSet<Employee> Employees { get; }
    DbSet<Customer> Customers { get; }
    DbSet<Contact> Contacts { get; }
    DbSet<Product> Products { get; }
    DbSet<Opportunity> Opportunities { get; }
    DbSet<Quote> Quotes { get; }
    DbSet<QuoteItem> QuoteItems { get; }
    DbSet<Contract> Contracts { get; }
    DbSet<ContractPayment> ContractPayments { get; }
    DbSet<Activity> Activities { get; }
    DbSet<SalesTarget> SalesTargets { get; }
    DbSet<AuditLog> AuditLogs { get; }
    DbSet<Attachment> Attachments { get; }
    DbSet<EntityNote> EntityNotes { get; }

    /// <summary>Gán RowVersion gốc từ client để EF Core kiểm tra chống ghi đè đồng thời (409 Conflict).</summary>
    void SetOriginalRowVersion(BaseEntity entity, string? rowVersionBase64, bool required = true);

    /// <summary>Xoá cứng một bản ghi (dùng cho Thùng rác - chỉ Admin).</summary>
    void HardRemove(BaseEntity entity);

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
