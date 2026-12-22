# 地球GLSL字幕

平面字幕のマテリアル設定で「地球GLSLを表示」を有効にします。海面、隆起、気温、細かさ、雲、太陽方向、視点、速度、シードを調整できます。立体字幕、森林、共通地形、プロシージャル字幕とは併用できません。

添付の earth.frag を使用し、地形の座標に文字の距離マスクを加えています。側面もシェーダーで描画します。表示結果は字幕面に合成するため、外部の3Dモデルと深度や影を共有しません。既存のシーン照明と霧は字幕内部の地形には適用されません。WebGL と Chromium 確定フレーム書き出しを使用してください。

```json
[{"add":[{"text":"地球","start":0,"length":4,"layer":1,"material":{"text3D":false,"captionEarth":true,"captionEarthSeed":42,"captionEarthSea":48,"captionEarthMount":65,"captionEarthCloud":25}}]}]
```
