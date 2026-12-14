# 太陽・月の外観 第1段階
Base: fa68a998b8b184d640ba16e243d5756936e147d0, PR #222.
## 実コード確認
Ray ZIP実ファイル: shaders/lib/common/celestial_shape.glsl 13–33 (角半径)、shaders/lib/sky/celestial.glsl 20–31,83–96 (円盤・周縁減光), 98–129 (月の位相と反射), shaders/program/sky/sun_moon.fsh 67–83 (解析円盤とテクスチャ経路の分離)。既存Tokie direction3、itemViewPoint、distanceFog、既存発光点/Canvasエフェクトと重複なし。Rayのコード・画像は転載しない。
## Tokie実装
directionalMode normal/sun/moon。normal既定で旧出力を保持。光源の反対向きをカメラ座標へ変換して仮想天空FOVに投影（平行投影でも天空だけ角度投影）。カメラ並進は無視、後方は非表示。初期視直径3度は演出用の拡大値で実寸ではない。太陽は暖色周縁・光暈、月は手続き生成の模様と球面位相(0/100新月、50満月)、回転。天体外観の色は固定、既存ライト色・強度の照明計算とは独立（表示はintensityによるフェードも反映）。1フレーム4天体、描画最大1280px、月テクスチャ160px・8枚キャッシュ。天空Canvasは最背面、Web書き出しは既存合成行の先頭へ追加。プレビューと書き出しで同じ関数。全モードの物理大気散乱、実際の天体位置/高度、地平線、月相連動の光量、HDRブルーム、立体影との物理的対応は未実装。実機と書き出しの結果は未検証。既存GPU霧・直接光・GI・影を変更しない。
## 確認
Nodeの設定/投影/位相テスト、Chromium画素テスト追加。正式CI結果は別途確認。main/Pages/バージョン未変更、EXE停止を継承。
