/* Experimental local GLB preview. Does not replace the project renderer. */
(function(root){
"use strict";
const LIMIT=32*1024*1024;
const fogMeshes=new WeakMap();
// Cluster nearby vertices in fitted model space. Preserve disconnected openings
// where the chosen grid can resolve them; discard collapsed/duplicate faces.
function simplifyFogTriangles(triangles,limit=128){
 if(triangles.length<=limit)return triangles;
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(const t of triangles)for(let i=0;i<9;i++){const k=i%3;lo[k]=Math.min(lo[k],t[i]);hi[k]=Math.max(hi[k],t[i]);}
 for(const resolution of [16,12,9,7,5,4,3,2]){
  const vertices=new Map(),faces=[],seen=new Set();
  for(const t of triangles){
   const keys=[];
   for(let i=0;i<9;i+=3){
    const v=t.slice(i,i+3),key=v.map((n,k)=>Math.round((n-lo[k])/Math.max(1e-9,hi[k]-lo[k])*resolution)).join(",");
    let entry=vertices.get(key);if(!entry){entry={sum:[0,0,0],count:0};vertices.set(key,entry);}
    v.forEach((n,k)=>entry.sum[k]+=n);entry.count++;keys.push(key);
   }
   if(new Set(keys).size!==3)continue;
   const signature=[...keys].sort().join(";");
   if(!seen.has(signature)){seen.add(signature);faces.push(keys);}
  }
  if(faces.length&&faces.length<=limit)return faces.map(keys=>keys.flatMap(key=>{
   const v=vertices.get(key);return v.sum.map(n=>n/v.count);
  }));
 }
 return null;
}
// Keep a compact static shadow mesh; complex or deforming models use their fitted bounds.
function registerFogMesh(file,loaded){
 if(fogMeshes.has(file))return;
 const {T,min,max}=loaded,fit=modelFit(min,max,256);let triangles,approximate=false;
 try{
  const original=collisionTriangles(loaded,1,{limit:12000}).map(t=>t.map((v,i)=>i%3===1?-v:v));
  approximate=original.length>128;triangles=simplifyFogTriangles(original);
  if(!triangles)throw Error("簡略化できません。");
 }
 catch{
  approximate=true;const lo=min.map((v,i)=>v*fit.scale+fit.offset[i]),hi=max.map((v,i)=>v*fit.scale+fit.offset[i]);
  const corners=Array.from({length:8},(_,i)=>[0,1,2].map(k=>(i&(1<<k))?hi[k]:lo[k]));
  triangles=[[0,1,3],[0,3,2],[4,6,7],[4,7,5],[0,4,5],[0,5,1],
   [2,3,7],[2,7,6],[0,2,6],[0,6,4],[1,5,7],[1,7,3]].map(face=>face.flatMap(i=>corners[i]));
 }
 fogMeshes.set(file,{T,triangles,approximate});
}
function fogOccluder(file,pose){
 const data=fogMeshes.get(file);if(!data)return null;
 const {T,triangles,approximate}=data,rad=Math.PI/180;
 const q=new T.Quaternion().setFromEuler(new T.Euler(pose.rx*rad,pose.ry*rad,pose.rz*rad,"ZYX"));
 const origin=new T.Vector3(pose.x,pose.y,pose.z),v=new T.Vector3();
 return {approximate,triangles:triangles.map(t=>{
  const out=[];for(let i=0;i<9;i+=3)out.push(...v.fromArray(t,i).multiplyScalar(pose.scale).applyQuaternion(q).add(origin).toArray());
  return out;
 })};
}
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
function entityPartsFromDoc(j){
 if(j?.asset?.generator!=="Tokie Entity Cuboids"||!Array.isArray(j.nodes)||!j.nodes.length||j.nodes.length>64)return [];
 const names=new Set(),parts=[];for(let i=0;i<j.nodes.length;i++){const name=j.nodes[i]?.name;if(typeof name!=="string"||! /^[a-zA-Z0-9_-]{1,64}$/.test(name)||names.has(name))return [];names.add(name);parts.push({name,index:i});}return parts;
}
function entityParts(buffer){return entityPartsFromDoc(validate(buffer)).map(p=>p.name);}
function entityHierarchy(buffer){
 const doc=validate(buffer),parts=entityPartsFromDoc(doc);if(!parts.length)return [];
 const parent=new Map();for(let i=0;i<doc.nodes.length;i++){const children=doc.nodes[i]?.children??[];if(!Array.isArray(children)||children.length>64)throw Error("エンティティ階層が不正です。");for(const child of children){if(!Number.isInteger(child)||child<0||child>=doc.nodes.length||parent.has(child))throw Error("エンティティ階層が不正です。");parent.set(child,i);}}
 const byIndex=new Map(parts.map(p=>[p.index,p.name]));return parts.map(p=>{let i=p.index,depth=0,seen=new Set([i]),parentName=null;while(parent.has(i)){i=parent.get(i);if(seen.has(i))throw Error("エンティティ階層に循環があります。");seen.add(i);depth++;if(depth>64)throw Error("エンティティ階層が深すぎます。");if(parentName===null&&byIndex.has(i))parentName=byIndex.get(i);}return {name:p.name,parent:parentName,depth,index:p.index};});
}
function normalizeEntityPose(value){
 if(!Array.isArray(value)||value.length>64)throw Error("部位ポーズは最大64部位です。");const names=new Set();
 return value.map(p=>{const keys=["part","rotation","translation","scale"];if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).some(k=>!keys.includes(k))||typeof p.part!=="string"||! /^[a-zA-Z0-9_-]{1,64}$/.test(p.part)||names.has(p.part)||!Array.isArray(p.rotation)||p.rotation.length!==3||!p.rotation.every(v=>Number.isFinite(v)&&v>=-180&&v<=180)||p.translation!==undefined&&(!Array.isArray(p.translation)||p.translation.length!==3||!p.translation.every(v=>Number.isFinite(v)&&Math.abs(v)<=256))||p.scale!==undefined&&(!Array.isArray(p.scale)||p.scale.length!==3||!p.scale.every(v=>Number.isFinite(v)&&v>=-16&&v<=16)))throw Error("エンティティ部位の変形が不正です。");names.add(p.part);return {part:p.part,rotation:[...p.rotation],...(p.translation?{translation:[...p.translation]}:{}),...(p.scale?{scale:[...p.scale]}:{})};}).sort((a,b)=>a.part.localeCompare(b.part,"en"));
}
function normalizeEntityMotion(raw){
 const obj=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k)),num=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi,vec=(v,limit)=>Array.isArray(v)&&v.length===3&&v.every(n=>num(n,-limit,limit));
 if(!obj(raw,["schema","name","source","duration","speed","loop","tracks","order"])||raw.schema!=="tokie-entity-animation/1"||typeof raw.name!=="string"||!raw.name.trim()||raw.name.length>100||!["custom","archive"].includes(raw.source)||!num(raw.duration,.01,3600)||!num(raw.speed,0,300)||typeof raw.loop!=="boolean"||raw.order!==undefined&&!['XYZ','ZYX'].includes(raw.order)||!Array.isArray(raw.tracks)||raw.tracks.length>64)throw Error("エンティティアニメーションの定義が不正です。");
 const parts=new Set();let total=0;const tracks=raw.tracks.map(track=>{if(!obj(track,["part","keys"])||typeof track.part!=="string"||! /^[a-zA-Z0-9_-]{1,64}$/.test(track.part)||parts.has(track.part)||!Array.isArray(track.keys)||!track.keys.length||track.keys.length>128)throw Error("部位トラックが不正です。");parts.add(track.part);let last=-1;const keys=track.keys.map(k=>{if(!obj(k,["time","rotation","translation","scale","easing"])||++total>512||!num(k.time,0,raw.duration)||k.time<=last||!vec(k.rotation,720)||!vec(k.translation,256)||k.scale!==undefined&&!vec(k.scale,16)||!["linear","smooth","hold"].includes(k.easing))throw Error("キーフレームが不正です。");last=k.time;return {time:k.time,rotation:[...k.rotation],translation:[...k.translation],...(k.scale?{scale:[...k.scale]}:{}),easing:k.easing};});return {part:track.part,keys};});return {schema:raw.schema,name:raw.name,source:raw.source,duration:raw.duration,speed:raw.speed,loop:raw.loop,...(raw.order?{order:raw.order}:{}),tracks};
}
function newEntityMotion(duration=1){return normalizeEntityMotion({schema:"tokie-entity-animation/1",name:"カスタム",source:"custom",duration,speed:100,loop:true,tracks:[]});}
function motionTime(m,local){const t=Math.max(0,Number.isFinite(local)?local:0)*m.speed/100;return m.loop?t%m.duration:Math.min(t,m.duration);}
const motionCache=new WeakMap();
function sampleEntityMotion(raw,local){if(!raw)return [];let m=motionCache.get(raw);if(!m){m=normalizeEntityMotion(raw);motionCache.set(raw,m);}const t=motionTime(m,local),mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);return m.tracks.map(track=>{const keys=track.keys;let a=keys[0],b=a;if(t>=keys.at(-1).time)a=b=keys.at(-1);else if(t>a.time){let i=1;while(keys[i].time<t)i++;a=keys[i-1];b=keys[i];}let f=a===b?0:(t-a.time)/(b.time-a.time);if(a.easing==="hold"&&f<1)f=0;else if(a.easing==="smooth")f=f*f*(3-2*f);return {part:track.part,rotation:mix(a.rotation,b.rotation,f),translation:mix(a.translation,b.translation,f),...(a.scale||b.scale?{scale:mix(a.scale??[1,1,1],b.scale??[1,1,1],f)}:{}),...(m.order?{order:m.order}:{})};});}
function editEntityMotion(raw,part,key,remove=false){const m=normalizeEntityMotion(raw);if(m.source!=="custom")throw Error("カスタムに変換してから編集してください。");if(typeof part!=="string"||! /^[a-zA-Z0-9_-]{1,64}$/.test(part)||!Number.isFinite(key.time))throw Error("部位または時刻が不正です。");const tracks=m.tracks.filter(t=>t.part!==part),previous=m.tracks.find(t=>t.part===part),keys=(previous?.keys??[]).filter(k=>Math.abs(k.time-key.time)>1e-7);if(!remove)keys.push(key);keys.sort((a,b)=>a.time-b.time);if(keys.length)tracks.push({part,keys});return normalizeEntityMotion({...m,tracks});}
function entityMotionForParts(raw,parts){const m=normalizeEntityMotion(raw),names=new Set(parts);if(m.tracks.some(t=>!names.has(t.part)))throw Error("選択モデルにない部位が含まれています。");return m;}
function entityJoints(doc,associations,model){const indices=new Map(entityPartsFromDoc(doc).map(p=>[p.index,p.name])),joints=new Map();if(!indices.size)return joints;model.traverse(obj=>{const name=indices.get(associations?.get(obj)?.nodes);if(name!==undefined&&!joints.has(name))joints.set(name,{object:obj,rest:obj.quaternion.clone(),restPosition:obj.position?.clone?.(),restScale:obj.scale?.clone?.()});});return joints;}
function applyEntityPose(joints,value,T,motion=[]){if(!joints?.size)return;const poses=new Map(normalizeEntityPose(value??[]).map(p=>[p.part,p])),animated=new Map(motion.map(p=>[p.part,p])),euler=new T.Euler(0,0,0,"XYZ"),delta=new T.Quaternion();for(const [name,{object,rest,restPosition,restScale}] of joints){object.quaternion.copy(rest);const pose=poses.get(name),frame=animated.get(name);if(restScale){object.scale.copy(restScale);const scale=frame?.scale??pose?.scale;if(scale){object.scale.x*=scale[0];object.scale.y*=scale[1];object.scale.z*=scale[2];}}if(restPosition){object.position.copy(restPosition);const translation=frame?.translation??pose?.translation;if(translation){object.position.x+=translation[0];object.position.y+=translation[1];object.position.z+=translation[2];}}const r=frame?.rotation??pose?.rotation;if(r){euler.set(...r.map(v=>v*Math.PI/180),frame?.order??"XYZ");object.quaternion.multiply(delta.setFromEuler(euler));}}}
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
  const result={T,model:loaded.scene,min,max,dispose,entityJoints:entityJoints(doc,loaded.parser?.associations,loaded.scene)};
  registerFogMesh(f,result);root.TokieModelLights?.register(f,result,modelFit(min,max,256));return result;
 }catch(e){dispose();throw e;}
}

/* Extract actual static triangles in local legacy project coordinates.
   No WebGL context or replacement render geometry is needed. */
function collisionTriangles(loaded,scale=1,{limit=12000,caption=false}={}){
 if(!loaded?.T||!loaded.model||!Number.isFinite(scale)||scale<=0||!Number.isInteger(limit)||limit<1||limit>12000)throw Error("メッシュ取得の設定が不正です。");
 const {T,model}=loaded,fit=caption?null:modelFit(loaded.min,loaded.max,256),triangles=[];
 model.updateMatrixWorld(true);
 function extract(o){
  if(!o.isMesh)return;
  if(o.isSkinnedMesh||o.isInstancedMesh||o.geometry?.morphAttributes?.position?.length)throw Error("スキン・インスタンス・モーフを含むメッシュは未対応です。");
  const g=o.geometry,pos=g?.attributes?.position;if(!pos||pos.itemSize!==3)throw Error("三角形の頂点がありません。");
  const index=g.index,total=index?.count??pos.count,start=g.drawRange?.start??0,end=Math.min(total,start+(g.drawRange?.count??Infinity));
  if(start%3||end%3)throw Error("三角形の描画範囲が不正です。");
  const materials=Array.isArray(o.material)?o.material:[o.material],groups=Array.isArray(o.material)?g.groups:[{start:0,count:total,materialIndex:0}],v=new T.Vector3();
  for(const group of groups){if(materials[group.materialIndex]?.visible===false)continue;const lo=Math.max(start,group.start),hi=Math.min(end,group.start+group.count);if(lo%3||hi%3)throw Error("三角形の材質範囲が不正です。");
   for(let i=lo;i<hi;i+=3){if(triangles.length>=limit)throw Error("実メッシュの三角形数が上限を超えています。箱などの近似形状を使用してください。");
    const row=[];for(let k=0;k<3;k++){const j=index?index.getX(i+k):i+k;if(!Number.isInteger(j)||j<0||j>=pos.count)throw Error("メッシュの頂点番号が不正です。");
     v.fromBufferAttribute(pos,j).applyMatrix4(o.matrixWorld);if(fit)v.multiplyScalar(fit.scale).add(new T.Vector3(...fit.offset));row.push(v.x*scale,-v.y*scale,v.z*scale);}
    if(row.some(v=>!Number.isFinite(v)||Math.abs(v)>1000000))throw Error("メッシュ頂点が範囲外です。");triangles.push(row);
   }
  }
 }
 // Caption root is the solid mesh; do not include decorative glow/shadow planes.
 if(caption)extract(model);else model.traverseVisible(extract);
 if(!triangles.length)throw Error("衝突用三角形を取得できません。");return triangles;
}

