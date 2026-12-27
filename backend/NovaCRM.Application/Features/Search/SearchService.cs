using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Search;

public record SearchHitDto(string Type, Guid Id, string Code, string Title, string? Subtitle, string Route);

public interface ISearchService
{
    Task<IReadOnlyList<SearchHitDto>> SearchAsync(string query, CancellationToken ct = default);
}

public class SearchService(IApplicationDbContext db, ICurrentUser user) : ISearchService
{
    public async Task<IReadOnlyList<SearchHitDto>> SearchAsync(string query, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(query) || query.Trim().Length < 2) return [];
        var s = query.Trim();
        var norm = VietnameseText.Normalize(s);
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        var hits = new List<SearchHitDto>();

        var customers = await db.Customers
            .Where(c => (all || c.OwnerId == emp) && c.SearchText.Contains(norm))
            .OrderBy(c => c.Name).Take(5)
            .Select(c => new { c.Id, c.Code, c.Name, Subtitle = c.Email ?? c.Phone })
            .ToListAsync(ct);
        hits.AddRange(customers.Select(c => new SearchHitDto("Customer", c.Id, c.Code, c.Name, c.Subtitle, $"/customers?open={c.Id}")));

        var opps = await db.Opportunities
            .Where(o => (all || o.OwnerId == emp) && (o.SearchText.Contains(norm) || o.Customer.SearchText.Contains(norm)))
            .OrderByDescending(o => o.CreatedAt).Take(5)
            .Select(o => new { o.Id, o.Code, o.Title, CustomerName = o.Customer.Name })
            .ToListAsync(ct);
        hits.AddRange(opps.Select(o => new SearchHitDto("Opportunity", o.Id, o.Code, o.Title, o.CustomerName, $"/pipeline?open={o.Id}")));

        var quotes = await db.Quotes
            .Where(q => (all || q.Customer.OwnerId == emp) && (q.Code.Contains(s) || q.Customer.SearchText.Contains(norm)))
            .OrderByDescending(q => q.CreatedAt).Take(4)
            .Select(q => new { q.Id, q.Code, CustomerName = q.Customer.Name })
            .ToListAsync(ct);
        hits.AddRange(quotes.Select(q => new SearchHitDto("Quote", q.Id, q.Code, $"Báo giá {q.Code}", q.CustomerName, $"/quotes?open={q.Id}")));

        var contracts = await db.Contracts
            .Where(c => (all || c.Customer.OwnerId == emp) && (c.SearchText.Contains(norm) || c.Customer.SearchText.Contains(norm)))
            .OrderByDescending(c => c.CreatedAt).Take(4)
            .Select(c => new { c.Id, c.Code, c.Title, CustomerName = c.Customer.Name })
            .ToListAsync(ct);
        hits.AddRange(contracts.Select(c => new SearchHitDto("Contract", c.Id, c.Code, c.Title, c.CustomerName, $"/contracts?open={c.Id}")));

        var products = await db.Products
            .Where(p => p.SearchText.Contains(norm))
            .OrderBy(p => p.Name).Take(4)
            .Select(p => new { p.Id, p.Code, p.Name, p.Unit })
            .ToListAsync(ct);
        hits.AddRange(products.Select(p => new SearchHitDto("Product", p.Id, p.Code, p.Name, p.Unit, $"/products?open={p.Id}")));

        return hits;
    }
}
