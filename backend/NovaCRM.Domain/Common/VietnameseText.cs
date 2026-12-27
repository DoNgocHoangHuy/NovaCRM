using System.Globalization;
using System.Text;

namespace NovaCRM.Domain.Common;

/// <summary>
/// Chuẩn hoá chuỗi tiếng Việt không dấu (gồm cả đ/Đ → d) để tìm kiếm không phân biệt dấu
/// đồng nhất trên cả SQL Server lẫn SQLite.
/// </summary>
public static class VietnameseText
{
    public static string Normalize(string? input)
    {
        if (string.IsNullOrWhiteSpace(input)) return string.Empty;

        var decomposed = input.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(decomposed.Length);
        var prevSpace = true;

        foreach (var ch in decomposed)
        {
            var cat = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (cat == UnicodeCategory.NonSpacingMark) continue;

            var mapped = ch switch
            {
                'đ' or 'Đ' => 'd',
                _ => char.ToLowerInvariant(ch)
            };

            if (char.IsWhiteSpace(mapped))
            {
                if (!prevSpace)
                {
                    sb.Append(' ');
                    prevSpace = true;
                }
            }
            else
            {
                sb.Append(mapped);
                prevSpace = false;
            }
        }

        if (sb.Length > 0 && sb[^1] == ' ')
            sb.Length--;

        return sb.ToString();
    }

    public static string BuildSearchText(int maxLength = 600, params string?[] parts)
    {
        var sb = new StringBuilder();
        foreach (var part in parts)
        {
            var norm = Normalize(part);
            if (norm.Length == 0) continue;
            if (sb.Length > 0) sb.Append(' ');
            sb.Append(norm);
            if (sb.Length >= maxLength) break;
        }
        return sb.Length <= maxLength ? sb.ToString() : sb.ToString(0, maxLength);
    }
}
