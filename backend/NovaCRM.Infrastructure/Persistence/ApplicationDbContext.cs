using System.Linq.Expressions;
using System.Text.Json;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using NovaCRM.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace NovaCRM.Infrastructure.Persistence;

public class ApplicationDbContext(DbContextOptions<ApplicationDbContext> options, ICurrentUser? currentUser = null)
    : IdentityDbContext<ApplicationUser>(options), IApplicationDbContext
{
    private static readonly HashSet<string> IgnoredAuditProps =
    [
        nameof(BaseEntity.CreatedAt),
        nameof(BaseEntity.UpdatedAt),
        nameof(BaseEntity.RowVersion),
        nameof(BaseEntity.IsDeleted),
        nameof(Customer.SearchText)
    ];

    private static readonly JsonSerializerOptions AuditJsonOptions = new()
    {
        WriteIndented = false
    };

    private readonly HashSet<BaseEntity> _hardDeleting = [];

    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Contact> Contacts => Set<Contact>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Opportunity> Opportunities => Set<Opportunity>();
    public DbSet<Quote> Quotes => Set<Quote>();
    public DbSet<QuoteItem> QuoteItems => Set<QuoteItem>();
    public DbSet<Contract> Contracts => Set<Contract>();
    public DbSet<ContractPayment> ContractPayments => Set<ContractPayment>();
    public DbSet<Activity> Activities => Set<Activity>();
    public DbSet<SalesTarget> SalesTargets => Set<SalesTarget>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<Attachment> Attachments => Set<Attachment>();
    public DbSet<EntityNote> EntityNotes => Set<EntityNote>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    public void SetOriginalRowVersion(BaseEntity entity, string? rowVersionBase64, bool required = true)
    {
        if (string.IsNullOrWhiteSpace(rowVersionBase64))
        {
            if (required)
                throw new DomainException("Thiếu mã phiên bản dữ liệu (RowVersion). Vui lòng tải lại bản ghi trước khi lưu.");
            return;
        }
        try
        {
            var bytes = Convert.FromBase64String(rowVersionBase64);
            if (bytes.Length == 0)
                throw new DomainException("Mã phiên bản dữ liệu (RowVersion) không hợp lệ.");
            Entry(entity).Property(x => x.RowVersion).OriginalValue = bytes;
        }
        catch (FormatException)
        {
            throw new DomainException("Mã phiên bản dữ liệu (RowVersion) không hợp lệ.");
        }
    }

    public void HardRemove(BaseEntity entity)
    {
        _hardDeleting.Add(entity);
        Remove(entity);
    }

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        base.ConfigureConventions(configurationBuilder);
        configurationBuilder.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();
        configurationBuilder.Properties<DateTime?>().HaveConversion<NullableUtcDateTimeConverter>();
    }

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);

        b.Entity<ApplicationUser>(e => e.Property(x => x.FullName).HasMaxLength(200));

        b.Entity<RefreshToken>(e =>
        {
            e.Property(x => x.UserId).HasMaxLength(450).IsRequired();
            e.Property(x => x.TokenHash).HasMaxLength(128).IsRequired();
            e.Property(x => x.ReplacedByTokenHash).HasMaxLength(128);
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Employee>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(30).IsRequired();
            e.Property(x => x.FullName).HasMaxLength(200).IsRequired();
            e.Property(x => x.Email).HasMaxLength(200).IsRequired();
            e.Property(x => x.Phone).HasMaxLength(30);
            e.Property(x => x.Department).HasMaxLength(100);
            e.Property(x => x.Position).HasMaxLength(100);
            e.Property(x => x.UserId).HasMaxLength(450);
            e.Property(x => x.AvatarUrl).HasMaxLength(500);
            e.Property(x => x.SearchText).HasMaxLength(600).IsRequired();
            e.HasIndex(x => x.SearchText);
            UniqueCode(e);
            e.HasIndex(x => x.UserId);
        });

        b.Entity<Customer>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(30).IsRequired();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Email).HasMaxLength(200);
            e.Property(x => x.Phone).HasMaxLength(30);
            e.Property(x => x.Website).HasMaxLength(200);
            e.Property(x => x.TaxCode).HasMaxLength(30);
            e.Property(x => x.Address).HasMaxLength(300);
            e.Property(x => x.City).HasMaxLength(100);
            e.Property(x => x.Industry).HasMaxLength(100);
            e.Property(x => x.Notes).HasMaxLength(2000);
            e.Property(x => x.SearchText).HasMaxLength(600).IsRequired();
            e.HasIndex(x => x.SearchText);
            UniqueCode(e);
            e.HasIndex(x => x.Name);
            e.HasIndex(x => x.Email).IsUnique().HasFilter("[Email] IS NOT NULL AND [IsDeleted] = 0");
            e.HasIndex(x => x.TaxCode).IsUnique().HasFilter("[TaxCode] IS NOT NULL AND [IsDeleted] = 0");
            e.HasIndex(x => x.OwnerId);
            e.HasOne(x => x.Owner).WithMany(x => x.Customers).HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Contact>(e =>
        {
            e.Property(x => x.FullName).HasMaxLength(200).IsRequired();
            e.Property(x => x.Position).HasMaxLength(100);
            e.Property(x => x.Email).HasMaxLength(200);
            e.Property(x => x.Phone).HasMaxLength(30);
            e.HasOne(x => x.Customer).WithMany(x => x.Contacts).HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Product>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(50).IsRequired();
            e.Property(x => x.Name).HasMaxLength(250).IsRequired();
            e.Property(x => x.Description).HasMaxLength(2000);
            e.Property(x => x.Unit).HasMaxLength(30).IsRequired();
            e.Property(x => x.UnitPrice).HasPrecision(18, 2);
            e.Property(x => x.SearchText).HasMaxLength(600).IsRequired();
            e.HasIndex(x => x.SearchText);
            UniqueCode(e);
        });

        b.Entity<Opportunity>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(30).IsRequired();
            e.Property(x => x.Title).HasMaxLength(250).IsRequired();
            e.Property(x => x.Description).HasMaxLength(2000);
            e.Property(x => x.LostReason).HasMaxLength(500);
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.Property(x => x.SearchText).HasMaxLength(600).IsRequired();
            e.HasIndex(x => x.SearchText);
            UniqueCode(e);
            e.HasIndex(x => x.Stage);
            e.HasIndex(x => x.ActualCloseDate);
            e.HasIndex(x => x.OwnerId);
            e.HasOne(x => x.Customer).WithMany(x => x.Opportunities).HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Owner).WithMany(x => x.Opportunities).HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Quote>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(30).IsRequired();
            e.Property(x => x.Notes).HasMaxLength(2000);
            e.Property(x => x.TaxPercent).HasPrecision(5, 2);
            e.Property(x => x.SubTotal).HasPrecision(18, 2);
            e.Property(x => x.TaxAmount).HasPrecision(18, 2);
            e.Property(x => x.Total).HasPrecision(18, 2);
            e.Property(x => x.MaxDiscountPercent).HasPrecision(5, 2);
            e.Property(x => x.ApprovedById).HasMaxLength(450);
            e.Property(x => x.ApprovedByName).HasMaxLength(200);
            e.Property(x => x.ApprovalNote).HasMaxLength(1000);
            UniqueCode(e);
            e.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Opportunity).WithMany().HasForeignKey(x => x.OpportunityId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<QuoteItem>(e =>
        {
            e.Property(x => x.Description).HasMaxLength(500).IsRequired();
            e.Property(x => x.Quantity).HasPrecision(18, 2);
            e.Property(x => x.UnitPrice).HasPrecision(18, 2);
            e.Property(x => x.DiscountPercent).HasPrecision(5, 2);
            e.HasOne(x => x.Quote).WithMany(x => x.Items).HasForeignKey(x => x.QuoteId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Contract>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(30).IsRequired();
            e.Property(x => x.Title).HasMaxLength(250).IsRequired();
            e.Property(x => x.Value).HasPrecision(18, 2);
            e.Property(x => x.PaymentTerms).HasMaxLength(1000);
            e.Property(x => x.Notes).HasMaxLength(2000);
            e.Property(x => x.SearchText).HasMaxLength(600).IsRequired();
            e.HasIndex(x => x.SearchText);
            UniqueCode(e);
            e.HasIndex(x => x.Status);
            e.HasIndex(x => x.QuoteId).IsUnique().HasFilter("[QuoteId] IS NOT NULL AND [IsDeleted] = 0");
            e.HasOne(x => x.Customer).WithMany(x => x.Contracts).HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Opportunity).WithMany().HasForeignKey(x => x.OpportunityId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Quote).WithMany().HasForeignKey(x => x.QuoteId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<ContractPayment>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.Property(x => x.InvoiceNumber).HasMaxLength(100);
            e.Property(x => x.PaymentMethod).HasMaxLength(100);
            e.Property(x => x.Notes).HasMaxLength(1000);
            e.HasIndex(x => x.ContractId);
            e.HasIndex(x => x.DueDate);
            e.HasIndex(x => x.Status);
            e.HasOne(x => x.Contract).WithMany(x => x.Payments).HasForeignKey(x => x.ContractId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Activity>(e =>
        {
            e.Property(x => x.Subject).HasMaxLength(250).IsRequired();
            e.Property(x => x.Description).HasMaxLength(2000);
            e.Property(x => x.SearchText).HasMaxLength(600).IsRequired();
            e.HasIndex(x => x.SearchText);
            e.HasIndex(x => x.DueDate);
            e.HasIndex(x => x.AssignedToId);
            e.HasOne(x => x.Customer).WithMany(x => x.Activities).HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Opportunity).WithMany().HasForeignKey(x => x.OpportunityId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.AssignedTo).WithMany(x => x.Activities).HasForeignKey(x => x.AssignedToId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<SalesTarget>(e =>
        {
            e.Property(x => x.TargetAmount).HasPrecision(18, 2);
            e.HasIndex(x => new { x.EmployeeId, x.Year, x.Month }).IsUnique().HasFilter("[IsDeleted] = 0");
            e.HasOne(x => x.Employee).WithMany(x => x.Targets).HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Attachment>(e =>
        {
            e.Property(x => x.EntityType).HasMaxLength(60).IsRequired();
            e.Property(x => x.FileName).HasMaxLength(300).IsRequired();
            e.Property(x => x.StoredFileName).HasMaxLength(200).IsRequired();
            e.Property(x => x.ContentType).HasMaxLength(150).IsRequired();
            e.Property(x => x.Category).HasMaxLength(60).IsRequired();
            e.Property(x => x.UploadedById).HasMaxLength(450);
            e.Property(x => x.UploadedByName).HasMaxLength(200).IsRequired();
            e.HasIndex(x => new { x.EntityType, x.EntityId });
        });

        b.Entity<EntityNote>(e =>
        {
            e.Property(x => x.EntityType).HasMaxLength(60).IsRequired();
            e.Property(x => x.Content).HasMaxLength(4000).IsRequired();
            e.Property(x => x.AuthorUserId).HasMaxLength(450);
            e.Property(x => x.AuthorName).HasMaxLength(200).IsRequired();
            e.Property(x => x.MentionedEmployeeIds).HasMaxLength(2000);
            e.HasIndex(x => new { x.EntityType, x.EntityId });
        });

        b.Entity<AuditLog>(e =>
        {
            e.Property(x => x.UserId).HasMaxLength(450);
            e.Property(x => x.UserName).HasMaxLength(200).IsRequired();
            e.Property(x => x.Action).HasMaxLength(50).IsRequired();
            e.Property(x => x.EntityType).HasMaxLength(60).IsRequired();
            e.Property(x => x.EntityId).HasMaxLength(100);
            e.Property(x => x.EntityCode).HasMaxLength(60);
            e.Property(x => x.Summary).HasMaxLength(500).IsRequired();
            e.Property(x => x.ChangedFields).HasMaxLength(1000);
            e.HasIndex(x => x.CreatedAt);
            e.HasIndex(x => x.EntityType);
            e.HasIndex(x => x.Action);
        });

        ApplyBaseEntityConventions(b);
    }

    /// <summary>Mã nghiệp vụ duy nhất trong số bản ghi chưa bị xoá mềm.</summary>
    private static void UniqueCode<T>(EntityTypeBuilder<T> e) where T : class =>
        e.HasIndex("Code").IsUnique().HasFilter("[IsDeleted] = 0");

    private void ApplyBaseEntityConventions(ModelBuilder b)
    {
        var isSqlServer = Database.ProviderName?.Contains("SqlServer", StringComparison.OrdinalIgnoreCase) == true;
        foreach (var type in b.Model.GetEntityTypes().Where(t => typeof(BaseEntity).IsAssignableFrom(t.ClrType)))
        {
            var param = Expression.Parameter(type.ClrType, "e");
            var isDeleted = Expression.Property(param, nameof(BaseEntity.IsDeleted));
            var body = Expression.Equal(isDeleted, Expression.Constant(false));
            b.Entity(type.ClrType).HasQueryFilter(Expression.Lambda(body, param));

            var rv = b.Entity(type.ClrType).Property(nameof(BaseEntity.RowVersion)).IsConcurrencyToken();
            if (isSqlServer)
                rv.IsRowVersion();
            else
                rv.ValueGeneratedNever();
        }
    }

    // ---- Audit (OldValues -> NewValues) + xoá mềm ----
    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        ApplyAudit();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        ApplyAudit();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    private void ApplyAudit()
    {
        var now = DateTime.UtcNow;
        var trackLogs = currentUser?.IsAuthenticated == true;
        var isSqlServer = Database.ProviderName?.Contains("SqlServer", StringComparison.OrdinalIgnoreCase) == true;
        var pendingLogs = new List<AuditLog>();

        foreach (var entry in ChangeTracker.Entries<BaseEntity>().ToList())
        {
            string? action = null;
            string? oldJson = null;
            string? newJson = null;
            string? changedFields = null;

            switch (entry.State)
            {
                case EntityState.Added:
                    RefreshSearchText(entry.Entity);
                    if (entry.Entity.CreatedAt == default) entry.Entity.CreatedAt = now;
                    if (!isSqlServer && entry.Entity.RowVersion.Length == 0)
                        entry.Entity.RowVersion = Guid.NewGuid().ToByteArray();
                    action = "Created";
                    if (trackLogs && entry.Entity is not QuoteItem)
                        newJson = SerializeCurrent(entry);
                    break;

                case EntityState.Modified:
                    RefreshSearchText(entry.Entity);
                    entry.Entity.UpdatedAt = now;
                    if (!isSqlServer)
                        entry.Entity.RowVersion = Guid.NewGuid().ToByteArray();

                    var isRestore = entry.Property(nameof(BaseEntity.IsDeleted)).IsModified
                        && entry.Property(nameof(BaseEntity.IsDeleted)).OriginalValue is true
                        && entry.Property(nameof(BaseEntity.IsDeleted)).CurrentValue is false;

                    action = isRestore ? "Restored" : "Updated";
                    if (trackLogs && entry.Entity is not QuoteItem)
                        (oldJson, newJson, changedFields) = SerializeDiff(entry);
                    break;

                case EntityState.Deleted:
                    if (_hardDeleting.Remove(entry.Entity))
                    {
                        action = "Purged";
                        if (trackLogs && entry.Entity is not QuoteItem)
                            oldJson = SerializeOriginal(entry);
                    }
                    else
                    {
                        // Remove() → xoá mềm
                        entry.State = EntityState.Modified;
                        entry.Entity.IsDeleted = true;
                        entry.Entity.UpdatedAt = now;
                        if (!isSqlServer)
                            entry.Entity.RowVersion = Guid.NewGuid().ToByteArray();
                        action = "Deleted";
                        if (trackLogs && entry.Entity is not QuoteItem)
                            oldJson = SerializeOriginal(entry);
                    }
                    break;
            }

            if (trackLogs && action is not null && entry.Entity is not QuoteItem)
            {
                var (entityType, code, label) = DescribeEntity(entry.Entity);
                var verb = action switch
                {
                    "Created" => "Tạo mới",
                    "Updated" => "Cập nhật",
                    "Deleted" => "Xoá",
                    "Restored" => "Khôi phục",
                    "Purged" => "Xoá vĩnh viễn",
                    _ => action
                };
                pendingLogs.Add(new AuditLog
                {
                    UserId = currentUser!.UserId,
                    UserName = currentUser.FullName ?? "Người dùng",
                    Action = action,
                    EntityType = entityType,
                    EntityId = entry.Entity.Id.ToString(),
                    EntityCode = code,
                    Summary = $"{verb} {label}",
                    OldValues = oldJson,
                    NewValues = newJson,
                    ChangedFields = changedFields,
                    CreatedAt = now
                });
            }
        }

        if (pendingLogs.Count > 0)
            AuditLogs.AddRange(pendingLogs);
    }

    public static void RefreshSearchText(BaseEntity entity)
    {
        switch (entity)
        {
            case Customer c:
                c.SearchText = VietnameseText.BuildSearchText(600, c.Code, c.Name, c.Email, c.Phone, c.TaxCode, c.City, c.Industry);
                break;
            case Product p:
                p.SearchText = VietnameseText.BuildSearchText(600, p.Code, p.Name, p.Description, p.Unit);
                break;
            case Employee e:
                e.SearchText = VietnameseText.BuildSearchText(600, e.Code, e.FullName, e.Email, e.Phone, e.Department, e.Position);
                break;
            case Opportunity o:
                o.SearchText = VietnameseText.BuildSearchText(600, o.Code, o.Title);
                break;
            case Contract c:
                c.SearchText = VietnameseText.BuildSearchText(600, c.Code, c.Title);
                break;
            case Activity a:
                a.SearchText = VietnameseText.BuildSearchText(600, a.Subject, a.Description);
                break;
        }
    }

    private static string? SerializeCurrent(EntityEntry<BaseEntity> entry)
    {
        var dict = new Dictionary<string, object?>();
        foreach (var p in entry.Properties)
        {
            var name = p.Metadata.Name;
            if (IgnoredAuditProps.Contains(name)) continue;
            if (p.CurrentValue is not null)
                dict[name] = FormatAuditValue(p.CurrentValue);
        }
        return dict.Count == 0 ? null : JsonSerializer.Serialize(dict, AuditJsonOptions);
    }

    private static string? SerializeOriginal(EntityEntry<BaseEntity> entry)
    {
        var dict = new Dictionary<string, object?>();
        foreach (var p in entry.Properties)
        {
            var name = p.Metadata.Name;
            if (IgnoredAuditProps.Contains(name)) continue;
            if (p.OriginalValue is not null)
                dict[name] = FormatAuditValue(p.OriginalValue);
        }
        return dict.Count == 0 ? null : JsonSerializer.Serialize(dict, AuditJsonOptions);
    }

    private static (string? OldJson, string? NewJson, string? ChangedFields) SerializeDiff(EntityEntry<BaseEntity> entry)
    {
        var oldDict = new Dictionary<string, object?>();
        var newDict = new Dictionary<string, object?>();
        var fields = new List<string>();

        foreach (var p in entry.Properties)
        {
            var name = p.Metadata.Name;
            if (IgnoredAuditProps.Contains(name)) continue;
            if (!p.IsModified) continue;
            if (Equals(p.OriginalValue, p.CurrentValue)) continue;

            fields.Add(name);
            oldDict[name] = FormatAuditValue(p.OriginalValue);
            newDict[name] = FormatAuditValue(p.CurrentValue);
        }

        if (fields.Count == 0) return (null, null, null);
        return (
            JsonSerializer.Serialize(oldDict, AuditJsonOptions),
            JsonSerializer.Serialize(newDict, AuditJsonOptions),
            string.Join(",", fields));
    }

    private static object? FormatAuditValue(object? val) => val switch
    {
        null => null,
        Enum e => e.ToString(),
        DateTime dt => dt.ToString("O"),
        byte[] b => Convert.ToBase64String(b),
        _ => val
    };

    private static (string EntityType, string? Code, string Label) DescribeEntity(BaseEntity entity) => entity switch
    {
        Customer c => ("Customer", c.Code, $"khách hàng '{c.Name}' ({c.Code})"),
        Contact ct => ("Contact", null, $"người liên hệ '{ct.FullName}'"),
        Opportunity o => ("Opportunity", o.Code, $"cơ hội '{o.Title}' ({o.Code}) — {o.Stage}"),
        Quote q => ("Quote", q.Code, $"báo giá {q.Code} — {q.Status}"),
        Contract c => ("Contract", c.Code, $"hợp đồng '{c.Title}' ({c.Code}) — {c.Status}"),
        ContractPayment p => ("ContractPayment", p.InvoiceNumber, $"đợt thanh toán '{p.Title}' — {p.Status}"),
        Activity a => ("Activity", null, $"lịch chăm sóc '{a.Subject}' — {a.Status}"),
        Product p => ("Product", p.Code, $"sản phẩm '{p.Name}' ({p.Code})"),
        Employee e => ("Employee", e.Code, $"nhân viên '{e.FullName}' ({e.Code})"),
        SalesTarget t => ("SalesTarget", $"{t.Year}-{t.Month:D2}", $"chỉ tiêu KPI tháng {t.Month}/{t.Year}"),
        Attachment at => ("Attachment", null, $"tệp đính kèm '{at.FileName}'"),
        EntityNote n => ("EntityNote", null, $"ghi chú trên {n.EntityType}"),
        _ => (entity.GetType().Name, null, entity.GetType().Name)
    };
}
