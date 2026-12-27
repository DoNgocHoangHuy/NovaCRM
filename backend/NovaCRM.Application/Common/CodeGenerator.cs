namespace NovaCRM.Application.Common;

/// <summary>Sinh mã nghiệp vụ dễ đọc, vd: KH-261121-A3F9C. Không cần đếm bản ghi nên không bị race condition.</summary>
public static class CodeGenerator
{
    public static string New(string prefix) =>
        $"{prefix}-{BusinessTime.NowVietnam:yyMMdd}-{Guid.NewGuid().ToString("N")[..5].ToUpperInvariant()}";
}
