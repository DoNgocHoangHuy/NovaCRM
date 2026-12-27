using System.Globalization;

namespace NovaCRM.Application.Common;

/// <summary>
/// Chuẩn hoá quy đổi múi giờ nghiệp vụ Việt Nam (UTC+7, không có DST).
/// Dùng khi tính mốc tháng/năm doanh thu, so sánh ngày hiệu lực hoặc hiển thị ngày trong email/CSV.
/// </summary>
public static class BusinessTime
{
    public static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);
    public static readonly CultureInfo VietnamCulture = CultureInfo.GetCultureInfo("vi-VN");

    public static DateTime NowVietnam => DateTime.UtcNow + VietnamOffset;

    public static DateTime NormalizeToUtc(DateTime dt) => dt.Kind switch
    {
        DateTimeKind.Utc => dt,
        DateTimeKind.Local => dt.ToUniversalTime(),
        _ => DateTime.SpecifyKind(dt, DateTimeKind.Utc)
    };

    public static DateTime ToVietnamTime(DateTime utcOrAny) =>
        NormalizeToUtc(utcOrAny) + VietnamOffset;

    public static DateOnly ToVietnamDate(DateTime utcOrAny) =>
        DateOnly.FromDateTime(ToVietnamTime(utcOrAny));

    public static DateTime StartOfDayUtc(DateOnly vietnamDate) =>
        DateTime.SpecifyKind(vietnamDate.ToDateTime(TimeOnly.MinValue) - VietnamOffset, DateTimeKind.Utc);

    public static DateTime TodayStartUtc() =>
        StartOfDayUtc(DateOnly.FromDateTime(NowVietnam));

    public static DateTime StartOfMonthUtc(int year, int month) =>
        StartOfDayUtc(new DateOnly(year, month, 1));

    public static DateTime StartOfNextMonthUtc(int year, int month) =>
        StartOfDayUtc(new DateOnly(year, month, 1).AddMonths(1));

    public static DateTime StartOfYearUtc(int year) =>
        StartOfDayUtc(new DateOnly(year, 1, 1));

    public static string FormatDate(DateTime utcOrAny) =>
        ToVietnamDate(utcOrAny).ToString("dd/MM/yyyy");

    public static string FormatIsoDate(DateTime utcOrAny) =>
        ToVietnamDate(utcOrAny).ToString("yyyy-MM-dd");

    public static string FormatDateTime(DateTime utcOrAny) =>
        ToVietnamTime(utcOrAny).ToString("dd/MM/yyyy HH:mm");

    public static string FormatMoney(decimal amount) =>
        $"{Math.Round(amount, 0).ToString("N0", VietnamCulture)} ₫";

    public static string FormatNumber(decimal value) =>
        value.ToString("0.##", VietnamCulture);

    public static string FormatPercent(decimal value) =>
        $"{value.ToString("0.#", VietnamCulture)}%";

    private static readonly string[] Digits = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
    private static readonly string[] Units = ["", " nghìn", " triệu", " tỷ", " nghìn tỷ"];

    /// <summary>Đọc số tiền VND thành chữ tiếng Việt chuẩn thương mại (dùng trong PDF báo giá phía server).</summary>
    public static string MoneyInWords(decimal amount)
    {
        var rounded = (long)Math.Round(Math.Abs(amount), 0, MidpointRounding.AwayFromZero);
        if (rounded == 0) return "Không đồng";

        var groups = new List<int>();
        var rem = rounded;
        while (rem > 0)
        {
            groups.Add((int)(rem % 1000));
            rem /= 1000;
        }

        static string ReadTriple(int n, bool full)
        {
            var h = n / 100;
            var t = (n % 100) / 10;
            var u = n % 10;
            var s = string.Empty;
            if (h > 0 || full)
            {
                s += $"{Digits[h]} trăm";
                if (t == 0 && u > 0) s += " lẻ";
            }
            if (t > 1)
            {
                s += $"{(s.Length > 0 ? " " : "")}{Digits[t]} mươi";
                if (u == 1) s += " mốt";
                else if (u == 5) s += " lăm";
                else if (u > 0) s += $" {Digits[u]}";
            }
            else if (t == 1)
            {
                s += $"{(s.Length > 0 ? " " : "")}mười";
                if (u == 5) s += " lăm";
                else if (u > 0) s += $" {Digits[u]}";
            }
            else if (u > 0)
            {
                s += $"{(s.Length > 0 ? " " : "")}{Digits[u]}";
            }
            return s;
        }

        var parts = new List<string>();
        for (var i = groups.Count - 1; i >= 0; i--)
        {
            if (groups[i] == 0) continue;
            var unit = i < Units.Length ? Units[i] : string.Empty;
            parts.Add($"{ReadTriple(groups[i], i < groups.Count - 1)}{unit}");
        }

        var prefix = amount < 0 ? "âm " : string.Empty;
        var text = $"{prefix}{string.Join(' ', parts).Trim()} đồng";
        return char.ToUpperInvariant(text[0]) + text[1..];
    }
}
