namespace NovaCRM.Domain.Entities;

/// <summary>Nhật ký thao tác hệ thống (không xoá mềm) phục vụ truy vết bảo mật và kiểm toán.</summary>
public class AuditLog
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string? UserId { get; set; }
    public string UserName { get; set; } = "Hệ thống";
    public string Action { get; set; } = string.Empty;
    public string EntityType { get; set; } = string.Empty;
    public string? EntityId { get; set; }
    public string? EntityCode { get; set; }
    public string Summary { get; set; } = string.Empty;
    public string? OldValues { get; set; }
    public string? NewValues { get; set; }
    public string? ChangedFields { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
