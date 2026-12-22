namespace NovaCRM.Application.Common;

public static class Roles
{
    public const string Admin = "Admin";
    public const string Manager = "Manager";
    public const string Sales = "Sales";

    /// <summary>Dùng cho [Authorize(Roles = Roles.Managers)].</summary>
    public const string Managers = Admin + "," + Manager;

    public static readonly string[] All = [Admin, Manager, Sales];
}
