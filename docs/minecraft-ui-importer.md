# Minecraft UI / Audio Importer (experimental) v0.2.0

1. プラグイン管理で `plugins/minecraft-ui-importer.json` を開き、登録または更新・有効化・実行。
2. Java EditionクライアントJAR、リソースパックZIP、またはPCのMinecraft `assets` フォルダ（indexesとobjectsを含む）を選ぶ。assetsはインデックスを選択する。
3. GUI画像・音源で絞り込み、ファイル名で検索。OGGは試聴できる。選択した素材をタイムラインに追加する。

音源は既に端末に保存されているOGGのみ。インデックスからハッシュ名を解決し、存在とサイズを確認、Web Cryptoが利用可能ならSHA-1も照合する。未ダウンロードの音源は取得しない。sounds.jsonのイベント名やランダム再生設定の解決は未対応。ブラウザのOGGデコードおよびフォルダ選択対応が必要（iOS等は環境依存）。音源変換なし。既存音声アイテム・素材キャッシュを利用。

GUIはPNGのみ。旧アトラスの切り出し、HUD編集、フォント、Bedrock、ZIP64は未対応。DeflateにはDecompressionStream (deflate-raw) が必要。JARコード実行・外部通信なし。アーカイブ128MiB、PNG8MiB、4096×4096以内、OGG64MiB、インデックス16MiB以内。ゲーム素材は同梱しない。

テスト: `node --test tests/minecraft-ui-importer.test.cjs tests/tokie-plugins.test.cjs`。
