using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace NovaCRM.Infrastructure.Persistence;

/// <summary>Chuẩn hoá DateTime về UTC khi ghi và ép Kind=Utc khi đọc từ SQL Server để trình duyệt hiển thị đúng giờ địa phương.</summary>
public class UtcDateTimeConverter()
    : ValueConverter<DateTime, DateTime>(
        v => v.Kind == DateTimeKind.Local ? v.ToUniversalTime() : DateTime.SpecifyKind(v, DateTimeKind.Utc),
        v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

public class NullableUtcDateTimeConverter()
    : ValueConverter<DateTime?, DateTime?>(
        v => v.HasValue ? (v.Value.Kind == DateTimeKind.Local ? v.Value.ToUniversalTime() : DateTime.SpecifyKind(v.Value, DateTimeKind.Utc)) : v,
        v => v.HasValue ? DateTime.SpecifyKind(v.Value, DateTimeKind.Utc) : v);
