using System.ComponentModel.DataAnnotations;

namespace NovaCRM.Application.Features.Auth;

public class LoginRequest
{
    [Required, EmailAddress] public string Email { get; set; } = string.Empty;
    [Required] public string Password { get; set; } = string.Empty;
}

public class RefreshRequest
{
    /// <summary>Tùy chọn: trình duyệt gửi qua HttpOnly Cookie, client API có thể gửi qua body.</summary>
    public string? RefreshToken { get; set; }
}

public class RegisterRequest
{
    [Required, EmailAddress, StringLength(200)] public string Email { get; set; } = string.Empty;
    [Required, StringLength(100, MinimumLength = 8)] public string Password { get; set; } = string.Empty;
    [Required, StringLength(200)] public string FullName { get; set; } = string.Empty;
    [StringLength(30)] public string? Phone { get; set; }
    [StringLength(100)] public string? Department { get; set; }
    [StringLength(100)] public string? Position { get; set; }
    [RegularExpression("^(Admin|Manager|Sales)$", ErrorMessage = "Role phải là Admin, Manager hoặc Sales.")]
    public string Role { get; set; } = NovaCRM.Application.Common.Roles.Sales;
}

public class ChangePasswordRequest
{
    [Required] public string CurrentPassword { get; set; } = string.Empty;
    [Required, StringLength(100, MinimumLength = 8)] public string NewPassword { get; set; } = string.Empty;
}

public class ResetPasswordRequest
{
    [Required] public string UserId { get; set; } = string.Empty;
    [Required, StringLength(100, MinimumLength = 8)] public string NewPassword { get; set; } = string.Empty;
}

public class ForgotPasswordRequest
{
    [Required, EmailAddress] public string Email { get; set; } = string.Empty;
}

public class ResetPasswordWithTokenRequest
{
    [Required, EmailAddress] public string Email { get; set; } = string.Empty;
    [Required] public string Token { get; set; } = string.Empty;
    [Required, StringLength(100, MinimumLength = 8)] public string NewPassword { get; set; } = string.Empty;
}

public record ForgotPasswordResponse(string Message);

public class VerifyTwoFactorLoginRequest
{
    [Required] public string ChallengeToken { get; set; } = string.Empty;
    [Required, StringLength(12, MinimumLength = 6)] public string Code { get; set; } = string.Empty;
}

public class TwoFactorCodeRequest
{
    [Required, StringLength(12, MinimumLength = 6)] public string Code { get; set; } = string.Empty;
}

public class DisableTwoFactorRequest
{
    [Required] public string CurrentPassword { get; set; } = string.Empty;
    [Required, StringLength(12, MinimumLength = 6)] public string Code { get; set; } = string.Empty;
}

public record TwoFactorSetupResponse(string SharedKey, string FormattedKey, string OtpauthUri, bool Enabled);

public record UserInfoDto(
    string Id,
    string Email,
    string FullName,
    Guid? EmployeeId,
    IReadOnlyList<string> Roles,
    string? AvatarUrl = null,
    bool TwoFactorEnabled = false);

public record AuthResponse(
    string AccessToken,
    DateTime AccessTokenExpiresAt,
    string? RefreshToken,
    UserInfoDto User,
    bool RequiresTwoFactor = false,
    string? TwoFactorChallengeToken = null);

public interface IAuthService
{
    Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken ct = default);
    Task<AuthResponse> VerifyTwoFactorLoginAsync(VerifyTwoFactorLoginRequest request, CancellationToken ct = default);
    Task<TwoFactorSetupResponse> GetTwoFactorSetupAsync(string userId, CancellationToken ct = default);
    Task<AuthResponse> EnableTwoFactorAsync(string userId, string code, CancellationToken ct = default);
    Task<AuthResponse> DisableTwoFactorAsync(string userId, DisableTwoFactorRequest request, CancellationToken ct = default);
    Task<AuthResponse> RefreshAsync(string refreshToken, CancellationToken ct = default);
    Task LogoutAsync(string refreshToken, CancellationToken ct = default);
    Task<UserInfoDto> RegisterAsync(RegisterRequest request, CancellationToken ct = default);
    Task<AuthResponse> ChangePasswordAsync(string userId, ChangePasswordRequest request, CancellationToken ct = default);
    Task ResetPasswordAsync(string adminUserId, ResetPasswordRequest request, CancellationToken ct = default);
    Task<ForgotPasswordResponse> ForgotPasswordAsync(ForgotPasswordRequest request, CancellationToken ct = default);
    Task ResetPasswordWithTokenAsync(ResetPasswordWithTokenRequest request, CancellationToken ct = default);
    Task<UserInfoDto> GetProfileAsync(string userId, CancellationToken ct = default);
}
