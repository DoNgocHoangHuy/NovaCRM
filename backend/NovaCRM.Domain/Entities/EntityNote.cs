using NovaCRM.Domain.Common;

namespace NovaCRM.Domain.Entities;

/// <summary>Ghi chú nội bộ & trao đổi có hỗ trợ @mention trên Khách hàng, Cơ hội, Hợp đồng.</summary>
public class EntityNote : BaseEntity
{
    public string EntityType { get; set; } = string.Empty;
    public Guid EntityId { get; set; }
    public string Content { get; set; } = string.Empty;
    public string? AuthorUserId { get; set; }
    public Guid? AuthorEmployeeId { get; set; }
    public string AuthorName { get; set; } = "Người dùng";
    /// <summary>Danh sách EmployeeId được @mention (lưu dạng CSV GUID).</summary>
    public string? MentionedEmployeeIds { get; set; }
    public bool IsPinned { get; set; }
}
