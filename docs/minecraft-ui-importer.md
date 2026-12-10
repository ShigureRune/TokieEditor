# Minecraft UI / Audio Importer (experimental) v0.2.0

1. プラグイン管理で `plugins/minecraft-ui-importer.json` を開き、登録または更新・有効化・実行。
2. Java EditionクライアントJAR、リソースパックZIP、またはPCのMinecraft `assets` フォルダ（indexesとobjectsを含む）を選ぶ。assetsはインデックスを選択する。
3. GUI画像・音源で絞り込み、ファイル名で検索。OGGは試聴できる。選択した素材をタイムラインに追加する。

音源は既に端末に保存されているOGGのみ。インデックスからハッシュ名を解決し、存在とサイズを確認、Web Cryptoが利用可能ならSHA-1も照合する。未ダウンロードの音源は取得しない。sounds.jsonのイベント名やランダム再生設定の解決は未対応。ブラウザのOGGデコードおよびフォルダ選択対応が必要（iOS等は環境依存）。音源変換なし。既存音声アイテム・素材キャッシュを利用。

GUIはPNGのみ。旧アトラスの切り出し、HUD編集、フォント、Bedrock、ZIP64は未対応。DeflateにはDecompressionStream (deflate-raw) が必要。JARコード実行・外部通信なし。アーカイブ128MiB、PNG8MiB、4096×4096以内、OGG64MiB、インデックス16MiB以内。ゲーム素材は同梱しない。

テスト: `node --test tests/minecraft-ui-importer.test.cjs tests/tokie-plugins.test.cjs`。

## v0.3.0: 3D Billboard particles

JAR/ZIPの `assets/<namespace>/textures/particle/` から単体PNG（64×64以内）を選択し、3Dパーティクルとして追加。RGBAを粒子設定に保存し、プロジェクトの保存・Undo経路を再利用。粒子ごとにXYZ・寿命・重力・拡散を決定論的に計算し、カメラ投影後に正面向きの画像を描画する。平行投影/透視投影・独立カメラに対応する設計。粒子間の奥行き順のみ（他の3D物体とのピクセル単位の遮蔽なし）。アトラス・particle JSONのアニメーション・Minecraft固有挙動の再現・FFmpeg直接書き出しは未対応。ブラウザ描画/書き出し実機未検証。

## プラグインの有効化条件

Minecraft専用機能は登録済みかつ有効な `minecraft-ui-importer` 定義が必要。GUIは0.1.0以上、音源は0.2.0以上、3D粒子は0.3.0以上。無効化・削除時は粒子一覧/インスペクター/描画/追加・変更コマンド/複製・貼り付け/プリセット挿入を制限。既存プロジェクトの粒子データは保持し、再有効化すると再描画する。通常の画像・音声として既に読み込んだ素材は保持し、時描の標準機能で編集可能。書き出し側のプラグイン状態引き継ぎは未検証。

## v0.4.0 粒子定義とモーション
`assets/<namespace>/particles/*.json` のテクスチャ参照をローカルJAR/ZIPから解決。最大32枚・RGBA合計262144文字。炎・煙・ハート・ポータルの4種は研究用JARで確認したJavaクラスの挙動を参考にした独自近似モーション（時描座標）。未対応の粒子は汎用モーションと固定ランダムスプライト。煙は寿命に沿ったフレーム切り替え。Javaクラスの直接実行・自動変換・完全な物理再現はしない。v0.4.0定義の有効化が必要。既存のv0.3.0の単体粒子は引き続き利用可能。