// Inventory retains the source File, not a live WebGL scene or a rasterized preview.
async function inspectAsset(file){
 const loaded=await loadModel(file);
 try{
  const {min,max}=loaded,fit=modelFit(min,max);
  root.TokieModelLights?.register(file,loaded,modelFit(min,max,256));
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
function timelinePose(p,width,height,rig={projection:"orthographic",x:0,y:0,z:2000,rotationX:0,rotationY:0,rotationZ:0,zoom:100,fov:45},rasterSize=null){
 if(!p||![p.x,p.y,p.z,p.rx,p.ry,p.rz,p.scale,width,height].every(Number.isFinite)||p.scale<=0||width<=0||height<=0)throw Error("モデル変形が不正です。");
 if(!rig||!["orthographic","perspective"].includes(rig.projection)||![rig.x,rig.y,rig.z,rig.rotationX,rig.rotationY,rig.rotationZ,rig.zoom,rig.fov].every(Number.isFinite)||((rig.zoom<10||rig.zoom>400)&&!(typeof TokieCamera!=="undefined"&&TokieCamera.isCompressedRenderItem(rig)))||rig.fov<15||rig.fov>90)throw Error("モデルカメラ設定が不正です。");
 const {near=1,far=10000}=rig;
 if(![near,far].every(Number.isFinite)||near<=0||far<=near)throw Error("カメラの描画範囲が不正です。");
 if(rasterSize&&(![rasterSize.width,rasterSize.height].every(Number.isInteger)||rasterSize.width<1||rasterSize.height<1||Math.max(rasterSize.width,rasterSize.height)>4096||rasterSize.width*rasterSize.height>16777216))throw Error("スクリーン立体描画解像度が不正です。");
 const crop=rasterSize?.crop;
 if(crop&&(![crop.x,crop.y,crop.width,crop.height,crop.fullWidth,crop.fullHeight].every(Number.isSafeInteger)||
  crop.x<0||crop.y<0||crop.width!==rasterSize.width||crop.height!==rasterSize.height||
  crop.x+crop.width>crop.fullWidth||crop.y+crop.height>crop.fullHeight))throw Error("スクリーン立体描画クロップが不正です。");
 const rad=Math.PI/180,ratio=Math.min(1,1280/Math.max(width,height));
 return {position:[p.x,p.y,p.z],rotation:[(p.rx%360)*rad,(p.ry%360)*rad,(p.rz%360)*rad],scale:p.scale,
  width:rasterSize?.width??Math.max(1,Math.round(width*ratio)),height:rasterSize?.height??Math.max(1,Math.round(height*ratio)),extent:256,
  camera:{left:-width/2,right:width/2,top:height/2,bottom:-height/2,near,far,z:rig.z,projection:rig.projection,position:[rig.x,rig.y,rig.z],rotation:[(rig.rotationX%360)*rad,(rig.rotationY%360)*rad,(rig.rotationZ%360)*rad],zoom:rig.zoom/100,fov:rig.fov,aspect:width/height,...(rasterSize?.portalPlane?{portalPlane:rasterSize.portalPlane}:{}),...(crop?{rasterCrop:{...crop}}:{})}};
}
// Conservative batching: a DOM layer between models, a different camera or
// lighting, or compositing opacity must never be swallowed by a shared pass.
function hasGI(row){return !!row.giModel&&row.lights?.some(l=>["directional","point","spot"].includes(l.type)&&l.giStrength>0&&l.giId!=null);}
// A native-light key is only supplied for rows whose actual light group can
// safely be shared. Legacy callers without it retain conservative isolation.
function sharedPassKey(row){
 if(row.embeddedLights)return null;
 if(row.opacity!==1||row.shadowId!=null||hasGI(row)||row.postEffects||row.glint||row.motionTrail||row.dofBlur>0||row.pbr&&!row.sharedLightKey)return null;
 return JSON.stringify([row.camera,row.lights||[],!!row.hasTimelineLights,!!row.disableStudio,row.distanceFog??null,!!row.pbr,row.sharedLightKey??null]);
}
// Native PBR planes and V6 meshes can share a light group only when the
// actual light intensity/decay and studio-light policy match.
function nativePBRLightKey(row,captionLighting){
 const exposure=row.pbr?.receiveLight?row.exposure||[]:[];
 const positional=exposure.slice(0,16).some(e=>e.gain>0&&(e.shape[0]===1||e.shape[0]===0&&e.range>0));
 const studio=!!((row.kind==="caption3d"&&row.pbr?.receiveLight||(row.pbr?.captionForest||row.pbr?.captionTerrain))&&!row.hasTimelineLights&&!row.disableStudio);
 return JSON.stringify(["pbr",studio,!!(captionLighting&&positional),exposure]);
}
function orderedDepthRanges(back,front){
 return Array.isArray(back)&&Array.isArray(front)&&back.length===2&&front.length===2&&[...back,...front].every(Number.isFinite)&&back[0]<=back[1]&&front[0]<=front[1]&&back[0]>front[1]+1e-6;
}
function planeDepthRange(node,camera){
 const T=node.loaded.T,mesh=node.loaded.model;
 const direction=new T.Vector3(0,0,-1).applyEuler(new T.Euler(...camera.rotation,"ZYX")),origin=new T.Vector3(...camera.position);
 mesh.updateWorldMatrix(true,false);
 const distances=[];
 for(const x of [-.5,.5])for(const y of [-.5,.5])distances.push(mesh.localToWorld(new T.Vector3(x,y,0)).sub(origin).dot(direction));
 return distances.every(v=>Number.isFinite(v)&&v>=camera.near&&v<=camera.far)?[Math.min(...distances),Math.max(...distances)]:null;
}
// Conservative camera-space bounds for independently rendered V6 captions.
// A world AABB can overestimate the range, which safely rejects intersections.
function captionDepthRange(node,camera){
 const T=node.loaded.T,model=node.loaded.model;
 if(!model?.geometry?.boundingBox||!model.matrixWorld)return null;
 model.updateWorldMatrix(true,false);
 const box=model.geometry.boundingBox,dir=new T.Vector3(0,0,-1).applyEuler(new T.Euler(...camera.rotation,"ZYX")),origin=new T.Vector3(...camera.position),depths=[];
 for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])
  depths.push(new T.Vector3(x,y,z).applyMatrix4(model.matrixWorld).sub(origin).dot(dir));
 return depths.every(v=>Number.isFinite(v)&&v>=camera.near&&v<=camera.far)?[Math.min(...depths),Math.max(...depths)]:null;
}
function separatedCaptionSafe(model,T){
 if(!model?.isMesh||!model.geometry?.boundingBox)return false;
 const materials=Array.isArray(model.material)?model.material:[model.material];
 if(!materials.length||!materials.every(m=>m?.isMeshPhysicalMaterial&&m.transparent&&
  m.opacity>0&&m.opacity<1&&!(m.transmission>0)&&m.depthTest===true&&m.depthWrite===false&&
  m.depthFunc===T.LessEqualDepth&&m.blending===T.NormalBlending&&m.colorWrite===true&&
  !m.stencilWrite&&!m.polygonOffset&&!m.alphaHash&&!m.alphaToCoverage&&!m.clippingPlanes?.length&&
  !m.displacementMap&&!m.wireframe))return false;
 // Decorations may use different blending or extend beyond the text bounds.
 let safe=true;
 for(const child of model.children)child.traverseVisible(o=>{
  if(o.isMesh||o.isLight||o.isLine||o.isPoints||o.isSprite){
   const ms=Array.isArray(o.material)?o.material:[o.material];
   if(!ms.every(m=>m&&m.opacity===0))safe=false;
  }
 });
 return safe;
}
function separatedSolidPasses(passes,rows){
 if(passes.length!==rows.length||!passes.every(p=>p.length===1))return false;
 const ordered=passes.map(p=>p[0]);
 return ordered.some(r=>!r.opaque)&&ordered.every((r,i)=>r.id===rows[i].id&&r.separatedSolid===true&&
  JSON.stringify(r.camera)===JSON.stringify(ordered[0].camera)&&
  (i===0||orderedDepthRanges(ordered[i-1].solidRange,r.solidRange)));
}
// Static GLB meshes may contain both opaque and alpha-blended materials.
// Reject deformation and custom render states whose bounds cannot be trusted.
function separatedModelRange(node,camera,allowOpaque=false){
 const T=node.loaded.T,model=node.loaded.model,box=new T.Box3();
 const dir=new T.Vector3(0,0,-1).applyEuler(new T.Euler(...camera.rotation,"ZYX")),origin=new T.Vector3(...camera.position);
 let safe=true,transparent=false,count=0,near=Infinity,far=-Infinity;
 model.updateWorldMatrix(true,true);
 model.traverseVisible(o=>{
  if(o.isLight||o.isSprite||o.isLine||o.isPoints||o.isSkinnedMesh||o.isInstancedMesh)safe=false;
  if(!o.isMesh)return;
  count++;
  if(o.morphTargetInfluences?.length||!o.geometry?.attributes?.position){safe=false;return;}
  for(const m of Array.isArray(o.material)?o.material:[o.material]){
   if(!m||!(m.isMeshStandardMaterial||m.isMeshBasicMaterial||m.isMeshPhongMaterial)||
    !m.depthTest||m.depthFunc!==T.LessEqualDepth||m.colorWrite!==true||m.blending!==T.NormalBlending||
    m.transmission>0||m.displacementMap||m.stencilWrite||m.polygonOffset||m.alphaHash||
    m.alphaToCoverage||m.clippingPlanes?.length||m.wireframe||m.depthWrite===!!m.transparent){safe=false;continue;}
   if(m.transparent&&m.opacity>0&&m.opacity<1)transparent=true;
   else if(m.transparent||m.opacity!==1)safe=false;
  }
  if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
  if(!o.geometry.boundingBox){safe=false;return;}
  box.copy(o.geometry.boundingBox);
  for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
   const d=new T.Vector3(x,y,z).applyMatrix4(o.matrixWorld).sub(origin).dot(dir);
   near=Math.min(near,d);far=Math.max(far,d);
  }
 });
 return safe&&(transparent||allowOpaque)&&count&&Number.isFinite(near)&&Number.isFinite(far)&&near>=camera.near&&far<=camera.far?[near,far]:null;
}
// A clipped two-plane color pass is valid only for nondegenerate world
// planes, with both surfaces entirely inside the camera depth range.
// Nonrefractive native PBR texture and material alpha are eligible only
// for a verified single physical plane with ordinary depth/blend state.
function pbrAlphaPlaneSafe(model,T){
 const m=model?.material;
 return !!(model?.geometry?.type==="PlaneGeometry"&&model.children?.length===0&&m?.isMeshPhysicalMaterial&&
  m.map&&m.transmission===0&&!m.displacementMap&&!m.clippingPlanes?.length&&!m.wireframe&&
  depthReceiverSafe(model,T,true));
}
function alphaPlaneInfo(node,camera){
 const T=node.loaded.T,mesh=node.loaded.model,m=mesh.material;
 if(mesh.children.length||mesh.geometry?.type!=="PlaneGeometry"||m.clippingPlanes?.length||m.displacementMap||m.wireframe||m.alphaHash||m.alphaToCoverage)return null;
 mesh.updateWorldMatrix(true,false);
 const corners=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x,y])=>mesh.localToWorld(new T.Vector3(x,y,0)).toArray());
 const toward=new T.Vector3(0,0,1).applyEuler(new T.Euler(...camera.rotation,"ZYX")).toArray();
 return {corners,toward};
}
function alphaPlaneDistance(plane,p){return plane[0]*p[0]+plane[1]*p[1]+plane[2]*p[2]+plane[3];}
function cameraFacingAlphaPlane(row){
 const info=row?.alphaPlane,corners=info?.corners;
 if(!Array.isArray(corners)||corners.length!==4||!corners.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)))return null;
 const sub=(p,q)=>p.map((x,i)=>x-q[i]),dot=(p,q)=>p.reduce((s,x,i)=>s+x*q[i],0);
 const cross=(p,q)=>[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]];
 const [p,q,r]=corners,n=cross(sub(q,p),sub(r,p)),length=Math.hypot(...n);
 if(!Number.isFinite(length)||length<1e-8)return null;
 let normal=n.map(x=>x/length),constant=-dot(normal,p);
 const direction=row.camera?.projection==="perspective"?row.camera.position:info.toward;
 if(!Array.isArray(direction)||direction.length!==3||!direction.every(Number.isFinite))return null;
 const facing=dot(normal,direction)+(row.camera.projection==="perspective"?constant:0);
 if(!Number.isFinite(facing)||Math.abs(facing)<1e-6)return null;
 if(facing<0){normal=normal.map(x=>-x);constant=-constant;}
 const plane=[...normal,constant].map(x=>x===0?0:x);
 return corners.every(p=>Math.abs(alphaPlaneDistance(plane,p))<1e-5)?plane:null;
}
function alphaSplitPlane(a,b){
 const first=cameraFacingAlphaPlane(a),second=cameraFacingAlphaPlane(b);
 if(!first||!second)return null;
 const distances=a.alphaPlane.corners.map(p=>alphaPlaneDistance(second,p));
 return Math.min(...distances)<-1e-6&&Math.max(...distances)>1e-6?second:null;
}
// A bounded BSP traversal. The last plane partitions the other fragments
// into far/near half-spaces. Each recursive branch inherits its clip planes.
// The camera-facing normals work for both orthographic and perspective rays.
// Clip polygons on CPU only to omit empty draws; GPU clips original materials.
function alphaGroupDraws(rows){
 if(rows.length<3||rows.length>4)return null;
 const planes=rows.map(cameraFacingAlphaPlane);
 if(planes.some(p=>!p))return null;
 let crossing=false;
 for(let i=0;i<rows.length;i++)for(let j=0;j<i;j++){
  const a=rows[i].alphaPlane.corners.map(p=>alphaPlaneDistance(planes[j],p));
  const b=rows[j].alphaPlane.corners.map(p=>alphaPlaneDistance(planes[i],p));
  if(a.every(x=>Math.abs(x)<1e-6)||b.every(x=>Math.abs(x)<1e-6))return null;
  if(Math.min(...a)<-1e-6&&Math.max(...a)>1e-6||Math.min(...b)<-1e-6&&Math.max(...b)>1e-6)crossing=true;
 }
 if(!crossing)return null;
 const draws=[];
 function clip(poly,plane){
  const out=[];
  for(let i=0;i<poly.length;i++){
   const a=poly[i],b=poly[(i+1)%poly.length],da=alphaPlaneDistance(plane,a),db=alphaPlaneDistance(plane,b);
   if(da>=0)out.push(a);
   if((da<0)!==(db<0)){const t=da/(da-db);out.push(a.map((x,j)=>x+(b[j]-x)*t));}
  }
  return out;
 }
 function walk(items,clips){
  if(!items.length)return;
  const pivot=items.at(-1),others=items.slice(0,-1),near=planes[pivot.index],far=near.map(x=>-x);
  const side=plane=>others.map(item=>({...item,poly:clip(item.poly,plane)})).filter(item=>item.poly.length>=3);
  walk(side(far),[...clips,far]);
  draws.push({index:pivot.index,clips});
  walk(side(near),[...clips,near]);
 }
 walk(rows.map((row,index)=>({index,poly:row.alphaPlane.corners})),[]);
 return draws.length<=15?draws:null;
}
// Preserve the existing two-plane fast path and its API. Group a complete
// contiguous run of 3–4 independent alpha passes only with identical fog,
// camera and opaque occluder inputs. Never take a subset of a larger run.
function planAlphaPairs(passes,occluders){
 const result=[],pairs=new Map(),depth=new Map(occluders);
 const alpha=row=>!!row&&!row.opaque&&!row.emitter;
 const eligible=row=>!row.pbr||row.pbrAlphaSafe===true;
 const compatible=(a,b)=>adjacentDepthPass(a,b)&&JSON.stringify(a.distanceFog??null)===JSON.stringify(b.distanceFog??null);
 for(let i=0;i<passes.length;i++){
  const a=passes[i],first=a[0],before=passes[i-1]?.at(-1);
  if(a.length===1&&safeSoftPass(a)&&eligible(first)&&!(alpha(before)&&adjacentDepthPass(before,first))){
   const run=[a];let j=i+1;
   while(j<passes.length&&alpha(passes[j][0])&&adjacentDepthPass(run.at(-1).at(-1),passes[j][0]))run.push(passes[j++]);
   const x=occluders.get(a)||[];
   if(run.length>=2&&run.length<=4&&run.every((p,k)=>{
    const y=occluders.get(p)||[];
    return p.length===1&&safeSoftPass(p)&&eligible(p[0])&&(k===0||compatible(run[k-1][0],p[0]))&&x.length===y.length&&x.every((r,n)=>r===y[n]);
   })){
    const rows=run.flat(),draws=rows.length===2?null:alphaGroupDraws(rows);
    const plan=rows.length===2?alphaSplitPlane(...rows):draws?{draws}:null;
    if(plan){result.push(rows);pairs.set(rows,plan);for(const p of run)depth.delete(p);if(x.length)depth.set(rows,x);i=j-1;continue;}
   }
  }
  result.push(a);
 }
 return {passes:result,pairs,occluders:depth};
}
// Native Three transmission samples the opaque color buffer, not the
// separate composited canvas. Admit only a fully transmissive physical
// mesh with ordinary depth and no additional visible decoration.
function nativeRefractionSafe(model,T){
 let count=0,safe=true;
 model.traverseVisible(node=>{
  if(node.isLight||node.isLine||node.isSprite||node.isPoints){safe=false;return;}
  if(!node.isMesh)return;
  if(node.userData?.captionDecoration||node.isSkinnedMesh||node.isInstancedMesh||node.isBatchedMesh){safe=false;return;}
  const materials=Array.isArray(node.material)?node.material:[node.material];
  if(!materials.length)safe=false;
  for(const m of materials){
   count++;
   if(!m?.isMeshPhysicalMaterial||m.visible===false||!Number.isFinite(m.transmission)||m.transmission<=0||m.transmission>1||
    m.transparent||m.opacity!==1||m.depthTest!==true||m.depthWrite!==true||m.colorWrite!==true||m.depthFunc!==T.LessEqualDepth||
    m.blending!==T.NormalBlending||m.alphaTest>0||m.alphaMap||m.transmissionMap||m.clippingPlanes?.length||m.wireframe||
    m.stencilWrite||m.polygonOffset||m.alphaHash||m.alphaToCoverage)safe=false;
  }
 });
 return safe&&count>0;
}
// Optional image glass requires a decoded opaque texture and complete
// same-scope opaque background. Unsupported candidates remain in CSS.
function nativePlaneRefractionSettings(p){
 return !!(p&&Number.isFinite(p.transmission)&&p.transmission>0&&p.transmission<=100&&
  (p.opacity??100)===100&&!p.reflectionStrength&&!p.dispersion&&!p.clearcoat&&!p.iridescence&&!p.anisotropy);
}
function nativePlaneRefractionSafe(node,row){
 return row.kind==="image"&&row.nativePlaneRefraction===true&&node.loaded?.alphaMode==="opaque"&&nativePlaneRefractionSettings(row.pbr);
}
function retainNativePlanePasses(passes){
 return passes.filter(pass=>!pass.some(row=>row.nativePlaneRefraction)||(
  pass.length>1&&pass.at(-1).nativePlaneRefraction===true&&pass.at(-1).nativeRefractionSafe===true&&
  pass[0].order===1&&pass.slice(0,-1).every(row=>row.opaque&&row.pbr&&row.depthSafe)));
}
function sharedModelPasses(rows){
 const result=[];
 for(const row of [...rows].sort((a,b)=>a.order-b.order)){
  const key=sharedPassKey(row),signature=row.opaque===true?key:null;
  const last=result.at(-1),previous=last?.rows.at(-1);
  const adjacent=!!previous&&adjacentDepthPass(previous,row);
  const matching=adjacent&&key!==null&&last.signature===key;
  const legacyRefraction=!row.pbr&&!!row.transmissive&&matching&&last.rows.every(bg=>bg.opaque===true&&!bg.pbr);
  // One native refractive caption may see an adjacent opaque PBR run
  // with precisely the same camera and native light scope. Do not absorb
  // a partial run when another adjacent color pass precedes it.
  const earlier=result.at(-2)?.rows.at(-1);
  const nativeRefraction=!!row.pbr&&row.nativeRefractionSafe===true&&row.transmissive&&!row.distanceFog&&matching&&
   last.rows.every(bg=>bg.pbr&&bg.depthSafe===true&&!bg.transmissive)&&safeOpaquePass(last.rows)&&
   !(earlier&&adjacentDepthPass(earlier,last.rows[0]))&&(!row.nativePlaneRefraction||last.rows[0].order===1);
  const refractiveBackground=legacyRefraction||nativeRefraction;
  // Further soft-alpha planes may join only in strictly separated,
  // back-to-front camera depth order. Intersections remain independent.
  const softBackground=!!row.depthBlend&&matching&&last.rows.every(bg=>bg.opaque===true);
  const orderedSoft=!!row.depthBlend&&adjacent&&key!==null&&last.blendKey===key&&previous.depthBlend&&orderedDepthRanges(previous.depthRange,row.depthRange);
  if(signature!==null&&matching)last.rows.push(row);
  else if(refractiveBackground||softBackground||orderedSoft){last.rows.push(row);last.signature=null;last.blendKey=softBackground||orderedSoft?key:null;}
  else result.push({signature,rows:[row],blendKey:row.depthBlend?key:null});
 }
 return result.map(p=>p.rows);
}
// Share opaque depth without mixing separately scoped lights. DOM gaps and
// non-opaque passes remain hard boundaries.
function safeOpaquePass(pass){
 // Embedded lights require separate color passes. Their geometry can still
 // participate in the depth-only prepass.
 return pass.length>0&&pass.every((r,i)=>r.depthSafe===true&&r.opaque===true&&!r.transmissive&&sharedPassKey(r.embeddedLights?{...r,embeddedLights:false}:r)!==null&&(i===0||r.order===pass[i-1].order+1)&&JSON.stringify(r.camera)===JSON.stringify(pass[0].camera));
}
function safeSoftPass(pass){
 return pass.length>0&&pass.every((r,i)=>r.depthReceiverSafe===true&&r.depthBlend===true&&!r.opaque&&!r.transmissive&&sharedPassKey(r)!==null&&JSON.stringify(r.camera)===JSON.stringify(pass[0].camera)&&(i===0||r.order===pass[i-1].order+1&&orderedDepthRanges(pass[i-1].depthRange,r.depthRange)));
}
function adjacentDepthPass(back,front){
 return !!back&&!!front&&back.order+1===front.order&&JSON.stringify(back.camera)===JSON.stringify(front.camera)&&sameDepthScope(back,front);
}
function sameDepthScope(a,b){
 const x=a?.depthScope,y=b?.depthScope;
 return x===undefined&&y===undefined||x===y;
}
// A mixed opaque/alpha pass may hide a valid opaque group from the planner.
// Split only a safe mixed tail directly following a compatible opaque run.
// The existing single-pass fast path and ambiguous transparency stay intact.
function splitDepthMixedPasses(passes){
 const result=[];
 for(const pass of passes){
  const boundary=pass.findIndex(r=>!r.opaque),prev=result.at(-1);
  if(boundary>0&&prev&&safeOpaquePass(prev)&&adjacentDepthPass(prev.at(-1),pass[0])){
   const prefix=pass.slice(0,boundary),suffix=pass.slice(boundary);
   if(safeOpaquePass(prefix)&&safeSoftPass(suffix)&&adjacentDepthPass(prefix.at(-1),suffix[0])){
    result.push(prefix,suffix);continue;
   }
  }
  result.push(pass);
 }
 return result;
}
function opaqueDepthGroups(passes){
 const result=new Map();let group=[];
 function finish(){
  if(group.length>1){const rows=group.flat();for(const pass of group)result.set(pass,rows);}
  group=[];
 }
 for(const pass of passes){
  const valid=safeOpaquePass(pass);
  if(!valid){finish();continue;}
  const previous=group.at(-1)?.at(-1);
  if(previous&&(previous.order+1!==pass[0].order||JSON.stringify(previous.camera)!==JSON.stringify(pass[0].camera)))finish();
  group.push(pass);
 }
 finish();return result;
}
// Independently lit soft-alpha receivers may read the preceding opaque
// run's depth, but must never contribute depth to another color pass.
// Preserve layer compositing order and DOM barriers. Independent alpha
// passes may read opaque depth even when their ranges overlap; they still
// do not share color or write depth (this is not order-independent transparency).
function depthPrepassOccluders(passes,groups=opaqueDepthGroups(passes)){
 const result=new Map();let opaque=[],previous=null,alphaTail=false;
 for(const pass of passes){
  if(!pass.length){opaque=[];previous=null;alphaTail=false;continue;}
  const first=pass[0],last=pass.at(-1);
  const adjacent=adjacentDepthPass(previous,first);
  if(!adjacent){opaque=[];alphaTail=false;}
  if(safeOpaquePass(pass)){
   if(alphaTail)opaque=[];
   alphaTail=false;
   opaque.push(...pass);
   const peers=(groups.get(pass)||[]).filter(r=>!pass.includes(r));
   if(peers.length)result.set(pass,peers);
  }else{
   const soft=safeSoftPass(pass);
   if(opaque.length&&soft&&adjacent){
    result.set(pass,opaque.slice());
    alphaTail=true;
   }else{
    // A mixed pass has already tested its alpha suffix against its own
    // opaque prefix. Keep that prefix available for a later independently
    // lit alpha pass, without repeating or splitting the mixed color pass.
    // Never borrow opaque geometry from an earlier ambiguous run.
    const boundary=pass.findIndex(r=>!r.opaque);
    const prefix=boundary>0?pass.slice(0,boundary):[];
    const suffix=boundary>0?pass.slice(boundary):[];
    if(safeOpaquePass(prefix)&&safeSoftPass(suffix)&&adjacentDepthPass(prefix.at(-1),suffix[0])){
     opaque=prefix;
     alphaTail=true;
    }else{opaque=[];alphaTail=false;}
   }
  }
  previous=last;
 }
 return result;
}
function depthReceiverSafe(model,T,allowPBRMaterialOpacity=false){
 if(!singleDepthBlendPlane(model,T,allowPBRMaterialOpacity))return false;
 const m=model.material;
 return m.depthFunc===T.LessEqualDepth&&m.colorWrite===true&&!m.stencilWrite&&!m.polygonOffset&&!m.alphaHash&&!m.alphaToCoverage&&!m.isShaderMaterial&&!m.isRawShaderMaterial;
}
function depthOccluderSafe(model,T,allowEmbeddedLights=false){
 let safe=true,count=0;
 model.traverse(o=>{
  if(o.isLight&&!allowEmbeddedLights||o.isSprite||o.isLine||o.isPoints)safe=false;
  if(!o.isMesh)return;
  count++;
  for(const m of Array.isArray(o.material)?o.material:[o.material]){
   if(!m||!m.depthTest||!m.depthWrite||m.colorWrite!==true||m.depthFunc!==T.LessEqualDepth||m.transparent||m.opacity!==1||m.transmission>0||m.stencilWrite||m.polygonOffset||m.alphaToCoverage||m.alphaHash||m.isShaderMaterial||m.isRawShaderMaterial)safe=false;
  }
 });
 return safe&&count>0;
}
function singleDepthBlendPlane(model,T,allowPBRMaterialOpacity=false){
 const m=model?.material;
 const opacityOK=m?.opacity===1||allowPBRMaterialOpacity&&m?.isMeshPhysicalMaterial&&Number.isFinite(m.opacity)&&m.opacity>=0&&m.opacity<=1;
 return !!(model?.isMesh&&!Array.isArray(m)&&m?.transparent&&opacityOK&&!(m.transmission>0)&&m.depthTest===true&&m.depthWrite===false&&m.blending===T.NormalBlending);
}
function hasTransmission(model){let found=false;model.traverse(o=>{if(o.isMesh)for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m?.transmission>0)found=true;});return found;}
function shareableModel(model,T,allowEmbeddedLights=false){
 let safe=true;
 model.traverse(o=>{
  if(o.isLight&&!allowEmbeddedLights||o.isSprite||o.isLine||o.isPoints)safe=false;
  if(o.isMesh)for(const m of (Array.isArray(o.material)?o.material:[o.material])){
   if(!m||m.transparent||m.opacity!==1||m.transmission>0||!m.depthTest||!m.depthWrite||m.blending!==T.NormalBlending)safe=false;
  }
 });
 return safe;
}
// Authored GLB emission only. Black opaque geometry still occludes the mask.
function glbBloomPlan(model,T,rig,row={}){
 if(!rig||!(rig.bloomStrength>0)||![rig.bloomStrength,rig.bloomRadius,rig.bloomThreshold].every(Number.isFinite)||
    rig.bloomThreshold>=100||row.opacity!==1||row.shatter||row.postEffects||row.distanceFog||row.motionTrail||row.dofBlur>0||
    row.glint&&row.glint!=="none"||row.shadowScope?.length||row.shadowIds?.length||row.exposure?.length||
    row.lights?.some(l=>l.giStrength>0||l.shadow))return null;
 let safe=true,emitting=false,count=0;const materials=new Set();
 model.traverseVisible(o=>{
  if(o.isLight||o.isLine||o.isPoints||o.isSprite)safe=false;
  if(!o.isMesh)return;
  if(++count>256||o.isSkinnedMesh||o.isInstancedMesh||o.geometry?.morphAttributes?.position?.length)safe=false;
  for(const m of Array.isArray(o.material)?o.material:[o.material]){
   if(!m){safe=false;continue;}if(m.visible===false)continue;
   materials.add(m);
   if(materials.size>128||!m.isMeshStandardMaterial||!m.emissive||m.transparent||m.opacity!==1||m.transmission>0||
      !m.depthTest||!m.depthWrite||m.depthFunc!==T.LessEqualDepth||m.colorWrite!==true||m.blending!==T.NormalBlending||
      m.alphaTest>0||m.alphaHash||m.alphaToCoverage||m.alphaMap||m.displacementMap||m.stencilWrite||m.polygonOffset||m.clippingPlanes?.length||m.wireframe){safe=false;continue;}
   if(Number.isFinite(m.emissiveIntensity)&&m.emissiveIntensity>0&&Math.max(m.emissive.r,m.emissive.g,m.emissive.b)>0)emitting=true;
  }
 });
 const exposure=Number.isFinite(rig.bloomExposure)?Math.max(1,Math.min(16,rig.bloomExposure/100)):1;
 return safe&&emitting?{radius:Math.max(4,Math.min(400,rig.bloomRadius)),gain:Math.min(4,rig.bloomStrength/100),threshold:Math.max(0,rig.bloomThreshold/100),...(exposure!==1?{exposure}:{})}:null;
}
function withGlbEmissionMaterials(model,T,draw){
 const original=[],replacements=new Map();
 function material(m){
  if(replacements.has(m))return replacements.get(m);
  const color=new T.Color(0);if(m.emissive&&Number.isFinite(m.emissiveIntensity))color.copy(m.emissive).multiplyScalar(Math.max(0,m.emissiveIntensity));
  const replacement=new T.MeshBasicMaterial({color,map:m.emissiveMap||null,side:m.side,visible:m.visible,depthTest:true,depthWrite:true,toneMapped:false,fog:false});
  replacements.set(m,replacement);return replacement;
 }
 try{
  model.traverseVisible(o=>{if(!o.isMesh)return;const m=o.material;original.push([o,m]);o.material=Array.isArray(m)?m.map(material):material(m);});
  return draw();
 }finally{
  for(const [mesh,m] of original)mesh.material=m;
  // Borrow textures; dispose only the temporary materials.
  for(const m of replacements.values())m.dispose();
 }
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
function videoPlaneSourceReady(video,url){
 return !!video&&video.tagName==="VIDEO"&&typeof url==="string"&&url.startsWith("blob:")&&video.currentSrc===url&&
  Number.isFinite(video.duration)&&video.duration>0&&
  [video.videoWidth,video.videoHeight].every(n=>Number.isInteger(n)&&n>0&&n<=4096)&&
  video.videoWidth*video.videoHeight<=4194304;
}
function videoFrameReady(video,url,time,tolerance){
 if(!videoPlaneSourceReady(video,url)||video.readyState<2||video.seeking||
  ![time,tolerance,video.currentTime].every(Number.isFinite)||tolerance<0)return false;
 return Math.abs(video.currentTime-Math.max(0,Math.min(video.duration,time)))<=tolerance+1e-7;
}
// During an interactive seek, keep the last presented video texture until a
// decoded frame reaches the requested time. Offline export never accepts it.
function videoPlaneState(video,url,time,tolerance,offline=false){
 if(videoFrameReady(video,url,time,tolerance))return "ready";
 if(!offline&&videoPlaneSourceReady(video,url)&&Number.isFinite(time)&&Number.isFinite(tolerance)&&tolerance>=0)return "pending";
 return "unavailable";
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
function captionPlaneLayout(metrics,size,lineHeight,stroke,centered=false){
 if(!metrics||![metrics.width,metrics.actualBoundingBoxLeft,metrics.actualBoundingBoxRight,metrics.actualBoundingBoxAscent,metrics.actualBoundingBoxDescent,metrics.fontBoundingBoxAscent,metrics.fontBoundingBoxDescent,size,lineHeight,stroke].every(Number.isFinite)||size<=0||lineHeight<=0||stroke<0||metrics.width<0)return null;
 const baseline=(metrics.fontBoundingBoxAscent-metrics.fontBoundingBoxDescent)/2;
 const halfWidth=Math.max(metrics.width/2,centered?metrics.actualBoundingBoxLeft:metrics.actualBoundingBoxLeft-metrics.width/2,centered?metrics.actualBoundingBoxRight:metrics.actualBoundingBoxRight-metrics.width/2)+stroke/2+2;
 const halfHeight=Math.max(size*lineHeight/2,metrics.actualBoundingBoxAscent-baseline,baseline+metrics.actualBoundingBoxDescent)+stroke/2+2;
 const width=Math.ceil(halfWidth*2),height=Math.ceil(halfHeight*2);
 if(width<1||height<1||width>4096||height>4096||width*height>4194304)return null;
 return {width,height,x:width/2,y:height/2+baseline};
}
// Supersample rasterized 2D captions for the Three.js plane while keeping the
// plane itself in project-pixel units. Bound texture memory and GPU side size.
function captionRasterScale(width,height,maxPixels=4_194_304,maxScale=3,maxSide=8192){
 if(![width,height,maxPixels,maxScale,maxSide].every(Number.isFinite)||width<1||height<1||maxPixels<1||maxScale<1||maxSide<1)return 1;
 return Math.max(1,Math.min(maxScale,Math.sqrt(maxPixels/(width*height)),maxSide/Math.max(width,height)));
}
async function loadCaptionPlane(spec,pbr={}){
 if(!spec||typeof spec.text!=="string"||!spec.text.trim()||spec.text.length>600||/[\r\n\t]/.test(spec.text))return null;
 const source=document.createElement("canvas"),ctx=source.getContext("2d");if(!ctx)return null;
 ctx.font=spec.font;
 const layout=captionPlaneLayout(ctx.measureText(spec.text),spec.size,spec.lineHeight,spec.stroke);if(!layout)return null;
 const rasterScale=captionRasterScale(layout.width,layout.height);
 source.width=Math.floor(layout.width*rasterScale);source.height=Math.floor(layout.height*rasterScale);
 ctx.setTransform(rasterScale,0,0,rasterScale,0,0);
 ctx.font=spec.font;ctx.textAlign="center";ctx.textBaseline="alphabetic";ctx.lineJoin="round";
 if(spec.stroke>0){ctx.strokeStyle=spec.strokeColor;ctx.lineWidth=spec.stroke;ctx.strokeText(spec.text,layout.x,layout.y);}
 ctx.fillStyle=spec.color;ctx.fillText(spec.text,layout.x,layout.y);
 const T=await import("three"),texture=new T.CanvasTexture(source);
 texture.colorSpace=T.SRGBColorSpace;
 const geometry=new T.PlaneGeometry(1,1),material=new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,toneMapped:false,...imageAlphaSettings("blend")});
 const model=new T.Mesh(geometry,material);
 const setExposure=root.TokieRendererLighting.attachPlaneExposure(T,material);
 let procedural=null,proceduralTime=0;
 const bindProcedural=target=>{if(!procedural)procedural=root.TokieProceduralSurface.attach(T,target,[layout.width*2/spec.size,layout.height*2/spec.size,0]);procedural.update(pbr);procedural.updateTime(proceduralTime);};
 return {T,model,imageSize:[layout.width,layout.height],projectSized:true,setExposure,bindProcedural,updatePBR(p){pbr=p;procedural?.update(p);},updateTime(t){proceduralTime=t;procedural?.updateTime(t);},dispose(){geometry.dispose();material.dispose();texture.dispose();source.width=source.height=1;}};
}
async function loadCaptionEarth(spec,pbr={}){
 const flat=await loadCaptionPlane(spec,{...pbr,captionEarth:false});if(!flat)return null;
 let earth;
 try{
  const texture=flat.model.material.map;
  earth=root.TokieEarthCaption.create(texture.image);
  let settings=pbr,time=0;
  function render(){texture.image=earth.render(time,settings);texture.needsUpdate=true;}
  render();
  return {...flat,updatePBR(p){settings=p;render();},updateTime(t){time=t;render();},
   dispose(){earth.dispose();flat.dispose();}};
 }catch(error){earth?.dispose();flat.dispose();throw error;}
}
async function loadCaptionForest(spec,pbr={}){
 const flat=await loadCaptionPlane(spec,{...pbr,captionForest:false,captionTerrain:false});if(!flat)return null;
 try{
  const {T}=flat,mask=flat.model.material.map.image,[width,height]=flat.imageSize;
  const forest=root.TokieCaptionForest.create(T,mask,width,height,spec.size,pbr);
  let settings=pbr,time=0;
  return {T,model:forest.model,projectSized3D:true,
   updatePBR(p){settings=p;forest.updateTime(time,settings);},
   updateTime(t){time=t;forest.updateTime(t,settings);},
   dispose(){forest.dispose();flat.dispose();}};
 }catch(error){flat.dispose();throw error;}
}
function caption3DPatternCanvas(style,width,height,settings={},resolution=192){
 if(style==="none")return null;
 const canvas=document.createElement("canvas"),size=resolution;canvas.width=canvas.height=size;const ctx=canvas.getContext("2d");if(!ctx)return null;
 if(style==="gradient"){
  const angle=(settings.gradientAngle||0)*Math.PI/180,dx=Math.cos(angle),dy=Math.sin(angle),extent=size*.5*(Math.abs(dx)+Math.abs(dy));
  const g=ctx.createLinearGradient(size/2-dx*extent,size/2-dy*extent,size/2+dx*extent,size/2+dy*extent);
  g.addColorStop(0,settings.gradientStart||"#ff3d8f");g.addColorStop(1,settings.gradientEnd||"#ffd43b");ctx.fillStyle=g;ctx.fillRect(0,0,size,size);return canvas;
 }
 if(style==="holographic"){
  const g=ctx.createLinearGradient(0,0,size,size);for(const [at,color] of [[0,"#ff5378"],[.18,"#ffce58"],[.36,"#8ff77a"],[.54,"#66e7ff"],[.72,"#7789ff"],[.9,"#ed75ff"],[1,"#ff5378"]])g.addColorStop(at,color);ctx.fillStyle=g;ctx.fillRect(0,0,size,size);
  ctx.globalAlpha=.28;ctx.strokeStyle="#ffffff";ctx.lineWidth=3*size/192;for(let x=-size;x<size*2;x+=24*size/192){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+size,size);ctx.stroke();}return canvas;
 }
 const rainbow=style==="opalescent",points=[],colors=rainbow?["#fff3f8","#f5e5ff","#e0f7ff","#e7fff2","#fff4d9","#e8e6ff"]:["#ffffff","#c8f5ff","#90cde6","#f3fcff","#a5ddeb","#e0faff"];
 let seed=0x51f15e;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;};
 for(let y=-1;y<6;y++)for(let x=-1;x<6;x++)points.push({x:(x+random())*size/5,y:(y+random())*size/5,color:colors[Math.floor(random()*colors.length)]});
 const image=ctx.createImageData(size,size);
 if(size!==192){
  // Same deterministic crystal cells, evaluated at native high resolution.
  // Precompute horizontal distances and colors to avoid per-pixel allocations.
  const count=points.length,xDistances=new Float64Array(size*count),yDistances=new Float64Array(count),rgb=points.map(p=>[1,3,5].map(i=>parseInt(p.color.slice(i,i+2),16))),scale=size/192;
  for(let x=0;x<size;x++)for(let i=0;i<count;i++)xDistances[x*count+i]=(points[i].x-x)**2;
  for(let y=0;y<size;y++){
   for(let i=0;i<count;i++)yDistances[i]=(points[i].y-y)**2;
   for(let x=0;x<size;x++){
    let d1=Infinity,d2=Infinity,best=0;const offset=x*count;
    for(let i=0;i<count;i++){const dist=xDistances[offset+i]+yDistances[i];if(dist<d1){d2=d1;d1=dist;best=i;}else if(dist<d2)d2=dist;}
    const threshold=Math.max(14*scale*scale,Math.sqrt(d1)*2.2*scale);
    const feather=Math.max(1,Math.sqrt(d1)*1.5),edge=Math.max(0,Math.min(1,.5+(threshold-(d2-d1))/feather)),shade=1-.3*edge,k=(y*size+x)*4,c=rgb[best];
    image.data[k]=Math.round(c[0]*shade);image.data[k+1]=Math.round(c[1]*shade);image.data[k+2]=Math.round(c[2]*shade);image.data[k+3]=255;
   }
  }
  ctx.putImageData(image,0,0);return canvas;
 }
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  let d1=Infinity,d2=Infinity,best=null;
  for(const p of points){const d=(p.x-x)*(p.x-x)+(p.y-y)*(p.y-y);if(d<d1){d2=d1;d1=d;best=p.color;}else if(d<d2)d2=d;}
  const rgb=[1,3,5].map(i=>parseInt(best.slice(i,i+2),16)),edge=d2-d1<Math.max(14,Math.sqrt(d1)*2.2),k=(y*size+x)*4;
  image.data[k]=edge?Math.round(rgb[0]*.7):rgb[0];image.data[k+1]=edge?Math.round(rgb[1]*.7):rgb[1];image.data[k+2]=edge?Math.round(rgb[2]*.7):rgb[2];image.data[k+3]=255;
 }
 ctx.putImageData(image,0,0);return canvas;
}
function caption3DOutlineRows(spec,settings){
 const rows=[];if(spec.stroke>0)rows.push({color:spec.strokeColor||"#ffffff",width:spec.stroke});
 for(let i=1;i<=4;i++){const width=settings["outline"+i+"Width"];if(width>0)rows.push({color:settings["outline"+i+"Color"],width});}
 return rows.sort((a,b)=>b.width-a.width);
}
function drawCaption3DMask(canvas,spec,settings,layout,scale){
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("3D字幕のマスクを作成できません。");ctx.clearRect(0,0,canvas.width,canvas.height);ctx.setTransform(scale,0,0,scale,0,0);ctx.font=spec.font;ctx.textAlign="center";ctx.textBaseline="alphabetic";ctx.lineJoin="round";ctx.fillStyle="#ffffff";
 for(const row of caption3DOutlineRows(spec,settings)){ctx.strokeStyle="#ffffff";ctx.lineWidth=row.width;ctx.strokeText(spec.text,layout.x,layout.y);}
 ctx.fillText(spec.text,layout.x,layout.y);ctx.setTransform(1,0,0,1,0,0);
}
// Preserve V1's proven bevel contour topology: the legacy inset solver is
// sensitive to changes in triangulation. Flat captions instead follow the
// 50% alpha boundary at pixel centers, matching the face texture.
function traceLegacyCaptionMask(mask,options){
 const data=mask.getContext("2d").getImageData(0,0,mask.width,mask.height).data;
 const beveled=options.bevelEnabled&&options.bevelSize>0&&options.bevelThickness>0;
 // Simultaneous removal of near-collinear neighbors can erase entire flat
 // strokes and bridge distant corners. Keep the sampled boundary for flat caps.
 const loops=root.Tokie3DText.traceAlpha(data,mask.width,mask.height,{threshold:beveled?96:128,tolerance:beveled?.35:0,minArea:.5});
 return beveled?loops:loops.map(loop=>({...loop,points:loop.points.map(p=>({x:p.x+.5,y:p.y+.5}))}));
}
function caption3DTextures(T,mask,fillMask,settings,spec,layout,scale){
 const makeCanvas=()=>{const canvas=document.createElement("canvas");canvas.width=mask.width;canvas.height=mask.height;return canvas;},canvas=makeCanvas(),fillCanvas=makeCanvas(),innerCanvas=makeCanvas(),normalCanvas=document.createElement("canvas"),roughCanvas=document.createElement("canvas");normalCanvas.width=roughCanvas.width=192;normalCanvas.height=roughCanvas.height=192;const ctx=canvas.getContext("2d"),fillCtx=fillCanvas.getContext("2d"),innerCtx=innerCanvas.getContext("2d"),normalCtx=normalCanvas.getContext("2d"),roughCtx=roughCanvas.getContext("2d");
 if(!ctx||!fillCtx||!innerCtx||!normalCtx||!roughCtx)throw Error("3D字幕テクスチャを作成できません。");
 const texture=new T.CanvasTexture(canvas),normalMap=new T.CanvasTexture(normalCanvas),roughnessMap=new T.CanvasTexture(roughCanvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=1;normalMap.colorSpace=roughnessMap.colorSpace=T.NoColorSpace;
 let faceSignature="",surfaceSignature="",patternSignature="",pattern=null;
 function update(p){
  const nextPattern=JSON.stringify([p.textureStyle,p.gradientStart,p.gradientEnd,p.gradientAngle]);
  if(patternSignature!==nextPattern){pattern?.width&&(pattern.width=pattern.height=1);pattern=caption3DPatternCanvas(p.textureStyle,canvas.width,canvas.height,p);patternSignature=nextPattern;}
  const nextFace=JSON.stringify([nextPattern,p.color,spec.stroke,spec.strokeColor,...Array.from({length:4},(_,i)=>[p["outline"+(i+1)+"Color"],p["outline"+(i+1)+"Width"]]),p.innerGlowColor,p.innerGlowStrength,p.innerGlowRadius,p.innerShadowColor,p.innerShadowStrength,p.innerShadowRadius,p.innerShadowOffsetX,p.innerShadowOffsetY]);
  if(faceSignature!==nextFace){
   ctx.clearRect(0,0,canvas.width,canvas.height);ctx.setTransform(scale,0,0,scale,0,0);ctx.font=spec.font;ctx.textAlign="center";ctx.textBaseline="alphabetic";ctx.lineJoin="round";
   for(const row of caption3DOutlineRows(spec,p)){ctx.strokeStyle=row.color;ctx.lineWidth=row.width;ctx.strokeText(spec.text,layout.x,layout.y);}
   if(pattern){fillCtx.clearRect(0,0,fillCanvas.width,fillCanvas.height);fillCtx.drawImage(fillMask,0,0);fillCtx.globalCompositeOperation="source-in";fillCtx.drawImage(pattern,0,0,fillCanvas.width,fillCanvas.height);fillCtx.globalCompositeOperation="multiply";fillCtx.fillStyle=p.color;fillCtx.fillRect(0,0,fillCanvas.width,fillCanvas.height);fillCtx.globalCompositeOperation="destination-in";fillCtx.drawImage(fillMask,0,0);fillCtx.globalCompositeOperation="source-over";ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(fillCanvas,0,0);}
   else{ctx.fillStyle=p.color;ctx.fillText(spec.text,layout.x,layout.y);ctx.setTransform(1,0,0,1,0,0);}
   const innerEffect=(color,strength,radius,x,y)=>{if(strength<=0||radius<=0)return;innerCtx.clearRect(0,0,innerCanvas.width,innerCanvas.height);innerCtx.save();innerCtx.setTransform(scale,0,0,scale,0,0);innerCtx.font=spec.font;innerCtx.textAlign="center";innerCtx.textBaseline="alphabetic";innerCtx.lineJoin="round";innerCtx.shadowColor=color;innerCtx.shadowBlur=radius*scale;innerCtx.shadowOffsetX=x*scale;innerCtx.shadowOffsetY=y*scale;innerCtx.strokeStyle=color;innerCtx.lineWidth=radius*2;innerCtx.strokeText(spec.text,layout.x,layout.y);innerCtx.restore();innerCtx.globalCompositeOperation="destination-in";innerCtx.drawImage(fillMask,0,0);innerCtx.globalCompositeOperation="source-over";ctx.save();ctx.globalAlpha=strength/100;ctx.drawImage(innerCanvas,0,0);ctx.restore();};
   innerEffect(p.innerGlowColor,p.innerGlowStrength,p.innerGlowRadius,0,0);innerEffect(p.innerShadowColor,p.innerShadowStrength,p.innerShadowRadius,p.innerShadowOffsetX,p.innerShadowOffsetY);
   // Mesh caps already define the glyph boundary. Extend neighboring face
   // colors by at most two raster pixels so texture filtering cannot shave
   // off thin cap edges. Keep the original face on top and distant pixels clear.
   innerCtx.setTransform(1,0,0,1,0,0);innerCtx.globalCompositeOperation="source-over";innerCtx.globalAlpha=1;
   innerCtx.clearRect(0,0,innerCanvas.width,innerCanvas.height);innerCtx.drawImage(canvas,0,0);
   ctx.save();ctx.globalCompositeOperation="destination-over";
   for(const [x,y] of [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1],[-2,0],[2,0],[0,-2],[0,2]])ctx.drawImage(innerCanvas,x,y);
   ctx.restore();
   texture.needsUpdate=true;faceSignature=nextFace;
  }
  const nextSurface=JSON.stringify([nextPattern,p.normalMapStrength,p.roughnessMapStrength]);if(surfaceSignature===nextSurface)return false;surfaceSignature=nextSurface;
  const width=normalCanvas.width,height=normalCanvas.height,patternCtx=pattern?.getContext("2d");if(pattern){patternCtx.clearRect(0,0,width,height);patternCtx.drawImage(pattern,0,0,width,height);}const patternData=pattern?patternCtx.getImageData(0,0,width,height).data:null,normal=normalCtx.createImageData(width,height),rough=roughCtx.createImageData(width,height),strength=p.normalMapStrength/100,roughStrength=p.roughnessMapStrength/100;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const k=(y*width+x)*4,lum=i=>patternData?(.2126*patternData[i]+.7152*patternData[i+1]+.0722*patternData[i+2])/255:.5;
   const left=lum((y*width+Math.max(0,x-1))*4),right=lum((y*width+Math.min(width-1,x+1))*4),up=lum((Math.max(0,y-1)*width+x)*4),down=lum((Math.min(height-1,y+1)*width+x)*4),nx=-(right-left)*strength*4,ny=-(down-up)*strength*4,nz=1,len=Math.hypot(nx,ny,nz)||1;
   normal.data[k]=Math.round((nx/len*.5+.5)*255);normal.data[k+1]=Math.round((ny/len*.5+.5)*255);normal.data[k+2]=Math.round((nz/len*.5+.5)*255);normal.data[k+3]=255;
   const value=patternData?lum(k):.5,multiplier=1+(value-.5)*roughStrength;const gray=Math.round(Math.max(.15,Math.min(1,multiplier))*255);rough.data[k]=rough.data[k+1]=rough.data[k+2]=gray;rough.data[k+3]=255;
  }
  normalCtx.putImageData(normal,0,0);roughCtx.putImageData(rough,0,0);normalMap.needsUpdate=roughnessMap.needsUpdate=true;
  return true;
 }
 update(settings);
 return {texture,normalMap,roughnessMap,canvas,update,dispose(){texture.dispose();normalMap.dispose();roughnessMap.dispose();pattern?.width&&(pattern.width=pattern.height=1);for(const target of [canvas,fillCanvas,innerCanvas,normalCanvas,roughCanvas])target.width=target.height=1;}};
}
function caption3DEffects(T,mask,settings,layout,scale,offset,depth,bevelDepth){
 const canvas=document.createElement("canvas");canvas.width=mask.width;canvas.height=mask.height;const ctx=canvas.getContext("2d");if(!ctx)throw Error("3D字幕の発光テクスチャを作成できません。");
 const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;const geometry=new T.PlaneGeometry(layout.width,layout.height),material=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false}),plane=new T.Mesh(geometry,material);plane.position.set(offset.offsetX,offset.offsetY,depth/2+bevelDepth-.15);plane.renderOrder=-1;plane.frustumCulled=false;plane.castShadow=false;plane.receiveShadow=false;
 let signature="";
 function rgba(hex,alpha){const values=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return `rgba(${values[0]},${values[1]},${values[2]},${alpha})`;}
 function drawLayer(color,strength,blur,x,y){if(strength<=0)return;ctx.save();ctx.shadowColor=rgba(color,strength/100);ctx.shadowBlur=blur*scale;ctx.shadowOffsetX=x*scale;ctx.shadowOffsetY=y*scale;ctx.drawImage(mask,0,0);ctx.restore();ctx.globalCompositeOperation="destination-out";ctx.drawImage(mask,0,0);ctx.globalCompositeOperation="source-over";}
 function update(p){const key=JSON.stringify([p.outerGlowColor,p.outerGlowStrength,p.outerGlowBlur,p.shadowColor,p.shadowStrength,p.shadowBlur,p.shadowOffsetX,p.shadowOffsetY,p.outline1Width,p.outline2Width,p.outline3Width,p.outline4Width,p.opacity]);if(signature===key)return false;signature=key;ctx.clearRect(0,0,canvas.width,canvas.height);drawLayer(p.outerGlowColor,p.outerGlowStrength,p.outerGlowBlur,0,0);drawLayer(p.shadowColor,p.shadowStrength,p.shadowBlur,p.shadowOffsetX,p.shadowOffsetY);texture.needsUpdate=true;material.opacity=p.opacity/100;plane.visible=p.outerGlowStrength>0||p.shadowStrength>0;return true;}
 update(settings);
 return {plane,update,dispose(){geometry.dispose();material.dispose();texture.dispose();canvas.width=canvas.height=1;}};
}
function caption3DHighlight(T,mask,layout,scale,offset,depth,bevelDepth){
 const canvas=document.createElement("canvas");canvas.width=mask.width;canvas.height=mask.height;const ctx=canvas.getContext("2d");if(!ctx)throw Error("3D字幕のハイライトを作成できません。");
 const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;const geometry=new T.PlaneGeometry(layout.width,layout.height),material=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false}),plane=new T.Mesh(geometry,material);plane.position.set(offset.offsetX,offset.offsetY,depth/2+bevelDepth+.05);plane.renderOrder=1;plane.frustumCulled=false;plane.castShadow=false;plane.receiveShadow=false;
 let signature="";
 function rgba(hex,alpha){const values=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return `rgba(${values[0]},${values[1]},${values[2]},${alpha})`;}
 function update(p,time=0){const active=p.highlightStrength>0,tick=active?Math.floor(time*30):0,key=JSON.stringify([p.highlightColor,p.highlightStrength,p.highlightWidth,p.highlightSpeed,p.highlightAngle,p.opacity,tick]);if(signature===key)return false;signature=key;ctx.clearRect(0,0,canvas.width,canvas.height);if(active){const span=Math.max(layout.width,layout.height)*1.5,period=span*2,travel=((time*p.highlightSpeed)%period+period)%period,center=-span+travel,angle=p.highlightAngle*Math.PI/180;ctx.save();ctx.setTransform(scale,0,0,scale,0,0);ctx.translate(layout.width/2,layout.height/2);ctx.rotate(angle);const gradient=ctx.createLinearGradient(center-p.highlightWidth/2,0,center+p.highlightWidth/2,0),color=p.highlightColor;gradient.addColorStop(0,rgba(color,0));gradient.addColorStop(.42,rgba(color,0));gradient.addColorStop(.5,rgba(color,p.highlightStrength/100));gradient.addColorStop(.58,rgba(color,0));gradient.addColorStop(1,rgba(color,0));ctx.fillStyle=gradient;ctx.fillRect(-span,-span,span*2,span*2);ctx.restore();ctx.globalCompositeOperation="destination-in";ctx.drawImage(mask,0,0);ctx.globalCompositeOperation="source-over";texture.needsUpdate=true;}material.opacity=p.opacity/100;plane.visible=active;return true;}
 return {plane,update,dispose(){geometry.dispose();material.dispose();texture.dispose();canvas.width=canvas.height=1;}};
}
// Three r170 triangulates the original outline, then moves the cap vertices.
 // Reject insets that collapse or invert any cap triangle at any intermediate offset.
