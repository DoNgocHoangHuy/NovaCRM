using NovaCRM.Application.Common;
using NovaCRM.Domain.Common;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace NovaCRM.API.Middleware;

/// <summary>Chuyển exception nghiệp vụ thành phản hồi ProblemDetails (RFC 9457) với mã HTTP phù hợp.</summary>
public class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        var isUniqueViolation = exception is DbUpdateException dbEx && IsUniqueConstraintViolation(dbEx);

        var (status, title, detail) = exception switch
        {
            NotFoundException => (StatusCodes.Status404NotFound, "Không tìm thấy", exception.Message),
            DomainException => (StatusCodes.Status400BadRequest, "Yêu cầu không hợp lệ", exception.Message),
            ConflictException => (StatusCodes.Status409Conflict, "Xung đột dữ liệu", exception.Message),
            DbUpdateConcurrencyException => (StatusCodes.Status409Conflict, "Dữ liệu đã bị thay đổi bởi người khác", "Dữ liệu đã được cập nhật bởi người dùng khác. Vui lòng tải lại trước khi lưu."),
            DbUpdateException when isUniqueViolation => (StatusCodes.Status409Conflict, "Dữ liệu bị trùng lặp", "Bản ghi với mã, email, mã số thuế hoặc liên kết này đã tồn tại trong hệ thống."),
            ForbiddenException => (StatusCodes.Status403Forbidden, "Không có quyền truy cập", exception.Message),
            UnauthorizedException => (StatusCodes.Status401Unauthorized, "Chưa xác thực", exception.Message),
            _ => (StatusCodes.Status500InternalServerError, "Lỗi hệ thống", "Đã xảy ra lỗi. Vui lòng thử lại sau.")
        };

        if (status == StatusCodes.Status500InternalServerError)
            logger.LogError(exception, "Lỗi không mong đợi khi xử lý {Method} {Path}", context.Request.Method, context.Request.Path);

        var problem = new ProblemDetails
        {
            Status = status,
            Title = title,
            Detail = detail,
            Instance = context.Request.Path
        };
        problem.Extensions["correlationId"] = context.TraceIdentifier;

        context.Response.StatusCode = status;
        await context.Response.WriteAsJsonAsync(problem, ct);
        return true;
    }

    private static bool IsUniqueConstraintViolation(DbUpdateException ex)
    {
        if (ex.InnerException is SqlException sqlEx && (sqlEx.Number == 2601 || sqlEx.Number == 2627))
            return true;
        var msg = ex.InnerException?.Message ?? ex.Message;
        return msg.Contains("UNIQUE constraint failed", StringComparison.OrdinalIgnoreCase)
            || msg.Contains("duplicate key", StringComparison.OrdinalIgnoreCase);
    }
}
