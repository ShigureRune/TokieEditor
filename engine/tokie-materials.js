/* Planar material appearance. Not a PBR or ray-tracing renderer. */
const TokieMaterials=(()=>{
"use strict";
const supported=kind=>["image","video","text","psd"].includes(kind);
const names=Object.freeze({matte:"つや消し",metal:"金属",glass:"ガラス風",emissive:"発光",custom:"カスタム"});
const schema=Object.freeze({
 color:{label:"ベースカラー",kind:"color",value:"#ffffff"},
 roughness:{label:"粗さ %",kind:"number",value:75,min:0,max:100},
 metallic:{label:"金属感 %",kind:"number",value:0,min:0,max:100},
 reflectivity:{label:"反射感 %",kind:"number",value:20,min:0,max:100},
 transmission:{label:"透過率 %",kind:"number",value:0,min:0,max:100},
 emissionColor:{label:"発光色",kind:"color",value:"#ffffff"},
 emission:{label:"発光強度 %",kind:"number",value:0,min:0,max:100},
 receiveLight:{label:"個別照射を受ける",kind:"boolean",value:true},
 castShadow:{label:"落ち影を表示",kind:"boolean",value:false},
 reflectionStrength:{label:"鏡像の不透明度 %",kind:"number",value:0,min:0,max:100},
 reflectionGap:{label:"鏡像との間隔 px",kind:"number",value:0,min:0,max:200},
 reflectionFade:{label:"鏡像のフェード %",kind:"number",value:85,min:0,max:100}
});
for(const rule of Object.values(schema))Object.freeze(rule);
const presets=Object.freeze({
 matte:Object.freeze({roughness:85,reflectivity:5}),
 metal:Object.freeze({roughness:20,metallic:90,reflectivity:85}),
 glass:Object.freeze({color:"#d9f2ff",roughness:10,reflectivity:55,transmission:65}),
 emissive:Object.freeze({roughness:60,reflectivity:0,emissionColor:"#a6e9ff",emission:65}),
 custom:Object.freeze({})
});
function normalize(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("マテリアル設定が不正です。");
 const p=Object.fromEntries(Object.entries(schema).map(([k,r])=>[k,r.value]));
 for(const [k,v] of Object.entries(raw)){
  if(!Object.hasOwn(schema,k))throw Error("未対応の材質設定: "+k);
  const r=schema[k];
  if(r.kind==="number"&&(!Number.isFinite(v)||v<r.min||v>r.max))throw Error(k+" の範囲が不正です。");
  if(r.kind==="color"&&(typeof v!=="string"||!/^#[0-9a-f]{6}$/i.test(v)))throw Error("色は #RRGGBB 形式です。");
  if(r.kind==="boolean"&&typeof v!=="boolean")throw Error("真偽値を指定してください。");
  p[k]=r.kind==="color"?v.toLowerCase():v;
 }return p;
}
function preset(name){if(!Object.hasOwn(presets,name))throw Error("未対応の材質です。");return normalize(presets[name]);}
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
 return {slope:base.map((v,i)=>v*(1+gain[i])*(1-intercept[i])),intercept,opacity:1-p.transmission/100};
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
 return normalize({[field]:value})[field];
}
return Object.freeze({supported,names,schema,normalize,preset,appearance,reflection,commandValue});
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TokieMaterials;
