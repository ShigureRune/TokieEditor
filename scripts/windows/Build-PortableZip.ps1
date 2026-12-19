[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Set-Location $repo
if ($env:OS -ne 'Windows_NT') { throw 'Windows 上で実行してください。' }
pyinstaller --clean --noconfirm tokieeditor.spec
if ($LASTEXITCODE -ne 0) { throw "PyInstaller failed: $LASTEXITCODE" }
python scripts/windows/package_portable.py
if ($LASTEXITCODE -ne 0) { throw "Portable packaging failed: $LASTEXITCODE" }
Get-FileHash 'dist/TokieEditor-Windows.zip' -Algorithm SHA256 | Format-List
