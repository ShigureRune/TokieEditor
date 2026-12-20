[CmdletBinding()]
param([switch]$SkipBrowser)
$ErrorActionPreference = 'Continue'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$out = Join-Path $repo "windows-results/$stamp"
New-Item -ItemType Directory -Force -Path $out | Out-Null
Set-Location $repo
$results = [System.Collections.Generic.List[object]]::new()
$ffmpegLog = Join-Path $out 'ffmpeg-info.log'
foreach ($toolName in @('ffmpeg','ffprobe')) {
  $tool = Get-Command $toolName -ErrorAction SilentlyContinue
  if ($null -eq $tool) {
    "${toolName}: not found in PATH" | Add-Content -Encoding utf8 $ffmpegLog
    $results.Add([pscustomobject]@{name="${toolName}-diagnostic";status='not_found';log=(Split-Path $ffmpegLog -Leaf)})
  } else {
    "${toolName}: $($tool.Source)" | Add-Content -Encoding utf8 $ffmpegLog
    & $tool.Source -version 2>&1 | Add-Content -Encoding utf8 $ffmpegLog
    $results.Add([pscustomobject]@{name="${toolName}-diagnostic";status='found';path=$tool.Source;log=(Split-Path $ffmpegLog -Leaf)})
  }
}
function Invoke-Logged([string]$Name,[string]$Exe,[string[]]$CommandArgs) {
  $log = Join-Path $out "$Name.log"
  & $Exe @CommandArgs *> $log
  $code = $LASTEXITCODE
  $results.Add([pscustomobject]@{name=$Name;status=($(if ($code -eq 0) {'passed'} else {'failed'}));exitCode=$code;log=(Split-Path $log -Leaf)})
  Write-Host "$Name : exit $code (log: $log)"
}
Invoke-Logged 'node-tests' 'node' @('--test','tests/*.test.cjs')
Invoke-Logged 'python-tests' 'py' @('-3.12','scripts/windows/run_python_tests.py')
if (-not $SkipBrowser) {
  $browser = & py -3.12 -c "from playwright.sync_api import sync_playwright; p=sync_playwright().start(); import os; print(p.chromium.executable_path); p.stop()" 2>$null
  if ($LASTEXITCODE -eq 0 -and (Test-Path $browser)) {
    $env:TOKIE_REQUIRE_BROWSER_TEST='1'
    Invoke-Logged 'chromium-tests' 'py' @('-3.12','-m','unittest','discover','-s','tests','-p','test_*_browser.py')
    Remove-Item Env:TOKIE_REQUIRE_BROWSER_TEST -ErrorAction SilentlyContinue
  } else {
    $results.Add([pscustomobject]@{name='chromium-tests';status='not_run';reason='Playwright Chromium が未導入です。Setup-Windows.ps1 -InstallBrowser を実行してください。'})
  }
}
$results | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 (Join-Path $out 'TEST_RESULTS.json')
$summary = Join-Path $repo 'windows-results/latest.zip'
if (Test-Path $summary) { Remove-Item $summary -Force }
Compress-Archive -Path (Join-Path $out '*') -DestinationPath $summary -CompressionLevel Optimal
Write-Host "結果をまとめました: $summary"
if ($results.Where({$_.status -eq 'failed'}).Count -gt 0) { exit 1 }
