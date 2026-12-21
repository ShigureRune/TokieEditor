# 高度霧の遮蔽比較

立方体と点光源を配置し、同じ視点で遮蔽の有無を比較します。スライダーで視点を動かせます。霧と影は製品の共通描画モジュールを使用します。

リポジトリのルートで `python experiments/height-fog-comparison/render.py` を実行すると、`output/height-fog-comparison/` に比較画像を生成します。Playwright の Chromium と Pillow が必要です。差分画像は各色の絶対差を8倍して表示します。比較画像は増幅していません。
