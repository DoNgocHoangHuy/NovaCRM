using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Application.Features.Auth;
using NovaCRM.Infrastructure.Identity;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace NovaCRM.API.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController(
    IAuthService auth,
    ICurrentUser currentUser,
    IConfiguration config,
    IOptions<JwtSettings> jwtOptions) : ControllerBase
{
    public const string RefreshCookieName = "novacrm_refresh";

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult<AuthResponse>> Login(LoginRequest request, CancellationToken ct)
    {
        var result = await auth.LoginAsync(request, ct);
        if (!result.RequiresTwoFactor && !string.IsNullOrEmpty(result.RefreshToken))
            SetRefreshCookie(result.RefreshToken);
        return Ok(result with { RefreshToken = null });
    }

    /// <summary>Hoàn tất bước 2 đăng nhập bằng mã TOTP 6 số cho tài khoản đã bật 2FA.</summary>
    [HttpPost("login-2fa")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult<AuthResponse>> VerifyTwoFactorLogin(VerifyTwoFactorLoginRequest request, CancellationToken ct)
    {
        var result = await auth.VerifyTwoFactorLoginAsync(request, ct);
        SetRefreshCookie(result.RefreshToken!);
        return Ok(result with { RefreshToken = null });
    }

    /// <summary>Lấy khoá thiết lập ứng dụng Authenticator (TOTP) cho Admin / Manager.</summary>
    [HttpGet("2fa/setup")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<TwoFactorSetupResponse>> GetTwoFactorSetup(CancellationToken ct) =>
        Ok(await auth.GetTwoFactorSetupAsync(currentUser.UserId!, ct));

    /// <summary>Xác nhận mã OTP để bật xác thực 2 lớp cho Admin / Manager (cấp phiên mới liền mạch).</summary>
    [HttpPost("2fa/enable")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<AuthResponse>> EnableTwoFactor(TwoFactorCodeRequest request, CancellationToken ct)
    {
        var result = await auth.EnableTwoFactorAsync(currentUser.UserId!, request.Code, ct);
        SetRefreshCookie(result.RefreshToken!);
        return Ok(result with { RefreshToken = null });
    }

    /// <summary>Tắt xác thực 2 lớp (yêu cầu mật khẩu hiện tại và mã OTP, cấp phiên mới liền mạch).</summary>
    [HttpPost("2fa/disable")]
    [Authorize(Roles = Roles.Managers)]
    public async Task<ActionResult<AuthResponse>> DisableTwoFactor(DisableTwoFactorRequest request, CancellationToken ct)
    {
        var result = await auth.DisableTwoFactorAsync(currentUser.UserId!, request, ct);
        SetRefreshCookie(result.RefreshToken!);
        return Ok(result with { RefreshToken = null });
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    [EnableRateLimiting("refresh")]
    public async Task<ActionResult<AuthResponse>> Refresh([FromBody] RefreshRequest? request, CancellationToken ct)
    {
        var token = Request.Cookies[RefreshCookieName] ?? request?.RefreshToken;
        if (string.IsNullOrWhiteSpace(token))
            throw new UnauthorizedException("Phiên đăng nhập không tồn tại hoặc đã hết hạn.");

        var result = await auth.RefreshAsync(token, ct);
        SetRefreshCookie(result.RefreshToken!);
        return Ok(result with { RefreshToken = null });
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout([FromBody] RefreshRequest? request, CancellationToken ct)
    {
        var token = Request.Cookies[RefreshCookieName] ?? request?.RefreshToken;
        if (!string.IsNullOrWhiteSpace(token))
            await auth.LogoutAsync(token, ct);

        Response.Cookies.Delete(RefreshCookieName, BuildCookieOptions());
        return NoContent();
    }

    /// <summary>Gửi email khôi phục mật khẩu (luôn trả 200 chung, không bao giờ lộ token trong response).</summary>
    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult<ForgotPasswordResponse>> ForgotPassword(ForgotPasswordRequest request, CancellationToken ct) =>
        Ok(await auth.ForgotPasswordAsync(request, ct));

    /// <summary>Đặt lại mật khẩu bằng mã token từ email khôi phục.</summary>
    [HttpPost("reset-password-token")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> ResetPasswordWithToken(ResetPasswordWithTokenRequest request, CancellationToken ct)
    {
        await auth.ResetPasswordWithTokenAsync(request, ct);
        return NoContent();
    }

    /// <summary>Admin tạo tài khoản + hồ sơ nhân viên mới.</summary>
    [HttpPost("register")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<ActionResult<UserInfoDto>> Register(RegisterRequest request, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await auth.RegisterAsync(request, ct));

    [HttpGet("me")]
    public async Task<ActionResult<UserInfoDto>> Me(CancellationToken ct) =>
        Ok(await auth.GetProfileAsync(currentUser.UserId!, ct));

    [HttpPost("change-password")]
    public async Task<ActionResult<AuthResponse>> ChangePassword(ChangePasswordRequest request, CancellationToken ct)
    {
        var result = await auth.ChangePasswordAsync(currentUser.UserId!, request, ct);
        SetRefreshCookie(result.RefreshToken!);
        return Ok(result with { RefreshToken = null });
    }

    /// <summary>Admin đặt lại mật khẩu và mở khoá cho nhân viên.</summary>
    [HttpPost("reset-password")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<IActionResult> ResetPassword(ResetPasswordRequest request, CancellationToken ct)
    {
        await auth.ResetPasswordAsync(currentUser.UserId!, request, ct);
        return NoContent();
    }

    private void SetRefreshCookie(string refreshToken)
    {
        var opts = BuildCookieOptions();
        opts.Expires = DateTimeOffset.UtcNow.AddDays(jwtOptions.Value.RefreshTokenDays);
        Response.Cookies.Append(RefreshCookieName, refreshToken, opts);
    }

    private CookieOptions BuildCookieOptions()
    {
        var publicBase = config["App:PublicBaseUrl"];
        var requireHttps = config.GetValue("Auth:RequireHttpsCookie", false)
            || (!string.IsNullOrWhiteSpace(publicBase) && publicBase.StartsWith("https://", StringComparison.OrdinalIgnoreCase));

        return new CookieOptions
        {
            HttpOnly = true,
            Secure = Request.IsHttps || requireHttps,
            SameSite = SameSiteMode.Strict,
            Path = "/api/auth"
        };
    }
}
