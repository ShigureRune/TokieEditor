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
 const sources=new WeakMap();
 // Keep only transforms and light settings; the imported scene can be disposed.
 function register(file,loaded,fit){
  const {T,model}=loaded;let state;
  try{state=collect(model,T);}catch(e){sources.delete(file);return;}
  model.updateMatrixWorld(true);
  sources.set(file,{T,fit,lights:state.lights.map((o,i)=>({
   base:state.defaults[i],parent:o.parent?o.parent.matrixWorld.clone():new T.Matrix4(),scale:o.scale.clone()
  }))});
 }
 function sceneLights(file,overrides,pose,fade=1){
  const data=sources.get(file);if(!data)return [];
  const {T,fit}=data,rows=new Map(validate(overrides||[]).map(r=>[r.index,r]));
  const rad=Math.PI/180,instance=new T.Matrix4().compose(new T.Vector3(pose.x,pose.y,pose.z),
   new T.Quaternion().setFromEuler(new T.Euler(pose.rx*rad,pose.ry*rad,pose.rz*rad,"ZYX")),new T.Vector3().setScalar(pose.scale));
  const fitted=new T.Matrix4().makeScale(fit.scale,fit.scale,fit.scale).setPosition(...fit.offset);
  const world=instance.multiply(fitted),scale=fit.scale*pose.scale,out=[];
  for(const {base,parent,scale:localScale} of data.lights){
   const v=rows.get(base.index)||base;if(v.type!==base.type||!v.enabled||v.intensity<=0)continue;
   const local=new T.Matrix4().compose(new T.Vector3(...v.position),
    new T.Quaternion().setFromEuler(new T.Euler(...v.rotation.map(n=>n*rad))),localScale);
   const matrix=world.clone().multiply(parent).multiply(local);
   const position=new T.Vector3().setFromMatrixPosition(matrix).toArray();
   const aim=new T.Vector3(0,0,-1).transformDirection(matrix).toArray();
   const intensity=v.intensity*(v.type==="directional"?1:scale*scale)*Math.max(0,fade);
   out.push({type:v.type,color:new T.Color(v.color).toArray(),position,aim,
    direction:aim.map(n=>-n),range:v.range>0?v.range*scale:1e12,decay:2,
    cone:v.angle*rad,penumbra:v.penumbra,gain:1,sourceGain:intensity/(2.5*(v.type==="directional"?1:256*256))});
   if(out.length>=16)break;
  }
  return out;
 }
 const api=Object.freeze({validate,collect,apply,photometry,scalePhotometry,register,sceneLights});
 if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieModelLights=api;
})(typeof globalThis!=="undefined"?globalThis:this);
