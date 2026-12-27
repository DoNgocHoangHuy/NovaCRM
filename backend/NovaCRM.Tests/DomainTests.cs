using NovaCRM.Application.Common;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Tests;

public class OpportunityTests
{
    [Fact]
    public void ChangeStage_ToWon_SetsProbability100_AndCloseDate()
    {
        var opp = new Opportunity { Amount = 100_000_000m };

        opp.ChangeStage(OpportunityStage.Won);

        Assert.Equal(OpportunityStage.Won, opp.Stage);
        Assert.Equal(100, opp.Probability);
        Assert.NotNull(opp.ActualCloseDate);
        Assert.Null(opp.LostReason);
    }

    [Fact]
    public void ChangeStage_ToLost_RequiresReason()
    {
        var opp = new Opportunity();

        Assert.Throws<DomainException>(() => opp.ChangeStage(OpportunityStage.Lost));
        Assert.Throws<DomainException>(() => opp.ChangeStage(OpportunityStage.Lost, "   "));
    }

    [Fact]
    public void ChangeStage_ToLost_StoresTrimmedReason_AndZeroProbability()
    {
        var opp = new Opportunity();

        opp.ChangeStage(OpportunityStage.Lost, "  Giá cao  ");

        Assert.Equal(0, opp.Probability);
        Assert.Equal("Giá cao", opp.LostReason);
        Assert.NotNull(opp.ActualCloseDate);
    }

    [Fact]
    public void ReopeningClosedOpportunity_ClearsCloseInfo()
    {
        var opp = new Opportunity();
        opp.ChangeStage(OpportunityStage.Lost, "Giá cao");

        opp.ChangeStage(OpportunityStage.Negotiation);

        Assert.Null(opp.ActualCloseDate);
        Assert.Null(opp.LostReason);
        Assert.Equal(75, opp.Probability);
    }

    [Theory]
    [InlineData(OpportunityStage.Prospecting, 10)]
    [InlineData(OpportunityStage.Qualification, 25)]
    [InlineData(OpportunityStage.Proposal, 50)]
    [InlineData(OpportunityStage.Negotiation, 75)]
    [InlineData(OpportunityStage.Won, 100)]
    [InlineData(OpportunityStage.Lost, 0)]
    public void DefaultProbability_MatchesStage(OpportunityStage stage, int expected)
    {
        Assert.Equal(expected, Opportunity.DefaultProbability(stage));
    }
}

public class QuoteTests
{
    [Fact]
    public void ApplyTotals_CalculatesDiscountAndTax()
    {
        var quote = new Quote { TaxPercent = 10 };
        var items = new[]
        {
            new QuoteItem { Quantity = 1, UnitPrice = 48_000_000m },
            new QuoteItem { Quantity = 2, UnitPrice = 25_000_000m, DiscountPercent = 10 }
        };

        quote.ApplyTotals(items);

        Assert.Equal(93_000_000m, quote.SubTotal);
        Assert.Equal(9_300_000m, quote.TaxAmount);
        Assert.Equal(102_300_000m, quote.Total);
        Assert.False(quote.RequiresApproval);
    }

    [Fact]
    public void ApplyTotals_WithZeroTax_HasNoTaxAmount_AndFlagsHighDiscountForApproval()
    {
        var quote = new Quote { TaxPercent = 0 };
        var items = new[] { new QuoteItem { Quantity = 3, UnitPrice = 10_000_000m, DiscountPercent = 20 } };

        quote.ApplyTotals(items);

        Assert.Equal(24_000_000m, quote.SubTotal);
        Assert.Equal(0m, quote.TaxAmount);
        Assert.Equal(24_000_000m, quote.Total);
        Assert.True(quote.RequiresApproval);
        Assert.Equal(20m, quote.MaxDiscountPercent);
    }

