# 共通のプロシージャル地形

通常のプロシージャルアイテムでは生成モード「3D 地形」を選びます。海面水位、山脈の隆起、細かさ、植生、シードで地形を調整できます。水平角・垂直角で表示方向を変更します。海面はアイテム内時刻と再生速度に従って動きます。

平面字幕ではマテリアルの「字幕に3D地形を表示」を有効にします。森林を加えるには「字幕に3Dの森を表示」も有効にします。文字の輪郭を地形の範囲として使用し、木は陸地に配置します。字幕の立体化とプロシージャル字幕は併用できません。

地形の高さ、色、植生位置は `engine/tokie-terrain.js` の共通計算を使用します。通常アイテムは投影した地形を Canvas に描き、字幕は Three.js の地形メッシュを文字のアルファでクリップします。通常アイテムは GLB と深度を共有しません。文字の切断面の側壁、任意の GLSL による地形変位、物理衝突は未対応です。地形モードでは GLSL 材質コードを使用しません。

確定フレームは Chromium またはブラウザ描画を使用してください。FFmpeg 単独経路ではプロシージャル描画を再現できません。

## JSON

```json
[
  {"addProcedural":[{"name":"地形","start":0,"length":4,"layer":0,"procedural":{"mode":"terrain","seed":42,"terrainSea":48,"terrainMount":80,"terrainDetail":55,"terrainPlants":35,"pitch":55}}]},
  {"add":[{"text":"地球","start":0,"length":4,"layer":1,"material":{"text3D":false,"captionTerrain":true,"captionForest":true,"captionTerrainSea":48,"captionTerrainMount":80,"captionForestSeed":17,"captionForestDensity":35}}]}
]
```
