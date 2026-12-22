using System.ComponentModel.DataAnnotations;

namespace NovaCRM.Domain.Common;

public abstract class BaseEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }

    /// <summary>Xoá mềm: bản ghi không bị xoá vật lý, được lọc tự động bằng Global Query Filter.</summary>
    public bool IsDeleted { get; set; }

    /// <summary>Token chống ghi đè đồng thời (Optimistic Concurrency).</summary>
    [Timestamp]
    public byte[] RowVersion { get; set; } = [];
}