    [Fact]
    public void ApplyTotals_WithNoItems_IsZero()
    {
        var quote = new Quote { TaxPercent = 10 };

        quote.ApplyTotals([]);

        Assert.Equal(0m, quote.SubTotal);
        Assert.Equal(0m, quote.TaxAmount);
        Assert.Equal(0m, quote.Total);
    }

    [Theory]
    [InlineData(QuoteStatus.Draft, QuoteStatus.Accepted)]
    [InlineData(QuoteStatus.Draft, QuoteStatus.Rejected)]
    [InlineData(QuoteStatus.PendingApproval, QuoteStatus.Sent)]
    [InlineData(QuoteStatus.PendingApproval, QuoteStatus.Accepted)]
    [InlineData(QuoteStatus.PendingApproval, QuoteStatus.Rejected)]
    [InlineData(QuoteStatus.Sent, QuoteStatus.Draft)]
    [InlineData(QuoteStatus.Sent, QuoteStatus.PendingApproval)]
    [InlineData(QuoteStatus.Accepted, QuoteStatus.Draft)]
    [InlineData(QuoteStatus.Accepted, QuoteStatus.Rejected)]
    [InlineData(QuoteStatus.Rejected, QuoteStatus.Sent)]
    [InlineData(QuoteStatus.Expired, QuoteStatus.Sent)]
    public void TransitionTo_InvalidTransitions_ThrowsDomainException(QuoteStatus from, QuoteStatus to)
    {
        var quote = new Quote { Status = from, RequiresApproval = true, ApprovalStatus = QuoteApprovalStatus.Pending };
        Assert.Throws<DomainException>(() => quote.TransitionTo(to, isManagerOrAdmin: true));
    }

    [Fact]
    public void TransitionTo_ValidLifecycle_WithApproval_Succeeds()
    {
        var quote = new Quote { TaxPercent = 10 };
        quote.ApplyTotals([new QuoteItem { Quantity = 1, UnitPrice = 100_000_000m, DiscountPercent = 30 }]);

        // Sales không thể gửi trực tiếp khi chưa duyệt
        Assert.Throws<DomainException>(() => quote.TransitionTo(QuoteStatus.Sent, isManagerOrAdmin: false));
        Assert.Throws<DomainException>(() => quote.TransitionTo(QuoteStatus.Accepted, isManagerOrAdmin: false));

        // Sales gửi duyệt → Manager phê duyệt → Sales gửi khách → Khách chấp nhận
        quote.TransitionTo(QuoteStatus.PendingApproval, isManagerOrAdmin: false);
        Assert.Equal(QuoteStatus.PendingApproval, quote.Status);
        Assert.Equal(QuoteApprovalStatus.Pending, quote.ApprovalStatus);

        quote.Approve("mgr-1", "Quản lý", "Đồng ý");
        Assert.Equal(QuoteStatus.Draft, quote.Status);
        Assert.Equal(QuoteApprovalStatus.Approved, quote.ApprovalStatus);

        quote.TransitionTo(QuoteStatus.Sent, isManagerOrAdmin: false);
        Assert.Equal(QuoteStatus.Sent, quote.Status);

        quote.TransitionTo(QuoteStatus.Accepted, isManagerOrAdmin: false);
        Assert.Equal(QuoteStatus.Accepted, quote.Status);
    }

    [Fact]
    public void RejectApproval_RequiresReason_AndReturnsToDraft()
    {
        var quote = new Quote { Status = QuoteStatus.PendingApproval, RequiresApproval = true, ApprovalStatus = QuoteApprovalStatus.Pending };

        Assert.Throws<DomainException>(() => quote.RejectApproval("mgr-1", "Quản lý", " "));

        quote.RejectApproval("mgr-1", "Quản lý", "Giảm CK xuống 10%");
        Assert.Equal(QuoteStatus.Draft, quote.Status);
        Assert.Equal(QuoteApprovalStatus.Rejected, quote.ApprovalStatus);
        Assert.Equal("Giảm CK xuống 10%", quote.ApprovalNote);
    }
}

