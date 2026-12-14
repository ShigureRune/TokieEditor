# アンビエント星空 第1段階
Base 730c3bc6c303af13aaf49f40e22206a54bf31465 / PR #223。
## Ray実コード確認
ユーザー提供Ray-0.1.0a0-32fd0a4-nightly(2).zipの shaders/lib/sky/celestial.glsl 141–162: 天球格子、べき乗の星輝度、黒体色、時刻と地平線に応じた瞬き。164–174は天の川、183–193は夜空の合成と透過率・雨・昼夜による減衰。今回は独自の球面乱数カタログとCanvas描画に対応し、Rayコードや画像を転載しない。
## 既存との重複確認
engine/tokie-light-render.js の paintCelestials / celestialProjection、index.html drawCelestials とWeb exportの天空Canvasを再利用。既存の太陽/月は削除しない。星は天体円盤の後ろ。星専用のCanvasや新光源タイプは作らない。通常アンビエント、atPoint、native AmbientLight、GI、霧・影は変更なし。color/intensityで環境光を指定するためnightTint/nightStrengthの重複設定は導入しない。
## 実装
- ambientMode normal/stars、starVisible、starDensity 0–600（全天球カタログ件数は16倍、画面内の実数はFOV依存）、starSize .2–8px（1080p基準）、starTwinkle 0–100、starOpacity 0–100、starRotation -3600–3600度、starColorMode white/cool/mixed、horizonFade 0–100。
- 全天球の安定したハッシュ位置・輝度・色・瞬き位相、カメラ回転連動・並進不変。時刻はクリップ内時間。星の表示強度は照明強度とは別（intensity>0/enabledが表示条件、クリップフェードを反映）。地平線減光は上下対称な近似で、地面遮蔽ではない。
- 最大2星空×9600候補、画面外を除外、既存1280px天空Canvas上限。星を先に描き、太陽/月を後に描く。空の塗りつぶしなし。黒背景は既存プロジェクトに依存。夜向け例color #9db8ff、intensity 18。通常モード初期値維持。
- 実機FPS、実動画書き出し、天の川、太陽/月自動連動、HDR、雲、物理的な星光散乱は未検証/未実装。Nodeと必須Chromiumテスト追加、正式CI別途確認。main/Pages/版番号未変更、EXE停止継承。
