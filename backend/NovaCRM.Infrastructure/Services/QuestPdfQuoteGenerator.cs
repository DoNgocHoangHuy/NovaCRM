using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Application.Features.Quotes;
using NovaCRM.Domain.Enums;
using QuestPDF.Drawing;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace NovaCRM.Infrastructure.Services;

public class QuestPdfQuoteGenerator : IQuotePdfGenerator
{
    static QuestPdfQuoteGenerator()
    {
        QuestPDF.Settings.License = LicenseType.Community;

        var asm = typeof(QuestPdfQuoteGenerator).Assembly;
        foreach (var name in asm.GetManifestResourceNames().Where(n => n.EndsWith(".ttf", StringComparison.OrdinalIgnoreCase)))
        {
            using var stream = asm.GetManifestResourceStream(name);
            if (stream is not null)
                FontManager.RegisterFontFromStream(stream);
        }
    }

    private const string Teal = "#0f766e";
    private const string TealSoft = "#f0fdfa";
    private const string SlateText = "#0f172a";
    private const string SlateMuted = "#475569";
    private const string BorderColor = "#e2e8f0";

    private static string StatusLabel(QuoteStatus s) => s switch
    {
        QuoteStatus.Draft => "Nháp",
        QuoteStatus.PendingApproval => "Chờ duyệt",
        QuoteStatus.Sent => "Đã gửi",
        QuoteStatus.Accepted => "Đã chấp nhận",
        QuoteStatus.Rejected => "Từ chối",
        QuoteStatus.Expired => "Hết hạn",
        _ => s.ToString()
    };

