# Sao lưu định kỳ đồng thời SQL Server database (NovaCRM.bak) và thư mục uploads (uploads.tar.gz) trên Windows.
# Ví dụ chạy thủ công hoặc Windows Task Scheduler:
#   powershell -ExecutionPolicy Bypass -File d:\NovaCRM\scripts\backup.ps1 -RetentionDays 14
param(
    [string]$BackupDir = "",
    [int]$RetentionDays = 14
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($BackupDir)) {
    $BackupDir = Join-Path $RootDir "backups"
}

$EnvFile = Join-Path $RootDir ".env"
if (Test-Path $EnvFile) {
    Get-Content $EnvFile | ForEach-Object {
        if ($_ -match '^\s*([^#][^=]+)=(.*)$') {
            [Environment]::SetEnvironmentVariable($Matches[1].Trim(), $Matches[2].Trim(), "Process")
        }
    }
}

$SaPassword = $env:SA_PASSWORD
if ([string]::IsNullOrWhiteSpace($SaPassword)) {
    throw "Thiếu SA_PASSWORD (cấu hình trong .env hoặc biến môi trường)."
}

$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$TargetDir = Join-Path $BackupDir $Stamp
New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null

Write-Host "[1/3] Đang sao lưu SQL Server NovaCRM..."
docker exec novacrm-sqlserver /opt/mssql-tools18/bin/sqlcmd `
    -S localhost -U sa -P $SaPassword -C -b `
    -Q "BACKUP DATABASE [NovaCRM] TO DISK = N'/var/opt/mssql/data/NovaCRM_$Stamp.bak' WITH COPY_ONLY, COMPRESSION, CHECKSUM, INIT;"

docker cp "novacrm-sqlserver:/var/opt/mssql/data/NovaCRM_$Stamp.bak" (Join-Path $TargetDir "NovaCRM.bak")
docker exec novacrm-sqlserver rm -f "/var/opt/mssql/data/NovaCRM_$Stamp.bak"

Write-Host "[2/3] Đang sao lưu thư mục uploads..."
docker run --rm `
    -v novacrm_uploads:/source:ro `
    -v "${TargetDir}:/backup" `
    alpine:3.20 tar -czf /backup/uploads.tar.gz -C /source .

Write-Host "[3/3] Dọn dẹp bản sao lưu cũ hơn $RetentionDays ngày..."
$Cutoff = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -Path $BackupDir -Directory | Where-Object { $_.LastWriteTime -lt $Cutoff } | Remove-Item -Recurse -Force

Write-Host "Hoàn tất sao lưu tại: $TargetDir"