function captionInsetSafe(flat,candidate){
 const a=flat.getAttribute("position"),b=candidate.getAttribute("position");
 const caps=g=>g.groups.filter(group=>group.materialIndex===0);
 const ag=caps(flat),bg=caps(candidate);if(ag.length!==bg.length)return false;
 for(let g=0;g<ag.length;g++){
  if(ag[g].count!==bg[g].count)return false;
  for(let j=0;j<ag[g].count;j+=3){
   const u=ag[g].start+j,v=bg[g].start+j;
   const edges=(p,i)=>[p.getX(i+1)-p.getX(i),p.getY(i+1)-p.getY(i),p.getX(i+2)-p.getX(i),p.getY(i+2)-p.getY(i)];
   const e=edges(a,u),f=edges(b,v),d=f.map((n,k)=>n-e[k]);
   const c=e[0]*e[3]-e[1]*e[2],linear=e[0]*d[3]+d[0]*e[3]-e[1]*d[2]-d[1]*e[2],quad=d[0]*d[3]-d[1]*d[2];
   if(!Number.isFinite(c)||!Number.isFinite(linear)||!Number.isFinite(quad))return false;
   if(Math.abs(c)<1e-10)continue;
   const l=linear/c,q=quad/c,at=q>0?Math.max(0,Math.min(1,-l/(2*q))):0;
   if(Math.min(1,1+l+q,1+l*at+q*at*at)<.05)return false;
  }
 }
 return true;
}
function caption3DGeometry(T,loops,width,height,rasterScale,spec,geometryOptions){
 const o=geometryOptions,shapes=root.Tokie3DText.shapesFromLoops(T,loops,width,height,rasterScale,spec.offsetX||0,spec.offsetY||0);
 if(!shapes.length)throw Error("字幕の輪郭から3D形状を作れませんでした。");
 const base={depth:o.extrusionDepth,steps:1,curveSegments:4};
 const flat=new T.ExtrudeGeometry(shapes,{...base,bevelEnabled:false});
 let raw=flat,actualBevel=0;
 // A negative offset cancels outward expansion at the widest layer.
 // Cap triangles must remain valid; reduce the inset instead of breaking thin strokes.
 if(o.bevelEnabled&&o.bevelSize>0&&o.bevelThickness>0){
  for(let width=o.bevelSize,attempt=0;attempt<8&&width>=.01;attempt++,width/=2){
   const thickness=o.bevelThickness*(width/o.bevelSize);
   const candidate=new T.ExtrudeGeometry(shapes,{...base,bevelEnabled:true,bevelSegments:o.bevelSegments,bevelSize:width,bevelOffset:-width,bevelThickness:thickness});
   if(captionInsetSafe(flat,candidate)){raw=candidate;actualBevel=width;flat.dispose();break;}
   candidate.dispose();
  }
 }
 raw.computeVertexNormals();const attrs=raw.attributes,index=raw.index?.array,vertexCount=index?index.length:attrs.position.count,buckets=[[],[],[]],names=Object.keys(attrs);
 let groupIndex=0;
 for(let i=0;i+2<vertexCount;i+=3){
  while(groupIndex+1<raw.groups.length&&i>=raw.groups[groupIndex].start+raw.groups[groupIndex].count)groupIndex++;
  const ids=[0,1,2].map(j=>index?index[i+j]:i+j),a=ids.map(id=>[attrs.position.getX(id),attrs.position.getY(id),attrs.position.getZ(id)]);
  // Cap material is reserved for actual caps, never near-horizontal bevel faces.
  const surface=raw.groups[groupIndex].materialIndex===0?0:a.some(p=>p[2]<-1e-6||p[2]>o.extrusionDepth+1e-6)?2:1;buckets[surface].push(...ids);
 }
 const geometry=new T.BufferGeometry(),smooth=actualBevel>0,grouped=smooth?[[],[],[]]:buckets,total=buckets.reduce((sum,ids)=>sum+ids.length,0);
 if(smooth){
  const map=new Map(),unique=Object.fromEntries(names.map(name=>[name,[]]));
  for(let surface=0;surface<3;surface++)for(const rawId of buckets[surface]){
   const p=attrs.position,key=[0,1,2].map(k=>Math.round(p.array[rawId*3+k]*10000)).join(":"),identity=map.get(key);
   let id=identity;if(id===undefined){id=map.size;map.set(key,id);for(const name of names){const attr=attrs[name];for(let k=0;k<attr.itemSize;k++)unique[name].push(attr.array[rawId*attr.itemSize+k]);}}
   grouped[surface].push(id);
  }
  for(const name of names){const source=attrs[name];geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(unique[name]),source.itemSize,source.normalized));}
  const indexArray=grouped.flat(),IndexArray=map.size>65535?Uint32Array:Uint16Array;geometry.setIndex(new T.BufferAttribute(new IndexArray(indexArray),1));geometry.computeVertexNormals();
 }else{
  for(const name of names){const source=attrs[name],array=new Float32Array(total*source.itemSize);let at=0;for(const ids of buckets)for(const id of ids)for(let k=0;k<source.itemSize;k++)array[at++]=source.array[id*source.itemSize+k];geometry.setAttribute(name,new T.BufferAttribute(array,source.itemSize,source.normalized));}
 }
 const counts=grouped.map(ids=>ids.length);let start=0;for(let surface=0;surface<3;surface++){const count=counts[surface];if(count){geometry.addGroup(start,count,surface);start+=count;}}
 raw.dispose();geometry.translate(0,0,-o.extrusionDepth/2);root.Tokie3DText.setUvFromXY(T,geometry,width,height,rasterScale,spec.offsetX||0,spec.offsetY||0);geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}
function caption3DVersion(search=root.location?.search||""){
 const params=new URLSearchParams(search);
 if(params.get("caption3dv6")==="1")return "v6";
 if(params.get("caption3dv2")==="0")return "v1";
 if(params.get("caption3dv5")==="1")return "v5";
 if(params.get("caption3dv3")==="0")return "v2";
 if(params.get("caption3dv3")==="1"||params.get("caption3dv5")==="0")return "v3";
 if(params.get("caption3dv6")==="0")return "v5";
 return "v6";
}

// Material-only adapter for the frozen V6 mesh generator. Never replaces a
// geometry, material array or shader texture, and retains the engine's disposal
// and timeline lighting ownership.
function captionMaterialApi(){
 if(typeof TokieMaterials!=="undefined")return TokieMaterials;
 if(typeof module==="object"&&module.exports)return require("./tokie-materials.js");
 throw Error("字幕材質設定を読み込めませんでした。");
}
function updateCaptionFacePBR(m,p){
 const before=[m.transparent,m.transmission>0,m.clearcoat>0,m.iridescence>0,m.anisotropy>0,m.dispersion>0].join(":");
 const num=(key,fallback,min,max)=>Number.isFinite(p[key])?Math.max(min,Math.min(max,p[key])):fallback;
 const pct=(key,fallback=0)=>num(key,fallback,0,100)/100;
 m.color.set(p.color||"#ffffff");m.roughness=Math.max(.04,pct("roughness",75));m.metalness=pct("metallic");m.specularIntensity=pct("reflectivity",20);
 m.transmission=pct("transmission");m.ior=num("ior",1.5,1,2.333);m.thickness=num("thickness",1,0,256);
 m.clearcoat=pct("clearcoat");m.clearcoatRoughness=Math.max(.04,pct("clearcoatRoughness",20));m.anisotropy=num("anisotropy",0,0,1);
 m.iridescence=pct("iridescence");m.iridescenceIOR=num("iridescenceIor",1.3,1,2.333);
 const a=num("iridescenceThicknessMin",100,0,1000),b=num("iridescenceThicknessMax",400,0,1000);
 m.iridescenceThicknessRange=[Math.min(a,b),Math.max(a,b)];m.dispersion=pct("dispersion");
 m.emissive.set(p.emissionColor||"#ffffff");m.emissiveIntensity=pct("emission");m.opacity=pct("opacity",100);m.transparent=m.opacity<1;m.depthWrite=!m.transparent;
 const after=[m.transparent,m.transmission>0,m.clearcoat>0,m.iridescence>0,m.anisotropy>0,m.dispersion>0].join(":");
 if(before!==after)m.needsUpdate=true;
}
// Restore the legacy procedural surface maps on the existing V6 UVs.
// No mesh, outline, index, normal or UV attribute is modified.
const V6_SURFACE_RESOLUTION=1024;
function createV6SurfaceMaps(T,materials){
 let signature=null,maps=null;
 function apply(next){
  for(const m of materials){
   const map=next?.map||null,normal=next?.normalMap||null,rough=next?.roughnessMap||null;
   const changed=!!m.map!==!!map||!!m.normalMap!==!!normal||!!m.roughnessMap!==!!rough;
   m.map=map;m.normalMap=normal;m.roughnessMap=rough;if(changed)m.needsUpdate=true;
  }
 }
 function release(set){if(!set)return;for(const key of ["map","normalMap","roughnessMap"])set[key]?.dispose();if(set.canvas)set.canvas.width=set.canvas.height=1;}
 function update(p){
  const style=p.textureStyle||"none",strength=Number.isFinite(p.normalMapStrength)?Math.max(0,Math.min(1,p.normalMapStrength/100)):.28,roughStrength=Number.isFinite(p.roughnessMapStrength)?Math.max(0,Math.min(1,p.roughnessMapStrength/100)):.35;
  const nextSignature=JSON.stringify([style,p.gradientStart,p.gradientEnd,p.gradientAngle,strength,roughStrength]);
  if(signature===nextSignature)return;
  if(style==="none"){apply(null);release(maps);maps=null;signature=nextSignature;return;}
  const canvas=caption3DPatternCanvas(style,V6_SURFACE_RESOLUTION,V6_SURFACE_RESOLUTION,p,V6_SURFACE_RESOLUTION);if(!canvas)throw Error("字幕の表面模様を生成できませんでした。");
  const next={canvas,map:null,normalMap:null,roughnessMap:null};
  try{
   next.map=new T.CanvasTexture(canvas);next.map.colorSpace=T.SRGBColorSpace;next.map.minFilter=T.LinearMipmapLinearFilter;next.map.magFilter=T.LinearFilter;next.map.generateMipmaps=true;
   // Gradient is color-only; crystal, holographic and opalescent patterns
   // also have the original procedural surface response.
   if(style!=="gradient"&&(strength>0||roughStrength>0)){
    const w=canvas.width,h=canvas.height,ctx=canvas.getContext("2d"),data=ctx.getImageData(0,0,w,h).data;
    const normal=new Uint8Array(w*h*4),rough=new Uint8Array(w*h*4),luminance=new Float32Array(w*h);
    for(let i=0,j=0;i<luminance.length;i++,j+=4)luminance[i]=(.2126*data[j]+.7152*data[j+1]+.0722*data[j+2])/255;
    const lum=(x,y)=>luminance[Math.max(0,Math.min(h-1,y))*w+Math.max(0,Math.min(w-1,x))];
    // DataTexture rows match CanvasTexture's flipped UV orientation.
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
     const k=((h-1-y)*w+x)*4,nx=-(lum(x+1,y)-lum(x-1,y))*strength*4,ny=(lum(x,y+1)-lum(x,y-1))*strength*4,len=Math.hypot(nx,ny,1);
     normal[k]=Math.round((nx/len*.5+.5)*255);normal[k+1]=Math.round((ny/len*.5+.5)*255);normal[k+2]=Math.round((1/len*.5+.5)*255);normal[k+3]=255;
     const gray=Math.round(Math.max(.15,Math.min(1,1+(lum(x,y)-.5)*roughStrength))*255);rough[k]=rough[k+1]=rough[k+2]=gray;rough[k+3]=255;
    }
    function texture(data){const t=new T.DataTexture(data,w,h,T.RGBAFormat,T.UnsignedByteType);t.colorSpace=T.NoColorSpace;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;}
    if(strength>0)next.normalMap=texture(normal);
    if(roughStrength>0)next.roughnessMap=texture(rough);
   }
   apply(next);release(maps);maps=next;signature=nextSignature;
  }catch(error){release(next);throw error;}
 }
 return {update,dispose(){apply(null);release(maps);maps=null;signature=null;}};
}

function wrapV6MaterialControls(loaded,pbr={}){
 if(!loaded)return loaded;
 const materials=loaded.model?.material;
 if(!Array.isArray(materials)||materials.length!==3||!materials.every(m=>m.isMeshPhysicalMaterial))return loaded;
 const original=loaded.updatePBR.bind(loaded);
 let disposed=false;const dispose=loaded.dispose.bind(loaded),surfaceMaps=loaded.T?createV6SurfaceMaps(loaded.T,materials):null;
 loaded.dispose=()=>{if(!disposed){disposed=true;try{surfaceMaps?.dispose();}finally{dispose();}}};
 loaded.updatePBR=(p={})=>{
  if(disposed)return;
  if(p.faceMaterialMode==="common"){
   const color=p.color||"#ffffff";original({...p,sideColor:color,bevelColor:color});
  }else{
   // Preserve the original behavior on legacy projects unless overrides are enabled.
   original(p);
   for(const [i,face] of [[1,"side"],[2,"bevel"]])if(p[face+"PbrOverride"]===true)updateCaptionFacePBR(materials[i],captionMaterialApi().facePBR(p,face));
  }
  surfaceMaps?.update(p);
 };
 try{loaded.updatePBR(pbr);return loaded;}catch(error){loaded.dispose();throw error;}
}