public class ContractTests
{
    [Theory]
    [InlineData(ContractStatus.Draft, ContractStatus.PendingSignature)]
    [InlineData(ContractStatus.Draft, ContractStatus.Active)]
    [InlineData(ContractStatus.Draft, ContractStatus.Terminated)]
    [InlineData(ContractStatus.PendingSignature, ContractStatus.Draft)]
    [InlineData(ContractStatus.PendingSignature, ContractStatus.Active)]
    [InlineData(ContractStatus.PendingSignature, ContractStatus.Terminated)]
    [InlineData(ContractStatus.Active, ContractStatus.Completed)]
    [InlineData(ContractStatus.Active, ContractStatus.Terminated)]
    public void TransitionTo_ValidTransitions_Succeed(ContractStatus from, ContractStatus to)
    {
        var contract = new Contract { Status = from };
        contract.TransitionTo(to);
        Assert.Equal(to, contract.Status);
        if (to == ContractStatus.Active) Assert.NotNull(contract.SignedDate);
    }

    [Theory]
    [InlineData(ContractStatus.Draft, ContractStatus.Completed)]
    [InlineData(ContractStatus.PendingSignature, ContractStatus.Completed)]
    [InlineData(ContractStatus.Active, ContractStatus.Draft)]
    [InlineData(ContractStatus.Active, ContractStatus.PendingSignature)]
    [InlineData(ContractStatus.Completed, ContractStatus.Active)]
    [InlineData(ContractStatus.Completed, ContractStatus.Draft)]
    [InlineData(ContractStatus.Terminated, ContractStatus.Active)]
    [InlineData(ContractStatus.Terminated, ContractStatus.Draft)]
    public void TransitionTo_InvalidTransitions_ThrowsDomainException(ContractStatus from, ContractStatus to)
    {
        var contract = new Contract { Status = from };
        Assert.Throws<DomainException>(() => contract.TransitionTo(to));
    }

    [Fact]
    public void ContractPayment_MarkPaid_BlocksCancelledPayment()
    {
        var p = new ContractPayment { Status = PaymentStatus.Cancelled, Amount = 1_000_000m };
        Assert.Throws<DomainException>(() => p.MarkPaid());
    }
}

public class ActivityTests
{
    [Fact]
    public void Complete_SetsStatusAndTimestamp()
    {
        var activity = new Activity();

        activity.Complete();

        Assert.Equal(ActivityStatus.Completed, activity.Status);
        Assert.NotNull(activity.CompletedAt);
    }
}

public class CommonUtilityTests
{
    [Fact]
    public void CodeGenerator_GeneratesPrefixedUniqueCodes()
    {
        var c1 = CodeGenerator.New("KH");
        var c2 = CodeGenerator.New("KH");

        Assert.StartsWith("KH-", c1);
        Assert.NotEqual(c1, c2);
    }

    [Theory]
    [InlineData(0, 15, 0)]
    [InlineData(1, 15, 1)]
    [InlineData(15, 15, 1)]
    [InlineData(16, 15, 2)]
    [InlineData(10, 0, 0)]
    public void PagedResult_ComputesTotalPages(int totalCount, int pageSize, int expectedPages)
    {
        var result = new PagedResult<int>([], 1, pageSize, totalCount);
        Assert.Equal(expectedPages, result.TotalPages);
    }

