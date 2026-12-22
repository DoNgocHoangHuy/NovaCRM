using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.RecycleBin;

public class RecycleBinService(IApplicationDbContext db, IFileStorage storage) : IRecycleBinService
{
    public async Task<PagedResult<DeletedRecordDto>> GetDeletedAsync(RecycleBinQuery query, CancellationToken ct = default)
    {
        var typeFilter = string.IsNullOrWhiteSpace(query.EntityType) ? null : query.EntityType.Trim();
        var s = string.IsNullOrWhiteSpace(query.Search) ? null : query.Search.Trim();
        var page = Math.Max(1, query.Page);
        var pageSize = Math.Clamp(query.PageSize, 1, 100);
        var skip = (page - 1) * pageSize;

        // Khi lọc 1 loại cụ thể: phân trang thuần SQL (ORDER BY + Skip/Take trực tiếp trên DB).
        if (typeFilter is not null)
        {
            var single = QuerySingleTypeOrdered(typeFilter, s);
            return await single.ToPagedAsync(page, pageSize, ct);
        }

        // Khi xem tất cả loại: đếm CountAsync ở SQL và chỉ tải tối đa (skip + pageSize) bản ghi mới nhất mỗi bảng (bounded top-K).
        var types = new[] { "Customer", "Opportunity", "Quote", "Contract", "Activity", "Product", "Attachment" };
        var takePerType = skip + pageSize;
        var total = 0;
        var merged = new List<DeletedRecordDto>();

        foreach (var t in types)
        {
            var q = QuerySingleTypeOrdered(t, s);
            var cnt = await q.CountAsync(ct);
            total += cnt;
            if (cnt > 0)
            {
                var top = await q.Take(takePerType).ToListAsync(ct);
                merged.AddRange(top);
            }
        }

        var pageItems = merged
            .OrderByDescending(x => x.DeletedAt)
            .Skip(skip)
            .Take(pageSize)
            .ToList();

        return new PagedResult<DeletedRecordDto>(pageItems, page, pageSize, total);
    }

    private IQueryable<DeletedRecordDto> QuerySingleTypeOrdered(string entityType, string? s) =>
        entityType.ToLowerInvariant() switch
        {
            "customer" => db.Customers.IgnoreQueryFilters()
                .Where(x => x.IsDeleted && (s == null || x.Name.Contains(s) || x.Code.Contains(s)))
                .OrderByDescending(x => x.UpdatedAt ?? x.CreatedAt)
                .Select(x => new DeletedRecordDto(x.Id, "Customer", x.Code, x.Name, x.Email ?? x.Phone, x.UpdatedAt ?? x.CreatedAt)),
            "opportunity" => db.Opportunities.IgnoreQueryFilters()
                .Where(x => x.IsDeleted && (s == null || x.Title.Contains(s) || x.Code.Contains(s)))
                .OrderByDescending(x => x.UpdatedAt ?? x.CreatedAt)
                .Select(x => new DeletedRecordDto(x.Id, "Opportunity", x.Code, x.Title, x.Stage.ToString(), x.UpdatedAt ?? x.CreatedAt)),
            "quote" => db.Quotes.IgnoreQueryFilters()
                .Where(x => x.IsDeleted && (s == null || x.Code.Contains(s)))
                .OrderByDescending(x => x.UpdatedAt ?? x.CreatedAt)
                .Select(x => new DeletedRecordDto(x.Id, "Quote", x.Code, "Báo giá " + x.Code, x.Status.ToString(), x.UpdatedAt ?? x.CreatedAt)),
            "contract" => db.Contracts.IgnoreQueryFilters()
                .Where(x => x.IsDeleted && (s == null || x.Title.Contains(s) || x.Code.Contains(s)))
                .OrderByDescending(x => x.UpdatedAt ?? x.CreatedAt)
                .Select(x => new DeletedRecordDto(x.Id, "Contract", x.Code, x.Title, x.Status.ToString(), x.UpdatedAt ?? x.CreatedAt)),
            "activity" => db.Activities.IgnoreQueryFilters()
                .Where(x => x.IsDeleted && (s == null || x.Subject.Contains(s)))
                .OrderByDescending(x => x.UpdatedAt ?? x.CreatedAt)
                .Select(x => new DeletedRecordDto(x.Id, "Activity", null, x.Subject, x.Type.ToString(), x.UpdatedAt ?? x.CreatedAt)),
            "product" => db.Products.IgnoreQueryFilters()
                .Where(x => x.IsDeleted && (s == null || x.Name.Contains(s) || x.Code.Contains(s)))
                .OrderByDescending(x => x.UpdatedAt ?? x.CreatedAt)
                .Select(x => new DeletedRecordDto(x.Id, "Product", x.Code, x.Name, x.Unit, x.UpdatedAt ?? x.CreatedAt)),
            "attachment" => db.Attachments.IgnoreQueryFilters()
                .Where(x => x.IsDeleted && (s == null || x.FileName.Contains(s)))
                .OrderByDescending(x => x.UpdatedAt ?? x.CreatedAt)
                .Select(x => new DeletedRecordDto(x.Id, "Attachment", null, x.FileName, x.EntityType + " · " + x.UploadedByName, x.UpdatedAt ?? x.CreatedAt)),
            _ => throw new DomainException($"Loại bản ghi '{entityType}' không được hỗ trợ trong Thùng rác.")
        };

