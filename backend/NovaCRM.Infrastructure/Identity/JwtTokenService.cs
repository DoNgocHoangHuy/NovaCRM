using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace NovaCRM.Infrastructure.Identity;

public interface IJwtTokenService
{
    (string Token, DateTime ExpiresAt) CreateAccessToken(ApplicationUser user, IEnumerable<string> roles);
    string CreateTwoFactorChallengeToken(ApplicationUser user);
    (string UserId, string SecurityStamp)? ValidateTwoFactorChallengeToken(string token);
    string GenerateRefreshToken();
    string Hash(string token);
}

public class JwtTokenService(IOptions<JwtSettings> options) : IJwtTokenService
{
    private readonly JwtSettings _settings = options.Value;

    public (string Token, DateTime ExpiresAt) CreateAccessToken(ApplicationUser user, IEnumerable<string> roles)
    {
        var claims = new List<Claim>
        {
            new("sub", user.Id),
            new("email", user.Email ?? string.Empty),
            new("name", user.FullName),
            new("jti", Guid.NewGuid().ToString()),
            new("sstamp", user.SecurityStamp ?? string.Empty)
        };
        if (user.EmployeeId is { } empId) claims.Add(new Claim("employee_id", empId.ToString()));
        claims.AddRange(roles.Select(r => new Claim("role", r)));

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_settings.Secret));
        var expires = DateTime.UtcNow.AddMinutes(_settings.AccessTokenMinutes);

        var token = new JwtSecurityToken(
            issuer: _settings.Issuer,
            audience: _settings.Audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: expires,
            signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));

        return (new JwtSecurityTokenHandler().WriteToken(token), expires);
    }

    public string CreateTwoFactorChallengeToken(ApplicationUser user)
    {
        var claims = new List<Claim>
        {
            new("sub", user.Id),
            new("sstamp", user.SecurityStamp ?? string.Empty),
            new("purpose", "2fa"),
            new("jti", Guid.NewGuid().ToString())
        };
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_settings.Secret));
        var token = new JwtSecurityToken(
            issuer: _settings.Issuer,
            audience: _settings.Audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: DateTime.UtcNow.AddMinutes(5),
            signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    public (string UserId, string SecurityStamp)? ValidateTwoFactorChallengeToken(string token)
    {
        if (string.IsNullOrWhiteSpace(token)) return null;
        try
        {
            var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
            var principal = handler.ValidateToken(token, new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = _settings.Issuer,
                ValidateAudience = true,
                ValidAudience = _settings.Audience,
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_settings.Secret)),
                ValidateLifetime = true,
                ClockSkew = TimeSpan.FromSeconds(15)
            }, out _);

            if (!string.Equals(principal.FindFirst("purpose")?.Value, "2fa", StringComparison.Ordinal))
                return null;

            var sub = principal.FindFirst("sub")?.Value;
            var sstamp = principal.FindFirst("sstamp")?.Value ?? string.Empty;
            return string.IsNullOrEmpty(sub) ? null : (sub, sstamp);
        }
        catch
        {
            return null;
        }
    }

    public string GenerateRefreshToken() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    public string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
