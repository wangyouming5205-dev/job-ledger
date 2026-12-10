param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($PSScriptRoot)
if ($root.StartsWith('C:', [StringComparison]::OrdinalIgnoreCase)) { throw '项目及运行文件必须位于非 C 盘。' }
foreach ($name in @('.runtime\temp','.runtime\logs','.runtime\browser-cache','.runtime\browser-profile','.runtime\crashes')) { New-Item -ItemType Directory -Path (Join-Path $root $name) -Force | Out-Null }
$env:TEMP = Join-Path $root '.runtime\temp'
$env:TMP = $env:TEMP
$env:TMPDIR = $env:TEMP
$env:NODE_COMPILE_CACHE = Join-Path $root '.runtime\temp\node-compile-cache'
$env:npm_config_cache = Join-Path $root '.runtime\npm-cache'
$node = (Get-Command node -ErrorAction Stop).Source
$base = 'http://127.0.0.1:4317'
$online = $false
try { $health = Invoke-RestMethod ($base + '/healthz') -TimeoutSec 2; if ($health.service -ne 'job-ledger') { throw '端口被其他应用占用' }; $online = $true } catch { }
if (-not $online) {
    $child = Start-Process -FilePath $node -ArgumentList ('"' + (Join-Path $root 'server.mjs') + '"') -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput (Join-Path $root '.runtime\logs\server.log') -RedirectStandardError (Join-Path $root '.runtime\logs\server-error.log') -PassThru
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 300
        try { $health = Invoke-RestMethod ($base + '/healthz') -TimeoutSec 1; if ($health.service -eq 'job-ledger') { $online = $true; break } } catch { }
        $child.Refresh(); if ($child.HasExited) { break }
    }
    if (-not $online) { Get-Content -LiteralPath (Join-Path $root '.runtime\logs\server-error.log') -ErrorAction SilentlyContinue; throw '启动失败，请查看日志。' }
    @{ pid=$child.Id; root=$root } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root '.runtime\server.json') -Encoding UTF8
}
Write-Host ('投递记录器已启动：' + $base) -ForegroundColor Green
if (-not $NoBrowser) {
    $chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
    if (Test-Path -LiteralPath $chrome) {
        $argsList = @(('--user-data-dir="' + (Join-Path $root '.runtime\browser-profile') + '"'),('--disk-cache-dir="' + (Join-Path $root '.runtime\browser-cache') + '"'),('--crash-dumps-dir="' + (Join-Path $root '.runtime\crashes') + '"'),'--no-first-run','--no-default-browser-check',('--app=' + $base))
        Start-Process -FilePath $chrome -ArgumentList $argsList -WorkingDirectory $root -WindowStyle Normal
    } else { Write-Host '请在浏览器中打开上面的地址。' }
}