async function loadCaption3D(spec,geometryOptions,pbr){
 if(!spec||typeof spec.text!=="string"||!spec.text.trim()||spec.text.length>600||/[\r\n\t]/.test(spec.text))return null;
 // V6 is the default; explicit query flags preserve access to the legacy engines.
 const version=caption3DVersion();
 if(pbr?.captionProcedural&&version!=="v6")throw Error("立体プロシージャル字幕にはV6が必要です。");
 if(geometryOptions?.captionCutEnabled&&version!=="v6")throw Error("字幕の切り取りは3D字幕V6で利用できます。");
 if(version==="v6"){
  if(!root.TokieCaption3DV6)throw Error("3D字幕V6エンジンを読み込めませんでした。");
  return wrapV6MaterialControls(await root.TokieCaption3DV6.load(spec,geometryOptions,pbr),pbr);
 }
 if(version!=="v1"){
  if(!root.TokieCaption3DV2)throw Error("3D字幕V2エンジンを読み込めませんでした。");
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)return null;
  ctx.font=spec.font;ctx.textAlign="center";ctx.textBaseline="alphabetic";const layout=captionPlaneLayout(ctx.measureText(spec.text),spec.size,spec.lineHeight,4,true);if(!layout)return null;
  return root.TokieCaption3DV2.load(await import("three"),spec,{...geometryOptions,centerlineBevel:geometryOptions?.centerlineBevel??(version==="v3"||version==="v5"),sweepBevel:geometryOptions?.sweepBevel??(version==="v5")},layout,root.Tokie3DText,pbr,new URLSearchParams(root.location?.search||"").get("caption3dsolid")==="1",caption3DPatternCanvas);
 }
 const source=document.createElement("canvas"),ctx=source.getContext("2d");if(!ctx)return null;
 ctx.font=spec.font;const outlineMax=Math.max(spec.stroke,...[1,2,3,4].map(i=>pbr["outline"+i+"Width"]||0)),effectPad=Math.max(pbr.outerGlowBlur||0,pbr.shadowBlur||0)+Math.max(Math.abs(pbr.shadowOffsetX||0),Math.abs(pbr.shadowOffsetY||0)),layout=captionPlaneLayout(ctx.measureText(spec.text),spec.size,spec.lineHeight,Math.max(32,outlineMax,2*(effectPad+2)));if(!layout)return null;
 const rasterScale=Math.max(1,Math.min(3,4096/Math.max(layout.width,layout.height),Math.sqrt(3_500_000/(layout.width*layout.height))));
 source.width=Math.max(1,Math.ceil(layout.width*rasterScale));source.height=Math.max(1,Math.ceil(layout.height*rasterScale));const actualScale=Math.min(source.width/layout.width,source.height/layout.height);
 drawCaption3DMask(source,spec,pbr,layout,actualScale);
 let loops=traceLegacyCaptionMask(source,geometryOptions);if(!loops.length)throw Error("字幕の3D輪郭を検出できませんでした。");
 const T=await import("three"),fillMask=document.createElement("canvas");fillMask.width=source.width;fillMask.height=source.height;const fillCtx=fillMask.getContext("2d");fillCtx.setTransform(actualScale,0,0,actualScale,0,0);fillCtx.font=spec.font;fillCtx.textAlign="center";fillCtx.textBaseline="alphabetic";fillCtx.fillStyle="#ffffff";fillCtx.fillText(spec.text,layout.x,layout.y);fillCtx.setTransform(1,0,0,1,0,0);
 const opts={...geometryOptions},anchor=spec.anchor||[50,50],shapeOffset={offsetX:(.5-anchor[0]/100)*layout.width,offsetY:(anchor[1]/100-.5)*layout.height},geometry=caption3DGeometry(T,loops,source.width,source.height,actualScale,shapeOffset,opts),mapped=caption3DTextures(T,source,fillMask,pbr,spec,layout,actualScale),effects=caption3DEffects(T,source,pbr,layout,actualScale,shapeOffset,pbr.extrusionDepth,geometry.boundingBox.max.z-pbr.extrusionDepth/2),highlight=caption3DHighlight(T,fillMask,layout,actualScale,shapeOffset,pbr.extrusionDepth,geometry.boundingBox.max.z-pbr.extrusionDepth/2),color=(c,d)=>c||d;
 function makeMaterial(base,texture=null){return new T.MeshPhysicalMaterial({color:base,map:texture,roughness:.75,metalness:0,side:T.DoubleSide,transparent:!!texture,alphaTest:texture?0.01:0,depthWrite:true,toneMapped:false});}
 const materials=[makeMaterial(pbr.color,mapped.texture),makeMaterial(color(pbr.sideColor,pbr.color)),makeMaterial(color(pbr.bevelColor,pbr.color))],model=new T.Mesh(geometry,materials);model.frustumCulled=false;model.add(effects.plane,highlight.plane);let pbrState=pbr,lastHighlightTime=0;
 const materialFeatures=[];
 const apply=(settings)=>{
  const p=TokieMaterialsForPreview(settings);
  for(let i=0;i<materials.length;i++){
   const m=materials[i],useNormal=i===0&&p.textureStyle!=="none"&&p.normalMapStrength>0,useRoughness=i===0&&p.textureStyle!=="none"&&p.roughnessMapStrength>0,features=[p.transmission>0,p.clearcoat>0,p.iridescence>0,p.anisotropy>0,useNormal,useRoughness].join(":");
   if(materialFeatures[i]!==undefined&&materialFeatures[i]!==features)m.needsUpdate=true;materialFeatures[i]=features;
   m.color.set(i===0?"#ffffff":[p.sideColor,p.bevelColor][i-1]||p.color);m.roughness=Math.max(.04,p.roughness/100);m.metalness=p.metallic/100;m.specularIntensity=p.reflectivity/100;m.ior=p.ior;m.transmission=p.transmission/100;m.thickness=p.thickness;m.clearcoat=p.clearcoat/100;m.clearcoatRoughness=Math.max(.04,p.clearcoatRoughness/100);m.iridescence=p.iridescence/100;m.iridescenceIOR=p.iridescenceIor;m.iridescenceThicknessRange=[p.iridescenceThicknessMin,p.iridescenceThicknessMax];m.anisotropy=p.anisotropy;m.dispersion=p.dispersion/100;m.emissive.set(p.emissionColor);m.emissiveIntensity=p.emission/100;m.opacity=p.opacity/100;m.transparent=i===0||p.opacity<100;m.depthWrite=p.opacity===100;m.normalMap=useNormal?mapped.normalMap:null;m.roughnessMap=useRoughness?mapped.roughnessMap:null;
  }
 };
 apply(pbr);
 function updatePBR(settings){const p=TokieMaterialsForPreview(settings);pbrState=p;mapped.update(p);effects.update(p);highlight.update(p,lastHighlightTime);apply(p);}
 function updateTime(time,settings=pbrState){lastHighlightTime=time;highlight.update(settings,time);}
 let contourCount=loops.length,holeCount=root.Tokie3DText.nestLoops(loops).filter(loop=>loop.depth%2).length;
 function updateGeometry(next){const value={...geometryOptions,...next},nextLoops=(drawCaption3DMask(source,spec,value,layout,actualScale),traceLegacyCaptionMask(source,value));if(!nextLoops.length)throw Error("字幕の3D輪郭を検出できませんでした。");const replacement=caption3DGeometry(T,nextLoops,source.width,source.height,actualScale,shapeOffset,value),old=model.geometry;model.geometry=replacement;old.dispose();geometryOptions=value;loops=nextLoops;contourCount=loops.length;holeCount=root.Tokie3DText.nestLoops(loops).filter(loop=>loop.depth%2).length;const frontZ=replacement.boundingBox.max.z;effects.plane.position.z=frontZ-.15;highlight.plane.position.z=frontZ+.05;mapped.update({...pbrState,...value});effects.update({...pbrState,...value});highlight.update({...pbrState,...value},lastHighlightTime);}
 return {T,model,projectSized3D:true,get contourCount(){return contourCount;},get holeCount(){return holeCount;},updatePBR,updateGeometry,updateTime,dispose(){model.geometry.dispose();for(const material of materials)material.dispose();mapped.dispose();effects.dispose();highlight.dispose();source.width=source.height=fillMask.width=fillMask.height=1;}};
}
function TokieMaterialsForPreview(raw){return raw;}
// BoxGeometry keeps its native UVs on the front/back texture faces.
function mediaSolidGeometry(T){return new T.BoxGeometry(1,1,1);}
function mediaSolidMaterials(side,face){return [side,side,side,side,face,face];}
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
// Deterministic motion of native solid fracture pieces.
function meshShatterPose(p,time,center,index){
 const u=Math.max(0,Math.min(1,time/p.duration)),hold=p.hold/100,q=Math.max(0,(u-hold)/(1-hold)),secs=q*p.duration*(1-hold);
 let state=(p.seed^Math.imul(index+1,0x9e3779b1))>>>0;
 const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
 const d=center.map(x=>x+(random()-.5)*.35),len=Math.hypot(...d)||1,impulse=p.spread*q*(.45+.55*random());
 const translation=d.map(x=>x/len*impulse);translation[1]-=.5*p.gravity*secs*secs;
 if(p.floorBounce>=0&&p.gravity>=0){const physics=typeof module==="object"&&module.exports?require("./tokie-physics.js"):root.TokiePhysics;/* Recover the exact seeded initial velocity from the existing displacement. */const velocity=secs>0?-(translation[1]+.5*p.gravity*secs*secs)/secs:0;translation[1]=-physics.vertical(secs,velocity,p.gravity,p.floorDistance??300,p.floorBounce);}
 const rotation=d.map(()=> (random()*2-1)*p.spin*Math.PI/180*secs);
 const fade=Math.max(0,Math.min(1,(q-.7)/.3));
 return {active:q>0,translation,rotation,opacity:1-fade*fade*(3-2*fade)};
}

function fragmentPhysicsCache(p,fragments){
 const physics=typeof module==="object"&&module.exports?require("./tokie-physics.js"):root.TokiePhysics;
 const duration=p.duration*(1-p.hold/100);
 const bodies=fragments.map((f,i)=>{
  const pose=meshShatterPose({...p,gravity:0,floorBounce:-1},p.duration,f.direction,i);
  return {center:f.center.toArray(),radius:f.radius*(p.fragmentRadiusScale??.85),velocity:pose.translation.map(x=>x/duration)};
 });
 return physics.bakeFragments({duration,gravity:p.gravity,bounce:p.fragmentBounce,friction:p.fragmentFriction??.2,floorBounce:p.floorBounce??-1,floorDistance:p.floorDistance??300,bodies,obstacle:physics.fragmentObstacle(p)});
}
function fragmentPhysicsSample(cache,p,time,index){
 const physics=typeof module==="object"&&module.exports?require("./tokie-physics.js"):root.TokiePhysics;
 return physics.sampleFragments(cache,Math.max(0,time-p.duration*p.hold/100),index);
}

// Repeated binary cuts: each accepted plane replaces only one piece with two.
function fractureRandom(seed){
 let state=(seed>>>0)^0xa511e9b3;
 return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
}
function fractureRead(T,o){
 const g=o.geometry,a=g.attributes.position,length=g.index?.count??a.count;
 const attrs=Object.entries(g.attributes).filter(([k])=>["normal","uv","uv1","uv2","uv3","color","tangent"].includes(k));
 const read=i=>({p:new T.Vector3().fromBufferAttribute(a,i),a:attrs.map(([,v])=>Array.from({length:v.itemSize},(_,k)=>v.getComponent(i,k)))});
 const start=Math.max(0,g.drawRange.start),end=Math.min(length,start+g.drawRange.count);
 const groups=Array.isArray(o.material)?g.groups:[{start:0,count:length,materialIndex:0}],faces=[];
 for(const group of groups)for(let i=Math.max(start,group.start),last=Math.min(end,group.start+group.count);i+2<last;i+=3){
  const v=[i,i+1,i+2].map(j=>read(g.index?g.index.getX(j):j));
  if(v[1].p.clone().sub(v[0].p).cross(v[2].p.clone().sub(v[0].p)).lengthSq()>0)faces.push({v,mat:group.materialIndex??0,cap:false});
 }
 const bounds=new T.Box3();for(const f of faces)for(const v of f.v)bounds.expandByPoint(v.p);
 return {attrs,faces,bounds};
}
function fractureLerp(a,b,t){
 return {p:a.p.clone().lerp(b.p,t),a:a.a.map((v,i)=>v.map((x,k)=>x+(b.a[i][k]-x)*t))};
}
function fractureBounds(T,faces){
 const b=new T.Box3();for(const f of faces)for(const v of f.v)b.expandByPoint(v.p);return b;
}
function fractureCap(T,segments,plane,attrs,epsilon,mat,scale){
 if(!segments.length)return [];
 // Weld coincident endpoints across UV/normal seams using neighbouring buckets.
 const nodes=[],buckets=new Map(),tol=epsilon*8;
 function node(v){
  const q=v.p.toArray().map(x=>Math.floor(x/tol));
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)for(const i of buckets.get([q[0]+x,q[1]+y,q[2]+z].join(","))||[]){
   if(nodes[i].v.p.distanceToSquared(v.p)<=tol*tol)return i;
  }
  const id=nodes.length,key=q.join(",");nodes.push({v,links:new Set()});if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(id);return id;
 }
 for(const [a,b] of segments){const i=node(a),j=node(b);if(i===j)continue;nodes[i].links.add(j);nodes[j].links.add(i);}
 // Float32 bevel seams may leave microscopic gaps after a bisector clip.
 // Join only mutually nearest degree-one endpoints within a tight tolerance;
 // never close a genuinely open boundary by spanning it.
 const ends=nodes.map((n,i)=>n.links.size===1?i:-1).filter(i=>i>=0);
 const nearest=i=>{let best=-1,d=(epsilon*24)**2;for(const j of ends){if(i===j||nodes[j].links.size!==1||nodes[i].links.has(j))continue;const q=nodes[i].v.p.distanceToSquared(nodes[j].v.p);if(q<d){d=q;best=j;}}return best;};
 for(const i of ends){if(nodes[i].links.size!==1)continue;const j=nearest(i);if(j>=0&&nearest(j)===i){nodes[i].links.add(j);nodes[j].links.add(i);}}
 if(nodes.some(n=>n.links.size!==0&&n.links.size!==2))return null;
 const n=plane.normal,u=new T.Vector3(Math.abs(n.x)<.8?1:0,Math.abs(n.x)<.8?0:1,0).cross(n).normalize(),v=n.clone().cross(u);
 const loops=[],seen=new Set();
 for(let i=0;i<nodes.length;i++){
  if(seen.has(i)||!nodes[i].links.size)continue;
  const ring=[];let curr=i,prev=-1;
  do{if(seen.has(curr))return null;seen.add(curr);ring.push(nodes[curr].v);const next=[...nodes[curr].links].find(j=>j!==prev);prev=curr;curr=next;}while(curr!==i&&curr!==undefined);
  if(curr!==i||ring.length<3)return null;
  const xy=ring.map(a=>new T.Vector2(a.p.dot(u),a.p.dot(v))),area=T.ShapeUtils.area(xy);
  if(Math.abs(area)>epsilon*epsilon)loops.push({ring,xy,area:Math.abs(area),parent:-1,depth:0});
 }
 const inside=(p,poly)=>{let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const a=poly[i],b=poly[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;
 }return hit;};
 for(let i=0;i<loops.length;i++){let best=Infinity;for(let j=0;j<loops.length;j++)if(loops[j].area>loops[i].area&&loops[j].area<best&&inside(loops[i].xy[0],loops[j].xy)){loops[i].parent=j;best=loops[j].area;}}
 for(const l of loops){for(let j=l.parent;j>=0;j=loops[j].parent)l.depth++;}
 const out=[],capVertex=a=>({p:a.p.clone(),a:attrs.map(([name,attr],i)=>{
  if(name==="normal")return n.toArray();
  if(name==="tangent")return [...u.toArray(),1];
  if(name.startsWith("uv"))return [a.p.dot(u)/scale,a.p.dot(v)/scale];
  return a.a[i].slice(0,attr.itemSize);
 })});
 for(let i=0;i<loops.length;i++){
  const l=loops[i];if(l.depth%2)continue;
  const holes=loops.filter(x=>x.parent===i),rings=[l,...holes],all=rings.flatMap(x=>x.ring).map(capVertex);
  const triangles=T.ShapeUtils.triangulateShape(l.xy.slice(),holes.map(h=>h.xy.slice()));
  let area=0;
  for(const ids of triangles){
   const a=all[ids[0]],b=all[ids[1]],c=all[ids[2]],cross=b.p.clone().sub(a.p).cross(c.p.clone().sub(a.p)),d=cross.dot(n);
   if(Math.abs(d)<=epsilon*epsilon)continue;
   area+=Math.abs(d)/2;out.push({v:d>0?[a,b,c]:[a,c,b],mat,cap:true});
  }
  const expected=l.area-holes.reduce((a,h)=>a+h.area,0);
  if(Math.abs(area-expected)>Math.max(epsilon*epsilon*32,expected*1e-4))return null;
 }
 return out;
}
function fractureClip(T,faces,plane,attrs,epsilon,capMat,scale,budget){
 const out=[],segments=[];
 if((budget.left-=faces.length)<0)return null;
 for(const f of faces){
  const d=f.v.map(a=>plane.distanceToPoint(a.p)),positive=d.some(x=>x>epsilon),negative=d.some(x=>x< -epsilon);
  if(!positive){out.push(f);continue;}if(!negative)continue;
  const ring=[],cut=[];
  for(let i=0;i<f.v.length;i++){
   const j=(i+1)%f.v.length,a=f.v[i],b=f.v[j],da=d[i],db=d[j];
   if(da<=epsilon){ring.push(a);if(Math.abs(da)<=epsilon)cut.push(a);}
   if((da< -epsilon&&db>epsilon)||(da>epsilon&&db< -epsilon)){
    const x=fractureLerp(a,b,da/(da-db));plane.projectPoint(x.p,x.p);ring.push(x);cut.push(x);
   }
  }
  if(ring.length>=3)out.push({...f,v:ring});
  if(cut.length>=2){let a=cut[0],b=cut[1],best=a.p.distanceToSquared(b.p);for(let i=0;i<cut.length;i++)for(let j=i+1;j<cut.length;j++){const q=cut[i].p.distanceToSquared(cut[j].p);if(q>best){best=q;a=cut[i];b=cut[j];}}if(best>epsilon*epsilon)segments.push([a,b]);}
 }
 const caps=fractureCap(T,segments,plane,attrs,epsilon,capMat,scale);
 return caps===null?null:out.concat(caps);
}
function fractureGeometry(T,faces,attrs,epsilon){
 const g=new T.BufferGeometry(),positions=[],values=attrs.map(()=>[]),indices=[],caps=[];
 const ordered=[...faces].sort((a,b)=>a.mat-b.mat||Number(a.cap)-Number(b.cap));
 let groupStart=0,groupMat=ordered[0]?.mat??0;
 for(const f of ordered){
  if(f.mat!==groupMat){g.addGroup(groupStart,indices.length-groupStart,groupMat);groupStart=indices.length;groupMat=f.mat;}
  for(let j=1;j+1<f.v.length;j++){
   const tri=[f.v[0],f.v[j],f.v[j+1]];
   if(tri[1].p.clone().sub(tri[0].p).cross(tri[2].p.clone().sub(tri[0].p)).lengthSq()<=epsilon**4)continue;
   if(f.cap)caps.push(indices.length);
   for(const a of tri){indices.push(positions.length/3);positions.push(...a.p.toArray());a.a.forEach((v,i)=>{if(attrs[i][0]==="normal"){const n=new T.Vector3(...v).normalize();values[i].push(...n.toArray());}else values[i].push(...v);});}
  }
 }
 if(indices.length>groupStart)g.addGroup(groupStart,indices.length-groupStart,groupMat);
 if(!indices.length){g.dispose();return null;}
 g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
 attrs.forEach(([name,a],i)=>g.setAttribute(name,new T.Float32BufferAttribute(values[i],a.itemSize)));
 g.setIndex(indices);if(!g.attributes.normal)g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();g.userData.fractureCapTriangles=caps.length;return g;
}
function fracturePiece(T,parts){
 const bounds=new T.Box3();let triangles=0;
 for(const p of parts){
  bounds.union(p.bounds.clone().applyMatrix4(p.matrix));
  for(const f of p.faces)triangles+=f.v.length-2;
 }
 const size=bounds.getSize(new T.Vector3());
 return {parts,bounds,triangles,score:size.lengthSq(),blocked:false};
}
function fractureVolume(T,faces,center){
 let sum=0;
 for(const f of faces){
  const a=f.v[0].p.clone().sub(center);
  for(let j=1;j+1<f.v.length;j++)sum+=a.dot(f.v[j].p.clone().sub(center).cross(f.v[j+1].p.clone().sub(center)))/6;
 }
 return sum;
}
function fractureSplitPiece(T,piece,plane,budget){
 const sides=[[],[]];
 for(const part of piece.parts){
  const {faces,bounds,inverse,attrs,eps,scale,capMat}=part;
  const local=plane.clone().applyMatrix4(inverse),center=bounds.getCenter(new T.Vector3()),half=bounds.getSize(new T.Vector3()).multiplyScalar(.5);
  const d=local.distanceToPoint(center),r=Math.abs(local.normal.x)*half.x+Math.abs(local.normal.y)*half.y+Math.abs(local.normal.z)*half.z;
  if(d+r<=-eps){sides[0].push(part);continue;}
  if(d-r>=eps){sides[1].push(part);continue;}
  const first=fractureClip(T,faces,local,attrs,eps,capMat,scale,budget);
  if(first===null)return null;
  const second=fractureClip(T,faces,local.clone().negate(),attrs,eps,capMat,scale,budget);
  if(second===null)return null;
  if(!first.length&&!second.length)return null;
  if(first.length&&second.length){
   // Both sides must be solid and conserve signed volume. A bad cut is
   // discarded without discarding any previously accepted pieces.
   const v=fractureVolume(T,faces,center),x=fractureVolume(T,first,center),y=fractureVolume(T,second,center);
   const tol=Math.max(Math.abs(v)*.002,scale**3*1e-10);
   if(Math.abs(v)<=tol||x*v<=0||y*v<=0||Math.abs(x+y-v)>tol)return null;
  }
  if(first.length)sides[0].push({...part,faces:first,bounds:fractureBounds(T,first)});
  if(second.length)sides[1].push({...part,faces:second,bounds:fractureBounds(T,second)});
 }
 if(sides.some(s=>!s.length))return null;
 return sides.map(s=>fracturePiece(T,s));
}

/* V6 has original per-region index ranges. Group complete regions into
   measured glyph ink bounds rather than cutting the shape at a guessed x. */
function glyphInkBounds(spec,measure){
 if(!spec||typeof spec.text!=="string"||typeof measure!=="function"||!Number.isFinite(spec.size)||spec.size<=0||!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{P}A-Za-z0-9 \u3000]+$/u.test(spec.text)||/\p{Mark}/u.test(spec.text))return null;
 const chars=Array.from(spec.text);if(chars.length>64)return null;
 const full=measure(spec.text),w=full.width,anchor=spec.anchor||[50,50];
 if(![w,full.actualBoundingBoxLeft,full.actualBoundingBoxRight,anchor[0]].every(Number.isFinite)||w<=0)return null;
 // measure uses textAlign=left, so left overhang and right extent are
 // converted to centered metrics for the V6 captionLayout formula.
 const layoutWidth=Math.ceil(2*(Math.max(w/2,w/2+full.actualBoundingBoxLeft,full.actualBoundingBoxRight-w/2)+4));
 const offset=(.5-anchor[0]/100)*layoutWidth-w/2;
 const out=[];let prefix="",prev=0,prevWidth=0;
 for(let i=0;i<chars.length;i++){
  const ch=chars[i],g=measure(ch);prefix+=ch;const next=measure(prefix).width;
  if(![g.width,g.actualBoundingBoxLeft,g.actualBoundingBoxRight,next].every(Number.isFinite)||g.width<=0||next<=prev)return null;
  const kern=next-prev-g.width;if(Math.abs(kern)>Math.min(g.width,prevWidth||g.width)*.25+.15)return null;
  if(i&&Math.abs(measure(chars[i-1]+ch).width-prevWidth-g.width-kern)>.2)return null;
  if(!/^[ \u3000]$/.test(ch)){
   const x=offset+next-g.width,lo=x-g.actualBoundingBoxLeft,hi=x+g.actualBoundingBoxRight;
   if(hi<=lo)return null;out.push({index:i,char:ch,lo,hi});
  }
  prev=next;prevWidth=g.width;
 }
 return out.length>=2?out:null;
}
function assignGlyphRegions(glyphs,regions,tolerance=1){
 if(!Array.isArray(glyphs)||glyphs.length<2||!Array.isArray(regions)||!regions.length||!Number.isFinite(tolerance)||tolerance<0)return null;
 const groups=glyphs.map(g=>({index:g.index,char:g.char,regions:[]}));
 for(const region of regions){
  const b=region.bounds;if(!b||![b.minX,b.maxX].every(Number.isFinite)||b.maxX<b.minX)return null;
  const matches=glyphs.map((g,i)=>b.minX>=g.lo-tolerance&&b.maxX<=g.hi+tolerance?i:-1).filter(i=>i>=0);
  if(matches.length!==1)return null;groups[matches[0]].regions.push(region);
 }
 return groups.every(g=>g.regions.length)?groups:null;
}
function glyphRegionIndices(source,regions,materialIndex){
 const key=["cap","side","bevel"][materialIndex],out=[];
 if(!key)throw Error("文字メッシュの材質番号が不正です。");
 for(const region of regions){
  const start=region[key+"Start"]??0,count=region[key+"Count"]??0;
  if(!Number.isInteger(start)||!Number.isInteger(count)||start<0||count<0||start+count>source.length||count%3)throw Error("文字メッシュの範囲が不正です。");
  for(let i=start;i<start+count;i++)out.push(source[i]);
 }
 return out;
}
function buildGlyphShatter(T,pivot,source,spec){
 const geometry=source.geometry,regions=geometry?.userData?.v6?.regions;
 if(!regions?.length||!geometry.index||!geometry.attributes?.position||geometry.attributes.position.count>350000)return null;
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)return null;
 let glyphs;try{ctx.font=spec.font;ctx.textAlign="left";ctx.textBaseline="alphabetic";glyphs=glyphInkBounds(spec,s=>ctx.measureText(s));}finally{canvas.width=canvas.height=1;}
 const groups=glyphs&&assignGlyphRegions(glyphs,regions,1);if(!groups)return null;
 const group=new T.Group(),fragments=[],originalIndex=geometry.index.array;
 // Coordinates remain in the original V6 mesh local space, including anchors.
 pivot.updateWorldMatrix(true,true);const matrix=pivot.matrixWorld.clone().invert().multiply(source.matrixWorld);
 let installed=false;
 try{
  for(const entry of groups){
   const g=new T.BufferGeometry(),map=new Map(),indices=[];
   // Register ownership immediately so even a partially built mesh is disposed on failure.
   const fragment=new T.Group(),mesh=new T.Mesh(g,source.material);mesh.frustumCulled=false;fragment.add(mesh);group.add(fragment);
   const materialCount=Array.isArray(source.material)?source.material.length:1;if(materialCount>3)throw Error("文字メッシュの材質が未対応です。");
   for(let k=0;k<3;k++){
    const from=indices.length;
    for(const old of glyphRegionIndices(originalIndex,entry.regions,k)){
     if(!Number.isInteger(old)||old<0||old>=geometry.attributes.position.count)throw Error("文字メッシュの頂点番号が不正です。");
     if(!map.has(old))map.set(old,map.size);indices.push(map.get(old));
    }
    if(indices.length>from)g.addGroup(from,indices.length-from,k);
   }
   if(!indices.length)throw Error("文字メッシュが空です。");
   for(const [name,attribute] of Object.entries(geometry.attributes)){
    const values=new Float32Array(map.size*attribute.itemSize);
    for(const [old,i] of map)for(let k=0;k<attribute.itemSize;k++)values[i*attribute.itemSize+k]=attribute.getComponent(old,k);
    g.setAttribute(name,new T.BufferAttribute(values,attribute.itemSize));
   }
   g.setIndex(indices);g.applyMatrix4(matrix);g.computeBoundingBox();const center=g.boundingBox.getCenter(new T.Vector3()),size=g.boundingBox.getSize(new T.Vector3());
   g.translate(-center.x,-center.y,-center.z);g.computeBoundingBox();g.computeBoundingSphere();fragment.position.copy(center);
   // In-plane radius is intentional for thin extruded letters.
   const radius=Math.max(1e-5,Math.min(size.x,size.y)/2);
   fragments.push({fragment,center,radius,direction:null,meshes:[{mesh,batch:{o:source}}]});
  }
  const bounds=new T.Box3();for(const f of fragments)bounds.expandByPoint(f.center);
  const origin=bounds.getCenter(new T.Vector3()),extent=Math.max(...bounds.getSize(new T.Vector3()).toArray(),1);
  for(const f of fragments)f.direction=f.center.clone().sub(origin).divideScalar(extent).toArray();
  group.visible=false;pivot.add(group);installed=true;return fragmentEffect(T,group,fragments,groups.length,0);
 }finally{if(!installed){group.removeFromParent();group.traverse(o=>{if(o.isMesh)o.geometry.dispose();});}}
}
// Flame texture and motion are evaluated deterministically at the requested time.
function fragmentFirePose(radius,index,time,p){
 const size=radius*(p.fireSize??3),phase=((p.seed??1)>>>0)*.013+index*2.399963;
 const flicker=.88+.08*Math.sin(time*13+phase)+.04*Math.sin(time*23+phase*1.7);
 return {size:size*flicker,opacity:Math.min(1,(p.fireStrength??1)*(.72+.18*Math.sin(time*11+phase)))};
}
function fragmentFireTexture(T){
 const w=32,h=64,data=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const v=y/(h-1),u=x/(w-1)*2-1,center=.11*Math.sin(v*9)*v;
  const width=Math.max(.025,.8*(1-v)**.7),edge=Math.max(0,1-((u-center)/width)**2);
  const alpha=edge*edge*Math.min(1,v*15)*(1-v)**.65,i=(y*w+x)*4;
  data[i]=255;data[i+1]=Math.round(90+145*edge*(1-v));data[i+2]=Math.round(18+105*edge*(1-v));data[i+3]=Math.round(255*alpha);
 }
 const tex=new T.DataTexture(data,w,h,T.RGBAFormat);tex.colorSpace=T.SRGBColorSpace;tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;return tex;
}
function fragmentEffect(T,group,fragments,target,attempts){
 let physicsCache=null,physicsKey=null,fireTexture=null;const flames=[];
 function updateFire(p,time,active){
  if(!p.fragmentFire){for(const sprite of flames)sprite.visible=false;return;}
  if(!fireTexture)fireTexture=fragmentFireTexture(T);
  for(let i=0;i<fragments.length;i++){
   let sprite=flames[i];
   if(!sprite){const material=new T.SpriteMaterial({map:fireTexture,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});sprite=new T.Sprite(material);group.add(sprite);flames.push(sprite);}
   const f=fragments[i],pose=fragmentFirePose(f.radius,i,time,p);sprite.visible=active&&pose.opacity>0;
   sprite.position.copy(f.fragment.position);sprite.position.y+=pose.size*.48;
   sprite.scale.set(pose.size*.85,pose.size*1.8,1);sprite.material.opacity=pose.opacity;
  }
 }
 return {group,fragments,requestedCount:target,attempts,update(p,time){let opacity=1;
 const key=p.fragmentBounce>=0?JSON.stringify([p.duration,p.hold,p.seed,p.spread,p.gravity,p.fragmentBounce,p.fragmentFriction,p.fragmentRadiusScale,p.floorBounce,p.floorDistance,p.obstacleEnabled,p.obstacleX,p.obstacleY,p.obstacleZ,p.obstacleHX,p.obstacleHY,p.obstacleHZ]):null;
 if(key!==physicsKey){physicsCache=key?fragmentPhysicsCache(p,fragments):null;physicsKey=key;}
 for(let i=0;i<fragments.length;i++){
  const f=fragments[i],pose=meshShatterPose(p,time,f.direction,i);f.fragment.position.copy(f.center).add(new T.Vector3(...(physicsCache?fragmentPhysicsSample(physicsCache,p,time,i):pose.translation)));f.fragment.rotation.set(...pose.rotation);opacity=pose.opacity;
  for(const {mesh,batch} of f.meshes)mesh.material=batch.o.material;
 }updateFire(p,time,meshShatterPose(p,time,[0,0,0],0).active);return opacity;},dispose(){group.removeFromParent();for(const f of fragments)for(const {mesh} of f.meshes)mesh.geometry.dispose();for(const sprite of flames)sprite.material.dispose();fireTexture?.dispose();}};
}

