using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Attachments;

public class AttachmentService(IApplicationDbContext db, ICurrentUser user, IFileStorage storage) : IAttachmentService
{
    private const long MaxFileSizeBytes = 10 * 1024 * 1024; // 10 MB

    private static readonly HashSet<string> AllowedEntityTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "Customer", "Contract", "Opportunity", "Quote", "Employee"
    };

    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".png", ".jpg", ".jpeg", ".webp", ".doc", ".docx", ".xls", ".xlsx", ".txt", ".csv"
    };

    private static readonly HashSet<string> ImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".png", ".jpg", ".jpeg", ".webp"
    };

    public async Task<IReadOnlyList<AttachmentDto>> ListAsync(string entityType, Guid entityId, CancellationToken ct = default)
    {
        var type = NormalizeType(entityType);
        await EnsureEntityAccessibleAsync(type, entityId, ct);

        var items = await db.Attachments
            .Where(a => a.EntityType == type && a.EntityId == entityId)
            .OrderByDescending(a => a.CreatedAt)
            .ToListAsync(ct);

        return items.Select(ToDto).ToList();
    }

    public async Task<AttachmentDto> UploadAsync(
        string entityType, Guid entityId, string fileName, string contentType, long sizeBytes, Stream content, string category, CancellationToken ct = default)
    {
        var type = NormalizeType(entityType);
        await EnsureEntityAccessibleAsync(type, entityId, ct);

        if (sizeBytes <= 0) throw new DomainException("Tệp tải lên không có nội dung.");
        if (sizeBytes > MaxFileSizeBytes) throw new DomainException("Dung lượng tệp tối đa là 10 MB.");

        var safeFileName = Path.GetFileName(fileName);
        var ext = Path.GetExtension(safeFileName);
        if (string.IsNullOrWhiteSpace(ext) || !AllowedExtensions.Contains(ext))
            throw new DomainException($"Định dạng tệp '{ext}' không được hỗ trợ. Cho phép: PDF, ảnh (PNG/JPG/WEBP), Word, Excel, CSV, TXT.");

        var storedName = await storage.SaveAsync(content, ext, ct);
        var attachment = new Attachment
        {
            EntityType = type,
            EntityId = entityId,
            FileName = safeFileName,
            StoredFileName = storedName,
            ContentType = string.IsNullOrWhiteSpace(contentType) ? "application/octet-stream" : contentType,
            SizeBytes = sizeBytes,
            Category = string.IsNullOrWhiteSpace(category) ? "Document" : category.Trim(),
            UploadedById = user.UserId,
            UploadedByName = user.FullName ?? "Người dùng"
        };

        db.Attachments.Add(attachment);
        await db.SaveChangesAsync(ct);
        return ToDto(attachment);
    }

    public async Task<string> UploadMyAvatarAsync(string fileName, string contentType, long sizeBytes, Stream content, CancellationToken ct = default)
    {
        if (user.EmployeeId is not { } empId)
            throw new DomainException("Tài khoản hiện tại chưa liên kết hồ sơ nhân viên.");

        var safeFileName = Path.GetFileName(fileName);
        var ext = Path.GetExtension(safeFileName);
        if (string.IsNullOrWhiteSpace(ext) || !ImageExtensions.Contains(ext))
            throw new DomainException("Ảnh đại diện chỉ hỗ trợ định dạng PNG, JPG, JPEG hoặc WEBP.");

        var dto = await UploadAsync("Employee", empId, safeFileName, contentType, sizeBytes, content, "Avatar", ct);
        var emp = await db.Employees.FirstOrDefaultAsync(e => e.Id == empId, ct)
            ?? throw new NotFoundException("nhân viên", empId);
        emp.AvatarUrl = dto.DownloadUrl;
        await db.SaveChangesAsync(ct);
        return dto.DownloadUrl;
    }

    public async Task<AttachmentDownloadResult> DownloadAsync(Guid id, CancellationToken ct = default)
    {
        var att = await db.Attachments.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new NotFoundException("tệp đính kèm", id);

        if (att.EntityType != "Employee")
            await EnsureEntityAccessibleAsync(att.EntityType, att.EntityId, ct);

        var stream = await storage.OpenReadAsync(att.StoredFileName, ct)
            ?? throw new NotFoundException("nội dung tệp đính kèm", id);

        return new AttachmentDownloadResult(stream, att.ContentType, att.FileName);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var att = await db.Attachments.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new NotFoundException("tệp đính kèm", id);

        await EnsureEntityAccessibleAsync(att.EntityType, att.EntityId, ct);

        if (!user.CanViewAll && att.UploadedById != user.UserId)
            throw new ForbiddenException("Bạn chỉ có thể xoá tệp do mình tải lên.");

        db.Attachments.Remove(att);
        await db.SaveChangesAsync(ct);
    }

    // ---------- helpers ----------
    private static string NormalizeType(string entityType)
    {
        var match = AllowedEntityTypes.FirstOrDefault(t => t.Equals(entityType?.Trim(), StringComparison.OrdinalIgnoreCase));
        return match ?? throw new DomainException($"Không hỗ trợ đính kèm tệp cho loại '{entityType}'.");
    }

    private async Task EnsureEntityAccessibleAsync(string type, Guid id, CancellationToken ct)
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        var exists = type switch
        {
            "Customer" => await db.Customers.AnyAsync(c => c.Id == id && (all || c.OwnerId == emp), ct),
            "Contract" => await db.Contracts.AnyAsync(c => c.Id == id && (all || c.Customer.OwnerId == emp), ct),
            "Opportunity" => await db.Opportunities.AnyAsync(o => o.Id == id && (all || o.OwnerId == emp), ct),
            "Quote" => await db.Quotes.AnyAsync(q => q.Id == id && (all || q.Customer.OwnerId == emp), ct),
            "Employee" => await db.Employees.AnyAsync(e => e.Id == id && (all || e.Id == emp), ct),
            _ => false
        };
        if (!exists) throw new NotFoundException(type, id);
    }

    private static AttachmentDto ToDto(Attachment a) => new(
        a.Id, a.EntityType, a.EntityId, a.FileName, a.ContentType,
        a.SizeBytes, a.Category, a.UploadedByName, a.CreatedAt, $"/api/attachments/{a.Id}/download");
}
