using System.Text.Json;
using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using NovaCRM.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.Application.Features.Employees;

/// <summary>Tài khoản + hồ sơ nhân viên được tạo cùng lúc qua IAuthService.RegisterAsync; service này quản lý hồ sơ.</summary>
public class EmployeeService(
    IApplicationDbContext db,
    ICurrentUser user,
    IIdentityUserService identityUsers) : IEmployeeService
{
    public async Task<PagedResult<EmployeeDto>> GetPagedAsync(EmployeeQuery query, CancellationToken ct = default)
    {
        var q = db.Employees.AsQueryable();

        // Sales chỉ cần thấy danh sách nhân viên đang hoạt động (để hiển thị tên người phụ trách).
        if (!user.CanViewAll) q = q.Where(e => e.IsActive);
        else if (query.IsActive is { } active) q = q.Where(e => e.IsActive == active);

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var s = query.Search.Trim();
            q = q.Where(e => e.FullName.Contains(s) || e.Email.Contains(s) || e.Code.Contains(s));
        }

        var ordered = (query.SortBy?.ToLowerInvariant()) switch
        {
            "code" => query.IsAsc ? q.OrderBy(e => e.Code) : q.OrderByDescending(e => e.Code),
            "email" => query.IsAsc ? q.OrderBy(e => e.Email) : q.OrderByDescending(e => e.Email),
            "department" => query.IsAsc ? q.OrderBy(e => e.Department) : q.OrderByDescending(e => e.Department),
            _ => query.IsAsc ? q.OrderBy(e => e.FullName) : q.OrderByDescending(e => e.FullName)
        };

        var paged = await ordered.ToPagedAsync(query.Page, query.PageSize, ct);
        var roleMap = await identityUsers.GetRolesByUserIdsAsync(
            paged.Items.Where(e => e.UserId != null).Select(e => e.UserId!), ct);

        var dtos = paged.Items
            .Select(e => ToDto(e, e.UserId != null && roleMap.TryGetValue(e.UserId, out var r) ? r : []))
            .ToList();

        return new PagedResult<EmployeeDto>(dtos, paged.Page, paged.PageSize, paged.TotalCount);
    }

    public async Task<EmployeeDto> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        var e = await db.Employees.FirstOrDefaultAsync(x => x.Id == id && (user.CanViewAll || x.IsActive), ct)
            ?? throw new NotFoundException("nhân viên", id);
        var roles = e.UserId is not null
            ? (await identityUsers.GetRolesByUserIdsAsync([e.UserId], ct)).GetValueOrDefault(e.UserId, [])
            : [];
        return ToDto(e, roles);
    }

    public async Task<EmployeeDto> UpdateAsync(Guid id, UpdateEmployeeRequest request, CancellationToken ct = default)
    {
        var e = await db.Employees.FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("nhân viên", id);

        IReadOnlyList<string> previousRoles = e.UserId is not null
            ? (await identityUsers.GetRolesByUserIdsAsync([e.UserId], ct)).GetValueOrDefault(e.UserId, [])
            : [];

        // Ngăn Manager chỉnh sửa hoặc vô hiệu hoá tài khoản Admin
        if (!user.IsAdmin && previousRoles.Contains(Roles.Admin, StringComparer.OrdinalIgnoreCase))
            throw new ForbiddenException("Quản lý không có quyền chỉnh sửa hoặc vô hiệu hoá tài khoản Quản trị viên.");

        if (!string.IsNullOrWhiteSpace(request.Role))
        {
            if (!user.IsAdmin)
                throw new ForbiddenException("Chỉ Quản trị viên mới được thay đổi vai trò.");
            if (e.Id == user.EmployeeId && request.Role != Roles.Admin)
                throw new DomainException("Bạn không thể tự hạ quyền quản trị của chính mình.");
        }

        if (!request.IsActive && e.IsActive)
        {
            if (e.Id == user.EmployeeId)
                throw new DomainException("Bạn không thể tự vô hiệu hoá chính mình.");
            // Chặn vô hiệu hoá khi còn khách hàng, cơ hội mở hoặc lịch chăm sóc đang phụ trách để tránh mồ côi dữ liệu.
            if (await db.Customers.AnyAsync(c => c.OwnerId == id, ct))
                throw new ConflictException("Nhân viên còn khách hàng đang phụ trách. Hãy chuyển giao trước khi vô hiệu hoá.");
            if (await db.Opportunities.AnyAsync(o => o.OwnerId == id && o.Stage != OpportunityStage.Won && o.Stage != OpportunityStage.Lost, ct))
                throw new ConflictException("Nhân viên còn cơ hội bán hàng đang mở. Hãy chuyển giao trước khi vô hiệu hoá.");
            if (await db.Activities.AnyAsync(a => a.AssignedToId == id && a.Status == ActivityStatus.Planned, ct))
                throw new ConflictException("Nhân viên còn lịch chăm sóc dự kiến chưa hoàn thành. Hãy chuyển giao trước khi vô hiệu hoá.");
        }

        db.SetOriginalRowVersion(e, request.RowVersion);
        e.FullName = request.FullName.Trim();
        e.Phone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim();
        e.Department = string.IsNullOrWhiteSpace(request.Department) ? null : request.Department.Trim();
        e.Position = string.IsNullOrWhiteSpace(request.Position) ? null : request.Position.Trim();
        e.IsActive = request.IsActive;

        var oldRoleStr = string.Join(", ", previousRoles);
        var roleWillChange = !string.IsNullOrWhiteSpace(request.Role)
            && (!previousRoles.Contains(request.Role, StringComparer.Ordinal) || previousRoles.Count > 1);

        if (roleWillChange)
        {
            db.AuditLogs.Add(new AuditLog
            {
                UserId = user.UserId,
                UserName = user.FullName ?? "Quản trị viên",
                Action = "RoleChanged",
                EntityType = "Employee",
                EntityId = e.Id.ToString(),
                EntityCode = e.Code,
                Summary = $"Đổi vai trò nhân viên '{e.FullName}' ({e.Code}): {oldRoleStr} → {request.Role}",
                OldValues = JsonSerializer.Serialize(new { Role = oldRoleStr }),
                NewValues = JsonSerializer.Serialize(new { Role = request.Role }),
                ChangedFields = "Role",
                CreatedAt = DateTime.UtcNow
            });
        }

        await db.SaveChangesAsync(ct);

        if (e.UserId is not null)
            await identityUsers.SyncEmployeeAccountAsync(e.UserId, e.FullName, e.Phone, e.IsActive, request.Role, ct);

        return await GetByIdAsync(id, ct);
    }

    private static EmployeeDto ToDto(Employee e, IReadOnlyList<string> roles) => new(
        e.Id, e.Code, e.FullName, e.Email, e.Phone,
        e.Department, e.Position, e.IsActive, e.UserId, roles,
        e.AvatarUrl, e.RowVersion.ToRowVersionString());
}