function buildMeshShatter(T,pivot,source,count,seed=1){
 pivot.updateWorldMatrix(true,true);
 const inv=pivot.matrixWorld.clone().invert(),parts=[],budget={left:1000000};
 let total=0,unsupported=false;
 function visit(o){
  if(!o.visible||o.userData?.captionDecoration)return;
  if(o.isMesh){
   const g=o.geometry,a=g?.attributes?.position;
   if(o.isSkinnedMesh||o.isInstancedMesh||o.morphTargetInfluences?.length||!a){unsupported=true;return;}
   const matrix=inv.clone().multiply(o.matrixWorld),length=g.index?.count??a.count;
   if(length%3||total+length/3>50000||Math.abs(matrix.determinant())<1e-15){unsupported=true;return;}total+=length/3;
   const data=fractureRead(T,o);if(data.bounds.isEmpty())return;
   const scale=Math.max(...data.bounds.getSize(new T.Vector3()).toArray(),1e-6),eps=Math.max(scale*2e-7,1e-9),capMat=Array.isArray(o.material)&&o.material.length>1?1:0;
   parts.push({o,matrix,inverse:matrix.clone().invert(),scale,eps,capMat,...data});
  }else if(o.isLine||o.isPoints||o.isSprite){unsupported=true;return;}
  for(const child of o.children)visit(child);
 }
 visit(source);
 if(unsupported||!parts.length)return null;
 const root=fracturePiece(T,parts),origin=root.bounds.getCenter(new T.Vector3()),extent=Math.max(...root.bounds.getSize(new T.Vector3()).toArray(),1e-6);
 // Flat, genuinely open planes have no solid volume to cut.
 if(!parts.some(p=>Math.abs(fractureVolume(T,p.faces,p.bounds.getCenter(new T.Vector3())))>p.scale**3*1e-10))return null;
 const pieces=[root],random=fractureRandom(seed),target=Math.max(8,Math.min(125,Math.round(count)||64));
 let triangleBudget=root.triangles,batchBudget=parts.length,attempts=0;
 while(pieces.length<target&&budget.left>0&&attempts<target*8){
  let index=-1;
  for(let i=0;i<pieces.length;i++)if(!pieces[i].blocked&&(index<0||pieces[i].score>pieces[index].score))index=i;
  if(index<0)break;
  const piece=pieces[index],size=piece.bounds.getSize(new T.Vector3()).toArray(),center=piece.bounds.getCenter(new T.Vector3()),axes=[0,1,2].sort((a,b)=>size[b]-size[a]);
  let accepted=false;
  for(let retry=0;retry<6&&budget.left>0;retry++){
   attempts++;
   const axis=axes[retry<4?0:retry===4?1:2],longest=Math.max(size[axis],1e-9);
   const normal=new T.Vector3(...size.map((v,k)=>k===axis?1:(random()-.5)*.9*Math.min(1,v/longest))).normalize();
   const radius=size.reduce((s,v,k)=>s+Math.abs(normal.getComponent(k))*v*.5,0);
   if(radius<extent*1e-7)continue;
   const point=center.clone().addScaledVector(normal,radius*(random()-.5)*.55);
   const plane=new T.Plane().setFromNormalAndCoplanarPoint(normal,point);
   const split=fractureSplitPiece(T,piece,plane,budget);if(!split)continue;
   const nextTriangles=triangleBudget-piece.triangles+split[0].triangles+split[1].triangles,nextBatches=batchBudget-piece.parts.length+split[0].parts.length+split[1].parts.length;
   if(nextTriangles>350000||nextBatches>512)continue;
   triangleBudget=nextTriangles;batchBudget=nextBatches;pieces.splice(index,1,...split);accepted=true;break;
  }
  if(!accepted)piece.blocked=true;
 }
 // A failed individual split or exhausted work budget never erases the
 // already accepted cuts. Only a source with zero successful cuts stays intact.
 if(pieces.length<2)return null;
 const group=new T.Group(),fragments=[];
 for(const piece of pieces){
  const fragment=new T.Group(),local=new T.Group(),meshes=[],center=piece.bounds.getCenter(new T.Vector3());
  fragment.add(local);group.add(fragment);local.position.copy(center).negate();
  for(const {o,matrix,attrs,eps,faces} of piece.parts){
   const geometry=fractureGeometry(T,faces,attrs,eps);if(!geometry)continue;
   const mesh=new T.Mesh(geometry,o.material);mesh.matrixAutoUpdate=false;mesh.matrix.copy(matrix);mesh.frustumCulled=false;local.add(mesh);meshes.push({mesh,batch:{o}});
  }
  if(!meshes.length){fragment.removeFromParent();continue;}
  const half=piece.bounds.getSize(new T.Vector3()).toArray().map(v=>v/2),radius=Math.max(1e-5,Math.min(...half.filter(v=>v>1e-8)));
  fragments.push({fragment,center,radius,direction:center.clone().sub(origin).divideScalar(extent).toArray(),meshes});
 }
 if(fragments.length<2){group.traverse(x=>{if(x.isMesh)x.geometry.dispose();});return null;}
 group.visible=false;pivot.add(group);return fragmentEffect(T,group,fragments,target,attempts);
}
function clearMeshShatter(n){if(n.shatterCache?.effect)n.shatterCache.effect.dispose();if(n.loaded&&n.shatterCache)n.loaded.model.visible=n.shatterCache.originalVisible;n.shatterCache=null;}
function updateMeshShatter(n,row){
 const p=row.shatter,t=row.shatterTime||0;
 if(!p){clearMeshShatter(n);return 1;}
 const signature=JSON.stringify([p.count,p.seed,p.glyphMode??0,row.geometryKey,row.captionKey]);
 if(n.shatterCache?.signature!==signature){clearMeshShatter(n);n.shatterCache={signature,originalVisible:n.loaded.model.visible,effect:p.glyphMode===1?(row.kind==="caption3d"?buildGlyphShatter(n.loaded.T,n.pivot,n.loaded.model,row.caption):null):buildMeshShatter(n.loaded.T,n.pivot,n.loaded.model,p.count,p.seed)};if(!n.shatterCache.effect)return 1;}
 const cache=n.shatterCache;if(!cache.effect)return 1;
 const pose=meshShatterPose(p,t,[0,0,0],0);
 cache.effect.group.visible=pose.active&&pose.opacity>0;n.loaded.model.visible=cache.originalVisible&&!pose.active;
 return pose.active?cache.effect.update(p,t):1;
}

