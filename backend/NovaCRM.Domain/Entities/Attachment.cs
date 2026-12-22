using NovaCRM.Domain.Common;

namespace NovaCRM.Domain.Entities;

/// <summary>Tài liệu đính kèm (bản scan hợp đồng, giấy phép kinh doanh, hồ sơ khách hàng, ảnh đại diện...).</summary>
public class Attachment : BaseEntity
{
    public string EntityType { get; set; } = string.Empty;
    public Guid EntityId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string StoredFileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = "application/octet-stream";
    public long SizeBytes { get; set; }
    public string Category { get; set; } = "Document";
    public string? UploadedById { get; set; }
    public string UploadedByName { get; set; } = "Người dùng";
}
