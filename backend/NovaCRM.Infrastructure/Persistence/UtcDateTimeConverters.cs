using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace NovaCRM.Infrastructure.Persistence;

/// <summary>SQL Server trả DateTime không có Kind; ép về UTC để JSON có hậu tố "Z" và trình duyệt hiển thị đúng giờ địa phương.</summary>
public class UtcDateTimeConverter()
    : ValueConverter<DateTime, DateTime>(v => v, v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

public class NullableUtcDateTimeConverter()
    : ValueConverter<DateTime?, DateTime?>(v => v, v => v.HasValue ? DateTime.SpecifyKind(v.Value, DateTimeKind.Utc) : v);
