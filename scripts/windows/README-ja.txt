TokieEditor Windows 検証キット

前提: Windows 10/11 x64、Node.js 22 以降、Python 3.12、PowerShell 5.1 以降。ブラウザ書き出しテストには FFmpeg 9.1 full build (gyan.dev) と ffprobe が PATH 上に必要です。検証スクリプトは両者の実行パスとバージョンをログへ記録しますが、自動インストールはしません。旧FFmpegでは機能を確認し、フレーム同期を維持した互換オプションを使います。
このキットは検証用ソースとスクリプトです。完成済みEXE配布物ではありません。

1. フォルダー内で PowerShell を開く。
2. 初回のみ: .\scripts\windows\Setup-Windows.ps1 -InstallBrowser
3. テスト実行: .\scripts\windows\Run-Verification.ps1
4. Windows ZIP 予行演習: .\scripts\windows\Build-PortableZip.ps1

結果は windows-results\latest.zip に集約されます。中には個別ログとTEST_RESULTS.jsonがあります。
検証キットのルートにある tokieeditor-integration.bundle は、GitHubへpushせずに統合ブランチの履歴を復元するためのGit bundleです。
Gitで復元する場合: git clone -b codex/integration-main-migration tokieeditor-integration.bundle TokieEditor

Build-PortableZip.ps1 は Windows 上で PyInstaller を実行し、dist\TokieEditor-Windows-Portable-Rehearsal.zip を作成します。
現状のデスクトップ版は WebView2 Runtime を必要とし、これはZIPに含めません。Windows側で未確認のまま「完全オフライン」とは扱いません。
ユーザー設定/WebView2プロファイルは %LOCALAPPDATA%\TokieEditor\WebView2 にあり、アプリの更新・展開先変更から独立します。プロジェクトや素材は別の場所に保存してください。
