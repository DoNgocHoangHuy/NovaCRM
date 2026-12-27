using NovaCRM.Domain.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Domain.Entities;

/// <summary>Đợt thanh toán / công nợ gắn với hợp đồng (đặt cọc, nghiệm thu, thanh lý...).</summary>
public class ContractPayment : BaseEntity
{
    public Guid ContractId { get; set; }
    public Contract Contract { get; set; } = null!;

    public string Title { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public DateTime DueDate { get; set; }
    public DateTime? PaidDate { get; set; }
    public PaymentStatus Status { get; set; } = PaymentStatus.Pending;
    public string? InvoiceNumber { get; set; }
    public string? PaymentMethod { get; set; }
    public string? Notes { get; set; }

    public void MarkPaid(DateTime? paidDate = null, string? paymentMethod = null, string? invoiceNumber = null)
    {
        if (Status == PaymentStatus.Cancelled)
            throw new DomainException("Đợt thanh toán đã bị huỷ, không thể đánh dấu đã thu.");
        if (Status == PaymentStatus.Paid)
            throw new DomainException("Đợt thanh toán này đã được ghi nhận thu tiền trước đó.");
        Status = PaymentStatus.Paid;
        PaidDate = paidDate ?? DateTime.UtcNow;
        if (!string.IsNullOrWhiteSpace(paymentMethod)) PaymentMethod = paymentMethod.Trim();
        if (!string.IsNullOrWhiteSpace(invoiceNumber)) InvoiceNumber = invoiceNumber.Trim();
    }
}
