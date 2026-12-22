# プロシージャル字幕

字幕を選択し、インスペクターの「マテリアル設定」から「プロシージャル字幕」を開きます。有効化して GLSL を入力し、材質設定を適用します。大理石・溶岩・木目のサンプルを選択できます。立体にする場合は V6 の「字幕を3Dメッシュ化」を有効にします。

## コード

```glsl
vec3 material(vec3 p, float t) {
  float vein = sin(8.0*p.x + 3.0*sin(4.0*p.y + p.z + t));
  return mix(uColor*0.2, uColor, smoothstep(-0.8, 0.4, vein));
}
```

`p` は文字のローカル座標です。立体字幕では奥行きも含み、切断面でも同じ座標で模様を評価します。`t` と `uTime` は字幕内の秒数にアニメーション速度を掛けた値です。`uSeed` はシード、`uColor` はベースカラー、`uScale` は設定した倍率です。引数の `p` には倍率が適用済みです。

GLSL は RGB を返します。ループ、プリプロセッサ、外部テクスチャ入力は使えません。WebGL 2 が必要です。設定はプロジェクトと材質プリセットに保存されます。JSON コマンドでは `material` の `captionProcedural`、`captionProceduralSource`、`captionProceduralScale`、`captionProceduralSpeed`、`captionProceduralSeed`、`captionProceduralStrength` を使用できます。

平面字幕は中央基準・単行・標準字間に対応します。平面の折り返し、下線、取り消し線、字幕エフェクトとの併用は未対応です。平面の Canvas 書き出しと FFmpeg 単独描画は利用できません。Chromium の確定フレーム書き出しを使用してください。立体字幕の旧エンジンは未対応です。

## JSON 編集例

```json
[{"add":[{"text":"大理石","start":0,"length":3,"layer":1,"material":{"text3D":true,"captionProcedural":true,"captionProceduralSpeed":0.3}}]}]
```

既定の大理石コードを使います。独自コードは `captionProceduralSource` に文字列として指定してください。
