using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Notes;

public class NoteService(
    IApplicationDbContext db,
    ICurrentUser user,
    IIdentityUserService identityUsers,
    IRealtimeNotifier? realtime = null) : INoteService
{
    private static readonly HashSet<string> AllowedEntityTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "Customer", "Opportunity", "Contract", "Quote"
    };

    public async Task<IReadOnlyList<NoteDto>> ListAsync(string entityType, Guid entityId, CancellationToken ct = default)
    {
        var type = NormalizeType(entityType);
        await EnsureEntityAccessibleAsync(type, entityId, ct);

        var items = await db.EntityNotes
            .Where(n => n.EntityType == type && n.EntityId == entityId)
            .OrderByDescending(n => n.IsPinned)
            .ThenByDescending(n => n.CreatedAt)
            .ToListAsync(ct);

        return items.Select(ToDto).ToList();
    }

    public async Task<NoteDto> CreateAsync(CreateNoteRequest request, CancellationToken ct = default)
    {
        var type = NormalizeType(request.EntityType);
        var ownerEmployeeId = await EnsureEntityAccessibleAsync(type, request.EntityId, ct);

        var requestedMentionIds = request.MentionedEmployeeIds?.Distinct().Take(50).ToList() ?? [];
        var validMentionEmployees = requestedMentionIds.Count == 0
            ? []
            : await db.Employees
                .Where(e => requestedMentionIds.Contains(e.Id) && e.IsActive)
                .Select(e => new { e.Id, e.UserId })
                .ToListAsync(ct);

        // Chỉ giữ các @mention là Quản trị/Quản lý hoặc người phụ trách bản ghi để tránh rò rỉ dữ liệu xuyên quyền RBAC
        var roleMap = await identityUsers.GetRolesByUserIdsAsync(
            validMentionEmployees.Where(e => e.UserId != null).Select(e => e.UserId!), ct);
        var allowedMentions = validMentionEmployees
            .Where(e =>
            {
                if (e.Id == ownerEmployeeId) return true;
                if (e.UserId is null) return false;
                var roles = roleMap.GetValueOrDefault(e.UserId, []);
                return roles.Contains(Roles.Admin) || roles.Contains(Roles.Manager);
            })
            .ToList();

        var mentionedIds = allowedMentions.Select(e => e.Id).ToList();
        var note = new EntityNote
        {
            EntityType = type,
            EntityId = request.EntityId,
            Content = request.Content.Trim(),
            AuthorUserId = user.UserId,
            AuthorEmployeeId = user.EmployeeId,
            AuthorName = user.FullName ?? "Người dùng",
            MentionedEmployeeIds = mentionedIds.Count > 0 ? string.Join(",", mentionedIds) : null,
            IsPinned = request.IsPinned
        };

        db.EntityNotes.Add(note);
        await db.SaveChangesAsync(ct);

        if (realtime is not null && allowedMentions.Count > 0)
        {
            foreach (var emp in allowedMentions.Where(e => e.UserId != null && e.UserId != user.UserId))
            {
                await realtime.NotifyUserAsync(emp.UserId!, "NotificationUpdated", new
                {
                    reason = "mention",
                    author = note.AuthorName,
                    entityType = type,
                    entityId = request.EntityId
                }, ct);
            }
        }

        return ToDto(note);
    }

    public async Task<NoteDto> TogglePinAsync(Guid id, CancellationToken ct = default)
    {
        var note = await db.EntityNotes.FirstOrDefaultAsync(n => n.Id == id, ct)
            ?? throw new NotFoundException("ghi chú", id);
        await EnsureEntityAccessibleAsync(note.EntityType, note.EntityId, ct);

        note.IsPinned = !note.IsPinned;
        await db.SaveChangesAsync(ct);
        return ToDto(note);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var note = await db.EntityNotes.FirstOrDefaultAsync(n => n.Id == id, ct)
            ?? throw new NotFoundException("ghi chú", id);
        await EnsureEntityAccessibleAsync(note.EntityType, note.EntityId, ct);

        if (!user.CanViewAll && note.AuthorUserId != user.UserId)
            throw new ForbiddenException("Bạn chỉ có thể xoá ghi chú do mình tạo.");

        db.EntityNotes.Remove(note);
        await db.SaveChangesAsync(ct);
    }

    private static string NormalizeType(string entityType)
    {
        var match = AllowedEntityTypes.FirstOrDefault(t => t.Equals(entityType?.Trim(), StringComparison.OrdinalIgnoreCase));
        return match ?? throw new DomainException($"Không hỗ trợ ghi chú cho loại '{entityType}'.");
    }

    private async Task<Guid?> EnsureEntityAccessibleAsync(string type, Guid id, CancellationToken ct)
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        switch (type)
        {
            case "Customer":
                var c = await db.Customers.Where(x => x.Id == id && (all || x.OwnerId == emp)).Select(x => new { x.OwnerId }).FirstOrDefaultAsync(ct)
                    ?? throw new NotFoundException(type, id);
                return c.OwnerId;
            case "Opportunity":
                var o = await db.Opportunities.Where(x => x.Id == id && (all || x.OwnerId == emp)).Select(x => new { x.OwnerId }).FirstOrDefaultAsync(ct)
                    ?? throw new NotFoundException(type, id);
                return o.OwnerId;
            case "Contract":
                var con = await db.Contracts.Where(x => x.Id == id && (all || x.Customer.OwnerId == emp)).Select(x => new { x.Customer.OwnerId }).FirstOrDefaultAsync(ct)
                    ?? throw new NotFoundException(type, id);
                return con.OwnerId;
            case "Quote":
                var q = await db.Quotes.Where(x => x.Id == id && (all || x.Customer.OwnerId == emp)).Select(x => new { x.Customer.OwnerId }).FirstOrDefaultAsync(ct)
                    ?? throw new NotFoundException(type, id);
                return q.OwnerId;
            default:
                throw new NotFoundException(type, id);
        }
    }

    private static NoteDto ToDto(EntityNote n)
    {
        var ids = string.IsNullOrWhiteSpace(n.MentionedEmployeeIds)
            ? []
            : n.MentionedEmployeeIds.Split(',', StringSplitOptions.RemoveEmptyEntries)
                .Select(s => Guid.TryParse(s, out var g) ? g : (Guid?)null)
                .Where(g => g.HasValue)
                .Select(g => g!.Value)
                .ToList();
        return new NoteDto(n.Id, n.EntityType, n.EntityId, n.Content, n.AuthorName, n.AuthorEmployeeId, ids, n.IsPinned, n.CreatedAt);
    }
}
