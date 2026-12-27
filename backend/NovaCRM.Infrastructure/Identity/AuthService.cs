using System.Net;
using NovaCRM.Application.Common;
using NovaCRM.Application.Common.Interfaces;
using NovaCRM.Application.Features.Auth;
using NovaCRM.Domain.Common;
using NovaCRM.Domain.Entities;
using NovaCRM.Infrastructure.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;

namespace NovaCRM.Infrastructure.Identity;

public class AuthService(
    UserManager<ApplicationUser> userManager,
    ApplicationDbContext db,
    IJwtTokenService tokens,
    IOptions<JwtSettings> jwtOptions,
    IEmailSender emailSender,
    IConfiguration config) : IAuthService
{
    private readonly JwtSettings _jwt = jwtOptions.Value;

    public async Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken ct = default)
    {
        const string invalid = "Email hoặc mật khẩu không đúng.";

        var user = await userManager.FindByEmailAsync(request.Email.Trim());
        if (user is null) throw new UnauthorizedException(invalid);

        if (!user.IsActive) throw new UnauthorizedException("Tài khoản đã bị vô hiệu hoá.");

        if (await userManager.IsLockedOutAsync(user))
            throw new UnauthorizedException("Tài khoản tạm thời bị khoá do đăng nhập sai nhiều lần. Vui lòng thử lại sau.");

        if (!await userManager.CheckPasswordAsync(user, request.Password))
        {
            await userManager.AccessFailedAsync(user);
            throw new UnauthorizedException(invalid);
        }

        await userManager.ResetAccessFailedCountAsync(user);
        db.AuditLogs.Add(new AuditLog
        {
            UserId = user.Id,
            UserName = user.FullName,
            Action = "Login",
            EntityType = "Auth",
            EntityId = user.Id,
            Summary = $"Đăng nhập hệ thống ({user.Email})",
            CreatedAt = DateTime.UtcNow
        });
        return await IssueAsync(user, ct);
    }

    public async Task<AuthResponse> RefreshAsync(string refreshToken, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(refreshToken))
            throw new UnauthorizedException("Thiếu mã làm mới phiên đăng nhập.");

        var hash = tokens.Hash(refreshToken);
        var stored = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);

        if (stored is null)
            throw new UnauthorizedException("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");

        // Chỉ kích hoạt Reuse Detection (thu hồi toàn bộ phiên) khi token ĐÃ BỊ THU HỒI nhưng vẫn bị tái sử dụng.
        // Token hết hạn tự nhiên (RevokedAt == null && ExpiresAt <= UtcNow) KHÔNG được phép đá các thiết bị khác.
        if (stored.RevokedAt is not null)
        {
            var active = await db.RefreshTokens.Where(t => t.UserId == stored.UserId && t.RevokedAt == null).ToListAsync(ct);
            foreach (var t in active) t.RevokedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            throw new UnauthorizedException("Phiên đăng nhập đã bị thu hồi do phát hiện sử dụng lại mã cũ.");
        }

        if (stored.ExpiresAt <= DateTime.UtcNow)
            throw new UnauthorizedException("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");

        var user = await userManager.FindByIdAsync(stored.UserId);
        if (user is null || !user.IsActive || await userManager.IsLockedOutAsync(user))
            throw new UnauthorizedException("Tài khoản không khả dụng.");

        stored.RevokedAt = DateTime.UtcNow;
        return await IssueAsync(user, ct);
    }

    public async Task LogoutAsync(string refreshToken, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(refreshToken)) return;
        var hash = tokens.Hash(refreshToken);
        var stored = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        if (stored is { RevokedAt: null })
        {
            stored.RevokedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
        }
    }

    public async Task<UserInfoDto> RegisterAsync(RegisterRequest request, CancellationToken ct = default)
    {
        var email = request.Email.Trim();
        if (await userManager.FindByEmailAsync(email) is not null)
            throw new ConflictException($"Email '{email}' đã được sử dụng.");

        var user = new ApplicationUser
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            FullName = request.FullName.Trim(),
            PhoneNumber = request.Phone
        };

        var created = await userManager.CreateAsync(user, request.Password);
        if (!created.Succeeded)
            throw new DomainException(string.Join(" ", created.Errors.Select(e => e.Description)));

        try
        {
            var roleResult = await userManager.AddToRoleAsync(user, request.Role);
            if (!roleResult.Succeeded)
                throw new DomainException(string.Join(" ", roleResult.Errors.Select(e => e.Description)));

            var employee = new Employee
            {
                Code = CodeGenerator.New("NV"),
                FullName = user.FullName,
                Email = email,
                Phone = request.Phone,
                Department = request.Department,
                Position = request.Position,
                UserId = user.Id
            };
            db.Employees.Add(employee);
            await db.SaveChangesAsync(ct);

            user.EmployeeId = employee.Id;
            var upd = await userManager.UpdateAsync(user);
            if (!upd.Succeeded)
                throw new DomainException(string.Join(" ", upd.Errors.Select(e => e.Description)));
        }
        catch
        {
            await userManager.DeleteAsync(user);
            throw;
        }

        return await ToInfoAsync(user, ct);
    }

    public async Task<AuthResponse> ChangePasswordAsync(string userId, ChangePasswordRequest request, CancellationToken ct = default)
    {
        var user = await userManager.FindByIdAsync(userId) ?? throw new NotFoundException("người dùng", userId);
        if (!user.IsActive) throw new UnauthorizedException("Tài khoản đã bị vô hiệu hoá.");

        var result = await userManager.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword);
        if (!result.Succeeded)
            throw new DomainException(string.Join(" ", result.Errors.Select(e => e.Description)));

        await userManager.UpdateSecurityStampAsync(user);
        var active = await db.RefreshTokens.Where(t => t.UserId == userId && t.RevokedAt == null).ToListAsync(ct);
        foreach (var t in active) t.RevokedAt = DateTime.UtcNow;

        db.AuditLogs.Add(new AuditLog
        {
            UserId = user.Id,
            UserName = user.FullName,
            Action = "ChangePassword",
            EntityType = "Auth",
            EntityId = user.Id,
            Summary = $"Người dùng tự đổi mật khẩu ({user.Email})",
            CreatedAt = DateTime.UtcNow
        });

        // Cấp phiên mới cho thiết bị hiện tại trong khi mọi phiên cũ trên thiết bị khác bị thu hồi tức thì.
        return await IssueAsync(user, ct);
    }

    public async Task ResetPasswordAsync(string adminUserId, ResetPasswordRequest request, CancellationToken ct = default)
    {
        var user = await userManager.FindByIdAsync(request.UserId)
            ?? throw new NotFoundException("người dùng", request.UserId);
        var admin = await userManager.FindByIdAsync(adminUserId);

        var token = await userManager.GeneratePasswordResetTokenAsync(user);
        var result = await userManager.ResetPasswordAsync(user, token, request.NewPassword);
        if (!result.Succeeded)
            throw new DomainException(string.Join(" ", result.Errors.Select(e => e.Description)));

        await userManager.SetLockoutEndDateAsync(user, null);
        await userManager.ResetAccessFailedCountAsync(user);
        await userManager.UpdateSecurityStampAsync(user);

        var active = await db.RefreshTokens.Where(t => t.UserId == user.Id && t.RevokedAt == null).ToListAsync(ct);
        foreach (var t in active) t.RevokedAt = DateTime.UtcNow;

        db.AuditLogs.Add(new AuditLog
        {
            UserId = adminUserId,
            UserName = admin?.FullName ?? "Admin",
            Action = "ResetPassword",
            EntityType = "Auth",
            EntityId = user.Id,
            Summary = $"Đặt lại mật khẩu cho tài khoản {user.Email}",
            CreatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task<ForgotPasswordResponse> ForgotPasswordAsync(ForgotPasswordRequest request, CancellationToken ct = default)
    {
        const string genericMsg = "Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi qua email.";
        var email = request.Email.Trim();
        var user = await userManager.FindByEmailAsync(email);
        if (user is null || !user.IsActive)
            return new ForgotPasswordResponse(genericMsg);

        var token = await userManager.GeneratePasswordResetTokenAsync(user);
        var encodedEmail = WebUtility.UrlEncode(email);
        var encodedToken = WebUtility.UrlEncode(token);

        // Luôn lấy PublicBaseUrl cố định từ cấu hình máy chủ, KHÔNG tin header Origin/Host từ client (chống Host Header Poisoning).
        var configuredBase = config["App:PublicBaseUrl"];
        var baseUrl = string.IsNullOrWhiteSpace(configuredBase) ? "http://localhost:8080" : configuredBase.TrimEnd('/');
        var link = $"{baseUrl}/reset-password?email={encodedEmail}&token={encodedToken}";

        var html = $"""
            <div style="font-family:sans-serif;line-height:1.6;color:#0f172a">
              <h2>Khôi phục mật khẩu NovaCRM</h2>
              <p>Xin chào <strong>{WebUtility.HtmlEncode(user.FullName)}</strong>,</p>
              <p>Bạn vừa yêu cầu đặt lại mật khẩu cho tài khoản <strong>{WebUtility.HtmlEncode(email)}</strong>.</p>
              <p><a href="{link}" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#fff;text-decoration:none;border-radius:8px;font-weight:600">Đặt lại mật khẩu</a></p>
              <p style="font-size:12px;color:#64748b">Nếu bạn không yêu cầu thao tác này, hãy bỏ qua email này.</p>
            </div>
            """;

        await emailSender.SendAsync(email, "[NovaCRM] Yêu cầu đặt lại mật khẩu", html, ct);

        db.AuditLogs.Add(new AuditLog
        {
            UserId = user.Id,
            UserName = user.FullName,
            Action = "ForgotPassword",
            EntityType = "Auth",
            EntityId = user.Id,
            Summary = $"Yêu cầu khôi phục mật khẩu qua email ({email})",
            CreatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync(ct);

        // Tuyệt đối không trả token reset về HTTP response (kể cả môi trường Development).
        return new ForgotPasswordResponse(genericMsg);
    }

    public async Task ResetPasswordWithTokenAsync(ResetPasswordWithTokenRequest request, CancellationToken ct = default)
    {
        var email = request.Email.Trim();
        var user = await userManager.FindByEmailAsync(email)
            ?? throw new DomainException("Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.");
        if (!user.IsActive)
            throw new DomainException("Tài khoản đã bị vô hiệu hoá, không thể đặt lại mật khẩu.");

        var result = await userManager.ResetPasswordAsync(user, request.Token, request.NewPassword);
        if (!result.Succeeded)
            throw new DomainException(string.Join(" ", result.Errors.Select(e => e.Description)));

        await userManager.SetLockoutEndDateAsync(user, null);
        await userManager.ResetAccessFailedCountAsync(user);
        await userManager.UpdateSecurityStampAsync(user);

        var active = await db.RefreshTokens.Where(t => t.UserId == user.Id && t.RevokedAt == null).ToListAsync(ct);
        foreach (var t in active) t.RevokedAt = DateTime.UtcNow;

        db.AuditLogs.Add(new AuditLog
        {
            UserId = user.Id,
            UserName = user.FullName,
            Action = "ResetPasswordSelf",
            EntityType = "Auth",
            EntityId = user.Id,
            Summary = $"Người dùng tự đặt lại mật khẩu qua email ({email})",
            CreatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task<UserInfoDto> GetProfileAsync(string userId, CancellationToken ct = default)
    {
        var user = await userManager.FindByIdAsync(userId) ?? throw new NotFoundException("người dùng", userId);
        return await ToInfoAsync(user, ct);
    }

    // ---------- helpers ----------
    private async Task<UserInfoDto> ToInfoAsync(ApplicationUser user, CancellationToken ct)
    {
        var roles = await userManager.GetRolesAsync(user);
        string? avatarUrl = null;
        if (user.EmployeeId is { } empId)
        {
            avatarUrl = await db.Employees
                .Where(e => e.Id == empId)
                .Select(e => e.AvatarUrl)
                .FirstOrDefaultAsync(ct);
        }
        return new UserInfoDto(user.Id, user.Email ?? string.Empty, user.FullName, user.EmployeeId, roles.ToList(), avatarUrl);
    }

    private async Task<AuthResponse> IssueAsync(ApplicationUser user, CancellationToken ct)
    {
        var info = await ToInfoAsync(user, ct);
        var (accessToken, expiresAt) = tokens.CreateAccessToken(user, info.Roles);

        var refresh = tokens.GenerateRefreshToken();
        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            TokenHash = tokens.Hash(refresh),
            ExpiresAt = DateTime.UtcNow.AddDays(_jwt.RefreshTokenDays)
        });
        await db.SaveChangesAsync(ct);

        return new AuthResponse(accessToken, expiresAt, refresh, info);
    }
}
