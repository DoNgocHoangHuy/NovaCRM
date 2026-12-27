using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Products;

public class ProductService(IApplicationDbContext db) : IProductService
{
    public async Task<PagedResult<ProductDto>> GetPagedAsync(ProductQuery query, CancellationToken ct = default)
    {
        var q = db.Products.AsQueryable();
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var norm = VietnameseText.Normalize(query.Search);
            q = q.Where(p => p.SearchText.Contains(norm));
        }
        if (query.IsActive is { } active) q = q.Where(p => p.IsActive == active);

        var ordered = (query.SortBy?.ToLowerInvariant()) switch
        {
            "code" => query.IsAsc ? q.OrderBy(p => p.Code) : q.OrderByDescending(p => p.Code),
            "unitprice" => query.IsAsc ? q.OrderBy(p => p.UnitPrice) : q.OrderByDescending(p => p.UnitPrice),
            "isactive" => query.IsAsc ? q.OrderBy(p => p.IsActive) : q.OrderByDescending(p => p.IsActive),
            _ => query.IsAsc ? q.OrderBy(p => p.Name) : q.OrderByDescending(p => p.Name)
        };

        var paged = await ordered.ToPagedAsync(query.Page, query.PageSize, ct);
        return new PagedResult<ProductDto>(paged.Items.Select(ToDto).ToList(), paged.Page, paged.PageSize, paged.TotalCount);
    }

    public async Task<ProductDto> GetByIdAsync(Guid id, CancellationToken ct = default) =>
        ToDto(await db.Products.FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("sản phẩm", id));

    public async Task<ProductDto> CreateAsync(ProductRequest request, CancellationToken ct = default)
    {
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.Products.AnyAsync(p => p.Code == code, ct))
            throw new ConflictException($"Mã sản phẩm '{code}' đã tồn tại.");

        var product = new Product { Code = code };
        Apply(product, request);
        db.Products.Add(product);
        await db.SaveChangesAsync(ct);
        return ToDto(product);
    }

    public async Task<ProductDto> UpdateAsync(Guid id, ProductRequest request, CancellationToken ct = default)
    {
        var product = await db.Products.FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("sản phẩm", id);

        db.SetOriginalRowVersion(product, request.RowVersion);
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.Products.AnyAsync(p => p.Code == code && p.Id != id, ct))
            throw new ConflictException($"Mã sản phẩm '{code}' đã tồn tại.");

        product.Code = code;
        Apply(product, request);
        await db.SaveChangesAsync(ct);
        return ToDto(product);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var product = await db.Products.FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("sản phẩm", id);
        db.Products.Remove(product);
        await db.SaveChangesAsync(ct);
    }

    public async Task<BulkActionResult> BulkDeleteAsync(BulkIdsRequest request, CancellationToken ct = default)
    {
        var ids = request.Ids.Distinct().ToList();
        var items = await db.Products.Where(p => ids.Contains(p.Id)).ToListAsync(ct);
        db.Products.RemoveRange(items);
        if (items.Count > 0) await db.SaveChangesAsync(ct);
        return new BulkActionResult(items.Count, ids.Count - items.Count, []);
    }

    private static void Apply(Product p, ProductRequest r)
    {
        p.Name = r.Name.Trim();
        p.Description = string.IsNullOrWhiteSpace(r.Description) ? null : r.Description.Trim();
        p.Unit = r.Unit.Trim();
        p.UnitPrice = r.UnitPrice;
        p.IsActive = r.IsActive;
    }

    private static ProductDto ToDto(Product p) => new(
        p.Id, p.Code, p.Name, p.Description, p.Unit, p.UnitPrice, p.IsActive, p.RowVersion.ToRowVersionString());
}
