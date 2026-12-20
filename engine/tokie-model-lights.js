/* Per-instance overrides for KHR_lights_punctual lights in a GLB. */
(function(root){
 "use strict";
 const limit=64,types=["point","spot","directional"];
 const fields=["index","type","enabled","color","intensity","position","rotation","range","angle","penumbra"];
 const vector=v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e6);
 function validate(rows){
  if(!Array.isArray(rows)||rows.length>limit)throw Error("モデル光源設定が不正です。");
  const seen=new Set();
  return rows.map(r=>{
   if(!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).length!==fields.length||fields.some(k=>!Object.hasOwn(r,k))||
    !Number.isInteger(r.index)||r.index<0||r.index>=limit||seen.has(r.index)||!types.includes(r.type)||
    typeof r.enabled!=="boolean"||typeof r.color!=="string"||!/^#[0-9a-f]{6}$/i.test(r.color)||
    !Number.isFinite(r.intensity)||r.intensity<0||r.intensity>1e9||!vector(r.position)||!vector(r.rotation)||
    !Number.isFinite(r.range)||r.range<0||r.range>1e6||!Number.isFinite(r.angle)||r.angle<=0||r.angle>90||
    !Number.isFinite(r.penumbra)||r.penumbra<0||r.penumbra>1)throw Error("モデル光源設定が不正です。");
   seen.add(r.index);return {...r,color:r.color.toLowerCase(),position:[...r.position],rotation:[...r.rotation]};
  }).sort((a,b)=>a.index-b.index);
 }
 function collect(model,T){
  const lights=[];model.traverse(o=>{if(o.isPointLight||o.isSpotLight||o.isDirectionalLight)lights.push(o);});
  if(lights.length>limit)throw Error("編集できるモデル光源は64個までです。");
  const defaults=lights.map((o,index)=>({index,type:o.isSpotLight?"spot":o.isPointLight?"point":"directional",
   enabled:o.visible,color:"#"+o.color.getHexString(T.SRGBColorSpace),intensity:o.intensity,
   position:o.position.toArray(),rotation:[o.rotation.x,o.rotation.y,o.rotation.z].map(T.MathUtils.radToDeg),
   range:o.distance||0,angle:o.isSpotLight?o.angle*180/Math.PI:45,penumbra:o.isSpotLight?o.penumbra:0}));
  return {lights,defaults:validate(defaults)};
 }
 function apply(state,overrides,T){
  if(!state)return;
  const rows=validate(overrides||[]),map=new Map(rows.map(r=>[r.index,r]));
  if(rows.some(r=>!state.defaults[r.index]||state.defaults[r.index].type!==r.type))
   throw Error("モデル光源が素材と一致しません。");
  for(const [i,o] of state.lights.entries()){
   const base=state.defaults[i],r=map.get(i);
   if(r&&r.type!==base.type)throw Error("モデル光源の種類が素材と一致しません。");
   const v=r||base;
   o.visible=v.enabled;o.color.set(v.color);o.intensity=v.intensity;o.position.fromArray(v.position);
   o.rotation.set(...v.rotation.map(T.MathUtils.degToRad));
   if(o.isPointLight||o.isSpotLight)o.distance=v.range;
   if(o.isSpotLight){o.angle=v.angle*Math.PI/180;o.penumbra=v.penumbra;}
  }
 }
 // Fitting a GLB to the editor's 256-unit extent changes distances. Preserve
 // its illumination under inverse-square attenuation as the instance scales.
 function photometry(model){
  const out=[];model.traverse(o=>{if(o.isPointLight||o.isSpotLight)out.push({light:o,intensity:o.intensity,range:o.distance});});return out;
 }
 function scalePhotometry(rows,scale){
  if(!Number.isFinite(scale)||scale<=0||rows.some(r=>!Number.isFinite(r.intensity*scale*scale)||!Number.isFinite(r.range*scale)))
   throw Error("モデル光源の倍率が不正です。");
  for(const {light,intensity,range} of rows){light.intensity=intensity*scale*scale;light.distance=range*scale;}
 }
 const api=Object.freeze({validate,collect,apply,photometry,scalePhotometry});
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieModelLights=api;
})(typeof globalThis!=="undefined"?globalThis:this);
