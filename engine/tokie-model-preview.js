/* Experimental local GLB preview. Does not replace the project renderer. */
(function(root){
"use strict";
const LIMIT=32*1024*1024;
function validate(buffer){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<20||buffer.byteLength>LIMIT)throw Error("GLBは20バイト以上32MiB以下にしてください。");
 const v=new DataView(buffer);
 if(v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==buffer.byteLength)throw Error("GLB 2.0ヘッダーが不正です。");
 const n=v.getUint32(12,true);
 if(!n||n%4||20+n>buffer.byteLength||v.getUint32(16,true)!==0x4e4f534a)throw Error("GLB JSONチャンクが不正です。");
 let j;try{j=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(new Uint8Array(buffer,20,n)));}catch{throw Error("GLB JSONを解析できません。");}
 if(!j||j.asset?.version!=="2.0")throw Error("glTF 2.0モデルが必要です。");
 for(const row of [...(j.buffers||[]),...(j.images||[])])if(row.uri!==undefined&&(typeof row.uri!=="string"||!row.uri.startsWith("data:")))throw Error("外部ファイルを参照するGLBには対応していません。");
 if((j.extensionsRequired||[]).some(x=>["KHR_draco_mesh_compression","EXT_meshopt_compression","KHR_texture_basisu"].includes(x)))throw Error("圧縮モデルはこの試験版では未対応です。");
 let offset=20+n;
 while(offset<buffer.byteLength){if(offset+8>buffer.byteLength)throw Error("GLBチャンクが不正です。");const size=v.getUint32(offset,true);if(size%4||offset+8+size>buffer.byteLength)throw Error("GLBチャンク長が不正です。");offset+=8+size;}
 return j;
}
// Named entity joints are identified by the original glTF node index, not
// loader-renamed display names. Rotations are offsets in each joint's local XYZ axes.
function entityPartsFromDoc(j){
 if(j?.asset?.generator!=="Tokie Entity Cuboids")return [];
 const nodes=j.nodes;
 if(!Array.isArray(nodes)||!nodes.length||nodes.length>64)return [];
 const names=new Set(),parts=[];
 for(let i=0;i<nodes.length;i++){
  const name=nodes[i]?.name;
  if(typeof name!=="string"||! /^[a-zA-Z0-9_-]{1,64}$/.test(name)||names.has(name))return [];
  names.add(name);parts.push({name,index:i});
 }
 return parts;
}
function entityParts(buffer){return entityPartsFromDoc(validate(buffer)).map(p=>p.name);}
function normalizeEntityPose(value){
 if(!Array.isArray(value)||value.length>64)throw Error("部位ポーズは最大64部位です。");
 const names=new Set();
 return value.map(p=>{
  if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).length!==2||typeof p.part!=="string"||! /^[a-zA-Z0-9_-]{1,64}$/.test(p.part)||names.has(p.part)||!Array.isArray(p.rotation)||p.rotation.length!==3||!p.rotation.every(v=>Number.isFinite(v)&&v>=-180&&v<=180))throw Error("エンティティ部位の回転が不正です。");
  names.add(p.part);return {part:p.part,rotation:[...p.rotation]};
 }).sort((a,b)=>a.part.localeCompare(b.part,"en"));
}
// Local joint animation interchange. Times are seconds; angles are degrees;
// translations use model-local pixel units. No script evaluation.
function normalizeEntityMotion(raw){
 const obj=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
 const num=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi;
 const vec=(v,limit)=>Array.isArray(v)&&v.length===3&&v.every(n=>num(n,-limit,limit));
 if(!obj(raw,["schema","name","source","duration","speed","loop","tracks","order"])||raw.schema!=="tokie-entity-animation/1"||typeof raw.name!=="string"||!raw.name.trim()||raw.name.length>100||!["custom","archive"].includes(raw.source)||!num(raw.duration,.01,3600)||!num(raw.speed,0,300)||typeof raw.loop!=="boolean"||raw.order!==undefined&&!["XYZ","ZYX"].includes(raw.order)||!Array.isArray(raw.tracks)||raw.tracks.length>64)throw Error("エンティティアニメーションの定義が不正です。");
 const parts=new Set();let total=0;
 const tracks=raw.tracks.map(track=>{
  if(!obj(track,["part","keys"])||typeof track.part!=="string"||! /^[a-zA-Z0-9_-]{1,64}$/.test(track.part)||parts.has(track.part)||!Array.isArray(track.keys)||!track.keys.length||track.keys.length>128)throw Error("部位トラックが不正です。");
  parts.add(track.part);let last=-1;
  const keys=track.keys.map(k=>{
   if(!obj(k,["time","rotation","translation","scale","easing"])||++total>512||!num(k.time,0,raw.duration)||k.time<=last||!vec(k.rotation,720)||!vec(k.translation,256)||k.scale!==undefined&&!vec(k.scale,16)||!["linear","smooth","hold"].includes(k.easing))throw Error("キーフレームが不正です（時刻の重複・上限・回転・移動量を確認）。");
   last=k.time;return {time:k.time,rotation:[...k.rotation],translation:[...k.translation],...(k.scale?{scale:[...k.scale]}:{}),easing:k.easing};
  });
  return {part:track.part,keys};
 });
 return {schema:raw.schema,name:raw.name,source:raw.source,duration:raw.duration,speed:raw.speed,loop:raw.loop,...(raw.order?{order:raw.order}:{}),tracks};
}
function newEntityMotion(duration=1){return normalizeEntityMotion({schema:"tokie-entity-animation/1",name:"カスタム",source:"custom",duration,speed:100,loop:true,tracks:[]});}
function motionTime(m,local){const t=Math.max(0,Number.isFinite(local)?local:0)*m.speed/100;return m.loop?t%m.duration:Math.min(t,m.duration);}
const motionCache=new WeakMap();
function sampleEntityMotion(raw,local){
 if(!raw)return [];
 let m=motionCache.get(raw);if(!m){m=normalizeEntityMotion(raw);motionCache.set(raw,m);}
 const t=motionTime(m,local),mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
 return m.tracks.map(track=>{
  const keys=track.keys;let a=keys[0],b=a;
  if(t>=keys.at(-1).time)a=b=keys.at(-1);
  else if(t>a.time){let i=1;while(keys[i].time<t)i++;a=keys[i-1];b=keys[i];}
  let f=a===b?0:(t-a.time)/(b.time-a.time);
  if(a.easing==="hold"&&f<1)f=0;else if(a.easing==="smooth")f=f*f*(3-2*f);
  return {part:track.part,rotation:mix(a.rotation,b.rotation,f),translation:mix(a.translation,b.translation,f),...(a.scale||b.scale?{scale:mix(a.scale??[1,1,1],b.scale??[1,1,1],f)}:{}),...(m.order?{order:m.order}:{})};
 });
}
function editEntityMotion(raw,part,key,remove=false){
 const m=normalizeEntityMotion(raw);if(m.source!=="custom")throw Error("カスタムに変換してから編集してください。");
 if(typeof part!=="string"||! /^[a-zA-Z0-9_-]{1,64}$/.test(part)||!Number.isFinite(key.time))throw Error("部位または時刻が不正です。");
 const tracks=m.tracks.filter(t=>t.part!==part),previous=m.tracks.find(t=>t.part===part),keys=(previous?.keys??[]).filter(k=>Math.abs(k.time-key.time)>1e-7);
 if(!remove)keys.push(key);keys.sort((a,b)=>a.time-b.time);if(keys.length)tracks.push({part,keys});
 return normalizeEntityMotion({...m,tracks});
}
function entityMotionForParts(raw,parts){
 const m=normalizeEntityMotion(raw),names=new Set(parts);
 if(m.tracks.some(t=>!names.has(t.part)))throw Error("選択モデルにない部位が含まれています。");
 return m;
}
// Independent timeline approximation of Warden render state.
const wardenNames=["bone","body","head","right_arm","left_arm","right_leg","left_leg","right_tendril","left_tendril","right_ribcage","left_ribcage"];
function isWardenParts(parts){return Array.isArray(parts)&&wardenNames.every(p=>parts.includes(p));}
function normalizeWarden(v){
 const defaults={idle:true,walk:0,pace:1,yaw:0,pitch:0,tendril:0,anger:0,glow:true};
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!Object.hasOwn(defaults,k)))throw Error("ウォーデン動作設定が不正です。");
 const out={...defaults,...v};
 for(const k of ["idle","glow"])if(typeof out[k]!=="boolean")throw Error("真偽値が必要です。");
 for(const [k,lo,hi] of [["walk",0,1],["pace",0,4],["yaw",-180,180],["pitch",-90,90],["tendril",0,1],["anger",0,1]])if(!Number.isFinite(out[k])||out[k]<lo||out[k]>hi)throw Error("設定範囲外: "+k);
 return out;
}
function wardenFrame(raw,seconds){
 const v=normalizeWarden(raw),ticks=Math.max(0,Number.isFinite(seconds)?seconds:0)*20;
 const phase=ticks*v.pace*v.walk*.8662,amp=Math.min(.5,3*v.walk),lean=Math.min(.35,amp),cos=Math.cos(phase),sin=Math.sin(phase);
 const idle=v.idle?1:0,ic=Math.cos(ticks*.1)*idle,is=Math.sin(ticks*.1)*idle,deg=180/Math.PI;
 const r=(part,x,y=0,z=0)=>({part,rotation:[x*deg,y*deg,z*deg],translation:[0,0,0],order:"ZYX"});
 const feel=v.tendril*Math.cos(ticks*2.25)*Math.PI*.1;
 const motion=[r("head",v.pitch/deg-1.2*sin*lean+.06*is,-v.yaw/deg,-(.3*sin*amp+.06*ic)),r("body",cos*lean+.025*ic,0,-(.1*sin*amp+.025*is)),r("left_leg",cos*amp),r("right_leg",-cos*amp),r("left_arm",-.8*cos*amp),r("right_arm",-.8*sin*amp),r("left_tendril",feel),r("right_tendril",-feel)];
 const period=40-Math.floor(30*v.anger),heart=Math.max(0,1-(ticks%period)/10),spot=Math.cos(ticks*.045)*.25;
 return {motion,lights:{bio:v.glow?1:0,spot1:v.glow?Math.max(0,spot):0,spot2:v.glow?Math.max(0,-spot):0,tendril:v.glow?v.tendril:0,heart:v.glow?heart:0}};
}
function combineWardenMotion(dynamic,fixed){const names=new Set((fixed??[]).map(p=>p.part));return [...dynamic.filter(p=>!names.has(p.part)),...(fixed??[])];}
function wardenLayers(model){
 const result=new Map();
 model.traverse(obj=>{if(!obj.isMesh)return;for(const mat of (Array.isArray(obj.material)?obj.material:[obj.material])){
  const key=/^tokie_warden_(bio|spot1|spot2|tendril|heart)$/.exec(mat?.name??"")?.[1];if(!key)continue;
  mat.transparent=true;mat.depthWrite=false;mat.polygonOffset=true;mat.polygonOffsetFactor=-1;mat.polygonOffsetUnits=-1;mat.toneMapped=false;mat.opacity=0;
  obj.renderOrder=1+["bio","spot1","spot2","tendril","heart"].indexOf(key);
  if(!result.has(key))result.set(key,new Set());result.get(key).add(mat);
 }});
 return result;
}
function applyWardenLayers(layers,lights){for(const [key,mats] of layers)for(const mat of mats){mat.opacity=lights?.[key]??0;mat.visible=mat.opacity>0;}}
function entityJoints(doc,associations,model){
 const parts=entityPartsFromDoc(doc),indices=new Map(parts.map(p=>[p.index,p.name])),joints=new Map();
 if(!parts.length)return joints;
 model.traverse(obj=>{
  const name=indices.get(associations?.get(obj)?.nodes);
  if(name!==undefined&&!joints.has(name))joints.set(name,{object:obj,rest:obj.quaternion.clone(),restPosition:obj.position?.clone?.(),restScale:obj.scale?.clone?.()});
 });
 return joints;
}
function applyEntityPose(joints,value,T,motion=[]){
 if(!joints?.size)return;
 const angles=new Map(normalizeEntityPose(value??[]).map(p=>[p.part,p.rotation])),animated=new Map(motion.map(p=>[p.part,p]));
 const euler=new T.Euler(0,0,0,"XYZ"),delta=new T.Quaternion();
 for(const [name,{object,rest,restPosition,restScale}] of joints){
  object.quaternion.copy(rest);
  const frame=animated.get(name);
  if(restScale){object.scale.copy(restScale);if(frame?.scale){object.scale.x*=frame.scale[0];object.scale.y*=frame.scale[1];object.scale.z*=frame.scale[2];}}
  if(restPosition){object.position.copy(restPosition);if(frame){const [x,y,z]=frame.translation;object.position.x+=x;object.position.y+=y;object.position.z+=z;}}
  const r=frame?.rotation??angles.get(name);if(r){euler.set(...r.map(v=>v*Math.PI/180),frame?.order??"XYZ");object.quaternion.multiply(delta.setFromEuler(euler));}
 }
}
function disposeModels(objects){
 const geometries=new Set(),materials=new Set(),textures=new Set(),skeletons=new Set();
 for(const obj of objects)obj?.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.skeleton)skeletons.add(o.skeleton);for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m){materials.add(m);for(const t of Object.values(m))if(t?.isTexture)textures.add(t);}});
 for(const g of geometries)g.dispose();for(const s of skeletons)s.dispose();for(const m of materials)m.dispose();for(const t of textures){t.dispose();t.source?.data?.close?.();}
}
// Shared loader for the preview and future timeline instances. Never fetch model
// dependencies from the network; only the pinned engine modules are imported.
function modelFit(min,max,extent=2){
 if(!Array.isArray(min)||!Array.isArray(max)||min.length!==3||max.length!==3||
    ![...min,...max,extent].every(Number.isFinite)||extent<=0||max.some((v,i)=>v<min[i]))throw Error("モデルのサイズが不正です。");
 const dimensions=max.map((v,i)=>v-min[i]),radius=Math.max(...dimensions),center=max.map((v,i)=>min[i]+dimensions[i]/2),scale=extent/radius;
 if(radius<=0||!Number.isFinite(radius)||!Number.isFinite(scale)||scale<=0||!center.every(Number.isFinite))throw Error("モデルのサイズが不正です。");
 const offset=center.map(v=>-v*scale||0);
 if(!offset.every(Number.isFinite))throw Error("モデルの中心が不正です。");
 return {center,dimensions,scale,offset};
}
async function loadModel(f){
 if(!f||!/\.glb$/i.test(f.name)||!Number.isFinite(f.size)||f.size>LIMIT||f.size<20)throw Error("32MiB以下の.glbを選んでください。");
 const bytes=await f.arrayBuffer(),doc=validate(bytes);
 const [T,{GLTFLoader}]=await Promise.all([import("three"),import("three/addons/loaders/GLTFLoader.js")]);
 const manager=new T.LoadingManager();
 manager.setURLModifier(u=>{if(!/^(data:|blob:)/i.test(u))throw Error("外部リソースの読み込みを拒否しました。");return u;});
 const loaded=await new GLTFLoader(manager).parseAsync(bytes,"");
 const scenes=[...new Set([...(loaded.scenes||[]),loaded.scene].filter(Boolean))];
 let released=false;
 // Dispose the union once, including materials shared between glTF scenes.
 const dispose=()=>{if(released)return;released=true;disposeModels(scenes);};
 try{
  if(!loaded.scene)throw Error("シーンがありません。");
  const box=new T.Box3().setFromObject(loaded.scene);
  if(box.isEmpty())throw Error("モデルのサイズが不正です。");
  const min=box.min.toArray(),max=box.max.toArray();modelFit(min,max);
  return {T,model:loaded.scene,min,max,dispose,entityJoints:entityJoints(doc,loaded.parser?.associations,loaded.scene),warden:isWardenParts(entityPartsFromDoc(doc).map(p=>p.name)),wardenLayers:doc.asset?.extras?.tokieEntity==="warden"?wardenLayers(loaded.scene):new Map()};
 }catch(e){dispose();throw e;}
}
// Inventory retains the source File, not a live WebGL scene or a rasterized preview.
async function inspectAsset(file){
 const loaded=await loadModel(file);
 try{
  const {min,max}=loaded,fit=modelFit(min,max);
  const bytes=await file.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("");
  return assetMeta({min:[...min],max:[...max],dimensions:fit.dimensions,size:file.size,hash});
 }finally{loaded.dispose();}
}
function assetMeta(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==5||!Number.isInteger(v.size)||v.size<20||v.size>LIMIT||typeof v.hash!=="string"||!/^[a-f0-9]{64}$/.test(v.hash))throw Error("GLB素材情報が不正です。");
 const fit=modelFit(v.min,v.max);
 if(!Array.isArray(v.dimensions)||v.dimensions.length!==3||v.dimensions.some((n,i)=>n!==fit.dimensions[i]))throw Error("GLB境界情報が不正です。");
 return {min:[...v.min],max:[...v.max],dimensions:fit.dimensions,size:v.size,hash:v.hash};
}
async function verifyAsset(file,expected){
 const meta=assetMeta(expected);
 if(!file||file.size!==meta.size)throw Error("元のGLBと一致しません。");
 const actual=await inspectAsset(file);
 if(JSON.stringify(actual)!==JSON.stringify(meta))throw Error("元のGLBと一致しません。");
 return actual;
}
function setup({dialog,open,close,file,host,status,capture,onCapture,canOpen}){
 let session=null,revision=0,busy=false,modelName="";
 function release(){revision++;busy=false;capture.disabled=true;file.disabled=false;file.value="";const s=session;session=null;if(!s)return;s.renderer.setAnimationLoop(null);s.controls.dispose();s.dispose();s.renderer.dispose();s.renderer.forceContextLoss();s.renderer.domElement.remove();}
 function message(s){status.textContent=s;}
 async function load(f){
  if(!f)return;release();const token=revision;busy=true;file.disabled=true;
  let local=null,loaded=null;
  try{
   if(!/\.glb$/i.test(f.name)||f.size>LIMIT)throw Error("32MiB以下の.glbを選んでください。");
   message("GLB解析・3Dエンジン読み込み中…");
   loaded=await loadModel(f);
   if(token!==revision)return;
   const {OrbitControls}=await import("three/addons/controls/OrbitControls.js");
   if(token!==revision)return;
   const {T,model,min,max,dispose}=loaded,fit=modelFit(min,max);
   const scene=new T.Scene(),pivot=new T.Group();pivot.scale.setScalar(fit.scale);pivot.position.set(...fit.offset);pivot.add(model);scene.add(pivot);
   const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
   local={renderer,model,dispose,controls:null};loaded=null;
   renderer.setPixelRatio(1);renderer.setSize(768,768,false);renderer.setClearColor(0,0);renderer.domElement.style.cssText="width:100%;height:100%;object-fit:contain;display:block;touch-action:none";
   const camera=new T.PerspectiveCamera(40,1,.01,100);camera.position.set(4,3,5);
   const controls=new OrbitControls(camera,renderer.domElement);local.controls=controls;controls.enableDamping=true;controls.minDistance=.5;controls.maxDistance=30;controls.update();
   scene.add(new T.HemisphereLight(0xffffff,0x777788,2));
   const light=new T.DirectionalLight(0xffffff,3);light.position.set(3,5,4);scene.add(light);
   host.replaceChildren(renderer.domElement);
   session={...local,scene,camera};local=null;modelName=f.name.replace(/\.glb$/i,"");
   renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
   capture.disabled=false;message("読み込み成功：ドラッグで回転、ホイール/ピンチで拡大縮小。");
  }catch(e){if(token===revision)message("読み込み失敗: "+e.message);}
  finally{
   if(loaded)loaded.dispose();
   if(local){local.controls?.dispose();local.dispose();local.renderer.dispose();local.renderer.forceContextLoss();}
   if(token===revision){busy=false;file.disabled=false;}
  }
 }
 open.onclick=()=>{if(!canOpen()){message("現在は利用できません。");return;}if(!dialog.open)dialog.showModal();};
 close.onclick=()=>dialog.close();dialog.addEventListener("close",release);
 file.onchange=()=>{const f=file.files[0];void load(f);};
 capture.onclick=async()=>{if(!session||busy||!canOpen())return;const s=session,token=revision;busy=true;capture.disabled=true;file.disabled=true;
  try{s.renderer.render(s.scene,s.camera);const blob=await new Promise((res,rej)=>s.renderer.domElement.toBlob(b=>b?res(b):rej(Error("PNG生成失敗")),"image/png"));
   if(token!==revision)return;if(!canOpen())throw Error("現在のタイムラインに追加できません。");
   await onCapture(new File([blob],modelName+"-3d.png",{type:"image/png"}));if(token===revision)message("透過PNGをタイムラインに追加しました。");
  }catch(e){if(token===revision)message(e.message);}finally{if(token===revision){busy=false;capture.disabled=false;file.disabled=false;}}
 };
}
// Experimental scoped-camera timeline renderer: one WebGL context, separate
// transparent surfaces for the existing timeline composition, not shared depth.
function timelinePose(p,width,height,rig={projection:"orthographic",x:0,y:0,z:2000,rotationX:0,rotationY:0,rotationZ:0,zoom:100,fov:45}){
 if(!p||![p.x,p.y,p.z,p.rx,p.ry,p.rz,p.scale,width,height].every(Number.isFinite)||p.scale<=0||width<=0||height<=0)throw Error("モデル変形が不正です。");
 if(!rig||!["orthographic","perspective"].includes(rig.projection)||![rig.x,rig.y,rig.z,rig.rotationX,rig.rotationY,rig.rotationZ,rig.zoom,rig.fov].every(Number.isFinite)||rig.zoom<10||rig.zoom>400||rig.fov<15||rig.fov>90)throw Error("モデルカメラ設定が不正です。");
 const {near=1,far=10000}=rig;
 if(![near,far].every(Number.isFinite)||near<=0||far<=near)throw Error("カメラの描画範囲が不正です。");
 const rad=Math.PI/180,ratio=Math.min(1,1280/Math.max(width,height));
 return {position:[p.x,p.y,p.z],rotation:[p.rx*rad,p.ry*rad,p.rz*rad],scale:p.scale,
  width:Math.max(1,Math.round(width*ratio)),height:Math.max(1,Math.round(height*ratio)),extent:256,
  camera:{left:-width/2,right:width/2,top:height/2,bottom:-height/2,near,far,z:rig.z,projection:rig.projection,position:[rig.x,rig.y,rig.z],rotation:[rig.rotationX*rad,rig.rotationY*rad,rig.rotationZ*rad],zoom:rig.zoom/100,fov:rig.fov,aspect:width/height}};
}
// Conservative batching: a DOM layer between models, a different camera or
// lighting, or compositing opacity must never be swallowed by a shared pass.
function sharedModelPasses(rows){
 const result=[];
 for(const row of [...rows].sort((a,b)=>a.order-b.order)){
  const eligible=row.opaque===true&&row.opacity===1&&!row.pbr&&row.shadowId==null;
  const signature=eligible?JSON.stringify([row.camera,row.lights||[],!!row.hasTimelineLights]):null;
  const last=result.at(-1),previous=last?.rows.at(-1);
  const refractiveBackground=row.shadowId==null&&!!row.transmissive&&row.opacity===1&&!row.pbr&&!!last?.rows.length&&previous.order+1===row.order&&last.rows.every(bg=>bg.shadowId==null&&bg.opaque===true&&bg.opacity===1&&!bg.pbr&&JSON.stringify(bg.camera)===JSON.stringify(row.camera));
  if(signature!==null&&last?.signature===signature&&previous.order+1===row.order)last.rows.push(row);
  else if(refractiveBackground){last.rows.push(row);last.signature=null;}
  else result.push({signature,rows:[row]});
 }
 return result.map(p=>p.rows);
}
function hasTransmission(model){let found=false;model.traverse(o=>{if(o.isMesh)for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m?.transmission>0)found=true;});return found;}
function shareableModel(model,T){
 let safe=true;
 model.traverse(o=>{
  if(o.isLight||o.isSprite||o.isLine||o.isPoints)safe=false;
  if(o.isMesh)for(const m of (Array.isArray(o.material)?o.material:[o.material])){
   if(!m||m.transparent||m.opacity!==1||m.transmission>0||!m.depthTest||!m.depthWrite||m.blending!==T.NormalBlending)safe=false;
  }
 });
 return safe;
}
// Static local images: opaque, binary cutout and soft alpha use distinct depth policies.
function staticImageFormat(bytes){
 const b=new Uint8Array(bytes);
 if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return "jpeg";
 if(b.length<20||![137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n))return null;
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
 for(let i=8;i+12<=b.length;){
  const n=d.getUint32(i),type=d.getUint32(i+4);
  if(n>b.length-i-12||type===0x6163544c)return null; // acTL: animated PNG
  if(type===0x49454e44)return n===0?"png":null;
  i+=12+n;
 }
 return null;
}
function imagePlaneSize(sw,sh,width,height){
 if(![sw,sh,width,height].every(n=>Number.isFinite(n)&&n>0))throw Error("画像サイズが不正です。");
 const fit=Math.min(width/sw,height/sh);return [sw*fit,sh*fit];
}
function imageAlphaMode(data){
 if(!data||!Number.isInteger(data.length)||data.length===0||data.length%4!==0)throw Error("画像アルファ情報が不正です。");
 let cutout=false;
 for(let i=3;i<data.length;i+=4){
  if(data[i]===0)cutout=true;
  else if(data[i]!==255)return "blend";
 }
 return cutout?"cutout":"opaque";
}
function imageAlphaSettings(mode){
 if(mode==="opaque")return {transparent:false,alphaTest:0,depthWrite:true};
 if(mode==="cutout")return {transparent:false,alphaTest:.5,depthWrite:true};
 if(mode==="blend")return {transparent:true,alphaTest:0,depthWrite:false};
 throw Error("画像アルファモードが不正です。");
}
async function loadImagePlane(file,url){
 if(!file||file.size>32*1024*1024||typeof url!=="string"||!url.startsWith("blob:")||!staticImageFormat(await file.arrayBuffer()))return null;
 const image=new Image();image.src=url;await image.decode();
 const w=image.naturalWidth,h=image.naturalHeight;
 if(!w||!h||w>4096||h>4096||w*h>4194304)return null;
 const source=document.createElement("canvas");source.width=w;source.height=h;
 const ctx=source.getContext("2d",{willReadFrequently:true});if(!ctx)return null;
 ctx.drawImage(image,0,0);
 const alphaMode=imageAlphaMode(ctx.getImageData(0,0,w,h).data);
 const T=await import("three"),texture=new T.CanvasTexture(source);
 texture.colorSpace=T.SRGBColorSpace;
 // Binary alpha discards uncovered fragments before depth writes. Soft alpha
 // remains a separate compositing pass; do not occlude other objects with it.
 const geometry=new T.PlaneGeometry(1,1),material=new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,toneMapped:false,...imageAlphaSettings(alphaMode)});
 const model=new T.Mesh(geometry,material);
 const setExposure=root.TokieRendererLighting.attachPlaneExposure(T,material);
 return {T,model,imageSize:[w,h],alphaMode,setExposure,dispose(){geometry.dispose();material.dispose();texture.dispose();source.width=source.height=1;}};
}
// Reuse the editor's media element; never create another decoder or audio stream.
function videoFrameReady(video,url,time,tolerance){
 if(!video||video.tagName!=="VIDEO"||typeof url!=="string"||!url.startsWith("blob:")||video.currentSrc!==url||
  video.readyState<2||video.seeking||!Number.isFinite(video.duration)||video.duration<=0||
  ![video.videoWidth,video.videoHeight].every(n=>Number.isInteger(n)&&n>0&&n<=4096)||
  video.videoWidth*video.videoHeight>4194304||
  ![time,tolerance,video.currentTime].every(Number.isFinite)||tolerance<0)return false;
 return Math.abs(video.currentTime-Math.max(0,Math.min(video.duration,time)))<=tolerance+1e-7;
}
async function loadVideoPlane(video){
 const T=await import("three"),texture=new T.VideoTexture(video);
 texture.colorSpace=T.SRGBColorSpace;
 // Video alpha is codec/browser dependent. Never classify a whole movie
 // as opaque from a single frame; keep its pass independent.
 const geometry=new T.PlaneGeometry(1,1),material=new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,toneMapped:false,...imageAlphaSettings("blend")});
 const model=new T.Mesh(geometry,material);
 const setExposure=root.TokieRendererLighting.attachPlaneExposure(T,material);
 return {T,model,imageSize:[video.videoWidth,video.videoHeight],setExposure,videoTexture:texture,dispose(){geometry.dispose();material.dispose();texture.dispose();}};
}
// Single-line, center-anchored caption geometry in project pixel units.
function captionPlaneLayout(metrics,size,lineHeight,stroke){
 if(!metrics||![metrics.width,metrics.actualBoundingBoxLeft,metrics.actualBoundingBoxRight,metrics.actualBoundingBoxAscent,metrics.actualBoundingBoxDescent,metrics.fontBoundingBoxAscent,metrics.fontBoundingBoxDescent,size,lineHeight,stroke].every(Number.isFinite)||size<=0||lineHeight<=0||stroke<0||metrics.width<0)return null;
 const baseline=(metrics.fontBoundingBoxAscent-metrics.fontBoundingBoxDescent)/2;
 const halfWidth=Math.max(metrics.width/2,metrics.actualBoundingBoxLeft-metrics.width/2,metrics.actualBoundingBoxRight-metrics.width/2)+stroke/2+2;
 const halfHeight=Math.max(size*lineHeight/2,metrics.actualBoundingBoxAscent-baseline,baseline+metrics.actualBoundingBoxDescent)+stroke/2+2;
 const width=Math.ceil(halfWidth*2),height=Math.ceil(halfHeight*2);
 if(width<1||height<1||width>4096||height>4096||width*height>4194304)return null;
 return {width,height,x:width/2,y:height/2+baseline};
}
async function loadCaptionPlane(spec){
 if(!spec||typeof spec.text!=="string"||!spec.text.trim()||spec.text.length>600||/[\r\n\t]/.test(spec.text))return null;
 const source=document.createElement("canvas"),ctx=source.getContext("2d");if(!ctx)return null;
 ctx.font=spec.font;
 const layout=captionPlaneLayout(ctx.measureText(spec.text),spec.size,spec.lineHeight,spec.stroke);if(!layout)return null;
 source.width=layout.width;source.height=layout.height;
 ctx.font=spec.font;ctx.textAlign="center";ctx.textBaseline="alphabetic";ctx.lineJoin="round";
 if(spec.stroke>0){ctx.strokeStyle=spec.strokeColor;ctx.lineWidth=spec.stroke;ctx.strokeText(spec.text,layout.x,layout.y);}
 ctx.fillStyle=spec.color;ctx.fillText(spec.text,layout.x,layout.y);
 const T=await import("three"),texture=new T.CanvasTexture(source);
 texture.colorSpace=T.SRGBColorSpace;
 const geometry=new T.PlaneGeometry(1,1),material=new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,toneMapped:false,...imageAlphaSettings("blend")});
 const model=new T.Mesh(geometry,material);
 const setExposure=root.TokieRendererLighting.attachPlaneExposure(T,material);
 return {T,model,imageSize:[layout.width,layout.height],projectSized:true,setExposure,dispose(){geometry.dispose();material.dispose();texture.dispose();source.width=source.height=1;}};
}
// Borrow the already composited PSD/portrait canvas; its owner remains the editor.
function canvasPlaneReady(source,size,revision){
 return !!source&&source.tagName==="CANVAS"&&Array.isArray(size)&&size.length===2&&size.every(n=>Number.isFinite(n)&&n>0)&&
 [source.width,source.height].every(n=>Number.isInteger(n)&&n>0&&n<=4096)&&source.width*source.height<=4194304&&Number.isSafeInteger(revision)&&revision>0;
}
async function loadCanvasPlane(source,size){
 const T=await import("three"),texture=new T.CanvasTexture(source);
 texture.colorSpace=T.SRGBColorSpace;
 // A later expression may introduce soft alpha even if the current one does not.
 const geometry=new T.PlaneGeometry(1,1),material=new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,toneMapped:false,...imageAlphaSettings("blend")});
 const model=new T.Mesh(geometry,material);
 const setExposure=root.TokieRendererLighting.attachPlaneExposure(T,material);
 return {T,model,imageSize:[...size],canvasTexture:texture,setExposure,dispose(){geometry.dispose();material.dispose();texture.dispose();}};
}
function timelineRenderer({host,onChange,onError}){
 const nodes=new Map(),loading=new Set();
 const planeStyle="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
 let renderer=null,scene=null,directKey=null,pending=0,revision=0,serial=0,frameSerial=0;
 function remove(id,node){nodes.delete(id);if(node.extraLights)root.TokieRendererLighting.clearLights(node.extraLights);node.pbrMaterial?.dispose();node.loaded?.dispose();node.canvas.width=node.canvas.height=1;node.canvas.remove();}
 function clear(){
  revision++;
  for(const [id,n] of nodes)remove(id,n);
  renderer?.dispose();renderer=null;scene=null;directKey=null;
 }
 function invalidateSurface(){
  directKey=null;
  renderer.canvas.hidden=true;
  for(const n of nodes.values())n.key=null;
  onChange();
 }
 function start(n,row){
  if(n.loading||n.loaded||n.error||n.unsupported||pending>=4)return;
  n.loading=true;pending++;const token=revision;
  const task=(async()=>{let loaded=null;try{
   if(row.kind==="emitter"){
    const T=await import("three");
    if(token!==revision||nodes.get(n.id)!==n)return;
    loaded=root.TokieRendererLighting.emitter(T);
   }else loaded=row.kind==="canvas"?await loadCanvasPlane(row.source,row.sourceSize):row.kind==="caption"?await loadCaptionPlane(row.caption):row.kind==="video"?await loadVideoPlane(row.video):row.kind==="image"?await loadImagePlane(row.file,row.url):await loadModel(row.file);
   if(token!==revision||nodes.get(n.id)!==n)return;
   if(!loaded){n.unsupported=true;return;}
   const {T,model,min,max}=loaded;
   const pivot=new T.Group(),centered=new T.Group();
   if(loaded.imageSize)n.imagePlane=centered;
   else if(!loaded.emitter){const fit=modelFit(min,max,256);centered.scale.setScalar(fit.scale);centered.position.set(...fit.offset);}
   centered.add(model);pivot.add(centered);
   n.opaque=shareableModel(model,T);n.transmissive=hasTransmission(model);n.loaded=loaded;n.pivot=pivot;n.extraLights=new T.Group();loaded=null;
  }catch(e){if(token===revision&&nodes.get(n.id)===n){n.error=true;onError(n.id,e);}}
  finally{loaded?.dispose();n.loading=false;pending--;onChange();}})();
  loading.add(task);
  task.then(()=>loading.delete(task),()=>loading.delete(task));
 }
 function draw(rows,width,height){
  const ready=[],rendered=new Set(),keep=new Set(rows.map(r=>r.id)),frame=++frameSerial;
  for(const [id,n] of nodes)if(!keep.has(id))remove(id,n);
  for(const row of rows){
   let n=nodes.get(row.id);
   if(n&&(n.file!==row.file||n.kind!==row.kind||n.url!==row.url||n.video!==row.video||n.videoSize!==row.videoSize||n.captionKey!==row.captionKey||n.source!==row.source||n.sourceKey!==row.sourceKey)){remove(row.id,n);n=null;}
   if(!n){const canvas=document.createElement("canvas");canvas.className="tokieModelPlane";canvas.style.cssText=planeStyle;host.append(canvas);n={id:row.id,file:row.file,kind:row.kind,url:row.url,video:row.video,videoSize:row.videoSize,captionKey:row.captionKey,source:row.source,sourceKey:row.sourceKey,canvas,serial:++serial};nodes.set(row.id,n);}
   n.canvas.style.zIndex=String(row.order);n.canvas.style.opacity=String(row.opacity);n.canvas.style.filter=row.glint||"";n.canvas.hidden=true;
   start(n,row);if(!n.loaded||n.error)continue;
   try{
    const v=timelinePose(row.pose,width,height,row.rig),lights=row.lights||[];
    const shadow=root.TokieRendererLighting.strongestShadow(row.pbr?(row.pbr.receiveLight?row.exposure||[]:[]):lights);
    const lightKey=JSON.stringify([lights,v.position,row.pbr?row.exposure:null,row.pbr?.receiveLight,shadow,width,height]),key=JSON.stringify([v,lights,!!row.hasTimelineLights,row.kind==="video"?frame:0,row.sourceRevision??0,row.emitter,row.exposure,row.pbr,row.shadowCaster,row.shadowScope,row.entityPose??null,row.entityMotion??null,row.warden??null]);
    if(!renderer){
     scene=root.TokieRendererScene.create(n.loaded.T);
     renderer=root.TokieRendererCore.create(n.loaded.T,invalidateSurface);
     renderer.canvas.style.cssText=planeStyle;
     renderer.canvas.hidden=true;
     renderer.canvas.setAttribute("aria-hidden","true");
     host.append(renderer.canvas);
    }
    const {pivot}=n;
    pivot.position.set(...v.position);pivot.rotation.set(...v.rotation,"ZYX");pivot.scale.setScalar(v.scale);
    if(n.loaded.entityJoints?.size){
 const w=n.loaded.warden?row.warden:null,animation=w?combineWardenMotion(w.motion,row.entityMotion):row.entityMotion;
 const poseKey=JSON.stringify([row.entityPose??[],animation??[]]);
 if(n.entityPoseKey!==poseKey){applyEntityPose(n.loaded.entityJoints,row.entityPose,n.loaded.T,animation??[]);n.entityPoseKey=poseKey;}
 if(n.loaded.wardenLayers?.size)applyWardenLayers(n.loaded.wardenLayers,w?.lights);
}
    if(n.loaded.emitter){
     const e=row.emitter,sourceOpacity=e.opacity||0;
     const beam=e.beam||{},sourceVisible=!!e.visible&&beam.cameraFacing!==false;
     n.loaded.halo.scale.setScalar(e.size*6);
     n.loaded.core.scale.setScalar(e.size*1.35);
     n.loaded.flare.scale.setScalar(e.size*6.5);
     n.loaded.halo.visible=sourceVisible;
     n.loaded.core.visible=sourceVisible;
     n.loaded.flare.visible=sourceVisible;
     n.loaded.halo.material.color.set(e.color);
     n.loaded.halo.material.opacity=Math.min(1,sourceOpacity*1.8);
     n.loaded.core.material.color.set(0xffffff);
     n.loaded.core.material.opacity=Math.min(1,sourceOpacity*2.2);
     n.loaded.flare.material.color.set(e.color);
     n.loaded.flare.material.opacity=Math.min(1,sourceOpacity*1.25);
     n.loaded.beam.update(beam.range||0,beam.angle||1,e.color,beam.opacity||0);
    }
    if(n.imagePlane){const [w,h]=n.loaded.projectSized?n.loaded.imageSize:imagePlaneSize(...n.loaded.imageSize,width,height);n.imagePlane.scale.set(w,h,1);}
    if(n.imagePlane&&n.loaded.setExposure){
     const mesh=n.loaded.model;
     n.baseMaterial??=mesh.material;
     if(row.pbr){
      n.pbrMaterial??=root.TokieRendererLighting.planePBR(n.loaded.T,n.baseMaterial);
      root.TokieRendererLighting.updatePlanePBR(n.pbrMaterial,row.pbr,row.exposure||[]);
      mesh.material=n.pbrMaterial;
     }else{
      mesh.material=n.baseMaterial;
      n.loaded.setExposure(row.exposure||[]);
     }
    }
    if(n.loaded.videoTexture)n.loaded.videoTexture.needsUpdate=true;
    if(n.loaded.canvasTexture&&n.sourceRevision!==row.sourceRevision){n.loaded.canvasTexture.needsUpdate=true;n.sourceRevision=row.sourceRevision;}
    if(n.lightKey!==lightKey){
     root.TokieRendererLighting.clearLights(n.extraLights);
     const T=n.loaded.T;
     if(row.pbr)root.TokieRendererLighting.addPlanePBRLights(T,n.extraLights,row.pbr.receiveLight?row.exposure||[]:[],shadow,Math.max(width,height));
     else for(const entry of lights){
      const color=new T.Color().setRGB(...entry.color);
      // GLB models are fitted to 256 editor units; compensate point/spot intensity for inverse-square falloff.
      const positional=entry.type==="point"||entry.type==="spot";
      const intensity=2.5*(entry.sourceGain??entry.gain)*(positional?256*256:1);
      if(entry.type==="point"&&entry.range>0){
       const light=new T.PointLight(color,intensity,entry.range,entry.decay);
       light.position.set(...entry.position);if(shadow&&entry.shadow?.id===shadow.id)root.TokieRendererLighting.configureShadow(light,shadow,Math.max(width,height));n.extraLights.add(light);
      }else if(entry.type==="spot"&&entry.range>0){
       const light=new T.SpotLight(color,intensity,entry.range,entry.cone,entry.penumbra,entry.decay);
       light.position.set(...entry.position);light.target.position.set(...entry.position.map((p,i)=>p+entry.aim[i]));
       if(shadow&&entry.shadow?.id===shadow.id)root.TokieRendererLighting.configureShadow(light,shadow,Math.max(width,height));n.extraLights.add(light,light.target);
      }else if(entry.type==="directional"){
       const light=new T.DirectionalLight(color,intensity);
       light.position.set(...v.position.map((p,i)=>p+entry.direction[i]*1000));
       light.target.position.set(...v.position);if(shadow&&entry.shadow?.id===shadow.id)root.TokieRendererLighting.configureShadow(light,shadow,Math.max(width,height));n.extraLights.add(light,light.target);
      }else n.extraLights.add(new T.AmbientLight(color,entry.gain));
     }
     n.lightKey=lightKey;
    }
    ready.push({id:row.id,kind:row.kind,order:row.order,opacity:row.opacity,opaque:n.opaque&&!row.pbr&&!row.glint,transmissive:n.transmissive&&!row.glint,glint:row.glint||"",camera:v.camera,lights,hasTimelineLights:!!row.hasTimelineLights,node:n,v,key,pbr:!!row.pbr,emitter:n.loaded.emitter,shadowId:shadow?.id,shadowCaster:row.shadowCaster!==false&&!n.loaded.emitter,shadowScope:row.shadowScope||[]});
   }catch(e){n.error=true;n.canvas.width=n.canvas.height=1;onError(n.id,e);}
  }
  if(!renderer)return rendered;
  renderer.canvas.hidden=true;
  if(!renderer.available())return rendered;
  const passes=sharedModelPasses(ready.filter(row=>!row.emitter));
  const opaquePass=passes.length===1&&passes[0].every(row=>row.opaque&&row.opacity===1)?passes[0]:null;
  const transmissionPasses=passes.filter(pass=>pass.some(row=>row.transmissive)),transmissionPass=transmissionPasses.length===1?transmissionPasses[0]:null;
  const emitterPasses=new Map();
  for(const row of ready.filter(row=>row.emitter)){
   const camera=JSON.stringify(row.camera);
   if(transmissionPass&&camera===JSON.stringify(transmissionPass[0].camera))transmissionPass.push(row);
   else if(opaquePass&&camera===JSON.stringify(opaquePass[0].camera))opaquePass.push(row);
   else{
    if(!emitterPasses.has(camera))emitterPasses.set(camera,[]);
    emitterPasses.get(camera).push(row);
   }
  }
  passes.push(...emitterPasses.values());
  const direct=passes.length===1;
  if(!direct)directKey=null;
  for(const pass of passes){
   const first=pass[0],n=first.node,canvas=n.canvas,v=first.v;
   const signature=JSON.stringify([pass.map(r=>[r.id,r.node.serial,r.key]),first.shadowId==null?null:ready.filter(r=>r.shadowCaster&&r.shadowScope.includes(first.shadowId)).map(r=>[r.id,r.node.serial,r.key])]);
   try{
    if(direct){
     if(directKey!==signature&&!scene.render(renderer,pass,ready))continue;
     directKey=signature;
     renderer.canvas.style.zIndex=String(first.order);
     renderer.canvas.style.opacity=String(first.opacity);renderer.canvas.style.filter=first.glint||"";
     renderer.canvas.hidden=false;
    }else{
     if(n.key!==signature){
      if(!scene.render(renderer,pass,ready))continue;
      canvas.width=v.width;canvas.height=v.height;
      const ctx=canvas.getContext("2d");if(!ctx)throw Error("モデル描画面を作成できません。");
      ctx.drawImage(renderer.canvas,0,0);
      n.key=signature;
     }
     canvas.hidden=false;
    }
    for(const r of pass)rendered.add(r.id);
   }catch(e){
    for(const r of pass){r.node.error=true;r.node.key=null;r.node.canvas.width=r.node.canvas.height=1;onError(r.id,e);}
   }
  }
  return rendered;
 }
 async function settle(){
  while(loading.size)await Promise.all(loading);
 }
 return {draw,clear,settle};
}
const api={validate,entityParts,normalizeEntityPose,isWardenParts,normalizeWarden,wardenFrame,combineWardenMotion,applyWardenLayers,normalizeEntityMotion,newEntityMotion,motionTime,sampleEntityMotion,editEntityMotion,entityMotionForParts,entityJoints,applyEntityPose,modelFit,loadModel,inspectAsset,assetMeta,verifyAsset,timelinePose,sharedModelPasses,hasTransmission,shareableModel,staticImageFormat,imagePlaneSize,imageAlphaMode,imageAlphaSettings,videoFrameReady,captionPlaneLayout,canvasPlaneReady,timelineRenderer,setup};if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieModelPreview=api;
})(globalThis);