    public async Task RestoreAsync(string entityType, Guid id, CancellationToken ct = default)
    {
        var entity = await FindDeletedAsync(entityType, id, ct);

        // Kiểm tra trùng mã / email / MST và kiểm tra bản ghi cha chưa bị xoá mềm trước khi khôi phục
        switch (entity)
        {
            case NovaCRM.Domain.Entities.Customer c:
                if (await db.Customers.AnyAsync(x => x.Code == c.Code, ct))
                    throw new ConflictException($"Mã khách hàng '{c.Code}' đang tồn tại ở một bản ghi khác.");
                if (c.Email is not null && await db.Customers.AnyAsync(x => x.Email == c.Email, ct))
                    throw new ConflictException($"Email '{c.Email}' đang được dùng bởi khách hàng khác.");
                if (c.TaxCode is not null && await db.Customers.AnyAsync(x => x.TaxCode == c.TaxCode, ct))
                    throw new ConflictException($"Mã số thuế '{c.TaxCode}' đang được dùng bởi khách hàng khác.");
                break;

            case NovaCRM.Domain.Entities.Product p:
                if (await db.Products.AnyAsync(x => x.Code == p.Code, ct))
                    throw new ConflictException($"Mã sản phẩm '{p.Code}' đang tồn tại ở một bản ghi khác.");
                break;

            case NovaCRM.Domain.Entities.Opportunity o:
                if (!await db.Customers.AnyAsync(x => x.Id == o.CustomerId, ct))
                    throw new ConflictException("Khách hàng cha của cơ hội này đang ở trong Thùng rác. Hãy khôi phục khách hàng trước.");
                if (await db.Opportunities.AnyAsync(x => x.Code == o.Code, ct))
                    throw new ConflictException($"Mã cơ hội '{o.Code}' đang tồn tại ở một bản ghi khác.");
                break;

            case NovaCRM.Domain.Entities.Quote q:
                if (!await db.Customers.AnyAsync(x => x.Id == q.CustomerId, ct))
                    throw new ConflictException("Khách hàng cha của báo giá này đang ở trong Thùng rác. Hãy khôi phục khách hàng trước.");
                if (q.OpportunityId is { } qOppId && !await db.Opportunities.AnyAsync(x => x.Id == qOppId, ct))
                    throw new ConflictException("Cơ hội liên kết của báo giá này đang ở trong Thùng rác. Hãy khôi phục cơ hội trước.");
                if (await db.Quotes.AnyAsync(x => x.Code == q.Code, ct))
                    throw new ConflictException($"Mã báo giá '{q.Code}' đang tồn tại ở một bản ghi khác.");
                break;

            case NovaCRM.Domain.Entities.Contract con:
                if (!await db.Customers.AnyAsync(x => x.Id == con.CustomerId, ct))
                    throw new ConflictException("Khách hàng cha của hợp đồng này đang ở trong Thùng rác. Hãy khôi phục khách hàng trước.");
                if (con.QuoteId is { } qId && await db.Contracts.AnyAsync(x => x.QuoteId == qId, ct))
                    throw new ConflictException("Báo giá liên kết đã có hợp đồng khác đang hoạt động.");
                if (await db.Contracts.AnyAsync(x => x.Code == con.Code, ct))
                    throw new ConflictException($"Mã hợp đồng '{con.Code}' đang tồn tại ở một bản ghi khác.");
                break;

            case NovaCRM.Domain.Entities.Activity act:
                if (act.CustomerId is { } actCid && !await db.Customers.AnyAsync(x => x.Id == actCid, ct))
                    throw new ConflictException("Khách hàng liên kết đang ở trong Thùng rác. Hãy khôi phục khách hàng trước.");
                break;
        }

        entity.IsDeleted = false;
        await db.SaveChangesAsync(ct);
    }

    public async Task PurgeAsync(string entityType, Guid id, CancellationToken ct = default)
    {
        var entity = await FindDeletedAsync(entityType, id, ct);
        if (entity is NovaCRM.Domain.Entities.Attachment att)
            await storage.DeleteAsync(att.StoredFileName, ct);

        db.HardRemove(entity);
        await db.SaveChangesAsync(ct);
    }

    private async Task<BaseEntity> FindDeletedAsync(string entityType, Guid id, CancellationToken ct)
    {
        BaseEntity? entity = entityType.Trim().ToLowerInvariant() switch
        {
            "customer" => await db.Customers.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Id == id && x.IsDeleted, ct),
            "opportunity" => await db.Opportunities.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Id == id && x.IsDeleted, ct),
            "quote" => await db.Quotes.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Id == id && x.IsDeleted, ct),
            "contract" => await db.Contracts.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Id == id && x.IsDeleted, ct),
            "activity" => await db.Activities.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Id == id && x.IsDeleted, ct),
            "product" => await db.Products.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Id == id && x.IsDeleted, ct),
            "attachment" => await db.Attachments.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Id == id && x.IsDeleted, ct),
            _ => throw new DomainException($"Loại bản ghi '{entityType}' không được hỗ trợ trong Thùng rác.")
        };

        return entity ?? throw new NotFoundException($"bản ghi đã xoá ({entityType})", id);
    }
}
