using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Attachments;

public class AttachmentService(IApplicationDbContext db, ICurrentUser user, IFileStorage storage) : IAttachmentService
{
    private const long MaxFileSizeBytes = 10 * 1024 * 1024; // 10 MB
    private const long MaxAvatarSizeBytes = 5 * 1024 * 1024; // 5 MB

    private static readonly HashSet<string> AllowedEntityTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "Customer", "Contract", "Opportunity", "Quote", "Employee"
    };

    private static readonly Dictionary<string, string> SafeMimeByExtension = new(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = "application/pdf",
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".webp"] = "image/webp",
        [".doc"] = "application/msword",
        [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        [".xls"] = "application/vnd.ms-excel",
        [".xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        [".txt"] = "text/plain",
        [".csv"] = "text/csv",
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
        if (string.IsNullOrWhiteSpace(ext) || !SafeMimeByExtension.TryGetValue(ext, out var safeMime))
            throw new DomainException($"Định dạng tệp '{ext}' không được hỗ trợ. Cho phép: PDF, ảnh (PNG/JPG/WEBP), Word, Excel, CSV, TXT.");

        await using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, ct);
        if (buffer.Length == 0) throw new DomainException("Tệp tải lên không có nội dung.");
        if (buffer.Length > MaxFileSizeBytes) throw new DomainException("Dung lượng tệp tối đa là 10 MB.");

        ValidateMagicBytes(ext, buffer.GetBuffer(), (int)buffer.Length);
        buffer.Position = 0;

        var storedName = await storage.SaveAsync(buffer, ext, ct);
        var attachment = new Attachment
        {
            EntityType = type,
            EntityId = entityId,
            FileName = safeFileName,
            StoredFileName = storedName,
            ContentType = safeMime,
            SizeBytes = buffer.Length,
            Category = string.IsNullOrWhiteSpace(category) ? "Document" : category.Trim(),
            UploadedById = user.UserId,
            UploadedByName = user.FullName ?? "Người dùng"
        };

        db.Attachments.Add(attachment);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch
        {
            await storage.DeleteAsync(storedName, ct);
            throw;
        }
        return ToDto(attachment);
    }

    public async Task<string> UploadMyAvatarAsync(string fileName, string contentType, long sizeBytes, Stream content, CancellationToken ct = default)
    {
        if (user.EmployeeId is not { } empId)
            throw new DomainException("Tài khoản hiện tại chưa liên kết hồ sơ nhân viên.");
        if (sizeBytes <= 0) throw new DomainException("Ảnh đại diện không có nội dung.");
        if (sizeBytes > MaxAvatarSizeBytes) throw new DomainException("Dung lượng ảnh đại diện tối đa là 5 MB.");

        var safeFileName = Path.GetFileName(fileName);
        var ext = Path.GetExtension(safeFileName);
        if (string.IsNullOrWhiteSpace(ext) || !ImageExtensions.Contains(ext))
            throw new DomainException("Ảnh đại diện chỉ hỗ trợ định dạng PNG, JPG, JPEG hoặc WEBP.");

        var dto = await UploadAsync("Employee", empId, safeFileName, contentType, sizeBytes, content, "Avatar", ct);
        var emp = await db.Employees.FirstOrDefaultAsync(e => e.Id == empId, ct)
            ?? throw new NotFoundException("nhân viên", empId);

        // Xoá mềm các ảnh đại diện cũ để không tích tụ tệp thừa
        var oldAvatars = await db.Attachments
            .Where(a => a.EntityType == "Employee" && a.EntityId == empId && a.Category == "Avatar" && a.Id != dto.Id)
            .ToListAsync(ct);
        if (oldAvatars.Count > 0)
            db.Attachments.RemoveRange(oldAvatars);

        var avatarUrl = $"/api/attachments/avatars/{dto.Id}";
        emp.AvatarUrl = avatarUrl;
        await db.SaveChangesAsync(ct);
        return avatarUrl;
    }

    public async Task<AttachmentDownloadResult> DownloadAsync(Guid id, CancellationToken ct = default)
    {
        var att = await db.Attachments.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new NotFoundException("tệp đính kèm", id);

        var isPublicAvatar = att.EntityType == "Employee" && att.Category == "Avatar";
        if (!isPublicAvatar)
            await EnsureEntityAccessibleAsync(att.EntityType, att.EntityId, ct);

        var stream = await storage.OpenReadAsync(att.StoredFileName, ct)
            ?? throw new NotFoundException("nội dung tệp đính kèm", id);

        var safeMime = SafeMimeByExtension.GetValueOrDefault(Path.GetExtension(att.FileName), "application/octet-stream");
        return new AttachmentDownloadResult(stream, safeMime, att.FileName);
    }

    public async Task<AttachmentDownloadResult> DownloadAvatarAsync(Guid id, CancellationToken ct = default)
    {
        var att = await db.Attachments.FirstOrDefaultAsync(
            a => a.Id == id && a.EntityType == "Employee" && a.Category == "Avatar", ct)
            ?? throw new NotFoundException("ảnh đại diện", id);

        var ext = Path.GetExtension(att.FileName);
        if (!ImageExtensions.Contains(ext) || !SafeMimeByExtension.TryGetValue(ext, out var mime))
            throw new NotFoundException("ảnh đại diện", id);

        var stream = await storage.OpenReadAsync(att.StoredFileName, ct)
            ?? throw new NotFoundException("nội dung ảnh đại diện", id);

        return new AttachmentDownloadResult(stream, mime, att.FileName);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var att = await db.Attachments.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new NotFoundException("tệp đính kèm", id);

        await EnsureEntityAccessibleAsync(att.EntityType, att.EntityId, ct);

        if (!user.CanViewAll && att.UploadedById != user.UserId)
            throw new ForbiddenException("Bạn chỉ có thể xoá tệp do mình tải lên.");

        if (att.EntityType == "Employee" && att.Category == "Avatar")
        {
            var emp = await db.Employees.FirstOrDefaultAsync(e => e.Id == att.EntityId, ct);
            if (emp is not null && (emp.AvatarUrl == $"/api/attachments/avatars/{att.Id}" || emp.AvatarUrl == $"/api/attachments/{att.Id}/download"))
                emp.AvatarUrl = null;
        }

        db.Attachments.Remove(att);
        await db.SaveChangesAsync(ct);
    }

    // ---------- helpers ----------
    private static void ValidateMagicBytes(string ext, byte[] data, int length)
    {
        var ok = ext.ToLowerInvariant() switch
        {
            ".pdf" => length >= 4 && data[0] == 0x25 && data[1] == 0x50 && data[2] == 0x44 && data[3] == 0x46, // %PDF
            ".png" => length >= 8 && data[0] == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47,
            ".jpg" or ".jpeg" => length >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF,
            ".webp" => length >= 12 && data[0] == 0x52 && data[1] == 0x49 && data[2] == 0x46 && data[3] == 0x46
                       && data[8] == 0x57 && data[9] == 0x45 && data[10] == 0x42 && data[11] == 0x50,
            ".docx" or ".xlsx" => length >= 4 && data[0] == 0x50 && data[1] == 0x4B, // ZIP header
            _ => true
        };
        if (!ok)
            throw new DomainException($"Nội dung tệp không khớp với định dạng '{ext}'. Vui lòng kiểm tra lại tệp.");
    }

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
        a.SizeBytes, a.Category, a.UploadedByName, a.CreatedAt,
        a.EntityType == "Employee" && a.Category == "Avatar"
            ? $"/api/attachments/avatars/{a.Id}"
            : $"/api/attachments/{a.Id}/download");
}
