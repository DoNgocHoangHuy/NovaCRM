using System.IO.Compression;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Enums;

namespace NovaCRM.Application.Features.Customers;

/// <summary>
/// Đọc và tạo file Excel (.xlsx / OOXML) thuần bằng thư viện chuẩn .NET (không phụ thuộc thư viện ngoài, chống XXE &amp; Zip Bomb).
/// </summary>
public static class CustomerExcelHelper
{
    private const long MaxUncompressedXmlBytes = 15L * 1024 * 1024;
    private const int MaxRows = 500;

    private static readonly XNamespace MainNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static readonly XNamespace RelNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static readonly XNamespace PkgRelNs = "http://schemas.openxmlformats.org/package/2006/relationships";

    public static List<CustomerRequest> ParseXlsx(Stream stream)
    {
        if (stream.CanSeek) stream.Position = 0;

        ZipArchive archive;
        try
        {
            archive = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true);
        }
        catch (InvalidDataException)
        {
            throw new DomainException("File Excel (.xlsx) không hợp lệ hoặc bị hỏng.");
        }

        using (archive)
        {
            long totalRead = 0;

            // 1. Đọc sharedStrings (nếu có)
            var sharedStrings = new List<string>();
            var sstEntry = FindEntry(archive, "xl/sharedStrings.xml");
            if (sstEntry is not null)
            {
                var sstDoc = LoadXml(sstEntry, ref totalRead);
                foreach (var si in sstDoc.Descendants(MainNs + "si"))
                {
                    var text = string.Concat(si.Descendants(MainNs + "t").Select(t => t.Value));
                    sharedStrings.Add(text);
                }
            }

            // 2. Xác định đường dẫn sheet đầu tiên
            var sheetPath = ResolveFirstSheetPath(archive, ref totalRead);
            var sheetEntry = FindEntry(archive, sheetPath)
                ?? throw new DomainException("File Excel không có trang tính (worksheet) hợp lệ.");

            var sheetDoc = LoadXml(sheetEntry, ref totalRead);
            var rawRows = new List<List<string>>();

            foreach (var rowEl in sheetDoc.Descendants(MainNs + "sheetData").Elements(MainNs + "row"))
            {
                var rowValues = new List<string>();
                var nextCol = 0;

                foreach (var cell in rowEl.Elements(MainNs + "c"))
                {
                    var refAttr = cell.Attribute("r")?.Value;
                    var colIdx = string.IsNullOrEmpty(refAttr) ? nextCol : ParseColumnIndex(refAttr);
                    while (rowValues.Count <= colIdx) rowValues.Add(string.Empty);

                    rowValues[colIdx] = ReadCellValue(cell, sharedStrings).Trim();
                    nextCol = colIdx + 1;
                }

                if (rowValues.Any(v => v.Length > 0))
                    rawRows.Add(rowValues);

                if (rawRows.Count > MaxRows + 1)
                    throw new DomainException($"File Excel vượt quá giới hạn tối đa {MaxRows} dòng dữ liệu mỗi lần nhập.");
            }

            if (rawRows.Count < 2)
                throw new DomainException("File Excel cần có dòng tiêu đề và ít nhất 1 dòng dữ liệu.");

            var headers = rawRows[0]
                .Select(h => VietnameseText.Normalize(h).Replace(" ", ""))
                .ToList();

            int FindCol(params string[] names) => headers.FindIndex(h => names.Contains(h));

            var iName = FindCol("name", "ten", "tenkhachhang", "khachhang");
            if (iName < 0)
                throw new DomainException("Không tìm thấy cột \"Name\" hoặc \"Tên khách hàng\" trong dòng tiêu đề Excel.");

            var iType = FindCol("type", "loai", "loaikhachhang");
            var iEmail = FindCol("email");
            var iPhone = FindCol("phone", "sdt", "sodienthoai", "dienthoai");
            var iTax = FindCol("taxcode", "masothue", "mst");
            var iInd = FindCol("industry", "nganh", "nganhnghe");
            var iCity = FindCol("city", "thanhpho", "tinh", "tinhthanh");
            var iSrc = FindCol("source", "nguon", "nguonkhachhang");
            var iSt = FindCol("status", "trangthai");
            var iAddr = FindCol("address", "diachi");
            var iWeb = FindCol("website", "web");
            var iNotes = FindCol("notes", "ghichu");

            static string? Get(List<string> r, int idx)
            {
                if (idx < 0 || idx >= r.Count) return null;
                var val = r[idx].Trim();
                return val.Length == 0 ? null : val;
            }

            var result = new List<CustomerRequest>(rawRows.Count - 1);
            for (var i = 1; i < rawRows.Count; i++)
            {
                var r = rawRows[i];
                result.Add(new CustomerRequest
                {
                    Name = Get(r, iName) ?? string.Empty,
                    Type = ParseCustomerType(Get(r, iType)),
                    Email = Get(r, iEmail),
                    Phone = Get(r, iPhone),
                    TaxCode = Get(r, iTax),
                    Industry = Get(r, iInd),
                    City = Get(r, iCity),
                    Source = ParseLeadSource(Get(r, iSrc)),
                    Status = ParseCustomerStatus(Get(r, iSt)),
                    Address = Get(r, iAddr),
                    Website = Get(r, iWeb),
                    Notes = Get(r, iNotes)
                });
            }

            return result;
        }
    }

    public static byte[] BuildSampleXlsx()
    {
        string[][] rows =
        [
            ["Name", "Type", "Email", "Phone", "TaxCode", "Industry", "City", "Source", "Status", "Address"],
            ["Công ty TNHH Ánh Dương", "Company", "contact@anhduong.vn", "0905123456", "0401999888", "Công nghệ", "Đà Nẵng", "Website", "Lead", "123 Nguyễn Văn Linh"],
            ["Nguyễn Minh Khôi", "Individual", "khoi.nm@gmail.com", "0912345678", "", "Bán lẻ", "Hà Nội", "Referral", "Prospect", "45 Cầu Giấy"]
        ];

        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            WriteTextEntry(zip, "[Content_Types].xml", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                  <Default Extension="xml" ContentType="application/xml"/>
                  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
                  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
                </Types>
                """);

            WriteTextEntry(zip, "_rels/.rels", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
                </Relationships>
                """);

            WriteTextEntry(zip, "xl/workbook.xml", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
                  <sheets>
                    <sheet name="KhachHang" sheetId="1" r:id="rId1"/>
                  </sheets>
                </workbook>
                """);

            WriteTextEntry(zip, "xl/_rels/workbook.xml.rels", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
                </Relationships>
                """);

            var sheetData = new XElement(MainNs + "sheetData");
            for (var rIdx = 0; rIdx < rows.Length; rIdx++)
            {
                var rowEl = new XElement(MainNs + "row", new XAttribute("r", rIdx + 1));
                for (var cIdx = 0; cIdx < rows[rIdx].Length; cIdx++)
                {
                    var cellRef = $"{ColumnLetter(cIdx)}{rIdx + 1}";
                    rowEl.Add(new XElement(
                        MainNs + "c",
                        new XAttribute("r", cellRef),
                        new XAttribute("t", "inlineStr"),
                        new XElement(MainNs + "is", new XElement(MainNs + "t", rows[rIdx][cIdx]))));
                }
                sheetData.Add(rowEl);
            }

            var sheetDoc = new XDocument(
                new XDeclaration("1.0", "UTF-8", "yes"),
                new XElement(MainNs + "worksheet", sheetData));
            WriteTextEntry(zip, "xl/worksheets/sheet1.xml", sheetDoc.ToString(SaveOptions.DisableFormatting));
        }

        return ms.ToArray();
    }

    private static string ResolveFirstSheetPath(ZipArchive archive, ref long totalRead)
    {
        var wbEntry = FindEntry(archive, "xl/workbook.xml");
        var relsEntry = FindEntry(archive, "xl/_rels/workbook.xml.rels");
        if (wbEntry is null || relsEntry is null)
            return "xl/worksheets/sheet1.xml";

        var wbDoc = LoadXml(wbEntry, ref totalRead);
        var firstRid = wbDoc.Descendants(MainNs + "sheet").FirstOrDefault()?.Attribute(RelNs + "id")?.Value;
        if (string.IsNullOrEmpty(firstRid))
            return "xl/worksheets/sheet1.xml";

        var relsDoc = LoadXml(relsEntry, ref totalRead);
        var target = relsDoc.Descendants(PkgRelNs + "Relationship")
            .FirstOrDefault(r => string.Equals(r.Attribute("Id")?.Value, firstRid, StringComparison.Ordinal))
            ?.Attribute("Target")?.Value;

        if (string.IsNullOrWhiteSpace(target))
            return "xl/worksheets/sheet1.xml";

        target = target.Replace('\\', '/').TrimStart('/');
        return target.StartsWith("xl/", StringComparison.OrdinalIgnoreCase) ? target : $"xl/{target}";
    }

    private static ZipArchiveEntry? FindEntry(ZipArchive archive, string path) =>
        archive.Entries.FirstOrDefault(e => string.Equals(e.FullName.Replace('\\', '/'), path, StringComparison.OrdinalIgnoreCase));

    private static XDocument LoadXml(ZipArchiveEntry entry, ref long totalRead)
    {
        using var src = entry.Open();
        using var ms = new MemoryStream();
        var buffer = new byte[8192];
        int n;
        while ((n = src.Read(buffer, 0, buffer.Length)) > 0)
        {
            totalRead += n;
            if (totalRead > MaxUncompressedXmlBytes)
                throw new DomainException("File Excel quá lớn sau khi giải nén.");
            ms.Write(buffer, 0, n);
        }
        ms.Position = 0;

        var settings = new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit,
            XmlResolver = null
        };
        using var reader = XmlReader.Create(ms, settings);
        return XDocument.Load(reader);
    }

    private static string ReadCellValue(XElement cell, List<string> sharedStrings)
    {
        var type = cell.Attribute("t")?.Value;
        if (type == "s")
        {
            var idxRaw = cell.Element(MainNs + "v")?.Value;
            return int.TryParse(idxRaw, out var idx) && idx >= 0 && idx < sharedStrings.Count
                ? sharedStrings[idx]
                : string.Empty;
        }
        if (type == "inlineStr")
            return string.Concat(cell.Descendants(MainNs + "t").Select(t => t.Value));
        if (type == "b")
            return cell.Element(MainNs + "v")?.Value == "1" ? "true" : "false";

        return cell.Element(MainNs + "v")?.Value ?? string.Empty;
    }

    private static int ParseColumnIndex(string cellRef)
    {
        var col = 0;
        foreach (var ch in cellRef)
        {
            if (ch is >= 'A' and <= 'Z') col = col * 26 + (ch - 'A' + 1);
            else if (ch is >= 'a' and <= 'z') col = col * 26 + (ch - 'a' + 1);
            else break;
        }
        return Math.Max(0, col - 1);
    }

    private static string ColumnLetter(int zeroBasedIndex)
    {
        var n = zeroBasedIndex + 1;
        var sb = new StringBuilder();
        while (n > 0)
        {
            n--;
            sb.Insert(0, (char)('A' + (n % 26)));
            n /= 26;
        }
        return sb.ToString();
    }

    private static void WriteTextEntry(ZipArchive zip, string path, string content)
    {
        var entry = zip.CreateEntry(path, CompressionLevel.Optimal);
        using var writer = new StreamWriter(entry.Open(), new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
        writer.Write(content.Trim());
    }

    private static CustomerType ParseCustomerType(string? raw)
    {
        if (Enum.TryParse<CustomerType>(raw, ignoreCase: true, out var parsed)) return parsed;
        var norm = VietnameseText.Normalize(raw);
        return norm is "ca nhan" or "canhan" ? CustomerType.Individual : CustomerType.Company;
    }

    private static LeadSource ParseLeadSource(string? raw) =>
        Enum.TryParse<LeadSource>(raw, ignoreCase: true, out var parsed) ? parsed : LeadSource.Other;

    private static CustomerStatus ParseCustomerStatus(string? raw) =>
        Enum.TryParse<CustomerStatus>(raw, ignoreCase: true, out var parsed) ? parsed : CustomerStatus.Lead;
}
