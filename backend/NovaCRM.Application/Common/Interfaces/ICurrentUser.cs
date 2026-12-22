namespace NovaCRM.Application.Common.Interfaces;

public interface ICurrentUser
{
    string? UserId { get; }
    string? FullName { get; }
    Guid? EmployeeId { get; }
    bool IsAuthenticated { get; }

    /// <summary>Admin/Manager xem toàn bộ dữ liệu; Sales chỉ xem dữ liệu của mình.</summary>
    bool CanViewAll { get; }
    bool IsAdmin { get; }
}
