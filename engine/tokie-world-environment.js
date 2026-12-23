/* Shared settings and deterministic seasonal climate for the integrated sky. */
(function(root,factory){
 const api=factory();
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieWorldEnvironment=api;
})(globalThis,()=>{
 "use strict";
 const fields={
  envSkyEnabled:{label:"空",value:true,kind:"boolean"},
  envTerrainEnabled:{label:"地形",value:false,kind:"boolean"},
  envBiomesEnabled:{label:"バイオームを生成",value:false,kind:"boolean"},
  envBiomeVegetation:{label:"植生をバイオームに合わせる",value:true,kind:"boolean"},
  envBiomeWeatherWeight:{label:"水蒸気の影響 %",value:65,min:0,max:100,step:1,kind:"number"},
  envSandDetail:{label:"砂の詳細表現",value:false,kind:"boolean"},
  envSandKind:{label:"砂の種類",value:"auto",kind:"select",values:["auto","desert","beach","red","black"]},
  envSandRipple:{label:"風紋の強さ %",value:55,min:0,max:100,step:1,kind:"number"},
  envSandGrain:{label:"砂粒の強さ %",value:45,min:0,max:100,step:1,kind:"number"},
  envSandMoist:{label:"砂の湿り気 %",value:15,min:0,max:100,step:1,kind:"number"},
  envGrassEnabled:{label:"草の葉を表示",value:false,kind:"boolean"},
  envGrassDensity:{label:"草の密度 %",value:55,min:0,max:100,step:1,kind:"number"},
  envGrassCount:{label:"草の目標本数（0で自動・最大60万）",value:0,min:0,max:600000,step:1,kind:"number"},
  envGrassDetailScale:{label:"近距離の描画距離倍率（試験）",value:1,min:1,max:5,step:0.5,kind:"number"},
  envGrassHeight:{label:"草の高さ cm",value:35,min:5,max:100,step:1,kind:"number"},
  envGrassWidth:{label:"葉幅 %",value:40,min:5,max:100,step:1,kind:"number"},
  envGrassWind:{label:"草の風揺れ %",value:50,min:0,max:100,step:1,kind:"number"},
  envGrassDry:{label:"枯れ草の割合 %",value:10,min:0,max:100,step:1,kind:"number"},
  envGrassRootColor:{label:"根元の色",value:"#183907",kind:"color"},
  envGrassTipColor:{label:"葉先の色",value:"#578f1b",kind:"color"},
  envGrassDryColor:{label:"枯れ草の色",value:"#ba9e40",kind:"color"},
  envGrassVariation:{label:"色のばらつき %",value:100,min:0,max:100,step:1,kind:"number"},
  envGrassPatch:{label:"群生の強さ %",value:100,min:0,max:100,step:1,kind:"number"},
  envGrassPatchSize:{label:"群生の大きさ cm",value:340,min:50,max:2000,step:10,kind:"number"},
  envGrassSeasonal:{label:"気温に合わせて草を黄変",value:false,kind:"boolean"},
  envWeatherEnabled:{label:"気象場を使用",value:false,kind:"boolean"},
  envWeatherChart:{label:"天気図をプレビューに表示",value:false,kind:"boolean"},
  envWeatherVaporPreview:{label:"水蒸気の流れをプレビューに表示",value:false,kind:"boolean"},
  envWeatherChartOpacity:{label:"気象表示の不透明度 %",value:95,min:0,max:100,step:1,kind:"number"},
  envClimateEnabled:{label:"暦に合わせて気温・地表を変化",value:true,kind:"boolean"},
  envTerrainSand:{label:"砂の質感を表示",value:true,kind:"boolean"},
  envTerrainSandAmount:{label:"砂の模様の強さ %",value:75,min:0,max:100,step:1,kind:"number"}
 };
 const controls=[
  ["Seed","seed","シード",1,0,4294967295],["Radius","worldRadius","描画半径 m",150,50,1500],
  ["Scale","worldScale","地形の尺度 m",500,50,10000000],["Relief","worldRelief","起伏",80,0,500],
  ["Trees","worldTrees","樹木の密度",35,0,100],["Resolution","worldResolution","地形の解像度",16,8,32],
  ["Sea","terrainSea","海面水位",50,0,100],["Mount","terrainMount","山地の隆起",60,0,100],
  ["Detail","terrainDetail","地形の細かさ",50,0,100],["PlateSize","worldPlateSize","プレートの尺度 m",700,100,10000000],
  ["Continents","worldContinents","大陸プレートの比率 %",30,5,95],["PlateWarp","worldPlateWarp","境界の複雑さ",55,0,100],
  ["PlateRotation","worldPlateRotation","プレートの回転",30,0,100],["PlateWidth","worldPlateWidth","境界の影響幅",55,0,100],
  ["PlateUplift","worldPlateUplift","衝突による隆起",100,0,200],
  ["Wave","worldWave","波の強さ",45,0,100],["Wind","worldWind","水面の風",40,0,100],
  ["Depth","worldDepth","水の深さ補正",100,0,100],["Clarity","worldClarity","水の透明度",35,0,100],
  ["Foam","worldFoam","波の泡",25,0,100],["Chaos","worldChaos","波の不規則さ",75,0,100],
  ["Ripple","worldRipple","さざ波",75,0,100],["Roughness","worldRoughness","水面の粗さ",35,0,100]
 ];
 for(const [suffix,,label,value,min,max] of controls)fields["envTerrain"+suffix]={label,value,min,max,step:1,kind:"number"};
 for(const [suffix,label,value] of [["TreeDetail","樹木の高精細表示（V6.8）",true],["Tectonics","プレートから地形を生成",true],["Shadows","地形・樹木の落ち影",true],["Reflections","水面の反射",true]])
  fields["envTerrain"+suffix]={label,value,kind:"boolean"};
 fields.envTerrainTreeDetailDistance={label:"樹木の高精細距離 m（0で全域・高負荷）",value:25,min:0,max:1500,step:1,kind:"number"};
 fields.envTerrainHazeColor={label:"地形の霞の色",value:"#91b9df",kind:"color"};
 const terrainKeys=Object.freeze([...controls.map(([s])=>"envTerrain"+s),"envTerrainTreeDetail","envTerrainTreeDetailDistance","envTerrainTectonics","envTerrainShadows","envTerrainReflections","envTerrainHazeColor","envTerrainSand","envTerrainSandAmount"]);
 function terrainSettings(p){
  const out={type:"procedural",mode:"world"};
  for(const [suffix,key,value] of controls.map(([s,k,,v])=>[s,k,v]))out[key]=p["envTerrain"+suffix]??value;
  for(const [suffix,key,def] of [["TreeDetail","worldTreeDetail",true],["TreeDetailDistance","worldTreeDetailDistance",25],["Tectonics","worldTectonics",true],["Shadows","worldShadows",true],["Reflections","worldReflections",true],["HazeColor","worldHazeColor","#91b9df"]])
   out[key]=p["envTerrain"+suffix]??def;
  return out;
 }
 // A visual seasonal approximation, using the same civil date and clock as the sky.
 function climate(p,totalSeconds=0){
  const start=Date.parse((p.skyDate||"2000-03-20")+"T00:00:00Z");
  const d=new Date(start+totalSeconds*1000);
  if(!Number.isFinite(d.getTime()))return {enabled:false,temperature:15,dryness:0};
  const day=(d-Date.UTC(d.getUTCFullYear(),0,1))/86400000;
  const lat=Math.max(-90,Math.min(90,p.skyLatitude||0));
  const season=Math.cos(2*Math.PI*(day-199)/365.2422)*(lat<0?-1:1);
  const temperature=27-.43*Math.abs(lat)+(2+.20*Math.abs(lat))*season;
  return {enabled:p.envClimateEnabled!==false,temperature,dryness:Math.max(0,Math.min(1,(temperature+5)/45))};
 }
 return Object.freeze({fields:Object.freeze(fields),terrainKeys,terrainSettings,climate});
});
