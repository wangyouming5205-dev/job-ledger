$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($PSScriptRoot)
if ($root.StartsWith('C:', [StringComparison]::OrdinalIgnoreCase)) { throw '项目路径不正确。' }
$file = Join-Path $root '.runtime\server.json'
if (Test-Path -LiteralPath $file) {
    $info = Get-Content -LiteralPath $file -Raw -Encoding UTF8 | ConvertFrom-Json
    $process = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + [int]$info.pid) -ErrorAction SilentlyContinue
    if ($process -and $process.Name -eq 'node.exe' -and $process.CommandLine.Contains((Join-Path $root 'server.mjs'))) { Stop-Process -Id $process.ProcessId }
}
Write-Host '本项目的本地服务已停止。'