    public byte[] Generate(QuoteDetail q)
    {
        var baseStyle = TextStyle.Default
            .FontFamily("Be Vietnam Pro")
            .FontSize(10)
            .FontColor(SlateText);

        var doc = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(36);
                page.DefaultTextStyle(baseStyle);

                page.Header().BorderBottom(2).BorderColor(Teal).PaddingBottom(12).Row(row =>
                {
                    row.RelativeItem().Column(col =>
                    {
                        col.Item().Text("CÔNG TY GIẢI PHÁP CÔNG NGHỆ NOVACRM")
                            .FontSize(14).Bold().FontColor(Teal);
                        col.Item().Text("Địa chỉ: TP. Đà Nẵng, Việt Nam").FontSize(9).FontColor(SlateMuted);
                        col.Item().Text("Email: contact@novacrm.local, Hotline: 1900 8888").FontSize(9).FontColor(SlateMuted);
                    });
                    row.ConstantItem(175).AlignRight().Column(col =>
                    {
                        col.Item().AlignRight().Text("BẢNG BÁO GIÁ").FontSize(16).Bold();
                        col.Item().AlignRight().Text($"Số: {q.Code}").FontSize(9.5f).SemiBold();
                        col.Item().AlignRight().Text($"Trạng thái: {StatusLabel(q.Status)}").FontSize(9).FontColor(SlateMuted);
                    });
                });

                page.Content().PaddingTop(16).Column(col =>
                {
                    col.Spacing(14);

                    // Thông tin khách hàng & hiệu lực
                    col.Item().Background("#f8fafc").Border(1).BorderColor(BorderColor).Padding(12).Table(t =>
                    {
                        t.ColumnsDefinition(c =>
                        {
                            c.RelativeColumn();
                            c.RelativeColumn();
                        });

                        void InfoCell(string label, string val)
                        {
                            t.Cell().PaddingBottom(6).Column(c =>
                            {
                                c.Item().Text(label.ToUpperInvariant()).FontSize(8).SemiBold().FontColor(SlateMuted);
                                c.Item().Text(val).FontSize(10).SemiBold();
                            });
                        }

                        InfoCell("Kính gửi khách hàng", q.CustomerName);
                        InfoCell("Ngày lập báo giá", BusinessTime.FormatDate(q.IssueDate));
                        InfoCell("Hiệu lực đến ngày", BusinessTime.FormatDate(q.ValidUntil));
                        InfoCell("Thuế suất VAT", BusinessTime.FormatPercent(q.TaxPercent));
                    });

                    // Bảng chi tiết dòng hàng
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(c =>
                        {
                            c.ConstantColumn(32);
                            c.RelativeColumn(4);
                            c.ConstantColumn(48);
                            c.ConstantColumn(96);
                            c.ConstantColumn(48);
                            c.ConstantColumn(105);
                        });

                        static IContainer HeaderCell(IContainer cell) =>
                            cell.Background(TealSoft).Border(1).BorderColor("#ccfbf1").PaddingVertical(7).PaddingHorizontal(6);

                        static IContainer BodyCell(IContainer cell) =>
                            cell.Border(1).BorderColor(BorderColor).PaddingVertical(6).PaddingHorizontal(6);

                        table.Header(h =>
                        {
                            h.Cell().Element(HeaderCell).AlignCenter().Text("STT").FontSize(9).Bold();
                            h.Cell().Element(HeaderCell).Text("TÊN HÀNG HOÁ / DỊCH VỤ").FontSize(9).Bold();
                            h.Cell().Element(HeaderCell).AlignRight().Text("SL").FontSize(9).Bold();
                            h.Cell().Element(HeaderCell).AlignRight().Text("ĐƠN GIÁ").FontSize(9).Bold();
                            h.Cell().Element(HeaderCell).AlignRight().Text("CK").FontSize(9).Bold();
                            h.Cell().Element(HeaderCell).AlignRight().Text("THÀNH TIỀN").FontSize(9).Bold();
                        });

                        for (var i = 0; i < q.Items.Count; i++)
                        {
                            var it = q.Items[i];
                            table.Cell().Element(BodyCell).AlignCenter().Text((i + 1).ToString());
                            table.Cell().Element(BodyCell).Text(it.Description);
                            table.Cell().Element(BodyCell).AlignRight().Text(BusinessTime.FormatNumber(it.Quantity));
                            table.Cell().Element(BodyCell).AlignRight().Text(BusinessTime.FormatMoney(it.UnitPrice));
                            table.Cell().Element(BodyCell).AlignRight().Text(BusinessTime.FormatPercent(it.DiscountPercent));
                            table.Cell().Element(BodyCell).AlignRight().Text(BusinessTime.FormatMoney(it.LineTotal)).SemiBold();
                        }
                    });

                    // Tổng kết tiền
                    col.Item().AlignRight().Width(240).Column(tot =>
                    {
                        tot.Spacing(4);
                        tot.Item().Row(r =>
                        {
                            r.RelativeItem().Text("Tạm tính:").FontColor(SlateMuted);
                            r.ConstantItem(120).AlignRight().Text(BusinessTime.FormatMoney(q.SubTotal));
                        });
                        tot.Item().Row(r =>
                        {
                            r.RelativeItem().Text($"Thuế VAT ({BusinessTime.FormatPercent(q.TaxPercent)}):").FontColor(SlateMuted);
                            r.ConstantItem(120).AlignRight().Text(BusinessTime.FormatMoney(q.TaxAmount));
                        });
                        tot.Item().BorderTop(1.5f).BorderColor(Teal).PaddingTop(6).Row(r =>
                        {
                            r.RelativeItem().Text("TỔNG CỘNG:").FontSize(12).Bold().FontColor(Teal);
                            r.ConstantItem(130).AlignRight().Text(BusinessTime.FormatMoney(q.Total)).FontSize(12).Bold().FontColor(Teal);
                        });
                    });

                    col.Item().Text(t =>
                    {
                        t.Span("Bằng chữ: ").SemiBold();
                        t.Span($"{BusinessTime.MoneyInWords(q.Total)}.").Italic().FontColor(SlateMuted);
                    });

                    if (!string.IsNullOrWhiteSpace(q.Notes))
                    {
                        col.Item().Background("#f8fafc").BorderLeft(3).BorderColor(Teal).Padding(10).Column(n =>
                        {
                            n.Item().Text("Ghi chú:").SemiBold();
                            n.Item().Text(q.Notes);
                        });
                    }

                    // Chữ ký
                    col.Item().PaddingTop(24).Row(r =>
                    {
                        r.RelativeItem().AlignCenter().Column(c =>
                        {
                            c.Item().AlignCenter().Text("ĐẠI DIỆN KHÁCH HÀNG").Bold();
                            c.Item().AlignCenter().Text("(Ký, ghi rõ họ tên & đóng dấu)").FontSize(8.5f).FontColor(SlateMuted);
                        });
                        r.RelativeItem().AlignCenter().Column(c =>
                        {
                            c.Item().AlignCenter().Text("ĐẠI DIỆN NOVACRM").Bold();
                            c.Item().AlignCenter().Text("(Ký, ghi rõ họ tên & đóng dấu)").FontSize(8.5f).FontColor(SlateMuted);
                        });
                    });
                });

                page.Footer().AlignCenter().Text(t =>
                {
                    t.DefaultTextStyle(s => s.FontSize(8.5f).FontColor(SlateMuted));
                    t.Span($"NovaCRM — Báo giá {q.Code} | Trang ");
                    t.CurrentPageNumber();
                    t.Span(" / ");
                    t.TotalPages();
                });
            });
        });

        return doc.GeneratePdf();
    }
}
