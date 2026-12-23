/* Light item property model. Rendering and editor integration are separate. */
const TokieLights=(()=>{
"use strict";
const worldEnvironment=typeof module==="object"&&module.exports?require("./tokie-world-environment.js"):globalThis.TokieWorldEnvironment;
const weatherClimate=typeof module==="object"&&module.exports?require("./tokie-weather-climate.js"):globalThis.TokieWeatherClimate;
const types=Object.freeze({point:"ポイントライト",spot:"スポットライト",directional:"ディレクショナルライト",area:"エリアライト",fluorescent:"線光源",ambient:"アンビエントライト",mirrorBall:"ミラーボールライト",fog:"霧（フォグ）"});
const num=(label,value,min,max,step=1)=>Object.freeze({label,value,min,max,step,kind:"number"});
const choice=(label,value,values)=>Object.freeze({label,value,values:Object.freeze(values),kind:"select"});
const common=Object.freeze({enabled:Object.freeze({label:"有効",value:true,kind:"boolean"}),color:Object.freeze({label:"色",value:"#ffffff",kind:"color"}),intensity:num("明るさ",100,0,1000000000000),targetMode:choice("照射対象","scene",["scene","items","selected"]),targetIds:Object.freeze({label:"対象アイテムID（カンマ区切り）",value:"",kind:"ids"})});
const pos={x:num("X",0,-1000000000000,1000000000000),y:num("Y",0,-1000000000000,1000000000000),z:num("Z",500,-1000000000000,1000000000000)};
const rot={rotationX:num("X回転",0,-1000000000000,1000000000000),rotationY:num("Y回転",0,-1000000000000,1000000000000),rotationZ:num("Z回転",0,-1000000000000,1000000000000)};
const range={range:num("基準照射範囲（明るさ100%）",600,1,1000000000000),autoRange:Object.freeze({label:"明るさに応じて距離を自動調整",value:true,kind:"boolean"}),falloff:num("減衰",2,0,8,.1)};
const emitter={
 emitterVisible:Object.freeze({label:"発光点を表示",value:true,kind:"boolean"}),
 emitterSize:num("発光サイズ",24,1,1000),
 emitterStrength:num("発光強度 %",100,0,100),
 bloomContribution:num("カメラブルーム寄与 %",100,0,200,1)
};
const flare={flareStrength:num("光条の強度 %",35,0,100),flareLength:num("光条の長さ %",75,0,300),haloSize:num("ハローの大きさ %",65,0,300),haloStrength:num("ハローの強度 %",70,0,100)};
const giStrength=num("間接照明（GI）の強度 %",0,0,100,1);
const volumeStrength=num("体積光の強度 %",100,0,800,1);
const fields=Object.freeze({
 point:Object.freeze({...pos,...range,...emitter,...flare,giStrength,volumeStrength:num("霧への散乱強度 %",0,0,800,1)}),
 spot:Object.freeze({...pos,z:num("Z",0,-1000000000000,1000000000000),...rot,...range,...emitter,...flare,angle:num("照射角度",45,1,179),softness:num("境界のぼかし",20,0,100),giStrength,volumeStrength}),
 directional:Object.freeze({...rot,giStrength,volumeStrength,bloomContribution:emitter.bloomContribution,directionalMode:choice("光源モード","normal",["normal","sun","moon"]),celestialVisible:Object.freeze({label:"天体を表示",value:true,kind:"boolean"}),celestialSize:num("天体の視直径（度）",3,.1,30,.1),celestialOpacity:num("天体の表示強度 %",100,0,100),celestialHalo:num("天体の光暈 %",50,0,100),moonPhase:num("月の位相 %（0/100＝新月、50＝満月）",50,0,100,1),moonPhaseRotation:num("月の欠け方の回転（度）",0,-360,360,1)}),
 fluorescent:Object.freeze({...pos,...rot,...range,...emitter,giStrength,z:num("Z",0,-1000000000000,1000000000000),rotationZ:num("Z回転",90,-1000000000000,1000000000000),color:Object.freeze({label:"色",value:"#e0f5ff",kind:"color"}),tubeLength:num("管の長さ",240,2,10000),glassMaterial:Object.freeze({label:"ガラス管材質",value:false,kind:"boolean"}),glassColor:Object.freeze({label:"消灯時のガラス色",value:"#dedfe1",kind:"color"}),glassOpacity:num("ガラス不透明度 %",100,1,100),glassReflection:num("表面反射 %",40,0,100),glassRoughness:num("表面粗さ %",30,0,100),glassHighlight:num("ハイライト強度 %",65,0,100),capVisible:Object.freeze({label:"口金を表示",value:true,kind:"boolean"}),capLengthRatio:num("口金長さ（直径 %）",34,5,100),capColor:Object.freeze({label:"口金色",value:"#c0c0c0",kind:"color"}),insulatorColor:Object.freeze({label:"絶縁部色",value:"#282828",kind:"color"}),pinVisible:Object.freeze({label:"接続ピンを表示",value:true,kind:"boolean"}),pinColor:Object.freeze({label:"ピン色",value:"#c8a55a",kind:"color"}),
 startupDuration:num("点灯立ち上がり（秒・0＝即時）",0,0,30,.05),
 flickerAmount:num("ゆるやかな明るさの揺れ %",0,0,30,1),
 flickerRate:num("明るさの揺れ（Hz）",1,.1,2,.1),
 tubeGlobalFogStrength:num("全体3D霧への散乱強度 %",0,0,200,1),
 tubeFogStrength:num("局所3D霧への散乱強度 %",0,0,200,1),
 tubeBloomStrength:num("蛍光管のにじみ強度 %",0,0,100,1),
 tubeBloomRadius:num("にじみ半径（管直径 %）",250,75,600,5),
 fixtureType:choice("器具タイプ","none",["none","socket","trough","invertedV","reflector","waterproof","waterproofTunnel"]),
 fixtureMount:choice("取り付け方式","none",["none","ceiling","wall","chain"]),
 fixtureCover:choice("保護カバー","auto",["auto","none","clear"]),
 fixtureGuard:Object.freeze({label:"金網ガード",value:false,kind:"boolean"}),
 fixtureJunction:Object.freeze({label:"接続ボックス",value:false,kind:"boolean"}),
 fixtureColor:Object.freeze({label:"器具色",value:"#d6d8da",kind:"color"}),
 fixtureMetalness:num("器具の金属度 %",35,0,100),
 fixtureRoughness:num("器具の粗さ %",45,0,100),
 fixtureWidth:num("器具幅倍率 %",100,50,300),
 fixtureEndSize:num("ソケット長さ倍率 %",100,50,250),
 fixtureReflectorAngle:num("反射板の傾き °",35,0,75),
 fixtureHangLength:num("吊り具長さ（管直径 %）",300,100,1000),
 fixtureCoverColor:Object.freeze({label:"カバー色",value:"#dcebf2",kind:"color"}),
 fixtureCoverOpacity:num("カバーの不透明度 %",18,0,85),
 fixtureCoverRoughness:num("カバーの粗さ %",18,0,100),
 emitterSize:num("管の直径",16,1,1000),emitterVisible:Object.freeze({label:"実体・発光を表示",value:true,kind:"boolean"})}),
 area:Object.freeze({...pos,...rot,...range,...emitter,...flare,width:num("幅",320,1,1000000000000),height:num("高さ",180,1,1000000000000)}),
 ambient:Object.freeze({ambientMode:choice("環境光モード","normal",["normal","stars","atmosphere","environment","time","system","cloud","temperature","weather"]),systemView:choice("観測対象","earth",["earth","moon","sun","earthMoon","earthSun"]),systemPhase:num("初期月齢（周期 %）",50,0,100,.1),systemDay:num("基準日からの日数",0,-365000,365000,.01),systemSunLight:num("シーン太陽光 %",100,0,1000,1),systemOpacity:num("天体の不透明度 %",100,0,100),systemEclipses:Object.freeze({label:"天体間の遮光（簡易）",value:true,kind:"boolean"}),skyAutoLighting:Object.freeze({label:"天空から物体を照らす",value:false,kind:"boolean"}),skyDirectStrength:num("太陽光の明るさ %",100,0,1000),skyMoonStrength:num("月光の明るさ %",8,0,1000),skyAmbientStrength:num("天空光の明るさ %",30,0,1000),skyAutoShadows:Object.freeze({label:"天空の落ち影",value:true,kind:"boolean"}),skyTimeStart:num("初期時刻（分）",720,0,1439,1),skyTimeRate:num("再生速度（倍）",1,0,86400,.01),skyOrbitMode:choice("軌道モデル","mean",["mean","calendar"]),skyPlanetsVisible:Object.freeze({label:"惑星を表示（暦モード）",value:true,kind:"boolean"}),skyPlanetTextures:Object.freeze({label:"観測画像テクスチャを使う",value:false,kind:"boolean"}),skyVenusRadar:Object.freeze({label:"金星の地表を表示（レーダー・演出用）",value:false,kind:"boolean"}),skyDate:Object.freeze({label:"初期年月日",value:"2000-03-20",kind:"date",min:"1900-01-01",max:"2100-12-31"}),skyLatitude:num("緯度（北＋ / 南−）",0,-90,90,.01),skyLongitude:num("経度（東＋ / 西−）",0,-180,180,.01),skyUtcOffset:num("UTC時差（時間）",0,-12,14,.25),skyAxialTilt:num("地軸傾斜（度）",23.4393,0,90,.0001),skyVisible:Object.freeze({label:"大気を表示",value:true,kind:"boolean"}),skyZenith:Object.freeze({label:"天頂の色",value:"#1766c9",kind:"color"}),skyHorizon:Object.freeze({label:"地平線の色",value:"#c3e6ff",kind:"color"}),skyGround:Object.freeze({label:"地平線より下の色",value:"#9cbad0",kind:"color"}),skyOpacity:num("大気の不透明度 %",100,0,100),skyHaze:num("地平線の霞 %",35,0,100),skySunGlow:num("太陽周辺の散乱光 %",60,0,100),skyTwilight:num("朝焼け・夕焼けの強さ %",85,0,100),skyDawnColor:Object.freeze({label:"朝焼けの色",value:"#ffb483",kind:"color"}),skyDuskColor:Object.freeze({label:"夕焼けの色",value:"#ff773c",kind:"color"}),skyAntisolarColor:Object.freeze({label:"反太陽側の薄明色",value:"#a38ac4",kind:"color"}),starMapMode:choice("星空データ","catalog",["procedural","catalog"]),starMapQuality:choice("旧星図互換（非表示）","auto",["auto","2k","4k"]),starMapExposure:num("恒星の露出 EV",0,-12,20,.25),starVisible:Object.freeze({label:"星空を表示",value:true,kind:"boolean"}),starDensity:num("星の密度",180,0,600,1),starSize:num("星の大きさ（1080p基準 px）",1.4,.2,8,.1),starTwinkle:num("星のきらめき %",35,0,100),starOpacity:num("星空の表示強度 %",80,0,100),starRotation:num("星空の方位回転（度）",0,-3600,3600,.1),starColorMode:choice("星の色","cool",["white","cool","mixed"]),horizonFade:num("地平線付近の減光 %",0,0,100)}),
 fog:Object.freeze({fogMode:choice("霧の描画方式","legacy",["legacy","volume"]),fogAnisotropy:num("前方散乱",.35,-.8,.8,.05),fogMultipleScattering:num("多重散乱の強度 %",0,0,100,1),fogDistance:num("霧の基準距離 px",3000,100,100000,.1),fogVolumeReference:num("体積散乱の基準距離 px（0＝従来）",0,0,100000,1),fogSurfaceStrength:num("物体への距離霧の強度 %",100,0,100,1)}),
 mirrorBall:Object.freeze({...pos,...rot,...range,...emitter,emitterSize:num("球体の直径",96,1,1000),dotCount:num("光点数",64,1,512),dotSize:num("光点サイズ",12,1,200),spinSpeed:num("回転速度（度/秒）",30,-1000000000000,1000000000000),colorMode:choice("色モード","single",["single","multi","rainbow"]),colorSpeed:num("色変化速度",1,0,20,.1)})
});
// Absent settings select the previous renderer. These controls never affect surface lighting.
const beamFields=Object.freeze({
 volumeMode:choice("散乱媒体","legacy",["legacy","off","medium","air","both"]),
 volumeTint:Object.freeze({label:"体積光の色補正",kind:"color",value:"#ffffff"}),
 volumeShadows:Object.freeze({label:"体積光に影を落とす",kind:"boolean",value:true}),
 volumeDensity:num("専用媒体の濃度 %",100,0,800),
 volumeAnisotropy:num("専用媒体の前方散乱",0,-.8,.8,.05),
 volumeHaze:num("専用媒体の背景の霞 %",0,0,100),
 volumeAbsorption:num("吸収の割合 %",10,0,100),
 volumeEdge:num("境界のぼかし補正 %",0,0,100),
 volumeSpread:num("距離によるぼかし %",40,0,100),
 volumePreview:choice("プレビュー品質","standard",["draft","standard","fine"]),
 volumeExport:choice("確定フレーム品質","standard",["draft","standard","fine"])
});
const radialFields=Object.freeze({
 volumeProfile:choice("光の断面","smooth",["native","smooth","focus"]),
 volumeDecay:num("距離減衰の倍率",1,0,4,.05)
});
const heightFogFields=Object.freeze({
 fogLightGain:num("霧の光源散乱強度 %",100,0,800,1),
 fogSceneLights:Object.freeze({label:"全シーン光源を霧に散乱",value:false,kind:"boolean"}),
 fogSceneShadows:Object.freeze({label:"霧に遮蔽物の影を反映",value:true,kind:"boolean"}),
 fogProfile:choice("霧の分布","uniform",["uniform","height"]),
 fogBaseHeight:num("霧の基準高度 Y（上が正）",0,-1000000000,1000000000),
 fogHeightScale:num("高度による減衰距離 px",1400,1,1000000),
 fogVariation:num("空間の濃淡 %",35,0,100),
 fogVariationScale:num("濃淡の大きさ px",700,1,1000000),
 fogDriftX:num("霧の流れ X px/s",0,-10000,10000),
 fogDriftZ:num("霧の流れ Z px/s",0,-10000,10000)
});
const temperatureFields=Object.freeze({skyTemperature:num("気温（℃）",20,-100,100,.1)});
const cloudFields=Object.freeze({
 skyCloudEnabled:Object.freeze({label:"積雲を表示",value:false,kind:"boolean"}),
 skyCloudStorm:Object.freeze({label:"積乱雲モード",value:false,kind:"boolean"}),
 skyCloudStormRain:num("積乱雲の降雨量 %",65,0,100,1),
 skyCloudStormLightning:Object.freeze({label:"積乱雲の雷を表示",value:false,kind:"boolean"}),
 skyCloudStormInterval:num("雷の発生間隔（秒）",8,1,120,.1),
 skyCloudStormGround:num("降雨の地表高度 Y（上＋、px）",0,-1000000000,1000000000,1),
 skyCloudGroundShadows:Object.freeze({label:"雲の地上影を表示",value:false,kind:"boolean"}),
 skyCloudMode:choice("雲の配置", "single",["single","field"]),
 skyCloudDistribution:choice("雲の分布方式","classic",["classic","natural"]),
 skyCloudCount:num("雲の数",16,0,48,1),
 skyCloudSpreadX:num("分布の幅 X（px）",800000,100,1000000000,1),
 skyCloudSpreadZ:num("分布の奥行き Z（px）",1200000,100,1000000000,1),
 skyCloudAltitudeVariation:num("高度のばらつき（±px）",20000,0,1000000000,1),
 skyCloudSizeVariation:num("大きさのばらつき %",35,0,90,1),
 skyCloudShapeVariation:num("形状のばらつき %",75,0,100,1),
 skyCloudX:num("雲の中心 X（px）",0,-1000000000,1000000000,1),
 skyCloudBase:num("雲底高度 Y（上＋、px）",100000,-1000000000,1000000000,1),
 skyCloudZ:num("分布の中心 Z（px）",-400000,-1000000000,1000000000,1),
 skyCloudWidth:num("雲の幅（px）",80000,100,1000000000,1),
 skyCloudDepth:num("雲の奥行き（px）",60000,100,1000000000,1),
 skyCloudThickness:num("雲の厚さ（px）",50000,100,1000000000,1),
 skyCloudSeed:num("雲のシード",42,0,999999,1),
 skyCloudDensity:num("雲の密度 %",65,0,100,1),
 skyCloudHeight:num("垂直方向の発達 %",65,0,100,1),
 skyCloudDetail:num("細かな形状 %",60,0,100,1),
 skyCloudSun:num("太陽の高さ %",65,0,100,1),
 skyCloudSunset:num("夕焼けの色 %",10,0,100,1),
 skyCloudLifetime:num("積雲の寿命（秒・0で無効）",0,0,86400,.1),
 skyCloudInteractions:Object.freeze({label:"積雲の合体・分裂（自動配置）",value:false,kind:"boolean"}),
 skyCloudRegenerate:Object.freeze({label:"積雲を繰り返し発生",value:false,kind:"boolean"}),
 skyCloudSpeed:num("形状変化速度 %",25,0,100,1),
 skyCloudUseWeatherWind:Object.freeze({label:"気象場の風で移動",value:false,kind:"boolean"}),
 skyCloudWind:num("雲の移動速度 X（m/s）",1,-10,10,.01)
});
const shadowFields=Object.freeze({shadows:Object.freeze({label:"落ち影を有効化",value:false,kind:"boolean"}),shadowStrength:num("影の濃さ %",65,0,100),shadowSoftness:num("影のぼかし px",16,0,100),shadowDistance:num("影の距離 px",30,0,200)});
const weatherFields=Object.freeze({
 skyWeatherView:choice("解析表示","all",["all","pressure","vapor","vaporFlow","wind","verticalWind","windBelts","chart"]),
 skyWeatherSynoptic:Object.freeze({label:"高低気圧を含む気象場",value:false,kind:"boolean"}),
 skyWeatherPhysical:Object.freeze({label:"実距離・地形に連動する気圧",value:false,kind:"boolean"}),
 skyWeatherLandSea:Object.freeze({label:"陸と海の季節差",value:true,kind:"boolean"}),
 skyWeatherLatitudePressure:Object.freeze({label:"緯度による気圧帯",value:true,kind:"boolean"}),
 skyWeatherMountains:Object.freeze({label:"山地の風上・風下の影響",value:true,kind:"boolean"}),
 skyWeatherFronts:Object.freeze({label:"前線を生成",value:true,kind:"boolean"}),
 skyWeatherStorms:num("熱帯低気圧の数・発生頻度",1,0,4,1),
 skyWeatherChartLand:Object.freeze({label:"天気図に地形を表示",value:true,kind:"boolean"}),
 skyWeatherChartLabels:Object.freeze({label:"気圧・前線の記号を表示",value:true,kind:"boolean"}),
 skyWeatherSeed:num("気象シード",42,0,999999,1),
 skyWeatherX:num("中心 X（px）",0,-1000000000,1000000000,1),
 skyWeatherZ:num("中心 Z（px）",0,-1000000000,1000000000,1),
 skyWeatherWidth:num("解析幅（px）",200000,100,1000000000,1),
 skyWeatherDepth:num("解析奥行き（px）",200000,100,1000000000,1),
 skyWeatherPressure:num("基準気圧（hPa）",1013.25,800,1100,.01),
 skyWeatherPressureVariation:num("気圧の変動幅（hPa）",12,0,30,.1),
 skyWeatherContour:num("等圧線の間隔（hPa）",2,.5,20,.5),
 skyWeatherVapor:num("水蒸気混合比（g/kg）",10,0,30,.1),
 skyWeatherVaporVariation:num("水蒸気の変動幅（g/kg）",6,0,30,.1),
 skyWeatherVaporFlow:Object.freeze({label:"水蒸気の実距離分布",value:false,kind:"boolean"}),
 skyWeatherVaporScale:num("水蒸気の分布尺度（m）",200000,100,2000000,1),
 skyWeatherWindSpeed:num("風の基準速度（m/s）",8,0,50,.1),
 skyWeatherWindDirection:num("背景風の方向（度、+Xから+Z）",0,-360,360,1),
 skyWeatherWindPressure:Object.freeze({label:"気圧による風",value:true,kind:"boolean"}),
 skyWeatherWindBelts:Object.freeze({label:"緯度による風帯",value:false,kind:"boolean"}),
 skyWeatherWindBeltStrength:num("風帯と背景風の混合 %",100,0,100,1),
 skyWeatherWindTerrain:Object.freeze({label:"地形による風の変化",value:true,kind:"boolean"}),
 skyWeatherWindVertical:Object.freeze({label:"上昇・下降気流を凝結に反映",value:true,kind:"boolean"}),
 skyWeatherWindTerrainStrength:num("地形による迂回の強さ %",65,0,100,1),
 skyWeatherWindAltitude:num("地表からの風の高度（m）",0,0,20000,1),
 skyWeatherHemisphere:choice("半球","north",["north","south"]),
 skyWeatherTimeScale:num("気象時間倍率",30,0,120,.1),
 skyWeatherCondensation:Object.freeze({label:"凝結から積雲を生成",value:false,kind:"boolean"}),
 skyWeatherPhysicalClouds:Object.freeze({label:"混合・蒸発を含む空気塊計算",value:false,kind:"boolean"}),
 skyWeatherLapseRate:num("周囲の気温減率（℃/km）",6.5,0,12,.1),
 skyWeatherEntrainment:num("周囲の空気との混合（1/km）",.8,0,5,.1),
 skyWeatherSurfaceTemperature:num("地表の気温（℃・気温アイテム優先）",20,-60,60,.1),
 skyWeatherGround:num("地表高度（m）",0,-500,6000,1),
 skyWeatherUpdraft:num("上昇気流（m/s）",2.5,0,10,.1),
 skyWeatherUpdraftVariation:num("上昇気流の空間変動 %",70,0,100,1),
 skyWeatherCloudAge:num("開始時の上昇時間（秒）",900,0,3600,1),
 skyWeatherLiftDuration:num("上昇時間の上限（秒）",1800,0,3600,1),
 skyWeatherCloudCycles:Object.freeze({label:"凝結雲の発生・消散を繰り返す",value:false,kind:"boolean"}),
 skyWeatherCloudCount:num("積雲の候補数",8,0,24,1),
 skyWeatherOpacity:num("解析表示の不透明度 %",90,0,100,1)
});
const skyWindFields=Object.freeze({skyWindEnabled:Object.freeze({label:"環境風を有効化",value:false,kind:"boolean"}),skyWindX:num("風 X（1080p px/s）",0,-2000,2000,5),skyWindY:num("風 Y（下＋）",0,-2000,2000,5),skyWindZ:num("風 Z（奥行き）",0,-2000,2000,5)});
// A composite sky uses the existing light and fog renderers for each component.
const environmentGroups=Object.freeze({
 sun:["enabled","color","intensity","rotationX","rotationY","rotationZ","celestialVisible","celestialSize","celestialOpacity","celestialHalo"],
 moon:["enabled","color","intensity","rotationX","rotationY","rotationZ","celestialVisible","celestialSize","celestialOpacity","celestialHalo","moonPhase","moonPhaseRotation"],
 fog:["enabled","color","intensity","fogMode","fogDistance","fogAnisotropy","fogMultipleScattering","fogVolumeReference","fogSurfaceStrength",...Object.keys(heightFogFields)]
});
const envKey=(part,key)=>part==="fog"&&Object.hasOwn(heightFogFields,key)?"envFog"+key[3].toUpperCase()+key.slice(4):"env"+part[0].toUpperCase()+part.slice(1)+key[0].toUpperCase()+key.slice(1);
const environmentFields={...worldEnvironment.fields,envStarsEnabled:Object.freeze({label:"星空を有効化",value:false,kind:"boolean"})};
for(const [part,keys] of Object.entries(environmentGroups)){
 const source={...common,...fields[part==="fog"?"fog":"directional"],...(part==="fog"?heightFogFields:{})};
 for(const key of keys){
  let rule=source[key];
  if(key==="enabled")rule={...rule,value:part==="sun",label:"有効"};
  if(key==="intensity")rule={...rule,label:part==="fog"?"霧の濃度":"明るさ",value:part==="fog"?30:part==="moon"?8:100};
  if(key==="color")rule={...rule,value:part==="sun"?"#ffd179":part==="moon"?"#afcdff":"#aab5c5"};
  if(key==="rotationX")rule={...rule,value:part==="sun"?75:80};
  if(key==="rotationY")rule={...rule,value:part==="sun"?-12:12};
  if(key==="fogMode")rule={...rule,value:"volume"};
  environmentFields[envKey(part,key)]=Object.freeze(rule);
 }
}
Object.freeze(environmentFields);
function expandEnvironment(row,fade=1,sharedClock=null){
 const p=row.item.props;
 if(row.item.lightType!=="ambient"||p.ambientMode!=="environment")return [row];
 if(!p.enabled||!p.envSkyEnabled)return [];
 const atmosphere=createSky("atmosphere",{...p,ambientMode:"atmosphere",skyOpacity:p.skyOpacity*fade});
 const result=[{...row,item:atmosphere}];
 for(const part of ["sun","moon","fog"]){
  const values=Object.fromEntries(environmentGroups[part].map(k=>[k,p[envKey(part,k)]]));
  if(!values.enabled)continue;
  values.intensity*=fade;
  values.targetMode=p.targetMode;values.targetIds=p.targetIds;
  result.push({id:-row.id*8-["sun","moon","fog"].indexOf(part)-1,layer:row.layer,time:row.time,
   item:createSky(part,values)});
 }
 if(p.envStarsEnabled)result.push({id:-row.id*8-4,layer:row.layer,time:row.time,
  item:createSky("stars",{starVisible:p.starVisible,starDensity:p.starDensity,starSize:p.starSize,starTwinkle:p.starTwinkle,
   starRotation:p.starRotation,starColorMode:p.starColorMode,starMapMode:p.starMapMode,starMapExposure:p.starMapExposure,
   starOpacity:p.starOpacity*fade,horizonFade:p.horizonFade})});
 if(p.envWeatherEnabled||p.envWeatherChart||p.envWeatherVaporPreview){
  const weather=Object.fromEntries(Object.keys(weatherFields).map(k=>[k,p[k]]));
  weather.skyWeatherOpacity=p.envWeatherChart||p.envWeatherVaporPreview?p.envWeatherChartOpacity:0;
  if(p.envWeatherChart){weather.skyWeatherView="chart";weather.skyWeatherSynoptic=true;}
  else if(p.envWeatherVaporPreview)weather.skyWeatherView="vaporFlow";
  const clock=sharedClock||{props:p,totalSeconds:skyClock(p,row.time||0).totalSeconds};
  if(p.envClimateEnabled){
   weather.skyWeatherSurfaceTemperature=worldEnvironment.climate(clock.props,clock.totalSeconds).temperature;
   weather.skyWeatherHemisphere=(clock.props.skyLatitude||0)<0?"south":"north";
  }
  const weatherItem=createSky("weather",weather);
  if(weather.skyWeatherPhysical)Object.defineProperty(weatherItem.props,"_weatherClimate",{value:{...weatherClimate.context(
   {...clock.props,...weather,skyDate:clock.props.skyDate,skyLatitude:clock.props.skyLatitude},clock.totalSeconds,p.envTerrainEnabled?worldEnvironment.terrainSettings(p):null),autoTemperature:p.envClimateEnabled}});
  result.push({id:-row.id*8-5,layer:row.layer,time:row.time,item:weatherItem,
   chartTerrain:p.envTerrainEnabled?worldEnvironment.terrainSettings(p):null});
 }
 return result;
}
// Light data keeps the original Y-down convention for project compatibility.
// The editor reflects positions and axial rotations into world coordinates.
function inspectorLabel(field,fallback){
 const key=field.replace(/^light\./,"");
 return ({y:"Y位置（上 +）",rotationX:"X軸回転（Y-up）",rotationZ:"Z軸回転（Y-up）"})[key]||fallback;
}
function inspectorValue(field,value){
 const key=field.replace(/^light\./,"");
 return ["y","rotationX","rotationZ"].includes(key)?(value===0?0:-value):value;
}
// JSON commands opt into the same coordinates as the light inspector.
// Existing commands and saved projects remain in their original convention.
function worldCommand(command,convertOther){
 if(command?.coordinateSystem!=="y-up")return convertOther(command);
 const flipProps=props=>{
  if(!props||typeof props!=="object"||Array.isArray(props))return props;
  return Object.fromEntries(Object.entries(props).map(([k,v])=>[k,["y","rotationX","rotationZ"].includes(k)?inspectorValue(k,v):v]));
 };
 const flipLight=light=>{
  if(!light||typeof light!=="object"||Array.isArray(light))return light;
  return {...light,...(light.props!==undefined?{props:flipProps(light.props)}:{}),
   ...(Array.isArray(light.keys)?{keys:light.keys.map(k=>k&&["y","rotationX","rotationZ"].includes(k.field)?{...k,value:inspectorValue(k.field,k.value)}:k)}:{})};
 };
 if(Array.isArray(command.addLights)){
  const {coordinateSystem,...rest}=command;
  return {...rest,addLights:rest.addLights.map(item=>({...item,light:flipLight(item.light)}))};
 }
 if(command.set&&Object.hasOwn(command.set,"light")){
  const {light,...other}=command.set;
  const rest=Object.keys(other).length?convertOther({...command,set:other}):(()=>{const {coordinateSystem,...r}=command;return {...r,set:{}};})();
  return {...rest,set:{...rest.set,light:flipLight(light)}};
 }
 return convertOther(command);
}
function schema(type){
 if(!Object.hasOwn(types,type))throw Error("光源タイプが不正です。");
 return {...common,...(type==="fog"?{intensity:num("霧の濃度",100,0,1000000000000),color:Object.freeze({label:"霧の色",value:"#aab5c5",kind:"color"})}:{}),...fields[type],
  ...(!["fog","ambient"].includes(type)?{...beamFields,volumeStrength:fields[type].volumeStrength??volumeStrength,
   ...(type==="directional"?{}:radialFields)}:{}),...(type==="fog"?heightFogFields:{}),...(type==="ambient"?{...environmentFields,...cloudFields,...temperatureFields,...weatherFields}:{}),...(["ambient","directional","fog"].includes(type)?skyWindFields:{}),...(["point","spot","directional","area","fluorescent"].includes(type)?shadowFields:{})};
}
function defaults(type){return Object.fromEntries(Object.entries(schema(type)).map(([k,v])=>[k,v.value]));}
function normalize(type,props={}){
 if(!props||typeof props!=="object"||Array.isArray(props))throw Error("光源プロパティが不正です。");
 const rules=schema(type),out=defaults(type);
 if(type==="point"&&["medium","air","both"].includes(props.volumeMode))out.volumeStrength=100;
 if(props.starMapMode==="hdr"&&Object.hasOwn(rules,"starMapMode"))props={...props,starMapMode:"catalog",starMapExposure:0};
 for(const [key,value] of Object.entries(props)){
  if(!Object.hasOwn(rules,key))throw Error("未対応の光源プロパティ: "+key);
  const r=rules[key];
  if(r.kind==="number"&&(typeof value!=="number"||!Number.isFinite(value)||value<r.min||value>r.max||(key==="dotCount"&&!Number.isInteger(value))))throw Error(key+" の値が範囲外です。");
  if(r.kind==="boolean"&&typeof value!=="boolean")throw Error(key+" は真偽値です。");
  if(r.kind==="color"&&(typeof value!=="string"||!/^#[0-9a-f]{6}$/i.test(value)))throw Error("色は #RRGGBB 形式です。");
  if(r.kind==="date"&&(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<r.min||value>r.max||!Number.isFinite(Date.parse(value+"T00:00:00Z"))||new Date(value+"T00:00:00Z").toISOString().slice(0,10)!==value))throw Error("日付が不正です。");
  if(r.kind==="select"&&!r.values.includes(value))throw Error(key+" の選択肢が不正です。");
  if(r.kind==="ids"){if(typeof value!=="string"||value.length>2048)throw Error("対象IDが不正です。");const ids=value.trim()?value.split(",").map(x=>x.trim()):[];if(ids.length>64||ids.some(x=>!/^\d+$/.test(x)||!Number.isSafeInteger(Number(x))||Number(x)<1))throw Error("対象は64件以内の正のアイテムIDです。");out[key]=[...new Set(ids.map(Number))].join(",");continue;}
  out[key]=r.kind==="color"?value.toLowerCase():value;
 }
 if(type==="ambient"&&["cloud","temperature","weather"].includes(out.ambientMode))out.intensity=0;
 if(type==="ambient"&&out.ambientMode==="weather"&&!Number.isInteger(out.skyWeatherSeed))throw Error("気象シードは整数で指定してください。");
 if(type==="ambient"&&out.ambientMode==="weather"&&!Number.isInteger(out.skyWeatherCloudCount))throw Error("積雲の候補数は整数で指定してください。");
 if(type==="ambient"&&!Number.isInteger(out.skyWeatherStorms))throw Error("熱帯低気圧の数は整数で指定してください。");
 if(type==="ambient"&&["cloud","atmosphere","environment"].includes(out.ambientMode)){
  if(!Number.isInteger(out.skyCloudSeed)||!Number.isInteger(out.skyCloudCount))throw Error("雲のシードと数は整数で指定してください。");
 }
 if(type==="ambient"&&(!Number.isInteger(out.envTerrainSeed)||!Number.isInteger(out.envTerrainResolution)))throw Error("地形のシードと解像度は整数で指定してください。");
 if(type==="ambient"&&!Number.isInteger(out.envGrassCount))throw Error("草の目標本数は整数で指定してください。");
 return out;
}
const easings=Object.freeze(["linear","smooth","hold"]);
function keyFields(type){return Object.keys(schema(type)).filter(k=>!["spinSpeed","colorSpeed","targetMode","targetIds","skyTimeStart","skyTimeRate","skyOrbitMode","skyDate","skyLatitude","skyLongitude","skyUtcOffset","skyAxialTilt","starMapMode","starMapQuality","skyCloudSeed","skyCloudCount","skyCloudMode","skyCloudDistribution","skyCloudShapeVariation","skyWeatherSeed","skyWeatherCloudCount","skyWeatherStorms","envTerrainEnabled"].includes(k));}
function keys(type,rows=[]){
 if(!Array.isArray(rows)||rows.length>128)throw Error("光源キーは128件以内です。");
 const allowed=keyFields(type),seen=new Set();
 return rows.map(row=>{
  if(!row||typeof row!=="object"||Array.isArray(row)||Object.keys(row).length!==4||Object.keys(row).some(k=>!["time","field","value","ease"].includes(k))||!allowed.includes(row.field)||!easings.includes(row.ease)||!Number.isFinite(row.time)||row.time<0||row.time>1e7)throw Error("光源キーが不正です。");
  const tag=row.field+":"+row.time;if(seen.has(tag))throw Error("光源キーが重複しています。");seen.add(tag);
  return {time:row.time,field:row.field,value:normalize(type,{[row.field]:row.value})[row.field],ease:row.ease};
 }).sort((a,b)=>a.time-b.time||a.field.localeCompare(b.field));
}
function create(type,props={},frames=[]){const k=keys(type,frames);return {lightType:type,props:normalize(type,props),...(k.length?{keys:k}:{})};}
function createNew(type,props={},frames=[]){
 const initial=type==="fluorescent"?{glassMaterial:true,emitterVisible:false}:type==="fog"?{fogMode:"volume",fogProfile:"height",fogSceneLights:true}:type==="spot"?{volumeStrength:200}:type==="directional"?{volumeStrength:35}:{};
 return create(type,{...initial,...props},frames);
}
// Sky is an editor-facing family; persisted light clips and rendering stay compatible.
const skyTypes=Object.freeze({sun:"太陽",moon:"月",stars:"星空",fog:"霧（フォグ）",atmosphere:"大気（青空）",time:"時刻",cloud:"積雲（3D）",temperature:"気温",weather:"気象場（等圧線・水蒸気・風）",system:"太陽・地球・月（実物大3D）",environment:"統合天空"});
const skyLightTypes=Object.freeze({directional:"太陽・月",ambient:"統合天空・星空・大気・時刻・実物大3D",fog:"霧（フォグ）"});
function skyType(item){
 const p=item?.props||{};
 if(item?.lightType==="fog")return "fog";
 if(item?.lightType==="directional"&&["sun","moon"].includes(p.directionalMode))return p.directionalMode;
 if(item?.lightType==="ambient"&&["stars","atmosphere","environment","time","system","cloud","temperature","weather"].includes(p.ambientMode))return p.ambientMode;
 return null;
}
// Only actual Sky items with enabled wind participate, not ordinary lights or synthetic skies.
function windForLayer(rows,targetLayer){
 let nearest=null;
 for(const row of rows){
  const p=row.item?.props;
  if(!Number.isInteger(row.layer)||!Number.isInteger(targetLayer)||row.layer<=targetLayer||row.hidden||row.visible===false||!skyType(row.item)||p.enabled===false||p.skyWindEnabled!==true)continue;
  if(!nearest||row.layer<nearest.layer||row.layer===nearest.layer&&row.id>nearest.id)nearest=row;
 }
 if(!nearest)return null;
 const p=nearest.item.props;
 return {x:p.skyWindX??0,y:p.skyWindY??0,z:p.skyWindZ??0};
}
function editorTypes(item){return skyType(item)?skyLightTypes:Object.fromEntries(Object.entries(types).filter(([k])=>k!=="fog"));}
function editorLabel(item){return skyTypes[skyType(item)]||types[item.lightType];}
function createSky(type,props={},frames=[]){
 if(!Object.hasOwn(skyTypes,type))throw Error("Skyタイプが不正です。");
 if(!props||typeof props!=="object"||Array.isArray(props))throw Error("Skyプロパティが不正です。");
 if(type==="fog")return createNew("fog",props,frames);
 const celestial=!["stars","atmosphere","environment","time","system","cloud","temperature","weather"].includes(type),mode=celestial?"directionalMode":"ambientMode";
 if(Object.hasOwn(props,mode)&&props[mode]!==type)throw Error("Skyタイプとモードが一致しません。");
 if(type==="environment")props={skyWeatherWindBelts:true,...props};
 return createNew(celestial?"directional":"ambient",{...(["atmosphere","environment"].includes(type)?{intensity:30,skyCloudZ:-600000}:type==="time"?{intensity:0,skyOrbitMode:"calendar",skyAutoLighting:true}:["system","cloud","temperature","weather"].includes(type)?{intensity:0}:type==="sun"?{rotationX:75,rotationY:-12}:type==="moon"?{rotationX:80,rotationY:12}:{}),...(["cloud","atmosphere","environment"].includes(type)?{skyCloudDistribution:"natural"}:{}),...(type==="environment"?{envTerrainScale:5000000,envTerrainPlateSize:2000000,envTerrainRelief:250,skyWeatherPhysical:true,skyWeatherWidth:200000000,skyWeatherDepth:200000000}:{}),...(type==="cloud"?{skyCloudMode:"field",skyCloudZ:-600000}:{}),...(type==="weather"?{skyWeatherZ:-600000,skyWeatherWidth:800000,skyWeatherDepth:800000}:{}),...props,[mode]:type},frames);
}
// Only the atmosphere owns the toggle. The generated row is a visual-only sky layer.
function expandSkyCloud(row){
 const p=row.item.props;
 if(skyType(row.item)!=="atmosphere"||!p.enabled||!p.skyCloudEnabled)return [row];
 const props=Object.fromEntries(Object.keys(cloudFields).map(k=>[k,p[k]]));
 return [row,{...row,id:-Math.abs(row.id)*16-9,item:createSky("cloud",{...props,skyCloudMode:"field"})}];
}
function expandSkyCondensation(rows){
 return rows.flatMap(row=>{
  const p=row.item.props;
  if(skyType(row.item)!=="weather"||!p.enabled||!p.skyWeatherCondensation||!p.skyWeatherCloudCount)return [row];
  const temperatureItem=rows.filter(r=>r.layer>row.layer&&skyType(r.item)==="temperature"&&r.item.props.enabled)
   .sort((a,b)=>a.layer-b.layer||b.id-a.id)[0];
  const temperature=temperatureItem?.item.props.skyTemperature??p.skyWeatherSurfaceTemperature;
  const scale=.8/Math.sqrt(p.skyWeatherCloudCount);
  const cloud=createSky("cloud",{skyCloudMode:"field",skyCloudCount:p.skyWeatherCloudCount,
   skyCloudSeed:p.skyWeatherSeed,skyCloudX:p.skyWeatherX,skyCloudZ:p.skyWeatherZ,
   skyCloudSpreadX:Math.max(100,p.skyWeatherWidth*.9),skyCloudSpreadZ:Math.max(100,p.skyWeatherDepth*.9),
   skyCloudWidth:Math.max(100,p.skyWeatherWidth*scale),skyCloudDepth:Math.max(100,p.skyWeatherDepth*scale),
   skyCloudWind:0,skyCloudSizeVariation:15,skyCloudHeight:45});
  return [row,{...row,id:-Math.abs(row.id)*16-10,item:cloud,weatherCondensation:{props:p,temperature,temperatureOverride:!!temperatureItem}}];
 });
}
// Stateless clock: a real second at 1x equals one simulated second.
const clamp01=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp01(x);return x*x*(3-2*x);};
// Snapshot helpers: never return or persist the original geolocation coordinates.
function coarseSkyLocation(latitude,longitude){
 if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)throw Error("位置情報が不正です。");
 const round=v=>Math.sign(v)*Math.round(Math.abs(v)/5)*5||0;
 return {skyLatitude:round(latitude),skyLongitude:round(longitude)};
}
function localSkyTime(now=new Date()){
 if(!(now instanceof Date)||!Number.isFinite(now.getTime()))throw Error("端末の時刻が不正です。");
 const pad=v=>String(v).padStart(2,"0"),skyDate=String(now.getFullYear()).padStart(4,"0")+"-"+pad(now.getMonth()+1)+"-"+pad(now.getDate());
 return {skyDate,skyTimeStart:now.getHours()*60+now.getMinutes(),skyUtcOffset:-now.getTimezoneOffset()/60};
}
function skyClock(p,elapsed){
 const totalSeconds=p.skyTimeStart*60+Math.max(0,elapsed)*p.skyTimeRate,seconds=((totalSeconds%86400)+86400)%86400;
 const angle=(seconds/3600-12)*15,altitude=Math.cos(angle*Math.PI/180);
 const day=smooth((altitude+.12)/.32),sun=smooth((altitude+.025)/.16),night=1-smooth((altitude+.26)/.30);
 return {seconds,totalSeconds,angle,day,sun,night,twilight:(1-day)*(1-night)};
}
function clockAtSun(clock,direction){
 const altitude=-direction[1],day=smooth((altitude+.12)/.32),sun=smooth((altitude+.025)/.16),night=1-smooth((altitude+.26)/.30);
 return {...clock,day,sun,night,twilight:(1-day)*(1-night)};
}
function formatSkyTime(seconds){
 const minute=Math.floor(((seconds%86400)+86400)%86400/60);
 return String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0");
}
function mixSkyColor(a,b,t){
 return "#"+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,"0")).join("");
}
function applySkyClock(rows,clock){
 if(!clock)return rows;
 return rows.map(row=>{
  const type=skyType(row.item),p=row.item.props;
  if(!["sun","moon","stars","atmosphere"].includes(type))return row;
  const next={...p};
  if(type==="sun"||type==="moon"){
   next.rotationX=clock.angle+(type==="moon"?180:0);next.rotationY=0;next.rotationZ=0;
   // The implicit sun is visual only. Keep its disk bright down to the horizon.
   next.intensity*=type==="sun"?(row.skyPreviewOnly?smooth((Math.cos(clock.angle*Math.PI/180)+.009)/.018):clock.sun):clock.night;
  }else if(type==="stars"){
   next.starOpacity*=clock.night;next.intensity*=clock.night;
   // Manual starRotation remains an independent local azimuth offset.
  }else{
   next.intensity*=.06+.94*clock.day;
   next.skyZenith=mixSkyColor("#050b24",p.skyZenith,clock.day);
   next.skyHorizon=mixSkyColor("#101b38",p.skyHorizon,clock.day);
   next.skyGround=mixSkyColor("#090f1b",p.skyGround,clock.day);
  }
  const angle=clock.angle*Math.PI/180;
  return {...row,...(type==="atmosphere"?{skySunDirection:[0,-Math.cos(angle),-Math.sin(angle)]}:type==="stars"?{skyClockRotationX:clock.angle}:{}),item:{...row.item,props:next}};
 });
}
// Reset settings, not the editor-facing Sky subtype.
function reset(item){
 const type=skyType(item);
 return type?createSky(type):create(item.lightType);
}
// A clock-only timeline still needs a visible sky. This is render-only.
function withClockAtmosphere(rows,controller){
 if(!controller||rows.some(row=>skyType(row.item)==="atmosphere"||
  skyType(row.item)==="system"&&row.item.props.enabled&&row.item.props.systemOpacity>0))return rows;
 return [...rows,{id:controller.id,layer:controller.layer,time:0,skyPreviewOnly:true,item:createSky("atmosphere",{intensity:0})}];
}
// Generate a disk only when the user has not placed a Sun or a physical system.
function withClockSun(rows,controller){
 if(!controller||rows.some(row=>skyType(row.item)==="sun"||
  skyType(row.item)==="system"&&row.item.props.enabled&&row.item.props.systemOpacity>0))return rows;
 return [...rows,{id:controller.id,layer:controller.layer,time:0,skyPreviewOnly:true,item:createSky("sun",{celestialSize:1.5,celestialHalo:22,volumeStrength:0})}];
}
// Explicit clips (including disabled ones) take precedence; the physical system owns its geometry.
function withClockNight(rows,controller,time=0){
 if(!controller||rows.some(row=>skyType(row.item)==="system"&&row.item.props.enabled&&row.item.props.systemOpacity>0))return rows;
 const missing=["moon","stars"].filter(type=>!rows.some(row=>skyType(row.item)===type));
 if(!missing.length)return rows;
 return [...rows,...missing.map(type=>({id:controller.id,layer:controller.layer,time,skyPreviewOnly:true,
 item:createSky(type,type==="moon"?{celestialSize:1.5,celestialHalo:12,moonPhase:50,volumeStrength:0}:{starDensity:260,starOpacity:95,starSize:1.7})}))];
}
function switchEditorType(item,type){
 if(!Object.hasOwn(editorTypes(item),type))throw Error("アイテムタイプが不正です。");
 const next=switchType(item,type);
 if(!skyType(item)||skyType(next))return next;
 if(type==="directional")return create(type,{...next.props,directionalMode:"sun",rotationX:75,rotationY:-12},next.keys||[]);
 if(type==="ambient")return create(type,{...next.props,ambientMode:"stars"},next.keys||[]);
 return next;
}
function switchType(item,type){
 const old=normalize(item.lightType,item.props),next=schema(type);
 const values=Object.fromEntries(Object.entries(old).filter(([k])=>Object.hasOwn(next,k)));
 // On light-type changes use the target type preset if the old gain was not customized.
 if(item.lightType!==type&&type==="fluorescent"){
  // Preserve customized shared values; use tube defaults for inherited presets.
  const prior=defaults(item.lightType);
  for(const key of ["color","z","emitterSize","rotationZ","emitterVisible"])if(values[key]===prior[key]&&!(item.keys||[]).some(k=>k.field===key))delete values[key];
 }
 const oldPreset=item.lightType==="point"?0:item.lightType==="spot"?200:item.lightType==="directional"?35:100;
 if(item.lightType!==type&&(old.volumeStrength===100||old.volumeStrength===oldPreset)&&!(item.keys||[]).some(k=>k.field==="volumeStrength"))delete values.volumeStrength;
 return (item.lightType===type?create:createNew)(type,values,(item.keys||[]).filter(k=>keyFields(type).includes(k.field)));
}
function putKey(item,row){return create(item.lightType,item.props,[...(item.keys||[]).filter(k=>k.field!==row.field||k.time!==row.time),row]);}
function removeKey(item,field,time){return create(item.lightType,item.props,(item.keys||[]).filter(k=>k.field!==field||k.time!==time));}
function interpolate(a,b,u,rule,field){
 if(rule.kind==="color"){let out="#";for(const i of [1,3,5])out+=Math.round(parseInt(a.slice(i,i+2),16)+(parseInt(b.slice(i,i+2),16)-parseInt(a.slice(i,i+2),16))*u).toString(16).padStart(2,"0");return out;}
 if(rule.kind!=="number")return a;
 const v=a+(b-a)*u;return ["dotCount","envTerrainSeed","envTerrainResolution"].includes(field)?Math.round(v):v;
}
function sample(item,time){
 if(!Number.isFinite(time))throw Error("光源評価時刻が不正です。");
 const type=item.lightType,p=normalize(type,item.props),rules=schema(type),frames=keys(type,item.keys||[]);
 for(const field of keyFields(type)){
  const track=frames.filter(k=>k.field===field);if(!track.length)continue;
  let a={time:0,value:p[field],ease:"linear"},b=null;
  for(const k of track){if(k.time<=time)a=k;else{b=k;break;}}
  if(!b||time<=a.time||a.ease==="hold"){p[field]=a.value;continue;}
  let u=(time-a.time)/(b.time-a.time);if(a.ease==="smooth")u=u*u*(3-2*u);
  p[field]=interpolate(a.value,b.value,u,rules[field],field);
 }
 return {lightType:type,props:p};
}
// Render-only gain at clip source time (seconds). No mutable clock or random state.
// Defaults are neutral; editor/keyframe values remain the original base intensity.
function fluorescentOutput(p,time){
 const t=Number.isFinite(time)?Math.max(0,time):0;
 const duration=p.startupDuration||0;
 const u=duration>0?Math.min(1,t/duration):1;
 const startup=u*u*(3-2*u);
 const depth=Math.max(0,Math.min(.3,(p.flickerAmount||0)/100));
 if(depth===0)return startup;
 const hz=Math.max(.1,Math.min(2,p.flickerRate??1));
 const wave=(1-Math.cos(2*Math.PI*((t*hz)%1)))/2;
 return startup*(1-depth*wave);
}
// Local-Y tube fixtures. All dimensions derive from the evaluated tube; no stored meshes.
 // Local X/Z are radial, Y follows the tube; angle is a local Y rotation in radians.
