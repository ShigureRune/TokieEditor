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
 const bytes=await f.arrayBuffer();validate(bytes);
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
  return {T,model:loaded.scene,min,max,dispose};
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
const api={validate,modelFit,loadModel,inspectAsset,assetMeta,verifyAsset,setup};if(typeof module==="object"&&module.exports)module.exports=api;else root.TokieModelPreview=api;
})(globalThis);
