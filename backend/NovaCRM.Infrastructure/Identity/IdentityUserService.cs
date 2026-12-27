using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Infrastructure.Identity;

public class IdentityUserService(
    UserManager<ApplicationUser> userManager,
    ApplicationDbContext db,
    IRealtimeNotifier? realtime = null) : IIdentityUserService
{
    public async Task<Dictionary<string, IReadOnlyList<string>>> GetRolesByUserIdsAsync(
        IEnumerable<string> userIds, CancellationToken ct = default)
    {
        var ids = userIds.Where(x => !string.IsNullOrWhiteSpace(x)).Distinct().ToList();
        if (ids.Count == 0) return new();

        var pairs = await (
            from ur in db.UserRoles
            join r in db.Roles on ur.RoleId equals r.Id
            where ids.Contains(ur.UserId)
            select new { ur.UserId, RoleName = r.Name ?? string.Empty }
        ).ToListAsync(ct);

        return pairs
            .GroupBy(x => x.UserId)
            .ToDictionary(
                g => g.Key,
                g => (IReadOnlyList<string>)g.Select(x => x.RoleName).Where(n => n.Length > 0).ToList());
    }

    public async Task SyncEmployeeAccountAsync(
        string userId, string fullName, string? phone, bool isActive, string? newRole, CancellationToken ct = default)
    {
        var user = await userManager.FindByIdAsync(userId);
        if (user is null) return;

        var wasActive = user.IsActive;
        var roleChanged = false;

        user.FullName = fullName;
        user.PhoneNumber = phone;
        user.IsActive = isActive;

        var updateResult = await userManager.UpdateAsync(user);
        if (!updateResult.Succeeded)
            throw new DomainException(string.Join(" ", updateResult.Errors.Select(e => e.Description)));

        if (!string.IsNullOrWhiteSpace(newRole))
        {
            var currentRoles = await userManager.GetRolesAsync(user);
            if (!currentRoles.Contains(newRole) || currentRoles.Count > 1)
            {
                roleChanged = true;
                if (currentRoles.Count > 0)
                {
                    var rem = await userManager.RemoveFromRolesAsync(user, currentRoles);
                    if (!rem.Succeeded)
                        throw new DomainException(string.Join(" ", rem.Errors.Select(e => e.Description)));
                }
                var add = await userManager.AddToRoleAsync(user, newRole);
                if (!add.Succeeded)
                    throw new DomainException(string.Join(" ", add.Errors.Select(e => e.Description)));
            }
        }

        // Vô hiệu hoá hoặc đổi vai trò → đổi SecurityStamp (vô hiệu hoá ngay cả Access Token đang sống) và thu hồi Refresh Token.
        if (!isActive || (wasActive != isActive) || roleChanged)
        {
            await userManager.UpdateSecurityStampAsync(user);
            var activeTokens = await db.RefreshTokens
                .Where(t => t.UserId == userId && t.RevokedAt == null)
                .ToListAsync(ct);
            if (activeTokens.Count > 0)
            {
                var now = DateTime.UtcNow;
                foreach (var token in activeTokens) token.RevokedAt = now;
                await db.SaveChangesAsync(ct);
            }
            if (realtime is not null)
            {
                await realtime.NotifyUserAsync(userId, "SessionRevoked", new
                {
                    reason = !isActive ? "deactivated" : "role-changed"
                }, ct);
            }
        }
    }
}
