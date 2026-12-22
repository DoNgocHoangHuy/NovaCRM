using Microsoft.Extensions.Configuration;
using NovaCRM.Application.Common.Interfaces;

namespace NovaCRM.Infrastructure.Services;

public class LocalFileStorage(IConfiguration config) : IFileStorage
{
    private string RootPath => Path.GetFullPath(
        config["Storage:RootPath"] ?? Path.Combine(AppContext.BaseDirectory, "uploads"));

    public async Task<string> SaveAsync(Stream content, string extension, CancellationToken ct = default)
    {
        Directory.CreateDirectory(RootPath);
        var cleanExt = extension.StartsWith('.') ? extension.ToLowerInvariant() : "." + extension.ToLowerInvariant();
        var storedName = $"{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid():N}{cleanExt}";
        var fullPath = Path.Combine(RootPath, storedName);

        await using var fs = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true);
        await content.CopyToAsync(fs, ct);
        return storedName;
    }

    public Task<Stream?> OpenReadAsync(string storedFileName, CancellationToken ct = default)
    {
        var safeName = Path.GetFileName(storedFileName);
        var fullPath = Path.Combine(RootPath, safeName);
        if (!File.Exists(fullPath)) return Task.FromResult<Stream?>(null);
        Stream stream = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true);
        return Task.FromResult<Stream?>(stream);
    }

    public Task DeleteAsync(string storedFileName, CancellationToken ct = default)
    {
        var safeName = Path.GetFileName(storedFileName);
        var fullPath = Path.Combine(RootPath, safeName);
        if (File.Exists(fullPath)) File.Delete(fullPath);
        return Task.CompletedTask;
    }
}
