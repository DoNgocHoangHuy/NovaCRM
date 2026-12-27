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
}
