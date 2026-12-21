# 本編MCP接続

接続状態、プロジェクト概要、アイテム設定、固定フレームの取得と、本人確認付きの本編編集に対応します。

1. アプリと `python scripts/thumbnail_mcp.py` を起動するMCPクライアントに、同じランダムな32文字以上の `TOKIE_MCP_TOKEN` を環境変数で渡します。キーを共有設定やログに保存しないでください。
2. ポートを変更する場合は両方に `TOKIE_PORT` を設定します。既定は8765です。
3. 時描のツールメニューから「本編MCP接続」を選び、同じキーを入力します。
4. MCPツール `tokie_status` で接続状態を取得します。「本編MCP切断」で終了します。

既存のサムネ接続は `TOKIE_THUMBNAIL_BRIDGE_TOKEN` を引き続き使用します。本編の編集には時描側での確認が必要です。

## 読み取りツール

- `tokie_get_project` は解像度、再生位置、レイヤー数、アイテム数を返します。
- `tokie_get_items` は `offset`、`limit`（1～50）、任意の `kind` を受け取ります。次のページは `nextOffset` を指定します。大きな設定は `omitted` に記録して省略します。
- 素材のバイナリやファイルパスは返しません。サムネ編集中も本編の情報を返します。

- `tokie_get_frame` は PNG 画像を MCP の画像として返します。省略時は現在位置、`time` は秒単位です。再生を停止し、サムネ編集を閉じて実行してください。既存の固定フレーム描画を使用します。上限は 4096×2160 相当の画素数、Base64 で 48 MiB です。描画中はアプリを前面にしてください。

## 本編の編集

`tokie_preview_edit` は変更予定を返します。 `tokie_apply_edit` は同じ形式のコマンドを時描に送信し、画面で承認された場合だけ既存の一括編集と履歴を使って適用します。確認画面は120秒以内に操作してください。期限切れの場合は再要求してください。

```json
{"commands":[{"match":{"id":1},"set":{"text":"新しい字幕","props":{"opacity":80}}}]}
```

各コマンドは異なるアイテムIDを明示します。対応項目は `text`（字幕のみ）、`name`、`visible`、`props` の x / y / z / scale / rotation / opacity / color / fontSize です。1～20件まで指定できます。ロック中、アニメーション中の設定、サムネ編集中は既存の検証に従って拒否します。プレビュー時点の状態は適用時に再確認してください。

## 再生位置と履歴

- `tokie_seek` に `{"time":1.25}` を渡すと、停止中の本編を指定秒へ移動します。タイムライン外は拒否します。
- `tokie_history` に `{"direction":"undo"}` または `{"direction":"redo"}` を渡すと、一括編集履歴の操作を時描側で確認します。履歴の対象が変わっている場合は既存の保護処理で停止します。
- 履歴操作の確認期限は120秒です。通常の編集操作すべてを履歴から戻せるわけではありません。

## Codex から接続する

Windows ポータブル版では、同じフォルダーにある `TokieWorker.exe --mcp` を stdio サーバーとして起動します。通常の編集画面は `TokieEditor.exe` です。ソース版では `python scripts/speech_bridge.py --mcp` を使用できます。

Codex のユーザー設定 `config.toml` に、実際の絶対パスを指定します。

```toml
[mcp_servers.tokie]
command = 'C:\path\to\TokieEditor\TokieWorker.exe'
args = ["--mcp"]
env_vars = ["TOKIE_MCP_TOKEN", "TOKIE_PORT"]
tool_timeout_sec = 150
```

ソース版の場合は `command` を Python の絶対パス、`args` を `["C:/path/to/repo/scripts/speech_bridge.py", "--mcp"]` にします。設定後に Codex を再起動し、`codex mcp list` で登録を確認します。

両方のプロセスに同じランダムな32文字以上の `TOKIE_MCP_TOKEN` を環境変数として渡してください。ポートの既定値は8765です。Windows では同じ PowerShell セッションから環境変数を設定して時描と Codex CLI を起動できます。既に起動している Codex には新しい環境変数が届かないため、終了してから起動してください。トークンは設定ファイルやチャットに書かず、時描の「本編MCP接続」で本人が入力します。接続を終えたら「本編MCP切断」を選びます。

パスワード管理ツールなどで生成したランダムな値を使う場合、PowerShell では次のように入力を隠して設定できます。実際の値はコマンドに書きません。

```powershell
$secret = Read-Host "MCP接続キー" -AsSecureString
$env:TOKIE_MCP_TOKEN = [System.Net.NetworkCredential]::new("", $secret).Password
$secret.Dispose()
Start-Process 'C:\path\to\TokieEditor\TokieEditor.exe'
codex
```

時描の接続画面には同じ値を入力します。作業終了後は PowerShell で `Remove-Item Env:TOKIE_MCP_TOKEN` を実行してください。

Codex の設定仕様は [公式リファレンス](https://developers.openai.com/ja-JP/docs/config-file/config-reference) を参照してください。クラウド実行環境からは PC の `127.0.0.1` に接続できません。時描と MCP サーバーは同じ PC で実行します。

## 既存JSONとスラッシュコマンド

- `tokie_preview_json` は既存の本編JSONコマンド配列を検証し、変更予定を返します。
- `tokie_apply_json` は同じ配列を時描側で確認してから適用します。追加、材質、光源、キーフレーム、次元操作など、既存エディターの対応コマンドを使用できます。
- `tokie_run_command` は `{"source":"/get #1"}` のように既存のコマンドを実行します。読み取り結果は `output.data` に返ります。変更を伴う操作は確認画面が表示されます。保存・解析などは既存の画面に処理を引き継ぎます。
- `/help` で使用可能なコマンドを確認できます。プラグイン操作には既存の有効化・検証ルールが適用されます。
- 確認は約285秒以内に操作してください。MCPから任意のJavaScript、Python、シェルを実行する機能はありません。
