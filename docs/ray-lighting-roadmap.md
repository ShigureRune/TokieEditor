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
**Phase 4.4c（途中）: 点・スポット光SSGIと深度/法線対応4タップ合成を追加。次は4.4d: 影のある直接拡散光の取得・実WebGL検証。**
この文書追加後は固定SHAでなく #220 の最新headを確認する。

## 開発ルール（必ず守る）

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
- iPhoneでの原因確定・描画確認は未実施。main統合は保留。

## 4.4d の開始点

- `core.js` の SSGI_TRACE_SHADER/directDiffuse、SSGI_COMPOSITE_SHADER、renderSSGI、`scene.js` の ssgiCommonLight、`tests/ssgi-buffers.test.cjs` と `tests/ssgi-webgl-smoke.html` を確認。4.4cは同一の非影平行/点/スポット光を共有する限定GLBに対応。4タップの深度・法線・受光マスク合成を追加。全解像度法線・時間履歴なし。
- ChromiumでWebGL2作成が失敗し実GPU未確認。ローカルHTTPサーバで smoke HTML を開き、GLSL・描画・色転写・透明背景を確認し、影付き二次面の直接拡散光・遮蔽を実装する。CPU退避を維持し、未検証項目を完了扱いしない。

## 未解決・技術的負債

- スタックは未マージ。Pages試用ブランチは#219、#220はmain未統合の候補。正式CI・実Three/WebGL描画・GLSL・端末FPS・書き出し結果は未確認。数値/ソース接続テストの成功を実映像の成功と混同しない。
- 4.1は受光中心近似でピクセルGIではない。自己反射、テクスチャの反射色、透明、非GLB遮蔽物、スキン/モーフ/インスタンス未対応。上限を超えるメッシュはGIを停止。分離パス・CPU交差判定による性能低下と光漏れ/欠落を検証する。
- 体積光は同時最大2光源、スポット・平行光限定。プロキシのクリップ、平行光の可視性、透過層、画面外、動く物体/空のTAA、8bit退避を実GPUで確認。RGBA16Fは表示符号化済み加算色で完全な線形HDRではない。最終出力SDR。
- Phase 3.14は局所高次散乱近似。遮蔽物裏への伝播を実際に解いていない。#193の有限霧は#220で独立CPU合成として統合。光源散乱・物体深度との共有は未実施。
- Rayの3段階スクリーンスペースgod rays、完全なボクセルGI、SSGI、複数反射、物理的光輸送は別機能であり、完成済みとしない。
- 4.1以降も小さなPR単位で、必要な修正は次機能の前に行う。正式検証で不具合が判明したらロードマップより修正を優先。

## 次スレ開始用

「@GitHub TokieEditorの #220 最新head にある docs/ray-lighting-roadmap.md を読み、Phase 4.4dから継続パナ。既存PRと実装の重複確認、Ray ZIPの実コード参照・研究記録、既存機能維持、テストの実施範囲明示を徹底。main/Pagesは変更しない。」
