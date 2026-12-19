# Windows Desktop Experience

Windows 配布物は PyInstaller onedir 形式の `TokieEditor-Windows.zip` です。
展開した `TokieEditor` フォルダー内の `TokieEditor.exe` を起動してください。
`_internal` と `TokieWorker.exe` は同じフォルダーに保持します。
WebView2 Runtime が必要です。動画書き出しには従来の FFmpeg 等の設定が必要です。
プロジェクトと素材はアプリのフォルダー外に保存してください。

## ローカルビルド

Windows の PowerShell で `scripts/windows/Setup-Windows.ps1` に従って依存関係を準備し、
`scripts/windows/Build-PortableZip.ps1` を実行します。
出力は `dist/TokieEditor-Windows.zip` です。

## 更新

更新確認は既存の更新画面から行います。適用前にプロジェクトを保存してください。
GitHub Releases には `TokieEditor-Windows.zip` 一個を配置します。
更新用のファイル一覧は ZIP 内の `TokieEditor/.tokie-update-index.json` に含まれます。
GitHub API が返す ZIP の SHA-256 とサイズを使用します。
新しい版の Windows 更新パッケージはサイズと SHA-256 を検証します。
ファイル一覧がある場合は一致するローカルファイルを再利用し、変更分を
ZIP のバイト範囲から取得して各ファイルの SHA-256 を確認します。
範囲取得が使えない場合や変更数が多い場合は ZIP 全体を取得します。
更新ヘルパーは旧フォルダーを退避し、新版の WebView2 起動とバージョン通知を確認します。
確認できない場合は旧フォルダーを復元します。成功時のバックアップは隣接する
`.previous-*` フォルダーに残ります。

旧単一 EXE 版から onedir 版への初回移行は ZIP を別フォルダーに展開してください。
旧版の更新機構には新形式への移行機能がありません。
0.67.1 以前の onedir 版から ZIP 単独配布方式への移行も手動展開が必要です。
以降の onedir 版は同形式の更新パッケージを使用します。
更新先の親フォルダーへの書き込み権限が必要です。

設定、WebView2 プロファイル、起動・更新ログは
`%LOCALAPPDATA%\TokieEditor` に保存します。
Minecraft 固有機能は既存の独立プラグインで管理します。
