using System.ComponentModel.DataAnnotations;
using NovaCRM.Application.Common;

namespace NovaCRM.Application.Features.Products;

public class ProductQuery : PageQuery
{
    public bool? IsActive { get; set; }
}

public class ProductRequest
{
    [Required, StringLength(50)] public string Code { get; set; } = string.Empty;
    [Required, StringLength(250)] public string Name { get; set; } = string.Empty;
    [StringLength(2000)] public string? Description { get; set; }
    [Required, StringLength(30)] public string Unit { get; set; } = "Cái";
    [Range(0, 1_000_000_000_000)] public decimal UnitPrice { get; set; }
    public bool IsActive { get; set; } = true;
    public string? RowVersion { get; set; }
}

public record ProductDto(Guid Id, string Code, string Name, string? Description, string Unit, decimal UnitPrice, bool IsActive, string? RowVersion = null);

public interface IProductService
{
    Task<PagedResult<ProductDto>> GetPagedAsync(ProductQuery query, CancellationToken ct = default);
    Task<ProductDto> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<ProductDto> CreateAsync(ProductRequest request, CancellationToken ct = default);
    Task<ProductDto> UpdateAsync(Guid id, ProductRequest request, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
    Task<BulkActionResult> BulkDeleteAsync(BulkIdsRequest request, CancellationToken ct = default);
}
