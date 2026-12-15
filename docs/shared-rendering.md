# 共通レンダリング Phase 1

目標: 通常プレビューの素材・エフェクトを固定フレームでも同じ意味で評価できる構造にする。

- engine/renderer/frame.js: 時刻に対する activeClips / sampleScene。開始時刻を含み終了時刻を含まない。レイヤー・ID順、主要映像素材、任意の圧縮評価を集約する。入力配列は変更しない。
- プレビュー: showFrame が sampleScene を使用。従来の DOM/WebGL 描画順、非表示レイヤー規則、操作・再生を維持。
- ブラウザ内書き出し: 同じ sampleScene を使用。既存の対応判定・素材範囲制限を保つ。動画シーク・既存V6メッシュ待機・Canvas描画の完了後、confirm の commit でエンコーダーへ渡す。
- PC Chromium: TokieOfflineFrames.frameAt が同じサンプラーと confirm を使用。映像素材準備、WebGL settle、画面更新、立体字幕検証の成功後にPython側がPNGを取得する。
- confirm: prepare → draw → settle → present → validate → commit。非同期工程を順番に待ち、エラー・中断後は後続工程を開始しない。PCのbusyガードとブラウザrunFramesの直列実行は維持。

## 残課題

DOM/WebGLとCanvasの画素合成そのものは未統合。素材・パーティクル・フィルター・音声効果、解像度の制限は変わらない。非表示レイヤーの経路差も要検証。後続Phaseで共通描画コマンドと合成サーフェスを実装し、プレビュー/出力の画素比較を追加する。実時間録画に戻さない。

## Phase 2A

共通粒子予算（最大6アイテム・2400コスト）と下位レイヤー燃焼ポリゴンを engine/renderer/effects.js に集約。既存 EnvironmentParticles の描画関数、粒子時刻、風、連鎖、ビルボード投影を確定描画に接続。平面フィルターは既存のCSS定義を出力ピクセルに変換しCanvas合成で適用。素材付着・素材自身の燃焼・立体字幕の複合フィルターおよび燃焼マスクは未対応のまま明示拒否。光源・深度・フィルターの画素完全一致は未保証。Phase 2Bで残りを統合する。
