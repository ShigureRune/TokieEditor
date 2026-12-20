# CHANGELOG

## 0.68.4 — Screen rendering

- 平面スクリーンへの照明を追加。入れ子と固定出力にも反映。
- 奥行きが交差する2件の透明GLB・V6字幕を画素ごとの深度で合成。
- 分離した透明立体素材と不透明素材の混在に対応。
- スクリーン内の連続した不透明V6字幕とGLBで共有深度を利用。
- 対応する次元内光源を立体素材に適用し、単独V6字幕の不透明度に対応。
- スクリーン内の平面素材にも対応光源を適用。

## 0.68.3 — Windows startup fix

- 展開された同梱DLLのハッシュ確認と、同意に基づく制限解除を追加。

## 0.68.2 — Release candidate

- 本番鍵をローカルに保持し、更新マニフェストと配布資材の provenance を署名する公開手順を追加。
- GitHub Actions は署名済みドラフトを承認済み SHA と照合して公開します。

- 正式更新の Ed25519 公開鍵と署名を必須に変更。
- リリース用 Actions は鍵未設定時に停止。
- 公開工程を分離し、署名資材・承認済みコミットの検証を追加。
- デスクトップ、VOICEVOX、既存描画機能を継承。

## 0.68.1 — VOICEVOX streaming_talk and integrated release updates

- VOICEVOX `streaming_talk` 話者を話者一覧と試聴・合成の対象に追加しました。従来の `talk` スタイルと歌唱スタイルの除外は維持します。
- GitHub Releases の Stable / Preview 自動確認、変更ファイル単位の更新、再起動確認、ロールバックを通常配布版に統合しました。
- Windows ポータブル ZIP、更新マニフェスト、差分、ハッシュ、手動公開用Actionsを同期しました。

## 0.68.0 — Automatic Update System

- GitHub Releases の Stable / Preview 検出、SemVer 比較、ETag キャッシュと再試行を追加しました。
- 更新通知、設定、履歴、差分の事前取得と終了時更新を追加しました。
- マニフェスト検証、差分 ZIP、ユーザーフォルダー保護、起動確認と復元を拡張しました。
- 手動リリース用 Actions とローカル検証手順を整備しました。
