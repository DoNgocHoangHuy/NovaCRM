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
}
