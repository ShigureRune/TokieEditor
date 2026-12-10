# Minecraft UI Importer (experimental)

1. プラグイン管理で `plugins/minecraft-ui-importer.json` を開き、登録・有効化・実行。
2. 手元の Java Edition クライアント JAR またはリソースパック ZIP を選ぶ。
3. GUI画像を検索・選択し、タイムラインに追加する。

既存画像アイテム・ローカル素材キャッシュを再利用。GUI PNGのみ。旧式アトラスは画像全体を追加する。フォント、HUDの数値編集、GUI自動組立、Bedrock、ZIP64は未対応。Deflateにはブラウザの DecompressionStream (deflate-raw) が必要。JARコード実行・外部通信なし。アーカイブ128MiB、PNG8MiB、4096×4096以内。ゲーム素材は同梱しない。

テスト: `node --test tests/minecraft-ui-importer.test.cjs tests/tokie-plugins.test.cjs`。
