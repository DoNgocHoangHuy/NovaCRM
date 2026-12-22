using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Notes;

public class NoteService(
    IApplicationDbContext db,
    ICurrentUser user,
    IRealtimeNotifier? realtime = null) : INoteService
{
    private static readonly HashSet<string> AllowedEntityTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "Customer", "Opportunity", "Contract"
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
        await EnsureEntityAccessibleAsync(type, request.EntityId, ct);

        var mentionedIds = request.MentionedEmployeeIds?.Distinct().ToList() ?? [];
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

        if (realtime is not null && mentionedIds.Count > 0)
        {
            var mentionedUserIds = await db.Employees
                .Where(e => mentionedIds.Contains(e.Id) && e.UserId != null)
                .Select(e => e.UserId!)
                .ToListAsync(ct);

            foreach (var uid in mentionedUserIds)
            {
                await realtime.NotifyUserAsync(uid, "NotificationUpdated", new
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

    private async Task EnsureEntityAccessibleAsync(string type, Guid id, CancellationToken ct)
    {
        var all = user.CanViewAll;
        var emp = user.EmployeeId;
        var exists = type switch
        {
            "Customer" => await db.Customers.AnyAsync(c => c.Id == id && (all || c.OwnerId == emp), ct),
            "Opportunity" => await db.Opportunities.AnyAsync(o => o.Id == id && (all || o.OwnerId == emp), ct),
            "Contract" => await db.Contracts.AnyAsync(c => c.Id == id && (all || c.Customer.OwnerId == emp), ct),
            _ => false
        };
        if (!exists) throw new NotFoundException(type, id);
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
