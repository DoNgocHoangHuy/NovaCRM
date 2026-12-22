namespace NovaCRM.Application.Common.Interfaces;

/// <summary>Truy vấn vai trò và đồng bộ trạng thái tài khoản Identity với hồ sơ nhân viên.</summary>
public interface IIdentityUserService
{
    Task<Dictionary<string, IReadOnlyList<string>>> GetRolesByUserIdsAsync(IEnumerable<string> userIds, CancellationToken ct = default);
    Task SyncEmployeeAccountAsync(string userId, string fullName, string? phone, bool isActive, string? newRole, CancellationToken ct = default);
}
