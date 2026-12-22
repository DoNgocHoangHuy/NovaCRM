namespace NovaCRM.Domain.Common;

/// <summary>Vi phạm quy tắc nghiệp vụ (API trả về 400).</summary>
public class DomainException(string message) : Exception(message);
