# Tokie × Ray Shader 照明開発ロードマップ・次スレ引き継ぎ

更新日: 2026-12-14 (JST)
対象: ShigureRune/TokieEditor
現在の開発先: [PR #220](https://github.com/ShigureRune/TokieEditor/pull/220) / `codex/integration-v058`
Phase 4.1 実装コミット: `c686c71665b7483187c9f7bbc462391f456eef03`
Phase 4.2 実装コミット: `9b22a4bff8bbce87e2bc959fd7fe8f34ca358307`
Phase 4.3 実装コミット: `f7b6104de0a4d4273ac60852a07ecd480d47768b`
Phase 4.4a 実装コミット: `602a6f5f205153dcc510d524eac9f64dc0d51031`
Phase 4.4b 実装コミット: `e41a8e2e1f13b1e7a1acce37d46f603cdc4dc216`
Phase 4.4c 実装コミット: `9420b110e4c2765f77354cbb81e855adf1d388b4`
**現在の最優先: v0.58.0 実機フィードバックに基づくスポット／平行光の体積光露出・散乱バランス修正。main統合は保留。SSGIの開発自体はPhase 4.4cまで、次は4.4d。**
最終確認済み実装: `1bbebf5fe23cb0fafb3dacc7dc9e8b6d110de772`（この資料の更新コミットとは異なる）。
Pages試用元: `codex/ray-pages-preview`、公開確認済みSHA `1bbebf5fe23cb0fafb3dacc7dc9e8b6d110de772`。
main: `a3a3159d572b31ed43ce587461506e7071751dce`（未変更）。
この文書追加後は固定SHAでなく #220 の最新headを確認する。

## アンビエント星空（PR #223 の後続）

- `ambientMode:normal/stars`。既存最背面天空Canvasへ全周天球の星を追加。星数・サイズ・きらめき・表示強度・方位回転・色・地平線減光を既存スキーマ/キーで制御。月と太陽の後ろに合成し、環境光の色と強度は従来設定を利用。天の川・大気光・時刻連動・有限XYZ GPU連動・4.4dは未実装。
- 詳細 `docs/ray-lighting-research-ambient-stars.md`。正式CI・iPhone・実動画書き出しは別途確認。

## 太陽・月の外観（PR #222 の後続）

- ユーザー指示で外観を先行。`directionalMode: normal/sun/moon`、円盤の視直径・表示強度・光暈・月の位相と回転を追加。透明背景Canvasで天体を描き、平行光の方向/カメラ回転と連動する。既存の直接光・体積光・影・GIは維持。
- Ray実コード参照: `docs/ray-lighting-research-celestial-visual.md`。iPhone・本番export・正式CIは未確認。有限XYZフォグGPU連動と4.4dを削除・完了扱いしない。

## 表面色の切り分け（PR #221 の後続）

- `codex/surface-fog-balance-v058`: `fogSurfaceStrength`（0–100%、旧既定100%）で物体への距離霧を独立制御。0は距離霧のみ無効で、体積散乱と旧式霧は変えない。青色直接光による赤材質の暗化は物理的にも起こるため、材質の色を書き換えない。白色ambient追加は既存機能で対応可能。
- GLB往復・白/青照明・距離霧有無のChromium比較を追加。正式CI/iPhoneは未確認。体積光の加算色、実機再現シーンの原因確定、有限XYZ GPU、4.4dは残課題。詳細 `docs/ray-lighting-research-surface-fog.md`。

## 体積光バランス修正候補（PR #220 の後続）

- `codex/volume-balance-v058` で、光源別体積光強度と任意の実距離消散を追加。旧プロジェクトは従来値。新規スポット200%、新規平行光35%は未較正の試用初期値。実距離基準は0で旧方式、正値で有効（有効範囲100〜100000px）。
- 詳細・互換・試験範囲: `docs/ray-lighting-research-volume-balance.md`。正式CI・iPhone確認・赤色の切り分けが終わるまで完了扱いしない。有限XYZフォグGPU連動と4.4dは次段階。main/Pagesは変更しない。

## 最優先の引き継ぎ（2026-12-14 16:16 JSTの実機報告まで）

### 確認済み

- [PR #220](https://github.com/ShigureRune/TokieEditor/pull/220) は draft、main未統合。最新headは毎回APIで取得する。
- [正式CI 49232316730](https://github.com/ShigureRune/TokieEditor/actions/runs/49232316730): Node 689/689、Python通常75件中40実行・35スキップ、必須Chromium描画40/40、日本語V6グリフ回帰、Windows EXEビルド成功。リリースはスキップ。SSGI3光源の専用描画テストはChromiumで成功したが、実ハードウェアGPU・iPhoneのSSGI、品質・FPSを保証するものではない。
- [Pagesデプロイ 49232384322](https://github.com/ShigureRune/TokieEditor/actions/runs/49232384322) と [PagesブランチCI 49232385871](https://github.com/ShigureRune/TokieEditor/actions/runs/49232385871) 成功。公開URL https://shigurerune.github.io/TokieEditor/ 。ホーム画面版v0.58.0への更新をユーザーが確認。
- iPhoneでJSONによる球体・立方体・スポット・光源フォグの4アイテム生成、素材未接続0・未対応0を確認。旧式の一様ベールを除いた後に体積光が非常に薄くなり、`1bbebf5` の露出・アルファ修正後は光芒が以前より見える。16:15の画像ではスポットは依然暗め、16:16の画像では光源をディレクショナルに変更すると画面全体が強い青色、球体右下に暗い筋が見える。後者は遮蔽の可能性があるが、画像だけで遮蔽アルゴリズムの正しさを断定しない。両画像で光源強度220%、後者はX回転4°、Z回転-34°。同一光源種類だけを変えた厳密比較ではない。
- 立方体の赤色が青灰色に見える問題は未解決。青色照明・霧・材質を個別に切り分ける。旧式霧復活でごまかさない。

### 次の実装順序（mainは変更しない）

1. 現行の光源フォグ・体積光の露出を比較。 `engine/tokie-light-render.js` 8行目 `volumeLightStrength` は intensity/100 を0〜16に制限。148〜152行目 `directionalVolume` は half=clamp(hypot(width,height),500,10000)、range=2*half。1920×1080でrange約4405.8。スポットの比較設定は850。 `engine/renderer/lighting.js` 283〜291行目付近では正規化された光路長 ds に mediumDensity*2 を掛け、平行光は lightFalloff=1、スポットは1/(1+4*dot(q*metric,q*metric))。HG位相関数、円錐・箱の境界、影、深度クリップ、露出、透明Canvasの合成も含めて切り分ける。範囲の比だけで輝度の差を説明しない。
2. 光源別に体積光専用の調整（名称・範囲・初期値は設計検討）と、同じ媒体での散乱/吸収・距離の整合を検討。旧プロジェクト互換、光源直接照明強度と旧式エフェクトの動作は維持。前回修正のlinear coverage / premultiplied RGB / One-Oneを壊さない。 `index.html` drawModels の volumeBudget=2、スポット優先、`scene.js` の深度/影マップ、`core.js` の半解像度HDR合成と8bit退避を再利用。
3. 同一カメラ・同一媒体・同一物体で、光源種類だけを変えた比較テストを追加。黒背景上のピーク輝度・総輝度・飽和画素・遮蔽の内外・透明面コピー・直描画/低解像度経路を比較し、単純に明るくするだけでなく適切な調整幅を確保。 `tests/test_fog_ssgi_browser.py` の `test_volume_exposure_survives_transparent_canvas_copy` を維持。ユーザーのiPhoneで再確認する。
4. #193から統合済みの有限XYZフォグは独立CPU画面合成。まだGPU光源散乱/深度とは未連動。これを既存GPU体積光と統合する設計は別の段階で進める。局所密度場・光路と視線の透過率・サンプル予算を検討し、Ray ZIP実コードを直接参照して研究記録を残す。
5. 上記の問題が解決したら、Phase 4.4d（影付き二次面の直接拡散光・SSGI）へ復帰。4.5以降は下記ロードマップ通り。実機・性能・旧プロジェクト再読込・出力確認が揃うまでmain統合をしない。

### 再現用JSON（新規平行投影プロジェクト、コンソールに貼り付け）

```json
[
  {"addModels":[
    {"name":"Sphere","start":0,"length":10,"layer":0,"props":{"x":100,"y":0,"scale":100},"model":{"schema":"tokie-model/1","objects":[{"id":1,"shape":"sphere","name":"White Sphere","position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"color":"#eeeeee","roughness":0.75,"metalness":0,"emission":0}]}},
    {"name":"Cube","start":0,"length":10,"layer":1,"props":{"x":-180,"y":50,"rotationY":30,"scale":80},"model":{"schema":"tokie-model/1","objects":[{"id":1,"shape":"cube","name":"Red Cube","position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"color":"#db3030","roughness":0.75,"metalness":0,"emission":0}]}}
  ]},
  {"addLights":[
    {"name":"Spotlight","start":0,"length":10,"layer":3,"light":{"lightType":"spot","props":{"x":-160,"y":-240,"z":100,"rotationX":-19,"rotationZ":-34,"color":"#90cfff","intensity":220,"range":850,"autoRange":false,"angle":65,"softness":25,"giStrength":70,"shadows":true,"shadowStrength":80}}},
    {"name":"Volume Fog","start":0,"length":10,"layer":4,"light":{"lightType":"fog","props":{"fogMode":"volume","color":"#637a9b","intensity":180,"fogAnisotropy":0.45,"fogMultipleScattering":25,"fogDistance":1600}}}
  ]}
]
```

注意: このJSONは光源フォグ・体積光の比較用。影・霧ありのため現行SSGI適用条件外、CPU GIに退避。SSGI単独は [専用smoke](https://shigurerune.github.io/TokieEditor/tests/ssgi-webgl-smoke.html) を使う。有限XYZノイズフォグは `addParticles` の `particle.type="fog"`（別機能）。

## 開発ルール（必ず守る）

- ユーザー決定（2026-12-14）: v1.0.0までWindows EXEビルドを通常CIから除外。Node/Python/必須Chromium/V6回帰は維持。EXEビルドとその配布は `v1.0.0` タグのみで有効（以後の版の配布条件は改めて決定）。PyInstaller設定・ソースは削除しない。

- 毎回作業前に最新PR、関連ブランチ、現行コード、既存研究記録を確認。前スレが完全に引き継がれないことがあるため、同じ機能を二度作らない。
- #194〜#220 は直列の draft PR スタック。最新の先端から次の機能ブランチを作る。mainへのマージ、Pages公開、版番号変更は別途指示があるまで行わない。
- 既存機能・プロジェクト互換性・Canvas/mobile/exportフォールバックを維持。新しいオプションは原則として旧設定の見た目を変えない初期値。
- Ray実ファイルを必要な範囲で直接読み、ファイルパス・行番号・アルゴリズム・Tokieへの対応・差異を各Phaseの研究Markdownに記録。Rayのソース・テクスチャ等の直接転載をしない。参考資料はユーザー提供 `Ray-0.1.0a0-32fd0a4-nightly(2).zip` (Ray Shader License 1.0)。次スレでZIPにアクセスできなければその事実を明示し、確認できたふりをしない。
- 数値検証と正式Nodeテスト、GLSLコンパイル、実GPUのピクセル検証、FPS、動画出力を区別。試作品を製品完成と呼ばない。PRのベース差分・head・CI状態を確認。
- 進行中の別スタック #190〜#193（クロマキー、輪郭、霧のエフェクト化、有限XYZ密度ノイズ霧）を再実装しない。#193 `feat/volumetric-fog-v057` に `engine/tokie-volume-fog.js` あり。#189の立体メディアも別PR。統合は既存仕様を比較し、明示的に行う。

## 現在の実装済み試作（すべて未マージのdraft、2026-12-14確認）

| Phase | PR | 内容 |
|---|---|---|
| 1 | [#194](https://github.com/ShigureRune/TokieEditor/pull/194) | 光源選択・RGB露出共通化 |
| 2.1 | [#195](https://github.com/ShigureRune/TokieEditor/pull/195) | 適応シャドウ品質・光源選択 |
| 2.2 | [#196](https://github.com/ShigureRune/TokieEditor/pull/196) | スコープ付き複数光源影 |
| 2.3 | [#197](https://github.com/ShigureRune/TokieEditor/pull/197) | 接触硬化影近似 |
| 2.4 | [#198](https://github.com/ShigureRune/TokieEditor/pull/198) | 色付き透過影 |
| 3.1 | [#199](https://github.com/ShigureRune/TokieEditor/pull/199) | スポット体積光、24ステップ |
| 3.2 | [#200](https://github.com/ShigureRune/TokieEditor/pull/200) | 距離霧、カメラ深度クリップ |
| 3.3 | [#201](https://github.com/ShigureRune/TokieEditor/pull/201) | スポット光の遮蔽付きゴッドレイ |
| 3.4 | [#202](https://github.com/ShigureRune/TokieEditor/pull/202) | 平行光ゴッドレイ |
| 3.5 | [#203](https://github.com/ShigureRune/TokieEditor/pull/203) | RGB透過ゴッドレイ |
| 3.6 | [#204](https://github.com/ShigureRune/TokieEditor/pull/204) | 指数区間サンプリング |
| 3.7 | [#205](https://github.com/ShigureRune/TokieEditor/pull/205) | 独自32×32 Blue Noise |
| 3.8 | [#206](https://github.com/ShigureRune/TokieEditor/pull/206) | 静止・オフライン4位相履歴 |
| 3.9 | [#207](https://github.com/ShigureRune/TokieEditor/pull/207) | 半解像度体積光パス |
| 3.10 | [#208](https://github.com/ShigureRune/TokieEditor/pull/208) | 深度対応4点アップスケール |
| 3.11 | [#209](https://github.com/ShigureRune/TokieEditor/pull/209) | RGBA16F GPU履歴・8bit退避 |
| 3.12 | [#210](https://github.com/ShigureRune/TokieEditor/pull/210) | カメラ再投影TAA |
| 3.13 | [#211](https://github.com/ShigureRune/TokieEditor/pull/211) | 深度・分散による履歴制限 |
| 3.14 | [#212](https://github.com/ShigureRune/TokieEditor/pull/212) | 局所2次・3次散乱近似 |
| 4.1 | [#213](https://github.com/ShigureRune/TokieEditor/pull/213) | 平行光・不透明GLB間の一次反射GI |
| 4.2 | [#214](https://github.com/ShigureRune/TokieEditor/pull/214) | 点・スポット光の一次反射GI、有限遮蔽、GI専用光源情報 |
| 4.3 | [#215](https://github.com/ShigureRune/TokieEditor/pull/215) | 面積加重サンプル、方向別集約、CPU BVH |
| 4.4a | [#216](https://github.com/ShigureRune/TokieEditor/pull/216) | SSGI入力キャプチャAPI（通常描画未接続） |
| 4.4b | [#217](https://github.com/ShigureRune/TokieEditor/pull/217) | 明示有効化・単一非影平行光SSGIの描画試作 |
| 4.4c | [#218](https://github.com/ShigureRune/TokieEditor/pull/218) | 無影点/スポット光・深度法線対応4タップ合成（実GPU未確認） |

各PR本文と `docs/ray-lighting-research-phase*.md` は仕様・テスト・制約の一次資料。Phase 3.5〜3.14、4.1〜4.4cの個別研究記録は保存済み。

## Phase 4 ロードマップ（案、4.1〜4.3は試作済み）

- [x] 4.1 一次拡散反射・材質色・遮蔽判定（CPU試作）。
- [x] 4.2 ポイント・スポット光対応（CPU試作）。既存GIを拡張し、Three r170の距離減衰・スポットペナンブラ・有限遮蔽と同一光源IDのスコープを維持。GI強度0%初期値・キーフレーム対応。中心範囲外のGI専用光源情報を保持し、旧直接光の選択は変更しない。11テスト・119アサーションをV8簡易Node互換ハーネスで確認。正式Node/CI/GPU未確認。
- [x] 4.3 反射光サンプリング高品質化（CPU試作）。面積加重、8方向集約、最大32代表サンプル、CPU BVHによる遮蔽加速。16テスト・320アサーション（V8簡易Node互換）。2→512三角形の同一面で反射光低下98.42%→0.66%（数値比較）。受光中心・三角形中心近似、材質制限、光漏れの可能性は残る。実GPU/FPS未検証。
- [ ] 4.4 SSGI（途中）。4.4a入力バッファ、4.4b限定平行光、4.4c単一共通の無影点/スポット光・深度/法線対応4タップ合成。?ssgi=1、CPU GI排他/退避維持。4.4dで影対応と実WebGL検証。混在スコープ・GI専用光源はCPUのまま。
- [ ] 4.5 GIデノイズ・時間方向蓄積。Phase 3のBlue Noise、深度対応拡大、再投影・クランプを再利用できるか検討。
- [ ] 4.6 画面外GI・ボクセル空間。Rayのoffscreen GI、空間キャッシュ/ボクセルRTを研究。メモリ上限・更新頻度・可視性を設計。
- [ ] 4.7 多重反射。一次反射と既存光量の二重計上を避け、エネルギーの上限、収束、履歴を検証。
- [ ] 4.8 反射・鏡面間接照明。材質の粗さ/金属度、画面内外の反射、既存Three材質との整合。
- [ ] 統合・品質検証。別PRスタックを比較して統合し、実GPUシーン・正式CI・出力の一致・端末負荷を確認してから公開を判断。

## 4.2 実装前の開始点（履歴。現行は #214）

- `engine/tokie-lights.js`: 現在 `giStrength` は directional のみ、0–100、初期0。schema/normalize/sample が設定検証・キーフレームを扱う。
- `engine/tokie-light-render.js`: `modelLights` がスコープ済みの色、sourceGain、方向、位置、range、decay、cone、penumbra、aim等を返す。GIの `giId` と `giStrength` は現在directional有効時のみ。既存 `atPoint` の減衰と native PointLight/SpotLight の減衰は同じ式ではないため、反射面評価の基準を明示する。
- `engine/renderer/scene.js`: `giTriangle`, `giRayBlocked`, `estimateGIBounces`, `collectGITriangles` が既存。受光モデル中心に最大8仮想平行光、候補32、三角形2048、合計強度1.5。実際の変換済み三角形と線形材質色、金属度、直接光・反射経路の遮蔽を利用。光源IDが共通の受光/反射モデルだけ寄与。新しいGIエンジンを別に作らずこの土台を拡張する。
- `engine/tokie-model-preview.js`: `hasDirectionalGI`、`giModel`、`giState`、`sharedModelPasses`、キャッシュ署名・受光パス分離を確認し、点/スポット追加時も他モデルの光を混入させない。必要なら名前を一般化。
- `index.html`: 「間接照明（試験版）」設定欄は既存。重複UIを作らない。
- `tests/directional-gi.test.cjs`: 新規7件、57アサーション通過（独立V8簡易Node互換ハーネス）。ここにはスポットのGI設定を拒否する旧仕様テストがある。4.2で意図的な仕様変更に合わせ更新する。
- Ray参照候補: `shaders/program/surface/gi_raw.csh` (4.1記録の2–18、278–324行)、`shaders/lib/surface/lighting.glsl` (109–134行)、`shaders/lib/light/trace.glsl`、ブロック光・RSM関連コード。4.2に使う実際の関数をZIPから確認して記録。

## 4.3 実装前の開始点（履歴。現行は #215）

- #214 最新head の `engine/renderer/scene.js` の `giIncident`、`estimateGIBounces`、`collectGITriangles`、`giRayBlocked` を確認し、既存の光源・遮蔽・範囲・スコープを維持。
- 既存の三角形面積と中心点の評価がメッシュ分割に依存する問題、受光中心1点、候補上限・CPU負荷の改善を小さな差分で検討。4.2のGI専用情報（直接光上限16と追加最大16、直接光/影には使わない）を維持。
- `tests/directional-gi.test.cjs` の平行光/点/スポット、範囲・遮蔽・スコープ・旧仕様互換テストを維持。Ray ZIPの該当ソースを再読して研究記録を追加。
- 4.2は直接光のモデル中心判定を意図的に維持しており、GI専用光源が照らす面と直接光描画が一致しない場合がある。中心近似や上限による光漏れ・欠落も未解決。正式Node、CI、GPU/FPS、出力検証は未実施。

## 4.4a 実装前の開始点（履歴。現行は #216）

- #215 最新head の `engine/renderer/core.js`、`scene.js`、`lighting.js`、`tokie-model-preview.js`、既存体積光の深度バッファ/半解像度/履歴を調査し、重複レンダーパスを避ける。GIの `giIncident`、`giStrata`、`buildGIBVH`、`estimateGIBounces`、既存スコープとキャッシュも維持。
- Ray ZIP `shaders/program/surface/gi_raw.csh` 378–411、`shaders/lib/surface/screen_trace.glsl`、GBuffer関連・GI合成の実コードを再読。必要な深度、法線、線形材質色、直接光の取得とレイマーチを独立設計。直接光・CPU GIの二重加算を避ける。初期値0%または明示切替、非対応環境のCPUフォールバックを検討。いきなり完成扱いしない。
- Phase 4.3は受光中心1点、三角形中心、8方向の近似。代表サンプルが小さな遮蔽物を見落とす可能性や近距離飽和は残る。BVHは判定回数の削減を確認したが構築時間・FPSは未検証。
- 正式Node/CI、WebGLピクセル、GLSL、動画出力検証を区別。SSGIが大きい場合はバッファ取得と実際の間接照明を小さなPRに分ける。

## 4.4b 実装前の開始点（履歴。現行は #217）

- `engine/renderer/core.js` の `captureSSGIBuffers` / `releaseSSGIBuffers` / `ssgiCaptureMeshes` と `tests/ssgi-buffers.test.cjs` を確認。明示 `directOnly` 契約、元材質の復元、FBO失敗時の破棄、HDR非対応時null。4.4aは通常の描画を変更していない。
- キャプチャ元は共通光源スコープで隔離し、CPU GIを入れない。現在のPBR放射輝度には鏡面成分が含まれ得るので、純粋な直接拡散光の取得・材質対応を検討。Rayの画面レイマーチを再読し、深度復元・裏面・画面外・厚み・自己ヒット・受光マスクを数値検証。体積光用のバッファと別管理。GPU/FPSは未確認。

## 4.4c 実装前の開始点（履歴。現行は #218）

- `core.js` の `renderSSGI` / `SSGI_TRACE_SHADER` / `SSGI_COMPOSITE_SHADER` と `scene.js` の `ssgiCommonLight` を確認。URL `?ssgi=1` 明示時のみ。単一共通平行光、無影、同一カメラ、対応不透明GLB。CPU GIとの排他は早期成功returnで確保。描画失敗時CPUへ戻る。GIは解析的な直接拡散光で、元PBR radianceは未使用。
- まずGPU/GLSLコンパイル・画素・色空間・透明背景・失敗退避を検証。点/スポット・影・混在スコープはまだCPUのみ。遮蔽、受光マスクと深度に基づくアップサンプル、粒状ノイズ、画面外欠落、CPUとGPUの光量差を改善する。Phase 4.5の履歴と混同しない。

## JSON召喚・試用支援（PR #219）

- Pages試用時にJSONから光源・3D図形を新規追加できない問題が判明。`addLights` と `addModels` を追加。GLB生成は既存モデリング幾何・材質、素材検証と履歴を再利用。既存同期コマンドは維持。3Dモデルは新規平行投影プロジェクト専用。生成素材は通常のGLBとして保存・再リンクする。SSGI本体の次Phaseは4.4dのまま。

## main統合準備（v0.58.0候補、main変更禁止）

- #193の有限XYZ・密度ノイズフォグと#192の依存部分を選択統合。#190/191のクロマキー・押し出しは未統合。光源フォグと独立フォグの双方を維持し、独立フォグはCPU視線積分。深度・散乱共有は未対応。旧式ベールは legacy のみに限定し、volume の二重合成を除外。新規光源は createNew/switchType で volume、旧 create は互換維持。SSGIは引き続き明示opt-in。
- 失敗した3件の回帰テストを修正し、初回正式Node 678/678成功。Chromiumの旧スポット光テストでbeam.meshがGroup化したことによるエラーを確認し、子メッシュの検査へ修正。実ブラウザの有限霧画素・SSGI3光源の専用テストを追加。正式CIと実GPU/iPhone確認を完了扱いにしない。mainやPages公開元は変更しない。

## v0.58.0 実機報告：体積光が暗い

- iPhoneホーム画面版v0.58.0で旧ベールがなくなった後、光芒が非常に暗い。光源フォグ（独立XYZフォグとは別）を使用。PR #220の既存CIは688 Node/39 Chromium成功済み。
- 原因候補: 光源強度を旧式の飽和式 1-exp(-intensity/100) に通していた。新しい体積光だけ線形（上限16倍）に変更。220%は約0.889から2.2。従来2D/旧式の強度曲線は維持。
- 体積光の透明WebGL面は従来RGBが色×エネルギー、alphaがエネルギーの二乗。Canvas2Dやブラウザ合成時に不正なpremultiplied RGBAが光を弱め得る。直描画/8bit/HDRを明示premultiplied RGB・線形coverage・One/Oneに統一。RGBのHDR値は維持。二重ベールは復活させない。実ブラウザで強度・透明面コピー・低解像度合成の画素を比較する回帰テストを追加。
- 修正後のiPhone画像で体積光の改善を確認。ただしスポットは弱く、平行光は過度に明るい。原因の厳密な分離と追加調整は未実施。main統合は保留。

## 4.4d の開始点

- `core.js` の SSGI_TRACE_SHADER/directDiffuse、SSGI_COMPOSITE_SHADER、renderSSGI、`scene.js` の ssgiCommonLight、`tests/ssgi-buffers.test.cjs` と `tests/ssgi-webgl-smoke.html` を確認。4.4cは同一の非影平行/点/スポット光を共有する限定GLBに対応。4タップの深度・法線・受光マスク合成を追加。全解像度法線・時間履歴なし。
- 以前のローカルChromiumではWebGL2作成が失敗したが、#220の必須Chromium CIでSSGI3光源のsmokeは成功。色転写・透明背景の精密なゴールデン画像、実ハードウェアGPU、影付き二次面の直接拡散光・遮蔽は未確認/未実装。CPU退避を維持し、未検証項目を完了扱いしない。

## 未解決・技術的負債

- スタックは未マージ。Pages試用ブランチは#220の確認済み実装を公開中。正式CI・Chromiumの描画テストは成功。iPhoneのSSGI、端末FPS、全新機能の書き出し・旧プロジェクト互換の実機検証は未完了。数値/ソフトウェアWebGLの成功を実GPUの品質保証と混同しない。
- 4.1は受光中心近似でピクセルGIではない。自己反射、テクスチャの反射色、透明、非GLB遮蔽物、スキン/モーフ/インスタンス未対応。上限を超えるメッシュはGIを停止。分離パス・CPU交差判定による性能低下と光漏れ/欠落を検証する。
- 体積光は同時最大2光源、スポット・平行光限定。プロキシのクリップ、平行光の可視性、透過層、画面外、動く物体/空のTAA、8bit退避を実GPUで確認。RGBA16Fは表示符号化済み加算色で完全な線形HDRではない。最終出力SDR。
- Phase 3.14は局所高次散乱近似。遮蔽物裏への伝播を実際に解いていない。#193の有限霧は#220で独立CPU合成として統合。光源散乱・物体深度との共有は未実施。
- Rayの3段階スクリーンスペースgod rays、完全なボクセルGI、SSGI、複数反射、物理的光輸送は別機能であり、完成済みとしない。
- 4.1以降も小さなPR単位で、必要な修正は次機能の前に行う。正式検証で不具合が判明したらロードマップより修正を優先。

## 次スレ開始用

「@GitHub TokieEditorのPR #220の最新headにある docs/ray-lighting-roadmap.md を読んで引き継ぎパナ。最優先はv0.58.0のスポット・平行光の体積光露出/散乱バランス修正。再現JSONと実機報告、CIを確認し、旧式霧を復活させずに改善。その後、有限XYZフォグのGPU連動とPhase 4.4dへ進む。既存実装の重複確認・Ray Shaderの実コード参照・研究記録・互換性・テスト範囲明示を徹底。mainには統合しない。Pagesは試用ブランチのみ、ユーザー指示に従う。」
