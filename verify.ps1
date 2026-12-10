param([switch]$Browser)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath($PSScriptRoot)
if ($projectRoot.StartsWith('C:', [StringComparison]::OrdinalIgnoreCase)) { throw '请将项目放到非 C 盘后执行。' }
$taskTemp = [IO.Path]::GetFullPath((Join-Path $projectRoot '.runtime\temp'))
if (-not $taskTemp.StartsWith($projectRoot + '\', [StringComparison]::OrdinalIgnoreCase)) { throw '临时路径越界。' }
[IO.Directory]::CreateDirectory($taskTemp) | Out-Null
$env:TEMP = $taskTemp
$env:TMP = $taskTemp
$env:TMPDIR = $taskTemp
$env:NODE_COMPILE_CACHE = Join-Path $taskTemp 'node-compile-cache'
$env:npm_config_cache = Join-Path $projectRoot '.runtime\npm-cache'
$nodePath = (Get-Command node -ErrorAction Stop).Source
Push-Location -LiteralPath $projectRoot
try {
    & $nodePath --input-type=module -e "await import('node:sqlite')"
    if ($LASTEXITCODE -ne 0) { throw 'Node.js 不支持内置 node:sqlite，请安装兼容版本。' }
    $sourceFiles = @('server.mjs', 'lib\store.mjs', 'public\app.js', 'extension\background.js', 'extension\observer.js', 'extension\content.js', 'extension\popup.js', 'tests\records.test.mjs', 'tests\browser-smoke.mjs', 'qa\cdp.mjs')
    foreach ($file in $sourceFiles) {
        & $nodePath --check (Join-Path $projectRoot $file)
        if ($LASTEXITCODE -ne 0) { throw ('语法检查失败：' + $file) }
    }
    & $nodePath --test (Join-Path $projectRoot 'tests\records.test.mjs')
    if ($LASTEXITCODE -ne 0) { throw '数据/API 测试失败。' }
    if ($Browser) {
        $chromePath = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
        if (-not (Test-Path -LiteralPath $chromePath)) { throw '浏览器测试需要默认路径下的 Chrome。' }
        & $nodePath (Join-Path $projectRoot 'tests\browser-smoke.mjs')
        if ($LASTEXITCODE -ne 0) { throw '隔离浏览器检查失败。' }
    }
    Write-Host '验证通过。测试数据与日志均保留在本项目目录。' -ForegroundColor Green
} finally { Pop-Location }