    [Fact]
    public void BusinessTime_FormatsVietnamDate_WithoutShiftingBackADay()
    {
        // 00:00 31/12/2026 giờ Việt Nam (+07:00) tương ứng 17:00 30/12/2026 UTC
        var midnightVnInUtc = new DateTime(2026, 12, 30, 17, 0, 0, DateTimeKind.Utc);
        Assert.Equal("31/12/2026", BusinessTime.FormatDate(midnightVnInUtc));
        Assert.Equal("2026-12-31", BusinessTime.FormatIsoDate(midnightVnInUtc));

        // Dữ liệu lưu 00:00 UTC vẫn giữ đúng ngày 31/12/2026 (07:00 giờ VN)
        var midnightUtc = new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc);
        Assert.Equal("31/12/2026", BusinessTime.FormatDate(midnightUtc));
    }

    [Fact]
    public void BusinessTime_MonthBoundaries_AlignWithVietnamTimezone()
    {
        Assert.Equal(new DateTime(2026, 4, 30, 17, 0, 0, DateTimeKind.Utc), BusinessTime.StartOfMonthUtc(2026, 5));
        Assert.Equal(new DateTime(2026, 5, 31, 17, 0, 0, DateTimeKind.Utc), BusinessTime.StartOfNextMonthUtc(2026, 5));

        // 02:00 sáng ngày 01/05/2026 giờ Việt Nam = 19:00 ngày 30/04/2026 UTC → phải thuộc tháng 5
        var dealClosedEarlyMayVn = new DateTime(2026, 4, 30, 19, 0, 0, DateTimeKind.Utc);
        var vn = BusinessTime.ToVietnamTime(dealClosedEarlyMayVn);
        Assert.Equal(2026, vn.Year);
        Assert.Equal(5, vn.Month);
        Assert.True(dealClosedEarlyMayVn >= BusinessTime.StartOfMonthUtc(2026, 5));
        Assert.True(dealClosedEarlyMayVn < BusinessTime.StartOfNextMonthUtc(2026, 5));
    }

    [Fact]
    public void CodeGenerator_Uses8HexCharactersToAvoidBatchCollisions()
    {
        var code = CodeGenerator.New("KH");
        var parts = code.Split('-');
        Assert.Equal(3, parts.Length);
        Assert.Equal(8, parts[2].Length);
    }

    [Fact]
    public void Quote_EffectiveDiscount_DetectsLoweredUnitPriceBelowCatalog()
    {
        var productId = Guid.NewGuid();
        var quote = new Quote { TaxPercent = 10 };
        var catalog = new Dictionary<Guid, decimal> { [productId] = 100_000_000m };

        quote.ApplyTotals(
            [new QuoteItem { ProductId = productId, Quantity = 1, UnitPrice = 75_000_000m, DiscountPercent = 0m }],
            discountThreshold: 15m,
            amountThreshold: 500_000_000m,
            catalogPrices: catalog);

        Assert.Equal(25m, quote.MaxDiscountPercent);
        Assert.True(quote.RequiresApproval);
    }

    [Fact]
    public void VietnameseText_Normalize_StripsDiacriticsAndLetterD()
    {
        Assert.Equal("nguyen van dat - da nang", VietnameseText.Normalize("  Nguyễn   Văn Đạt - Đà Nẵng  "));
        Assert.Equal("cong ty dien tu", VietnameseText.Normalize("Công ty Điện tử"));
    }

    [Fact]
    public void BusinessTime_MoneyInWords_ReadsVietnameseAmounts()
    {
        Assert.Equal("Không đồng", BusinessTime.MoneyInWords(0));
        Assert.Equal("Mười lăm triệu năm trăm nghìn đồng", BusinessTime.MoneyInWords(15_500_000m));
        Assert.Equal("Âm năm trăm nghìn đồng", BusinessTime.MoneyInWords(-500_000m));
    }

    [Fact]
    public void CustomerExcelHelper_RoundTripsSampleXlsx()
    {
        var bytes = NovaCRM.Application.Features.Customers.CustomerExcelHelper.BuildSampleXlsx();
        using var ms = new MemoryStream(bytes);
        var parsed = NovaCRM.Application.Features.Customers.CustomerExcelHelper.ParseXlsx(ms);

        Assert.Equal(2, parsed.Count);
        Assert.Equal("Công ty TNHH Ánh Dương", parsed[0].Name);
        Assert.Equal("Đà Nẵng", parsed[0].City);
        Assert.Equal("Nguyễn Minh Khôi", parsed[1].Name);
        Assert.Equal(CustomerType.Individual, parsed[1].Type);
    }
}
