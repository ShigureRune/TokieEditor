# Windows 更新マニフェスト v2

正式な GitHub Release の `TokieEditor-Update.json` を使用します。Stable は公開済み安定版、Preview は公開済み安定版と prerelease を対象にします。SemVer の優先順位が現在版以下なら適用しません。ビルドメタデータは比較に使用しません。

## 配布ファイル

- `TokieEditor-Windows.zip` は onedir 完全版です。`TokieEditor/.tokie-update-index.json` に各ファイルの ZIP 内位置を収録します。
- `TokieEditor-Update.json` は `schema: 2`、`version`、`package` の `size` と `sha256`、`entries` を持ちます。
- 各 entry は `TokieEditor/` から始まる `path`、展開後の `size` と `sha256`、ZIP の `method`、圧縮データの `offset` と `compressedSize` を持ちます。対応方式は stored と deflate です。
- `TokieEditor-Delta.zip` は指定された直前版からの変更ファイルと `delta.json` を含みます。マニフェストの `delta` に `baseVersion`、`size`、`sha256` を記録します。前版がない場合は差分ZIPを生成せず、`delta` を省略します。
- `SHA256SUMS.txt`、リリースノート、ライセンス一覧、テスト結果も生成します。

同じ版からの更新では差分 ZIP を使用できます。飛び越し更新では完全版 ZIP の範囲取得で変更分だけを取得します。範囲取得が使えない場合や変更数が多い場合は完全版を検証して展開します。破損したローカルファイルは一致とみなしません。新しいフォルダーは新版の一覧から構成するため廃止ファイルは残りません。

## 信頼と検証

GitHub API の対象を `ShigureRune/TokieEditor` に固定し、タグ、公開状態、アセット名、配布 URL、サイズ、GitHub の SHA-256 を確認します。HTTPS のリダイレクト先も許可ホストに限定します。マニフェストは GitHub のアセットダイジェストで検証し、完全版・差分版のダイジェストと結び付けます。更新時には展開パス、重複、サイズ、ファイルハッシュを確認し、起動確認前に旧フォルダーを退避します。

SHA-256 は完全性確認に使用します。正式版はビルド時に Ed25519 公開鍵を固定し、`TokieEditor-Update.sig` を必須とします。公開鍵未設定、署名欠落、不正署名では更新を拒否します。署名はマニフェストの生バイト列に対する Ed25519 署名の Base64 です。Authenticode による EXE 署名は別途証明書と署名工程が必要です。

## 更新時の動作

検証済みファイルをユーザーデータ領域に準備してから、保存状態と書き出し状態を再確認します。更新ヘルパーは排他ロックを取得し、旧版を `.previous-*` に退避します。新版の GUI 読み込み完了と実バージョンの通知が一致した場合に成功とします。失敗時は旧版を復元します。`plugins`、`projects`、`materials`、`user-data` や本体フォルダー直下の追加ファイルは衝突を検査して引き継ぎます。WebView の設定とプラグイン登録は `%LOCALAPPDATA%\TokieEditor` に保持されます。

通信切断時の不完全な取得は適用しません。検証済みの準備済みファイルは次回確認時に再検証できます。終了時更新の予約は再起動をまたいで復元しません。ログは `%LOCALAPPDATA%\TokieEditor\desktop.log` と `updates/history.json` に保存します。

## 署名前の資材準備

ローカルの `build_local_release.py` が固定公開鍵を埋め込んだビルドと未署名の中間資材を作成します。本人が `local_release.py seal` でマニフェストと、全配布資材のハッシュを含む `release-provenance.json` に署名します。GitHub は署名済みドラフトだけを検証して公開します。完全版と差分は署名済みマニフェストのハッシュに結び付きます。公開手順は release-desktop.md を参照してください。
