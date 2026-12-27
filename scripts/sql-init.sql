-- Khởi tạo CSDL NovaCRM và tài khoản ứng dụng ít quyền (không dùng sa cho backend).
IF DB_ID(N'NovaCRM') IS NULL
BEGIN
    CREATE DATABASE [NovaCRM];
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'$(DB_APP_USER)')
BEGIN
    DECLARE @createLogin nvarchar(max) =
        N'CREATE LOGIN ' + QUOTENAME(N'$(DB_APP_USER)') +
        N' WITH PASSWORD = ' + QUOTENAME(N'$(DB_APP_PASSWORD)', '''') +
        N', CHECK_POLICY = ON, DEFAULT_DATABASE = [NovaCRM];';
    EXEC sp_executesql @createLogin;
END
GO

USE [NovaCRM];
GO

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'$(DB_APP_USER)')
BEGIN
    DECLARE @createUser nvarchar(max) =
        N'CREATE USER ' + QUOTENAME(N'$(DB_APP_USER)') +
        N' FOR LOGIN ' + QUOTENAME(N'$(DB_APP_USER)') + N';';
    EXEC sp_executesql @createUser;
END
GO

-- Chỉ cấp quyền đọc/ghi dữ liệu + chạy EF Core Migration trên duy nhất DB NovaCRM (không có sysadmin/serveradmin).
IF IS_ROLEMEMBER('db_datareader', N'$(DB_APP_USER)') <> 1
    EXEC sp_addrolemember N'db_datareader', N'$(DB_APP_USER)';
IF IS_ROLEMEMBER('db_datawriter', N'$(DB_APP_USER)') <> 1
    EXEC sp_addrolemember N'db_datawriter', N'$(DB_APP_USER)';
IF IS_ROLEMEMBER('db_ddladmin', N'$(DB_APP_USER)') <> 1
    EXEC sp_addrolemember N'db_ddladmin', N'$(DB_APP_USER)';
GO
