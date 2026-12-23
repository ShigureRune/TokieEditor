# 砂と草の地表表現

統合天空の「地形」を有効にし、「砂の詳細」と「草の葉」から設定します。砂の詳細は既存の「砂の質感を表示」が有効な場合に適用されます。作例は `examples/ground-cover.tkie` と `examples/grass-meadow.tkie` です。

砂浜と砂漠に風向きに沿った風紋、細かな粒子、湿り気による色の変化を描画します。砂の種類は自動・砂漠・砂浜・赤砂・黒砂から選べます。風紋と粒子は材質の色と法線に反映します。地形の形状自体は変化しません。

草は地形の表面に実際の葉の形状を配置します。バイオームが有効な場合は草原を中心に分布し、砂地・水面・急斜面を避けます。密度、高さ、枯れ具合、風揺れを調整できます。カメラから約18～27mで葉の高さを滑らかに減らし、遠景は地表材質で表現します。風揺れは時刻から決定するため、固定フレームでも再現できます。

設定は既存の光源 JSON コマンドから変更できます。例として統合天空の ID が 3 の場合は次のように指定します。

```json
[{"match":{"id":3},"set":{"light":{"props":{"envTerrainEnabled":true,"envBiomesEnabled":true,"envSandDetail":true,"envSandKind":"beach","envSandRipple":55,"envSandGrain":45,"envSandMoist":15,"envGrassEnabled":true,"envGrassDensity":85,"envGrassHeight":35,"envGrassWind":65,"envGrassDry":10}}}}]
```

プレビューとブラウザ／PC Chromium の確定フレームは共通の描画を使用します。FFmpeg 単独では 3D 地形を描画できません。草の描画密度を上げると生成と描画の負荷が増えます。
