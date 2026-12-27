namespace NovaCRM.Application.Features.Attachments;

public record AttachmentDto(
    Guid Id, string EntityType, Guid EntityId, string FileName, string ContentType,
    long SizeBytes, string Category, string UploadedByName, DateTime CreatedAt, string DownloadUrl);

public record AttachmentDownloadResult(Stream Stream, string ContentType, string FileName);

public interface IAttachmentService
{
    Task<IReadOnlyList<AttachmentDto>> ListAsync(string entityType, Guid entityId, CancellationToken ct = default);
    Task<AttachmentDto> UploadAsync(string entityType, Guid entityId, string fileName, string contentType, long sizeBytes, Stream content, string category, CancellationToken ct = default);
    Task<AttachmentDownloadResult> DownloadAsync(Guid id, CancellationToken ct = default);
    Task<AttachmentDownloadResult> DownloadAvatarAsync(Guid id, CancellationToken ct = default);
    Task DeleteAsync(Guid id, CancellationToken ct = default);
    Task<string> UploadMyAvatarAsync(string fileName, string contentType, long sizeBytes, Stream content, CancellationToken ct = default);
}
