namespace NovaCRM.Application.Common;

public class CrmSettings
{
    public const string SectionName = "Crm";
    /// <summary>Ngưỡng chiết khấu (%) vượt qua sẽ yêu cầu Manager/Admin phê duyệt báo giá.</summary>
    public decimal QuoteApprovalDiscountThreshold { get; set; } = 15m;
    /// <summary>Ngưỡng tổng giá trị báo giá đạt trở lên sẽ yêu cầu Manager/Admin phê duyệt.</summary>
    public decimal QuoteApprovalAmountThreshold { get; set; } = 500_000_000m;
    /// <summary>Số ngày cơ hội mở không có hoạt động/ghi chú sẽ phát cảnh báo ngủ đông.</summary>
    public int StaleOpportunityDays { get; set; } = 14;
}

public class BulkIdsRequest
{
    [System.ComponentModel.DataAnnotations.Required]
    [System.ComponentModel.DataAnnotations.MinLength(1)]
    public List<Guid> Ids { get; set; } = [];
}

public record BulkActionResult(int Affected, int Skipped, IReadOnlyList<string> Errors);
