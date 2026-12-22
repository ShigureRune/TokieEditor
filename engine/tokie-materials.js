/* Planar material appearance. Not a PBR or ray-tracing renderer. */
const TokieMaterials=(()=>{
"use strict";
const proceduralSurface=typeof module==="object"&&module.exports?require("./tokie-procedural-surface.js"):globalThis.TokieProceduralSurface;
const supported=kind=>["image","video","text","psd"].includes(kind);
const names=Object.freeze({matte:"つや消し",metal:"金属",glass:"ガラス風",emissive:"発光",gold:"ゴールド",silver:"シルバー",platinum:"プラチナ",chrome:"クロム",diamond:"ダイヤモンド",ruby:"ルビー",sapphire:"サファイア",emerald:"エメラルド",amethyst:"アメジスト",crystal:"クリスタル",rainbowCrystal:"レインボークリスタル",glass3d:"ガラス",ice:"氷",neon:"ネオン",hologram:"ホログラム",opal:"オパール",pearl:"パール",custom:"カスタム"});
const baseSchema={
 color:{label:"ベースカラー",kind:"color",value:"#ffffff"},
 opacity:{label:"不透明度 %",kind:"number",value:100,min:0,max:100},
 faceMaterialMode:{label:"3D字幕の材質適用",kind:"select",value:"individual",options:["common","individual"],textOnly:true},
 captionEarth:{label:"地球GLSLを表示",kind:"boolean",value:false,textOnly:true},
 captionEarthSeed:{label:"地球シード",kind:"number",value:42,min:0,max:999999,step:1,textOnly:true},
 captionEarthSea:{label:"地球の海面 %",kind:"number",value:48,min:0,max:100,step:1,textOnly:true},
 captionEarthMount:{label:"地球の隆起 %",kind:"number",value:65,min:0,max:100,step:1,textOnly:true},
 captionEarthTemp:{label:"地球の気温 %",kind:"number",value:50,min:0,max:100,step:1,textOnly:true},
 captionEarthDetail:{label:"地球の細かさ %",kind:"number",value:65,min:0,max:100,step:1,textOnly:true},
 captionEarthCloud:{label:"地球の雲 %",kind:"number",value:25,min:0,max:100,step:1,textOnly:true},
 captionEarthSun:{label:"太陽の方向 %",kind:"number",value:55,min:0,max:100,step:1,textOnly:true},
 captionEarthYaw:{label:"地球の水平角",kind:"number",value:0,min:-180,max:180,step:1,textOnly:true},
 captionEarthPitch:{label:"地球の俯角",kind:"number",value:70,min:20,max:90,step:1,textOnly:true},
 captionEarthSpeed:{label:"地球の再生速度",kind:"number",value:1,min:0,max:3.33,step:.01,textOnly:true},
 captionTerrain:{label:"字幕に3D地形を表示",kind:"boolean",value:false,textOnly:true},
 captionTerrainSea:{label:"海面水位",kind:"number",value:50,min:0,max:100,step:1,textOnly:true},
 captionTerrainMount:{label:"山脈の隆起",kind:"number",value:60,min:0,max:100,step:1,textOnly:true},
 captionTerrainDetail:{label:"地形の細かさ",kind:"number",value:50,min:0,max:100,step:1,textOnly:true},
 captionForest:{label:"字幕に3Dの森を表示",kind:"boolean",value:false,textOnly:true},
 captionForestDensity:{label:"森の密度",kind:"number",value:60,min:0,max:100,step:1,textOnly:true},
 captionForestSeed:{label:"森のシード",kind:"number",value:17,min:0,max:16777215,step:1,textOnly:true},
 captionForestSpeed:{label:"森の動き",kind:"number",value:1,min:0,max:5,step:.01,textOnly:true},
 captionProcedural:{label:"プロシージャル字幕を有効化",kind:"boolean",value:false,textOnly:true},
 captionProceduralSource:{label:"GLSLコード",kind:"code",value:proceduralSurface.defaultSource,textOnly:true},
 captionProceduralScale:{label:"模様の拡大率",kind:"number",value:1,min:.01,max:100,step:.01,textOnly:true},
 captionProceduralSpeed:{label:"アニメーション速度",kind:"number",value:0,min:-10,max:10,step:.01,textOnly:true},
 captionProceduralSeed:{label:"シード",kind:"number",value:1,min:0,max:16777215,step:1,textOnly:true},
 captionProceduralStrength:{label:"模様の強さ %",kind:"number",value:100,min:0,max:100,textOnly:true},
 captionCutEnabled:{label:"3D字幕の切り取り",kind:"boolean",value:false,textOnly:true},
 captionCutAxis:{label:"切断面の軸",kind:"select",value:"x",options:["x","y","z"],textOnly:true},
 captionCutPosition:{label:"切断位置 %",kind:"number",value:0,min:-100,max:100,step:0.1,textOnly:true},
 captionCutInvert:{label:"切り取る側を反転",kind:"boolean",value:false,textOnly:true},
 sideColor:{label:"側面カラー",kind:"color",value:"#ffffff",textOnly:true},
 bevelColor:{label:"ベベルカラー",kind:"color",value:"#ffffff",textOnly:true},
 outline1Color:{label:"縁取り1 色",kind:"color",value:"#ffffff",textOnly:true},
 outline1Width:{label:"縁取り1 幅 px",kind:"number",value:0,min:0,max:32,step:.1,textOnly:true},
 outline2Color:{label:"縁取り2 色",kind:"color",value:"#ff48d8",textOnly:true},
 outline2Width:{label:"縁取り2 幅 px",kind:"number",value:0,min:0,max:32,step:.1,textOnly:true},
 outline3Color:{label:"縁取り3 色",kind:"color",value:"#ffffff",textOnly:true},
 outline3Width:{label:"縁取り3 幅 px",kind:"number",value:0,min:0,max:32,step:.1,textOnly:true},
 outline4Color:{label:"縁取り4 色",kind:"color",value:"#ffd43b",textOnly:true},
 outline4Width:{label:"縁取り4 幅 px",kind:"number",value:0,min:0,max:32,step:.1,textOnly:true},
 roughness:{label:"粗さ %",kind:"number",value:75,min:0,max:100},
 metallic:{label:"金属感 %",kind:"number",value:0,min:0,max:100},
 reflectivity:{label:"反射感 %",kind:"number",value:20,min:0,max:100},
 transmission:{label:"透過率 %",kind:"number",value:0,min:0,max:100},
 ior:{label:"屈折率 IOR",kind:"number",value:1.5,min:1,max:2.333},
 thickness:{label:"光の厚み",kind:"number",value:1,min:0,max:256},
 clearcoat:{label:"クリアコート %",kind:"number",value:0,min:0,max:100},
 clearcoatRoughness:{label:"クリアコート粗さ %",kind:"number",value:20,min:0,max:100},
 anisotropy:{label:"異方性反射",kind:"number",value:0,min:0,max:1},
 iridescence:{label:"虹色干渉 %",kind:"number",value:0,min:0,max:100},
 iridescenceIor:{label:"干渉屈折率",kind:"number",value:1.3,min:1,max:2.333},
 iridescenceThicknessMin:{label:"干渉厚み 最小 nm",kind:"number",value:100,min:0,max:1000},
 iridescenceThicknessMax:{label:"干渉厚み 最大 nm",kind:"number",value:400,min:0,max:1000},
 dispersion:{label:"色分散 %",kind:"number",value:0,min:0,max:100},
 textureStyle:{label:"表面模様",kind:"select",value:"none",options:["none","facets","holographic","opalescent","gradient"],textOnly:true},
 gradientStart:{label:"グラデーション開始色",kind:"color",value:"#ff3d8f",textOnly:true},
 gradientEnd:{label:"グラデーション終了色",kind:"color",value:"#ffd43b",textOnly:true},
 gradientAngle:{label:"グラデーション角度 °",kind:"number",value:45,min:-360,max:360,step:1,textOnly:true},
 normalMapStrength:{label:"結晶法線マップ強度 %",kind:"number",value:28,min:0,max:100,textOnly:true},
 roughnessMapStrength:{label:"粗さマップ変化 %",kind:"number",value:35,min:0,max:100,textOnly:true},
 outerGlowColor:{label:"外側発光色",kind:"color",value:"#8deaff",textOnly:true},
 outerGlowStrength:{label:"外側発光強度 %",kind:"number",value:0,min:0,max:100,textOnly:true},
 outerGlowBlur:{label:"外側発光ぼかし px",kind:"number",value:12,min:0,max:80,step:.1,textOnly:true},
 innerGlowColor:{label:"内側発光色",kind:"color",value:"#ffffff",textOnly:true},
 innerGlowStrength:{label:"内側発光強度 %",kind:"number",value:0,min:0,max:100,textOnly:true},
 innerGlowRadius:{label:"内側発光幅 px",kind:"number",value:4,min:0,max:32,step:.1,textOnly:true},
 innerShadowColor:{label:"内側シャドウ色",kind:"color",value:"#000000",textOnly:true},
 innerShadowStrength:{label:"内側シャドウ強度 %",kind:"number",value:0,min:0,max:100,textOnly:true},
 innerShadowRadius:{label:"内側シャドウ幅 px",kind:"number",value:4,min:0,max:32,step:.1,textOnly:true},
 innerShadowOffsetX:{label:"内側シャドウ X px",kind:"number",value:0,min:-32,max:32,step:.1,textOnly:true},
 innerShadowOffsetY:{label:"内側シャドウ Y px",kind:"number",value:0,min:-32,max:32,step:.1,textOnly:true},
 shadowColor:{label:"3D字幕の影色",kind:"color",value:"#000000",textOnly:true},
 shadowStrength:{label:"3D字幕の影濃度 %",kind:"number",value:0,min:0,max:100,textOnly:true},
 shadowBlur:{label:"3D字幕の影ぼかし px",kind:"number",value:8,min:0,max:80,step:.1,textOnly:true},
 shadowOffsetX:{label:"3D字幕の影 X px",kind:"number",value:4,min:-128,max:128,step:.1,textOnly:true},
 shadowOffsetY:{label:"3D字幕の影 Y px",kind:"number",value:6,min:-128,max:128,step:.1,textOnly:true},
 highlightColor:{label:"流れるハイライト色",kind:"color",value:"#ffffff",textOnly:true},
 highlightStrength:{label:"流れるハイライト強度 %",kind:"number",value:0,min:0,max:100,textOnly:true},
 highlightWidth:{label:"流れるハイライト幅 px",kind:"number",value:16,min:1,max:128,step:.1,textOnly:true},
 highlightSpeed:{label:"流れるハイライト速度 px/s",kind:"number",value:160,min:-2000,max:2000,step:.1,textOnly:true},
 highlightAngle:{label:"流れるハイライト角度 °",kind:"number",value:-45,min:-360,max:360,step:.1,textOnly:true},
 emissionColor:{label:"発光色",kind:"color",value:"#ffffff"},
 emission:{label:"発光強度 %",kind:"number",value:0,min:0,max:100},
 receiveLight:{label:"個別照射を受ける",kind:"boolean",value:true},
 castShadow:{label:"影を落とす",kind:"boolean",value:true},
 media3D:{label:"素材を立体化（板状）",kind:"boolean",value:false,mediaOnly:true},
 mediaDepth:{label:"素材の厚み px",kind:"number",value:32,min:.1,max:256,step:.1,mediaOnly:true},
 mediaSideColor:{label:"素材側面カラー",kind:"color",value:"#707070",mediaOnly:true},
 text3D:{label:"字幕を3Dメッシュ化",kind:"boolean",value:false,textOnly:true},
 extrusionDepth:{label:"押し出し深さ px",kind:"number",value:16,min:.1,max:256,step:.1,textOnly:true},
 bevelEnabled:{label:"角を丸める（ベベル）",kind:"boolean",value:true,textOnly:true},
 bevelSize:{label:"ベベル幅 px",kind:"number",value:2,min:0,max:32,step:.1,textOnly:true},
 bevelThickness:{label:"ベベル深さ px",kind:"number",value:2,min:0,max:32,step:.1,textOnly:true},
 bevelSegments:{label:"丸みの分割数",kind:"number",value:3,min:1,max:12,step:1,textOnly:true},
 sectionSpacing:{label:"断面間隔（倍率）",kind:"number",value:1,min:1,max:4,step:.25,textOnly:true},
 reflectionStrength:{label:"鏡像の不透明度 %",kind:"number",value:0,min:0,max:100},
 reflectionGap:{label:"鏡像との間隔 px",kind:"number",value:0,min:0,max:200},
 reflectionFade:{label:"鏡像のフェード %",kind:"number",value:85,min:0,max:100}
};
const facePBRKeys=Object.freeze(["opacity","roughness","metallic","reflectivity","transmission","ior","thickness","clearcoat","clearcoatRoughness","anisotropy","iridescence","iridescenceIor","iridescenceThicknessMin","iridescenceThicknessMax","dispersion","emissionColor","emission"]);
// Geometry bevelThickness is independent of the optical PBR thickness.
const faceKey=(face,key)=>face==="bevel"&&key==="thickness"?"bevelOpticalThickness":face+key[0].toUpperCase()+key.slice(1);
const faceRules={},faceFields={sideColor:"side",bevelColor:"bevel"};
for(const face of ["side","bevel"]){
 const flag=face+"PbrOverride";faceRules[flag]={label:"PBR材質も個別設定",kind:"boolean",value:false,textOnly:true};faceFields[flag]=face;
 for(const key of facePBRKeys){const field=faceKey(face,key);if(Object.hasOwn(baseSchema,field)||Object.hasOwn(faceRules,field))throw Error("Duplicate face material field: "+field);faceRules[field]={...baseSchema[key],textOnly:true};faceFields[field]=face;}
}
const schema=Object.freeze({...baseSchema,...faceRules});
for(const rule of Object.values(schema))Object.freeze(rule);
const presets=Object.freeze({
 matte:Object.freeze({roughness:85,reflectivity:5}),
 metal:Object.freeze({roughness:20,metallic:90,reflectivity:85}),
 glass:Object.freeze({color:"#d9f2ff",roughness:10,reflectivity:55,transmission:65}),
 emissive:Object.freeze({roughness:60,reflectivity:0,emissionColor:"#a6e9ff",emission:65}),
 gold:Object.freeze({text3D:true,color:"#ffd36a",sideColor:"#8a4d0c",bevelColor:"#fff1b7",metallic:100,roughness:16,reflectivity:90,clearcoat:35,bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4}),
 silver:Object.freeze({text3D:true,color:"#dfe6f2",sideColor:"#69778b",bevelColor:"#ffffff",metallic:96,roughness:12,reflectivity:90,clearcoat:45,bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4}),
 platinum:Object.freeze({text3D:true,color:"#dbe4f0",sideColor:"#667080",bevelColor:"#ffffff",metallic:100,roughness:10,reflectivity:95,clearcoat:55,bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4}),
 chrome:Object.freeze({text3D:true,color:"#f1f4f7",sideColor:"#59606a",bevelColor:"#ffffff",metallic:100,roughness:5,reflectivity:100,clearcoat:80,bevelEnabled:true,bevelSize:2.5,bevelThickness:2,bevelSegments:5}),
 diamond:Object.freeze({text3D:true,color:"#e3fbff",sideColor:"#65a9c2",bevelColor:"#ffffff",roughness:2,transmission:88,ior:2.333,thickness:3,clearcoat:100,iridescence:22,dispersion:35,textureStyle:"facets",bevelEnabled:true,bevelSize:2.5,bevelThickness:2,bevelSegments:5}),
 ruby:Object.freeze({text3D:true,color:"#e20e3d",sideColor:"#5f001a",bevelColor:"#ff9bad",roughness:12,transmission:48,ior:1.77,thickness:3,clearcoat:95,textureStyle:"facets",bevelEnabled:true,bevelSize:3,bevelThickness:2.5,bevelSegments:5}),
 sapphire:Object.freeze({text3D:true,color:"#2248dc",sideColor:"#07104e",bevelColor:"#9bb6ff",roughness:10,transmission:50,ior:1.77,thickness:3,clearcoat:95,textureStyle:"facets",bevelEnabled:true,bevelSize:3,bevelThickness:2.5,bevelSegments:5}),
 emerald:Object.freeze({text3D:true,color:"#08a86d",sideColor:"#03462f",bevelColor:"#a5ffd2",roughness:12,transmission:44,ior:1.58,thickness:3,clearcoat:95,textureStyle:"facets",bevelEnabled:true,bevelSize:3,bevelThickness:2.5,bevelSegments:5}),
 amethyst:Object.freeze({text3D:true,color:"#923ae0",sideColor:"#32105e",bevelColor:"#e1b7ff",roughness:12,transmission:48,ior:1.54,thickness:3,clearcoat:95,textureStyle:"facets",bevelEnabled:true,bevelSize:3,bevelThickness:2.5,bevelSegments:5}),
 crystal:Object.freeze({text3D:true,color:"#eafcff",sideColor:"#88b6c3",bevelColor:"#ffffff",roughness:4,transmission:92,ior:1.46,thickness:4,clearcoat:100,textureStyle:"facets",bevelEnabled:true,bevelSize:2,bevelThickness:2,bevelSegments:5}),
 rainbowCrystal:Object.freeze({text3D:true,color:"#f4efff",sideColor:"#9378ba",bevelColor:"#ffffff",roughness:5,transmission:84,ior:1.52,thickness:4,clearcoat:100,iridescence:100,iridescenceIor:1.4,iridescenceThicknessMin:120,iridescenceThicknessMax:750,dispersion:70,textureStyle:"opalescent",bevelEnabled:true,bevelSize:2,bevelThickness:2,bevelSegments:5}),
 glass3d:Object.freeze({text3D:true,color:"#d9f2ff",sideColor:"#7ba6bd",bevelColor:"#ffffff",roughness:4,transmission:94,ior:1.5,thickness:4,clearcoat:100,bevelEnabled:true,bevelSize:2,bevelThickness:2,bevelSegments:5}),
 ice:Object.freeze({text3D:true,color:"#bdefff",sideColor:"#558aa6",bevelColor:"#e6fbff",roughness:9,transmission:62,ior:1.31,thickness:6,clearcoat:90,textureStyle:"facets",bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:5}),
 neon:Object.freeze({text3D:true,color:"#ff48d8",sideColor:"#7e176b",bevelColor:"#ffc8f3",roughness:25,clearcoat:40,emissionColor:"#ff28c8",emission:90,bevelEnabled:true,bevelSize:2,bevelThickness:2,bevelSegments:4}),
 hologram:Object.freeze({text3D:true,color:"#ffffff",sideColor:"#6844a0",bevelColor:"#ffffff",roughness:18,metallic:45,iridescence:100,iridescenceThicknessMin:80,iridescenceThicknessMax:850,clearcoat:80,textureStyle:"holographic",bevelEnabled:true,bevelSize:2,bevelThickness:2,bevelSegments:4}),
 opal:Object.freeze({text3D:true,color:"#f9e8ff",sideColor:"#a47aa8",bevelColor:"#ffffff",roughness:12,metallic:15,iridescence:78,iridescenceThicknessMin:180,iridescenceThicknessMax:650,clearcoat:90,textureStyle:"opalescent",bevelEnabled:true,bevelSize:2.5,bevelThickness:2,bevelSegments:4}),
 pearl:Object.freeze({text3D:true,color:"#fff0e4",sideColor:"#a88b82",bevelColor:"#ffffff",roughness:20,metallic:8,iridescence:28,iridescenceThicknessMin:80,iridescenceThicknessMax:420,clearcoat:85,bevelEnabled:true,bevelSize:3,bevelThickness:2,bevelSegments:4}),
 custom:Object.freeze({})
});
function normalize(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("マテリアル設定が不正です。");
 // PR #145 briefly allowed optical thickness (up to 256) under the shape
 // key. A value outside the original geometry range is recoverable as
 // optical thickness, but the previous shape value cannot be inferred.
 if(Object.hasOwn(raw,"bevelPbrOverride")&&!Object.hasOwn(raw,"bevelOpticalThickness")&&Number.isFinite(raw.bevelThickness)&&raw.bevelThickness>32&&raw.bevelThickness<=256){
  raw={...raw,bevelOpticalThickness:raw.bevelThickness,bevelThickness:baseSchema.bevelThickness.value};
 }
 const p=Object.fromEntries(Object.entries(schema).map(([k,r])=>[k,r.value]));
 for(const [k,v] of Object.entries(raw)){
  if(!Object.hasOwn(schema,k))throw Error("未対応の材質設定: "+k);
  const r=schema[k];
  if(r.kind==="number"&&(!Number.isFinite(v)||v<r.min||v>r.max))throw Error(k+" の範囲が不正です。");
  if(r.kind==="color"&&(typeof v!=="string"||!/^#[0-9a-f]{6}$/i.test(v)))throw Error("色は #RRGGBB 形式です。");
  if(r.kind==="boolean"&&typeof v!=="boolean")throw Error("真偽値を指定してください。");
  if(r.kind==="select"&&(!r.options.includes(v)))throw Error(k+" の選択肢が不正です。");
  if(r.kind==="code")proceduralSurface.validateSource(v);
  if(["captionProceduralSeed","captionForestSeed","captionEarthSeed"].includes(k)&&!Number.isInteger(v))throw Error("シードは整数で指定してください。");
  p[k]=r.kind==="color"?v.toLowerCase():v;
 }
 if(p.captionEarth&&(p.text3D||p.captionProcedural||p.captionForest||p.captionTerrain))throw Error("地球GLSLは他の字幕生成と併用できません。");
 if((p.captionForest||p.captionTerrain)&&(p.text3D||p.captionProcedural))throw Error("3Dの森は平面字幕専用です。3D字幕とプロシージャル字幕を無効にしてください。");
 // Missing per-face values in old projects inherit the front settings.
 // Keep them even in common mode; only rendering resolves the active mode.
 for(const face of ["side","bevel"])for(const key of facePBRKeys){
  const field=faceKey(face,key);if(!Object.hasOwn(raw,field))p[field]=p[key];
 }
 return p;
}
function preset(name){if(!Object.hasOwn(presets,name))throw Error("未対応の材質です。");return normalize(presets[name]);}
function commandMaterial(raw,kind="text"){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("material は設定オブジェクトにしてください。");
 let base=normalize({});
 if(raw.preset!==undefined){if(typeof raw.preset!=="string"||!Object.hasOwn(presets,raw.preset))throw Error("material.preset は利用可能なプリセット名にしてください。");base=preset(raw.preset);}
 const overrides={};
 for(const [key,value] of Object.entries(raw)){
  if(key==="preset")continue;
  if(!Object.hasOwn(schema,key))throw Error("未対応の材質設定: "+key);
  if(kind==="text"&&schema[key].mediaOnly&&value!==schema[key].value)throw Error("素材立体化は画像・動画・PSD専用です。");
  if(kind!=="text"&&schema[key].textOnly)throw Error("3D字幕専用の材質設定「"+key+"」はテキストアイテムだけに使えます。");
  overrides[key]=value;
 }
 if(kind!=="text"&&base.text3D)throw Error("3D字幕プリセットはテキストアイテムだけに使えます。");
 return normalize({...base,...overrides});
}
const clamp=x=>Math.max(0,Math.min(1,x));
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
function appearance(material,light){
 if(!Array.isArray(light)||light.length!==3||light.some(v=>!Number.isFinite(v)))throw Error("照射値が不正です。");
 // Illumination multiplies source RGB, never adds a white veil to dark pixels.
 if(!material)return {slope:light.map(v=>1+clamp(v)),intercept:[0,0,0],opacity:1};
 const p=normalize(material),base=rgb(p.color),em=rgb(p.emissionColor),metal=p.metallic/100,rough=p.roughness/100,reflect=p.reflectivity/100,emit=p.emission/100;
 const incident=light.map(v=>p.receiveLight?clamp(v):0);
 // Approximate multiplicative exposure, not PBR. Only explicit material emission may lift black.
 const gain=incident.map((v,i)=>clamp(v*((1-metal)*.75+reflect*(1-rough)*(.35+.65*metal*base[i]))));
const intercept=em.map(v=>v*emit);
 return {slope:base.map((v,i)=>v*(1+gain[i])*(1-intercept[i])),intercept,opacity:p.opacity/100*(1-p.transmission/100)};
}
function reflection(material){
 if(!material||!material.reflectionStrength)return null;
 const p=normalize(material),alpha=p.reflectionStrength/100;
 return {opacity:alpha,gap:p.reflectionGap,farOpacity:alpha*(1-p.reflectionFade/100)};
}
function commandValue(field,raw){
 if(!Object.hasOwn(schema,field))throw Error("未対応の材質設定です。");
 const rule=schema[field];let value=raw;
 if(rule.kind==="number"){if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw))throw Error("数値を指定してください。");value=Number(raw);}
 if(rule.kind==="boolean"){if(!["true","false"].includes(raw))throw Error("true / false を指定してください。");value=raw==="true";}
 if(rule.kind==="select"&&typeof raw!=="string")throw Error("選択肢を文字列で指定してください。");
 return normalize({[field]:value})[field];
}
// V6 has one straight bevel and no section-spacing control. Preserve the
// legacy fields in schema/JSON for existing presets and comparison engines.
function shapeControlVisible(key,version="v6"){
 if(key.startsWith("captionCut"))return version==="v6";
 if(version==="v6")return !["bevelSegments","sectionSpacing"].includes(key);
 return key!=="faceMaterialMode"&&!Object.hasOwn(faceRules,key);
}
function surfaceField(key){return faceFields[key]||null;}
function faceControlVisible(key,p,version="v6"){
 const face=surfaceField(key);if(version!=="v6"||!face)return true;
 if(p.faceMaterialMode==="common")return false;
 return key===face+"Color"||key===face+"PbrOverride"||p[face+"PbrOverride"]===true;
}
function facePBR(p,face){
 if(face==="front"||p.faceMaterialMode==="common")return {...p};
 const result={...p,color:p[face+"Color"]||p.color};
 if(p[face+"PbrOverride"]===true)for(const key of facePBRKeys){
  const field=faceKey(face,key);if(p[field]!==undefined)result[key]=p[field];
 }
 return result;
}
return Object.freeze({supported,names,schema,normalize,preset,commandMaterial,appearance,reflection,commandValue,shapeControlVisible,faceControlVisible,surfaceField,facePBR});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieMaterials;
