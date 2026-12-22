using System.ComponentModel.DataAnnotations;
using NovaCRM.Application.Common;

namespace NovaCRM.Application.Features.Employees;

public class EmployeeQuery : PageQuery
{
    public bool? IsActive { get; set; }
}

public class UpdateEmployeeRequest
{
    [Required, StringLength(200)] public string FullName { get; set; } = string.Empty;
    [StringLength(30)] public string? Phone { get; set; }
    [StringLength(100)] public string? Department { get; set; }
    [StringLength(100)] public string? Position { get; set; }
    public bool IsActive { get; set; } = true;
    /// <summary>Chỉ Admin được thay đổi vai trò của nhân viên.</summary>
    [RegularExpression("^(Admin|Manager|Sales)$", ErrorMessage = "Role phải là Admin, Manager hoặc Sales.")]
    public string? Role { get; set; }
    public string? RowVersion { get; set; }
}

public record EmployeeDto(Guid Id, string Code, string FullName, string Email, string? Phone,
    string? Department, string? Position, bool IsActive, string? UserId, IReadOnlyList<string> Roles,
    string? AvatarUrl = null, string? RowVersion = null);

public interface IEmployeeService
{
    Task<PagedResult<EmployeeDto>> GetPagedAsync(EmployeeQuery query, CancellationToken ct = default);
    Task<EmployeeDto> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<EmployeeDto> UpdateAsync(Guid id, UpdateEmployeeRequest request, CancellationToken ct = default);
}
