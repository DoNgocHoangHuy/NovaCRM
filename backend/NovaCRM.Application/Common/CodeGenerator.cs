namespace NovaCRM.Application.Common;

/// <summary>Sinh mã nghiệp vụ dễ đọc, vd: KH-261121-A3F9C1B2 (8 hex ≈ 4,29 tỷ tổ hợp/ngày).</summary>
public static class CodeGenerator
{
    public static string New(string prefix) =>
        $"{prefix}-{BusinessTime.NowVietnam:yyMMdd}-{Guid.NewGuid().ToString("N")[..8].ToUpperInvariant()}";
}
