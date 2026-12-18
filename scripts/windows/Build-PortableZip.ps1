[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Set-Location $repo
if ($env:OS -ne 'Windows_NT') { throw 'このスクリプトはWindows上で実行してください。' }
if (-not (Get-Command pyinstaller -ErrorAction SilentlyContinue)) { throw '先に scripts/windows/Setup-Windows.ps1 を実行してください。' }
pyinstaller --clean tokieeditor.spec
if ($LASTEXITCODE -ne 0) { throw "PyInstaller が失敗しました: $LASTEXITCODE" }
$exe = Join-Path $repo 'dist/TokieEditor.exe'
if (-not (Test-Path $exe)) { throw 'TokieEditor.exe が生成されていません。' }
$stage = Join-Path $repo 'dist/Tokie'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force -Path $stage,(Join-Path $stage 'licenses') | Out-Null
Copy-Item $exe $stage
py -3.12 scripts/windows/collect-license-metadata.py --output (Join-Path $stage 'licenses') pyinstaller pywebview py7zr
if ($LASTEXITCODE -ne 0) { throw 'Python依存関係のライセンス収集に失敗しました。' }
Copy-Item 'engine/vendor/three-r170/LICENSE' (Join-Path $stage 'licenses/three-r170-LICENSE.txt')
Copy-Item 'engine/vendor/three-r170/examples/jsm/libs/fflate-LICENSE' (Join-Path $stage 'licenses/fflate-LICENSE.txt')
Copy-Item 'engine/vendor/poly2tri-v6-LICENSE.txt','engine/vendor/clipper-v6-JSBN-LICENSE.txt','engine/vendor/clipper-v6-LICENSE.txt' (Join-Path $stage 'licenses')
@'
TokieEditor development build. Third-party package notices are in licenses/.
The application bundles its UI, engine, presets, assets and Python bridge in the EXE.
Microsoft Edge WebView2 Runtime is an OS prerequisite and is not included in this archive.
User settings and WebView2 profile are stored in %LOCALAPPDATA%\TokieEditor\WebView2.
Save projects and media files outside the extracted application folder.
'@ | Set-Content -Encoding utf8 (Join-Path $stage 'README.txt')
(Get-Content scripts/build_info.py | Select-String 'APP_VERSION').ToString() -replace '.*"([0-9]+\.[0-9]+\.[0-9]+)".*','$1' | Set-Content -Encoding ascii (Join-Path $stage 'VERSION.txt')
$zip = Join-Path $repo 'dist/TokieEditor-Windows-Portable-Rehearsal.zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -CompressionLevel Optimal
Get-FileHash $zip -Algorithm SHA256 | Format-List
Write-Host "Windows向けZIP予行演習を生成しました: $zip"
Write-Host 'WebView2 Runtime が必要です。現環境ではWindows起動検証を実施していません。'
