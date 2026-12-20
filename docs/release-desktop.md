# Windows 正式公開手順

## 方針

本番秘密鍵はローカルの暗号化保管庫に置きます。GitHub Actions は公開鍵と署名済み資材だけを扱います。公開鍵は `scripts/keys/production-update.pub` に固定し、指紋は `scripts/local_release.py` で照合します。鍵交換は別途レビューと移行計画が必要です。

GitHub の設定、push、PR、merge、タグ、ドラフト作成、公開にはそれぞれ所有者の明示承認が必要です。既存の v0.68.1 は保持します。

## GitHub の設定

承認後、desktop-release と desktop-publish の必須承認者を ShigureRune に設定し、自己承認を許可して管理者の回避を禁止します。両環境を main のみに制限します。v* タグの作成・更新・削除を ruleset で制限し、許可する発行者を限定します。Actions の既定権限を読み取りにします。

main の PR と verify チェックを維持します。署名・公開スクリプトとワークフローの変更をレビュー対象にします。個人開発のため、実行者本人による手動承認を許可します。

公開ワークフローは main からの手動実行専用です。事前検査が環境保護とタグ ruleset を取得できない場合は停止します。外部 PR では通常の読み取り専用 CI だけを実行します。

## ローカル資材の作成

1. 統合後の SHA、版番号、公開鍵指紋を確認します。squash / rebase した場合は統合後の SHA を使用します。
2. 対象 SHA のクリーンな作業ツリーで全回帰試験を実行し、結果を ZIP に保存します。署名用ツールとビルド依存をインストールした Windows 環境を使用します。
3. 次の例のパスと SHA を実値に置き換えます。出力先は新規のリポジトリ外ディレクトリです。

```powershell
python scripts/build_local_release.py --version 0.68.2 --commit <FULL_SHA> --output <STAGING_DIR> --test-results <TEST_RESULTS_ZIP>
python scripts/local_release.py seal --directory <STAGING_DIR> --version 0.68.2 --commit <FULL_SHA> --key <ENCRYPTED_P8_PATH>
python scripts/local_release.py verify --directory <STAGING_DIR> --version 0.68.2 --commit <FULL_SHA>
```

署名時だけ本人が対話端末でパスフレーズを入力します。鍵は暗号化 PKCS#8 のまま保管し、パスフレーズを引数・環境変数・ログに入れません。署名はマニフェストと配布資材全体のハッシュを含む provenance に対して行います。署名前後の資材と EXE の固定公開鍵を検証します。失敗したステージは公開せず、新規ディレクトリから調査します。

差分を作る場合は、検証済みの前版一式を `--previous-directory`、`--previous-version`、`--previous-commit` で指定します。前版の署名とハッシュを検証してから差分を生成します。初回 v0.68.2 の公開済み前版には索引がないため完全版を使用します。

## GitHub への受け渡し

1. 個別承認後に候補を push、PR、CI、merge し、統合後 SHA にタグを作成します。
2. 統合後 SHA で資材を作成・署名・検証します。provenance の SHA-256 を別経路で記録します。
3. ドラフト作成の承認後、検証した資材のみを GitHub のドラフトへアップロードします。秘密鍵とパスフレーズは送信しません。アップロード対象は完全版、任意の差分、マニフェスト、両署名、provenance、SHA256SUMS、ノート、ライセンス、テスト結果です。公開鍵ファイルはソースに含まれます。
4. main から公開ワークフローを手動実行し、タグ、完全 SHA、記録した provenance SHA-256 を入力します。検証と Windows ビルド確認後、desktop-release と desktop-publish を別々に承認します。
5. 公開ジョブはドラフトを取得し、署名・全資材・承認済みハッシュ・タグを確認して公開します。公開後も再取得して検証します。失敗時は状態を調査し、自動で上書きしません。

ドラフトは権限を持つ利用者が変更できるため、発行者を限定し、可能なら immutable releases を有効にします。公開直前と直後の検証で変更を検知します。公開後の不一致は直ちに運用担当者へ報告します。

## 移行と復旧

v0.68.1 を残して v0.68.2 を別フォルダーに手動展開します。別経路で公開鍵指紋と ZIP ハッシュを照合し、設定・プロジェクト・追加プラグインをバックアップして移行します。次版で Stable の差分更新、署名、再起動、バージョン確認を試します。

鍵紛失時は暗号化バックアップを復元します。漏洩時は公開を停止し、別経路で利用者に更新停止を案内します。旧公開鍵を信頼するアプリの失効は自動化されていません。新鍵への移行版と手動復旧を計画します。Authenticode は別の Windows 証明書署名です。
