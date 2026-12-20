[CmdletBinding()]
param([switch]$InstallBrowser)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Set-Location $repo
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 22 以降を先にインストールしてください。' }
if (-not (Get-Command py -ErrorAction SilentlyContinue)) { throw 'Python Launcher と Python 3.12 を先にインストールしてください。' }
$nodeMajor = [int](& node -p "Number(process.versions.node.split('.')[0])")
if ($nodeMajor -lt 22) { throw 'Node.js 22 以降が必要です。' }
node --version
py -3.12 --version
py -3.12 -m pip install --upgrade pip
py -3.12 -m pip install Pillow -r scripts/requirements-desktop.txt pyinstaller playwright
if ($InstallBrowser) { py -3.12 -m playwright install chromium }
Write-Host '依存関係の準備が完了しました。ブラウザ検証を行う場合は -InstallBrowser を指定してください。'