function fixtureParts(p){
 if(!p.glassMaterial)return [];
 const type=p.fixtureType||"none",mount=p.fixtureMount||"none",d=p.emitterSize,L=p.tubeLength;
 const w=d*p.fixtureWidth/100,end=d*.58*p.fixtureEndSize/100;
 const cap=p.capVisible?d*(p.capLengthRatio/100+.075):0,pin=p.pinVisible?d*.22:0;
 const extent=L/2+cap+pin,full=2*extent+2*end,back=-d*.85;
 const waterproof=["waterproof","waterproofTunnel"].includes(type);
 const clear=p.fixtureCover==="clear"||p.fixtureCover==="auto"&&waterproof;
 const turn=mount==="ceiling"||mount==="chain"?Math.PI/2:0,cs=Math.cos(turn),sn=Math.sin(turn),out=[];
 function add(shape,role,x,y,z,sx,sy,sz,angle=0){
  out.push({shape,role,position:[x*cs+z*sn,y,-x*sn+z*cs],size:[sx,sy,sz],angle:angle+turn});
 }
 const box=(role,x,y,z,sx,sy,sz,angle)=>add("box",role,x,y,z,sx,sy,sz,angle);
 const cyl=(role,y,r,len)=>add("cylinder",role,0,y,0,r,len,r);
 if(type!=="none"){
  for(const sign of [-1,1]){
   const y=sign*(L/2+cap+pin*.5+end*.35);
   if(waterproof)cyl("housing",y,Math.max(d*1.65,w*1.6),Math.max(end,d*.75));
   else box("housing",0,y,0,Math.max(w*1.15,d*1.12),end+pin,d*1.22);
  }
  if(["trough","invertedV","reflector","waterproofTunnel"].includes(type)){
   box("housing",0,0,back,w*(type==="waterproofTunnel"?2:1.35),full,d*.30);
  }
  if(type==="invertedV"||type==="reflector"){
   const a=p.fixtureReflectorAngle*Math.PI/180,span=w*(type==="reflector"?1.65:1.15);
   for(const sign of [-1,1]){
    box("reflector",sign*(w*.32+span*Math.cos(a)/2),0,back+span*Math.sin(a)/2,span,full,d*.075,-sign*a);
   }
  }
 }
 if(mount==="wall"||mount==="ceiling"||mount==="chain"){
  for(const sign of [-1,1]){
   const y=sign*L*.35;
   box("housing",0,y,back-d*.27,w*.75,d*.42,d*.42);
   box("housing",0,y,back-d*.52,w*1.12,d*.68,d*.14);
   if(mount==="chain"){
    const len=d*p.fixtureHangLength/100,links=Math.max(3,Math.min(10,Math.ceil(len/(d*.42))));
    for(let j=0;j<links;j++)add("link","guard",0,y,back-d*.6-len*(j+.5)/links,d*.48,d*.28,d*.48,Math.PI/2+(j%2)*Math.PI/2);
   }
  }
 }
 if(p.fixtureJunction)box("housing",0,0,back-d*.45,w*1.2,d*1.5,d*.6);
 const radius=Math.max(d*1.45,w*1.35);
 if(clear&&p.fixtureCoverOpacity>0)add("cover","cover",0,0,0,radius,2*extent,radius);
 if(p.fixtureGuard){
  const dia=Math.max(d*1.55,clear?radius*1.09:w*1.45),n=Math.max(2,Math.min(10,Math.ceil(L/(d*3))+1));
  for(let i=0;i<n;i++)add("ring","guard",0,(i/(n-1)-.5)*2*extent,0,dia,d*.6,dia);
  for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4;box("guard",Math.cos(a)*dia*.5,0,Math.sin(a)*dia*.5,d*.07,2*extent,d*.07);}
 }
 return out;
}
// Placement templates generate ordinary addLights commands, with no new render path.
const fluorescentPresets=Object.freeze({
 bare:Object.freeze({label:"直管1灯",count:1,fixtureType:"none",fixtureMount:"none",color:"#e0f5ff"}),
 classroom:Object.freeze({label:"教室・2灯トラフ",count:2,fixtureType:"trough",fixtureMount:"ceiling",color:"#edf5ff"}),
 station:Object.freeze({label:"駅・3灯反射笠",count:3,fixtureType:"reflector",fixtureMount:"ceiling",color:"#e4f2ff"}),
 corridor:Object.freeze({label:"地下通路・4灯",count:4,fixtureType:"waterproofTunnel",fixtureMount:"wall",color:"#e0f5ff"})
});
function fluorescentPresetCommand(name,{start,length,layer,x=0,y=0,z=0,rotationX=0,rotationY=0,rotationZ=90,spacing=80,intensity=100}={}){
 if(!Object.hasOwn(fluorescentPresets,name))throw Error("蛍光灯プリセットが不正です。");
 const p=fluorescentPresets[name];
 if(![start,length,x,y,z,rotationX,rotationY,rotationZ,spacing,intensity].every(Number.isFinite)||start<0||length<=0||start+length>14400||spacing<48||spacing>10000||intensity<0||!Number.isInteger(layer)||layer<0||layer+p.count>512)throw Error("蛍光灯配置の値が範囲外です。");
 // Local X is perpendicular to the tube's local Y, using the legacy ZYX rotation.
 const rz=(rotationZ%360)*Math.PI/180,ry=(rotationY%360)*Math.PI/180;
 const axis=[Math.cos(ry)*Math.cos(rz),Math.cos(ry)*Math.sin(rz),-Math.sin(ry)];
 const addLights=Array.from({length:p.count},(_,i)=>{
  const d=(i-(p.count-1)/2)*spacing;
  const props=createNew("fluorescent",{x:x+d*axis[0],y:y+d*axis[1],z:z+d*axis[2],rotationX,rotationY,rotationZ,
   tubeLength:240,emitterSize:16,color:p.color,glassMaterial:true,emitterVisible:true,fixtureType:p.fixtureType,fixtureMount:p.fixtureMount,
   fixtureGuard:name==="corridor",intensity:intensity/p.count,emitterStrength:45,tubeBloomStrength:12,tubeBloomRadius:200}).props;
  return {name:p.label+" "+(i+1),start,length,layer:layer+i,light:{lightType:"fluorescent",props}};
 });
 return [{addLights}];
}
function commandValue(type,field,raw){
 const rule=schema(type)[field];if(!Object.hasOwn(schema(type),field))throw Error("未対応の光源設定です。");
 let value=raw;if(rule.kind==="number"){if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw))throw Error("数値を指定してください。");value=Number(raw);}
 if(rule.kind==="boolean"){if(!["true","false"].includes(raw))throw Error("true / false を指定してください。");value=raw==="true";}
 return normalize(type,{[field]:value})[field];
}
function remapTargets(item,idMap,keepExternal=false){
 const next=create(item.lightType,item.props,item.keys||[]);
 if(next.props.targetMode!=="selected")return next;
 const ids=next.props.targetIds.split(",").filter(Boolean).map(Number).flatMap(id=>idMap.has(id)?[idMap.get(id)]:keepExternal?[id]:[]);
 next.props.targetIds=normalize(next.lightType,{targetIds:ids.join(",")}).targetIds;
 return next;
}
return Object.freeze({worldCommand,inspectorLabel,inspectorValue,environmentGroups,environmentFields,worldEnvironment,envKey,expandEnvironment,expandSkyCloud,expandSkyCondensation,fluorescentPresets,fluorescentPresetCommand,fluorescentOutput,fixtureParts,types,skyTypes,skyType,windForLayer,editorTypes,editorLabel,createSky,reset,withClockAtmosphere,withClockSun,withClockNight,skyClock,coarseSkyLocation,localSkyTime,clockAtSun,formatSkyTime,applySkyClock,switchEditorType,schema,defaults,normalize,create,createNew,switchType,keyFields,keys,putKey,removeKey,sample,commandValue,easings,remapTargets});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieLights;
