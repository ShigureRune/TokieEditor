# 表面色と体積光の切り分け
Base: 42aaf2de11e5a496250ff043a71f516c3ea6db5a (PR #221), 2026-12-14 JST.
## 既存実装の確認
- tokie-light-render.js 44–55: depthFogが霧の強度、距離、色からFogExp2用の密度/色を生成。volumetricFogとは別。index.html 2574–2575で物体行に設定、renderer/scene.js 374–375でFogExp2を適用する。
- tokie-model-preview.js 1027–1046: GLBの直接光をネイティブThreeライトで描画。scene.js 288–291: 有効なタイムライン照明下ではスタジオ照明を外す。青い直接照明で赤の拡散反射が減ること自体は正常で、白の補助照明は既存ambientで設定可能。
- renderer/core.js 288–390: 体積光は別途加算合成。青い光芒も表面色を変え得る。現時点でユーザーのスクリーンショットの主因は未確定。
## Ray実コード参照
ユーザー提供 Ray-0.1.0a0-32fd0a4-nightly(2).zipを再読。shaders/lib/sky/volumetrics.glsl 270–284,308: 媒体の光と消散、散乱積分と透過率を別に保持。shaders/program/sky/fog_apply.fsh 413: 表面放射輝度を透過率で減衰させ散乱を加える。shaders/lib/surface/lighting.glsl 85–94,109–133: 材質albedoと入射光を組み合わせる。Tokieは現行FogExp2・加算合成の近似を維持し、統一物理積分を実装済みとはしない。Rayコード転載なし。
## 今回の実装
- fogSurfaceStrengthは既存光源スキーマ/キー/UIを再利用。100%は旧出力、0%は距離霧のみ無効。25%は消散係数1/4、FogExp2密度1/2。複数霧の色重みも同時に低減。体積散乱・直接照明・従来霧は変更しない。
- 新規テストで数値互換、複数霧、アニメーション、GLB色往復、白/青光と距離霧を独立比較。実行結果はCIで別途確認。実際のタイムライン再現、遮蔽と体積光の重なり、iPhone/出力は未検証。
- main/Pages/版番号変更なし。EXEはv1.0.0まで停止。