// Exact-state history: do not reuse pixels across a changed pass signature.
const VOLUME_HISTORY_LIMIT=4;
function volumeCameraIndependentKey(row){
 const key=JSON.parse(row.key),v=key[0],{position,rotation,z,...projection}=v.camera;
 key[0]={...v,camera:projection};
 return [row.id,row.node.serial,key];
}
function volumeHistoryPlan(mode,match,count){
 const active=mode==="progressive"||mode==="fixed";
 const previous=active&&match&&Number.isInteger(count)&&count>=0&&count<=VOLUME_HISTORY_LIMIT?count:0;
 const end=active?(mode==="fixed"?VOLUME_HISTORY_LIMIT:Math.min(VOLUME_HISTORY_LIMIT,previous+1)):1;
 return {previous,end,more:active&&end<VOLUME_HISTORY_LIMIT};
}
function volumeHistoryWeights(count){return count===0?[0,1]:[count/(count+1),1/(count+1)];}
// Average premultiplied color and alpha using a distinct scratch surface.
function accumulateVolumeFrame(canvas,scratch,source,count){
 const w=source.width,h=source.height;
 if(!count){canvas.width=w;canvas.height=h;}
 else if(canvas.width!==w||canvas.height!==h)throw Error("体積光履歴の解像度が変化しました。");
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("体積光履歴を初期化できません。");
 if(!count){ctx.drawImage(source,0,0);return;}
 scratch.width=w;scratch.height=h;
 const temp=scratch.getContext("2d");if(!temp)throw Error("体積光履歴の作業面を初期化できません。");
 temp.drawImage(canvas,0,0);
 const [oldWeight,newWeight]=volumeHistoryWeights(count);
 ctx.save();
 try{
  ctx.clearRect(0,0,w,h);ctx.globalCompositeOperation="lighter";
  ctx.globalAlpha=oldWeight;ctx.drawImage(scratch,0,0);
  ctx.globalAlpha=newWeight;ctx.drawImage(source,0,0);
 }finally{ctx.restore();}
}
// Group only adjacent, isolated full-frame uniform material passes. Scope
// identity, not just matching camera settings, is required.
function sharedMaterialBloomPlan(pass){
 const r=pass[0],p=r.postEffects?.bloom??r.postEffects?.modelBloom;
 const uniform=["image","video","caption","caption3d","canvas"].includes(r.kind)&&r.postEffects?.bloom?.radiance>0;
 const glb=(!r.kind||r.kind==="model")&&r.postEffects?.modelBloom?.exposure>1;
 return pass.length===1&&r.bloomGroupScope!=null&&Number.isInteger(r.order)&&r.order>0&&r.order<1000&&r.opacity===1&&
  (uniform||glb)&&p.gain>0&&!r.glint&&!r.motionTrail&&!r.dofBlur&&!r.distanceFog&&!r.shadowIds?.length&&!r.shadowScope?.length&&
  !r.postEffects.attached&&!r.postEffects.glint&&r.postEffects.mask==null?p:null;
}
function sharedUniformBloomGroups(passes){
 const groups=[];let run=[],key=null;
 const flush=()=>{if(run.length>1)groups.push(run);run=[];key=null;};
 for(const pass of [...passes].sort((a,b)=>a[0].order-b[0].order)){
  const r=pass[0],p=sharedMaterialBloomPlan(pass);
  if(!p){flush();continue;}
  const next=JSON.stringify([r.bloomGroupScope,r.camera,r.v.width,r.v.height,p.radius,p.gain]);
  if(run.length&&(next!==key||r.order!==run.at(-1).order+1||!sameDepthScope(r,run.at(-1))||run.length===4))flush();
  key=next;run.push(r);
 }
 flush();return groups;
}
// Keep the original material-only groups intact. A first mixed group is
// one independent material followed immediately by up to three billboards.
function sharedMixedBloomGroups(passes,particles,reserved=new Set()){
 const byOrder=new Map(),occupied=new Set(passes.flatMap(pass=>pass.map(r=>r.order))),groups=[];
 for(const p of particles){
  if(byOrder.has(p.order))byOrder.set(p.order,null);
  else byOrder.set(p.order,p);
 }
 for(const pass of passes){
  const r=pass[0],plan=sharedMaterialBloomPlan(pass);
  if(!plan||reserved.has(r.id)||byOrder.has(r.order))continue;
  const items=[];
  for(let n=1;n<=3;n++){
   const order=r.order+n,p=byOrder.get(order);
   if(occupied.has(order)||!p||p.scope!==r.bloomGroupScope||!sameDepthScope(p,r)||!(p.plan?.exposure>1)||
      p.plan.radius!==plan.radius||p.plan.gain!==plan.gain||p.source?.width!==r.v.width||p.source?.height!==r.v.height)break;
   items.push(p);
  }
  if(items.length)groups.push({row:r,plan,particles:items});
 }
 return groups;
}
function timelineRenderer({host,onChange,onError}){
 const worldReflectionRenderers=new WeakSet();
 const nodes=new Map(),loading=new Set();
 // Keep a small, bounded set of recently hidden 3D captions. Geometry and
 // materials survive a short seek, but inactive canvases release their pixels.
 const MAX_INACTIVE_CAPTIONS=3,MAX_INACTIVE_VERTICES=120000;
 const planeStyle="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
 let renderer=null,scene=null,directKey=null,pending=0,revision=0,serial=0,frameSerial=0,pickRows=[],pickPasses=[],pickWidth=0,pickHeight=0;
 let previewGrassQuality=1,previewTick=0,previewAverage=0,previewAdjusted=0;
 let volumeScratch=null,emissionScratch=null,refineRequest=null,refining=false,refineBudget=0,singleCapture=null,opaqueGroupCapture=null;
 function cancelVolumeRefine(){if(refineRequest!==null){cancelAnimationFrame(refineRequest);refineRequest=null;}refineBudget=0;}
 function remove(id,node){clearMeshShatter(node);nodes.delete(id);if(node.extraLights)root.TokieRendererLighting.clearLights(node.extraLights);node.pbrMaterial?.dispose();node.solidGeometry?.dispose();node.solidSide?.dispose();node.loaded?.dispose();node.canvas.width=node.canvas.height=1;node.canvas.remove();if(node.postCanvas){node.postCanvas.width=node.postCanvas.height=1;node.postCanvas.remove();}}
 function pruneInactive(keep){
  const inactive=[...nodes.values()].filter(n=>n.inactive&&!keep.has(n.id)).sort((a,b)=>a.inactiveAt-b.inactiveAt);
  let vertices=inactive.reduce((sum,n)=>sum+(n.loaded?.model?.geometry?.attributes?.position?.count||0),0);
  while(inactive.length>MAX_INACTIVE_CAPTIONS||vertices>MAX_INACTIVE_VERTICES){
   const n=inactive.shift();vertices-=n.loaded?.model?.geometry?.attributes?.position?.count||0;remove(n.id,n);
  }
 }
 function clear(){
  singleCapture=null;opaqueGroupCapture=null;
  cancelVolumeRefine();if(volumeScratch){volumeScratch.width=volumeScratch.height=1;volumeScratch=null;}
  if(emissionScratch){emissionScratch.width=emissionScratch.height=1;emissionScratch=null;}
  revision++;
  for(const [id,n] of nodes)remove(id,n);
  renderer?.dispose();renderer=null;scene=null;directKey=null;
  pickRows=[];pickPasses=[];pickWidth=pickHeight=0;
 }
 function invalidateSurface(){
  singleCapture=null;opaqueGroupCapture=null;
  cancelVolumeRefine();
  directKey=null;
  renderer.canvas.hidden=true;
  for(const n of nodes.values()){n.key=null;n.videoPresented=false;}
  onChange();
 }
 async function loadWorldTerrain(settings){
  const T=await import("three"),world=root.TokieWorldTerrain,p=world.settings(settings),cache=new Map();
  // Keep the item origin near ground level on geographic scales. The terrain
  // remains in sea-level coordinates for sampling and the reflection plane.
  const geographicScale=(p.worldTectonics?p.worldPlateSize:p.worldScale)>10000;
  const seaOffset=geographicScale?Math.max(0,world.surface(0,0,p).height-200):0;
  const geometry=new T.BufferGeometry(),material=new T.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0});
  const model=new T.Mesh(geometry,material),eye={value:new T.Vector2()},radius={value:p.worldRadius*100},offset={value:new T.Vector2()},clock={value:0},haze={value:new T.Color(p.worldHazeColor)};
  const contactGeometry=new T.BufferGeometry(),contactMaterial=new T.MeshBasicMaterial({
   color:0x172015,vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  });
  const contactMesh=new T.Mesh(contactGeometry,contactMaterial);
  contactMesh.userData.tokieContactDecal=true;contactMesh.renderOrder=1;model.add(contactMesh);
  const reflectionMatrix={value:new T.Matrix4()},reflectionMap={value:null},reflectionPass={value:0},reflectionReady={value:0};
  const oceanA={value:new T.Vector4(p.worldWave,p.worldWind,p.worldChaos,p.worldRipple).multiplyScalar(.01)};
  const oceanB={value:new T.Vector4(p.worldDepth,p.worldClarity,p.worldFoam,p.worldRoughness).multiplyScalar(.01)};
  const environment={value:new T.Vector4(15,0,0,0.7)};
  const skyHorizon={value:new T.Color(p.worldHazeColor)},skyZenith={value:new T.Color(p.worldHazeColor)},skyEnabled={value:0};
  const sunDirection={value:new T.Vector3()},sunRadiance={value:new T.Vector3()};
  const wind={value:new T.Vector2(0,-1)};
  const foliageDepth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}),foliageDistance=new T.MeshDistanceMaterial();
  const sandDetail={value:new T.Vector4(p.worldSandDetail?["auto","desert","beach","red","black"].indexOf(p.worldSandKind):-1,
   p.worldSandRipple/100,p.worldSandGrain/100,p.worldSandMoist/100)};
  const turfDetail={value:p.worldGrass?1:0};
  const grassRootColor={value:new T.Color(p.worldGrassRootColor)},grassTipColor={value:new T.Color(p.worldGrassTipColor)},
   grassDryColor={value:new T.Color(p.worldGrassDryColor)},grassVariation={value:p.worldGrassVariation/100},grassSeason={value:0};
  const grassUniforms={grassRootColor,grassTipColor,grassDryColor,grassVariation,grassSeason};
  // Shared, timeline-driven gusts travel across the landscape in world space.
  const windWaveGLSL=`float landscapeGust(vec2 p,vec2 dir,float t){
   float along=dot(p,dir),across=dot(p,vec2(-dir.y,dir.x));
   float broad=0.5+0.5*sin(along*0.0009+sin(across*0.0006)-t*0.65);
   float ripple=0.5+0.5*sin(along*0.0087+across*0.003-t*2.1);
   return mix(ripple,broad,0.58);
  }`;
  function leafTransmission(source,mask){
   const chunk=T.ShaderChunk.lights_fragment_begin.replaceAll("RE_Direct( directLight,",
    `reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb *
     (0.22 * (${mask}) * max(0.0,dot(-geometryNormal,directLight.direction)) *
      (0.35+0.65*pow(max(0.0,dot(-geometryViewDir,directLight.direction)),2.0)) / 3.14159265);
     RE_Direct( directLight,`);
   return source.replace("#include <lights_fragment_begin>",chunk);
  }
  // Shadow maps use the same canopy displacement as the visible terrain.
  for(const depth of [foliageDepth,foliageDistance])depth.onBeforeCompile=shader=>{
   shader.uniforms.worldWind=wind;shader.uniforms.worldOffset=offset;shader.uniforms.worldTime=clock;
   shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nattribute float foliage; uniform vec2 worldWind,worldOffset; uniform float worldTime; "+windWaveGLSL)
    .replace("#include <begin_vertex>",`#include <begin_vertex>
     vec2 dir=vec2(cos(worldWind.x),sin(worldWind.x));
     float gust=landscapeGust(position.xz+mod(worldOffset,819200.0),dir,worldTime);
     transformed.xz+=dir*foliage*(worldWind.y<0.0?0.35:worldWind.y)*(2.0+gust*10.0);`);
  };
  model.customDepthMaterial=foliageDepth;model.customDistanceMaterial=foliageDistance;
  const grassColorGLSL=`uniform vec3 grassRootColor,grassTipColor,grassDryColor;
   uniform float grassVariation,grassSeason;
   vec3 grassColor(float tip,float dry,float shade){
    vec3 green=mix(grassRootColor,grassTipColor,tip);
    vec3 straw=mix(grassDryColor*0.15,grassDryColor,tip);
    float amount=clamp(dry*tip,0.0,1.0);
    amount=mix(amount,1.0,grassSeason*tip);
    return mix(green,straw,amount)*mix(1.0,shade,grassVariation);
   }`;
  let grassModel=null,grassCell="",grassMid=null,grassMidCell="";
  const grassLod=root.TokieGroundCover.lodFor(p.worldGrassDetailScale),instancedGrass=!!p.worldGrassCount||p.worldGrassDetailScale>1;
  const grassTime={value:0},grassWind={value:new T.Vector3()},grassEye={value:new T.Vector2()},grassOffset={value:new T.Vector2()};
  if(p.worldGrass){
   const grassMaterial=new T.MeshStandardMaterial({roughness:1,side:T.DoubleSide});
   grassMaterial.onBeforeCompile=shader=>{
    shader.uniforms.grassTime=grassTime;shader.uniforms.grassWind=grassWind;shader.uniforms.grassEye=grassEye;shader.uniforms.grassOffset=grassOffset;shader.uniforms.grassRadius=radius;
    Object.assign(shader.uniforms,grassUniforms);
    if(instancedGrass){
     shader.vertexShader=shader.vertexShader.replace("#include <common>",`#include <common>
      attribute vec3 grassRoot; attribute vec4 grassShape; varying vec3 grassTint;
      uniform float grassTime,grassRadius; uniform vec3 grassWind; uniform vec2 grassEye,grassOffset;
      ${grassColorGLSL}
      ${windWaveGLSL}`)
      .replace("#include <beginnormal_vertex>",`#include <beginnormal_vertex>
       objectNormal=normalize(vec3(cos(grassShape.x)*0.35,0.8,sin(grassShape.x)*0.35));`)
      .replace("#include <begin_vertex>",`#include <begin_vertex>
       float a=grassShape.x, h=grassShape.y, tip=position.y;
       vec2 dir=vec2(cos(a),sin(a)),side=vec2(-dir.y,dir.x);
       float fade=sqrt(1.0-smoothstep(min(${grassLod.nearStart.toFixed(1)},grassRadius*0.80),min(${grassLod.nearEnd.toFixed(1)},grassRadius*0.97),length(grassRoot.xz-grassEye)));
       vec2 anchor=grassRoot.xz+mod(grassOffset,819200.0);
       float gust=landscapeGust(anchor,grassWind.xy,grassTime);
       vec2 bend=dir*h*0.22+grassWind.xy*grassWind.z*h*(0.12+0.48*gust);
       transformed=grassRoot+vec3(side.x*position.x*grassShape.z*fade,tip*h*fade,side.y*position.x*grassShape.z*fade);
       transformed.xz+=bend*tip*tip*fade;
       grassTint=grassColor(tip,grassShape.w,0.83+0.17*cos(a));`);
     shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec3 grassTint;")
      .replace("#include <color_fragment>","#include <color_fragment>\ndiffuseColor.rgb*=grassTint;")
      .replace("#include <normal_fragment_begin>","#include <normal_fragment_begin>\nnormal *= faceDirection;");
     shader.fragmentShader=leafTransmission(shader.fragmentShader,"1.0");
     return;
    }
    shader.vertexShader=shader.vertexShader.replace("#include <common>",`#include <common>
     attribute vec2 grassShape,grassTone; varying vec3 grassTint;
     uniform float grassTime,grassRadius; uniform vec3 grassWind; uniform vec2 grassEye,grassOffset;
     ${grassColorGLSL}
     ${windWaveGLSL}`)
     .replace("#include <begin_vertex>",`#include <begin_vertex>
      float fade=1.0-smoothstep(min(${grassLod.nearStart.toFixed(1)},grassRadius*0.80),min(${grassLod.nearEnd.toFixed(1)},grassRadius*0.97),length(position.xz-grassEye));
      vec2 anchor=position.xz+mod(grassOffset,819200.0);
      float gust=landscapeGust(anchor,grassWind.xy,grassTime);
      transformed.y-=grassShape.y*(1.0-fade);
      transformed.xz+=grassWind.xy*grassWind.z*grassShape.x*grassShape.x*(0.12+0.48*gust)*grassShape.y*fade;
      grassTint=grassColor(grassShape.x,grassTone.x,grassTone.y);`);
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec3 grassTint;")
     .replace("#include <color_fragment>","#include <color_fragment>\ndiffuseColor.rgb*=grassTint;")
     .replace("#include <normal_fragment_begin>","#include <normal_fragment_begin>\nnormal *= faceDirection;");
    shader.fragmentShader=leafTransmission(shader.fragmentShader,"1.0");
   };
   grassModel=new T.Mesh(new T.BufferGeometry(),grassMaterial);grassModel.receiveShadow=true;
   grassModel.userData.tokieNoShadowCast=true;
   if(instancedGrass)grassModel.frustumCulled=false;
   model.add(grassModel);
   const midMaterial=new T.MeshStandardMaterial({roughness:1,side:T.DoubleSide});
   midMaterial.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,grassUniforms);
    shader.uniforms.grassTime=grassTime;shader.uniforms.grassWind=grassWind;
    shader.uniforms.grassEye=grassEye;shader.uniforms.grassOffset=grassOffset;shader.uniforms.grassRadius=radius;
    shader.vertexShader=shader.vertexShader.replace("#include <common>",`#include <common>
     attribute vec3 grassRoot; attribute vec4 grassShape; attribute vec2 grassBladeWidth; varying vec3 grassTint;
     uniform float grassTime,grassRadius; uniform vec3 grassWind; uniform vec2 grassEye,grassOffset;
     ${grassColorGLSL}
     ${windWaveGLSL}`)
     .replace("#include <beginnormal_vertex>",`#include <beginnormal_vertex>
      objectNormal=normalize(vec3(cos(grassShape.x)*0.35,0.8,sin(grassShape.x)*0.35));`)
     .replace("#include <begin_vertex>",`#include <begin_vertex>
      float a=grassShape.x, tip=position.y, dist=length(grassRoot.xz-grassEye);
      float fade=sqrt(smoothstep(${grassLod.midStart.toFixed(1)},${grassLod.midFull.toFixed(1)},dist)*(1.0-smoothstep(min(${grassLod.midFade.toFixed(1)},grassRadius*0.80),min(${grassLod.midEnd.toFixed(1)},grassRadius*0.97),dist)));
      mat2 turn=mat2(cos(a),sin(a),-sin(a),cos(a));
      vec2 anchor=grassRoot.xz+mod(grassOffset,819200.0);
      float gust=landscapeGust(anchor,grassWind.xy,grassTime);
      vec2 bend=grassWind.xy*grassWind.z*grassShape.y*(0.12+0.48*gust)*tip*tip;
      vec2 bladePosition=position.xz+grassBladeWidth*(${(p.worldGrassWidth/40*root.TokieGroundCover.coverageWidth(p.worldGrassCount)*14/root.TokieGroundCover.midGrid(p.worldGrassDetailScale)).toFixed(4)}-1.0);
      vec2 xz=turn*bladePosition*grassShape.z*fade+bend*fade;
      transformed=grassRoot+vec3(xz.x,tip*grassShape.y*fade,xz.y);
      grassTint=grassColor(tip,grassShape.w,${instancedGrass?"0.83+0.17*cos(a)":"0.9+0.15*cos(a)"});`);
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec3 grassTint;")
     .replace("#include <color_fragment>","#include <color_fragment>\ndiffuseColor.rgb*=grassTint;")
     .replace("#include <normal_fragment_begin>","#include <normal_fragment_begin>\nnormal *= faceDirection;");
    shader.fragmentShader=leafTransmission(shader.fragmentShader,"1.0");
   };
   grassMid=new T.Mesh(new T.BufferGeometry(),midMaterial);grassMid.frustumCulled=false;grassMid.receiveShadow=true;model.add(grassMid);
   grassMid.userData.tokieNoShadowCast=true;
  }
  let reflectionTarget=null,mirrorCamera=null;
  material.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,grassUniforms);
   shader.uniforms.worldEye=eye;shader.uniforms.worldRadius=radius;shader.uniforms.worldOffset=offset;shader.uniforms.worldTime=clock;shader.uniforms.worldHaze=haze;
   shader.uniforms.worldSkyHorizon=skyHorizon;shader.uniforms.worldSkyZenith=skyZenith;shader.uniforms.worldSkyEnabled=skyEnabled;
   shader.uniforms.worldSunDirection=sunDirection;shader.uniforms.worldSunRadiance=sunRadiance;
   shader.uniforms.worldReflectionMatrix=reflectionMatrix;shader.uniforms.worldReflectionMap=reflectionMap;
   shader.uniforms.worldReflectionPass=reflectionPass;shader.uniforms.worldReflectionReady=reflectionReady;
   shader.uniforms.worldOceanA=oceanA;shader.uniforms.worldOceanB=oceanB;shader.uniforms.worldEnvironment=environment;shader.uniforms.worldWind=wind;shader.uniforms.worldSandDetail=sandDetail;shader.uniforms.worldTurfDetail=turfDetail;
   shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nuniform mat4 worldReflectionMatrix; varying vec4 worldReflectUV; varying vec2 worldXZ; varying vec3 worldSlopeX,worldSlopeZ,worldUp; attribute float vegetation; attribute float terrainBed; varying float worldBed; varying float worldPlant; varying float worldY;")
    .replace("#include <begin_vertex>","#include <begin_vertex>\nworldXZ=position.xz; worldBed=terrainBed; worldPlant=vegetation; worldY=position.y*0.01; worldReflectUV=worldReflectionMatrix*modelMatrix*vec4(position,1.0); worldSlopeX=normalize(normalMatrix*vec3(1,0,0)); worldSlopeZ=normalize(normalMatrix*vec3(0,0,1)); worldUp=normalize(normalMatrix*vec3(0,1,0));");
   shader.vertexShader=shader.vertexShader.replace("attribute float vegetation;",
    "attribute float vegetation,foliage; varying float worldFoliage; uniform vec2 worldWind,worldOffset; uniform float worldTime; "+windWaveGLSL)
    .replace("worldXZ=position.xz;",`vec2 dir=vec2(cos(worldWind.x),sin(worldWind.x));
     float gust=landscapeGust(position.xz+mod(worldOffset,819200.0),dir,worldTime);
     float strength=worldWind.y<0.0?0.35:worldWind.y;
     transformed.xz+=dir*foliage*strength*(2.0+gust*10.0);
     worldFoliage=foliage; worldXZ=transformed.xz;`)
    .replace("vec4(position,1.0);","vec4(transformed,1.0);");
   shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`#include <common>
    varying vec2 worldXZ; varying float worldBed; varying float worldPlant; varying float worldY; uniform vec2 worldEye; uniform vec2 worldOffset; uniform vec3 worldHaze;
    uniform vec3 worldSkyHorizon,worldSkyZenith; uniform float worldSkyEnabled;
    uniform vec3 worldSunDirection,worldSunRadiance;
    varying vec4 worldReflectUV; varying vec3 worldSlopeX,worldSlopeZ,worldUp; uniform sampler2D worldReflectionMap;
    uniform float worldReflectionPass; uniform float worldReflectionReady;
    uniform vec4 worldOceanA,worldOceanB,worldEnvironment,worldSandDetail; uniform vec2 worldWind; uniform float worldTurfDetail;
    uniform float worldRadius; uniform float worldTime;
    uniform vec3 grassRootColor,grassTipColor,grassDryColor; uniform float grassSeason;
    float earthHash(vec2 p){vec3 q=fract(p.xyx*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float earthNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
     return mix(mix(earthHash(i),earthHash(i+vec2(1,0)),f.x),
                mix(earthHash(i+vec2(0,1)),earthHash(i+vec2(1,1)),f.x),f.y);}
    float oceanNoise(vec2 p){
     mat2 rot=mat2(1.6,1.2,-1.2,1.6);
     return 0.57*earthNoise(p)+0.29*earthNoise(rot*p+17.3)+0.14*earthNoise(rot*rot*p-8.1);
    }
    // Independent swell and wind-wave bands. Return analytic slopes, height
    // and crest curvature; unresolved slope energy becomes surface roughness.
    vec4 worldOceanWaves(vec2 p,float footprint,out float unresolved){
     vec2 windDir=worldWind.y>=0.0?vec2(cos(worldWind.x),sin(worldWind.x)):vec2(1.0,0.0);
     float windSpeed=worldWind.y>=0.0?worldWind.y:worldOceanA.y;
     float heading=atan(windDir.y,windDir.x);
     vec2 slope=vec2(0.0);float height=0.0,crest=0.0;unresolved=0.0;
     for(int i=0;i<32;i++){
      float k=float(i),r=earthHash(vec2(k+3.0,19.0)),r2=earthHash(vec2(k+11.0,47.0));
      bool swell=i<16;
      float band=swell?k:k-16.0;
      float frequency=swell?0.25*pow(1.14,band+0.65*r):1.65*pow(1.19,band+0.65*r);
      float amplitude=swell?0.125*pow(0.88,band)*worldOceanA.x*1.8:
       0.024*pow(0.82,band)*worldOceanA.w*(0.35+0.65*windSpeed);
      // A second crossing swell and wider short-wave spread prevent parallel bands.
      float spread=(swell?0.95:1.55)*(0.35+0.65*worldOceanA.z);
      float angle=heading+(r*2.0-1.0)*spread+(swell&&i%4==0?(r2>0.5?1.1:-1.1):0.0);
      vec2 dir=vec2(cos(angle),sin(angle));
      float phase=dot(p,dir)*frequency-worldTime*sqrt(9.81*frequency)*(0.92+0.16*r)+r2*35.0;
      float s=sin(phase),c=cos(phase),chop=0.12;
      float visibility=1.0-smoothstep(0.45,2.2,footprint*frequency);
      float a=amplitude*visibility;
      height+=a*(s+chop*(s*s-0.5));
      slope+=dir*(a*frequency*c*(1.0+2.0*chop*s));
      if(swell)crest+=a*frequency*frequency*s;
      float slopeEnergy=amplitude*frequency;
      unresolved+=0.5*slopeEnergy*slopeEnergy*(1.0-visibility*visibility);
     }
     return vec4(slope,height,crest);
    }
   `)
    .replace("#include <color_fragment>",`#include <color_fragment>
     float worldWet=1.0-smoothstep(-0.001,0.001,worldBed);
     float worldWaterDepth=clamp(-worldBed*12.0,0.0,1.0);
     if(worldReflectionPass>0.5&&worldWet>0.5)discard;
     float worldDistance=length(worldXZ-worldEye);
     float edge=1.0-smoothstep(worldRadius*0.98,worldRadius,worldDistance);
     vec2 cell=floor((worldXZ+worldOffset)*0.2);
     float stipple=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
     if(edge<=stipple) discard;
     vec2 earthP=(worldXZ+mod(worldOffset,819200.0))*0.01;
     mat2 turn=mat2(0.8,0.6,-0.6,0.8);
     vec2 warped=earthP+vec2(earthNoise(earthP*0.07),earthNoise(earthP*0.07+31.0))*2.0;
     float earthGrain=earthNoise(warped*0.12)*0.35+earthNoise(turn*warped*0.65)*0.30
       +earthNoise(turn*turn*warped*3.1)*0.22+earthNoise(turn*warped*9.3)*0.13;
     float strata=sin(worldY*4.0+earthNoise(earthP*0.18)*5.0)*0.5+0.5;
     float leaf=earthNoise(earthP*2.6+worldY*vec2(1.7,2.3))*0.6+earthNoise(earthP*8.1+worldY*3.7)*0.4;
     if(worldPlant>0.8&&leaf<0.19)discard;
     float oceanFootprint=max(length(dFdx(earthP)),length(dFdy(earthP)));
     float oceanVariance=0.0;
     vec4 ocean=worldWet>0.01?worldOceanWaves(earthP,oceanFootprint,oceanVariance):vec4(0.0);
     float rock=1.0-smoothstep(0.0,0.035,diffuseColor.g-diffuseColor.r);
     float landDetail=mix(0.72+0.62*earthGrain,0.70+0.58*earthGrain+0.04*strata,rock);
     landDetail=mix(landDetail,0.58+0.83*leaf,worldPlant);
     diffuseColor.rgb*=mix(landDetail,1.0,worldWet);
     float dormant=worldEnvironment.y*(1.0-smoothstep(0.0,14.0,worldEnvironment.x))
       *smoothstep(0.01,0.06,diffuseColor.g-diffuseColor.r)*(1.0-worldWet);
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.16,0.14,0.075),dormant*0.55);
     // Wind-aligned sand ripples and grains on beaches, with seasonal snow at altitude.
     vec2 sandDir=vec2(cos(worldEnvironment.w),sin(worldEnvironment.w));
     float sandPhase=dot(earthP,sandDir)*25.0+earthNoise(earthP*1.7)*5.0;
     float sandRipple=pow(0.5+0.5*sin(sandPhase),2.5);
     float sandMask=(1.0-smoothstep(0.004,0.022,worldBed))*worldEnvironment.z*(1.0-worldWet)*(1.0-worldPlant);
     diffuseColor.rgb*=1.0+sandMask*(sandRipple-0.35)*0.18;
     float sandBump=sandMask*sandRipple*0.025;
     if(worldSandDetail.x>=0.0){
      float desert=smoothstep(0.015,0.12,diffuseColor.r-diffuseColor.g);
      sandMask=max(sandMask,desert*worldEnvironment.z*(1.0-worldWet)*(1.0-worldPlant));
      vec2 across=vec2(-sandDir.y,sandDir.x);
      float dune=pow(0.5+0.5*sin(dot(earthP,sandDir)*0.55+oceanNoise(earthP*0.18)*4.0
        +sin(dot(earthP,across)*0.25)*1.4),1.65);
      float phase=dot(earthP,sandDir)*25.0+oceanNoise(earthP*1.7)*5.0+sin(dot(earthP,across)*2.3)*0.8;
      float ripple=pow(0.5+0.5*sin(phase),2.5);
      float footprint=max(length(dFdx(earthP)),length(dFdy(earthP)));
      float fine=1.0-smoothstep(0.003,0.025,footprint);
      float grain=earthNoise(earthP*180.0)-0.5;
      vec3 sandColor=vec3(0.53,0.39,0.20);
      if(worldSandDetail.x==1.0)sandColor=vec3(0.55,0.33,0.13);
      if(worldSandDetail.x==2.0)sandColor=vec3(0.68,0.56,0.35);
      if(worldSandDetail.x==3.0)sandColor=vec3(0.43,0.16,0.055);
      if(worldSandDetail.x==4.0)sandColor=vec3(0.055,0.06,0.067);
      float wetSand=worldSandDetail.w;
      diffuseColor.rgb=mix(diffuseColor.rgb,sandColor*(1.0-wetSand*0.48)
        *(0.88+0.15*dune+worldSandDetail.y*(ripple-0.35)*0.22+grain*worldSandDetail.z*fine*0.3),sandMask);
      sandBump=sandMask*(dune*0.12+ripple*worldSandDetail.y*0.10+grain*worldSandDetail.z*fine*0.018);
     }
     float turfBump=0.0;
     if(worldTurfDetail>0.5){
      float turf=smoothstep(0.005,0.045,diffuseColor.g-diffuseColor.r)*(1.0-worldWet)*(1.0-worldPlant);
      float footprint=max(length(dFdx(earthP)),length(dFdy(earthP)));
      float fine=1.0-smoothstep(0.003,0.025,footprint);
      float tuftAA=1.0-smoothstep(0.025,0.18,footprint);
      // World-space undergrowth fills the gaps between the geometric blades.
      vec2 q=earthP+vec2(earthNoise(earthP*2.1),earthNoise(earthP*2.1+19.0))*0.08;
      float fiberA=earthNoise(vec2(q.x*55.0+q.y*16.0,q.y*12.0));
      float fiberB=earthNoise(vec2(q.x*18.0-q.y*43.0,q.y*9.0));
      float blades=mix(fiberA,fiberB,earthNoise(earthP*1.7));
      float tuft=earthNoise(q*3.8)*0.55+earthNoise(turn*q*8.2+13.0)*0.30
        +earthNoise(q*1.25-7.0)*0.15;
      float roots=smoothstep(0.20,0.80,tuft);
      float microShade=(blades-0.5)*fine;
      float tuftShade=(roots-0.5)*tuftAA;
      diffuseColor.rgb*=1.0+turf*(microShade*0.72+tuftShade*0.60);
      turfBump=turf*(fine*blades*0.045+tuftAA*roots*0.075);
      // Broad patches take over as individual blades become subpixel.
      float distTurf=worldDistance*0.01;
      float farTurf=smoothstep(45.0,100.0,distTurf)*(1.0-smoothstep(350.0,500.0,distTurf));
      float sward=1.0-smoothstep(350.0,500.0,distTurf);
      float patchTurf=earthNoise(warped*0.19)*0.65+earthNoise(turn*warped*0.62)*0.35;
      float patchAA=1.0-smoothstep(0.4,1.5,footprint*0.62);
      diffuseColor.rgb*=1.0+turf*farTurf*patchAA*(patchTurf-0.5)*0.38;
      diffuseColor.rgb*=1.0+turf*sward*(-0.10+patchAA*(patchTurf-0.5)*0.30);
      vec3 turfTint=mix(grassRootColor,grassTipColor,0.55);
      turfTint=mix(turfTint,grassDryColor,grassSeason*0.65);
      vec3 tintRatio=clamp(turfTint/vec3(0.0563,0.1683,0.0070),vec3(0.08),vec3(5.0));
      diffuseColor.rgb*=mix(vec3(1.0),tintRatio,turf*(0.50+0.25*sward));
      vec3 rootShade=mix(vec3(0.82,0.88,0.75),vec3(1.12,1.08,0.96),roots);
      diffuseColor.rgb*=mix(vec3(1.0),rootShade,turf*tuftAA);
      turfBump+=turf*sward*patchAA*patchTurf*0.05;
     }
     float snowLine=max(0.0,worldEnvironment.x*140.0);
     float seasonalSnow=worldEnvironment.y*(1.0-worldWet)*smoothstep(snowLine-15.0,snowLine+25.0,worldY)
       *(1.0-smoothstep(0.6,1.0,worldPlant));
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.78,0.84,0.89),seasonalSnow*0.85);
     vec3 oceanColor=mix(vec3(0.012,0.15,0.19),vec3(0.015,0.32,0.35),worldOceanB.y);
     float path=worldWaterDepth*(0.35+worldOceanB.x*12.0);
     vec3 transmission=exp(-vec3(0.48,0.14,0.065)*(1.6-worldOceanB.y)*path);
     vec2 causticP=earthP*2.0+vec2(worldTime*0.07,-worldTime*0.09);
     causticP+=2.0*vec2(earthNoise(causticP*0.37+11.0),earthNoise(causticP*0.41-19.0));
     float caustic=pow(max(0.0,1.0-abs(2.0*oceanNoise(causticP)-1.0)),12.0)
       *(1.0-smoothstep(0.15,0.7,oceanFootprint*2.0));
     vec3 floorColor=vec3(0.42,0.36,0.23)*(0.75+caustic*0.35);
     vec3 waterColor=floorColor*transmission+oceanColor*(1.0-transmission);
     float foam=smoothstep(0.15,0.7,ocean.w)*smoothstep(0.08,0.28,ocean.z)
       *smoothstep(0.32,0.68,earthNoise(earthP*2.0+worldTime*0.1))*worldOceanB.z;
     waterColor=mix(waterColor,vec3(0.87,0.95,0.96),foam);
     diffuseColor.rgb=mix(diffuseColor.rgb,waterColor,worldWet);
     float earthBump=mix(earthGrain*0.16,leaf*0.20,worldPlant)+sandBump+turfBump;
    `)
    .replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
     float waterRoughness=0.08+worldOceanB.w*0.27+worldOceanA.y*0.04;
     waterRoughness=pow(min(1.0,pow(waterRoughness,4.0)+oceanVariance),0.25);
     roughnessFactor=mix(roughnessFactor,waterRoughness,worldWet);`)
    .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
     vec3 qx=normalize(dFdx(-vViewPosition)),qy=normalize(dFdy(-vViewPosition));
     vec3 rx=cross(qy,normal),ry=cross(normal,qx);float det=dot(qx,rx);
     normal=normalize(abs(det)*normal-sign(det)*(dFdx(earthBump)*rx+dFdy(earthBump)*ry));
     vec3 waterNormal=normalize(worldUp-worldSlopeX*ocean.x-worldSlopeZ*ocean.y);
     normal=normalize(mix(normal,waterNormal,worldWet));
    `)
    .replace("#include <opaque_fragment>",`
     if(worldWet>0.01&&(worldReflectionReady>0.5||worldSkyEnabled>0.5)&&worldReflectionPass<0.5){
      vec2 uv=worldReflectUV.xy/worldReflectUV.w;
      // Use the same perturbed water normal for reflections and highlights.
      vec2 ripple=(normal-nonPerturbedNormal).xy*0.018;
      uv+=ripple*worldOceanA.w;
      vec4 reflected=vec4(0.0);
      if(worldReflectionReady>0.5)reflected=texture2D(worldReflectionMap,clamp(uv,vec2(0.001),vec2(0.999)));
      float valid=step(0.0,uv.x)*step(uv.x,1.0)*step(0.0,uv.y)*step(uv.y,1.0)*step(0.0,worldReflectUV.w);
      vec3 skyReflection=mix(worldHaze,vec3(0.12,0.32,0.62),0.42);
      if(worldSkyEnabled>0.5){
       vec3 reflectedRay=normalize((vec4(reflect(-normalize(vViewPosition),normal),0.0)*viewMatrix).xyz);
       skyReflection=mix(worldSkyHorizon,worldSkyZenith,smoothstep(0.0,0.8,max(0.0,reflectedRay.y)));
       // The sun is sampled in the same reflected direction as the water normal.
       // Widen its footprint as unresolved waves move into the roughness term.
       float alignment=max(0.0,dot(reflectedRay,worldSunDirection));
       float sigma=max(0.006,2.0*roughnessFactor*roughnessFactor);
       float sunLobe=exp(-(1.0-alignment)/(sigma*sigma));
       skyReflection+=worldSunRadiance*(6.0*sunLobe+0.10*pow(alignment,32.0));
      }
      vec3 reflection=mix(skyReflection,reflected.rgb,reflected.a*valid);
      float fresnel=0.035+0.965*pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),5.0);
      outgoingLight=mix(outgoingLight,reflection,worldWet*fresnel);
     }
     outgoingLight=mix(outgoingLight,worldHaze,smoothstep(worldRadius*0.72,worldRadius*0.98,worldDistance));
     #include <opaque_fragment>`);
   shader.fragmentShader=leafTransmission(shader.fragmentShader.replace("#include <common>","#include <common>\nvarying float worldFoliage;"),"worldFoliage");
  };
  material.customProgramCacheKey=()=>"tokie-world-terrain-8";
  // Render the reflected scene across the local sea-level plane. Water is
  // discarded in that pass, preventing recursive reflections and feedback.
  if(p.worldReflections)model.onBeforeRender=(gl,scene,camera)=>{
   if(worldReflectionRenderers.has(gl)||scene.overrideMaterial||!camera?.isCamera||!hasWater)return;
   const planePoint=new T.Vector3().setFromMatrixPosition(model.matrixWorld);
   const planeNormal=new T.Vector3(0,1,0).applyNormalMatrix(new T.Matrix3().getNormalMatrix(model.matrixWorld)).normalize();
   const eyePosition=new T.Vector3().setFromMatrixPosition(camera.matrixWorld);
   if(eyePosition.clone().sub(planePoint).dot(planeNormal)<=0){reflectionReady.value=0;return;}
   const size=gl.getDrawingBufferSize(new T.Vector2()),ratio=Math.min(.5,1024/Math.max(size.x,size.y));
   const rw=Math.max(1,Math.round(size.x*ratio)),rh=Math.max(1,Math.round(size.y*ratio));
   if(!reflectionTarget)reflectionTarget=new T.WebGLRenderTarget(rw,rh,{depthBuffer:true});
   else if(reflectionTarget.width!==rw||reflectionTarget.height!==rh)reflectionTarget.setSize(rw,rh);
   if(!mirrorCamera||mirrorCamera.type!==camera.type)mirrorCamera=camera.clone();
   const rotationMatrix=new T.Matrix4().extractRotation(camera.matrixWorld);
   const look=new T.Vector3(0,0,-1).applyMatrix4(rotationMatrix).add(eyePosition);
   const mirrorPoint=q=>q.sub(planePoint).reflect(planeNormal).add(planePoint);
   mirrorCamera.position.copy(mirrorPoint(eyePosition.clone()));
   mirrorCamera.up.set(0,1,0).applyMatrix4(rotationMatrix).reflect(planeNormal);
   mirrorCamera.lookAt(mirrorPoint(look));mirrorCamera.updateMatrixWorld(true);
   mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
   reflectionMatrix.value.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1)
    .multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse);
   const clip=new T.Plane().setFromNormalAndCoplanarPoint(planeNormal,planePoint).applyMatrix4(mirrorCamera.matrixWorldInverse);
   const cp=new T.Vector4(clip.normal.x,clip.normal.y,clip.normal.z,clip.constant);
   const q=new T.Vector4(Math.sign(cp.x)||1,Math.sign(cp.y)||1,1,1).applyMatrix4(mirrorCamera.projectionMatrix.clone().invert());
   const dot=cp.dot(q);if(Math.abs(dot)<1e-8){reflectionReady.value=0;return;}
   cp.multiplyScalar(2/dot);
   const e=mirrorCamera.projectionMatrix.elements;
   e[2]=cp.x-e[3];e[6]=cp.y-e[7];e[10]=cp.z-e[11];e[14]=cp.w-e[15];
   mirrorCamera.projectionMatrixInverse.copy(mirrorCamera.projectionMatrix).invert();
   const target=gl.getRenderTarget(),face=gl.getActiveCubeFace(),mip=gl.getActiveMipmapLevel();
   const viewport=gl.getViewport(new T.Vector4()),scissor=gl.getScissor(new T.Vector4()),scissorTest=gl.getScissorTest();
   const xr=gl.xr.enabled,autoShadow=gl.shadowMap.autoUpdate,autoClear=gl.autoClear;
   worldReflectionRenderers.add(gl);reflectionPass.value=1;reflectionMap.value=null;reflectionReady.value=0;
   try{
    gl.xr.enabled=false;gl.shadowMap.autoUpdate=false;gl.autoClear=true;
    gl.setRenderTarget(reflectionTarget);gl.clear();gl.render(scene,mirrorCamera);
    reflectionMap.value=reflectionTarget.texture;reflectionReady.value=1;
   }finally{
    gl.setRenderTarget(target,face,mip);gl.setViewport(viewport);gl.setScissor(scissor);gl.setScissorTest(scissorTest);
    gl.xr.enabled=xr;gl.shadowMap.autoUpdate=autoShadow;gl.autoClear=autoClear;
    reflectionPass.value=0;worldReflectionRenderers.delete(gl);
   }
  };
  // V6.8 is shared by all nearby broadleaf trees. Lightweight tile trees
  // remain available at distance and for boreal biomes.
  let treeModel=null,treeGeometry=null,treeMaterial=null,treeDepth=null,treeDistance=null;
  let worldData=null,treeSelection="";
  function ensureTreeModel(){
   if(treeModel)return;
   const generated=root.TokieTreeV68.generate(),vertices=generated.vertices;
   let top=0;for(let i=1;i<vertices.length;i+=13)top=Math.max(top,vertices[i]);
   top=Math.max(1,top);
   const buffer=new T.InterleavedBuffer(vertices,13);
   treeGeometry=new T.BufferGeometry();
   treeGeometry.setAttribute("position",new T.InterleavedBufferAttribute(buffer,3,0));
   treeGeometry.setAttribute("normal",new T.InterleavedBufferAttribute(buffer,3,3));
   treeGeometry.setAttribute("treeMeta",new T.InterleavedBufferAttribute(buffer,4,6));
   treeMaterial=new T.MeshStandardMaterial({roughness:.9,side:T.DoubleSide});
   treeDepth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
   treeDistance=new T.MeshDistanceMaterial({side:T.DoubleSide});
   const treeVertex=shader=>{
    shader.uniforms.worldWind=wind;shader.uniforms.worldOffset=offset;shader.uniforms.worldTime=clock;
    shader.vertexShader=shader.vertexShader.replace("#include <common>",`#include <common>
     attribute vec4 treeMeta; varying vec4 vTreeMeta;
     uniform vec2 worldWind,worldOffset; uniform float worldTime;
     ${windWaveGLSL}`)
     .replace("#include <begin_vertex>",`#include <begin_vertex>
      vec2 dir=vec2(cos(worldWind.x),sin(worldWind.x));
      vec4 ip=instanceMatrix*vec4(position,1.0);
      float gust=landscapeGust(ip.xz+mod(worldOffset,819200.0),dir,worldTime);
      vec3 worldDir=vec3(dir.x,0.0,dir.y);
      mat3 basis=mat3(instanceMatrix);
      vec3 localDir=normalize(vec3(dot(basis[0],worldDir),dot(basis[1],worldDir),dot(basis[2],worldDir)));
      float bend=pow(clamp(position.y/${top.toFixed(4)},0.0,1.0),2.0);
      transformed+=localDir*bend*(worldWind.y<0.0?0.35:worldWind.y)*(0.025+0.10*gust);
      vTreeMeta=treeMeta;`);
   };
   treeDepth.onBeforeCompile=treeVertex;treeDistance.onBeforeCompile=treeVertex;
   treeDepth.customProgramCacheKey=treeDistance.customProgramCacheKey=()=>"tokie-tree-v68-depth";
   treeMaterial.onBeforeCompile=shader=>{
    treeVertex(shader);shader.uniforms.treeHaze=haze;shader.uniforms.treeRadius=radius;
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`#include <common>
     varying vec4 vTreeMeta; uniform vec3 treeHaze; uniform float treeRadius;
     float barkHash(ivec2 cell,uint salt){
      uint n=uint(cell.x)*374761393u ^ uint(cell.y)*668265263u ^ salt*1274126177u;
      n=(n^(n>>13u))*1274126177u;return float(n^(n>>16u))/4294967296.0;
     }
     float barkNoise(vec2 p,int period,uint salt){
      ivec2 id=ivec2(floor(p));vec2 f=fract(p);f=f*f*(3.0-2.0*f);
      int x0=((id.x%period)+period)%period,x1=(x0+1)%period;
      return mix(mix(barkHash(ivec2(x0,id.y),salt),barkHash(ivec2(x1,id.y),salt),f.x),
       mix(barkHash(ivec2(x0,id.y+1),salt),barkHash(ivec2(x1,id.y+1),salt),f.x),f.y);
     }
     `)
     .replace("#include <color_fragment>",`#include <color_fragment>
      float barkRelief=0.0;
      vec3 bark=vec3(0.0);
      if(vTreeMeta.z<1.5){
       float u=vTreeMeta.x,v=vTreeMeta.y;
       float warp=(barkNoise(vec2(u*7.0,v*2.3),7,4u)-.5)*.055;
       float field=.76*barkNoise(vec2((u+warp)*27.0,v*4.8),27,11u)
                  +.24*barkNoise(vec2((u+warp)*53.0,v*11.0),53,12u);
       float ridge=smoothstep(.018,.15,abs(field-.48));
       float wear=smoothstep(.50,.82,barkNoise(vec2(u*17.0,v*7.5),17,13u))*.75;
       ridge=mix(ridge,1.0,wear);
       float flakeField=.65*barkNoise(vec2(u*73.0,v*29.0),73,14u)
                       +.35*barkNoise(vec2(u*137.0,v*61.0),137,15u);
       float flakes=smoothstep(.025,.19,abs(flakeField-.47));
       float grain=barkNoise(vec2(u*128.0,v*52.0),128,8u);
       barkRelief=ridge*.16+flakes*.10+grain*.045;
       float tone=clamp(ridge*.39+field*.16+flakes*.23+grain*.22,0.0,1.0);
       bark=mix(vec3(.036,.023,.016),vec3(.27,.205,.15),tone);
       bark*=mix(.72,1.06,ridge)*mix(.83,1.04,flakes);
      }
      vec3 leaf=mix(vec3(0.025,0.085,0.009),vec3(0.23,0.37,0.048),
       clamp(0.24+0.55*vTreeMeta.w+0.21*vTreeMeta.y,0.0,1.0));
      diffuseColor.rgb=mix(bark,leaf,step(1.5,vTreeMeta.z));`)
     .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
      if(vTreeMeta.z<1.5){
       vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);
       vec3 r1=cross(q1,normal),r2=cross(normal,q0);
       float det=dot(q0,r1);
       vec3 grad=sign(det)*(dFdx(barkRelief)*r1+dFdy(barkRelief)*r2);
       normal=normalize(abs(det)*normal-2.0*grad);
      }`)
     .replace("#include <opaque_fragment>",`outgoingLight=mix(outgoingLight,treeHaze,smoothstep(treeRadius*0.72,treeRadius*0.98,length(vViewPosition)));
      #include <opaque_fragment>`);
    shader.fragmentShader=leafTransmission(shader.fragmentShader,"step(1.5,vTreeMeta.z)");
   };
   treeMaterial.customProgramCacheKey=()=>"tokie-tree-v68-bark-5";
   treeModel=new T.InstancedMesh(treeGeometry,treeMaterial,1);
   treeModel.customDepthMaterial=treeDepth;treeModel.customDistanceMaterial=treeDistance;
   treeModel.frustumCulled=false;treeModel.visible=false;treeModel.count=0;
   treeModel.userData.treeHeight=top;model.add(treeModel);
  }
  const treeTransform=new T.Object3D();
  function updateTrees(){
   if(!p.worldTreeDetail||!worldData)return false;
   const selected=world.detailedTrees(worldData.trees,eye.value.x,eye.value.y,eyeWorld.y,p.worldTreeDetailDistance,p.worldRadius);
   const selection=selected.map(t=>t.first).sort((a,b)=>a-b).join(",");
   if(selection===treeSelection)return false;
   treeSelection=selection;
   if(selected.length){
    ensureTreeModel();
    if(selected.length>treeModel.instanceMatrix.count){
     const old=treeModel,capacity=2**Math.ceil(Math.log2(selected.length));
     treeModel=new T.InstancedMesh(treeGeometry,treeMaterial,capacity);
     treeModel.customDepthMaterial=treeDepth;treeModel.customDistanceMaterial=treeDistance;
     treeModel.frustumCulled=false;treeModel.userData.treeHeight=old.userData.treeHeight;
     model.remove(old);old.dispose();model.add(treeModel);
    }
    treeModel.count=selected.length;treeModel.visible=true;
    for(let i=0;i<selected.length;i++){
     const t=selected[i],size=t.height/treeModel.userData.treeHeight;
     treeTransform.position.set(t.x,t.y,t.z);treeTransform.rotation.set(0,t.seed*Math.PI*2,0);
     treeTransform.scale.set(size*(.9+.2*t.seed),size,size*(1.1-.2*t.seed));treeTransform.updateMatrix();
     treeModel.setMatrixAt(i,treeTransform.matrix);
    }
    treeModel.instanceMatrix.needsUpdate=true;
   }else if(treeModel){treeModel.count=0;treeModel.visible=false;}
   const ranges=selected.slice().sort((a,b)=>a.first-b.first),indices=worldData.indices;
   let result=indices;
   if(ranges.length){
    const length=indices.length-ranges.reduce((n,t)=>n+t.last-t.first,0);
    result=new Uint32Array(length);let src=0,dst=0;
    for(const t of ranges){result.set(indices.subarray(src,t.first),dst);dst+=t.first-src;src=t.last;}
    result.set(indices.subarray(src),dst);
   }
   geometry.dispose();geometry.setIndex(new T.BufferAttribute(result,1));
   return true;
  }
  let cell="",hasWater=false,appearanceKey="",lastSkyKey,grassFullCount=0,previewGrassQuality=1;
  const matrix=new T.Matrix4(),rotation=new T.Quaternion(),euler=new T.Euler(),scale=new T.Vector3(),position=new T.Vector3(),eyeWorld=new T.Vector3();
  function updateWorld(v,time=0,climate=null,appearance=p,grassQuality=1,sky=null){
   const next=[climate?.temperature??15,climate?.enabled?1:0,climate?.sand??0,climate?.wind??0.7];
   const nextWind=[climate?.wind??0,climate?.windSpeed==null?-1:Math.max(0,Math.min(1,climate.windSpeed/20))];
   const skyKey=JSON.stringify(sky),skyChanged=skyKey!==lastSkyKey;lastSkyKey=skyKey;
   if(skyChanged){
    const setSkyColor=(target,rgb)=>target.setRGB(...rgb.map(x=>x/255),T.SRGBColorSpace);
    skyEnabled.value=sky?1:0;
    if(sky){setSkyColor(skyHorizon.value,sky.horizon);setSkyColor(skyZenith.value,sky.zenith);haze.value.copy(skyHorizon.value);}
    else haze.value.set(p.worldHazeColor);
    if(sky?.sun){
     sunDirection.value.fromArray(sky.sun.direction);
     const col=new T.Color();setSkyColor(col,sky.sun.color);
     sunRadiance.value.set(col.r,col.g,col.b).multiplyScalar(sky.sun.strength);
    }else{sunDirection.value.set(0,0,0);sunRadiance.value.set(0,0,0);}
   }
   const timeChanged=skyChanged||clock.value!==time||next.some((x,i)=>environment.value.getComponent(i)!==x)||nextWind.some((x,i)=>wind.value.getComponent(i)!==x);
   clock.value=time;environment.value.set(...next);wind.value.set(...nextWind);
   if(grassModel){
    const nextAppearance=JSON.stringify([appearance.worldGrassRootColor,appearance.worldGrassTipColor,
     appearance.worldGrassDryColor,appearance.worldGrassVariation,appearance.worldGrassSeasonal,climate?.temperature,climate?.enabled]);
    var appearanceChanged=nextAppearance!==appearanceKey;appearanceKey=nextAppearance;
    grassRootColor.value.set(appearance.worldGrassRootColor);grassTipColor.value.set(appearance.worldGrassTipColor);
    grassDryColor.value.set(appearance.worldGrassDryColor);grassVariation.value=appearance.worldGrassVariation/100;
    const temp=climate?.temperature??15,cold=1-Math.max(0,Math.min(1,temp/14));
    const hot=Math.max(0,Math.min(1,(temp-32)/8))*.5;
    grassSeason.value=appearance.worldGrassSeasonal&&climate?.enabled?Math.max(cold*cold*(3-2*cold),hot):0;
   }
   position.set(...v.position);euler.set(...v.rotation,"ZYX");rotation.setFromEuler(euler);scale.setScalar(v.scale);
   matrix.compose(position,rotation,scale).invert();
   // The current camera is expressed in the same world coordinates as the item.
   eyeWorld.set(...v.camera.position).applyMatrix4(matrix);
   const plan=world.tilesFor(eyeWorld.x,eyeWorld.z,p),key=plan.cell.join(",");
   const size=world.tileSize(p),ox=plan.cell[0]*size,oz=plan.cell[1]*size;
   eye.value.set(eyeWorld.x-ox,eyeWorld.z-oz);offset.value.set(ox,oz);
   if(grassModel){
    grassTime.value=time;grassEye.value.copy(eye.value);grassOffset.value.copy(offset.value);
    const angle=next[3],strength=p.worldGrassWind/100*(nextWind[1]<0?1:nextWind[1]);
    grassWind.value.set(Math.cos(angle),Math.sin(angle),strength);
    const nearCell=800*p.worldGrassDetailScale,gx=Math.floor(eyeWorld.x/nearCell),gz=Math.floor(eyeWorld.z/nearCell),gkey=[gx,gz,ox,oz].join(",");
    if(gkey!==grassCell){
     const geo=grassModel.geometry;geo.dispose();
     if(instancedGrass){
      const g=root.TokieGroundCover.buildGrassInstances(world,p,(gx+.5)*nearCell,(gz+.5)*nearCell,[ox,oz]);
      const nextGeo=new T.InstancedBufferGeometry();
      nextGeo.setAttribute("position",new T.Float32BufferAttribute([-1,0,0, 1,0,0, -.55,.58,0, .55,.58,0, 0,1,0],3));
      nextGeo.setAttribute("normal",new T.Float32BufferAttribute([0,1,0, 0,1,0, 0,1,0, 0,1,0, 0,1,0],3));
      nextGeo.setAttribute("grassRoot",new T.InstancedBufferAttribute(g.roots,3));
      nextGeo.setAttribute("grassShape",new T.InstancedBufferAttribute(g.shapes,4));
      nextGeo.setIndex([0,1,2,1,3,2,2,3,4]);grassFullCount=g.count;nextGeo.instanceCount=g.count;grassModel.geometry=nextGeo;
     }else{
      const g=root.TokieGroundCover.buildGrass(world,p,(gx+.5)*800,(gz+.5)*800,[ox,oz]),nextGeo=new T.BufferGeometry();
      for(const [name,data,n] of [["position",g.positions,3],["normal",g.normals,3],["grassShape",g.tips,2],["grassTone",g.tones,2]])
       nextGeo.setAttribute(name,new T.Float32BufferAttribute(data,n));
      const indices=root.TokieGroundCover.interleaveBlades(g.indices);
      grassFullCount=indices.length;nextGeo.setIndex(indices);nextGeo.computeBoundingSphere();grassModel.geometry=nextGeo;
     }
     grassCell=gkey;
    }
    const midCell=grassLod.midCell,mx=Math.floor(eyeWorld.x/midCell),mz=Math.floor(eyeWorld.z/midCell),mkey=[mx,mz,ox,oz].join(",");
    if(mkey!==grassMidCell){
     const g=root.TokieGroundCover.buildGrassClumps(world,p,(mx+.5)*midCell,(mz+.5)*midCell,[ox,oz]);
     const geo=new T.InstancedBufferGeometry();
     // More, narrower blades keep the middle distance from looking like shrubs.
     const points=[],widths=[];
     for(let k=0;k<16;k++){
      const a=k*2.399963,dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx;
      const base=Math.sqrt((k+.5)/16)*.94,w=.018+(k%3)*.008;
      points.push(dx*base-sx*w,0,dz*base-sz*w,dx*base+sx*w,0,dz*base+sz*w,
       dx*base+.22,.72+(k%4)*.09,dz*base+.12);
      widths.push(-sx*w,-sz*w,sx*w,sz*w,0,0);
     }
     geo.setAttribute("position",new T.Float32BufferAttribute(points,3));
     geo.setAttribute("grassBladeWidth",new T.Float32BufferAttribute(widths,2));
     geo.setAttribute("normal",new T.Float32BufferAttribute(Array.from({length:points.length/3},()=>[0,1,0]).flat(),3));
     geo.setAttribute("grassRoot",new T.InstancedBufferAttribute(g.roots,3));
     geo.setAttribute("grassShape",new T.InstancedBufferAttribute(g.shapes,4));geo.instanceCount=g.count;
     grassMid.geometry.dispose();grassMid.geometry=geo;grassMidCell=mkey;
    }
   }
   const qualityChanged=previewGrassQuality!==grassQuality;previewGrassQuality=grassQuality;
   if(instancedGrass&&grassModel?.geometry.isInstancedBufferGeometry)
    grassModel.geometry.instanceCount=Math.floor(grassFullCount*grassQuality);
   else if(grassModel)grassModel.geometry.setDrawRange(0,Math.floor(grassFullCount*grassQuality/9)*9);
   if(key===cell){const treesChanged=updateTrees();return timeChanged||!!appearanceChanged||qualityChanged||treesChanged;}
   const data=world.build(eyeWorld.x,eyeWorld.z,p,cache);worldData=data;treeSelection=null;
   hasWater=data.wet.some(v=>v>.5);
   geometry.dispose();
   geometry.setAttribute("position",new T.BufferAttribute(data.positions,3));
   geometry.setAttribute("normal",new T.BufferAttribute(data.normals,3));
   geometry.setAttribute("color",new T.BufferAttribute(data.colors,3));
   geometry.setAttribute("wetness",new T.BufferAttribute(data.wet,1));
   geometry.setAttribute("vegetation",new T.BufferAttribute(data.vegetation,1));
   geometry.setAttribute("foliage",new T.BufferAttribute(data.foliage,1));
   contactGeometry.dispose();
   contactGeometry.setAttribute("position",new T.BufferAttribute(data.contactPositions,3));
   contactGeometry.setAttribute("color",new T.BufferAttribute(data.contactColors,4));
   contactGeometry.setIndex(new T.BufferAttribute(data.contactIndices,1));contactGeometry.computeBoundingSphere();
   geometry.setAttribute("terrainBed",new T.BufferAttribute(data.terrainBed,1));
   geometry.setIndex(new T.BufferAttribute(data.indices,1));geometry.computeBoundingSphere();
   model.position.set(data.origin[0],-seaOffset,data.origin[1]);cell=key;updateTrees();return true;
  }
  return {T,model,projectSized3D:true,updateWorld,dispose(){treeModel?.dispose();treeGeometry?.dispose();treeMaterial?.dispose();treeDepth?.dispose();treeDistance?.dispose();reflectionTarget?.dispose();grassModel?.geometry.dispose();grassModel?.material.dispose();grassMid?.geometry.dispose();grassMid?.material.dispose();contactGeometry.dispose();contactMaterial.dispose();foliageDepth.dispose();foliageDistance.dispose();geometry.dispose();material.dispose();cache.clear();}};
 }
 function start(n,row){
  if(n.loading||n.loaded||n.error||n.unsupported||pending>=4)return;
  n.loading=true;pending++;const token=revision;
  const task=(async()=>{let loaded=null;try{
   if(row.kind==="world"){
    loaded=await loadWorldTerrain(row.world);
   }else if(row.kind==="emitter"){
    const T=await import("three");
    if(token!==revision||nodes.get(n.id)!==n)return;
    loaded=root.TokieRendererLighting.emitter(T);
   }else if(row.kind==="device"){
    const T=await import("three");
    loaded=root.TokieDeviceModels.build(T,row.file);
   }else loaded=row.kind==="canvas"?await loadCanvasPlane(row.source,row.sourceSize):row.kind==="caption"?(row.pbr?.captionEarth?await loadCaptionEarth(row.caption,row.pbr):(row.pbr?.captionForest||row.pbr?.captionTerrain)?await loadCaptionForest(row.caption,row.pbr):await loadCaptionPlane(row.caption,row.pbr)):row.kind==="caption3d"?await loadCaption3D(row.caption,row.geometry,row.pbr):row.kind==="video"?await loadVideoPlane(row.video):row.kind==="image"?await loadImagePlane(row.file,row.url):await loadModel(row.file);
   if(token!==revision||nodes.get(n.id)!==n)return;
   if(!loaded){n.unsupported=true;return;}
   const {T,model,min,max}=loaded;
    let embeddedLights=false;model.traverse(o=>{if(o.isLight)embeddedLights=true;});
    n.embeddedLights=embeddedLights;
    if(embeddedLights){
     try{n.modelLightState=root.TokieModelLights.collect(model,T);}catch(e){if(row.modelLights?.length)throw e;}
     n.lightPhotometry=root.TokieModelLights.photometry(model);
     n.lightFit=modelFit(min,max,256).scale;
    }
   const pivot=new T.Group(),centered=new T.Group();
   if(loaded.imageSize){n.imagePlane=centered;if(row.solidMedia){n.solidGeometry=mediaSolidGeometry(T);n.solidSide=new T.MeshStandardMaterial({color:row.pbr?.mediaSideColor||"#707070",roughness:.7,metalness:0});n.baseMaterial=model.material;model.geometry=n.solidGeometry;model.material=mediaSolidMaterials(n.solidSide,n.baseMaterial);}}
   else if(!loaded.emitter&&!loaded.projectSized3D){const fit=modelFit(min,max,256);centered.scale.setScalar(fit.scale);centered.position.set(...fit.offset);}
   centered.add(model);pivot.add(centered);
   n.opaque=shareableModel(model,T,embeddedLights);n.transmissive=hasTransmission(model);n.loaded=loaded;n.pivot=pivot;n.extraLights=new T.Group();n.geometryKey=row.geometryKey||null;n.pbrKey=row.pbr?JSON.stringify(row.pbr):null;loaded=null;
  }catch(e){if(token===revision&&nodes.get(n.id)===n){n.error=true;onError(n.id,e);}}
  finally{loaded?.dispose();n.loading=false;pending--;onChange();}})();
  loading.add(task);
  task.then(()=>loading.delete(task),()=>loading.delete(task));
 }
 function draw(rows,width,height,{motion=false,temporal="off",timelineTime=null,postprocess=null,sharedBloom=null,particleBloomEntries=[],mixedParticleIds=null,rasterSize=null}={}){
  // Only interactive playback adapts. Seeking, paused previews and every fixed
  // frame path restore full detail independently of previous frame timings.
  if(motion&&temporal==="dynamic"&&rows.some(r=>r.kind==="world")){
   const now=performance.now(),dt=now-previewTick;
   if(previewTick&&dt>0&&dt<1000){const sample=Math.min(dt,250);previewAverage=previewAverage?previewAverage*.85+sample*.15:sample;
    if(now-previewAdjusted>600){previewGrassQuality=root.TokieGroundCover.previewQuality(previewGrassQuality,previewAverage);previewAdjusted=now;}}
   previewTick=now;
  }else{previewGrassQuality=1;previewTick=previewAverage=previewAdjusted=0;}
  singleCapture=null;opaqueGroupCapture=null;
  if(rasterSize&&(motion||temporal!=="fixed"||!rows.length||rows.length>4))throw Error("スクリーン立体描画解像度は最大4面の確定描画専用です。");
  for(const n of nodes.values())if(n.postCanvas){n.postCanvas.hidden=true;delete n.postCanvas.dataset.sharedBloom;delete n.postCanvas.dataset.tubeSurfaceBloom;if(!rows.some(r=>r.id===n.id&&(r.postEffects||((!r.kind||r.kind==="model"||r.kind==="emitter"&&r.emitter?.tubeLength)&&r.rig?.bloomStrength>0)))){n.postCanvas.width=n.postCanvas.height=1;n.postCanvas.remove();n.postCanvas=null;}}
  if(temporal!=="progressive"||motion||!rows.length)cancelVolumeRefine();
  else if(!refining)refineBudget=3;
  let needsRefine=false;
  pickRows=[];pickPasses=[];
  const moving=motion&&rows.some(row=>row.kind==="caption3d");
  // timelinePose already caps WebGL at 1280px; scale that surface, not the
  // original project dimensions, to avoid applying the downscale twice.
  const renderScale=moving?Math.min(1,960/Math.min(1280,Math.max(width,height))):1,highlightFPS=moving?15:30;
  const ready=[],rendered=new Set(),keep=new Set(rows.map(r=>r.id)),frame=++frameSerial;
  for(const [id,n] of nodes)if(!keep.has(id)){
   if(n.kind!=="caption3d"||!n.loaded||n.error||n.loading){remove(id,n);continue;}
   if(!n.inactive){n.inactive=true;n.inactiveAt=frame;n.canvas.hidden=true;n.canvas.width=n.canvas.height=1;n.key=null;directKey=null;}
  }
  pruneInactive(keep);
  for(const row of rows){
   let n=nodes.get(row.id);
   const replaceCanvasSource=!!(n&&n.solidMedia&&row.solidMedia&&row.kind==="canvas"&&n.sourceKey===row.sourceKey);
   if(n&&(n.file!==row.file||n.kind!==row.kind||n.url!==row.url||n.video!==row.video||n.videoSize!==row.videoSize||n.captionKey!==row.captionKey||n.forest!==!!(row.pbr?.captionForest||row.pbr?.captionTerrain)||n.terrain!==!!row.pbr?.captionTerrain||n.earth!==!!row.pbr?.captionEarth||n.source!==row.source&&!replaceCanvasSource||n.sourceKey!==row.sourceKey||n.solidMedia!==!!row.solidMedia)){remove(row.id,n);n=null;}
   if(!n){const canvas=document.createElement("canvas");canvas.className="tokieModelPlane";canvas.style.cssText=planeStyle;host.append(canvas);n={id:row.id,file:row.file,kind:row.kind,url:row.url,video:row.video,videoSize:row.videoSize,captionKey:row.captionKey,forest:!!(row.pbr?.captionForest||row.pbr?.captionTerrain),terrain:!!row.pbr?.captionTerrain,earth:!!row.pbr?.captionEarth,geometryKey:row.geometryKey||null,pbrKey:row.pbr?JSON.stringify(row.pbr):null,source:row.source,sourceKey:row.sourceKey,solidMedia:!!row.solidMedia,canvas,serial:++serial};nodes.set(row.id,n);}
   n.inactive=false;
   n.canvas.style.zIndex=String(row.order);n.canvas.style.opacity=String(row.opacity);n.canvas.style.filter=row.glint||"";n.canvas.dataset.dofBlur=String(row.dofBlur||0);n.canvas.dataset.motionTrail=row.motionTrail?JSON.stringify(row.motionTrail):"";n.canvas.hidden=true;
   // Keep an already-presented texture during interactive seeks; do not upload
   // an undecoded frame or allocate a decoder before the first valid frame.
   if(row.videoPending){if(!n.loaded||!n.videoPresented||n.error)continue;}
   else start(n,row);
   if(!n.loaded||n.error)continue;
   try{
    if(row.kind==="caption3d"&&n.geometryKey!==row.geometryKey){clearMeshShatter(n);n.loaded.updateGeometry(row.geometry);n.geometryKey=row.geometryKey;n.key=null;directKey=null;}
   if((row.kind==="caption3d"||row.kind==="caption")&&n.pbrKey!==JSON.stringify(row.pbr)){n.loaded.updatePBR(row.pbr);n.pbrKey=JSON.stringify(row.pbr);n.highlightTick=null;n.transmissive=hasTransmission(n.loaded.model);n.opaque=shareableModel(n.loaded.model,n.loaded.T);n.key=null;directKey=null;}
    const highlightTick=row.kind==="caption3d"&&row.pbr?.captionProcedural?row.captionTime||0:row.kind==="caption3d"&&row.pbr?.highlightStrength>0?Math.floor((row.captionTime||0)*highlightFPS)*30/highlightFPS:-1;
    if(row.kind==="caption3d"&&n.highlightTick!==highlightTick){n.loaded.updateTime(row.pbr?.captionProcedural?row.captionTime||0:highlightTick<0?row.captionTime||0:highlightTick/30+1e-7,row.pbr);n.highlightTick=highlightTick;n.key=null;directKey=null;}
    if(row.kind==="caption"&&(row.pbr?.captionEarth||row.pbr?.captionProcedural||(row.pbr?.captionForest||row.pbr?.captionTerrain))&&n.highlightTick!==(row.captionTime||0)){n.loaded.updateTime(row.captionTime||0);n.highlightTick=row.captionTime||0;n.key=null;directKey=null;}
    const modelLightsKey=JSON.stringify(row.modelLights||[]);
    if(n.modelLightsKey!==modelLightsKey){
     if(row.modelLights?.length&&!n.modelLightState)throw Error("モデル光源を編集できません。");
     if(n.modelLightState&&row.modelLights?.length||n.modelLightsApplied){
      root.TokieModelLights.apply(n.modelLightState,row.modelLights,n.loaded.T);
      n.lightPhotometry=root.TokieModelLights.photometry(n.loaded.model);
     }
     n.modelLightsApplied=!!row.modelLights?.length;n.modelLightsKey=modelLightsKey;n.lightScale=null;n.key=null;
    }
    const v=timelinePose(row.pose,width,height,row.rig,rasterSize);
    // Keep the sun map focused on nearby trees so individual leaves can cast
    // readable shadows. Expand it for elevated views within the world bounds.
    const worldShadowRadius=row.kind==="world"?(row.world.worldTreeDetail?Math.min(row.world.worldRadius*150*v.scale,
     Math.max(3000*v.scale,Math.abs(v.camera.position[1]-v.position[1])*1.5+1500*v.scale)):row.world.worldRadius*150*v.scale):0;
    const shadowStep=row.kind==="world"?Math.max(1,worldShadowRadius/128):1;
    const worldShadowCenter=row.kind==="world"?[Math.round(v.camera.position[0]/shadowStep)*shadowStep,v.position[1],
     Math.round(v.camera.position[2]/shadowStep)*shadowStep]:null;
    let lights=row.lights||[];
    if(row.kind==="world"){
     // One bounded shadow map follows the camera. Prefer the sun, then a
     // spot/point source. Other lights still contribute unshadowed lighting.
     const source=row.world.worldShadows?lights.filter(l=>["directional","spot","point"].includes(l.type)&&l.gain>0)
      .sort((a,b)=>(Number(b.type==="directional")-Number(a.type==="directional"))||b.gain-a.gain)[0]:null;
     lights=lights.map(l=>({...l,shadow:l===source?{id:l.shadow?.id??(-2000000000-row.id),type:l.type,
      strength:l.shadow?.strength??1,softness:l.shadow?.softness??10,range:l.type==="directional"?0:l.range}:undefined}));
    }
    if(row.kind==="world"&&n.loaded.updateWorld(v,row.worldTime||0,row.worldClimate,row.world,previewGrassQuality,row.worldSky)){n.key=null;directKey=null;}
    const planes=row.portalPlanes||rasterSize?.portalPlanes;
    if(planes?.length)v.camera.portalPlanes=planes;
    if(n.lightPhotometry){
     const scale=n.lightFit*v.scale;
     if(n.lightScale!==scale){root.TokieModelLights.scalePhotometry(n.lightPhotometry,scale);n.lightScale=scale;n.key=null;}
    }
    const animation=row.entityMotion?sampleEntityMotion(row.entityMotion,Math.max(0,(timelineTime??row.start)-row.start)):[];applyEntityPose(n.loaded.entityJoints,row.entityPose,n.loaded.T,animation??[]);
    const shadows=root.TokieRendererLighting.selectShadows(row.pbr?(row.pbr.receiveLight?row.exposure||[]:[]):lights,rows),shadowIds=shadows.map(s=>s.id);
    const lightKey=JSON.stringify([lights,v.position,worldShadowCenter,row.pbr?row.exposure:null,row.pbr?.receiveLight,shadows,width,height]),key=JSON.stringify([v,modelLightsKey,lights,shadowIds,row.distanceFog,!!row.hasTimelineLights,!!row.disableStudio,row.kind==="video"?frame:0,row.sourceRevision??0,row.emitter,row.exposure,row.pbr,row.shadowCaster,row.shadowScope,highlightTick,row.entityPose??null,row.entityMotion??null,animation,row.shatter,row.shatter?row.shatterTime:0,row.geometryKey,row.opacity]);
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
    // Start with a single native emitter; do not change shared depth passes.
    const tubeSurfaceBloom=postprocess&&rows.length===1&&n.loaded.emitter&&row.emitter?.visible&&row.emitter?.tubeLength?
     TokieLightRender.tubeSurfaceBloomPlan(row.emitter,row.rig):null;
    if(n.loaded.emitter){
     const e=row.emitter,sourceOpacity=e.opacity||0;
     const beam=e.beam||{},sourceVisible=!!e.visible&&!e.mirrorBall&&!e.tubeLength&&beam.cameraFacing!==false;
     n.loaded.updateTubeBloom(tubeSurfaceBloom?{...e,cameraBloomRows:[]}:e);
     n.loaded.updateTube(e.tubeLength?e:null);
     n.loaded.ball.update(e.mirrorBall?e:null);
     const haloSize=(e.haloSize??65)/100,haloStrength=(e.haloStrength??70)/100,flareLength=(e.flareLength??75)/100,flareStrength=(e.flareStrength??35)/100;
     n.loaded.halo.scale.setScalar(e.size*6*haloSize);
     n.loaded.core.scale.setScalar(e.size*1.35);
     n.loaded.flare.scale.setScalar(e.size*6.5*flareLength);
     n.loaded.halo.visible=sourceVisible&&e.cameraBloomRows===undefined&&haloSize>0&&haloStrength>0;
     n.loaded.core.visible=sourceVisible;
     n.loaded.flare.visible=sourceVisible&&flareLength>0&&flareStrength>0;
     n.loaded.halo.material.color.set(e.color);
     n.loaded.halo.material.opacity=Math.min(1,sourceOpacity*1.8)*haloStrength;
     n.loaded.core.material.color.set(0xffffff);
     n.loaded.core.material.opacity=Math.min(1,sourceOpacity*2.2);
     n.loaded.flare.material.color.set(e.color);
     n.loaded.flare.material.opacity=Math.min(1,sourceOpacity*1.25)*flareStrength;
     n.loaded.beam.update(beam.range||0,beam.angle||1,e.color,beam.opacity||0,beam.volume);
    }
    if(n.solidMedia&&row.kind==="canvas"&&n.source!==row.source&&n.loaded.canvasTexture){n.loaded.canvasTexture.image=row.source;n.source=row.source;n.sourceRevision=-1;}
    if(n.imagePlane){const [w,h]=n.loaded.projectSized?n.loaded.imageSize:imagePlaneSize(...n.loaded.imageSize,width,height);n.imagePlane.scale.set(w,h,n.solidMedia?(row.pbr?.mediaDepth||32):1);}
    if(n.imagePlane&&n.loaded.setExposure&&!row.pbr?.captionEarth){
     const mesh=n.loaded.model;
     n.baseMaterial??=mesh.material;
     if(row.pbr){
      n.pbrMaterial??=root.TokieRendererLighting.planePBR(n.loaded.T,n.baseMaterial);
      n.loaded.bindProcedural?.(n.pbrMaterial);
      root.TokieRendererLighting.updatePlanePBR(n.pbrMaterial,row.pbr,row.exposure||[],row.disableStudio,nativePlaneRefractionSafe(n,row));
      if(n.solidMedia){n.solidSide.color.set(row.pbr.mediaSideColor||"#707070");n.solidSide.roughness=Math.max(.04,row.pbr.roughness/100);n.solidSide.metalness=row.pbr.metallic/100;mesh.material=mediaSolidMaterials(n.solidSide,n.pbrMaterial);}else mesh.material=n.pbrMaterial;
     }else{
      mesh.material=n.solidMedia?mediaSolidMaterials(n.solidSide,n.baseMaterial):n.baseMaterial;
      n.loaded.setExposure(row.exposure||[],row.disableStudio);
     }
    }
    // Project mirror-ball dots onto actual surfaces rather than treating a whole
    // 3D object as a single ambient-light sample. Keep existing material hooks.
    const mirrorRows=row.pbr?.receiveLight===false?[]:(row.exposure||[]).filter(e=>e.shape[0]===4);
    if(!n.loaded.emitter&&(!n.imagePlane||row.pbr)){
     if(mirrorRows.length||n.mirrorUpdates){
      n.mirrorUpdates??=new Map();
      n.loaded.model.traverse(mesh=>{
       if(!mesh.isMesh||mesh.userData.captionDecoration)return;
       for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
        if(!material||!(material.isMeshStandardMaterial||material.isMeshBasicMaterial||material.isMeshPhongMaterial||material.isMeshLambertMaterial))continue;
        if(!n.mirrorUpdates.has(material)&&mirrorRows.length)n.mirrorUpdates.set(material,root.TokieRendererLighting.attachPlaneExposure(n.loaded.T,material,true));
       }
      });
      for(const update of n.mirrorUpdates.values())update(mirrorRows);
     }
    }
    if(n.loaded.videoTexture&&!row.videoPending)n.loaded.videoTexture.needsUpdate=true;
    if(n.loaded.canvasTexture&&n.sourceRevision!==row.sourceRevision){n.loaded.canvasTexture.needsUpdate=true;n.sourceRevision=row.sourceRevision;}
    const captionLighting=typeof n.loaded.setTimelineLighting==="function";
    if(captionLighting)n.loaded.setTimelineLighting(row.disableStudio??(row.exposure||[]).some(e=>e.gain>0));
    if(n.lightKey!==lightKey){
     root.TokieRendererLighting.clearLights(n.extraLights);
     const T=n.loaded.T;
     if(row.pbr)root.TokieRendererLighting.addPlanePBRLights(T,n.extraLights,row.pbr.receiveLight?row.exposure||[]:[],shadows,Math.max(width,height),captionLighting);
     else for(const entry of lights){
      if(entry.giOnly)continue;
      const color=new T.Color().setRGB(...entry.color);
      // GLB models are fitted to 256 editor units; compensate point/spot intensity for inverse-square falloff.
      const positional=entry.type==="point"||entry.type==="spot";
      const intensity=2.5*(entry.sourceGain??entry.gain)*(positional?256*256:1);
      if(entry.type==="point"&&entry.range>0){
       const light=new T.PointLight(color,intensity,entry.range,entry.decay);
       light.position.set(...entry.position);const spec=root.TokieRendererLighting.selectedShadowFor(shadows,entry.shadow?.id);if(spec)root.TokieRendererLighting.configureShadow(light,spec,Math.max(width,height));n.extraLights.add(light);
      }else if(entry.type==="spot"&&entry.range>0){
       const light=new T.SpotLight(color,intensity,entry.range,entry.cone,entry.penumbra,entry.decay);
       light.position.set(...entry.position);light.target.position.set(...entry.position.map((p,i)=>p+entry.aim[i]));
       const spec=root.TokieRendererLighting.selectedShadowFor(shadows,entry.shadow?.id);if(spec)root.TokieRendererLighting.configureShadow(light,spec,Math.max(width,height));n.extraLights.add(light,light.target);
      }else if(entry.type==="directional"){
       const light=new T.DirectionalLight(color,intensity);
       const center=worldShadowCenter||v.position;
        const reach=row.kind==="world"?worldShadowRadius*2:1000;
       light.position.set(...center.map((p,i)=>p+entry.direction[i]*reach));
       light.target.position.set(...center);const spec=root.TokieRendererLighting.selectedShadowFor(shadows,entry.shadow?.id);
       if(spec){
        root.TokieRendererLighting.configureShadow(light,spec,Math.max(width,height));
        if(row.kind==="world"){
         const r=reach*.5,cam=light.shadow.camera;
         light.shadow.mapSize.set(2048,2048);light.shadow.normalBias=Math.max(1,r/20000);light.shadow.bias=-0.00005;
         Object.assign(cam,{left:-r,right:r,top:r,bottom:-r,near:1,far:reach*3});cam.updateProjectionMatrix();
        }
       }
       n.extraLights.add(light,light.target);
      }else n.extraLights.add(new T.AmbientLight(color,entry.gain));
     }
     n.lightKey=lightKey;
    }
    const gateMasks=(row.pbr||n.imagePlane?row.exposure||[]:lights).flatMap(l=>l.portalMasks||[]);
    if(gateMasks.length||n.hadGateMasks){
     n.loaded.model.traverse(mesh=>{
      if(!mesh.isMesh)return;
      for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material])
       if(mat)root.TokiePortalLight.bind(n.loaded.T,mat,gateMasks);
     });
     n.hadGateMasks=!!gateMasks.length;
    }
    const shatterOpacity=updateMeshShatter(n,row);n.canvas.style.opacity=String(row.opacity*shatterOpacity);
    if(row.shatter&&n.shatterCache&&!n.shatterCache.effect&&!n.shatterCache.warned){n.shatterCache.warned=true;onError(n.id,Error(row.shatter.glyphMode===1?"この字幕は文字境界を安全に分離できません。V6・単一行の対応文字を使用してください。元の字幕を表示します。":"このメッシュは立体破砕の試験版では未対応です。元の形状を表示します。"));}
    const cloudShadow=(row.pbr?row.exposure||[]:n.imagePlane?row.exposure||[]:lights).find(l=>l.cloudShadow)?.cloudShadow;
    if(cloudShadow||n.cloudBindingsUsed){
     n.cloudBindingsUsed=true;
     n.loaded.model.traverse(mesh=>{
      if(!mesh.isMesh)return;
      for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
       if(!material||!(material.isMeshStandardMaterial||n.imagePlane&&!row.pbr&&material.isMeshBasicMaterial))continue;
       root.TokieRendererLighting.bindCloudShadow(n.loaded.T,material,cloudShadow,!!(n.imagePlane&&!row.pbr));
      }
     });
     n.hadCloudShadow=!!cloudShadow;
    }
    const modelBloom=postprocess&&(!row.kind||row.kind==="model")?glbBloomPlan(n.loaded.model,n.loaded.T,row.rig,{...row,shadowIds}):null;
    const postEffects=modelBloom?{modelBloom}:tubeSurfaceBloom?{modelBloom:tubeSurfaceBloom}:row.postEffects;
    const independent=!!(row.isolate||row.glint&&row.glint!=="none"||row.shatter||row.motionTrail||postEffects||row.dofBlur>0);
    const flatOpacity=row.pbr?.opacity??100;
    const flatPBR=!!row.pbr&&!!n.imagePlane&&!captionLighting&&Number.isFinite(flatOpacity)&&flatOpacity>=0&&flatOpacity<=100&&!row.pbr.transmission;
    const solidPBR=!!row.pbr&&row.kind==="caption3d"&&captionLighting&&caption3DVersion()==="v6"&&(row.pbr.opacity??100)===100&&!row.pbr.transmission;
    const planeRefraction=!!row.nativePlaneRefraction&&nativePlaneRefractionSafe(n,row);
    const actualTransmission=!!(n.imagePlane?hasTransmission(n.loaded.model):n.transmissive);
    const refractivePBR=!independent&&!!row.pbr&&(planeRefraction||row.kind==="caption3d"&&captionLighting&&caption3DVersion()==="v6")&&
     flatOpacity===100&&row.pbr.transmission>0&&!row.distanceFog&&actualTransmission&&nativeRefractionSafe(n.loaded.model,n.loaded.T);
    const compatiblePBR=flatPBR||solidPBR||refractivePBR;
    const shareLights=!n.loaded.emitter&&(!row.pbr||compatiblePBR)&&!shadowIds.length;
    const sharedLightKey=shareLights?(row.pbr?nativePBRLightKey(row,captionLighting):JSON.stringify(["legacy",lights])):null;
    const opaque=!independent&&(!row.pbr||compatiblePBR)&&(n.imagePlane||solidPBR?shareableModel(n.loaded.model,n.loaded.T):n.opaque);
    const depthBlend=!independent&&!!n.imagePlane&&(!row.pbr?singleDepthBlendPlane(n.loaded.model,n.loaded.T):flatPBR&&pbrAlphaPlaneSafe(n.loaded.model,n.loaded.T));
    const depthRange=depthBlend?planeDepthRange(n,v.camera):null;
    const depthSafe=opaque&&depthOccluderSafe(n.loaded.model,n.loaded.T,n.embeddedLights);
    const receiverSafe=depthBlend&&depthReceiverSafe(n.loaded.model,n.loaded.T,flatPBR);
    const pbrAlphaSafe=flatPBR&&receiverSafe&&pbrAlphaPlaneSafe(n.loaded.model,n.loaded.T);
    const alphaPlane=receiverSafe&&depthRange&&(!row.pbr||pbrAlphaSafe)?alphaPlaneInfo(n,v.camera):null;
    const captureGroup=!motion&&temporal==="fixed"&&rows.length>1&&rows.length<=4;
    const separatedCaption=captureGroup&&!independent&&row.kind==="caption3d"&&caption3DVersion()==="v6"&&
     !actualTransmission&&!row.distanceFog&&!shadowIds.length&&separatedCaptionSafe(n.loaded.model,n.loaded.T);
    const opaqueCaption=captureGroup&&depthSafe&&row.kind==="caption3d"&&caption3DVersion()==="v6"&&
     !row.distanceFog&&!shadowIds.length&&!n.loaded.model.children.length;
    const solidRange=separatedCaption||opaqueCaption?captionDepthRange(n,v.camera):
     captureGroup&&!independent&&row.kind==="model"&&!actualTransmission&&!row.distanceFog&&!shadowIds.length?separatedModelRange(n,v.camera,depthSafe):null;
    ready.push({id:row.id,embeddedLights:!!n.embeddedLights,separatedSolid:!!solidRange,solidRange,lightId:row.lightId,kind:row.kind,depthScope:row.depthScope,tubeSurfaceBloom,bloomGroupScope:row.bloomGroupScope,sharedLightKey,depthBlend,depthRange,alphaPlane,pbrAlphaSafe,nativePlaneRefraction:!!row.nativePlaneRefraction,nativeRefractionSafe:refractivePBR,depthSafe,depthReceiverSafe:receiverSafe,giModel:(!row.kind||row.kind==="model")&&!row.shatter&&!row.motionTrail&&!row.glint&&n.opaque&&!n.transmissive,order:row.order,opacity:row.opacity*shatterOpacity,opaque,transmissive:actualTransmission&&!independent,postEffects,glint:row.glint==="none"?"":row.glint||"",dofBlur:row.dofBlur||0,motionTrail:row.motionTrail,camera:v.camera,lights,hasTimelineLights:!!row.hasTimelineLights,disableStudio:!!row.disableStudio,node:n,v,key,pbr:!!row.pbr,text3d:row.kind==="caption3d"||!!(row.pbr?.captionForest||row.pbr?.captionTerrain),receiveLight:!!(row.pbr?.captionForest||row.pbr?.captionTerrain)||row.pbr?.receiveLight!==false,emitter:n.loaded.emitter,volumeBeam:!!row.emitter?.beam?.volume,distanceFog:row.distanceFog,shadowId:shadowIds[0],shadowIds,shadowCaster:row.shadowCaster!==false&&!n.loaded.emitter,shadowScope:row.kind==="world"?shadowIds:(row.shadowScope||[])});
   }catch(e){n.error=true;n.canvas.width=n.canvas.height=1;onError(n.id,e);}
  }
  if(!renderer){pickRows=[];pickPasses=[];return rendered;}
  pickWidth=width;pickHeight=height;
  renderer.canvas.hidden=true;
  if(!renderer.available())return rendered;
  let passes=retainNativePlanePasses(splitDepthMixedPasses(sharedModelPasses(ready.filter(row=>!row.emitter))));
  const opaquePass=passes.length===1&&passes[0].every(row=>row.opaque&&row.opacity===1&&!row.pbr)?passes[0]:null;
  const transmissionPasses=passes.filter(pass=>pass.some(row=>row.transmissive)&&!pass.some(row=>row.nativePlaneRefraction)),transmissionPass=transmissionPasses.length===1?transmissionPasses[0]:null;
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
  const depthGroups=opaqueDepthGroups(passes),alphaPlan=planAlphaPairs(passes,depthPrepassOccluders(passes,depthGroups));
  passes=alphaPlan.passes;const depthOccluders=alphaPlan.occluders;
  const direct=passes.length===1;
  const dynamicEnabled=direct&&motion&&temporal==="dynamic"&&Number.isFinite(timelineTime)&&ready.length===rows.length&&ready.every(r=>r.kind!=="video");
  if(!dynamicEnabled)renderer.resetDynamicVolumeHistory?.();
  if(!direct)directKey=null;
  // Frame-local capture references; never reuse an earlier frame or LDR scratch.
  const groupEmissions=new Map(),groupBeauty=new Map();
  const uniformGroups=sharedBloom?sharedUniformBloomGroups(passes):[];
  const reserved=new Set(uniformGroups.flatMap(g=>g.map(r=>r.id)));
  const mixedGroups=sharedBloom&&mixedParticleIds?sharedMixedBloomGroups(passes,particleBloomEntries,reserved):[];
  const mixedMaterialIds=new Set(mixedGroups.map(g=>g.row.id));
  for(const pass of passes){
   const first=pass[0],n=first.node,canvas=n.canvas,v=first.v;
   const volume=pass.some(r=>r.volumeBeam);
   const occluders=depthOccluders.get(pass)||[],alphaPair=alphaPlan.pairs.get(pass)||null;
   const depthRows=volume?ready.filter(r=>!r.emitter&&r.opacity===1&&JSON.stringify(r.camera)===JSON.stringify(first.camera)):[];
   const historyMode=volume&&!motion&&(temporal==="fixed"||temporal==="progressive"&&![...pass,...depthRows].some(r=>r.kind==="video"))?temporal:"off";
   const historyActive=historyMode!=="off";
   const giState=hasGI(first)?ready.filter(r=>r.giModel&&r.opacity===1&&JSON.stringify(r.camera)===JSON.stringify(first.camera)).map(r=>[r.id,r.node.serial,r.key]):null;
   const signature=JSON.stringify([renderScale,pass.map(r=>[r.id,r.node.serial,r.key]),first.shadowId==null?null:ready.filter(r=>r.shadowCaster&&first.shadowIds.some(id=>r.shadowScope.includes(id))).map(r=>[r.id,r.node.serial,r.key]),volume?depthRows.map(r=>[r.id,r.node.serial,r.key]):null,giState,historyActive,occluders.map(r=>[r.id,r.node.serial,r.key]),alphaPair]);
   // Strip only camera pose from the already comprehensive immutable state key.
   const dynamic=dynamicEnabled&&volume&&depthRows.length?{key:JSON.stringify([renderScale,pass.map(volumeCameraIndependentKey),depthRows.map(volumeCameraIndependentKey)]),time:timelineTime,frame}:null;
   if(!dynamic)renderer.resetDynamicVolumeHistory?.();
   try{
    if(historyActive){
     directKey=null;
     const plan=volumeHistoryPlan(historyMode,n.key===signature,n.volumeHistoryCount);
     if(plan.previous===0){n.key=null;n.volumeHistoryCount=0;}
     let complete=true;
     for(let phase=plan.previous;phase<plan.end;phase++){
      const renderedPhase=phase===0?scene.render(renderer,pass,ready,renderScale,phase,4):scene.render(renderer,pass,ready,renderScale,phase);
      if(!renderedPhase){complete=false;break;}
      volumeScratch??=document.createElement("canvas");
      accumulateVolumeFrame(canvas,volumeScratch,renderer.canvas,phase);
      n.key=signature;n.volumeHistoryCount=phase+1;
      if(phase===0&&renderer.volumeSampleCount?.()===4){n.volumeHistoryCount=4;break;}
     }
     if(!complete)continue;
     canvas.hidden=false;
     needsRefine||=plan.more&&n.volumeHistoryCount<4;
    }else if(direct){
     if(dynamic){
      if(!scene.render(renderer,pass,ready,renderScale,frame%4,1,dynamic))continue;
     }else if(directKey!==signature&&!scene.render(renderer,pass,ready,renderScale,0,1,null,occluders,alphaPair))continue;
     directKey=signature;
     renderer.canvas.style.zIndex=String(first.order);
     renderer.canvas.style.opacity=String(first.opacity);renderer.canvas.style.filter=first.glint||"";renderer.canvas.dataset.dofBlur=String(first.dofBlur||0);renderer.canvas.dataset.motionTrail=first.motionTrail?JSON.stringify(first.motionTrail):"";
     renderer.canvas.hidden=false;
    }else{
     if(n.key!==signature){
      if(!scene.render(renderer,pass,ready,renderScale,0,1,null,occluders,alphaPair))continue;
      canvas.width=renderer.canvas.width;canvas.height=renderer.canvas.height;
      const ctx=canvas.getContext("2d");if(!ctx)throw Error("モデル描画面を作成できません。");
      ctx.drawImage(renderer.canvas,0,0);
      n.key=signature;
     }
     canvas.hidden=false;
    }
    if(first.postEffects&&postprocess){
     if(pass.length!==1)throw Error("post-effect pass must be isolated");
     let raw=direct&&!historyActive?renderer.canvas:canvas,post=first.postEffects;
     if(post.modelBloom){
      // Preserve beauty before reusing the context at bounded mask resolution.
      if(raw===renderer.canvas){canvas.width=raw.width;canvas.height=raw.height;canvas.getContext("2d").drawImage(raw,0,0);raw=canvas;}
      directKey=null;renderer.canvas.hidden=true;
      const maskScale=Math.min(renderScale,256/Math.max(v.width,v.height));
      const maskRow={...first,lights:[],giModel:false,shadowId:undefined,shadowIds:[],hasTimelineLights:true,distanceFog:null};
      // Try an actual linear float target first. Unsupported devices retain
      // the previous LDR mask, never silently omit the requested glow.
      let linearEmission=null;
      const captureMask=()=>{
       if(renderer.captureEmission){
        const hdrSurface={...renderer,render:(world,camera,w,h)=>!!(linearEmission=renderer.captureEmission(world,camera,w,h))};
        if(scene.render(hdrSurface,[maskRow],[],maskScale)&&linearEmission)return true;
        linearEmission=null;
       }
       return scene.render(renderer,[maskRow],[],maskScale);
      };
      const ok=first.tubeSurfaceBloom?n.loaded.withTubeEmissionMaterials(first.tubeSurfaceBloom,captureMask):
       withGlbEmissionMaterials(n.loaded.model,n.loaded.T,captureMask);
      if(!ok)throw Error(first.tubeSurfaceBloom?"蛍光管発光面を確定できません。":"GLB発光面を確定できません。");
      if(linearEmission){post={...post,linearEmission};if(sharedBloom&&first.bloomGroupScope!=null)groupEmissions.set(first.id,linearEmission);}
      else{
       emissionScratch??=document.createElement("canvas");
       emissionScratch.width=renderer.canvas.width;emissionScratch.height=renderer.canvas.height;
       emissionScratch.getContext("2d").drawImage(renderer.canvas,0,0);
       post={...post,emissionSource:emissionScratch};
      }
     }
     if(!n.postCanvas){n.postCanvas=document.createElement("canvas");n.postCanvas.className="tokieModelPostPlane";host.append(n.postCanvas);}
     const out=n.postCanvas;out.style.cssText=planeStyle;out.style.zIndex=raw.style.zIndex;out.style.opacity=raw.style.opacity;out.style.filter=raw.style.filter;out.dataset.dofBlur=raw.dataset.dofBlur||"";out.dataset.motionTrail=raw.dataset.motionTrail||"";
     postprocess(out,raw,width,height,post);
     if(first.tubeSurfaceBloom)out.dataset.tubeSurfaceBloom=post.linearEmission?"float":"ldr";
     if(mixedMaterialIds.has(first.id))groupBeauty.set(first.id,raw);
     out.hidden=false;raw.hidden=true;
    }
    for(const r of pass){rendered.add(r.id);if(r.node.loaded.videoTexture)r.node.videoPresented=true;}
   }catch(e){
    for(const r of pass){r.node.error=true;r.node.key=null;r.node.canvas.width=r.node.canvas.height=1;onError(r.id,e);}
   }
  }
  // Individual passes remain valid while media loads. Once every group
  // member is rendered, replace only its contiguous stack with a common halo.
  if(sharedBloom)for(const group of uniformGroups){
   if(!group.every(r=>rendered.has(r.id)&&r.node.postCanvas&&!r.node.postCanvas.hidden))continue;
   // A failed float capture retains every member's individual output.
   if(group.some(r=>r.postEffects.modelBloom&&!groupEmissions.has(r.id)))continue;
   const entries=group.map(r=>({source:r.node.canvas,plan:r.postEffects.bloom??r.postEffects.modelBloom,...(r.postEffects.modelBloom?{emission:groupEmissions.get(r.id)}:{})}));
   const out=group[0].node.postCanvas;
   try{
    if(!sharedBloom(out,entries,width,height))continue;
    out.dataset.sharedBloom=group.map(r=>r.id).join(",");
    for(const r of group.slice(1))r.node.postCanvas.hidden=true;
   }catch(e){
    for(const r of group){rendered.delete(r.id);r.node.error=true;r.node.key=null;onError(r.id,e);}
   }
  }
  for(const {row:r,plan,particles} of mixedGroups){
   const raw=groupBeauty.get(r.id),out=r.node.postCanvas;
   if(!rendered.has(r.id)||!raw||!out||out.hidden||r.postEffects.modelBloom&&!groupEmissions.has(r.id))continue;
   const entries=[{source:raw,plan,...(r.postEffects.modelBloom?{emission:groupEmissions.get(r.id)}:{})},
    ...particles.map(p=>({source:p.source,plan:p.plan,particle:true}))];
   // The material is the bottom plane. Stage the result before replacing
   // its independent output, leaving every particle source untouched.
   const target=out.ownerDocument.createElement("canvas");
   try{
    if(!sharedBloom(target,entries,width,height))continue;
    const ctx=out.getContext("2d");if(!ctx)throw Error("Shared bloom output unavailable");
    out.width=target.width;out.height=target.height;ctx.drawImage(target,0,0);
    out.dataset.sharedBloom=[r.id,...particles.map(p=>p.id)].join(",");
    for(const p of particles)mixedParticleIds.add(p.id);
   }catch(e){rendered.delete(r.id);r.node.error=true;r.node.key=null;onError(r.id,e);}
   finally{target.width=target.height=1;}
  }
  if(needsRefine&&refineBudget>0&&refineRequest===null&&temporal==="progressive"&&typeof requestAnimationFrame==="function"){
   refineRequest=requestAnimationFrame(()=>{
    refineRequest=null;if(refineBudget<=0)return;refineBudget--;refining=true;
    try{onChange();}finally{refining=false;}
   });
  }
  pickRows=ready.filter(row=>(row.kind==="model"||row.kind==="caption3d")&&row.opacity>0&&rendered.has(row.id));
  const pickIds=new Set(pickRows.map(row=>row.id));
  const seenDepthGroups=new Set();pickPasses=[];
  for(const pass of passes){const group=depthGroups.get(pass)||pass;if(seenDepthGroups.has(group))continue;seenDepthGroups.add(group);const selected=group.filter(row=>pickIds.has(row.id));if(selected.length)pickPasses.push(selected);}
  // Each color pass has already tested against every peer's opaque depth.
  // Only a complete contiguous group can be composited for screen capture.
  if(!motion&&temporal==="fixed"&&rows.length>1&&ready.length===rows.length&&rendered.size===rows.length&&
     rows.every(row=>(row.kind==="model"||row.kind==="caption3d")&&row.opacity===1&&!row.shatter&&!row.postEffects&&!row.motionTrail&&!row.glint&&!row.dofBlur)){
   const separated=separatedSolidPasses(passes,rows);
   const group=separated?passes.flat():passes.length===1?passes[0]:depthGroups.get(passes[0]);
   const refractive=passes.length===1&&passes[0].length===rows.length&&
    passes[0].at(-1).nativeRefractionSafe===true&&passes[0].at(-1).transmissive===true&&
    passes[0].slice(0,-1).every(r=>r.pbr&&r.depthSafe&&r.opaque&&!r.transmissive)&&
    passes[0].at(-1).pbr&&passes[0][0].order===1;
   const complete=group&&group.length===rows.length&&
    rows.every((row,i)=>row.id===group[i].id)&&(separated||refractive||passes.every(pass=>safeOpaquePass(pass)&&(passes.length===1||depthGroups.get(pass)===group)));
   const sources=complete?passes.map(pass=>direct?renderer.canvas:pass[0].node.canvas):[];
   if(sources.length&&sources.every(source=>source&&!source.hidden&&source.width>1&&source.height>1&&
      !source.dataset.motionTrail&&!(Number(source.dataset.dofBlur)>0)&&(!source.style.filter||source.style.filter==="none")&&
      source.width===sources[0].width&&source.height===sources[0].height)){
    opaqueGroupCapture={ids:rows.map(r=>r.id).join(":"),sources};
   }
  }
  // Capture only a confirmed independent pass. A shared depth/bloom surface
  // cannot be attributed to a single item or inserted into a planar stack.
  if(rows.length===1&&rendered.has(rows[0].id)&&!motion&&temporal==="fixed"){
   const row=rows[0],n=nodes.get(row.id);
   if((!row.kind||row.kind==="model"||row.kind==="caption3d"||row.kind==="device")&&!row.glint?.replace(/^none$/,"")&&!row.motionTrail&&!row.dofBlur&&!row.postEffects&&!n?.transmissive){
    const source=[n?.postCanvas,renderer?.canvas,n?.canvas].find(c=>c&&!c.hidden&&c.width>1&&c.height>1);
    if(source&&!source.dataset.motionTrail&&!(Number(source.dataset.dofBlur)>0)&&(!source.style.filter||source.style.filter==="none"))singleCapture={id:row.id,source,opacity:Number(source.style.opacity||1)*100,order:row.order};
   }
  }
  // Bounded per-pixel composition for two intersecting, independently lit
  // solids. Each layer contains its nearest surface; refractive materials,
  // effects and unsafe render states never enter this path.
  if(!opaqueGroupCapture&&!motion&&temporal==="fixed"&&rows.length===2&&ready.length===2&&rendered.size===2&&
     ready.every(r=>r.separatedSolid&&!r.transmissive&&r.opacity===1&&!r.postEffects&&!r.glint&&!r.motionTrail&&!r.dofBlur)&&
     JSON.stringify(ready[0].camera)===JSON.stringify(ready[1].camera)&&ready.some(r=>!r.opaque)){
   let ok=true;
   for(let i=0;i<2;i++){
    const surface={...renderer,render:(s,c,w,h)=>renderer.captureSolidLayer(s,c,w,h,i)};
    if(!scene.render(surface,[ready[i]],[ready[i]],renderScale)){ok=false;break;}
   }
   if(ok&&renderer.compositeSolidLayers()){
    renderer.canvas.hidden=false;renderer.canvas.style.opacity="1";
    opaqueGroupCapture={ids:rows.map(r=>r.id).join(":"),sources:[renderer.canvas]};
   }
  }
  return rendered;
 }
 // The caller owns the copy, never the WebGL backing canvas. A later draw,
 // clear or context invalidation cannot overwrite a previously captured row.
 function captureSingleSurface(id){
  if(!singleCapture||singleCapture.id!==id)return null;
  const {source,opacity,order}=singleCapture,surface=document.createElement("canvas");
  surface.width=source.width;surface.height=source.height;
  const ctx=surface.getContext("2d");if(!ctx)throw Error("3D描画面をコピーできません。");
  ctx.drawImage(source,0,0);
  return {surface,opacity,order,scale:100};
 }
 // Copy the frame-local validated opaque group, not the WebGL backing.
 function captureOpaqueGroup(ids){
  if(!Array.isArray(ids)||ids.length<2||ids.length>4||!opaqueGroupCapture||opaqueGroupCapture.ids!==ids.join(":"))return null;
  const sources=opaqueGroupCapture.sources,source=sources[0],surface=document.createElement("canvas");
  surface.width=source.width;surface.height=source.height;
  const ctx=surface.getContext("2d");if(!ctx)throw Error("共有深度3D描画面をコピーできません。");
  for(const plane of sources)ctx.drawImage(plane,0,0);
  return {surface,opacity:100,order:1,scale:100};
 }
 function pickWorldAt(clientX,clientY,rect){
  if(!renderer?.available()||!pickRows.length||!rect||![clientX,clientY,rect.left,rect.top,rect.width,rect.height,pickWidth,pickHeight].every(Number.isFinite)||rect.width<=0||rect.height<=0)return null;
  const x=(clientX-rect.left)/rect.width,y=(clientY-rect.top)/rect.height;
  if(x<0||x>1||y<0||y>1)return null;
  let selected=null;
  for(const pass of [...pickPasses].reverse()){
   const row=pass.find(r=>r.node?.loaded?.T&&r.node?.pivot);
   if(!row)continue;
   const T=row.node.loaded.T,rig=row.camera,aspect=pickWidth/pickHeight;
   const camera=rig.projection==="orthographic"
    ?new T.OrthographicCamera(rig.left,rig.right,rig.top,rig.bottom,rig.near,rig.far)
    :new T.PerspectiveCamera(rig.fov,rig.aspect||aspect,rig.near,rig.far);
   camera.zoom=rig.zoom;camera.position.set(...rig.position);camera.rotation.set(...rig.rotation,"ZYX");camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
   const raycaster=new T.Raycaster();raycaster.setFromCamera(new T.Vector2(x*2-1,1-y*2),camera);
   const intersections=[];
   for(const target of pass){
    const pivot=target.node?.pivot;if(!pivot||!pivot.visible)continue;
    pivot.updateMatrixWorld(true);
    for(const hit of raycaster.intersectObject(pivot,true)){
     if(hit.object.userData?.captionDecoration||hit.distance<0)continue;
     let visible=true;for(let object=hit.object;object;object=object.parent)if(!object.visible){visible=false;break;}
     if(!visible)continue;
     const materials=Array.isArray(hit.object.material)?hit.object.material:[hit.object.material];
     const material=materials[hit.face?.materialIndex||0];if(material?.visible===false||materials.length&&materials.every(m=>!m||m.opacity<=0))continue;
     intersections.push(hit);
    }
   }
   if(intersections.length){intersections.sort((a,b)=>a.distance-b.distance);selected=intersections[0];break;}
  }
  if(!selected)return null;
  const point=selected.point;
  const clean=n=>{const v=Number(n.toFixed(3));return Object.is(v,-0)?0:v;};
  return {x:clean(point.x),y:clean(point.y),z:clean(point.z)};
 }
 async function settle(){
  while(loading.size)await Promise.all(loading);
 }
 function captionBevelReport(id){const n=nodes.get(id);if(!n||n.inactive||n.error||n.kind!=="caption3d")return null;const data=n.loaded?.model?.geometry?.userData;return data?.bevelRegions?.map((r,i)=>({...r,...data.bevelDiagnostics?.[i],source:data.outlineSource,outlineIoU:data.outlineIoU,outlineAttempts:data.outlineAttempts?.length||0}))||null;}
 return {draw,clear,settle,hasPending:()=>loading.size>0,captionBevelReport,pickWorldAt,captureSingleSurface,captureOpaqueGroup};
}
const api={simplifyFogTriangles,fogOccluder,entityParts,entityHierarchy,normalizeEntityPose,normalizeEntityMotion,newEntityMotion,motionTime,sampleEntityMotion,editEntityMotion,entityMotionForParts,entityJoints,applyEntityPose,mediaSolidGeometry,mediaSolidMaterials,volumeCameraIndependentKey,volumeHistoryPlan,volumeHistoryWeights,accumulateVolumeFrame,validate,modelFit,loadModel,collisionTriangles,inspectAsset,assetMeta,verifyAsset,timelinePose,sharedModelPasses,alphaSplitPlane,alphaGroupDraws,planAlphaPairs,pbrAlphaPlaneSafe,nativeRefractionSafe,nativePlaneRefractionSettings,nativePlaneRefractionSafe,retainNativePlanePasses,splitDepthMixedPasses,opaqueDepthGroups,depthPrepassOccluders,depthReceiverSafe,depthOccluderSafe,sameDepthScope,nativePBRLightKey,orderedDepthRanges,singleDepthBlendPlane,hasTransmission,shareableModel,glbBloomPlan,withGlbEmissionMaterials,sharedUniformBloomGroups,sharedMixedBloomGroups,staticImageFormat,imagePlaneSize,imageAlphaMode,imageAlphaSettings,videoFrameReady,videoPlaneState,captionPlaneLayout,captionRasterScale,canvasPlaneReady,caption3DGeometry,caption3DVersion,loadCaption3D,wrapV6MaterialControls,meshShatterPose,fragmentFirePose,fragmentPhysicsCache,fragmentPhysicsSample,glyphInkBounds,assignGlyphRegions,glyphRegionIndices,buildGlyphShatter,buildMeshShatter,timelineRenderer,setup};if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieModelPreview=api;
})(globalThis);
