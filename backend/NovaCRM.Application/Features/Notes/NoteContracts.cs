using System.ComponentModel.DataAnnotations;

namespace NovaCRM.Application.Features.Notes;

public class CreateNoteRequest
{
    [Required, StringLength(60)] public string EntityType { get; set; } = string.Empty;
    [Required] public Guid EntityId { get; set; }
    [Required, StringLength(4000)] public string Content { get; set; } = string.Empty;
    [MaxLength(50)] public List<Guid>? MentionedEmployeeIds { get; set; }
    public bool IsPinned { get; set; }
}

public record NoteDto(
    Guid Id, string EntityType, Guid EntityId, string Content,
    string AuthorName, Guid? AuthorEmployeeId, IReadOnlyList<Guid> MentionedEmployeeIds,
    bool IsPinned, DateTime CreatedAt);

public interface INoteService
{
    Task<IReadOnlyList<NoteDto>> ListAsync(string entityType, Guid entityId, CancellationToken ct = default);
    Task<NoteDto> CreateAsync(CreateNoteRequest request, CancellationToken ct = default);
    Task<NoteDto> TogglePinAsync(Guid id, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
}
